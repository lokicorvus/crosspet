// 更新 CrossPet 之后，用户装的本地插件还在：文件不动、启用状态和数据找得回、旧接口照样能跑（docs/架构.md「用户本地插件」）
const test = require('node:test')
const assert = require('node:assert/strict')
const { makePage } = require('./page_harness.cjs')
const { restore, read } = require('../app/web/plugin-store.js')
const { SUPPORTED, capabilities } = require('../app/web/plugins.js')

const init = `init(${JSON.stringify({ characters: { gpt: { name: 'GPT', poses: { idle: ['i.webp'], pat: ['p.webp'] } } } })})`
const hash = v => String(v).repeat(64).slice(0, 64)
const scanAt = (v, ...ids) => `setPlugins(${JSON.stringify(ids.map(id => ({ id, src: `file:///p/${id}/plugin.js?v=${v}`, hash: hash(v) })))},"9.9.9",false)`
const scan = (...ids) => scanAt(1, ...ids)
const trust = (...ids) => ({ hash: Object.fromEntries(ids.map(id => [id, hash(1)])), dev: [] })
const scripts = 'document.body.children.filter(x => x.tagName === "SCRIPT")'
const plain = x => JSON.parse(JSON.stringify(x))
const backups = e => e.msgs().filter(m => 'pluginStore' in m).map(m => m.pluginStore)

async function open(saved, ...ids) {
  const e = makePage()
  e.run(`setPageHidden(false); restorePlugins(${JSON.stringify(saved)}); ${init}`)
  await e.advance(600)
  e.run(scan(...ids))
  return e
}
function run(e, id = 'demo', api = 1) {
  e.run(`document.currentScript = ${scripts}.find(s => s.src.includes('/${id}/'))
    CrossPet.register({ apiVersion: ${api}, activate(ctx) { window.ctx = ctx } })
    document.currentScript.onload(); document.currentScript = null`)
}
const status = (e, id = 'demo') => e.run(`pluginManager.core.info('${id}').status`)
const toggle = (id, enabled, v = 1) => `userPluginCommand({op:'toggle',id:'${id}',enabled:${enabled},hash:'${hash(v)}'})`

function memory(init = {}) {
  const m = new Map(Object.entries(init))
  return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), key: i => [...m.keys()][i] ?? null, get length() { return m.size } }
}
const web = (rev, enabled, n) => memory({ 'crosspet-plugins-rev': rev, 'crosspet-enabled-plugins-v1': JSON.stringify(enabled),
  'crosspet-plugin-trust-v1': JSON.stringify(trust(...enabled)),
  'crosspet-plugin:demo': JSON.stringify({ values: { n }, config: {}, version: 0 }), 'crosspet-friendship': '{}' })

test('网页存储被清空：从备份找回启用状态和数据，接着正常运行', async () => {
  const a = await open(null, 'demo')
  assert.deepEqual(backups(a), [])   // 没用过插件的人不多出一个文件
  a.run(toggle('demo', true)); run(a)
  await a.run("ctx.request('storage.set', { key: 'n', value: 42 })")
  await a.advance(400)
  const saved = backups(a).at(-1)

  const b = await open(saved, 'demo'); run(b)
  assert.equal(status(b), 'active')
  assert.equal(b.run("ctx.read('storage.snapshot').n"), 42)
  assert.deepEqual([...a.errors, ...b.errors], [])
})

test('连着写很多次只交最后那份，退出前没交的补交', async () => {
  const e = await open(null, 'demo')
  e.run(toggle('demo', true)); run(e)
  await e.advance(400)
  const before = backups(e).length
  for (let i = 1; i <= 20; i++) await e.run(`ctx.request('storage.set', { key: 'n', value: ${i} })`)
  await e.advance(400)
  assert.equal(backups(e).length, before + 1)
  await e.run("ctx.request('storage.set', { key: 'n', value: 99 })")
  e.run('pluginManager.close()')
  assert.equal(JSON.parse(backups(e).at(-1)).data.demo.values.n, 99)
})

