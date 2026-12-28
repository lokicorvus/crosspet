// 角色专属贴边性格编舞、表现立绘与 SVG 道具（app/web/edge-personas.js）与 index.html CSS 规则完整性校验
'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const EdgePersonas = require('../app/web/edge-personas.js')
const INDEX_HTML = fs.readFileSync(path.join(__dirname, '..', 'app', 'web', 'index.html'), 'utf8')
const CHARS = ['claude', 'gpt', 'gemini', 'deepseek', 'kimi', 'qwen', 'grok', 'glm', 'minimax', 'doubao', 'hunyuan']

test('全部内置角色都有独立的贴边 pat/poke/love 专属编舞、表现立绘与手绘 SVG 道具', () => {
  const pats = new Set(), pokes = new Set(), loves = new Set()
  for (const id of CHARS) {
    const pat = EdgePersonas.resolve(id, 'pat')
    const poke = EdgePersonas.resolve(id, 'poke')
    const love = EdgePersonas.resolve(id, 'love')
    assert.equal(pat.persona, id)
    assert.notEqual(pat.motion, 'edge-pat', `${id} 应有专属摸头动作`)
    assert.notEqual(poke.motion, 'edge-poke', `${id} 应有专属戳反应动作`)
    assert.ok(pat.poses.length >= 1, `${id} 摸头应声明优先表现立绘`)
    assert.ok(poke.poses.length >= 1, `${id} 被戳应声明优先表现立绘`)
    assert.ok(love.poses.length >= 1, `${id} 升级应声明优先表现立绘`)
    assert.ok(pat.svg.includes('<svg') && pat.svg.includes('</svg>'), `${id} 摸头应生成手绘 SVG 道具`)
    assert.ok(poke.svg.includes('<svg') && poke.svg.includes('</svg>'), `${id} 被戳应生成手绘 SVG 道具`)
    assert.ok(love.svg.includes('<svg') && love.svg.includes('</svg>'), `${id} 升级应生成手绘 SVG 道具`)
    assert.ok(EdgePersonas.preloadPoses(id).length >= 3, `${id} 预读列表应包含核心表现立绘`)
    pats.add(pat.motion)
    pokes.add(poke.motion)
    loves.add(love.motion)
  }
  assert.equal(pats.size, CHARS.length, '各角色摸头动作应互不重复')
  assert.equal(pokes.size, CHARS.length, '各角色戳反应动作应互不重复')
  assert.equal(loves.size, CHARS.length, '各角色开心升级动作应互不重复')
})

test('edge-personas.js 引用的每一个 CSS 动作类（含全部串联动画关键帧）在 index.html 中都有定义', () => {
  const missingRules = []
  const missingKeyframes = []
  for (const cls of EdgePersonas.ALL_MOTIONS) {
    const re = new RegExp(`#body\\.${cls}\\s*\\{\\s*animation:\\s*([^;]+);`)
    const m = INDEX_HTML.match(re)
    if (!m) { missingRules.push(cls); continue }
    for (const seg of m[1].replace(/\([^)]*\)/g, '').split(',')) {
      const kf = seg.trim().split(/\s+/)[0]
      if (!kf || !new RegExp(`@keyframes\\s+${kf}\\b`).test(INDEX_HTML)) missingKeyframes.push(`${cls} -> ${kf}`)
    }
  }
  assert.deepEqual(missingRules, [], '缺少 #body CSS 动作类定义')
  assert.deepEqual(missingKeyframes, [], '缺少对应 @keyframes 定义')
})

test('悬停入场与呼吸动画在 index.html 中成对定义', () => {
  assert.match(INDEX_HTML, /@keyframes\s+edgeHoverIn\b/)
  assert.match(INDEX_HTML, /@keyframes\s+edgeHoverIdle\b/)
})

test('皮肤自动继承本体人设，自定义或未知角色优雅退回通用默认动作与 SVG', () => {
  assert.equal(EdgePersonas.resolve('gemini-antigravity', 'pat').motion, 'ep-cat-purr')
  assert.deepEqual(EdgePersonas.resolve('gemini-antigravity', 'love').poses, ['float', 'happy'])
  assert.equal(EdgePersonas.resolve('claude-saint', 'poke').motion, 'ep-shy-hide')
  assert.equal(EdgePersonas.resolve('gpt-astra', 'pat').motion, 'ep-aloof-nod')
  assert.equal(EdgePersonas.resolve('my-custom-pet', 'pat').motion, 'edge-pat')
  assert.ok(EdgePersonas.resolve('my-custom-pet', 'pat').svg.includes('<svg'))
  assert.equal(EdgePersonas.resolve('my-custom-pet', 'poke').motion, 'edge-poke')
  assert.equal(EdgePersonas.resolve('', 'love').motion, 'edge-love')
})

test('小道具是静态图：图里面不挂动画，也不靠系统字体；每次最多三件', () => {
  for (const id of [...Object.keys(EdgePersonas.PROFILES)]) for (const kind of ['pat', 'poke', 'love']) {
    const svg = EdgePersonas.svgOf(id, kind), items = svg.match(/<svg /g).length
    assert.ok(items >= 1 && items <= 3, `${id} ${kind} 有 ${items} 件`)
    const inner = svg.replace(/<svg [^>]*>/g, '')
    assert.ok(!/class=|<animate|<text|filter|undefined|NaN/.test(inner), `${id} ${kind}`)
    for (const [, move] of svg.matchAll(/class="ei ei-(\w+)"/g)) assert.match(INDEX_HTML, new RegExp(`\\.ei-${move}\\s*\\{`))
  }
})

test('贴边动作不逐帧算滤镜', () => {
  const frames = INDEX_HTML.match(/@keyframes (?:ep|ei|edge)\w+\s*\{(?:[^{}]*\{[^{}]*\})+\s*\}/g)
  assert.ok(frames.length > 30)
  assert.deepEqual(frames.filter(x => /filter/.test(x)), [])
})

test('各角色的小道具互不相同，皮肤用本体的', () => {
  for (const kind of ['pat', 'poke', 'love'])
    assert.equal(new Set(CHARS.map(id => EdgePersonas.svgOf(id, kind))).size, CHARS.length, kind)
  assert.equal(EdgePersonas.svgOf('kimi-street', 'pat'), EdgePersonas.svgOf('kimi', 'pat'))
})

test('站出来的整个人不会被屏幕边切掉：站位留的空比任何动作往墙里退的都多', () => {
  const room = Number(INDEX_HTML.match(/edge-interact\.edge-pose\s*\{ --ep-bx: (\d+)px;\s*--ep-br: 0deg/)[1])
  const back = [...INDEX_HTML.matchAll(/var\(--ep-bx, 0px\) - ([\d.]+)px/g)].map(m => Number(m[1]))
  assert.ok(back.length > 10 && Math.max(...back) < room, `最多退 ${Math.max(...back)}，只留了 ${room}`)
})

test('站在桌面上摸头、戳一下也用各自的道具；没有专属道具的角色返回空，照旧用通用特效', () => {
  for (const kind of ['pat', 'poke']) {
    assert.equal(new Set(CHARS.map(id => EdgePersonas.deskSvgOf(id, kind))).size, CHARS.length, kind)
    for (const id of CHARS) assert.match(EdgePersonas.deskSvgOf(id, kind), /class="ei ei-/)
    assert.equal(EdgePersonas.deskSvgOf('my-own', kind), '')
  }
  assert.equal(EdgePersonas.deskSvgOf('claude', 'love'), '')
})
