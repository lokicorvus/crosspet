// 插件运行间（app/web/plugin-runtime.js）：node --test tests/plugin_runtime_test.js
// 纯 node 环境不碰 DOM：RPC 传输层用假件注入（transport），iframe/contentWindow/postMessage 全模拟。
const test = require('node:test')
const assert = require('node:assert')
const { createPluginRuntime } = require('../app/web/plugin-runtime.js')

const sleep = ms => new Promise(r => setTimeout(r, ms))
const M = (over = {}) => ({
  manifestVersion: 1, id: 'voice-pack', name: '语音', version: '1.0.0', api: '^1.0',
  type: 'script', main: 'main.js', permissions: ['events', 'audio:play', 'pet:pose', 'pet:bubble', 'storage'],
  events: ['pet.poseChanged'], characters: '*', hosts: '*', ...over,
})
const ITEM = (over = {}) => ({ id: 'voice-pack', dir: '/data/plugins/voice-pack', manifest: M(), version: '1.0.0', mtime: 1, ...over })   // 外壳扫描清单形状：不带 url（入口地址由运行间 entryUrl 按平台拼）

// 最小传输层假件：open 造一个假 contentWindow（win），post 记录喊话，emit 模拟 iframe 喊话
function fakeTransport() {
  let listener = null
  const channels = new Map()
  return {
    listen(fn) { listener = fn },
    open(id, url) {
      const ch = { id, url, win: { fakeWindow: id }, sent: [], closed: false, post(m) { ch.sent.push(m) }, close() { ch.closed = true } }   // 假件保留在 map 里供测试断言 closed；真实现里 iframe.remove() 即销毁
      channels.set(id, ch); return ch
    },
    emit(id, data) { listener({ source: channels.get(id).win, data }) },
    emitRaw(source, data) { listener({ source, data }) },
    channels,
  }
}
function setup(opts = {}) {
  const tr = fakeTransport()
  const shell = { sent: [], send(m) { this.sent.push(m) } }
  const page = { shows: [], says: [], show(p, u) { this.shows.push([p, u]) }, say(t) { this.says.push(t) }, bubbleSays: () => true, companionFor: ch => ch === 'deepseek' ? 'comp-ds' : null, state: () => ({ character: 'claude', skin: '', pose: 'idle', sessions: 0 }) }
  const rt = createPluginRuntime({ transport: tr, shell, page, activateMs: 40, deactivateMs: 30, audioTimeoutMs: 20, storageTimeoutMs: 20, ...opts })
  rt.hello()   // 激活（主桌宠 init 握手）
  return { rt, tr, shell, page }
}
const ready = (tr, id = 'voice-pack') => tr.emit(id, { __cpe: 1, kind: 'call', plugin: id, method: 'ready', id: 'c1' })
const call = (tr, id, method, args, cid = 'c9') => tr.emit(id, { __cpe: 1, kind: 'call', plugin: id, method, args, id: cid })
const replyOf = (tr, id, cid = 'c9') => tr.channels.get(id).sent.find(m => m.kind === 'reply' && m.id === cid)
const stateOf = (rt, id = 'voice-pack') => rt.snapshot().find(p => p.id === id)

test('扫描 → 校验 → 默认禁用；启用 → activate → ready → enabled', () => {
  const { rt, tr } = setup()
  rt.hostScan([ITEM()])
  assert.equal(stateOf(rt).state, 'disabled')          // validated 默认 disabled，用户点启用才 mount
  assert.equal(tr.channels.size, 0)
  assert.equal(rt.setEnabled('voice-pack', true).ok, true)
  const ch = tr.channels.get('voice-pack')
  assert.ok(ch.sent.some(m => m.kind === 'activate' && m.api === '1.0'))
  assert.equal(stateOf(rt).state, 'mounting')
  ready(tr)
  assert.equal(stateOf(rt).state, 'enabled')
})

