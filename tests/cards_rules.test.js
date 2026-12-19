const test = require('node:test')
const assert = require('node:assert/strict')
const R = require('../app/web/cards-rules.js')
const bundle = require('./fixtures/cards/mini.json')
// 固定种子的随机数（mulberry32），测试可重复
const seeded = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }

test('RATES 加起来是 100，每一档都有', () => {
  assert.deepEqual(Object.keys(R.RATES).sort(), [...R.TIERS].sort())
  assert.ok(Math.abs(Object.values(R.RATES).reduce((a, b) => a + b, 0) - 100) < 1e-9)
})
test('basePet：皮肤算本人，彩蛋和不认识的不算', () => {
  assert.equal(R.basePet('deepseek-knit'), 'deepseek')
  assert.equal(R.basePet('gpt'), 'gpt')
  assert.equal(R.basePet('egg-deepseek-hat'), null)
  assert.equal(R.basePet('someone'), null)
})
test('cardList：主线卡 + N 卡，角色换成本人、去重', () => {
  const list = R.cardList(bundle)
  assert.equal(list.length, 9)
  assert.deepEqual(list.find(c => c.key === 'SR-claude-01'), { key: 'SR-claude-01', tier: 'SR', pets: ['claude'] })
  assert.deepEqual(list.find(c => c.key === 'N-deepseek-feast').pets, ['deepseek'])
  assert.deepEqual(list.find(c => c.key === 'R-egg-01').pets, [])
})
test('pool：角色专包含皮肤、双人、群像，不含彩蛋', () => {
  const keys = R.pool(R.cardList(bundle), 'deepseek').map(c => c.key).sort()
  assert.deepEqual(keys, ['N-deepseek-feast', 'R-deepseek-01', 'SSR-claude-deepseek-01', 'UR-deepseek-01', '群像-01'])
  assert.equal(R.pool(R.cardList(bundle), 'all').length, 9)
})
test('packKinds：all 在前，只列这一弹有卡的 pet，按 PETS 顺序', () => {
  assert.deepEqual(R.packKinds(R.cardList(bundle)), ['all', 'claude', 'deepseek', 'doubao', 'gemini', 'glm', 'gpt', 'grok', 'kimi', 'minimax', 'qwen'])
})
test('rollTier：minTier 以下的档位不会出', () => {
  const rng = seeded(1)
  for (let i = 0; i < 2000; i++) assert.ok(R.TIERS.indexOf(R.rollTier(rng, 'SR')) >= R.TIERS.indexOf('SR'))
})
test('rollTier：大量抽样接近 RATES', () => {
  const rng = seeded(7), n = 200000, got = {}
  for (let i = 0; i < n; i++) { const t = R.rollTier(rng); got[t] = (got[t] || 0) + 1 }
  for (const t of ['N', 'R', 'SR']) assert.ok(Math.abs(got[t] / n * 100 - R.RATES[t]) < 0.5, t)
})
test('rollTier：保底只把更低的档补成保底那一档，SSR 以上的概率不变', () => {
  const rng = seeded(11), n = 200000, got = {}
  for (let i = 0; i < n; i++) { const t = R.rollTier(rng, 'R'); got[t] = (got[t] || 0) + 1 }
  assert.equal(got.N, undefined)
  const want = { R: R.RATES.N + R.RATES.R, SR: R.RATES.SR, SSR: R.RATES.SSR, UR: R.RATES.UR, LR: R.RATES.LR }
  for (const t in want) assert.ok(Math.abs((got[t] || 0) / n * 100 - want[t]) < 0.5, `${t} ${got[t] / n * 100}`)
})
test('packSize：综合包 3 张，角色包 5 张；价格综合包 100、角色包 300 星屑', () => {
  assert.equal(R.packSize('all'), 3)
  assert.equal(R.packSize('claude'), 5)
  assert.deepEqual(R.PACK_PRICE, { all: 100, pet: 300 })
  assert.equal(R.LAST_SLOT_MIN, 'R')
})
test('drawPack：张数照给的，都在卡池里，最后一张 R 以上', () => {
  const pool = R.pool(R.cardList(bundle), 'all'), rng = seeded(3)
  for (const size of [3, 5]) for (let i = 0; i < 500; i++) {
    const keys = R.drawPack(pool, rng, size)
    assert.equal(keys.length, size)
    for (const k of keys) assert.ok(pool.some(c => c.key === k))
    assert.ok(R.TIERS.indexOf(pool.find(c => c.key === keys[size - 1]).tier) >= R.TIERS.indexOf('R'))
  }
})
test('drawPack：抽到的档位卡池里没有就往下降，降到底再往上找', () => {
  const only = [{ key: 'R-x', tier: 'R', pets: ['claude'] }]
  const rng = seeded(9)
  for (let i = 0; i < 200; i++) assert.deepEqual(R.drawPack(only, rng, 3), ['R-x', 'R-x', 'R-x'])
  const gap = [{ key: 'N-x', tier: 'N', pets: [] }, { key: 'UR-x', tier: 'UR', pets: [] }]
  for (let i = 0; i < 200; i++) for (const k of R.drawPack(gap, rng)) assert.ok(k === 'N-x' || k === 'UR-x')
})
test('drawPack：卡池是空的返回 []', () => {
  assert.deepEqual(R.drawPack([], seeded(1)), [])
})
test('cardList：不认识的档位（新一弹加了档、旧版程序）整张不要，不进卡池也不算总数', () => {
  const list = R.cardList({ 卡: [{ 卡号: 'X-1', 稀有度: '传说', 角色: ['claude'] }, { 卡号: 'R-1', 稀有度: 'R', 角色: ['claude'] }], N卡: [] })
  assert.deepEqual(list.map(c => c.key), ['R-1'])
})

// loki 2026-12-11 定：原来的数金光包太常见（约 3 包一次），收到「A + 重复卡星屑翻倍」
test('概率和重复卡星屑是 loki 定的数', () => {
  assert.deepEqual(R.RATES, { N: 52, R: 27, SR: 15, SSR: 4.5, UR: 1.4, LR: 0.1 })
  assert.deepEqual(R.DUST_GET, { N: 2, R: 10, SR: 30, SSR: 100, UR: 300, LR: 1200 })
})
