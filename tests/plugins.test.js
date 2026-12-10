// 用户插件（app/web/plugins.js）：只加载一次、分发、出错隔离、错误只留最近几条
const test = require('node:test')
const assert = require('node:assert')
const { create, MAX_ERRORS } = require('../app/web/plugins.js')

function host() {
  const h = { said: [], shown: [], inserted: [], current: null }
  h.p = create({
    say: l => h.said.push(l), show: (p, ms) => h.shown.push([p, ms]), character: () => ({ id: 'claude', name: 'Claude' }),
    current: () => h.current, insert: (p, fail) => { h.inserted.push(p.id); h.fail = fail },
  })
  return h
}

test('每个插件只加载一次，坏条目跳过', () => {
  const h = host()
  h.p.load([{ id: 'a', src: 'a.js' }, { id: 'b', src: 'b.js' }, null, { id: 3 }, { id: 'c' }])
  h.p.load([{ id: 'a', src: 'a.js' }, { id: 'd', src: 'd.js' }])
  h.p.load(undefined)
  assert.deepStrictEqual(h.inserted, ['a', 'b', 'd'])
  assert.deepStrictEqual(h.p.diagnose().loaded, ['a', 'b', 'd'])
})

test('分发到对应事件的监听，可以取消', () => {
  const h = host(), got = []
  const off = h.p.api.on('state', (id, s) => got.push([id, s.pose]))
  h.p.api.on('quota', id => got.push(['quota', id]))
  h.p.emit('state', 'claude', { pose: 'thinking' })
  h.p.emit('quota', 'gpt', {})
  off()
  h.p.emit('state', 'claude', { pose: 'happy' })
  assert.deepStrictEqual(got, [['claude', 'thinking'], ['quota', 'gpt']])
  assert.throws(() => h.p.api.on('nope', () => {}))
})

test('一个监听出错不影响别的，错误记到注册它的插件', () => {
  const h = host(), got = []
  h.current = 'bad'
  h.p.api.on('click', () => { throw Error('boom') })
  h.current = 'good'
  h.p.api.on('click', k => got.push(k))
  h.current = null
  h.p.emit('click', 'pat')
  assert.deepStrictEqual(got, ['pat'])
  const [e] = h.p.diagnose().errors
  assert.strictEqual(e.plugin, 'bad'); assert.strictEqual(e.stage, 'click'); assert.strictEqual(e.message, 'boom')
})

test('回调里再注册的监听算同一个插件', () => {
  const h = host()
  h.current = 'p1'
  h.p.api.on('character', () => h.p.api.on('click', () => { throw Error('x') }))
  h.current = null
  h.p.emit('character', 'gpt')
  h.p.emit('click', 'poke')
  assert.strictEqual(h.p.diagnose().errors[0].plugin, 'p1')
})

test('错误只留最近几条；加载失败也记', () => {
  const h = host()
  h.p.load([{ id: 'x', src: 'x.js' }])
  h.fail('load', 'cannot load x.js')
  h.p.api.on('state', () => { throw Error('e') })
  for (let i = 0; i < MAX_ERRORS + 5; i++) h.p.emit('state', 'claude', {})
  const errs = h.p.diagnose().errors
  assert.strictEqual(errs.length, MAX_ERRORS)
  assert.ok(errs.every(e => e.stage === 'state'))
})

test('say / show / character 转给页面', () => {
  const h = host()
  h.p.api.say('hi'); h.p.api.say(null); h.p.api.show('happy'); h.p.api.show('eat', 2000)
  assert.deepStrictEqual(h.said, ['hi', ''])
  assert.deepStrictEqual(h.shown, [['happy', 5000], ['eat', 2000]])
  assert.deepStrictEqual(h.p.api.character(), { id: 'claude', name: 'Claude' })
  assert.strictEqual(h.p.api.version, 1)
})