test('事件分发：按 manifest.events 通配过滤；不匹配的不送', () => {
  const { rt, tr } = setup()
  rt.hostScan([ITEM()]); rt.setEnabled('voice-pack', true); ready(tr)
  call(tr, 'voice-pack', 'onEvent', { pattern: 'pet.poseChanged', subId: 's1' }, 'c2')
  rt.dispatch({ name: 'pet.poseChanged', data: { from: 'idle', to: 'happy' }, character: 'claude' })
  const ch = tr.channels.get('voice-pack')
  const ev = ch.sent.find(m => m.kind === 'event')
  assert.equal(ev.event.name, 'pet.poseChanged')
  assert.equal(ev.event.v, 1)
  assert.equal(ev.event.character, 'claude')
  assert.ok(ev.event.id && ev.event.ts)                 // 信封自动补齐
  const before = ch.sent.length
  rt.dispatch({ name: 'pet.pat', data: { count: 1 }, character: 'claude' })   // 清单只订了 poseChanged
  assert.equal(ch.sent.length, before)
})

test('characters / hosts 过滤', () => {
  const { rt, tr } = setup()
  rt.hostScan([ITEM({ manifest: M({ events: ['*'], characters: ['deepseek'], hosts: ['codex'] }) })])
  rt.setEnabled('voice-pack', true); ready(tr)
  call(tr, 'voice-pack', 'onEvent', { pattern: '*', subId: 's1' }, 'c2')
  const ch = tr.channels.get('voice-pack')
  rt.dispatch({ name: 'tool.pre', host: 'codex', character: 'deepseek' })
  assert.ok(ch.sent.some(m => m.kind === 'event'))
  const n = ch.sent.length
  rt.dispatch({ name: 'tool.pre', host: 'codex', character: 'claude' })   // 角色不符
  rt.dispatch({ name: 'tool.pre', host: 'claude-hooks', character: 'deepseek' })   // 宿主不符
  assert.equal(ch.sent.length, n)
})

test('source 校验与 id 绑定：别的窗口喊话不理；冒充 id 拒绝', () => {
  const { rt, tr } = setup()
  rt.hostScan([ITEM()]); rt.setEnabled('voice-pack', true); ready(tr)
  const ch = tr.channels.get('voice-pack'), before = ch.sent.length
  tr.emitRaw({ fakeWindow: '陌生人' }, { __cpe: 1, kind: 'call', plugin: 'voice-pack', method: 'log.info', args: { msg: 'x' }, id: 'c4' })
  assert.equal(ch.sent.length, before)                  // 不是绑定 iframe 的 contentWindow：无回话
  tr.emit('voice-pack', { __cpe: 1, kind: 'call', plugin: '别的插件', method: 'log.info', args: { msg: 'x' }, id: 'c5' })
  assert.equal(ch.sent.length, before)                  // 冒充 id：丢弃
})

test('权限拒绝：未声明 pet:pose 时姿态请求被拒', () => {
  const { rt, tr, page } = setup()
  rt.hostScan([ITEM({ manifest: M({ permissions: ['events'] }) })])
  rt.setEnabled('voice-pack', true); ready(tr)
  call(tr, 'voice-pack', 'pet.playPose', { pose: 'happy' })
  assert.equal(replyOf(tr, 'voice-pack').error.reason, 'forbidden')
  assert.equal(page.shows.length, 0)
})

test('姿态限频：每插件每分钟 ≤20 次，超限丢弃', () => {
  let t = 100000
  const { rt, tr, page } = setup({ now: () => t })
  rt.hostScan([ITEM()]); rt.setEnabled('voice-pack', true); ready(tr)
  for (let i = 0; i < 20; i++) { call(tr, 'voice-pack', 'pet.playPose', { pose: 'happy' }, 'p' + i); assert.equal(replyOf(tr, 'voice-pack', 'p' + i).result.ok, true) }
  call(tr, 'voice-pack', 'pet.playPose', { pose: 'happy' }, 'p20')
  assert.equal(replyOf(tr, 'voice-pack', 'p20').result.reason, 'rate-limited')
  assert.equal(page.shows.length, 20)
  t += 60001   // 一分钟后窗口滑走，恢复
  call(tr, 'voice-pack', 'pet.playPose', { pose: 'happy' }, 'p21')
  assert.equal(replyOf(tr, 'voice-pack', 'p21').result.ok, true)
})

