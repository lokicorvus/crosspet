// 更新 CrossPet 之后，用户装的本地插件还在：文件不动、启用状态和数据找得回、旧接口照样能跑（docs/架构.md「用户本地插件」）
const test = require('node:test')
const assert = require('node:assert/strict')
const { makePage } = require('./page_harness.cjs')
const { restore, read } = require('../app/web/plugin-store.js')
const { SUPPORTED, capabilities } = require('../app/web/plugins.js')

const init = `init(${JSON.stringify({ characters: { gpt: { name: 'GPT', poses: { idle: ['i.webp'], pat: ['p.webp'] } } } })})`
const scan = (...ids) => `setPlugins(${JSON.stringify(ids.map(id => ({ id, src: `file:///p/${id}/plugin.js?v=1` })))},"9.9.9",false)`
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
const toggle = (id, enabled) => `userPluginCommand({op:'toggle',id:'${id}',enabled:${enabled}})`

function memory(init = {}) {
  const m = new Map(Object.entries(init))
  return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), key: i => [...m.keys()][i] ?? null, get length() { return m.size } }
}
const web = (rev, enabled, n) => memory({ 'crosspet-plugins-rev': rev, 'crosspet-enabled-plugins-v1': JSON.stringify(enabled),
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
  const newer = web(5, ['demo'], 5)
  assert.equal(JSON.parse(restore(newer, file(3))).rev, 5)            // 网页新：文件跟上
  assert.deepEqual(read(newer).enabled, ['demo'])
  const older = web(2, ['demo'], 2)
  assert.equal(restore(older, file(7)), null)                         // 文件新：网页跟上
  assert.deepEqual([read(older).rev, read(older).enabled, read(older).data.demo.values.n], [7, ['old'], 7])
  assert.equal(restore(web(4, ['demo'], 4), file(4)), null)           // 一样：不来回写
  for (const bad of [null, '', '{"v":1,', '[]', '{"v":1,"rev":9}', '{"v":2,"rev":9,"enabled":[],"data":{}}']) {
    const s = web(3, ['demo'], 3)
    assert.deepEqual(JSON.parse(restore(s, bad)).enabled, ['demo'], String(bad))
    assert.equal(restore(memory(), bad), null)
  }
  // 加备份以前就启用的（没有版号）：第一次载入就补一份
  const legacy = memory({ 'crosspet-enabled-plugins-v1': '["demo"]' })
  assert.deepEqual(plain(JSON.parse(restore(legacy, null))), { v: 1, rev: 1, enabled: ['demo'], data: {} })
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
