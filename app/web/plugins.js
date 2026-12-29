// 基于 hechuan9 的 #71。只在主窗口创建，宿主先筛选已启用的文件，再 sync。
// 本地可信脚本与页面同权。版本和实例检查负责兼容性和卸载，不能充当沙箱。
;(function (root) {
  const VERSION = 1, MAX_ERRORS = 20
  // 能跑的插件接口版本。以后加 v2 是在这里多加一个，1 一直留着：去掉它，用户装的插件会在更新后一起停掉（tests/plugin_survival.test.js 会拦）
  const SUPPORTED = [1]
  const words = s => s.split(/\s+/)
  const capabilities = {
    on: words('plugin.ready pet.pat pet.poke pet.poseChanged pet.bubbleShown pet.bubbleHidden pet.greeted pet.characterChanged skin.changed task.started task.activity task.finished task.inputRequested task.inputCleared task.compactStarted task.compactFinished task.subagentStarted task.subagentFinished sessions.changed pets.changed quota.changed quota.recovered app.suspended app.resumed settings.changed config.changed locale.changed state click character quota'),
    read: words('app.capabilities app.version app.runtime panel.state pets.list pet.state characters.list skins.list poses.list poses.has reminder.pending task.snapshot sessions.list quota.snapshot settings.public config.values locale.current dev.trace storage.snapshot assets.resolve'),
    override: words('interaction.response idle.pool idle.schedule sleep.policy pet.presentation pet.timing pet.line pet.bubble greeting.choice character.alias skin.choose route.responders task.presentation task.celebration quota.alert quota.reaction reminder.schedule effects.budget settings.overlay'),
    request: words('badge.update command.run panel.open panel.refresh panel.close pet.show pet.say character.select skin.wear reminder.show reminder.enqueue reminder.cancel settings.open config.set config.reset dev.preview storage.set storage.delete'),
    add: words('commands.item ui.menu ui.panel ui.badge assets.image calendar.event reminder.kind ui.settings locale.strings dev.scenario storage.migration timers.after timers.every timers.at'),
  }
  const copy = x => x == null ? x : typeof structuredClone === 'function' ? structuredClone(x) : JSON.parse(JSON.stringify(x))
  const object = x => !!x && typeof x === 'object' && !Array.isArray(x)
  const keyOK = s => typeof s === 'string' && /^[\w.-]{1,80}$/.test(s) && !['__proto__','constructor','prototype'].includes(s)
  const ok = value => ({ ok: true, value }), no = reason => ({ ok: false, reason })
  const valid = (field, v) => {
    switch (field.type) {
      case 'boolean': return typeof v === 'boolean'
      case 'integer':
      case 'number': {
        if (!Number.isFinite(v) || v < (field.min ?? -1e9) || v > (field.max ?? 1e9)) return false
        if (field.type==='integer' && !Number.isSafeInteger(v)) return false
        if (field.step == null) return true
        const steps = (v - (field.min ?? 0)) / field.step
        return Number.isFinite(steps) && Math.abs(steps-Math.round(steps)) < 1e-7
      }
      case 'select': return typeof v === 'string' && Array.isArray(field.options) && field.options.includes(v)
      case 'range': {
        if (!Number.isFinite(v) || v < field.min || v > field.max) return false
        if (field.step == null) return true
        const steps = (v - field.min) / field.step
        return Number.isFinite(steps) && Math.abs(steps-Math.round(steps)) < 1e-7
      }
      case 'text': return typeof v === 'string' && v.length <= 300
      default: return false
    }
  }
  const labelOK = v => typeof v === 'string' || (object(v) && Object.keys(v).length>0 &&
    Object.entries(v).every(([k,x])=>['zh-Hans','zh-Hant','en','ja'].includes(k) && typeof x==='string'))
  function settingOK(s) {
    const numeric = s.type==='integer' || s.type==='number' || s.type==='range'
    const condition = s.visibleWhen
    if (!labelOK(s.label) || (s.description!=null && !labelOK(s.description)) ||
        (s.group!=null && !labelOK(s.group))) return false
    if (condition!=null && (!object(condition) || !keyOK(condition.id) || condition.id===s.id ||
        !['boolean','number','string'].includes(typeof condition.value))) return false
    if (numeric) {
      const number = s.type==='integer' ? Number.isSafeInteger : Number.isFinite
      if ([s.min,s.max,s.step].some(x=>x!=null && !number(x)) || (s.step!=null && s.step<=0)) return false
    }
    if (s.type==='range' && (!Number.isFinite(s.min) || !Number.isFinite(s.max) || s.min>=s.max)) return false
    if (s.suffix!=null && (typeof s.suffix!=='string' || s.suffix.length>8)) return false
    if (s.type==='select' && (!Array.isArray(s.options) || !s.options.every(x=>typeof x==='string'))) return false
    return valid(s,s.default)
  }
  function create(host, doc = document) {
    const plugins = new Map(), pending = new Map(), errors = [], trace = []
    let source = null, inRule = false, depth = 0, generation = 0
    function fail(p, stage, line) {
      p.error = { stage, line: Number(line) || 0 }
      // 诊断不带路径、异常正文或事件参数。
      errors.push({ plugin: p.id, stage, t: Math.round(Date.now() / 1000) })
      if (errors.length > MAX_ERRORS) errors.shift()
      host.changed?.('error')
    }
    function invoke(p, stage, fn, ...args) {
      const before = source
      try {
        source = p
        const result = fn(...copy(args))
        if (result?.then) Promise.resolve(result).catch(() => fail(p, stage))
      } catch { fail(p, stage) } finally { source = before }
    }
    function active() { return [...plugins.values()].filter(p => p.active) }
    function entries(kind) {
      const out = []
      for (const p of active()) for (const item of p.items) if (item.kind === kind) out.push({ p, spec:item.spec })
      return out
    }
    function emit(event, ...args) {
      if (depth > 6) return
      depth++
      try {
        for (const p of active()) {
          if (p === source || (event.startsWith('task.') && args[0]?.ts * 1000 < p.started)) continue
          for (const l of [...p.listeners])
            if (l.event === event && p.active && p.listeners.has(l)) invoke(p, event, l.fn, ...args)
        }
      } finally { depth-- }
    }
    // 规则只能返回本选择点支持的字段。依次叠加，后面无效的规则不能擦掉前面有效的结果。
    function choose(point, event, defaults, check, target = host.target?.()) {
      const current = { ...defaults }, owners = {}
      if (inRule) return { current, owners }
      const rules = []
      for (const p of active()) for (const r of p.rules) {
        if (r.point !== point) continue
        if (Object.entries(r.match).every(([k,v]) => (Object.hasOwn(event,k) ? event[k] : target?.[k]) === v))
          rules.push({ p, r })
      }
      inRule = true
      try {
        for (const {p,r} of rules.sort((a,b) => a.r.specific - b.r.specific)) {
          try {
            const patch = r.fn(copy({ event, target, defaults, current, state:host.read?.('pet.state') }))
            if (patch === undefined) continue
            if (patch?.then) { Promise.resolve(patch).catch(()=>{}); throw Error() }
            if (!object(patch)) throw Error()
            const applied = []
            for (const [k,v] of Object.entries(patch)) {
              if (!Object.hasOwn(defaults,k) || !check(k,v)) { fail(p,point); continue }
              current[k] = copy(v); owners[k] = p; applied.push(k)
            }
            if (applied.length) {
              trace.push({ id:p.id, point, fields:applied, ts:Date.now()/1000 })
              if (trace.length > 40) trace.shift()
            }
          } catch { fail(p,point) }
        }
      } finally { inRule = false }
      return { current, owners }
    }
    function loadData(id) {
      try {
        const x = JSON.parse(localStorage.getItem('crosspet-plugin:' + id))
        if (object(x?.values) && object(x.config) && Number.isSafeInteger(x.version)) return x
      } catch {}
      return { values:{}, config:{}, version:0 }
    }
    function persist(p, next) {
      const text = JSON.stringify(next)
      if (text.length > 262144) return no('limit')
      if (p.active) { localStorage.setItem('crosspet-plugin:' + p.id, text); host.stored?.() }
      else p.dirty = true
      p.data = JSON.parse(text)
      return ok()
    }
    function fields(p) { return [...p.items].filter(x => x.kind === 'ui.settings').map(x=>x.spec) }
    function values(p) {
      return Object.fromEntries(fields(p).map(f=>[f.id, valid(f,p.data.config[f.id]) ? p.data.config[f.id] : f.default]))
    }
    function displayFields(p) {
      const config = values(p)
      const lang = host.read?.('locale.current') || 'zh-Hans'
      const local = text => typeof text==='string' || !text ? text :
        text[lang] ?? (lang==='ja' ? text.en : undefined) ?? text['zh-Hans'] ?? text.en ?? text['zh-Hant'] ?? text.ja
      return fields(p).filter(f=>!f.visibleWhen || (Object.hasOwn(config,f.visibleWhen.id) &&
        config[f.visibleWhen.id]===f.visibleWhen.value)).map(f=>({
        ...f,label:local(f.label),description:local(f.description),group:local(f.group)
      }))
    }
    function notifyConfig(p,id,value) {
      for (const l of [...p.listeners]) if (l.event==='config.changed' && p.listeners.has(l)) invoke(p,l.event,l.fn,{id,value})
    }
    function reset(p,id) {
      if (!p?.active) return no('stale')
      const prior = values(p)
      if (id!==undefined && !Object.hasOwn(prior,id)) return no('invalid')
      const config = id===undefined ? {} : {...p.data.config}
      if (id!==undefined) delete config[id]
      try {
        const result = persist(p,{...p.data,config})
        if (result.ok) {
          for (const [key,value] of Object.entries(values(p))) if (value!==prior[key]) notifyConfig(p,key,value)
          host.changed?.('config')
        }
        return result
      } catch { return no('storage') }
    }
    function configure(p, id, value) {
      const field = fields(p).find(f=>f.id === id)
      if (!p.active || !field || !valid(field,value)) return no('invalid')
      if (values(p)[id] === value) return ok()
      try {
        const result = persist(p,{ ...p.data,config:{...p.data.config,[id]:value} })
        if (result.ok) {
          notifyConfig(p,id,value)
          host.changed?.('config')
        }
        return result
      } catch { return no('storage') }
    }
    function read(p, name, q = {}) {
      if (p.stopped || !capabilities.read.includes(name)) return null
      switch (name) {
        case 'app.capabilities': return copy(capabilities)
        case 'config.values': return values(p)
        case 'storage.snapshot': return copy(p.data.values)
        case 'dev.trace': return copy(trace.filter(x=>x.id===p.id))
        case 'assets.resolve': {
          const file = q?.path
          if (typeof file !== 'string' || !/^assets\/[a-zA-Z0-9_-][\w.-]*\.(png|webp|jpg|mp3|wav|woff2)$/i.test(file)) return null
          return p.src.slice(0,p.src.lastIndexOf('/')+1)+file+'?'+(p.src.split('?')[1] || '')
        }
        default: return copy(host.read(name,q,p))
      }
    }
    function request(p, name, args = {}) {
      if (p.stopped) return no('stale')
      if (inRule || !p.active) return no('busy')
      if (!capabilities.request.includes(name)) return no('unsupported')
      if (!object(args)) return no('invalid')
      if (name==='storage.set' && root.pluginLab?.failWrite) {
        root.pluginLab.failWrite=false
        return no('limit')
      }
      if (name === 'storage.set' || name === 'storage.delete') {
        if (!keyOK(args.key)) return no('invalid')
        try {
          const data = copy(p.data)
          if (name === 'storage.delete') delete data.values[args.key]
          else {
            const value = JSON.stringify(args.value)
            if (value === undefined) return no('invalid')
            data.values[args.key] = JSON.parse(value)
          }
          return persist(p,data)
        } catch { return no('storage') }
      }
      if (name === 'config.reset') return reset(p,args.id)
      if (name === 'config.set') return configure(p,args.id,args.value)
      const before = source
      try { source = p; return host.request(name,copy(args),p) }
      catch { return no('invalid') } finally { source = before }
    }
    function timer(p, kind, spec) {
      const repeat = kind === 'timers.every', at = kind === 'timers.at'
      const delay = at ? spec.at - Date.now() : spec.ms
      if (typeof spec.run !== 'function' || !Number.isFinite(delay) || (!at && delay < (repeat ? 100 : 0))) throw Error('timer')
      const target = spec.target ?? (kind==='timers.after' ? host.target?.() : null)
      let token, due = Date.now()+Math.max(0,delay)
      const cancel = () => { clearTimeout(token); p.timers.delete(cancel) }
      const arm = () => { token = setTimeout(fire,Math.min(2147483647,Math.max(0,due-Date.now()))) }
      function fire() {
        if (p.stopped) return
        if (target && !host.validTarget(target)) { cancel(); return }
        if (Date.now()<due) { arm(); return }
        if (repeat) { due = Date.now()+delay; arm() } else cancel()
        if (p.active && (!repeat || !host.hidden?.())) invoke(p,kind,spec.run)
      }
      p.timers.set(cancel,arm)
      if (p.active) arm()
      return cancel
    }
    function add(p,kind,spec) {
      if (p.stopped) return ()=>{}
      if (inRule || !capabilities.add.includes(kind) || !object(spec)) throw Error('ctx.add')
      if (kind.startsWith('timers.')) return timer(p,kind,spec)
      if (kind === 'storage.migration') {
        if (p.active || !Number.isSafeInteger(spec.version) || spec.version<1 || typeof spec.run!=='function') throw Error('migration')
        if (spec.version>p.data.version) {
          const next=spec.run(copy(p.data.values))
          if (next?.then) { Promise.resolve(next).catch(()=>{}); throw Error('async migration') }
          if (!object(next) || !persist(p,{...p.data, values:next,version:spec.version}).ok) throw Error('migration')
        }
        return ()=>{}
      }
      if (!keyOK(spec.id) || [...p.items].some(x=>x.kind===kind && x.spec.id===spec.id)) throw Error('id')
      // 面板与命令的回调不离开主窗口，只把校验过的视图交给外壳。
      const s=root.CrossPetPanelHost?.kinds.includes(kind) ? root.CrossPetPanelHost.spec(kind,spec) : copy(spec)
      if (kind==='ui.badge' && (!PluginPets.check(s) || !host.validTarget(s.target) ||
          ![...p.items].some(x=>x.kind==='commands.item' && x.spec.id===s.command))) throw Error('badge')
      if (kind==='assets.image' && (typeof s.path!=='string' || !/^assets\/[a-zA-Z0-9_-]{1,80}\.(png|webp|jpg|jpeg)$/.test(s.path))) throw Error('image')
      if (kind==='ui.settings' && !settingOK(s)) throw Error('settings')
      if (kind==='dev.scenario' || kind==='calendar.event' || kind==='reminder.kind') {
        if (s.pose!=null && typeof s.pose!=='string') throw Error('pose')
        if (s.text!=null && (typeof s.text!=='string' || s.text.length>300)) throw Error('text')
      }
      if (kind==='calendar.event' && !/^\d\d-\d\d$/.test(s.date)) throw Error('date')
      if (kind==='reminder.kind' && (!Number.isFinite(s.minutes) || s.minutes < 1)) throw Error('minutes')
      if (kind==='locale.strings' && !object(s.strings)) throw Error('strings')
      if (kind==='dev.scenario' && typeof s.pose!=='string') throw Error('pose')
      const item={kind,spec:s}
      p.items.add(item)
      if (p.active) host.changed?.('items')
      return () => { if (p.items.delete(item) && p.active) host.changed?.('items') }
    }
    function context(p) {
      return Object.freeze({
        id:p.id, signal:p.controller.signal,
        on(event,fn) {
          if (!capabilities.on.includes(event) || typeof fn!=='function' || inRule) throw Error('ctx.on')
          const l={event,fn}
          if (!p.stopped) p.listeners.add(l)
          return ()=>p.listeners.delete(l)
        },
        read:(name,q)=>read(p,name,q),
        request:async (name,args)=>{
          const result=await request(p,name,args)
          if (root.pluginLab) root.pluginLab.report(name,result)
          return result
        },
        add:(kind,spec)=>add(p,kind,spec),
        override(point,match,fn) {
          if (typeof match === 'function') { fn=match; match={} }
          if (inRule || !capabilities.override.includes(point) || !object(match) || typeof fn!=='function') throw Error('ctx.override')
          const specific = (match.petId ? 4:0)+(match.skin!=null?2:0)+(match.character?1:0)
          const r={point,match:copy(match),fn,specific}
          if (!p.stopped) p.rules.add(r)
          if (p.active) host.changed?.('rules')
          return ()=>{ if(p.rules.delete(r) && p.active)host.changed?.('rules') }
        },
        say(line) {
          if (host.request) return request(p,'pet.say',{text:line})
          if (!p.stopped) host.say(String(line ?? ''))
        },
        show(pose,ms) {
          if (host.request) return request(p,'pet.show',{pose,ms})
          if (!p.stopped) host.show(String(pose),Number(ms)>0?Number(ms):5000)
        },
        character:()=>p.stopped?null:copy(host.character()),
        t:key=>{
          if (p.stopped) return null
          const item=[...p.items].find(x=>x.kind==='locale.strings' && x.spec.id===key)
          const strings=item?.spec.strings
          const lang = host.read('locale.current')   // 插件没写日文时先用英文
          return strings?.[lang] ?? (lang==='ja' ? strings?.en : undefined) ?? strings?.['zh-Hans'] ?? key
        },
      })
    }

    function stop(p) {
      if (p.stopped) return
      p.stopped=true; p.active=false
      clearTimeout(p.deadline)
      pending.delete(p.script)
      p.script.remove()
      p.listeners.clear(); p.rules.clear(); p.items.clear()
      for (const cancel of p.timers.keys()) cancel()
      p.controller.abort()
      host.detach?.(p)
      if (p.dispose) invoke(p,'dispose',p.dispose)
    }
    // 同名旧文件即使迟到也不能重新接管这个 id。入口在脚本顶层只注册一次。
    function register(def) {
      const p=pending.get(doc.currentScript)
      if (p) p.def='def' in p ? null : def
    }
    function load(id,src) {
      const script=doc.createElement('script')
      const p={ id,src,script,instance:++generation,active:false,stopped:false,listeners:new Set(),rules:new Set(),items:new Set(),
        timers:new Map(),controller:new AbortController(),data:loadData(id) }
      plugins.set(id,p)
      pending.set(script,p)
      const reject=(stage,line)=>{ if (!p.stopped) { stop(p); fail(p,stage,line) } }
      p.deadline=setTimeout(()=>reject('timeout'),10000)
      script.onload=async ()=>{
        if (!pending.delete(script)) return
        const def=p.def
        delete p.def
        try {
          if (!def || typeof def.activate!=='function') return reject('register')
          if (!SUPPORTED.includes(def.apiVersion)) {
            reject('version')
            if (p.error) p.error.newer=def.apiVersion>VERSION   // 设置里说清是该更新 CrossPet，还是插件写错了
            return
          }
          const result=def.activate(context(p))
          const dispose=result?.then ? await result : result
          if (dispose!=null && typeof dispose!=='function') throw Error('Expected a cleanup function')
          if (p.stopped) { if (dispose) invoke(p,'dispose',dispose); return }
          p.dispose=dispose
          clearTimeout(p.deadline)
          p.active=true
          if (p.dirty && !persist(p,p.data).ok) return reject('storage')
          p.started=Date.now()
          for (const arm of p.timers.values()) arm()
          host.changed?.('start')
          for (const l of [...p.listeners]) if (l.event==='plugin.ready' && p.listeners.has(l)) invoke(p,l.event,l.fn,{id})
        } catch { reject('activate') }
      }
      script.onerror=()=>reject('load')
      script.src=src
      doc.body.appendChild(script)
    }
    doc.defaultView?.addEventListener('error',e=>{
      for (const p of plugins.values()) {
        if (p.stopped || p.script.src!==e.filename) continue
        if (pending.has(p.script)) stop(p)
        fail(p,'run',e.lineno)
      }
    })
    function sync(list) {
      const files=new Map(list.map(({id,src})=>[id,src]))
      let changed=false
      for (const [id,p] of plugins) {
        if (files.get(id)===p.src) continue
        plugins.delete(id)
        stop(p)
        changed=true
      }
      for (const [id,src] of files) if (!plugins.has(id)) { load(id,src); changed=true }
      if (changed) {
        // 文件加载顺序和热更不会改变用户启用的先后顺序。
        const ordered=[...files.keys()].map(k=>plugins.get(k))
        plugins.clear()
        for (const p of ordered) plugins.set(p.id,p)
        host.changed?.('sync')
      }
    }
    function diagnose() { return { loaded:active().map(p=>p.id), errors:errors.slice() } }
    function info(id) {
      const p=plugins.get(id)
      return p ? { instance:p.instance,status:p.active?'active':p.stopped?'failed':'starting',error:p.error,
        fields:displayFields(p),config:values(p),scenarios:[...p.items].filter(x=>x.kind==='dev.scenario').map(x=>x.spec.id),
        panels:[...p.items].filter(x=>x.kind==='ui.panel'&&x.spec.menuLabel).map(x=>({id:x.spec.id,label:x.spec.menuLabel})),
        rules:[...new Set([...p.rules].map(r=>r.point))],trace:trace.filter(t=>t.id===id).slice(-5) } : {status:'off'}
    }
    function debug() {
      return [...plugins.keys()].map(id=>{
        const { status,error,rules,scenarios,trace }=info(id)
        return { id,status,error,rules,scenarios,trace,instance:plugins.get(id).instance }
      })
    }
    function render(p,fn) {
      if (inRule || !p.active) throw Error('panel render')
      inRule=true
      try { return fn() } finally { inRule=false }
    }
    return { api:Object.freeze({version:VERSION,register}), sync,emit,choose,entries,diagnose,info,debug,render,report:fail,
      get:id=>plugins.get(id), configure, reset, request, get running(){return plugins.size>0} }
  }
  root.CrossPetPlugins={create}
  if (typeof module!=='undefined') module.exports={create,MAX_ERRORS,SUPPORTED,capabilities}
})(typeof window!=='undefined'?window:globalThis)