test('姿态仲裁：用户交互优先；宿主干活时 normal/low 让路、high 可过', () => {
  let t = 100000
  const { rt, tr, page } = setup({ now: () => t })
  rt.hostScan([ITEM()]); rt.setEnabled('voice-pack', true); ready(tr)
  rt.dispatch({ name: 'pet.pat', data: { count: 1 }, character: 'claude' })   // 用户刚摸过
  call(tr, 'voice-pack', 'pet.playPose', { pose: 'happy', opts: { priority: 'high' } }, 'u1')
  assert.equal(replyOf(tr, 'voice-pack', 'u1').result.reason, 'user-active')
  t += 5000
  rt.dispatch({ name: 'tool.pre', host: 'codex', character: 'claude', tool: 'read' })   // 宿主开始干活
  call(tr, 'voice-pack', 'pet.playPose', { pose: 'happy' }, 'h1')
  assert.equal(replyOf(tr, 'voice-pack', 'h1').result.reason, 'host-busy')
  call(tr, 'voice-pack', 'pet.playPose', { pose: 'happy', opts: { priority: 'high' } }, 'h2')
  assert.equal(replyOf(tr, 'voice-pack', 'h2').result.ok, true)
  rt.dispatch({ name: 'session.turnEnd', host: 'codex', character: 'claude' })   // 干完了
  call(tr, 'voice-pack', 'pet.playPose', { pose: 'happy' }, 'h3')
  assert.equal(replyOf(tr, 'voice-pack', 'h3').result.ok, true)
  assert.ok(page.shows.length >= 2)
})

test('气泡限频：每角色 ≤1 条/3s', () => {
  let t = 100000
  const { rt, tr, page } = setup({ now: () => t })
  rt.hostScan([ITEM()]); rt.setEnabled('voice-pack', true); ready(tr)
  call(tr, 'voice-pack', 'pet.say', { text: '第一句' }, 'b1')
  assert.equal(replyOf(tr, 'voice-pack', 'b1').result.ok, true)
  call(tr, 'voice-pack', 'pet.say', { text: '第二句' }, 'b2')
  assert.equal(replyOf(tr, 'voice-pack', 'b2').result.reason, 'rate-limited')
  t += 3001
  call(tr, 'voice-pack', 'pet.say', { text: '第三句' }, 'b3')
  assert.equal(replyOf(tr, 'voice-pack', 'b3').result.ok, true)
  assert.deepEqual(page.says, ['第一句', '第三句'])
})

test('托管定时器：到点经 RPC 回调；RESTING 暂停、唤醒恢复；unmount 全清', async () => {
  const { rt, tr } = setup()
  rt.hostScan([ITEM()]); rt.setEnabled('voice-pack', true); ready(tr)
  call(tr, 'voice-pack', 'timer.set', { ms: 15, repeat: false, localId: 'L1' }, 't1')
  const timerId = replyOf(tr, 'voice-pack', 't1').result.timerId
  await sleep(40)
  assert.ok(tr.channels.get('voice-pack').sent.some(m => m.kind === 'timer' && m.localId === 'L1'))
  // 休眠中登记：不计时；唤醒后补
  rt.setResting(true)
  call(tr, 'voice-pack', 'timer.set', { ms: 15, repeat: false, localId: 'L2' }, 't2')
  await sleep(40)
  assert.ok(!tr.channels.get('voice-pack').sent.some(m => m.kind === 'timer' && m.localId === 'L2'))
  rt.setResting(false)
  await sleep(40)
  assert.ok(tr.channels.get('voice-pack').sent.some(m => m.kind === 'timer' && m.localId === 'L2'))
  // interval 登记后卸载：定时器归零
  call(tr, 'voice-pack', 'timer.set', { ms: 5, repeat: true, localId: 'L3' }, 't3')
  assert.equal(stateOf(rt).timerCount, 1)
  rt.setEnabled('voice-pack', false)
  tr.emit('voice-pack', { __cpe: 1, kind: 'call', plugin: 'voice-pack', method: 'deactivated', id: 'd1' })
  assert.equal(stateOf(rt).timerCount, 0)
  assert.equal(stateOf(rt).subCount, 0)
  await sleep(5)   // 房间延后一拍销毁（让应答先送达）
  assert.equal(tr.channels.get('voice-pack').closed, true)   // iframe 销毁即彻底回收
  const n = tr.channels.get('voice-pack').sent.length
  await sleep(30)
  assert.equal(tr.channels.get('voice-pack').sent.length, n) // 卸载后不再有 timer 喊话
})