test('一时扫不到文件只停实例，回来自动恢复；用户停用的不会自己打开', async () => {
  const e = await open(null, 'demo', 'other')
  e.run("userPluginCommand({op:'list'})")
  e.run(toggle('demo', true)); run(e)
  e.run(scan('other'))
  assert.equal(status(e), 'off')
  const row = JSON.parse(e.msgs().filter(m => m.userPluginView).at(-1).userPluginView).rows.find(r => r.id === 'demo')
  assert.deepEqual([row.enabled, row.status], [true, 'missing'])
  const scans = e.msgs().filter(m => m.scanPlugins).length
  await e.advance(3100)
  assert.ok(e.msgs().filter(m => m.scanPlugins).length > scans, '不再扫描就等不到它回来')
  e.run(scan('demo', 'other')); run(e)
  assert.equal(status(e), 'active')
  // 文件不见时也能停用
  e.run(scan('other')); e.run(toggle('demo', false)); e.run(scan('demo', 'other'))
  assert.equal(e.run(scripts).length, 0)
  assert.deepEqual(e.errors, [])
})

test('两份不一样时新的为准，坏文件不影响正常启动', () => {
  const file = rev => JSON.stringify(read(web(rev, ['old'], rev)))
  const save = (store, text) => { const r = restore(store, text); assert.equal(r.blocked, null, text); return r.save && JSON.parse(r.save) }
  const newer = web(5, ['demo'], 5)
  assert.equal(save(newer, file(3)).rev, 5)            // 网页新：文件跟上
  assert.deepEqual(read(newer).enabled, ['demo'])
  const older = web(2, ['demo'], 2)
  assert.equal(save(older, file(7)), null)             // 文件新：网页跟上
  assert.deepEqual([read(older).rev, read(older).enabled, read(older).data.demo.values.n], [7, ['old'], 7])
  assert.equal(save(web(4, ['demo'], 4), file(4)), null)   // 一样：不来回写
  const lost = memory({ 'crosspet-plugins-rev': 4 })       // 版号还在，名单和数据丢了
  assert.equal(save(lost, file(4)), null)
  assert.deepEqual([read(lost).enabled, read(lost).data.demo.values.n], [['old'], 4])
  for (const bad of [null, '', '{"v":1,', '[]', '{"v":1,"rev":9}', '{"v":1,"rev":9,"enabled":[false],"data":{}}',
    '{"v":1,"rev":9,"enabled":[],"data":{"demo":{"bad":1}}}']) {
    const s = web(3, ['demo'], 3), out = save(s, bad)
    assert.deepEqual([out.enabled, out.data.demo.values.n], [['demo'], 3], String(bad))
    assert.ok(out.rev > (bad?.includes('data') ? 9 : 2), '坏文件里的版号不能比修好的还大')
  }
  assert.equal(save(memory(), null), null)
  // 网页也空了：文件里能用的捡回来
  const part = memory(), mixed = JSON.parse(file(6)); mixed.data.x = { bad: 1 }
  save(part, JSON.stringify(mixed))
  assert.deepEqual([read(part).enabled, Object.keys(read(part).data)], [['old'], ['demo']])
  // 加备份以前就启用的（没有版号）：第一次载入就补一份
  assert.deepEqual(save(memory({ 'crosspet-enabled-plugins-v1': '["demo"]' }), null), { v: 1, rev: 1, enabled: ['demo'], trust: trust(), data: {} })
})

const file8 = JSON.stringify({ v: 1, rev: 8, enabled: ['fresh'], trust: trust('fresh'), data: { a: { values: { n: 8 }, config: {}, version: 0 }, b: { values: { n: 8 }, config: {}, version: 0 } } })
async function older(e, text) {
  e.run(`localStorage.setItem('crosspet-plugins-rev', 3); localStorage.setItem('crosspet-enabled-plugins-v1', '["old"]')
    setPageHidden(false); ${text}; ${init}; userPluginCommand({op:'list'}); ${scan('old', 'fresh')}`)
  await e.advance(600)
}
const blocked = e => JSON.parse(e.msgs().filter(m => m.userPluginView).at(-1).userPluginView).blocked

