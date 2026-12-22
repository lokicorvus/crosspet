// Windows 选完图片后焦点留在外壳上：外壳转来的 Esc 要能关掉投稿框，又不能和网页自己收到的那一下重复
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm')
const html = fs.readFileSync(path.join(__dirname, '../app/web/cards.html'), 'utf8')
const code = html.slice(html.indexOf("for (const t of ['change', 'cancel']) $('submissionFile')"), html.indexOf('// 到了能领的时间按钮自己亮'))

function page({ dialog = null } = {}) {
  let now = 1000, key
  const timers = [], posts = [], file = {}, keys = []
  const body = { dispatchEvent: e => keys.push(e.key) }
  const c = vm.createContext({
    performance: { now: () => now }, setTimeout: (f, ms) => timers.push([now + ms, f]), post: m => posts.push(m),
    $: () => ({ addEventListener: (t, f) => { file[t] = f } }), addEventListener: (t, f) => { key = f },
    document: { querySelector: () => dialog?.open ? dialog : null, activeElement: null, body },
    Event: class { constructor(type) { this.type = type } }, KeyboardEvent: class { constructor(type, o) { Object.assign(this, o) } },
  })
  vm.runInContext(code, c)
  return { posts, file, keys, esc: () => key({ key: 'Escape', isTrusted: true }), shell: () => c.shellEscape(),
    wait(ms) { now += ms; for (const [at, f] of timers.splice(0)) at <= now ? f() : timers.push([at, f]) } }
}
const box = blocked => ({ open: true, closed: 0, dispatchEvent: () => !blocked, close() { this.open = false; this.closed++ } })

test('选完、取消选图片都请外壳交回焦点', () => {
  const p = page(); p.file.change(); p.file.cancel()
  assert.deepEqual(JSON.parse(JSON.stringify(p.posts)), [{ cardsFocus: true }, { cardsFocus: true }])
})
test('只有外壳收到 Esc：关掉投稿框', () => { const d = box(), p = page({ dialog: d }); p.shell(); p.wait(130); assert.equal(d.closed, 1) })
test('正在提交时不关', () => { const d = box(true), p = page({ dialog: d }); p.shell(); p.wait(130); assert.equal(d.closed, 0) })
test('网页也收到了同一下（先后都算）：外壳那下不算', () => {
  for (const first of ['esc', 'shell']) {
    const d = box(), p = page({ dialog: d }); p[first](); p.wait(20); p[first === 'esc' ? 'shell' : 'esc'](); p.wait(130); assert.equal(d.closed, 0)
  }
})
test('没开投稿框：当成普通的 Esc 交给页面', () => { const p = page(); p.shell(); p.wait(130); assert.deepEqual(p.keys, ['Escape']) })
