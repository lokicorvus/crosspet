const test = require('node:test')
const assert = require('node:assert/strict')
const { create, MAX_ERRORS } = require('../app/web/plugins.js')

const file = (id, rev = 1) => ({ id, src: `file:///plugins/${id}/plugin.js?v=${rev}` })
function host() {
  const scripts = [], said = [], shown = []
  const doc = {
    body: { appendChild: s => scripts.push(s) },
    createElement: () => ({ dataset: {}, remove() { scripts.splice(scripts.indexOf(this), 1) } }),
  }
  const p = create({
    say: l => said.push(l), show: (pose, ms) => shown.push([pose, ms]),
    character: () => ({ id: 'claude', name: 'Claude' }),
  }, doc)
  function run(script, activate, apiVersion = 1) {
    doc.currentScript = script
    p.api.register({ apiVersion, activate })
    doc.currentScript = null
    script.onload?.()
  }
  return { ...p, scripts, run, said, shown }
}

test('同版本不重跑，改动只换自己，移除和重新放入各生效一次', () => {
  const h = host(), log = []
  function start(ctx) {
    log.push('+' + ctx.id)
    ctx.on('click', () => log.push(ctx.id))
    return () => log.push('-' + ctx.id)
  }
  h.sync([file('a'), file('b')])
  h.scripts.forEach(s => h.run(s, start))
  h.sync([file('a'), file('b')])
  h.sync([file('a', 2), file('b')])
  assert.equal(h.scripts.length, 2)
  h.run(h.scripts.find(s => s.src === file('a', 2).src), start)
  h.sync([file('a', 2)])
  h.emit('click', 'pat')
  h.sync([])
  h.sync([])
  h.emit('click', 'pat')
  assert.equal(h.scripts.length, 0)
  h.sync([file('a', 2)])
  h.run(h.scripts[0], start)
  assert.deepEqual(log, ['+a', '+b', '-a', '+a', '-b', 'a', '-a', '+a'])
  assert.deepEqual(h.diagnose().loaded, ['a'])
})

test('下载途中移除、同名重装，迟到的脚本和旧上下文都不能接管', () => {
  const h = host()
  h.sync([file('a')])
  const late = h.scripts[0], onload = late.onload
  h.sync([])
  h.sync([file('a')])
  h.run(late, ctx => ctx.say('late'))
  onload()
  let old
  h.run(h.scripts[0], ctx => { old = ctx })
  h.sync([file('a', 2)])
  old.say('stale')
  old.show('happy')
  old.on('click', () => h.said.push('stale'))
  h.run(h.scripts[0], ctx => ctx.on('click', () => ctx.say('new')))
  h.emit('click', 'poke')
  assert.deepEqual(h.said, ['new'])
  assert.deepEqual(h.shown, [])
})

test('版本不符、脚本出错、启动中断都不算已加载，修好后能再启动', () => {
  const h = host()
  h.sync([file('old'), file('bad'), file('broken'), file('empty')])
  const [old,bad,broken,empty] = h.scripts.slice()
  h.run(old, () => h.said.push('wrong version'), 2)
  bad.onerror()
  h.run(broken, ctx => { ctx.on('click', () => h.said.push('broken')); throw Error('private') })
  empty.onload()
  h.emit('click')
  assert.deepEqual(h.diagnose().loaded, [])
  assert.deepEqual(h.diagnose().errors.map(e => e.stage), ['version', 'load', 'activate', 'register'])
  assert.ok(!JSON.stringify(h.diagnose()).includes('private'))
  h.sync([file('broken', 2)])
  h.run(h.scripts[0], ctx => ctx.say('fixed'))
  assert.deepEqual(h.said, ['fixed'])
})

test('回调、异步拒绝和清理出错互不影响，诊断只留最近几条', async () => {
  const h = host()
  h.sync([file('bad'), file('good')])
  h.run(h.scripts[0], ctx => {
    ctx.on('click', () => { throw Error('boom') })
    ctx.on('quota', async () => { throw Error('async') })
    return () => { throw Error('cleanup') }
  })
  h.run(h.scripts[1], ctx => ctx.on('click', k => ctx.say(k)))
  for (let i = 0; i < MAX_ERRORS + 1; i++) h.emit('click', 'pat')
  h.emit('quota', 'gpt', null)
  await new Promise(resolve => setImmediate(resolve))
  h.sync([file('good')])
  h.emit('click', 'poke')
  assert.equal(h.said.length, MAX_ERRORS + 2)
  assert.equal(h.said.at(-1), 'poke')
  const { errors } = h.diagnose()
  assert.equal(errors.length, MAX_ERRORS)
  assert.ok(errors.every(e => e.plugin === 'bad'))
  assert.deepEqual(errors.slice(-3).map(e => e.stage), ['click', 'quota', 'dispose'])
})

test('上下文只订阅需要的事件，能取消，也能在回调中继续订阅', () => {
  const h = host()
  h.sync([file('demo')])
  h.run(h.scripts[0], ctx => {
    assert.throws(() => ctx.on('nope', () => {}))
    const off = ctx.on('character', () => {
      off()
      ctx.on('state', (id, s) => ctx.show(s.pose))
      ctx.say(ctx.character().name)
      ctx.show('eat', 2000)
    })
  })
  h.emit('character', 'claude')
  h.emit('character', 'gpt')
  h.emit('state', 'gpt', { pose: 'happy' })
  assert.deepEqual(h.said, ['Claude'])
  assert.deepEqual(h.shown, [['eat', 2000], ['happy', 5000]])
})

test('插件改写额度明细，不会改到桌宠和另一个插件', () => {
  const h = host(), q = { windows: [{ used: 52 }] }
  h.sync([file('a'), file('b')])
  h.run(h.scripts[0], ctx => ctx.on('quota', (_, data) => { data.windows[0].used = 99 }))
  h.run(h.scripts[1], ctx => ctx.on('quota', (_, data) => ctx.say(data.windows[0].used)))
  h.emit('quota', 'gpt', q)
  assert.equal(q.windows[0].used, 52)
  assert.deepEqual(h.said, ['52'])
})

test('启动还没结束就拔掉，迟到的清理函数也只执行一次', async () => {
  const h = host(), log = []
  h.sync([file('a')])
  h.run(h.scripts[0], async ctx => {
    await Promise.resolve()
    ctx.say('late')
    return () => log.push('stop')
  })
  h.sync([])
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(h.said, [])
  assert.deepEqual(log, ['stop'])
})
