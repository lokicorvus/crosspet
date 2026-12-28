const test = require('node:test')
const assert = require('node:assert/strict')
const R = require('../app/web/cards-rules.js')
const S = require('../app/web/cards-store.js')
const list = R.cardList(require('./fixtures/cards/mini.json'))
const at = (m, d, h = 12) => new Date(2026, m - 1, d, h).getTime()
const seeded = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }

const H = 3_600_000
// 刚在 t 领空了、今天还没算次数的存档
const drained = t => ({ ...S.empty(), claims: { day: null, n: 0, last: t } })
test('claim：第一次直接领攒满的 12 包，之后 1 小时内不能再领', () => {
  const a = S.claim(S.empty(), at(12, 20, 9))
  assert.equal(S.packsLeft(a), 12)
  assert.equal(S.claim(a, at(12, 20, 10) - 1), null)
  assert.equal(S.nextClaimAt(a, at(12, 20, 9) + H / 2), at(12, 20, 10))
  assert.equal(S.packsLeft(S.claim(a, at(12, 20, 10))), 15)
})
test('claim：每小时领，一天最多 24 包，第二天零点以后才能再领', () => {
  let s = drained(at(12, 20, 7))
  for (let h = 8; h < 16; h++) s = S.claim(s, at(12, 20, h))
  assert.equal(S.packsLeft(s), 24)
  assert.equal(S.claim(s, at(12, 20, 21)), null)
  assert.equal(S.nextClaimAt(s, at(12, 20, 21)), at(12, 21, 0))
  assert.equal(S.packsLeft(S.claim(s, at(12, 21, 0))), 36)
})
test('claim：晚上领过，过了零点还要等满 1 小时', () => {
  const s = S.claim(S.empty(), at(12, 20, 23) + H / 2)
  assert.equal(S.claim(s, at(12, 21, 0)), null)
  assert.equal(S.nextClaimAt(s, at(12, 21, 0)), at(12, 21, 0) + H / 2)
})
test('claim：系统时间往回调，不能领', () => {
  const s = S.claim(S.empty(), at(12, 20, 12))
  assert.equal(S.claim(s, at(12, 10, 12)), null)
  assert.equal(S.claim(s, at(12, 20, 10)), null)
})
test('claim：没领的攒着，最多 12 包；很久没来也是 12 包，领完重新攒', () => {
  const s = drained(at(12, 1, 12))
  assert.deepEqual([13, 14, 15, 16, 17, 23].map(h => S.packsLeft(S.claim(s, at(12, 1, h)))), [3, 6, 9, 12, 12, 12])
  const late = S.claim(s, at(12, 31, 12))
  assert.equal(S.packsLeft(late), 12)
  assert.equal(S.nextClaimAt(late, at(12, 31, 12)), at(12, 31, 13))
})
test('claim：不满一小时的零头留着', () => {
  const s = S.claim(drained(at(12, 20, 9)), at(12, 20, 11) + H / 2)
  assert.equal(S.packsLeft(s), 6)
  assert.equal(S.nextClaimAt(s, at(12, 20, 11) + H / 2), at(12, 20, 12))
})
test('claim：今天只剩 1 份能领，攒的其余留到明天，不多给', () => {
  const s = { ...S.empty(), claims: { day: '2026-12-20', n: 7, last: at(12, 20, 12) } }
  const a = S.claim(s, at(12, 20, 22))
  assert.equal(S.packsLeft(a), 3)
  assert.equal(S.claim(a, at(12, 20, 23)), null)
  assert.equal(S.packsLeft(S.claim(a, at(12, 21, 0))), 15)
})
test('claim：一天来两次、隔 4 小时，领满 24 包', () => {
  const a = S.claim(S.claim(drained(at(12, 19, 20)), at(12, 20, 9)), at(12, 20, 13))
  assert.equal(S.packsLeft(a), 24)
})
test('claim：1.4.5 的存档接着算，刚领过的不会多给', () => {
  const old = { v: 1, packs: { got: 6, used: 0 }, claims: { day: '2026-12-20', n: 2, last: at(12, 20, 9) }, sets: {} }
  const s = S.merge(old, null)
  assert.equal(S.claim(s, at(12, 20, 10) - 1), null)
  assert.equal(S.packsLeft(S.claim(s, at(12, 20, 12))), 15)
})
test('open：用掉一包，抽 3 张，第一次抽到算新卡，不给星屑', () => {
  const s = S.claim(S.empty(), at(12, 20))
  const r = S.open(s, 'CP-T', list, 'all', seeded(1))
  assert.equal(S.packsLeft(r.state), 11)
  assert.equal(r.drawn.length, 3)
  const first = r.drawn[0]
  assert.equal(first.isNew, true)
  assert.equal(first.dust, 0)
  assert.equal(r.state.sets['CP-T'].owned[first.key] >= 1, true)
})
test('open：重复卡换星屑，按档位给（全有了）', () => {
  const s = { ...S.claim(S.empty(), at(12, 20)), sets: { 'CP-T': { owned: Object.fromEntries(list.map(c => [c.key, 1])) } } }
  const r = S.open(s, 'CP-T', list, 'all', seeded(2))
  const want = r.drawn.reduce((n, d) => n + R.DUST_GET[d.tier], 0)
  assert.ok(r.drawn.every(d => !d.isNew))
  assert.equal(S.dustOf(r.state), want)
})
test('open：一包里抽到两张一样的，第二张算重复', () => {
  const one = [{ key: 'R-x', tier: 'R', pets: ['claude'] }]
  const r = S.open(S.claim(S.empty(), at(12, 20)), 'CP-T', one, 'all', seeded(1))
  assert.deepEqual(r.drawn.map(d => d.isNew), [true, false, false])
  assert.equal(S.dustOf(r.state), 2 * R.DUST_GET.R)
})
test('open：没包了或卡池是空的返回 null', () => {
  assert.equal(S.open(S.empty(), 'CP-T', list, 'all', seeded(1)), null)
  assert.equal(S.open(S.claim(S.empty(), at(12, 20)), 'CP-T', list, 'doubao-x', seeded(1)), null)
})
const rich = n => ({ ...S.empty(), dust: { got: n, used: 0 } })
test('buy：扣星屑、包加一，不开', () => {
  const a = S.buy(rich(400), list, 'claude')
  assert.equal(S.dustOf(a), 100)
  assert.equal(S.packsLeft(a, 'claude'), 1)
  assert.deepEqual(a.sets, {})
  assert.equal(S.buy(a, list, 'claude'), null)          // 只剩 100，不够 300
  const b = S.buy(a, list, 'all')
  assert.equal(S.dustOf(b), 0)
  assert.equal(S.packsLeft(b), 1)
})
test('buy：差 1 星屑买不了，刚好够能买', () => {
  for (const kind of ['all', 'claude']) {
    assert.equal(S.buy(rich(S.priceOf(kind) - 1), list, kind), null)
    const s = S.buy(rich(S.priceOf(kind)), list, kind)
    assert.equal(S.dustOf(s), 0)
    assert.equal(S.packsLeft(s, kind), 1)
  }
})
test('buy：卡池里没有的角色不卖', () => assert.equal(S.buy(rich(999), list, 'nobody'), null))
test('open：只扣包，不扣星屑；没包就开不了', () => {
  const a = S.buy(rich(1000), list, 'claude')
  const r = S.open(a, 'CP-T', list, 'claude', seeded(2))
  assert.equal(r.drawn.length, 5)
  assert.equal(S.packsLeft(r.state, 'claude'), 0)
  assert.equal(r.state.dust.used, 300)
  assert.equal(S.open(r.state, 'CP-T', list, 'claude', seeded(2)), null)
  assert.equal(S.open(rich(1000), 'CP-T', list, 'all', seeded(2)), null)   // 有星屑也不会自动买
})
test('open 专包：5 张都带她', () => {
  const r = S.open(S.buy(rich(300), list, 'deepseek'), 'CP-T', list, 'deepseek', seeded(4))
  for (const d of r.drawn) assert.ok(list.find(c => c.key === d.key).pets.includes('deepseek'))
})
test('星屑各弹通用：第一弹重复卡得的，第二弹能用', () => {
  const all = { ...S.empty(), packs: { got: 1, used: 0 }, sets: { 'CP-01': { owned: Object.fromEntries(list.map(c => [c.key, 1])) } } }
  const r = S.open(all, 'CP-01', list, 'all', seeded(3))
  const gain = r.drawn.reduce((n, d) => n + d.dust, 0)
  assert.ok(gain > 0)
  assert.equal(S.dustOf(r.state), gain)
  assert.equal('dustGot' in r.state.sets['CP-01'], false)
})
test('openList：能开的每包一项；这一弹没有的角色不算，也不丢', () => {
  const s = { ...S.empty(), packs: { got: 3, used: 1 }, petPacks: { claude: { got: 1, used: 0 }, nobody: { got: 2, used: 0 } } }
  assert.deepEqual(S.openList(s, list), ['all', 'all', 'claude'])
  assert.equal(S.canOpen(s, list, 'nobody'), false)
  assert.equal(S.packsLeft(S.merge(s, null), 'nobody'), 2)
})
test('progress：只数这一弹 cards.json 里的卡', () => {
  const s = { ...S.empty(), sets: { 'CP-T': { owned: { 'R-claude-01': 2, '已删的卡': 1 } } } }
  assert.deepEqual(S.progress(s, 'CP-T', list), { have: 1, total: 9 })
})
test('merge：各取多的，花掉的不会退回来', () => {
  const a = { v: 1, packs: { got: 9, used: 6 }, dust: { got: 50, used: 40 }, claims: { day: '2026-12-03', n: 1, last: at(12, 3, 9) }, sets: { 'CP-T': { owned: { a: 1 } } } }
  const b = { v: 1, packs: { got: 6, used: 2 }, dust: { got: 30, used: 0 }, petPacks: { claude: { got: 2, used: 1 } }, claims: { day: '2026-12-02', n: 4, last: at(12, 2, 20) }, sets: { 'CP-T': { owned: { a: 3, b: 1 } } } }
  const m = S.merge(a, b)
  assert.deepEqual(m.packs, { got: 9, used: 6 })
  assert.deepEqual(m.dust, { got: 50, used: 40 })
  assert.deepEqual(m.petPacks, { claude: { got: 2, used: 1 } })
  assert.deepEqual(m.claims, { day: '2026-12-03', n: 1, last: at(12, 3, 9) })
  assert.deepEqual(S.merge({ ...a, claims: { day: '2026-12-03', n: 3, last: at(12, 3, 15) } }, a).claims, { day: '2026-12-03', n: 3, last: at(12, 3, 15) })
  assert.deepEqual(m.sets['CP-T'], { owned: { a: 3, b: 1 } })
})
test('见面礼：500 星屑只送一次，老存档也补；关窗重开、从备份恢复都不再送', () => {
  const a = S.giveGift(S.empty())
  assert.equal(S.dustOf(a), 500)
  assert.equal(S.giveGift(a), null)
  assert.equal(S.giveGift(S.merge(JSON.parse(JSON.stringify(a)), null)), null)   // 关窗重开
  const old = { v: 1, packs: { got: 9, used: 9 }, claims: { day: null, n: 0, last: 0 }, sets: { A: { owned: { a: 2 }, dustGot: 700, dustUsed: 40 } } }
  const b = S.giveGift(S.merge(old, null))
  assert.equal(S.dustOf(b), 1160)
  const spent = S.buy(b, list, 'claude')
  for (const m of [S.merge(spent, old), S.merge(old, spent)]) {   // 备份是送之前的那份：花掉的不回来，也不再送
    assert.equal(S.dustOf(m), 860)
    assert.equal(S.giveGift(m), null)
  }
  // 换回不认识这个字段的旧版再换回来：补的还是同一份，余额不变
  const { gift, ...lost } = spent
  assert.equal(S.dustOf(S.giveGift(S.merge(lost, null))), 860)
})
test('见面礼：够买一个专包加两个综合包', () => {
  let s = S.giveGift(S.empty())
  for (const kind of ['claude', 'all', 'all']) s = S.buy(s, list, kind)
  assert.equal(S.dustOf(s), 0)
})
test('老存档：各弹星屑加起来，包和卡不变；再读一遍不变', () => {
  const old = { v: 1, packs: { got: 9, used: 6 }, claims: { day: null, n: 0, last: 0 }, sets: { A: { owned: { a: 2 }, dustGot: 50, dustUsed: 40 }, B: { owned: {}, dustGot: 30, dustUsed: 5 } } }
  const m = S.merge(old, null)
  assert.deepEqual(m.dust, { got: 80, used: 45 })
  assert.deepEqual(m.packs, { got: 9, used: 6 })
  assert.deepEqual(m.sets, { A: { owned: { a: 2 } } })
  assert.deepEqual(S.merge(m, null), m)
  assert.deepEqual(S.merge(old, m), m)
  const spent = S.buy({ ...m, dust: { got: 200, used: 45 } }, list, 'all')
  assert.equal(S.dustOf(S.merge(old, spent)), 55)       // 和旧的那份合并，花掉的 100 不回来
  assert.deepEqual(S.merge(spent, old), S.merge(old, spent))
})
test('存档里既有通用星屑、又有各弹剩下的旧星屑：只认通用的', () => {
  const m = S.merge({ ...S.empty(), dust: { got: 70, used: 20 }, sets: { A: { owned: { a: 1 }, dustGot: 500, dustUsed: 5 } } }, null)
  assert.deepEqual(m.dust, { got: 70, used: 20 })
  assert.deepEqual(m.sets, { A: { owned: { a: 1 } } })
})
test('merge：只买了专包、一张卡都没有的存档也留着；坏数字当 0', () => {
  const m = S.merge({ ...S.empty(), petPacks: { claude: { got: 2, used: 1 }, gpt: { got: -1, used: 'x' }, kimi: 3 } }, S.empty())
  assert.equal(S.packsLeft(m, 'claude'), 1)
  assert.equal(S.packsLeft(m, 'gpt'), 0)
  assert.equal(S.packsLeft(m, 'kimi'), 0)
})
test('merge：坏数据当没有，两边都坏返回 null', () => {
  const ok = S.claim(S.empty(), at(12, 20))
  assert.deepEqual(S.merge(ok, null), ok)
  assert.deepEqual(S.merge('垃圾', ok), ok)
  assert.deepEqual(S.merge(ok, { v: 1, packs: { got: 'x' }, sets: { 'CP-T': { owned: { a: -1, b: 'y' } } } }), ok)
  assert.equal(S.merge(null, 42), null)
})
test('merge：弹名、卡号是 toString / constructor 这类名字也不出错，两边顺序结果一样', () => {
  const bad = JSON.parse('{"v":1,"packs":{"got":3,"used":0},"petPacks":{"toString":{"got":2,"used":0},"__proto__":{"got":9,"used":0}},"claims":{"day":"2026-12-20","n":1,"last":0},"sets":{"toString":{"owned":{"constructor":1},"dustGot":5,"dustUsed":0}}}')
  const a = S.merge(bad, S.empty()), b = S.merge(S.empty(), bad)
  assert.deepEqual(a, b)
  assert.deepEqual(a.sets.toString, { owned: { constructor: 1 } })
  assert.equal(S.dustOf(a), 5)
  assert.equal(S.packsLeft(a, 'toString'), 2)
  assert.equal(S.packsLeft(S.empty(), 'constructor'), 0)
  assert.deepEqual(S.progress(S.empty(), 'toString', [{ key: 'constructor', tier: 'R', pets: [] }]), { have: 0, total: 1 })
})