test('存档暂时读不到：不运行插件、不写文件，读到了自动接上', async () => {
  const e = makePage()
  await older(e, 'restorePlugins(false)')
  e.run(toggle('old', false) + ";userPluginCommand({op:'off'})")
  await e.advance(3100)
  assert.deepEqual([e.run(scripts).length, backups(e).length, blocked(e)], [0, 0, 'unreadable'])
  assert.ok(e.msgs().some(m => m.pluginRestore))
  e.run(`restorePlugins(${JSON.stringify(file8)}); ${scan('old', 'fresh')}`)
  assert.match(e.run(scripts + '[0].src'), /fresh/)
  assert.deepEqual([e.run(scripts).length, blocked(e)], [1, null])
  const asked = e.msgs().filter(m => m.pluginRestore).length
  await e.advance(6100)
  assert.equal(e.msgs().filter(m => m.pluginRestore).length, asked, '接上以后不再要')
  assert.deepEqual(e.errors, [])
})

test('恢复到一半网页存储写满：同样停住，下次重来；更新版的存档不动', async () => {
  const e = makePage()
  await older(e, `var full = true, real = localStorage.setItem; localStorage.setItem = (k, v) => { if (full && k.endsWith(':b')) throw Error('quota'); real(k, v) }
    restorePlugins(${JSON.stringify(file8)})`)
  assert.deepEqual([e.run(scripts).length, backups(e).length, blocked(e)], [0, 0, 'full'])
  assert.equal(e.run("localStorage.getItem('crosspet-plugins-rev')"), '3')
  e.run(`full = false; restorePlugins(${JSON.stringify(file8)}); ${scan('old', 'fresh')}`)
  assert.match(e.run(scripts + '[0].src'), /fresh/)

  const n = makePage()
  await older(n, `restorePlugins('{"v":2,"rev":1}')`)
  await n.advance(6100)
  assert.deepEqual([n.run(scripts).length, backups(n).length, blocked(n)], [0, 0, 'newer'])
  assert.ok(!n.msgs().some(m => m.pluginRestore))
})

test('网页存储写不进时停用：马上写进文件，重启后不会自己跑起来', async () => {
  for (const key of ['crosspet-enabled-plugins-v1', 'crosspet-plugins-rev']) {
    const e = await open(null, 'demo')
    e.run(toggle('demo', true)); run(e)
    e.run(`var real = localStorage.setItem; localStorage.setItem = (k, v) => { if (k === '${key}') throw Error('quota'); real(k, v) }`)
    e.run(toggle('demo', false))   // 不等 0.3 秒
    const text = backups(e).at(-1)
    assert.deepEqual(JSON.parse(text).enabled, [])
    const next = memory({ 'crosspet-enabled-plugins-v1': e.run("localStorage.getItem('crosspet-enabled-plugins-v1')"),
      'crosspet-plugins-rev': e.run("localStorage.getItem('crosspet-plugins-rev')") })
    assert.deepEqual(restore(next, text), { save: null, blocked: null })
    assert.deepEqual(read(next).enabled, [], key)
  }
})

test('v1 插件一直能跑，已公布的接口名一个都不能少', () => {
  assert.ok(SUPPORTED.includes(1), '去掉 1，用户装的插件会在更新后全部停掉')
  const { 说明, ...published } = require('./fixtures/plugin-api-v1.json')
  for (const [kind, names] of Object.entries(published))
    assert.deepEqual(names.filter(n => !capabilities[kind].includes(n)), [], `${kind} 少了已公布的接口`)
  for (const [kind, names] of Object.entries(capabilities))
    assert.deepEqual(names.filter(n => !published[kind].includes(n)), [], `${kind} 新增的接口补进 tests/fixtures/plugin-api-v1.json`)
})