test('unmount 后订阅归零：事件不再送进已销毁的房间', () => {
  const { rt, tr } = setup()
  rt.hostScan([ITEM()]); rt.setEnabled('voice-pack', true); ready(tr)
  call(tr, 'voice-pack', 'onEvent', { pattern: '*', subId: 's1' }, 'c2')
  rt.setEnabled('voice-pack', false)
  tr.emit('voice-pack', { __cpe: 1, kind: 'call', plugin: 'voice-pack', method: 'deactivated', id: 'd1' })
  const ch = tr.channels.get('voice-pack'), before = ch.sent.length
  rt.dispatch({ name: 'pet.poseChanged', data: { from: 'idle', to: 'happy' }, character: 'claude' })
  assert.equal(ch.sent.length, before)
})

test('activate 超时判 error；连续崩溃 3 次自动禁用', async () => {
  const { rt, tr } = setup({ activateMs: 15 })
  rt.hostScan([ITEM()])
  for (let i = 1; i <= 2; i++) {
    rt.setEnabled('voice-pack', true)
    await sleep(30)   // 不回 ready → 超时
    assert.equal(stateOf(rt).state, 'error')
    assert.equal(stateOf(rt).counters.crashes, i)
  }
  rt.setEnabled('voice-pack', true)
  await sleep(30)
  const p = stateOf(rt)
  assert.equal(p.state, 'disabled')                  // 第 3 次：自动禁用
  assert.match(p.error, /3 次/)
  await sleep(5)                                     // 一拍后房间销毁
  assert.equal(tr.channels.get('voice-pack').closed, true)
})

test('deactivate 限时：插件不配合也强制回收', async () => {
  const { rt, tr } = setup({ deactivateMs: 20 })
  rt.hostScan([ITEM()]); rt.setEnabled('voice-pack', true); ready(tr)
  rt.setEnabled('voice-pack', false)                 // 不发 deactivated
  await sleep(40)                                    // 1s 限时（测试缩到 20ms）到点强制回收 + 一拍销毁
  assert.equal(stateOf(rt).state, 'disabled')
  assert.equal(tr.channels.get('voice-pack').closed, true)
})

test('卸载宽限期：unmounting 期间迟到喊话/姿态被拒不上屏；生命周期与日志仍放行', async () => {
  const { rt, tr, page } = setup({ deactivateMs: 30 })
  rt.hostScan([ITEM()]); rt.setEnabled('voice-pack', true); ready(tr)
  rt.setEnabled('voice-pack', false)                 // 进入优雅卸载宽限期（测试缩到 30ms），还没收尾
  assert.equal(stateOf(rt).state, 'unmounting')
  call(tr, 'voice-pack', 'pet.say', { text: '迟到的聊天回复' }, 'late1')   // 模拟：慢请求这时才返回
  assert.equal(replyOf(tr, 'voice-pack', 'late1').error.reason, 'not-ready')
  call(tr, 'voice-pack', 'pet.playPose', { pose: 'happy' }, 'late2')
  assert.equal(replyOf(tr, 'voice-pack', 'late2').error.reason, 'not-ready')
  assert.equal(page.says.length, 0)                  // 迟到台词一句都不上屏
  assert.equal(page.shows.length, 0)                 // 姿态同样不上屏
  call(tr, 'voice-pack', 'log.info', { msg: '收尾日志' }, 'late3')
  assert.equal(replyOf(tr, 'voice-pack', 'late3').result.ok, true)   // 日志放行：方便插件收尾调试
  await sleep(50)                                    // 宽限期到点强制回收
  assert.equal(stateOf(rt).state, 'disabled')
})

