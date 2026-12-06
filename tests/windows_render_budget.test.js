const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const html = fs.readFileSync(require.resolve('../app/web/index.html'), 'utf8')
const initSource = html.slice(html.indexOf('const windowsHost ='), html.indexOf('// 主桌宠页面第一次 init 完'))
const motionSource = html.slice(html.indexOf('const RESTING ='), html.indexOf('// 不睡觉（设置里'))

function initProbe(win, role = 'main', roleInfo = null) {
  const loads = [], choices = []
  const ctx = vm.createContext({
    window: win ? { chrome: { webview: {} } } : {},
    Image: class { set src(u) { loads.push(u) } },
    manifest: null, characterTarget: null, charId: null, role, roleInfo,
    setCharacter: (...args) => choices.push(args),
    sendStoredFriendship() {}, askNotebookBackfill() {}, restoreGathered() {},
  })
  vm.runInContext(initSource, ctx)
  ctx.init({ characters: { a: { poses: { idle: ['a.webp'] } }, b: { poses: { idle: ['b.webp'] } } } }, 'b')
  return { loads, choices }
}

test('Windows uses the selected character and does not preload the roster', () => {
  assert.deepEqual(initProbe(true), { loads: [], choices: [['b', true]] })
  assert.deepEqual(initProbe(true, 'companion', { character: 'a' }), { loads: [], choices: [['a', false]] })
})

test('macOS keeps its existing image preloading', () => {
  assert.deepEqual(initProbe(false).loads, ['a.webp', 'b.webp'])
})

test('Windows rests after the idle threshold and resumes motion for work', () => {
  const classes = new Map()
  const classList = { toggle: (key, value) => classes.set(key, value) }
  let rest, delay
  const ctx = vm.createContext({
    windowsHost: true, pose: 'idle', performance: { now: () => 0 },
    document: { documentElement: { classList }, querySelectorAll: () => [], getElementById() {} },
    $: () => ({ classList }), MutationObserver: class { observe() {} },
    setTimeout: (fn, ms) => { rest = fn; delay = ms; return 1 }, clearTimeout() {},
    setInterval: () => 1, clearInterval() {}, requestAnimationFrame: () => 1,
  })
  vm.runInContext(motionSource, ctx)
  ctx.setPowerSave(false)
  assert.equal(delay, 30000)
  assert.equal(classes.get('win-idle-motion'), false)
  rest()
  assert.equal(classes.get('win-idle-motion'), true)
  ctx.pose = 'writing'
  ctx.noteRest('writing')
  assert.equal(classes.get('win-idle-motion'), false)
  ctx.pose = 'idle'
  ctx.setPowerSave(true)
  assert.equal(delay, 10000)
})
