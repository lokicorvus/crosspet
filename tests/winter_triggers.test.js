const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

const ROOT = path.join(__dirname, '..')
const effectsSrc = fs.readFileSync(path.join(ROOT, 'app', 'web', 'effects.js'), 'utf8')
const indexHtml = fs.readFileSync(path.join(ROOT, 'app', 'web', 'index.html'), 'utf8')

function loadEffects() {
  const ctx = { window: {} }
  vm.createContext(ctx)
  vm.runInContext(effectsSrc, ctx)
  return ctx.window.CrossFx
}

function extractFunction(html, name) {
  const start = html.indexOf(`function ${name}(`)
  assert.ok(start >= 0, `missing function ${name}`)
  let depth = 0, end = -1
  for (let i = html.indexOf('{', start); i < html.length; i++) {
    if (html[i] === '{') depth++
    else if (html[i] === '}' && --depth === 0) { end = i + 1; break }
  }
  assert.ok(end > start, `unclosed function ${name}`)
  return html.slice(start, end)
}

test('CrossFx.named.cocoa renders warm steam, stars, and a gentle musical note', () => {
  const fx = loadEffects()
  assert.ok(fx.named.cocoa, 'cocoa effect exists')
  assert.match(fx.named.cocoa, /stroke="#d9d4cc"/, 'contains steam wisps')
  assert.match(fx.named.cocoa, /♪/, 'contains musical note')
})

test('gemini-winter idlePoolFor unlocks seasonal vignettes without leaking into default gemini', () => {
  const fnSrc = extractFunction(indexHtml, 'idlePoolFor')
  const idlePoolFor = vm.runInNewContext(`(${fnSrc})`)
  const poses = {
    idle: ['idle.webp'], hum: ['hum.webp'], stretch: ['stretch.webp'], yawn: ['yawn.webp'],
    forgiven: ['forgiven.webp'], greet_afternoon: ['greet_afternoon.webp'],
    fest_spring: ['fest_spring.webp'], greet_night: ['greet_night.webp'], float: ['float.webp'],
  }

  const baseDay = idlePoolFor({ skin: '', idleActions: ['float'], poses }, 'idle', 60_000, 14)
  assert.ok(!baseDay.includes('fest_spring'), 'default outfit does not trigger fest_spring')
  assert.ok(!baseDay.includes('greet_night'), 'default outfit does not trigger greet_night')
  assert.ok(baseDay.includes('float'))

  const winterDay = idlePoolFor({ skin: 'gemini-winter', idleActions: ['float'], poses }, 'idle', 60_000, 14)
  for (const p of ['hum', 'forgiven', 'greet_afternoon', 'fest_spring', 'float']) {
    assert.ok(winterDay.includes(p), `winter day idle includes ${p}`)
  }
  assert.ok(!winterDay.includes('greet_night'), 'winter daytime idle skips backpack nap')

  const winterLate = idlePoolFor({ skin: 'gemini-winter', idleActions: ['float'], poses }, 'idle', 60_000, 1)
  assert.ok(winterLate.includes('hum'), 'winter late idle includes warm cocoa')
  assert.ok(winterLate.includes('greet_night'), 'winter late idle includes backpack nap')
})

test('gemini-winter sleeping rotates between sleeping and backpack nap (greet_night)', () => {
  const fnSrc = extractFunction(indexHtml, 'framesFor')
  const run = (c, p) => [...vm.runInNewContext(`const char = () => c; const POSE_FALLBACK = {}; (${fnSrc})(p)`, { c, p })]
  const poses = { sleeping: ['sleeping.webp'], greet_night: ['greet_night.webp'], idle: ['idle.webp'] }

  assert.deepEqual(run({ skin: '', poses }, 'sleeping'), ['sleeping.webp'])
  assert.deepEqual(run({ skin: 'gemini-winter', poses }, 'sleeping'), ['sleeping.webp', 'greet_night.webp'])
})
