const test = require('node:test')
const assert = require('node:assert/strict')
const R = require('../app/web/rewards.js')
const MIN = 60_000, at = (d, h, m = 0) => new Date(2026, 11, d, h, m).getTime()
// 从 d 日 h 点起连着干 n 轮，每轮 mins 分钟
const work = (r, d, h, n, mins) => { let packs = 0; for (let i = 0; i < n; i++) { const s = at(d, h) + i * mins * MIN, x = R.addWork(r, s, s + mins * MIN); r = x.rewards; packs += x.packs } return { r, packs } }

test('满 1 小时给 1 包，零头留着', () => {
  const a = work(R.empty(), 1, 9, 5, 14)          // 70 分钟
  assert.equal(a.packs, 1)
  assert.equal(a.r.work.ms, 10 * MIN)
})
test('一轮最多算 30 分钟；结束比开始早的不算', () => {
  const x = R.addWork(R.empty(), at(1, 9), at(3, 4))
  assert.equal(x.packs, 0)
  assert.equal(x.rewards.work.ms, 30 * MIN)
  assert.deepEqual(R.addWork(R.empty(), at(1, 9), at(1, 8)).rewards.work.ms, 0)
})
test('一天 3 个封顶，多干的不攒；第二天重新算', () => {
  const a = work(R.empty(), 1, 8, 11, 30)         // 5.5 小时
  assert.equal(a.packs, 3)
  assert.equal(a.r.work.ms, 0)
  const b = work(a.r, 2, 8, 2, 30)
  assert.equal(b.packs, 1)
  assert.equal(b.r.work.got, 4)
})
test('零头隔天也留；跨零点按结束那天算', () => {
  const a = work(R.empty(), 1, 9, 1, 30).r
  const x = R.addWork(a, at(1, 23, 40), at(2, 0, 10))
  assert.equal(x.packs, 1)
  assert.equal(x.rewards.work.day, '2026-12-02')
  assert.equal(x.rewards.work.n, 1)
})
test('老成就每个角色一共 1 个，之后的新成就各 1 个，同一个不重复', () => {
  let r = R.settle({ claude: { milestones: { round1: 'a', days7: 'b' } }, gpt: { milestones: {} } })
  assert.deepEqual(R.totals(r), { all: 0, pets: { claude: 1 } })
  assert.equal(R.grant(r, 'claude', 'round1').packs, 0)
  const x = R.grant(r, 'claude', 'days30')
  assert.equal(x.packs, 1)
  assert.equal(R.grant(x.rewards, 'claude', 'days30').packs, 0)
  assert.equal(R.totals(x.rewards).pets.claude, 2)
})
test('补算的成就算老的，记过的不动', () => {
  let r = R.grant(R.empty(), 'gpt', 'round1').rewards
  r = R.addOld(r, 'gpt', ['round1', 'round100', 'days7'])
  assert.equal(R.totals(r).pets.gpt, 2)           // round1 一个，老的合起来一个
})
test('没有专包的角色算综合包', () => {
  let r = R.grant(R.empty(), 'my-cat', 'round1').rewards
  r = work(r, 1, 9, 2, 30).r
  assert.deepEqual(R.totals(r), { all: 2, pets: {} })
})
test('合并：成就取并集，干活取得到多的，换回旧备份不多送', () => {
  const old = R.grant(R.empty(), 'gpt', 'round1').rewards
  const now = work(R.grant(old, 'gpt', 'days7').rewards, 1, 9, 3, 30).r
  assert.deepEqual(R.merge(old, now), R.merge(now, old))
  assert.deepEqual(R.totals(R.merge(old, now)), R.totals(now))
  assert.equal(R.merge(old, now).work.ms, 30 * MIN)
  assert.equal(R.merge(undefined, null), undefined)
  assert.deepEqual(R.merge(undefined, now), now)
})
test('坏数据当没有', () => {
  for (const bad of [undefined, null, [], 'x', { work: { got: -1 }, pets: { gpt: 'round1' } }])
    assert.deepEqual(R.totals(bad), { all: 0, pets: {} })
})
