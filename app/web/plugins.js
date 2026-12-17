// 外壳只给文件清单；一个目录对应一个实例。接口和生命周期见 docs/插件.md。
(function (root) {
  const VERSION = 1, MAX_ERRORS = 20
  const EVENTS = ['state', 'quota', 'character', 'click']

  function create(host, doc = document) {
    const plugins = new Map(), pending = new Map(), errors = []
    function fail(p, stage) {
      // 反馈会附上这些记录。插件抛出的原文可能带路径和事件内容。
      errors.push({ plugin: p.id, stage, t: Math.round(Date.now() / 1000) })
      if (errors.length > MAX_ERRORS) errors.shift()
    }
    function invoke(p, stage, fn, ...args) {
      try {
        const result = fn(...structuredClone(args))
        if (result?.then) Promise.resolve(result).catch(() => fail(p, stage))
      } catch { fail(p, stage) }
    }
    function context(p) {
      return Object.freeze({
        id: p.id,
        on(event, fn) {
          if (!EVENTS.includes(event) || typeof fn !== 'function') throw Error(`ctx.on: invalid listener for ${event}`)
          const l = { event, fn }
          if (p.active) p.listeners.add(l)
          return () => p.listeners.delete(l)
        },
        say(line) { if (p.active) host.say(line == null ? '' : String(line)) },
        show(pose, ms) { if (p.active) host.show(String(pose), Number(ms) > 0 ? Number(ms) : 5000) },
        character: () => p.active ? host.character() : null,
      })
    }
    function stop(p) {
      p.active = false
      p.listeners.clear()
      if (p.dispose) invoke(p, 'dispose', p.dispose)
    }
    // 移走 <script> 不能保证浏览器停止执行。只认本次插入的节点，防止同名旧脚本迟到。
    function register(def) {
      const p = pending.get(doc.currentScript)
      if (p) p.def = 'def' in p ? null : def
    }
    function load(id, src) {
      const script = doc.createElement('script')
      const p = { id, src, script, active: false, listeners: new Set() }
      plugins.set(id, p)
      pending.set(script, p)
      script.onload = async () => {
        if (!pending.delete(script)) return
        const def = p.def
        delete p.def
        try {
          if (!def || typeof def.activate !== 'function') return fail(p, 'register')
          if (def.apiVersion !== VERSION) return fail(p, 'version')
          p.active = true
          const result = def.activate(context(p))
          const dispose = result?.then ? await result : result
          if (dispose != null && typeof dispose !== 'function') throw Error('Expected a cleanup function')
          if (p.active) p.dispose = dispose
          else if (dispose) invoke(p, 'dispose', dispose)
        } catch { stop(p); fail(p, 'activate') }
      }
      script.onerror = () => { if (pending.delete(script)) fail(p, 'load') }
      script.src = src
      doc.body.appendChild(script)
    }
    doc.defaultView?.addEventListener('error', e => {
      for (const p of plugins.values()) {
        if (p.script.src !== e.filename) continue
        pending.delete(p.script)
        fail(p, 'run')
      }
    })
    function sync(list) {
      const files = new Map(list.map(({ id, src }) => [id, src]))
      for (const [id, p] of plugins) {
        if (files.get(id) === p.src) continue
        plugins.delete(id)
        pending.delete(p.script)
        p.script.remove()
        stop(p)
      }
      for (const [id, src] of files) if (!plugins.has(id)) load(id, src)
    }
    function emit(event, ...args) {
      for (const p of plugins.values()) {
        for (const l of [...p.listeners]) {
          if (l.event === event && p.listeners.has(l)) invoke(p, event, l.fn, ...args)
        }
      }
    }
    function diagnose() {
      return { loaded: [...plugins.values()].filter(p => p.active).map(p => p.id), errors: errors.slice() }
    }
    return { api: Object.freeze({ version: VERSION, register }), sync, emit, diagnose }
  }

  root.CrossPetPlugins = { create }
  if (typeof module !== 'undefined') module.exports = { create, MAX_ERRORS }
})(typeof window !== 'undefined' ? window : globalThis)
