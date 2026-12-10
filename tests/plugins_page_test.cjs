// 用户插件在主桌宠页面里：init 带插件清单时插进 <script>（只一次）、事件分发、说话做动作、额外那只不加载。
// 跑 app/web/index.html 里整段真实脚本（tests/page_harness.cjs）；假 DOM 不执行插进来的脚本，这里照浏览器的样子替它执行
//   node tests/plugins_page_test.cjs
'use strict'
const { makePage, WEB } = require('./page_harness.cjs')
const path = require('path')

const POSES = ['idle', 'thinking', 'happy', 'pat', 'surprised', 'eat']
const frames = list => Object.fromEntries(list.map(p => [p, [`claude/${p}.webp`]]))
const manifest = { characters: { claude: { name: 'Claude', greeting: 'hi', lines: { happy: ['own line'] }, poses: frames(POSES) } },
  plugins: [{ id: 'demo', src: 'file:///plugins/demo/plugin.js' }] }
const PLUGIN = `
  var __got = []
  CrossPet.on('state', (id, s) => { __got.push(['state', id, s.pose]); if (s.pose === 'happy') CrossPet.say('plugin says hi') })
  CrossPet.on('click', k => __got.push(['click', k]))
  CrossPet.on('quota', id => { throw Error('quota boom') })
`
function assert(c, msg) { if (!c) throw Error(msg) }
const scripts = e => e.run(`document.body.children.filter(c => c.tagName === 'SCRIPT').map(c => ({ src: c.src, plugin: c.dataset.plugin }))`)
// 照浏览器执行插件脚本：执行期间 document.currentScript 指着它
function runPlugin(e) {
  e.run(`document.currentScript = document.body.children.find(c => c.dataset.plugin === 'demo')`)
  e.run(PLUGIN)
  e.run(`document.currentScript = null`)
}

async function fresh(role = 'main') {
  const e = makePage()
  if (role === 'companion') e.run(`setRole('companion', { id: 'claude@cli', key: 'claude@cli', character: 'claude', client: 'claude-cli', label: '终端' })`)
  e.run(`init(${JSON.stringify(manifest)})`)
  await e.advance(1000)
  if (e.state().charId !== 'claude') { e.run(`setCharacter('claude', true)`); await e.advance(1000) }
  return e
}

const cases = [
  ['inserted_once', async e => {
    e.run(`init(${JSON.stringify(manifest)})`)
    const s = scripts(e)
    assert(s.length === 1 && s[0].plugin === 'demo' && s[0].src === manifest.plugins[0].src, JSON.stringify(s))
  }],
  ['events_and_say', async e => {
    runPlugin(e)
    e.run(`hook('claude', 'happy', 'Stop')`)
    assert(e.state().pose === 'happy' && e.state().bubble === 'plugin says hi', JSON.stringify(e.state()))   // 她演完自己的才轮到插件，话没被盖掉
    e.run(`handleClick('pat')`)
    const got = e.run('__got')
    assert(JSON.stringify(got) === JSON.stringify([['state', 'claude', 'happy'], ['click', 'pat']]), JSON.stringify(got))
  }],
  ['error_isolated_and_diagnosed', async e => {
    runPlugin(e)
    e.run(`setQuota('claude', { five: 10 })`)
    e.run('var imageErrors = []')   // 在 index.html 前一段脚本里定义，页面测试只跑最后一段
    const d = e.run('diagnoseDisplay().plugins')
    assert(d.loaded[0] === 'demo' && d.errors.length === 1 && d.errors[0].plugin === 'demo' && d.errors[0].stage === 'quota', JSON.stringify(d))
  }],
  ['show_reverts', async e => {
    e.run(`CrossPet.show('eat', 3000)`)
    assert(e.state().pose === 'eat', e.state().pose)
    await e.advance(3500)
    assert(e.state().pose === 'idle', e.state().pose)
  }],
  ['character_event', async e => {
    runPlugin(e)
    e.run(`CrossPet.on('character', id => __got.push(['character', id]))`)
    const m = JSON.parse(JSON.stringify(manifest)); m.characters.gpt = { name: 'GPT', lines: {}, poses: { idle: ['gpt/idle.webp'] } }
    e.run(`init(${JSON.stringify(m)}); setCharacter('gpt', true)`)
    await e.advance(1000)
    assert(e.run('__got').some(x => x[0] === 'character' && x[1] === 'gpt'), JSON.stringify(e.run('__got')))
    assert(e.run(`CrossPet.character().id`) === 'gpt', 'character()')
  }],
  ['companion_does_not_load', async e => {
    assert(scripts(e).length === 0, JSON.stringify(scripts(e)))
  }, 'companion'],
]

;(async () => {
  const failures = []
  for (const [name, fn, role] of cases) {
    try {
      const e = await fresh(role)
      await fn(e)
      if (e.errors.length) throw Error(`page errors: ${JSON.stringify(e.errors)}`)
    } catch (err) { failures.push({ name, error: err.message }) }
  }
  console.log(JSON.stringify({ file: path.join(WEB, 'index.html'), passed: cases.length - failures.length, failed: failures.length, failures }, null, 2))
  if (failures.length) process.exitCode = 1
})()
