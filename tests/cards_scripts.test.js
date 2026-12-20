// macOS 的 WKWebView 用 file:// 打开页面，不放行 ES 模块（type="module" 的脚本载不进来，撕包就没了）。
// 卡册用到的脚本都得是普通脚本：页面里不能有 type="module"，每个脚本都要能当普通脚本解析
const test = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const path = require('path')
const vm = require('vm')
const web = path.join(__dirname, '..', 'app', 'web')

test('卡册页面不用 ES 模块', () => {
  const html = fs.readFileSync(path.join(web, 'cards.html'), 'utf8')
  assert.doesNotMatch(html, /type=["']module["']/)
  for (const src of html.matchAll(/<script[^>]*src="([^"]+)"/g)) {
    const js = fs.readFileSync(path.join(web, src[1]), 'utf8')
    assert.doesNotThrow(() => new vm.Script(js, { filename: src[1] }), src[1])   // 有 import / export 就是语法错
  }
})

test('卡册页面载入 three.js 和撕包', () => {
  const html = fs.readFileSync(path.join(web, 'cards.html'), 'utf8')
  for (const f of ['vendor/three/three.js', 'vendor/three/RoomEnvironment.js', 'cards-pack3d.js'])
    assert.ok(html.includes(`src="${f}"`), f)
})
