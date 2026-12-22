// 用主桌宠的实际页面和假时钟，手动补上假 DOM 不执行的外部脚本。
const { makePage } = require('./page_harness.cjs')
const test = require('node:test')
const assert = require('node:assert/strict')

const poses = Object.fromEntries(['idle', 'happy', 'pat', 'surprised', 'eat'].map(p => [p, [`claude/${p}.webp`]]))
const manifest = { characters: { claude: { name: 'Claude', lines: { happy: ['own line'] }, poses } } }
const init = `init(${JSON.stringify(manifest)})`
const scan = rev => `setPlugins([{id:'demo',src:'file:///plugins/demo/plugin.js?v=${rev}',hash:'${String(rev).repeat(64)}'}])`
const scripts = 'document.body.children.filter(el => el.tagName === "SCRIPT")'
const scans = e => e.msgs().filter(msg => msg.scanPlugins).length

async function fresh(companion = false) {
  const e = makePage()
  e.run('setPageHidden(false)')
  if (!companion) e.run(`localStorage.setItem("crosspet-enabled-plugins-v1",'["demo"]');localStorage.setItem("crosspet-plugin-trust-v1",'{"hash":{},"dev":["demo"]}')`)
  if (companion) e.run("setRole('companion', {id:'claude@cli', character:'claude'})")
  e.run(init)
  await e.advance(1000)
  return e
}

function install(e, body) {
  e.run(`document.currentScript = ${scripts}[0]
    CrossPet.register({ apiVersion: 1, activate(ctx) { ${body} } })
    document.currentScript = null
    ${scripts}[0].onload()`)
}

test('主桌宠立即扫描，以后每三秒一次，换衣服不增加扫描和实例', async () => {
  const e = await fresh()
  assert.equal(scans(e), 1)
  e.run(scan(1))
  install(e, 'window.starts = (window.starts || 0) + 1')
  e.run(init)
  await e.advance(6100)
  assert.equal(scans(e), 3)
  e.run(scan(1))
  assert.equal(e.run(scripts).length, 1)
  assert.equal(e.run('starts'), 1)
  assert.equal(e.run('CrossPet.version'), 1)
  assert.deepEqual(e.errors, [])
})

test('桌宠处理完状态和点击再通知插件，换好角色能读到新名字', async () => {
  const e = await fresh()
  e.run(scan(1))
  install(e, `
    ctx.on('state', (id, s) => ctx.say(id + ':' + s.event))
    ctx.on('click', kind => ctx.say(kind))
    ctx.on('character', id => ctx.say(id + ':' + ctx.character().name))
  `)
  e.run("hook('claude', 'happy', 'Stop')")
  assert.equal(e.state().pose, 'happy')
  assert.equal(e.state().bubble, 'claude:Stop')
  e.run("handleClick('pat')")
  assert.equal(e.state().bubble, 'pat')
  const characters = { ...manifest.characters, gpt: { name: 'GPT', lines: {}, poses: { idle: ['gpt/idle.webp'] } } }
  e.run(`init(${JSON.stringify({ characters })}); setCharacter('gpt', true)`)
  await e.advance(500)
  assert.equal(e.state().bubble, 'gpt:GPT')
  assert.deepEqual(e.errors, [])
})

test('同一页面编辑、停用和重装，旧的定时器和订阅不再触发', async () => {
  const e = await fresh()
  e.run('var log = []')
  e.run(scan(1))
  install(e, `
    const t = setInterval(() => log.push('tick'), 100)
    ctx.on('click', () => log.push('old'))
    return () => { clearInterval(t); log.push('stop') }
  `)
  await e.advance(150)
  e.run(scan(2))
  install(e, "ctx.on('click', () => log.push('new'))")
  e.run("handleClick('pat'); setPlugins([]); handleClick('pat')")
  await e.advance(500)
  assert.equal(e.run(scripts).length, 0)
  e.run(scan(2))
  assert.equal(e.run(scripts).length, 1)
  install(e, "ctx.on('click', () => log.push('back'))")
  e.run("handleClick('poke')")
  assert.deepEqual(Array.from(e.run('log')), ['tick', 'stop', 'new', 'back'])
  assert.deepEqual(e.errors, [])
})

test('额度回调出错可诊断，其他回调照常工作，临时动作会收回', async () => {
  const e = await fresh()
  e.run(scan(1))
  install(e, `
    ctx.on('quota', () => { throw Error('quota boom') })
    ctx.on('quota', () => ctx.show('eat', 3000))
  `)
  e.run("var imageErrors = []; setQuota('claude', {five:10})")
  const d = e.run('diagnoseDisplay().plugins')
  assert.deepEqual(Array.from(d.loaded), ['demo'])
  assert.equal(d.errors.length, 1)
  assert.equal(d.errors[0].plugin, 'demo')
  assert.equal(d.errors[0].stage, 'quota')
  assert.equal(e.state().pose, 'eat')
  await e.advance(3500)
  assert.equal(e.state().pose, 'idle')
  assert.deepEqual(e.errors, [])
})

test('额外桌宠不请求清单，也不加载插件', async () => {
  const e = await fresh(true)
  await e.advance(3100)
  e.run(scan(1))
  assert.equal(scans(e), 0)
  assert.equal(e.run(scripts).length, 0)
  assert.deepEqual(e.errors, [])
})