test('storage 代办：经外壳转发、回包后回话；超时回 not-ready', async () => {
  const { rt, tr, shell } = setup()
  rt.hostScan([ITEM()]); rt.setEnabled('voice-pack', true); ready(tr)
  call(tr, 'voice-pack', 'storage.set', { key: 'pack', value: 'neko' }, 's1')
  const req = shell.sent.find(m => m.type === 'plugin:storage')
  assert.equal(req.plugin, 'voice-pack'); assert.equal(req.op, 'set'); assert.equal(req.key, 'pack')
  rt.shellReply({ reqId: req.reqId, result: { ok: true } })   // 嵌套信封：ok 嵌在 result 里（与三端外壳真实回包同构）
  assert.equal(replyOf(tr, 'voice-pack', 's1').result.ok, true)
  call(tr, 'voice-pack', 'storage.get', { key: 'pack' }, 's2')   // 外壳不回包
  await sleep(40)
  assert.equal(replyOf(tr, 'voice-pack', 's2').result.reason, 'not-ready')
  call(tr, 'voice-pack', 'storage.set', { key: 'k', value: 1 }, 's3')   // 失败信封：reason 取 result.error
  const req3 = shell.sent.filter(m => m.type === 'plugin:storage').pop()
  rt.shellReply({ reqId: req3.reqId, result: { ok: false, error: 'quota' } })
  assert.equal(replyOf(tr, 'voice-pack', 's3').result.reason, 'quota')
})

test('audio.play：路径越包拒绝；外壳未实现回 not-ready 不崩', async () => {
  const { rt, tr, shell } = setup()
  rt.hostScan([ITEM()]); rt.setEnabled('voice-pack', true); ready(tr)
  call(tr, 'voice-pack', 'audio.play', { path: '../../secret.mp3' }, 'a1')
  assert.equal(replyOf(tr, 'voice-pack', 'a1').error.reason, 'bad-path')
  call(tr, 'voice-pack', 'audio.play', { path: 'assets/claude/happy.mp3' }, 'a2')
  assert.ok(shell.sent.some(m => m.type === 'plugin:audio' && m.op === 'play'))
  await sleep(40)   // 外壳没回包（未实现）
  assert.equal(replyOf(tr, 'voice-pack', 'a2').result.reason, 'not-ready')
})

test('bus：强制 custom:<id>: 前缀；超 64KB 拒绝', () => {
  const { rt, tr } = setup()
  rt.hostScan([ITEM(), ITEM({ id: 'mail-box', manifest: M({ id: 'mail-box', events: ['custom:*'] }) })])   // 清单不带 url，入口地址由运行间拼
  rt.setEnabled('voice-pack', true); ready(tr)
  rt.setEnabled('mail-box', true); ready(tr, 'mail-box')
  call(tr, 'mail-box', 'onEvent', { pattern: 'custom:voice-pack:*', subId: 's1' }, 'c2')
  call(tr, 'voice-pack', 'bus.emit', { name: 'mail:new', data: { n: 1 } }, 'b1')
  assert.equal(replyOf(tr, 'voice-pack', 'b1').result.ok, true)
  const ev = tr.channels.get('mail-box').sent.find(m => m.kind === 'event')
  assert.equal(ev.event.name, 'custom:voice-pack:mail:new')
  call(tr, 'voice-pack', 'bus.emit', { name: 'big', data: { x: 'a'.repeat(70000) } }, 'b2')
  assert.equal(replyOf(tr, 'voice-pack', 'b2').error.reason, 'too-large')
})

