// CrossPet 官方插件 SDK（跑在插件自己的沙箱 iframe 里，先于 main.js 加载——顺序由外壳承载页保证，见 03 草稿）
// 把 postMessage RPC（喊话-代办-回话）封装成 ctx 对象；真实能力全在主窗运行间手里，这里只是代理。
// 入口约定：main.js 是 ESM，export default { activate(ctx) }；承载页 import 后调 CrossPetSDK.boot(mod.default)。
;(function (root) {
  'use strict'
  const PARENT = root.parent
  let seq = 0, myId = null, bootModule = null, pendingActivate = null, handle = null, gotActivate = false  // boot() 传进来的模块、activate 返回的清理对象；gotActivate：activate 去重（运行时 mounting 期间重发防丢）
  const pending = new Map()    // callId → {resolve, reject, timer}
  const subs = new Map()       // subId → {pattern, fn, once}
  const timerFns = new Map()   // 本地 id → 用户回调（主窗到点经 RPC 喊回来）
  const timerRemote = new Map()// 本地 id → 主窗 timerId（清除时用）

  /** 向主窗喊话。副作用：postMessage（只发给 parent，源隔离） */
  function send(msg) { try { PARENT.postMessage(Object.assign({ __cpe: 1, plugin: myId }, msg), '*') } catch {} }

  /** 发一条 RPC 并等回话。输出：Promise。超时 reject（带 reason），不崩 */
  function rpc(method, args, timeoutMs = 5000) {
    return new Promise((resolve, reject) => {
      const id = 'c' + (++seq)
      const timer = setTimeout(() => { pending.delete(id); reject(Object.assign(new Error('rpc-timeout:' + method), { reason: 'rpc-timeout' })) }, timeoutMs)
      pending.set(id, { resolve, reject, timer })
      send({ kind: 'call', method, args: args || {}, id })
    })
  }

  /** 通配匹配（和主窗同一套规则：* 匹配任意）。纯函数 */
  function match(pattern, name) {
    if (pattern === '*') return true
    return new RegExp('^' + String(pattern).replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$').test(name)
  }

  /**
   * 分发一条事件给本地订阅。回调限时 50ms 的实现：记录开始时间、回调返回后检查耗时、超 50ms 记警告。
   * 注意：JS 单线程无法抢占——这是「事后警告」不是硬中断；异步回调只量同步段。
   * 副作用：调用户 fn、可能 rpc log.warn。
   */
  function deliver(e) {
    for (const [subId, sub] of [...subs]) {
      if (!match(sub.pattern, e.name)) continue
      const t0 = performance.now()
      try {
        const r = sub.fn(e)
        if (r && typeof r.catch === 'function') r.catch(err => rpc('log.error', { msg: '事件回调出错：' + (err?.message || err) }).catch(() => {}))
      } catch (err) {
        rpc('log.error', { msg: '事件回调出错：' + (err?.message || err) }).catch(() => {})
      }
      const dt = performance.now() - t0
      if (dt > 50) rpc('log.warn', { msg: `事件回调耗时 ${Math.round(dt)}ms，超过 50ms 预算（${e.name}）` }).catch(() => {})
      if (sub.once) { subs.delete(subId); rpc('offEvent', { subId }).catch(() => {}) }
    }
  }

  /** 组装 ctx（插件作者拿到的全部能力；每个方法背后都是一次经权限校验的 RPC） */
  function makeCtx() {
    const ctx = {
      /** 订阅事件（通配）。输入：pattern、fn。输出：退订函数。副作用：本地登记 + 主窗 onEvent 登记 */
      onEvent(pattern, fn) {
        const subId = 's' + (++seq)
        subs.set(subId, { pattern, fn, once: false })
        rpc('onEvent', { pattern, subId }).catch(() => {})
        return () => { subs.delete(subId); rpc('offEvent', { subId }).catch(() => {}) }
      },
      /** 只订阅一次（收到即退订）。输入/输出同 onEvent */
      onceEvent(pattern, fn) {
        const subId = 's' + (++seq)
        subs.set(subId, { pattern, fn, once: true })
        rpc('onEvent', { pattern, subId }).catch(() => {})
        return () => { subs.delete(subId); rpc('offEvent', { subId }).catch(() => {}) }
      },
      pet: {
        /** 请求姿态（pet:pose；主窗仲裁+限频；缺图走现有回退不报错）。输出：{ok} 或 {ok:false,reason} */
        playPose: (pose, opts) => rpc('pet.playPose', { pose, opts }),
        /** 气泡台词（pet:bubble；每角色 ≤1 条/3s）。输出同上 */
        say: (text, opts) => rpc('pet.say', { text, opts }),
        /** 当前角色/皮肤/姿态/会话数快照（只读，events 权限） */
        getState: () => rpc('pet.getState', {}),
      },
      audio: {
        /** 播自己包内 assets 的音频（audio:play；转发外壳；外壳未实现回 {ok:false,reason:'not-ready'}） */
        play: (path, opts) => rpc('audio.play', { path, opts }),
        stop: () => rpc('audio.stop', {}),
      },
      storage: {
        /** 私有存储（storage；经外壳落 plugins/<id>/data.json，配额 1MB，跨插件不可读） */
        get: key => rpc('storage.get', { key }),
        set: (key, value) => rpc('storage.set', { key, value }),
        delete: key => rpc('storage.delete', { key }),
        keys: () => rpc('storage.keys', {}),
      },
      bus: {
        /** 插件间发消息：主窗强制加 custom:<本插件id>: 前缀，payload ≤64KB */
        emit: (name, data) => rpc('bus.emit', { name, data }),
        /** 听别的插件：name 用全名，如 "custom:pet-mail:mail:new" */
        on: (name, fn) => ctx.onEvent(name, fn),
      },
      log: {
        info: msg => rpc('log.info', { msg: String(msg) }).catch(() => {}),
        warn: msg => rpc('log.warn', { msg: String(msg) }).catch(() => {}),
        error: msg => rpc('log.error', { msg: String(msg) }).catch(() => {}),
      },
      /**
       * 托管 setTimeout：返回本地 id；本地不真正计时——主窗到点经 RPC（kind:"timer"）喊回来再调 fn。
       * 为什么：卸载时主窗清掉全部登记 + 销毁 iframe，回调不可能残留；省电休眠也由主窗统一暂停/恢复。
       */
      setTimeout(fn, ms) {
        const local = 't' + (++seq)
        timerFns.set(local, fn)
        rpc('timer.set', { ms, repeat: false, localId: local })
          .then(r => timerRemote.set(local, r.timerId))
          .catch(() => timerFns.delete(local))
        return local
      },
      /** 托管 setInterval：同上，重复触发直到 clearTimeout/卸载 */
      setInterval(fn, ms) {
        const local = 't' + (++seq)
        timerFns.set(local, fn)
        rpc('timer.set', { ms, repeat: true, localId: local })
          .then(r => timerRemote.set(local, r.timerId))
          .catch(() => timerFns.delete(local))
        return local
      },
      clearTimeout(local) {
        timerFns.delete(local)
        const remote = timerRemote.get(local)
        if (remote) rpc('timer.clear', { timerId: remote }).catch(() => {})
        timerRemote.delete(local)
      },
      clearInterval(local) { ctx.clearTimeout(local) },
      // UI 菜单注册/更新/注销（menu 权限）。输入：item={id,name,icon,order,action}；输出：{ok} 或 {ok:false,reason,message}
      registerMenu: item => rpc('ui.registerMenu', { item }).catch(e => ({ ok: false, reason: e.reason || 'bad-menu', message: e.message })),
      updateMenu: (id, patch) => rpc('ui.updateMenu', { id, patch }).catch(e => ({ ok: false, reason: e.reason || 'bad-menu', message: e.message })),
      unregisterMenu: id => rpc('ui.unregisterMenu', { id }).catch(e => ({ ok: false, reason: e.reason || 'bad-menu', message: e.message })),
      ui: {
        registerMenu: item => rpc('ui.registerMenu', { item }).catch(e => ({ ok: false, reason: e.reason || 'bad-menu', message: e.message })),
        updateMenu: (id, patch) => rpc('ui.updateMenu', { id, patch }).catch(e => ({ ok: false, reason: e.reason || 'bad-menu', message: e.message })),
        unregisterMenu: id => rpc('ui.unregisterMenu', { id }).catch(e => ({ ok: false, reason: e.reason || 'bad-menu', message: e.message })),
      },
      // 阶段2：打开一个面板（panel 权限）。输入：spec={id,title,icon,contentUrl,width,height}；输出：{ok} 或 {ok:false,reason,message}
      openPanel: spec => rpc('ui.openPanel', { spec }).catch(e => ({ ok: false, reason: e.reason || 'phase2' })),
      net: { fetch: (url, init) => rpc('net.fetch', { url, init, domain: (() => { try { return new URL(url).host } catch { return '' } })() }).catch(e => ({ ok: false, reason: e.reason || 'phase2' })) },
      secrets: { handle: key => rpc('secrets.handle', { key }).catch(e => ({ ok: false, reason: e.reason || 'phase2' })) },
      characters: {
        register: dir => rpc('characters.register', { dir }).catch(e => ({ ok: false, reason: e.reason || 'phase2' })),
        unregister: id => rpc('characters.unregister', { id }).catch(e => ({ ok: false, reason: e.reason || 'phase2' })),
      },
    }
    return ctx
  }

  /** 收到 activate：调用户 activate(ctx) → 回 ready；抛错 → 报 crashed（主窗计崩溃，3 次自动禁用）。
   *  返回值兼容两种清理写法：{deactivate()} 对象（规范承诺形式）或直接返回清理函数（归一化为对象）。 */
  async function runActivate() {
    try {
      handle = (await bootModule.activate(makeCtx())) || null
      if (typeof handle === 'function') handle = { deactivate: handle }   // 裸函数清理也认：归一化成 {deactivate}，两种写法都不白写
      send({ kind: 'call', method: 'ready', id: 'a' + (++seq) })
    } catch (err) {
      send({ kind: 'call', method: 'crashed', args: { message: String(err?.message || err) }, id: 'x' + (++seq) })
    }
  }
  /** 收到 deactivate：调用户清理（本地也守 1 秒；主窗 1s 到点无论如何强制回收）→ 回 deactivated */
  async function runDeactivate() {
    const done = (async () => { try { await handle?.deactivate?.() } catch {} })()
    await Promise.race([done, new Promise(r => setTimeout(r, 950))])
    subs.clear(); timerFns.clear(); timerRemote.clear()
    send({ kind: 'call', method: 'deactivated', id: 'd' + (++seq) })
  }

  // 只认主窗喊的话（event.source 校验）；信封 __cpe:1
  root.addEventListener('message', e => {
    if (e.source !== PARENT) return
    const m = e.data
    if (!m || m.__cpe !== 1) return
    if (m.kind === 'reply') {
      const p = pending.get(m.id)
      if (!p) return
      pending.delete(m.id); clearTimeout(p.timer)
      if (m.error) p.reject(Object.assign(new Error(m.error.message || m.error.reason), { reason: m.error.reason }))
      else p.resolve(m.result)
    } else if (m.kind === 'activate') {
      if (gotActivate) return   // 运行时 mounting 期间重发防丢；只认首条，避免用户 activate 被调两次
      gotActivate = true
      myId = m.plugin || null
      if (bootModule) runActivate(); else pendingActivate = m   // main.js 还没 import 完：先记下
    } else if (m.kind === 'deactivate') {
      runDeactivate()
    } else if (m.kind === 'event') {
      deliver(m.event)
    } else if (m.kind === 'timer') {
      const fn = timerFns.get(m.localId)
      if (fn) { try { fn() } catch (err) { rpc('log.error', { msg: '定时器回调出错：' + (err?.message || err) }).catch(() => {}) } }
    }
  })
  // 未捕获错误只记日志（不算崩溃，免得误伤；activate 抛错才计崩溃）
  root.addEventListener('error', e => { try { rpc('log.error', { msg: '未捕获错误：' + (e.message || '') }).catch(() => {}) } catch {} })

  /** 承载页调：import main.js 后把模块交给 SDK。若 activate 已先到，立刻补跑 */
  root.CrossPetSDK = {
    version: '1.0.0',
    boot(mod) {
      bootModule = mod && typeof mod.activate === 'function' ? mod : { activate: async () => {} }
      if (pendingActivate) { pendingActivate = null; runActivate() }
    },
  }
})(typeof window !== 'undefined' ? window : globalThis)