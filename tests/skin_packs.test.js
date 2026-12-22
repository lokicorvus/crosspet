// 皮肤按需下载的判断（app/web/skin-packs.js）：node --test tests/skin_packs.test.js
const test = require('node:test')
const assert = require('node:assert')
const S = require('../app/web/skin-packs.js')

const skin = (id, version = 'v1') => ({ id, skinOf: 'gpt', skinName: id, version, file: `${id}-${version}.zip`, size: 4350000, sha256: 'ff' })
const cat = (...skins) => ({ tag: 'packs', skins })
const gpt = { id: 'gpt', name: 'GPT', outfit: '原版', images: { idle: 'i' } }
function make() {
  const sent = [], worn = [], rows = []
  const q = S.createQueue({ send: m => sent.push(m), wear: (c, s) => worn.push([c, s]), report: r => rows.push(r) })
  return { q, sent, worn, last: () => rows.at(-1) }
}
const st = (id, state, more = {}) => ({ kind: 'skin', id, state, ...more })

test('没有皮肤目录（Linux、旧外壳）：原样返回', () => assert.deepStrictEqual(S.merge([gpt], null, {}), [gpt]))

test('一套都没下载：补上原版和没下载的皮肤，图从 skins/ 读', () => {
  const [c] = S.merge([gpt], { catalog: cat(skin('a')), installed: {} }, {})
  assert.deepStrictEqual(c.skins, [
    { id: '', name: '原版', images: { idle: 'i' } },
    { id: 'a', name: 'a', images: { portrait: 'skins/a/portrait.webp', 'portrait-card': 'skins/a/portrait-card.webp' }, missing: true, size: 4350000, row: null },
  ])
  assert.equal(gpt.skins, undefined)
})

test('已下载的不重复；目录里没有的自制皮肤留着', () => {
  const c = { ...gpt, skins: [{ id: '', name: '原版' }, { id: 'a', name: 'a' }, { id: 'mine', name: '自制' }], skin: 'a' }
  const ids = S.merge([c], { catalog: cat(skin('a'), skin('b')), installed: { a: 'v1' } }, {})[0].skins.map(k => k.id)
  assert.deepStrictEqual(ids, ['', 'a', 'mine', 'b'])
})

test('一次下一个；只换上最后点的那套', () => {
  const { q, sent, worn, last } = make()
  q.setPacks({ catalog: cat(skin('a'), skin('b')), installed: {} })
  q.get('a'); q.get('b'); q.get('b')
  assert.deepStrictEqual(sent, [{ packGet: { kind: 'skin', id: 'a', version: 'v1', tag: 'packs', parts: [{ file: 'a-v1.zip', size: 4350000, sha256: 'ff' }] } }])
  assert.equal(last().b.state, 'queued')
  q.onState(st('a', 'done')); q.onState(st('b', 'done'))
  assert.equal(sent.length, 2)
  assert.deepStrictEqual(worn, [['gpt', 'b']])
})

test('下载途中手动换了别的：装好但不换', () => {
  const { q, worn } = make()
  q.setPacks({ catalog: cat(skin('a')), installed: {} })
  q.get('a'); q.manual(); q.onState(st('a', 'done'))
  assert.deepStrictEqual(worn, [])
})

test('失败自动重试一次，再失败等用户点；空间不够不重试', () => {
  const { q, sent, last } = make()
  q.setPacks({ catalog: cat(skin('a')), installed: {} })
  q.get('a'); q.onState(st('a', 'failed', { error: 'network' }))
  assert.equal(sent.length, 2)
  q.onState(st('a', 'failed', { error: 'network' }))
  assert.equal(sent.length, 2); assert.equal(last().a.state, 'failed')
  q.get('a'); assert.equal(sent.length, 3)
  q.onState(st('a', 'failed', { error: 'space' })); assert.equal(sent.length, 3)
})

test('取消：排队的直接拿掉，正在下的交给外壳，等它回话再下一个', () => {
  const { q, sent, last } = make()
  q.setPacks({ catalog: cat(skin('a'), skin('b'), skin('c')), installed: {} })
  q.get('a'); q.get('b'); q.get('c'); q.cancel('b')
  assert.equal(last().b, undefined)
  q.cancel('a'); assert.deepStrictEqual(sent.at(-1), { packCancel: { kind: 'skin', id: 'a' } })
  q.onState(st('a', 'cancelled')); assert.equal(sent.at(-1).packGet.id, 'c')
})

test('已下载的旧版自动更新：不换衣服、失败不打扰、一次启动只试一轮', () => {
  const { q, sent, worn, last } = make()
  const packs = { catalog: cat(skin('a', 'v2'), skin('b')), installed: { a: 'v1', mine: 'zz' } }
  q.setPacks(packs)
  assert.deepStrictEqual(sent.map(m => m.packGet.id), ['a'])
  q.onState(st('a', 'failed', { error: 'network' })); q.onState(st('a', 'failed', { error: 'network' }))
  assert.equal(last()?.a, undefined); assert.deepStrictEqual(worn, [])
  q.setPacks(packs); assert.equal(sent.length, 2)
})