test('phase2 桩：校验权限后回 phase2', () => {
  const { rt, tr } = setup()
  rt.hostScan([ITEM({ manifest: M({ permissions: ['events', 'secrets', 'ui:panel', 'net:api.deepseek.com'] }) })])
  rt.setEnabled('voice-pack', true); ready(tr)
  call(tr, 'voice-pack', 'secrets.handle', { key: 'llm.apiKey' }, 'p1')
  assert.equal(replyOf(tr, 'voice-pack', 'p1').error.reason, 'phase2')
  call(tr, 'voice-pack', 'ui.openPanel', { spec: {} }, 'p2')
  assert.equal(replyOf(tr, 'voice-pack', 'p2').error.reason, 'phase2')
  call(tr, 'voice-pack', 'net.fetch', { url: 'https://api.deepseek.com/x', domain: 'api.deepseek.com' }, 'p3')
  assert.equal(replyOf(tr, 'voice-pack', 'p3').error.reason, 'phase2')
  call(tr, 'voice-pack', 'net.fetch', { url: 'https://evil.example/x', domain: 'evil.example' }, 'p4')
  assert.equal(replyOf(tr, 'voice-pack', 'p4').error.reason, 'forbidden')   // 未声明域名：先拒权限
})

test('同时启用上限 8', () => {
  const { rt, tr } = setup()
  const items = Array.from({ length: 9 }, (_, i) => ITEM({ id: 'plug-' + i, manifest: M({ id: 'plug-' + i }), url: 'https://crosspet.app/plugins/plug-' + i + '/host.html' }))
  rt.hostScan(items)
  for (let i = 0; i < 8; i++) { assert.equal(rt.setEnabled('plug-' + i, true).ok, true); ready(tr, 'plug-' + i) }
  assert.equal(rt.setEnabled('plug-8', true).reason, 'limit')
})

test('热插拔：version 变化先卸载再装载；目录消失强制回收', async () => {
  const { rt, tr } = setup({ deactivateMs: 20 })
  rt.hostScan([ITEM()]); rt.setEnabled('voice-pack', true); ready(tr)
  const old = tr.channels.get('voice-pack')
  rt.hostScan([ITEM({ version: '1.0.1', mtime: 2, manifest: M({ version: '1.0.1' }) })])
  assert.ok(old.sent.some(m => m.kind === 'deactivate'))   // 先礼貌卸载（1s 限时，测试缩到 20ms）
  await sleep(40)                                    // 等强制回收 + 自动重装
  assert.equal(old.closed, true)                     // 旧房间拆了
  const ch = tr.channels.get('voice-pack')
  assert.ok(ch && ch !== old && ch.sent.some(m => m.kind === 'activate'))   // 原来启用着：自动装新的
  ready(tr)
  assert.equal(stateOf(rt).state, 'enabled')
  assert.equal(stateOf(rt).version, '1.0.1')
  rt.hostScan([])                                    // 目录被删：同样走回收
  await sleep(40)
  assert.equal(tr.channels.get('voice-pack').closed, true)
  assert.equal(rt.snapshot().length, 0)
})

test('宿主路注入：JSON 字符串行可解析；按 id 去重', () => {
  const { rt, tr } = setup()
  rt.hostScan([ITEM({ manifest: M({ events: ['*'] }) })])
  rt.setEnabled('voice-pack', true); ready(tr)
  call(tr, 'voice-pack', 'onEvent', { pattern: '*', subId: 's1' }, 'c2')
  rt.injectEvents([JSON.stringify({ id: 'e1', name: 'tool.pre', host: 'codex', character: 'claude', tool: 'read' }), '{坏行', { id: 'e1', name: 'tool.pre', host: 'codex', character: 'claude' }])
  const evs = tr.channels.get('voice-pack').sent.filter(m => m.kind === 'event')
  assert.equal(evs.length, 1)                        // 坏行跳过、重复 id 去掉
  assert.equal(evs[0].event.tool, 'read')
})