test('送的包：取多的，只报变多的，重复同步不多给', () => {
  const t = { all: 2, pets: { claude: 1 } }
  const a = S.takeBonus(S.empty(), t)
  assert.deepEqual(a.gained, t)
  assert.equal(S.packsLeft(a.state), 2)
  assert.equal(S.packsLeft(a.state, 'claude'), 1)
  assert.equal(S.takeBonus(a.state, t), null)
  assert.equal(S.takeBonus(a.state, { all: 1, pets: {} }), null)
  assert.deepEqual(S.takeBonus(a.state, { all: 2, pets: { claude: 1, gpt: 1 } }).gained, { all: 0, pets: { gpt: 1 } })
})
test('只有送的专包、没买过：能开，开完就没了', () => {
  const s = S.takeBonus(S.empty(), { all: 0, pets: { claude: 1 } }).state
  assert.deepEqual(S.openList(s, list), ['claude'])
  const r = S.open(s, 'CP-T', list, 'claude', Math.random)
  assert.equal(r.drawn.length, 5)
  assert.equal(S.packsLeft(r.state, 'claude'), 0)
  assert.equal(S.open(r.state, 'CP-T', list, 'claude', Math.random), null)
})
test('合并：bonus 各取多的，旧存档没有就是 0，坏的丢掉', () => {
  const s = S.takeBonus(S.empty(), { all: 3, pets: { gpt: 2 } }).state
  assert.deepEqual(S.merge(s, { v: 1, packs: { got: 3, used: 3 } }).bonus, s.bonus)
  assert.deepEqual(S.merge({ v: 1, bonus: { all: -1, pets: { gpt: 'x' } } }, null).bonus, { all: 0, pets: {} })
})