test('用户点的排在自动更新前面', () => {
  const { q, sent } = make()
  q.setPacks({ catalog: cat(skin('a', 'v2'), skin('b', 'v2'), skin('c')), installed: { a: 'v1', b: 'v1' } })
  q.get('c'); q.onState(st('a', 'done'))
  assert.equal(sent.at(-1).packGet.id, 'c')
})

test('不认识的皮肤、别的种类的消息、没有目录：不动也不报错', () => {
  const { q, sent } = make()
  q.setPacks(null); q.get('a'); q.cancel('a'); q.onState({ kind: 'cards', id: 'CP-01', state: 'done' })
  assert.deepStrictEqual(sent, [])
})

test('取消还没落定又点了一次：等它停了重新下', () => {
  const { q, sent } = make()
  q.setPacks({ catalog: cat(skin('a')), installed: {} })
  q.get('a'); q.cancel('a'); q.get('a'); q.onState(st('a', 'cancelled'))
  assert.deepStrictEqual(sent.map(m => Object.keys(m)[0]), ['packGet', 'packCancel', 'packGet'])
})

test('进度照实报给设置页，下完拿掉', () => {
  const { q, last } = make()
  q.setPacks({ catalog: cat(skin('a')), installed: {} })
  q.get('a'); q.onState(st('a', 'downloading', { pct: 42 }))
  assert.deepStrictEqual(last(), { a: { state: 'downloading', pct: 42, error: null } })
  q.onState(st('a', 'done')); assert.deepStrictEqual(last(), {})
})

test('文件夹在、但坏得载不进来的皮肤：照样给下载', () => {
  const [c] = S.merge([gpt], { catalog: cat(skin('a')), installed: { a: 'bad' } }, {})
  assert.equal(c.skins[1].missing, true)
})

test('missing：汇总所有角色还没下载（含损坏）的皮肤 id 和总大小', () => {
  assert.deepStrictEqual(S.missing([gpt], null), { ids: [], totalSize: 0 })
  const c = { ...gpt, skins: [{ id: '', name: '原版' }, { id: 'a', name: 'a' }] }
  const m = S.missing([c], { catalog: cat(skin('a'), skin('b'), { ...skin('c'), skinOf: 'missing-char' }), installed: { a: 'v1' } })
  assert.deepStrictEqual(m, { ids: ['b'], totalSize: 4350000 })
  assert.deepStrictEqual(S.missing([gpt], { catalog: cat(skin('a')), installed: { a: 'bad' } }), { ids: ['a'], totalSize: 4350000 })
})

test('getAll：批量串行下载、去重、不自动换衣服', () => {
  const { q, sent, worn, last } = make()
  q.setPacks({ catalog: cat(skin('a'), skin('b'), skin('c')), installed: { a: 'v1' } })
  q.getAll()
  q.getAll()
  assert.deepStrictEqual(sent.map(m => m.packGet.id), ['b'])
  assert.equal(last().b.state, 'downloading')
  assert.equal(last().c.state, 'queued')
  q.onState(st('b', 'done'))
  assert.deepStrictEqual(sent.map(m => m.packGet.id), ['b', 'c'])
  q.onState(st('c', 'done'))
  assert.deepStrictEqual(worn, [])
  assert.deepStrictEqual(last(), {})
})

test('getAll：不覆盖用户单点的 wish，且磁盘空间不够时停止剩余批量队列', () => {
  const { q, sent, worn, last } = make()
  q.setPacks({ catalog: cat(skin('a'), skin('b'), skin('c')), installed: {} })
  q.get('a'); q.getAll()
  assert.deepStrictEqual(sent.map(m => m.packGet.id), ['a'])
  q.onState(st('a', 'done'))
  assert.deepStrictEqual(worn, [['gpt', 'a']])
  assert.equal(sent.at(-1).packGet.id, 'b')
  q.onState(st('b', 'failed', { error: 'space' }))
  assert.equal(sent.length, 2)
  assert.deepStrictEqual(last(), { b: { state: 'failed', pct: null, error: 'space' } })
})

test('cancelAll：取消正在下的、清空排队与失败提示', () => {
  const { q, sent, worn, last } = make()
  q.setPacks({ catalog: cat(skin('a'), skin('b'), skin('c')), installed: {} })
  q.getAll()
  q.cancelAll()
  assert.deepStrictEqual(sent.at(-1), { packCancel: { kind: 'skin', id: 'a' } })
  assert.equal(last().b, undefined)
  assert.equal(last().c, undefined)
  q.onState(st('a', 'cancelled'))
  assert.equal(sent.length, 2)
  assert.deepStrictEqual(worn, [])
  assert.deepStrictEqual(last(), {})
})
