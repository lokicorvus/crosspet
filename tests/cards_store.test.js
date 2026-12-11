const test = require('node:test')
const assert = require('node:assert/strict')
const R = require('../app/web/cards-rules.js')
const S = require('../app/web/cards-store.js')
const list = R.cardList(require('./fixtures/cards/mini.json'))
const at = (m, d, h = 12) => new Date(2026, m - 1, d, h).getTime()
const seeded = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }

test('grant：第一次给 3 包；同一天再调不变', () => {
  const a = S.grant(S.empty(), at(12, 20))
  assert.equal(S.packsLeft(a), 3)
  assert.equal(S.grant(a, at(12, 20, 23)), a)
})
test('grant：隔几天给几天的量，最多攒到 21 包', () => {
  let s = S.grant(S.empty(), at(12, 1))
  s = S.grant(s, at(12, 3))
  assert.equal(S.packsLeft(s), 9)
  s = S.grant(s, at(12, 31))
  assert.equal(S.packsLeft(s), 21)
})
test('grant：系统时间往回调，不给包、lastDay 不变', () => {
  const s = S.grant(S.empty(), at(12, 20))
  const back = S.grant(s, at(12, 10))
  assert.equal(back, s)
  assert.equal(back.lastDay, '2026-12-20')
})
test('open：用掉一包，抽 3 张，第一次抽到算新卡，不给星屑', () => {
  const s = S.grant(S.empty(), at(12, 20))
  const r = S.open(s, 'CP-T', list, 'all', seeded(1))
  assert.equal(S.packsLeft(r.state), 2)
  assert.equal(r.drawn.length, 3)
  const first = r.drawn[0]
  assert.equal(first.isNew, true)
  assert.equal(first.dust, 0)
  assert.equal(r.state.sets['CP-T'].owned[first.key] >= 1, true)
})
test('open：重复卡换星屑，按档位给（全有了）', () => {
  let s = S.grant(S.empty(), at(12, 20))
  s.sets['CP-T'] = { owned: Object.fromEntries(list.map(c => [c.key, 1])), dustGot: 0, dustUsed: 0 }
  const r = S.open(s, 'CP-T', list, 'all', seeded(2))
  const want = r.drawn.reduce((n, d) => n + R.DUST_GET[d.tier], 0)
  assert.ok(r.drawn.every(d => !d.isNew))
  assert.equal(S.dustOf(r.state, 'CP-T'), want)
})
test('open：一包里抽到两张一样的，第二张算重复', () => {
  const one = [{ key: 'R-x', tier: 'R', pets: ['claude'] }]
  const r = S.open(S.grant(S.empty(), at(12, 20)), 'CP-T', one, 'all', seeded(1))
  assert.deepEqual(r.drawn.map(d => d.isNew), [true, false, false])
  assert.equal(S.dustOf(r.state, 'CP-T'), 2 * R.DUST_GET.R)
})
test('open：没包了或卡池是空的返回 null', () => {
  assert.equal(S.open(S.empty(), 'CP-T', list, 'all', seeded(1)), null)
  assert.equal(S.open(S.grant(S.empty(), at(12, 20)), 'CP-T', list, 'doubao-x', seeded(1)), null)
})
test('open 角色包：花 300 星屑、5 张都带她，不用免费包', () => {
  let s = S.empty()
  s.sets['CP-T'] = { owned: {}, dustGot: R.PACK_PRICE, dustUsed: 0 }
  const r = S.open(s, 'CP-T', list, 'deepseek', seeded(4))
  assert.equal(r.drawn.length, 5)
  for (const d of r.drawn) assert.ok(list.find(c => c.key === d.key).pets.includes('deepseek'))
  assert.equal(r.state.sets['CP-T'].dustUsed, R.PACK_PRICE)
  assert.equal(r.state.packs.used, 0)
})
test('open 角色包：星屑不够返回 null；canOpen 说得一样', () => {
  let s = S.grant(S.empty(), at(12, 20))
  s.sets['CP-T'] = { owned: {}, dustGot: R.PACK_PRICE - 1, dustUsed: 0 }
  assert.equal(S.open(s, 'CP-T', list, 'deepseek', seeded(1)), null)
  assert.equal(S.canOpen(s, 'CP-T', list, 'deepseek'), false)
  assert.equal(S.canOpen(s, 'CP-T', list, 'all'), true)
  assert.equal(S.canOpen(S.empty(), 'CP-T', list, 'all'), false)
})
test('open：最后一张是新卡（有没有的卡时）', () => {
  let s = S.grant(S.empty(), at(12, 20))
  s.sets['CP-T'] = { owned: Object.fromEntries(list.filter(c => c.key !== 'SR-claude-01').map(c => [c.key, 1])), dustGot: 0, dustUsed: 0 }
  const r = S.open(s, 'CP-T', list, 'all', seeded(8))
  assert.deepEqual(r.drawn[2], { key: 'SR-claude-01', tier: 'SR', isNew: true, dust: 0 })
})
test('progress：只数这一弹 cards.json 里的卡', () => {
  const s = S.empty()
  s.sets['CP-T'] = { owned: { 'R-claude-01': 2, '已删的卡': 1 }, dustGot: 0, dustUsed: 0 }
  assert.deepEqual(S.progress(s, 'CP-T', list), { have: 1, total: 9 })
})
test('merge：各取多的，花掉的不会退回来', () => {
  const a = { v: 1, packs: { got: 9, used: 6 }, lastDay: '2026-12-03', sets: { 'CP-T': { owned: { a: 1 }, dustGot: 50, dustUsed: 40 } } }
  const b = { v: 1, packs: { got: 6, used: 2 }, lastDay: '2026-12-02', sets: { 'CP-T': { owned: { a: 3, b: 1 }, dustGot: 30, dustUsed: 0 } } }
  const m = S.merge(a, b)
  assert.deepEqual(m.packs, { got: 9, used: 6 })
  assert.equal(m.lastDay, '2026-12-03')
  assert.deepEqual(m.sets['CP-T'], { owned: { a: 3, b: 1 }, dustGot: 50, dustUsed: 40 })
})
test('merge：坏数据当没有，两边都坏返回 null', () => {
  const ok = S.grant(S.empty(), at(12, 20))
  assert.deepEqual(S.merge(ok, null), ok)
  assert.deepEqual(S.merge('垃圾', ok), ok)
  assert.deepEqual(S.merge(ok, { v: 1, packs: { got: 'x' }, sets: { 'CP-T': { owned: { a: -1, b: 'y' } } } }), ok)
  assert.equal(S.merge(null, 42), null)
})
test('merge：弹名、卡号是 toString / constructor 这类名字也不出错，两边顺序结果一样', () => {
  const bad = JSON.parse('{"v":1,"packs":{"got":3,"used":0},"lastDay":"2026-12-20","sets":{"toString":{"owned":{"constructor":1},"dustGot":5,"dustUsed":0}}}')
  const a = S.merge(bad, S.empty()), b = S.merge(S.empty(), bad)
  assert.deepEqual(a, b)
  assert.deepEqual(a.sets.toString, { owned: { constructor: 1 }, dustGot: 5, dustUsed: 0 })
  assert.equal(S.dustOf(a, 'toString'), 5)
  assert.equal(S.dustOf(S.empty(), 'constructor'), 0)
  assert.deepEqual(S.progress(S.empty(), 'toString', [{ key: 'constructor', tier: 'R', pets: [] }]), { have: 0, total: 1 })
})
