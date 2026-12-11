const test = require('node:test')
const assert = require('node:assert/strict')
const R = require('../app/web/cards-rules.js')
const S = require('../app/web/cards-store.js')
const list = R.cardList(require('./fixtures/cards/mini.json'))
const at = (m, d, h = 12) => new Date(2026, m - 1, d, h).getTime()
const seeded = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }

const H = 3_600_000
test('claim：一次给 3 包，之后 3 小时内不能再领', () => {
  const a = S.claim(S.empty(), at(12, 20, 9))
  assert.equal(S.packsLeft(a), 3)
  assert.equal(S.claim(a, at(12, 20, 11)), null)
  assert.equal(S.nextClaimAt(a, at(12, 20, 11)), at(12, 20, 12))
  assert.equal(S.packsLeft(S.claim(a, at(12, 20, 12))), 6)
})
test('claim：一天最多 4 次（12 包），第二天零点以后才能再领', () => {
  let s = S.empty()
  for (const h of [8, 11, 14, 17]) s = S.claim(s, at(12, 20, h))
  assert.equal(S.packsLeft(s), 12)
  assert.equal(S.claim(s, at(12, 20, 21)), null)
  assert.equal(S.nextClaimAt(s, at(12, 20, 21)), at(12, 21, 0))
  assert.equal(S.packsLeft(S.claim(s, at(12, 21, 0))), 15)
})
test('claim：晚上领过，过了零点还要等满 3 小时', () => {
  const s = S.claim(S.empty(), at(12, 20, 23))
  assert.equal(S.claim(s, at(12, 21, 1)), null)
  assert.equal(S.nextClaimAt(s, at(12, 21, 1)), at(12, 21, 2))
})
test('claim：系统时间往回调，不能领', () => {
  const s = S.claim(S.empty(), at(12, 20, 12))
  assert.equal(S.claim(s, at(12, 10, 12)), null)
  assert.equal(S.claim(s, at(12, 20, 10)), null)
})
test('claim：很久没来也只给这一次的 3 包', () => {
  const s = S.claim(S.empty(), at(12, 1, 12))
  assert.equal(S.packsLeft(S.claim(s, at(12, 31, 12))), 6)
})
test('open：用掉一包，抽 3 张，第一次抽到算新卡，不给星屑', () => {
  const s = S.claim(S.empty(), at(12, 20))
  const r = S.open(s, 'CP-T', list, 'all', seeded(1))
  assert.equal(S.packsLeft(r.state), 2)
  assert.equal(r.drawn.length, 3)
  const first = r.drawn[0]
  assert.equal(first.isNew, true)
  assert.equal(first.dust, 0)
  assert.equal(r.state.sets['CP-T'].owned[first.key] >= 1, true)
})
test('open：重复卡换星屑，按档位给（全有了）', () => {
  let s = S.claim(S.empty(), at(12, 20))
  s.sets['CP-T'] = { owned: Object.fromEntries(list.map(c => [c.key, 1])), dustGot: 0, dustUsed: 0 }
  const r = S.open(s, 'CP-T', list, 'all', seeded(2))
  const want = r.drawn.reduce((n, d) => n + R.DUST_GET[d.tier], 0)
  assert.ok(r.drawn.every(d => !d.isNew))
  assert.equal(S.dustOf(r.state, 'CP-T'), want)
})
test('open：一包里抽到两张一样的，第二张算重复', () => {
  const one = [{ key: 'R-x', tier: 'R', pets: ['claude'] }]
  const r = S.open(S.claim(S.empty(), at(12, 20)), 'CP-T', one, 'all', seeded(1))
  assert.deepEqual(r.drawn.map(d => d.isNew), [true, false, false])
  assert.equal(S.dustOf(r.state, 'CP-T'), 2 * R.DUST_GET.R)
})
test('open：没包了或卡池是空的返回 null', () => {
  assert.equal(S.open(S.empty(), 'CP-T', list, 'all', seeded(1)), null)
  assert.equal(S.open(S.claim(S.empty(), at(12, 20)), 'CP-T', list, 'doubao-x', seeded(1)), null)
})
test('open 角色包：花 300 星屑、5 张都带她，不用免费包', () => {
  let s = S.empty()
  s.sets['CP-T'] = { owned: {}, dustGot: R.PACK_PRICE.pet, dustUsed: 0 }
  const r = S.open(s, 'CP-T', list, 'deepseek', seeded(4))
  assert.equal(r.drawn.length, 5)
  for (const d of r.drawn) assert.ok(list.find(c => c.key === d.key).pets.includes('deepseek'))
  assert.equal(r.state.sets['CP-T'].dustUsed, R.PACK_PRICE.pet)
  assert.equal(r.state.packs.used, 0)
})
test('open 角色包：星屑不够返回 null；canOpen 说得一样', () => {
  let s = S.claim(S.empty(), at(12, 20))
  s.sets['CP-T'] = { owned: {}, dustGot: R.PACK_PRICE.pet - 1, dustUsed: 0 }
  assert.equal(S.open(s, 'CP-T', list, 'deepseek', seeded(1)), null)
  assert.equal(S.canOpen(s, 'CP-T', list, 'deepseek'), false)
  assert.equal(S.canOpen(s, 'CP-T', list, 'all'), true)
  assert.equal(S.canOpen(S.empty(), 'CP-T', list, 'all'), false)
})
test('open 综合包：没有免费包就花 100 星屑；免费包优先', () => {
  let s = S.empty()
  s.sets['CP-T'] = { owned: {}, dustGot: R.PACK_PRICE.all, dustUsed: 0 }
  assert.equal(S.canOpen(s, 'CP-T', list, 'all'), true)
  const r = S.open(s, 'CP-T', list, 'all', seeded(3))
  assert.equal(r.drawn.length, 3)
  assert.equal(r.state.sets['CP-T'].dustUsed, R.PACK_PRICE.all)
  assert.equal(r.state.packs.used, 0)
  const free = S.claim(s, at(12, 20))
  const r2 = S.open(free, 'CP-T', list, 'all', seeded(3))
  assert.equal(r2.state.packs.used, 1)
  assert.equal(r2.state.sets['CP-T'].dustUsed, 0)
})
test('progress：只数这一弹 cards.json 里的卡', () => {
  const s = S.empty()
  s.sets['CP-T'] = { owned: { 'R-claude-01': 2, '已删的卡': 1 }, dustGot: 0, dustUsed: 0 }
  assert.deepEqual(S.progress(s, 'CP-T', list), { have: 1, total: 9 })
})
test('merge：各取多的，花掉的不会退回来', () => {
  const a = { v: 1, packs: { got: 9, used: 6 }, claims: { day: '2026-12-03', n: 1, last: at(12, 3, 9) }, sets: { 'CP-T': { owned: { a: 1 }, dustGot: 50, dustUsed: 40 } } }
  const b = { v: 1, packs: { got: 6, used: 2 }, claims: { day: '2026-12-02', n: 4, last: at(12, 2, 20) }, sets: { 'CP-T': { owned: { a: 3, b: 1 }, dustGot: 30, dustUsed: 0 } } }
  const m = S.merge(a, b)
  assert.deepEqual(m.packs, { got: 9, used: 6 })
  assert.deepEqual(m.claims, { day: '2026-12-03', n: 1, last: at(12, 3, 9) })
  assert.deepEqual(S.merge({ ...a, claims: { day: '2026-12-03', n: 3, last: at(12, 3, 15) } }, a).claims, { day: '2026-12-03', n: 3, last: at(12, 3, 15) })
  assert.deepEqual(m.sets['CP-T'], { owned: { a: 3, b: 1 }, dustGot: 50, dustUsed: 40 })
})
test('merge：坏数据当没有，两边都坏返回 null', () => {
  const ok = S.claim(S.empty(), at(12, 20))
  assert.deepEqual(S.merge(ok, null), ok)
  assert.deepEqual(S.merge('垃圾', ok), ok)
  assert.deepEqual(S.merge(ok, { v: 1, packs: { got: 'x' }, sets: { 'CP-T': { owned: { a: -1, b: 'y' } } } }), ok)
  assert.equal(S.merge(null, 42), null)
})
test('merge：弹名、卡号是 toString / constructor 这类名字也不出错，两边顺序结果一样', () => {
  const bad = JSON.parse('{"v":1,"packs":{"got":3,"used":0},"claims":{"day":"2026-12-20","n":1,"last":0},"sets":{"toString":{"owned":{"constructor":1},"dustGot":5,"dustUsed":0}}}')
  const a = S.merge(bad, S.empty()), b = S.merge(S.empty(), bad)
  assert.deepEqual(a, b)
  assert.deepEqual(a.sets.toString, { owned: { constructor: 1 }, dustGot: 5, dustUsed: 0 })
  assert.equal(S.dustOf(a, 'toString'), 5)
  assert.equal(S.dustOf(S.empty(), 'constructor'), 0)
  assert.deepEqual(S.progress(S.empty(), 'toString', [{ key: 'constructor', tier: 'R', pets: [] }]), { have: 0, total: 1 })
})