test('接口版本太新的插件：说明原因，启用状态和数据都留着', async () => {
  const e = await open(null, 'demo')
  e.run(toggle('demo', true)); run(e, 'demo', 2)
  const { error } = plain(e.run("pluginManager.core.info('demo')"))
  assert.deepEqual([error.stage, error.newer], ['version', true])
  assert.deepEqual(JSON.parse(e.run("localStorage.getItem('crosspet-enabled-plugins-v1')")), ['demo'])
})

const row = (e, id = 'demo') => { e.run("userPluginCommand({op:'config'})"); return JSON.parse(e.msgs().filter(m => m.userPluginView).at(-1).userPluginView).rows.find(r => r.id === id) }

test('同名文件夹换了代码：先停下，重新信任才运行；内容没变的自动恢复', async () => {
  const e = await open(null, 'a', 'demo')
  e.run(toggle('demo', true) + ';' + toggle('a', true)); run(e)
  e.run(scan('a')); assert.equal(e.run("!!pluginManager.core.get('demo')?.active"), false)
  e.run(scan('a', 'demo')); run(e)          // 移走又放回，内容没变
  assert.equal(status(e), 'active')
  e.run(scanAt(2, 'a', 'demo'))
  assert.equal(e.run("!!pluginManager.core.get('demo')?.active"), false)
  assert.equal(e.run(scripts).length, 0)
  assert.deepEqual([row(e).status, row(e).enabled, row(e).hash], ['changed', true, hash(2)])
  e.run(toggle('demo', true, 1))            // 点的时候看到的是旧的那份：不算数
  e.run("userPluginCommand({op:'refresh'})"); e.run(scanAt(2, 'a', 'demo'))
  assert.equal(e.run(scripts).length, 0)
  e.run(toggle('demo', true, 2)); run(e)
  assert.equal(status(e), 'active')
  assert.deepEqual(plain(e.run("JSON.parse(localStorage.getItem('crosspet-enabled-plugins-v1'))")), ['demo', 'a'], '重新信任不改先后')

  // 退出期间换掉的，重启也不运行
  const next = await open(backups(e).at(-1))
  next.run(scanAt(3, 'demo'))
  assert.deepEqual([next.run(scripts).length, row(next).status], [0, 'changed'])
  next.run(scanAt(2, 'demo')); run(next)
  assert.equal(status(next), 'active')
  next.run(toggle('demo', false) + ';' + scanAt(2, 'demo'))
  assert.deepEqual(JSON.parse(backups(next).at(-1)).trust, { hash: { a: hash(1) }, dev: [] })
  assert.deepEqual([...e.errors, ...next.errors], [])
})

test('开发中：默认关，打开后改了直接重载，关掉后认当时那份', async () => {
  const dev = on => `userPluginCommand({op:'dev',id:'demo',enabled:${on}})`
  const e = await open(null, 'demo')
  e.run(dev(true)); assert.equal(row(e).dev, false, '没启用的不能直接标')
  e.run(toggle('demo', true)); run(e)
  e.run(scanAt(2, 'demo') + ';' + dev(true))
  assert.deepEqual([row(e).dev, row(e).status], [false, 'changed'], '没确认的代码不能靠它跳过确认')
  e.run(toggle('demo', true, 2)); run(e); e.run(dev(true) + ';' + scanAt(3, 'demo')); run(e)
  assert.deepEqual([row(e).dev, row(e).status], [true, 'active'])
  const next = await open(backups(e).at(-1)); next.run(scanAt(4, 'demo')); run(next)
  assert.equal(status(next), 'active')
  next.run(dev(false)); assert.equal(status(next), 'active')
  next.run(scanAt(5, 'demo')); assert.equal(row(next).status, 'changed')
  next.run("userPluginCommand({op:'off'})")
  assert.deepEqual(JSON.parse(backups(next).at(-1)).trust, { hash: {}, dev: [] })
  // 外壳没给摘要的一律不列
  next.run("setPlugins([{id:'demo',src:'file:///p/demo/plugin.js'}],'1',false)")
  assert.equal(row(next), undefined)
  assert.deepEqual([...e.errors, ...next.errors], [])
})
