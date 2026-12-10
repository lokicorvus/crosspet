// 用户插件：数据目录 plugins/<id>/plugin.js（和 characters/ 一样，启动同步不覆盖），只在主桌宠页面加载。
// 外壳只列文件（清单里的 plugins: [{ id, src }]），加载、分发、记错都在这里。接口和例子见 docs/插件.md
// 插件是用户自己放的代码：回调出错只记下来，不能让桌宠或别的插件跟着坏
(function (root) {
  const MAX_ERRORS = 20
  const EVENTS = ['state', 'quota', 'character', 'click']

  // host：{ say(line), show(pose, ms), character(), current() 正在执行的插件脚本的 id, insert(p, fail) 插入 <script> }
  function create(host) {
    const loaded = [], listeners = [], errors = []
    let running = null   // 正在跑哪个插件的回调：回调里再 on() 时算到它头上
    const fail = (plugin, stage, e) => {
      errors.push({ plugin: plugin || null, stage, message: String((e && e.message) || e), t: Math.round(Date.now() / 1000) })
      if (errors.length > MAX_ERRORS) errors.shift()
    }
    const api = Object.freeze({
      version: 1,
      on(event, fn) {
        if (!EVENTS.includes(event) || typeof fn !== 'function') throw Error(`CrossPet.on: unknown event ${event}`)
        const l = { plugin: running || host.current() || null, event, fn }
        listeners.push(l)
        return () => { const i = listeners.indexOf(l); if (i >= 0) listeners.splice(i, 1) }
      },
      say: line => host.say(line == null ? '' : String(line)),
      show: (pose, ms) => host.show(String(pose), Number(ms) > 0 ? Number(ms) : 5000),
      character: () => host.character(),
    })
    function load(list) {
      for (const p of Array.isArray(list) ? list : []) {
        if (!p || typeof p.id !== 'string' || typeof p.src !== 'string' || loaded.includes(p.id)) continue
        loaded.push(p.id)
        host.insert(p, (stage, e) => fail(p.id, stage, e))
      }
    }
    function emit(event, ...args) {
      for (const l of listeners.slice()) {
        if (l.event !== event) continue
        running = l.plugin
        try { l.fn(...args) } catch (e) { fail(l.plugin, event, e) } finally { running = null }
      }
    }
    const diagnose = () => ({ loaded: loaded.slice(), errors: errors.slice() })
    return { api, load, emit, fail, diagnose }
  }

  root.CrossPetPlugins = { create, MAX_ERRORS, EVENTS }
  if (typeof module !== 'undefined') module.exports = { create, MAX_ERRORS, EVENTS }
})(typeof window !== 'undefined' ? window : globalThis)