test('隐私：日志环形缓冲只留 200 条；事件条目不含对话内容字段', () => {
  const { rt } = setup()
  for (let i = 0; i < 250; i++) rt.dispatch({ name: 'pet.pat', data: { count: 1 }, character: 'claude' })
  const logs = rt.logs()
  assert.equal(logs.length, 200)
  for (const e of logs) assert.ok(!('prompt' in e) && !('content' in e))
})

test('入口 url：运行间按平台拼（node 无 window 走 file://；win 虚拟域名）；缺 dir 兜底 no-url', () => {
  const { rt, tr } = setup()
  rt.hostScan([ITEM()])
  rt.setEnabled('voice-pack', true)
  assert.equal(tr.channels.get('voice-pack').url, 'file:///data/plugins/voice-pack/plugins-entry.html')   // mac/linux：file://<dir>/plugins-entry.html
  rt.hostScan([ITEM({ id: 'mail-box', dir: '/data/plugins/mail-box/', manifest: M({ id: 'mail-box' }) })])
  rt.setEnabled('mail-box', true)
  assert.equal(tr.channels.get('mail-box').url, 'file:///data/plugins/mail-box/plugins-entry.html')   // 尾部斜杠去掉再拼入口文件名
  rt.hostScan([ITEM({ id: 'no-dir', dir: null, manifest: M({ id: 'no-dir' }) })])
  rt.setEnabled('no-dir', true)
  assert.equal(stateOf(rt, 'no-dir').state, 'error')   // 连 dir 都没有：mount 的 no-url 兜底报错不崩
  assert.match(stateOf(rt, 'no-dir').error, /入口地址/)
  global.window = { chrome: { webview: {} } }   // 模拟 Windows WebView2 环境（有 chrome.webview 桥）
  try {
    const { rt: rt2, tr: tr2 } = setup()
    rt2.hostScan([ITEM()])
    rt2.setEnabled('voice-pack', true)
    assert.equal(tr2.channels.get('voice-pack').url, 'https://crosspet.data/plugins/voice-pack/plugins-entry.html')   // win：虚拟域名固定地址
  } finally { delete global.window }
})

test('伴页事件转发：未激活也转外壳；主页面（已激活）不转发走本地 dispatch', () => {
  const tr = fakeTransport()
  const shell = { sent: [], send(m) { this.sent.push(m) } }
  const rt = createPluginRuntime({ transport: tr, shell })   // 不调 hello：模拟 companion 页（active=false）
  assert.equal(rt.companionEvent({ name: 'pet.pat', data: { count: 1 }, character: 'deepseek' }), true)
  assert.equal(shell.sent[0].type, 'plugin:companionEvent')
  assert.equal(shell.sent[0].cpe.character, 'deepseek')   // character 是该 companion 自己的角色
  rt.hello()   // 主页面激活后
  const n = shell.sent.length
  assert.equal(rt.companionEvent({ name: 'pet.pat', data: { count: 1 }, character: 'deepseek' }), false)   // 防重复：主页面不走外壳转发
  assert.equal(shell.sent.length, n)
})
test('character 定向：非主角色的气泡/姿态走 companionCall；主角色与花名册外回退主页面', () => {
  const { rt, tr, shell, page } = setup()
  rt.hostScan([ITEM()])
  rt.setEnabled('voice-pack', true)
  ready(tr)
  const calls = fn => shell.sent.filter(m => m.companionCall && m.companionCall.fn === fn).map(m => m.companionCall)
  call(tr, 'voice-pack', 'pet.say', { text: '伴宠你好', opts: { character: 'deepseek' } }, 's1')
  assert.deepEqual(calls('say'), [{ id: 'comp-ds', fn: 'say', args: ['伴宠你好'] }])
  assert.equal(page.says.length, 0)
  call(tr, 'voice-pack', 'pet.playPose', { pose: 'pat', opts: { character: 'deepseek' } }, 's2')
  assert.deepEqual(calls('show'), [{ id: 'comp-ds', fn: 'show', args: ['pat', true] }])
  assert.equal(page.shows.length, 0)
  call(tr, 'voice-pack', 'pet.say', { text: '主角你好', opts: { character: 'claude' } }, 's3')
  call(tr, 'voice-pack', 'pet.say', { text: '无名你好', opts: { character: 'ghost' } }, 's4')
  assert.deepEqual(page.says, ['主角你好', '无名你好'])   // 主角色与花名册外：回退主页面，不丢气泡
})

