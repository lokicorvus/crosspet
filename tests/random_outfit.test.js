const test = require('node:test')
const assert = require('node:assert')
const R = require('../app/web/random-outfit.js')
const C = { skin: 'b', skinIds: ['a', 'b'] }

test('choose：换成不一样的一套，原版也算一套', () => {
  assert.strictEqual(R.choose(C, () => 0), '')
  assert.strictEqual(R.choose(C, () => 0.99), 'a')
  assert.strictEqual(R.choose({ skinIds: ['a'] }, () => 0), 'a')
  assert.strictEqual(R.choose({ skin: 'a', skinIds: ['a'] }, () => 0.5), '')
})

test('choose：没有别的衣服就不换', () => {
  for (const c of [undefined, {}, { skinIds: [] }]) assert.strictEqual(R.choose(c), null)
})

test('step：退场满 8 秒才换，只换一次', () => {
  let r = R.step(R.fresh(), ['gpt'], 0)
  assert.strictEqual(r.roll, null)
  r = R.step(r.state, ['gemini'], 5000); assert.strictEqual(r.roll, null)
  r = R.step(r.state, ['gemini'], 10000); assert.strictEqual(r.roll, null)
  r = R.step(r.state, ['gemini'], 15000); assert.strictEqual(r.roll, 'gpt')
  r = R.step(r.state, ['gemini'], 20000); assert.strictEqual(r.roll, null)
})

test('step：马上又回来了不换', () => {
  let r = R.step(R.fresh(), ['gpt'], 0)
  r = R.step(r.state, ['gemini'], 5000)
  r = R.step(r.state, ['gpt'], 10000)
  assert.ok(!('gpt' in r.state.left))
  r = R.step(r.state, ['gpt'], 30000); assert.strictEqual(r.roll, 'gemini')   // 换的是走了的那只
})

test('step：一起解散时一次换一个；同一个角色站着两只只算一个', () => {
  let r = R.step(R.fresh(), ['gpt', 'kimi', 'glm', 'kimi'], 0)
  r = R.step(r.state, ['gpt', 'kimi'], 5000); assert.deepStrictEqual(Object.keys(r.state.left), ['glm'])
  r = R.step(r.state, ['gpt'], 10000)
  const got = []
  for (const t of [20000, 25000, 30000]) { r = R.step(r.state, ['gpt'], t); got.push(r.roll) }
  assert.deepStrictEqual(got, ['glm', 'kimi', null])
})
