const test = require('node:test')
const assert = require('node:assert/strict')
const { simulate } = require('../tools/cards_sim.js')
const R = require('../app/web/cards-rules.js')
const list = R.cardList(require('./fixtures/cards/mini.json'))

test('simulate：同一个种子结果一样，p50 不大于 p90', () => {
  const a = simulate(list, { players: 50, seed: 1 }), b = simulate(list, { players: 50, seed: 1 })
  assert.deepEqual(a, b)
  assert.ok(a.p50 <= a.p90)
  assert.equal(a.days.length, 50)
})
test('simulate：小卡池有星屑兜底，不会卡到 365 天', () => {
  assert.ok(simulate(list, { players: 50, seed: 2 }).p90 < 120)
})