test('菜单契约：注册/上限拒载/快照带菜单/卸载清树', async () => {
  const { rt, tr, shell } = setup()
  rt.hostScan([ITEM({ manifest: M({ permissions: ['events', 'ui:menu', 'pet:pose'] }) })])
  rt.setEnabled('voice-pack', true)
  ready(tr)
  const reg = (item, cid) => { call(tr, 'voice-pack', 'ui.registerMenu', { item }, cid); return replyOf(tr, 'voice-pack', cid) }
  assert.equal(reg({ id: 'a', label: '甲' }, 'm1').result.ok, true)
  assert.equal(reg({ id: 'b', label: '乙', parent: 'a' }, 'm2').result.ok, true)
  assert.equal(reg({ id: 'c', label: '丙', parent: 'b' }, 'm3').error.reason, 'bad-menu')   // 深度 3 > 2（拒载回执在 error 字段）
  for (let i = 0; i < 10; i++) reg({ id: 'leaf' + i, label: '叶' + i }, 'L' + i)   // a/b 也占叶子额：12 总额 = a+b+10 叶
  assert.equal(reg({ id: 'leaf10', label: '叶10' }, 'L10').error.reason, 'bad-menu')        // 第 13 叶 > 12
  const snap = rt.snapshot().find(p => p.id === 'voice-pack')
  assert.equal(snap.menu.length, 12)                                                  // a+b+10 叶
  call(tr, 'voice-pack', 'ui.updateMenu', { id: 'a', patch: { checked: true } }, 'u1')
  assert.equal(rt.snapshot().find(p => p.id === 'voice-pack').menu.find(x => x.id === 'a').checked, true)
  call(tr, 'voice-pack', 'ui.unregisterMenu', { id: 'a' }, 'u2')                      // 级联删 b
  assert.equal(rt.snapshot().find(p => p.id === 'voice-pack').menu.length, 10)
  rt.hostScan([])                                                                     // 卸载清树（teardown 异步回收）
  await sleep(120)
  assert.equal(rt.snapshot().length, 0)
})
test('菜单 MENU-07：contributes.menu 静态声明 mount 成功自动注册', async () => {
  const { rt, tr } = setup()
  rt.hostScan([ITEM({ manifest: M({ permissions: ['events', 'ui:menu'], contributes: { menu: [{ id: 's1', label: '静一' }, { id: 's2', label: '静二', parent: 's1' }] } }) })])
  rt.setEnabled('voice-pack', true)
  ready(tr)
  const snap = rt.snapshot().find(p => p.id === 'voice-pack')
  assert.equal(snap.menu.length, 2)
  assert.equal(snap.menu.find(x => x.id === 's2').parent, 's1')
  rt.setEnabled('voice-pack', false)                                                  // MENU-05：禁用保留注册灰显
  await sleep(120)                                                                    // teardown 异步落 disabled
  const dis = rt.snapshot().find(p => p.id === 'voice-pack')
  assert.equal(dis.state, 'disabled')
  assert.equal(dis.menu.length, 2)
})
