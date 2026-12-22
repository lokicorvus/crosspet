// CrossPet 社区插件运行时（网页层，只写一份；外壳只做薄系统接口，见 docs/架构.md 铁律）
// 插件跑在沙箱 iframe（隔离小房间）：sandbox="allow-scripts"、无 same-origin，
// 与主页面经 postMessage RPC（喊话-代办-回话）通信；权限校验/仲裁/限频全在本文件。
// 销毁 iframe 即彻底回收（浏览器保证：定时器/监听/内存全清）。
// 隐私红线：事件与日志绝不带对话内容；storage 内容不进事件流（只经外壳代办落文件）。
// node 可测：顶层不执行任何 DOM 操作；createPluginRuntime 接受 transport/shell/page/now 注入。
;(function (root) {
  'use strict'

  const CORE_API = '1.1.0'   // 核心插件 API 版本（semver：三段版本号），独立于应用版本
  // 权限白名单：未声明即拒绝。net 权限精确到域名（net:example.com 或 net:https://example.com）
  const PERMISSIONS = ['events', 'pet:pose', 'pet:bubble', 'audio:play', 'storage', 'secrets', 'ui:menu', 'ui:panel', 'characters:register']
  const ID_RE = /^[a-z0-9][a-z0-9-]{1,63}$/   // 插件 id：2~64 位小写字母/数字/连字符，首位不能是连字符
  const NET_RE = /^net:(https:\/\/)?[a-z0-9][a-z0-9.-]*$/i

  /** 解析三段版本号 → [major, minor, patch]；不合法返回 null。纯函数，无副作用 */
  function parseVer(v) {
    const m = String(v || '').match(/^(\d+)\.(\d+)(?:\.(\d+))?/)
    return m ? [+m[1], +m[2], +(m[3] || 0)] : null
  }

  /**
   * api 范围兼容判断（规范 §3.2 / §5.4）。
   * 输入：range（如 "^1.0" / "~1.0" / "1.0.0" / "*"），core（核心版本，默认 1.0.0）
   * 输出：boolean。^ 允许同 major 向上；~ 锁定 major.minor；裸版本按前缀精确。
   * 不兼容 → 清单标记「需要更新」，不加载。纯函数。
   */
  function apiCompatible(range, core = CORE_API) {
    const c = parseVer(core); if (!c) return false
    const r = String(range || '').trim()
    if (r === '*' || r === '1' || r === '1.x') return c[0] === 1
    const m = r.match(/^([\^~]?)\s*(\d+)\.(\d+)(?:\.(\d+))?$/)
    if (!m) return false
    const op = m[1], maj = +m[2], min = +m[3], pat = m[4] != null ? +m[4] : null
    if (maj !== c[0]) return false
    if (op === '^') return c[1] > min || (c[1] === min && (pat == null || c[2] >= pat))
    if (op === '~') return c[1] === min && (pat == null || c[2] >= pat)
    return c[1] === min && (pat == null || c[2] === pat)
  }

  // ---- 菜单契约 MENU-06（v1.1 §10.6）：上限与拒载 ----
  const MENU_MAX_LEAVES = 12, MENU_MAX_DEPTH = 2, MENU_ITEM_LABEL_MAX = 20
  const cps = s => [...String(s ?? '')]
  const labelLen = l => typeof l === 'string' ? cps(l).length
    : Math.max(0, ...Object.values(l || {}).map(v => cps(v).length))
  function menuDepth(tree, id) {
    let d = 1, cur = tree.get(id); const seen = new Set([id])
    while (cur && cur.parent != null) { if (seen.has(cur.parent)) return 99; seen.add(cur.parent); d++; cur = tree.get(cur.parent) }
    return d
  }
  function menuCheck(tree, item) {
    if (!item || typeof item.id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(item.id)) return '菜单项 id 不合法（小写字母/数字/连字符、首位非连字符、≤64 位）'
    if (item.separator !== true) {
      if (!labelLen(item.label)) return `菜单项 ${item.id} 缺少 label`
      if (labelLen(item.label) > MENU_ITEM_LABEL_MAX) return `菜单越限：${item.id} label ${labelLen(item.label)} 字 > ${MENU_ITEM_LABEL_MAX}`
    }
    if (item.scope != null && (!Array.isArray(item.scope) || !item.scope.length || item.scope.some(s => !['main', 'companion', 'tray'].includes(s)))) return `菜单项 ${item.id} scope 不合法（main/companion/tray 非空数组）`
    if (item.icon != null && (typeof item.icon !== 'string' || !item.icon.startsWith('assets/') || item.icon.includes('..'))) return `菜单项 ${item.id} icon 须为包内 assets/ 路径且禁 ..`
    if (item.parent != null && !tree.has(item.parent)) return `菜单项 ${item.id} parent 未注册：${item.parent}`
    const d = menuDepth(tree, item.id)
    if (d > MENU_MAX_DEPTH) return `菜单越限：${item.id} 深度 ${d} > ${MENU_MAX_DEPTH}（根下最多 2 层）`
    const leaves = [...tree.values()].filter(x => x.separator !== true).length
    if (leaves > MENU_MAX_LEAVES) return `菜单越限：叶子数 ${leaves} > ${MENU_MAX_LEAVES}`
    return null
  }
  function checkStaticMenu(list) {
    if (!Array.isArray(list)) return 'contributes.menu 必须是数组'
    const tree = new Map()
    for (const it of list) { if (!it || tree.has(it.id)) return `contributes.menu id 重复或缺失：${it && it.id}`; tree.set(it.id, { ...it }) }
    for (const it of tree.values()) { const err = menuCheck(tree, it); if (err) return err }
    return null
  }
  function menuSubtree(tree, id) {
    const out = [id]; let grew = true
    while (grew) { grew = false; for (const [k, v] of tree) if (v.parent != null && out.includes(v.parent) && !out.includes(k)) { out.push(k); grew = true } }
    return out
  }

  /**
   * 清单校验器（规范 §3.2）。输入：plugin.json 解析出的对象。
   * 输出：{ok, errors[], manifest}。errors 是给人看的中文错误（设置页展示）。
   * 纯函数，不加载任何东西。注意：规范说 events 权限「默认隐含」，本期按更严的
   * 「未声明即拒绝」执行——示例插件都显式声明 events。
   */
  function validateManifest(m) {
    const errors = []
    if (!m || typeof m !== 'object' || Array.isArray(m)) return { ok: false, errors: ['清单不是 JSON 对象'], manifest: null }
    if (m.manifestVersion !== 1) errors.push('manifestVersion 必须是 1')
    if (typeof m.id !== 'string' || !ID_RE.test(m.id)) errors.push('id 不合法（2~64 位小写字母/数字/连字符，首位不能是连字符）')
    if (!['asset', 'script', 'adapter'].includes(m.type)) errors.push('type 必须是 asset / script / adapter')
    if (m.type === 'script' && (typeof m.main !== 'string' || !/\.js$/.test(m.main) || m.main.includes('..'))) errors.push('script 插件必须有 main（包内 .js 入口，不许越出包目录）')
    if (typeof m.version !== 'string' || !/^\d+\.\d+\.\d+$/.test(m.version)) errors.push('version 必须是三段版本号（如 1.0.0）')   // 严格三段（parseVer 对 api 范围宽松，这里不放宽）
    if (!apiCompatible(m.api)) errors.push(`api 范围「${m.api}」与核心 ${CORE_API} 不兼容（需要更新）`)
    if (m.permissions != null) {
      if (!Array.isArray(m.permissions)) errors.push('permissions 必须是数组')
      else for (const p of m.permissions) if (!PERMISSIONS.includes(p) && !NET_RE.test(String(p))) errors.push(`未知权限：${p}`)
    }
    if (m.events != null && (!Array.isArray(m.events) || m.events.some(e => typeof e !== 'string'))) errors.push('events 必须是字符串数组（订阅过滤，支持通配 *）')
    for (const k of ['characters', 'hosts']) {
      if (m[k] != null && m[k] !== '*' && (!Array.isArray(m[k]) || m[k].some(x => typeof x !== 'string'))) errors.push(`${k} 必须是 "*" 或字符串数组`)
    }
    if (m.contributes != null && (typeof m.contributes !== 'object' || Array.isArray(m.contributes))) errors.push('contributes 必须是对象')
    if (m.contributes && m.contributes.menu != null) { const e = checkStaticMenu(m.contributes.menu); if (e) errors.push(e) }
    return { ok: !errors.length, errors, manifest: m }
  }

  // 通配匹配（* 匹配任意字符）：pattern → 正则，带缓存。纯函数。
  const reCache = new Map()
  function patternMatch(pattern, name) {
    if (pattern === '*') return true
    let re = reCache.get(pattern)
    if (!re) {
      re = new RegExp('^' + String(pattern).replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$')
      reCache.set(pattern, re)
    }
    return re.test(name)
  }

  /**
   * 创建一个运行时实例。
   * 输入 opts（全部可选，测试注入假件）：
   *   transport：RPC 传输层 {listen(fn), open(id,url)→{win,post(msg),close()}}；缺省用 DOM iframe（仅浏览器）
   *   shell：{send(msg)} 上行桥；缺省调主页面 toShell
   *   page：{show(p,urgent), say(text), bubbleSays?(text), state()} 演出函数；缺省用 window.show/say/devStatus，init 挂点会 attachPage 覆盖
   *   now：时钟（默认 Date.now）；activateMs/deactivateMs/audioTimeoutMs/storageTimeoutMs 等限时参数（默认 2000/1000/1500/3000）
   * 输出：运行间 API（dispatch/hostScan/setEnabled/injectEvents/shellReply/setResting/attachPage/hello/companionEvent/snapshot/logs）。
   * 副作用：注册 transport 消息监听；mount 时才创建 iframe。
   */
  function createPluginRuntime(opts = {}) {
    const O = Object.assign({
      activateMs: 2000, deactivateMs: 1000, audioTimeoutMs: 1500, storageTimeoutMs: 3000,
      poseWindowMs: 60000, poseMax: 20, bubbleGapMs: 3000, userGuardMs: 4000, hostBusyMs: 90000,
      maxEnabled: 8, maxTimers: 64, busMaxBytes: 65536, storageMaxBytes: 1048576, ringSize: 200,
    }, opts)
    const now = opts.now || Date.now
    const shell = opts.shell || { send(msg) { try { if (typeof root.toShell === 'function') root.toShell(msg); else if (root.chrome?.webview) root.chrome.webview.postMessage(msg); else root.webkit?.messageHandlers?.pet?.postMessage(msg) } catch {} } }
    let page = opts.page || {
      show: (p, u) => root.show?.(p, u), say: t => root.say?.(t),
      companionFor: ch => root.pluginCompanionFor?.(ch) || null,
      state: () => { const s = root.devStatus?.() || {}; return { character: s.charId || null, skin: '', pose: s.pose || null, sessions: 0 } },
    }
    // 默认传输层：每插件一个沙箱 iframe。sandbox 只给 allow-scripts（不给 allow-same-origin）：
    // 插件拿到的是不透明源，碰不到主页面 DOM/localStorage/外壳桥，只能 postMessage 喊话。
    const transport = opts.transport || (typeof document !== 'undefined' ? {
      listen(fn) { root.addEventListener('message', e => fn({ source: e.source, data: e.data })) },
      open(id, url) {
        const f = document.createElement('iframe')
        f.sandbox = 'allow-scripts'
        f.style.display = 'none'   // 无 UI 插件不需要可见；ui:panel 是 phase2 的独立可见 iframe
        f.src = url                // 外壳给的承载页地址（03 草稿：SDK 先于 main.js 加载）
        document.body.appendChild(f)
        return { win: f.contentWindow, post: m => { try { f.contentWindow?.postMessage(m, '*') } catch {} }, close: () => f.remove() }
      },
    } : null)

    const records = new Map()      // id → 插件记录（清单/状态/计数/订阅）
    const channels = new Map()     // id → transport 通道（win 用于 source 校验，绑定不可冒充）
    const timers = new Map()       // timerId → 托管定时器条目
    const pendingShell = new Map() // reqId → {plugin, callId, timer}（等外壳回包的代办）
    const ring = []                // 环形缓冲（只留最近 200 条的日志队列），供 devconsole
    const seenIds = []             // 事件去重（按 id；外壳重发/重放不重复分发）
    let seq = 0, timerSeq = 0, reqSeq = 0, active = false, resting = false
    let lastUserAt = 0, hostBusyUntil = 0, notifyTimer = null
    const lastBubbleAt = {}        // 角色 → 上次气泡时刻（每角色 ≤1 条/3s）

    /** 写一条日志/事件进环形缓冲。输入：kind（类别）、plugin（插件 id，可空）、extra（附加字段）。输出：无；副作用：ring 增删（devconsole 镜像转发留 phase2） */
    function log(kind, plugin, extra) {
      const entry = Object.assign({ ts: now() / 1000, kind, plugin: plugin || null }, extra)
      ring.push(entry); if (ring.length > O.ringSize) ring.shift()
      // plugin:log 不再上行外壳：外壳三端都没有对应分支（发了也是石沉大海）。
      // devconsole（开发者控制台）镜像转发留到 phase2；环形缓冲仍在主页面，PluginRuntime.logs() 随时可查
    }

    /** 快照（设置页列表 / devconsole 计数用）。输出：纯数据数组，无副作用 */
    function snapshot() {
      return [...records.values()].map(p => ({
        id: p.id, name: p.manifest?.name || p.id, version: p.version || p.manifest?.version || null,
        state: p.state, error: p.error || null, permissions: p.manifest?.permissions || [],
        settings: p.manifest?.contributes?.settings || [], dir: p.dir || null,
        menu: [...p.menu.values()],
        counters: p.counters, timerCount: [...timers.values()].filter(t => t.plugin === p.id).length, subCount: p.subs.size,
      }))
    }

    /** 通知外壳状态变了（节流 400ms；immediate=true 立刻发）。副作用：shell.send */
    function notify(immediate) {
      const send = () => { notifyTimer = null; try { shell.send({ type: 'plugin:state', list: snapshot() }) } catch {} }
      if (immediate) { clearTimeout(notifyTimer); notifyTimer = null; send(); return }
      if (!notifyTimer) notifyTimer = setTimeout(send, 400)
    }

    /** 给插件回话（RPC reply）。输入：记录/调用 id/结果或错误。副作用：postMessage */
    function reply(p, callId, result, error) {
      const ch = channels.get(p.id)
      if (!ch || callId == null) return
      ch.post(error ? { __cpe: 1, kind: 'reply', id: callId, error } : { __cpe: 1, kind: 'reply', id: callId, result })
    }

    /** 权限校验：清单没声明就拒绝（net 精确到域名）。输出 boolean。纯函数 */
    function allowed(p, perm) {
      const list = p.manifest?.permissions || []
      if (list.includes(perm)) return true
      if (perm.startsWith('net:')) return list.some(x => String(x).replace(/^net:(https:\/\/)?/i, 'net:') === perm.replace(/^net:(https:\/\/)?/i, 'net:'))
      return false
    }

    // ---- 托管定时器（主窗代管；unmount 全清；RESTING 暂停回调，唤醒恢复）----
    /** 登记一个托管定时器。输入：插件 id/毫秒/是否重复/SDK 本地 id。输出：timerId。副作用：真实 setTimeout */
    function timerSet(pid, ms, repeat, localId) {
      const mine = [...timers.values()].filter(t => t.plugin === pid)
      if (mine.length >= O.maxTimers) return { ok: false, reason: 'timer-limit' }
      ms = Math.max(1, Math.min(Number(ms) || 0, 24 * 3600 * 1000))
      const e = { timerId: 't' + (++timerSeq), plugin: pid, ms, repeat: !!repeat, localId, handle: null, dueAt: 0, remaining: null }
      timers.set(e.timerId, e)
      if (!resting) arm(e)   // 休眠中登记的先不计时，唤醒时统一补
      return { ok: true, timerId: e.timerId }
    }
    /** 上弦：到点向 iframe 发 kind:"timer"，由 SDK 调用户回调（本地不真正计时，卸载才能彻底回收） */
    function arm(e) {
      const delay = e.remaining != null ? e.remaining : e.ms
      e.remaining = null; e.dueAt = now() + delay
      e.handle = setTimeout(() => fire(e), delay)
    }
    /** 到点触发：先执行登记的动作（hold 回待机 / ttl 清气泡），否则向 iframe 发 timer 由 SDK 调回调。副作用：postMessage、timers 增删 */
    function fire(e) {
      if (!timers.has(e.timerId)) return
      if (e.onFire) { try { e.onFire() } catch {} }
      else { const ch = channels.get(e.plugin); if (ch) ch.post({ __cpe: 1, kind: 'timer', timerId: e.timerId, localId: e.localId }) }
      if (e.repeat) arm(e); else timers.delete(e.timerId)
    }
    /** 清除某插件全部托管定时器（unmount 调）。副作用：clearTimeout、timers 删除 */
    function clearTimers(pid) {
      for (const [id, e] of timers) if (e.plugin === pid) { clearTimeout(e.handle); timers.delete(id) }
    }
    /**
     * 省电纳管（P3-4）：闲置休眠/窗口隐藏时暂停全部托管定时器回调，唤醒恢复。
     * 输入：boolean。幂等。副作用：clearTimeout / 重新上弦（timeout 按剩余时间续，interval 按整周期续）。
     * 事件分发不暂停（唤醒类事件插件要听）；iframe display:none 天然零渲染开销。
     */
    function setResting(b) {
      b = !!b
      if (resting === b) return
      resting = b
      for (const e of timers.values()) {
        clearTimeout(e.handle); e.handle = null
        if (b) { if (!e.repeat) e.remaining = Math.max(0, e.dueAt - now()) }   // 记下还剩多久
        else arm(e)                                                            // 唤醒：接着走
      }
    }

    // ---- 姿态仲裁 + 气泡限频 ----
    /**
     * 插件请求姿态（pet:pose）。优先级：用户交互 > 宿主工作事件 > 插件 high/normal/low。
     * 每插件每分钟 ≤20 次，超限静默丢弃并记警告（防插件把桌宠变成抽搐）。
     * 缺图不报错：page.show 走现有 show()→setPose()→framesFor() 的 POSE_FALLBACK 回退链（index.html:301/338）。
     * 输出：{ok:true} 或 {ok:false,reason}。副作用：page.show、限频计数、托管 hold 定时器。
     */
    function requestPose(p, poseId, o = {}) {
      if (typeof poseId !== 'string' || !poseId) return { ok: false, reason: 'bad-pose' }
      p.poseTimes = p.poseTimes.filter(t => now() - t < O.poseWindowMs)
      if (p.poseTimes.length >= O.poseMax) {
        p.counters.poseDrop++
        log('log', p.id, { level: 'warn', msg: `姿态请求超限（每分钟 ≤${O.poseMax} 次），已丢弃` })
        return { ok: false, reason: 'rate-limited' }
      }
      if (now() - lastUserAt < O.userGuardMs) { p.counters.poseDrop++; return { ok: false, reason: 'user-active' } }   // 用户刚摸过/戳过/甩过：用户优先
      const pri = ['high', 'normal', 'low'].includes(o.priority) ? o.priority : 'normal'
      if (now() < hostBusyUntil && pri !== 'high') { p.counters.poseDrop++; return { ok: false, reason: 'host-busy' } }   // 宿主在干活：normal/low 丢弃（「等她手上停下」的简化版；延后队列 phase2）
      p.poseTimes.push(now()); p.counters.poseOk++
      const cid = companionTarget(o)
      if (cid) shell.send({ companionCall: { id: cid, fn: 'show', args: [poseId, true] } })
      else page.show(poseId, true)
      if (o.line) requestBubble(p, String(o.line), { character: o.character })   // 顺带台词也走气泡限频
      if (Number(o.hold) > 0) {
        const r = timerSet(p.id, Math.min(Number(o.hold), 30000), false, null)
        if (r.ok) timers.get(r.timerId).onFire = () => { if (cid) shell.send({ companionCall: { id: cid, fn: 'show', args: ['idle', true] } }); else page.show('idle', true) }   // hold 到期回核心状态机：show('idle') 内部换 restPose()（index.html:883），不另造判断
      }
      return { ok: true }
    }
    /** character 定向：非主角色且伴宠窗口在花名册里 → 返回伴宠 id（走 companionCall）；否则 null（主演页面）。 */
    function companionTarget(o) {
      const main = page.state?.().character || 'current'
      const who = o.character || main
      if (who === main) return null
      return page.companionFor?.(who) || null
    }
    /**
     * 气泡台词（pet:bubble）：每角色 ≤1 条/3s，超限丢弃。文字截断 200 字。
     * 副作用：page.say（现有 say()，index.html:551，单参 line）、ttl 托管定时器。
     */
    function requestBubble(p, text, o = {}) {
      if (typeof text !== 'string' || !text) return { ok: false, reason: 'bad-text' }
      const who = o.character || page.state?.().character || 'current'
      if (now() - (lastBubbleAt[who] || 0) < O.bubbleGapMs) { p.counters.bubbleDrop++; return { ok: false, reason: 'rate-limited' } }
      lastBubbleAt[who] = now(); p.counters.bubbleOk++
      text = text.slice(0, 200)
      const cid = companionTarget(o)
      if (cid) shell.send({ companionCall: { id: cid, fn: 'say', args: [text] } })
      else page.say(text)
      if (Number(o.ttl) > 0) {
        const r = timerSet(p.id, Math.min(Number(o.ttl), 30000), false, null)
        if (r.ok) { const e = timers.get(r.timerId); e.onFire = () => { if (cid) shell.send({ companionCall: { id: cid, fn: 'say', args: [''] } }); else if (!page.bubbleSays || page.bubbleSays(text)) page.say('') } }
      }
      return { ok: true }
    }

    // ---- 外壳代办（storage / audio）：发请求挂 reqId，等 pluginShellReply；超时回 not-ready ----
    /** 向外壳发代办请求并等回包。输出：Promise（回包 result 或 {ok:false,reason:'not-ready'}）。副作用：shell.send、超时器 */
    function shellRequest(p, callId, msg, timeoutMs) {
      return new Promise(resolve => {
        const reqId = 'q' + (++reqSeq)
        const timer = setTimeout(() => {
          pendingShell.delete(reqId)
          reply(p, callId, { ok: false, reason: 'not-ready' })   // 外壳未实现/没回包：不崩，照实说
        }, timeoutMs)
        pendingShell.set(reqId, { plugin: p.id, callId, timer, resolve })
        try { shell.send(Object.assign({ reqId, plugin: p.id }, msg)) } catch {}
      })
    }
    /** 外壳回包入口（window.pluginShellReply 调）。输入：{reqId, result:{ok, value?/error?}}——嵌套信封（ok 嵌在 result 里，三端外壳同构）。输出：无；副作用：回话给插件 */
    function shellReply(payload) {
      const req = pendingShell.get(payload?.reqId)   // 按 reqId 找回挂起的代办（找不到=已超时/已回收，直接忽略）
      if (!req) return
      clearTimeout(req.timer); pendingShell.delete(payload.reqId)   // 回包到了：撤超时器、销挂起记录
      const p = records.get(req.plugin)
      if (!p) return
      const res = payload.result   // 成败标志在内层 result（外壳发 {reqId, result:{ok:true,value:…}}，不是顶层 ok）
      reply(p, req.callId, res?.ok ? res : { ok: false, reason: res?.error || 'shell-failed' })   // 成功原样转交 result；失败取 result.error，缺省兜底 shell-failed
    }

    /**
     * 拼插件承载页（入口页）地址。外壳扫描清单只给目录不给 url，地址由网页按平台自己拼。
     * 输入：item={id,dir}（外壳扫描条目）。输出：url 字符串；dir 也缺时返回 null（mount 兜底报 no-url）。纯函数。
     */
    function entryUrl(item) {
      const win = !!(typeof window !== 'undefined' && window.chrome && window.chrome.webview)   // 有 WebView2 桥=Windows 外壳（node 测试环境无 window，走 file 分支）
      if (win) return `https://crosspet.data/plugins/${item.id}/plugins-entry.html`   // win：外壳把 plugins 目录映射成虚拟域名（固定地址，不依赖本地路径）
      const dir = item.dir
      if (!dir || typeof dir !== 'string') return null   // 连目录都没有：交 mount 的 no-url 兜底报错
      const posix = dir.replace(/\\/g, '/')              // mac/linux 目录本是 POSIX 斜杠；反斜杠统一换掉，避免拼出坏地址
      return 'file://' + (posix.startsWith('/') ? posix : '/' + posix).replace(/\/+$/, '') + '/plugins-entry.html'   // 去尾部斜杠再拼入口文件名；相对目录补前导斜杠保证 file:// 合法
    }

    // ---- 生命周期 ----
    /** 新建插件记录（validated 默认 disabled）。纯数据 */
    function newRecord(item, v) {
      return {
        id: item.id, dir: item.dir || null, url: entryUrl(item), version: item.version || item.manifest?.version || null,   // url 由网页按平台拼（外壳清单不带 url）
        mtime: item.mtime || 0, manifest: v?.ok ? item.manifest : (item.manifest || null), invalid: !v?.ok,
        state: v?.ok ? 'disabled' : 'error', error: v?.ok ? null : v.errors.join('；'),
        crashes: 0, subs: new Map(), poseTimes: [], menu: new Map(),
        counters: { calls: 0, events: 0, poseOk: 0, poseDrop: 0, bubbleOk: 0, bubbleDrop: 0, crashes: 0 },
        ch: null, activateTimer: null, activateRetry: null, deactTimer: null, finishDeact: null,
      }
    }
    /** 装载：创建沙箱 iframe → 发 activate（限时 2s，超时判 error）。副作用：transport.open、postMessage、限时器 */
    function mount(p) {
      if (!transport) { p.state = 'error'; p.error = '没有可用的传输层'; notify(); return { ok: false, reason: 'no-transport' } }
      if (!p.url) { p.state = 'error'; p.error = '拼不出插件入口地址（扫描结果缺 dir），无法承载'; notify(); return { ok: false, reason: 'no-url' } }   // 兜底：entryUrl 没拼出地址才走到这
      let ch
      try { ch = transport.open(p.id, p.url) } catch (e) { p.state = 'error'; p.error = '创建沙箱失败：' + e.message; notify(); return { ok: false, reason: 'sandbox' } }
      p.ch = ch; channels.set(p.id, ch)
      p.state = 'mounting'; p.error = null
      p.activateTimer = setTimeout(() => { if (p.state === 'mounting') crash(p, `activate 超时（${O.activateMs}ms 内没回 ready）`) }, O.activateMs)
      // iframe 刚创建时文档可能还没加载，首条 activate 会随 about:blank 导航丢失：
      // mounting 期间每 150ms 重发；SDK 侧去重只认首条；ready/回收时状态离开 mounting 自停
      const tryActivate = () => {
        if (p.state !== 'mounting') return
        ch.post({ __cpe: 1, kind: 'activate', api: '1.0', plugin: p.id })
        p.activateRetry = setTimeout(tryActivate, 150)
      }
      tryActivate()
      notify()
      return { ok: true }
    }
    /**
     * 回收：deactivate（限时 1s，超时强制）→ 销毁 iframe、清托管定时器/订阅/代办/姿态记录。
     * 输入：记录、目标状态、收尾回调。副作用：postMessage、clearTimeout、channel.close。
     */
    function teardown(p, nextState, after) {
      clearTimeout(p.activateTimer); p.activateTimer = null
      clearTimeout(p.activateRetry); p.activateRetry = null   // mounting 期间的重发 activate 停掉
      const finish = () => {
        if (p.deactTimer) { clearTimeout(p.deactTimer); p.deactTimer = null }
        p.finishDeact = null
        clearTimers(p.id); p.subs.clear(); p.poseTimes.length = 0
        if (nextState === 'removed') p.menu.clear()   // MENU-05/08：禁用保留注册（灰显），仅卸载清树
        for (const [reqId, req] of pendingShell) if (req.plugin === p.id) {
          clearTimeout(req.timer); pendingShell.delete(reqId)
          reply(p, req.callId, { ok: false, reason: 'not-ready' })
        }
        p.state = nextState
        notify()
        // 房间延后一拍再销毁：让 deactivated/回包这类应答先送达（真实 postMessage 也是异步投递）
        const ch = p.ch
        p.ch = null; channels.delete(p.id)
        setTimeout(() => { try { ch?.close() } catch {}; after?.() }, 0)
      }
      // 只有真正启用成功（enabled）的插件才给 1s 优雅 deactivate；还在 mounting 就崩的、判 error 的：立即强制回收
      if (p.ch && nextState !== 'error' && p.state === 'enabled') {
        p.state = 'unmounting'
        try { p.ch.post({ __cpe: 1, kind: 'deactivate', plugin: p.id }) } catch {}
        p.deactTimer = setTimeout(finish, O.deactivateMs)   // 1s 限时：插件不配合也强制回收
        p.finishDeact = finish
      } else finish()
    }
    /** 记一次崩溃：连续 3 次自动禁用并通知用户（规范 §8.3）。副作用：teardown、状态/错误、notify */
    function crash(p, why) {
      p.crashes++; p.counters.crashes++
      log('log', p.id, { level: 'error', msg: why })
      const auto = p.crashes >= 3
      teardown(p, auto ? 'disabled' : 'error')
      p.error = auto ? `连续崩溃 3 次，已自动禁用：${why}` : why
      notify(true)
    }
    /**
     * 启用/禁用（设置页经外壳转发调 window.pluginSetEnabled）。
     * 输入：id、on。输出：{ok} 或 {ok:false,reason:'unknown'|'invalid'|'limit'}。
     * 同时启用上限 8（P3-4 性能预算）。禁用≠卸载：保留注册与数据，随时再启用。
     */
    function setEnabled(id, on) {
      const p = records.get(id)
      if (!p) return { ok: false, reason: 'unknown' }
      if (on) {
        if (p.state === 'enabled' || p.state === 'mounting') return { ok: true }
        if (p.invalid || !p.manifest) return { ok: false, reason: 'invalid', error: p.error }
        const n = [...records.values()].filter(x => x.state === 'enabled' || x.state === 'mounting').length
        if (n >= O.maxEnabled) return { ok: false, reason: 'limit' }
        // 崩溃计数不在这里清零：连续失败要累计到 3 次自动禁用；成功 ready 时才清零（见 handleCall 'ready'）
        return mount(p)
      }
      if (p.state === 'unmounting') return { ok: true }   // 正在卸载：等它收尾，不重复发起
      if (p.state === 'enabled' || p.state === 'mounting') teardown(p, 'disabled')
      else { p.state = 'disabled'; notify() }
      return { ok: true }
    }
    /**
     * 外壳扫描结果入口（window.pluginHostScan）。增量对比：
     * 新插件 → 校验 → validated 默认 disabled；version/mtime/清单变化 → 先卸载再装载（存储保留）；
     * 目录消失 → 强制回收；manifestError → 拒载并展示错误。
     * 输入：[{id,dir,manifest,manifestError?,version,mtime}]（外壳不带 url；入口地址由 entryUrl 按平台拼）。副作用：记录增删、mount/teardown、notify。
     */
    function hostScan(list) {
      const seen = new Set()
      for (const item of Array.isArray(list) ? list : []) {
        if (!item || typeof item.id !== 'string') continue
        seen.add(item.id)
        const prev = records.get(item.id)
        const running = prev && ['enabled', 'mounting', 'unmounting'].includes(prev.state)
        if (item.manifestError) {   // 外壳读清单就失败了（JSON 坏了等）
          const apply = () => {
            const r = prev || newRecord(item, { ok: false, errors: [] })
            r.state = 'discovered'; r.error = String(item.manifestError); r.invalid = true
            r.dir = item.dir || r.dir; r.url = entryUrl(item) || r.url   // 地址重拼（清单不带 url）；拼不出保留旧值
            records.set(item.id, r)
          }
          if (running) teardown(prev, 'discovered', apply); else apply()
          continue
        }
        const v = validateManifest(item.manifest)
        if (!v.ok) {
          const apply = () => {
            const r = prev || newRecord(item, v)
            r.state = 'error'; r.error = v.errors.join('；'); r.invalid = true; r.manifest = item.manifest
            records.set(item.id, r)
          }
          if (running) teardown(prev, 'error', apply); else apply()
          continue
        }
        if (!prev) { records.set(item.id, newRecord(item, v)); continue }
        const changed = prev.version !== (item.version || item.manifest.version) || prev.mtime !== item.mtime
          || JSON.stringify(prev.manifest) !== JSON.stringify(item.manifest)
        const apply = () => {
          prev.manifest = item.manifest; prev.version = item.version || item.manifest.version
          prev.mtime = item.mtime; prev.dir = item.dir || prev.dir; prev.url = entryUrl(item) || prev.url   // 地址重拼（清单不带 url）
          prev.invalid = false; prev.error = null
          if (prev.state !== 'disabled') prev.state = 'disabled'
        }
        if (changed) {
          const wasOn = prev.state === 'enabled' || prev.state === 'mounting'
          if (running) teardown(prev, 'disabled', () => { apply(); if (wasOn) setEnabled(item.id, true) })   // 更新：先卸载再装载
          else apply()
        } else { prev.dir = item.dir || prev.dir; prev.url = entryUrl(item) || prev.url; prev.mtime = item.mtime }   // 无变化也刷新地址（外壳清单不带 url）
      }
      for (const [id, p] of [...records]) if (!seen.has(id)) {   // 目录消失：运行中直接删文件夹也安全
        if (['enabled', 'mounting', 'unmounting'].includes(p.state)) teardown(p, 'removed', () => records.delete(id))
        else records.delete(id)
      }
      notify(true)
    }

    // ---- 事件分发（宿主路 + 桌宠路，同一个 envelope）----
    /** 补齐 CPE 信封（规范 §4.1）：v/id/ts/name/raw/host/client/character/model/session/turn/tool/pose/ok/data。纯函数 */
    function normalize(c) {
      const st = page.state?.() || {}
      const character = c.character && c.character !== 'current' ? c.character : (st.character || null)
      return {
        v: 1, id: c.id || `evt_${++seq}_${now().toString(36)}`, ts: typeof c.ts === 'number' ? c.ts : now() / 1000,
        name: String(c.name || ''), raw: c.raw ?? c.name ?? null, host: c.host ?? null, client: c.client ?? null,
        character, model: c.model ?? null, session: c.session ?? null, turn: c.turn ?? null, tool: c.tool ?? null,
        pose: c.pose ?? null, ok: c.ok ?? null, data: c.data && typeof c.data === 'object' ? c.data : {},
      }
    }
    /**
     * 统一分发入口：桌宠路挂点调 PluginRuntime.dispatch(cpe)；宿主路经 pluginInjectEvents 进来。
     * 按 manifest.events 通配过滤 + characters/hosts 过滤 + SDK 订阅（onEvent 登记）匹配。
     * 副作用：环形缓冲、去重表、仲裁用的用户/宿主时刻、postMessage、notify。
     * 隐私：data 只含白名单字段（挂点只取姿态/计数等元数据），绝不带对话内容。
     */
    function dispatch(input) {
      if (!active || !input || !input.name) return
      const env = normalize(input)
      if (input.id) {
        if (seenIds.includes(input.id)) return   // 去重：外壳重发/重放不重复分发
        seenIds.push(input.id); if (seenIds.length > 1000) seenIds.shift()
      }
      // 仲裁态势：用户交互优先；宿主干活时 normal/low 插件姿态让路
      if (['pet.pat', 'pet.poke', 'pet.shake', 'pet.angry', 'pet.coaxed'].includes(env.name)) lastUserAt = now()
      if (env.host && /^(tool\.|session\.)/.test(env.name)) {
        if (/^session\.(turnEnd|end|interrupt)/.test(env.name)) hostBusyUntil = 0
        else hostBusyUntil = now() + O.hostBusyMs
      }
      log('event', null, { name: env.name, character: env.character, host: env.host, data: JSON.stringify(env.data).slice(0, 200) })
      for (const p of records.values()) {
        if (p.state !== 'enabled' || !allowed(p, 'events')) continue
        const m = p.manifest
        if (!(m.events || ['*']).some(pat => patternMatch(pat, env.name))) continue
        if (m.characters && m.characters !== '*' && env.character && !m.characters.includes(env.character)) continue
        if (m.hosts && m.hosts !== '*' && env.host && !m.hosts.includes(env.host)) continue   // hosts 过滤只作用于宿主路（host 非空）
        if (p.subs.size && ![...p.subs.values()].some(pat => patternMatch(pat, env.name))) continue
        const ch = channels.get(p.id)
        if (ch) { ch.post({ __cpe: 1, kind: 'event', event: env }); p.counters.events++ }
      }
    }
    /** 宿主路入口（window.pluginInjectEvents）：外壳透传 events.jsonl 新增行。输入：对象或 JSON 字符串数组。副作用：逐条 dispatch */
    function injectEvents(lines) {
      for (const line of Array.isArray(lines) ? lines : []) {
        let c = line
        if (typeof line === 'string') { try { c = JSON.parse(line) } catch { continue } }
        if (c && c.name) dispatch(c)
      }
    }

    // ---- RPC：iframe → 主窗 的喊话处理 ----
    /** 处理一条 call。权限未声明即拒绝；卸载宽限期/停用后只放行生命周期与日志，其余回 not-ready；phase2 能力校验权限后照实回桩。副作用：reply/各能力 */
    function handleCall(p, m) {
      p.counters.calls++
      const a = m.args || {}
      const done = (result, error) => reply(p, m.id, result, error)
      const need = perm => { if (!allowed(p, perm)) { done(null, { reason: 'forbidden', message: `未声明权限 ${perm}` }); return false } return true }
      // 卸载守卫：宽限期（unmounting）与停用/出错状态下，能力调用一律拒绝——
      // 迟到的聊天回复不再上屏（规范 §6.1 的核心兜底）；只放行生命周期与日志方法供收尾。
      const lifecycle = ['ready', 'deactivated', 'crashed', 'offEvent', 'log.info', 'log.warn', 'log.error']
      if (!['enabled', 'mounting'].includes(p.state) && !lifecycle.includes(m.method)) {
        return done(null, { reason: 'not-ready', message: '插件已卸载或停用，本次调用被拒绝' })
      }
      try {
        switch (m.method) {
          case 'ready':   // activate 完成
            if (p.state !== 'mounting') return done({ ok: true })
            clearTimeout(p.activateTimer); p.activateTimer = null
            clearTimeout(p.activateRetry); p.activateRetry = null // 停止重发 activate
            p.state = 'enabled'; p.crashes = 0; p.error = null
            for (const it of p.manifest?.contributes?.menu || []) p.menu.set(it.id, { ...it })   // MENU-07：静态声明 mount 成功自动注册（更新重载经 ready 重新应用）
            log('sys', p.id, { msg: '已启用' }); notify(true)
            return done({ ok: true })
          case 'deactivated':   // deactivate 完成（1s 限时内配合了）
            if (p.state === 'unmounting' && p.finishDeact) { const f = p.finishDeact; p.finishDeact = null; f() }
            return done({ ok: true })
          case 'crashed':   // SDK 报告 activate 抛错等
            return crash(p, String(a.message || '插件崩溃'))
          case 'onEvent': {   // 订阅登记（SDK onEvent 调；退订走 offEvent）
            if (!need('events')) return
            if (typeof a.pattern !== 'string' || typeof a.subId !== 'string') return done(null, { reason: 'bad-args' })
            p.subs.set(a.subId, a.pattern)
            return done({ ok: true })
          }
          case 'offEvent':
            p.subs.delete(a.subId)
            return done({ ok: true })
          case 'pet.playPose':
            if (!need('pet:pose')) return
            return done(requestPose(p, a.pose, a.opts || {}))
          case 'pet.say':
            if (!need('pet:bubble')) return
            return done(requestBubble(p, a.text, a.opts || {}))
          case 'pet.getState':
            if (!need('events')) return
            return done(page.state?.() || {})
          case 'audio.play': {
            if (!need('audio:play')) return
            // 只能播自己包内 assets 的音频；路径不许越包（..）
            if (typeof a.path !== 'string' || !a.path.startsWith('assets/') || a.path.includes('..')) return done(null, { reason: 'bad-path' })
            return void shellRequest(p, m.id, { type: 'plugin:audio', op: 'play', path: a.path, opts: a.opts || {} }, O.audioTimeoutMs)
          }
          case 'audio.stop':
            if (!need('audio:play')) return
            return void shellRequest(p, m.id, { type: 'plugin:audio', op: 'stop' }, O.audioTimeoutMs)
          case 'storage.get': case 'storage.set': case 'storage.delete': case 'storage.keys': {
            if (!need('storage')) return
            if (m.method === 'storage.set' && JSON.stringify(a.value ?? null).length > O.storageMaxBytes) return done(null, { reason: 'quota', message: '单个值超过 1MB 配额' })
            // 落 plugins/<id>/data.json 由外壳代办；跨插件不可读（reqId 绑定 plugin）；内容不进事件流
            return void shellRequest(p, m.id, { type: 'plugin:storage', op: m.method.slice(8), key: a.key, value: a.value }, O.storageTimeoutMs)
          }
          case 'bus.emit': {   // 插件间总线：强制 custom:<id>: 前缀防冲突，payload ≤64KB
            if (!need('events')) return
            if (typeof a.name !== 'string' || !/^[a-z0-9:._-]+$/i.test(a.name)) return done(null, { reason: 'bad-name' })
            if (JSON.stringify(a.data ?? null).length > O.busMaxBytes) return done(null, { reason: 'too-large', message: '总线消息超过 64KB' })
            dispatch({ name: `custom:${p.id}:${a.name}`, data: a.data || {}, character: null })
            return done({ ok: true })
          }
          case 'log.info': case 'log.warn': case 'log.error':
            log('log', p.id, { level: m.method.slice(4), msg: String(a.msg ?? '').slice(0, 500) })
            return done({ ok: true })
          case 'timer.set': {
            const r = timerSet(p.id, a.ms, a.repeat, a.localId)
            return r.ok ? done(r) : done(null, { reason: r.reason })
          }
          case 'timer.clear': {
            const e = timers.get(a.timerId)
            if (e && e.plugin === p.id) { clearTimeout(e.handle); timers.delete(a.timerId) }
            return done({ ok: true })
          }
          // ---- UI 菜单：注册/更新/注销。权限 ui:menu；注册/更新时校验 parent/children 关系，防环。副作用：notify
          case 'ui.registerMenu': {
            if (!need('ui:menu')) return
            const it = { ...(a.item || {}) }
            const tree = new Map(p.menu); tree.set(it.id, it)
            const err = menuCheck(tree, it)
            if (err) return done(null, { reason: 'bad-menu', message: err })
            p.menu.set(it.id, it); notify(true); return done({ ok: true })
          }
          case 'ui.updateMenu': {
            if (!need('ui:menu')) return
            const cur = p.menu.get(a.id)
            if (!cur) return done(null, { reason: 'bad-menu', message: `菜单项不存在：${a.id}` })
            const patch = a.patch || {}
            if ('id' in patch || 'parent' in patch) return done(null, { reason: 'bad-menu', message: 'updateMenu 不可改 id/parent（结构调整走 unregister+register）' })
            const next = { ...cur, ...patch }; const tree = new Map(p.menu); tree.set(next.id, next)
            const err = menuCheck(tree, next)
            if (err) return done(null, { reason: 'bad-menu', message: err })
            p.menu.set(next.id, next); notify(true); return done({ ok: true })
          }
          case 'ui.unregisterMenu': {
            if (!need('ui:menu')) return
            for (const id of menuSubtree(p.menu, a.id)) p.menu.delete(id)
            notify(true); return done({ ok: true })
          }

          // ---- phase2 桩：校验权限后照实回「本期未实现」，不崩 ----
          case 'net.fetch':
            if (!need('net:' + String(a.domain || ''))) return
            return done(null, { reason: 'phase2', message: '网络代理在阶段 2 实现（规范 §9 P2）' })
          case 'secrets.handle':
            if (!need('secrets')) return
            return done(null, { reason: 'phase2', message: '密钥句柄在阶段 2 实现（外壳凭据库 M19）' })
          case 'ui.openPanel':
            if (!need('ui:panel')) return
            return done(null, { reason: 'phase2', message: '独立面板在阶段 2 实现' })
          case 'characters.register': case 'characters.unregister':
            if (!need('characters:register')) return
            return done(null, { reason: 'phase2', message: '角色包注册在阶段 3 实现（M14 并轨）' })
          default:
            return done(null, { reason: 'unknown-method', message: String(m.method) })
        }
      } catch (e) {
        log('log', p.id, { level: 'error', msg: 'RPC 处理出错：' + e.message })
        done(null, { reason: 'internal', message: e.message })
      }
    }
    /**
     * 传输层消息入口。安全校验：event.source 必须等于该插件 iframe.contentWindow（通道绑定），
     * plugin id 与通道不符按冒充丢弃——插件无法替别的插件喊话。
     */
    function receive({ source, data }) {
      if (!data || data.__cpe !== 1) return
      let pid = null
      for (const [id, ch] of channels) if (ch.win === source) { pid = id; break }
      if (!pid) return   // 不是任何插件房间喊的话：不理
      if (data.plugin != null && data.plugin !== pid) {
        log('log', pid, { level: 'warn', msg: `冒充插件 id（${data.plugin}）被拒绝` })
        return
      }
      const p = records.get(pid)
      if (!p) return
      if (data.kind === 'call') handleCall(p, data)
    }
    if (transport) transport.listen(receive)

    /** 接上主页面演出函数（init 挂点调；闭包能拿到 charId/sessions 等脚本内变量）。副作用：覆盖 page */
    function attachPage(api) { page = Object.assign({}, page, api || {}) }
    /**
     * 伴页事件转发入口：companion 页（额外那只的独立网页）运行间未激活（active=false），
     * 本地 dispatch 会直接丢弃，所以这里绕过 active 闸直接 toShell，由外壳转给主页面 pluginInjectEvents。
     * 输入：cpe（挂点构造的事件对象，character 必须是该 companion 自己的角色）。
     * 输出：true=已转外壳；false=主页面（调用方应改走本地 dispatch）或事件为空。副作用：shell.send。
     */
    function companionEvent(cpe) {
      if (active || !cpe || !cpe.name) return false   // 主页面运行间已激活：走本地 dispatch，不走外壳（防同一下事件发两遍）
      try { shell.send({ type: 'plugin:companionEvent', cpe }) } catch {}   // 旧外壳没有转发分支也不崩
      return true
    }

    /** 启动握手（只主桌宠 init 调）：请外壳扫一次 plugins 目录。副作用：active=true、shell.send */
    function hello() {
      if (active) return
      active = true
      try { shell.send({ type: 'plugin:hello', api: CORE_API, v: 1 }) } catch {}
    }

    return {
      dispatch, hostScan, setEnabled, injectEvents, shellReply, setResting, attachPage, hello, companionEvent,   // companionEvent：伴页事件转外壳（见函数注释）
      snapshot, logs: () => ring.slice(),
      get resting() { return resting }, get active() { return active },
    }
  }

  // ---- 双端导出（沿用 plugin-update.js 的写法）----
  const api = { createPluginRuntime, validateManifest, apiCompatible, PERMISSIONS, CORE_API }
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  // 浏览器：建默认实例并挂全局（全部带 plugin 前缀避免撞名；node 里不执行任何 DOM 操作）
  if (typeof document !== 'undefined' && typeof window !== 'undefined') {
    const rt = createPluginRuntime()
    root.PluginRuntime = rt
    root.pluginHostScan = list => rt.hostScan(list)
    root.pluginSetEnabled = (id, on) => rt.setEnabled(id, on)
    root.pluginInjectEvents = lines => rt.injectEvents(lines)
    root.pluginShellReply = payload => rt.shellReply(payload)
  }
})(typeof window !== 'undefined' ? window : globalThis)