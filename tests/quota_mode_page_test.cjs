// 设置「显示哪些」接进桌宠页面：Gemini（Antigravity）额度按模式显示，换模式立刻重画。
// 跑 app/web/index.html 整段真实脚本，DOM 和时钟是假的；不开窗口、不联网。
//   node tests/quota_mode_page_test.cjs
'use strict'
const { makePage, WEB } = require('./page_harness.cjs')
const path = require('path')

const POSES = ['idle', 'thinking', 'listening', 'happy', 'tired']
const manifest = { characters: Object.fromEntries(['claude', 'gemini'].map(id =>
  [id, { name: id, greeting: id + ' hello', lines: {}, poses: Object.fromEntries(POSES.map(p => [p, [`/characters/${id}/${p}.webp`]])) }])) }
const SHELL_TEXT = 'Gemini 5小时 剩余 89% · 15:35 重置 ｜ Claude/GPT 5小时 剩余 100%'
const sample = now => ({ text: SHELL_TEXT, low: false, bars: [
  { label: 'Gemini 5小时', left: 0.89, reset: now + 3600, group: 'Gemini' },
  { label: 'Gemini 本周', left: 0.95, reset: now + 3 * 86400, group: 'Gemini' },
  { label: 'Claude/GPT 5小时', left: 1, group: 'Claude/GPT' },
  { label: 'Claude/GPT 本周', left: 1, group: 'Claude/GPT' },
] })
async function fresh() {
  const e = makePage()
  e.run(`init(${JSON.stringify(manifest)})`)
  await e.advance(1000)
  e.run(`setCharacter('gemini'); setQuotaStyle('text')`)
  await e.advance(1000)
  return e
}
const feed = e => e.run(`setQuota('gemini', ${JSON.stringify(sample(0))}.bars ? (q => (q.bars.forEach(b => b.reset && (b.reset += Date.now() / 1000)), q))(${JSON.stringify(sample(0))}) : null)`)
const lines = e => e.run(`$('quota').children.map(c => c.textContent)`)
function assert(c, msg) { if (!c) throw Error(msg) }

const cases = [
  ['agy_mode_default_week', async () => {
    const e = await fresh(); feed(e)
    const l = lines(e)
    assert(l.length === 2 && l[0].startsWith('5小时 剩余 89%') && l[1].startsWith('本周 剩余 95%'), `week: ${JSON.stringify(l)}`)
  }],
  ['agy_mode_cg_switches_back', async () => {
    const e = await fresh(); feed(e)
    e.run(`setAgyQuotaMode('cg')`)
    const l = lines(e)
    assert(l.length === 2 && l[0].startsWith('Gemini 5小时') && l[1].startsWith('Claude/GPT'), `cg: ${JSON.stringify(l)}`)
    e.run(`setAgyQuotaMode('week')`)
    assert(lines(e)[0].startsWith('5小时 剩余'), `back to week: ${JSON.stringify(lines(e))}`)
  }],
  ['agy_mode_before_quota', async () => {
    const e = await fresh()
    e.run(`setAgyQuotaMode('cg')`); feed(e)
    assert(lines(e)[1]?.startsWith('Claude/GPT'), `cg first: ${JSON.stringify(lines(e))}`)
  }],
  ['agy_mode_null_quota', async () => {
    const e = await fresh()
    e.run(`setQuota('gemini', null)`)
    e.run(`setAgyQuotaMode('cg'); setAgyQuotaMode('week')`)
    assert(lines(e).length === 0, `null: ${JSON.stringify(lines(e))}`)
  }],
  // Antigravity 关了：外壳接着交最后一次的数（source: stale），两种模式都标「HH:mm 的数据」
  ['agy_stale_keeps_last_with_time', async () => {
    const e = await fresh()
    e.run(`setQuota('gemini', Object.assign(${JSON.stringify(sample(0))}, { source: 'stale', at: Date.now() / 1000 - 600 }))`)
    const l = lines(e)
    assert(l.length === 2 && /· \d\d:\d\d 的数据$/.test(l[1]), `week stale: ${JSON.stringify(l)}`)
    e.run(`setAgyQuotaMode('cg')`)
    assert(/· \d\d:\d\d 的数据$/.test(lines(e).at(-1)), `cg stale: ${JSON.stringify(lines(e))}`)
  }],
  ['agy_mode_bars_style', async () => {
    const e = await fresh(); e.run(`$('foot').offsetHeight = 40; setQuotaStyle('bars')`); feed(e)   // 假 DOM 没有排版：告诉它底栏放得下，不然退回文字
    const labels = e.run(`$('quota').children.map(r => r.children[0]?.textContent)`)
    assert(JSON.stringify(labels) === JSON.stringify(['5小时', '本周']), `bars: ${JSON.stringify(labels)}`)
  }],
  // ---- 底栏高度预算（62）：假 DOM 没有排版，底栏多高由测试说了算 ----
  // WebKit 在某些大小（0.75、0.96……）把正好 62 的底栏报成 63：不能因此退回文字
  ['bars_survive_height_rounding', async () => {
    const e = await fresh(); e.run(`$('foot').offsetHeight = 63; setQuotaStyle('bars')`); feed(e)
    assert(e.run(`$('quota').className`) === 'bars', `63 should still be bars: ${JSON.stringify(lines(e))}`)
  }],
  ['bars_fall_back_when_really_too_tall', async () => {
    const e = await fresh(); e.run(`$('foot').offsetHeight = 70; setQuotaStyle('bars')`); feed(e)
    assert(lines(e)[0]?.startsWith('5小时 剩余'), `70 should be text: ${JSON.stringify(lines(e))}`)
  }],
  // 小尺寸 + 名牌 + 「HH:mm 的数据」：先去掉那一行小字（放进悬停提示），保住额度条；放得下就照常显示
  ['stale_note_dropped_before_bars', async () => {
    const e = await fresh()
    e.run(`var tall = 70; Object.defineProperty($('foot'), 'offsetHeight', { get: () => $('quota').children.some(c => c.className === 'qnote') ? tall : 58 }); setQuotaStyle('bars')`)
    const stale = () => e.run(`setQuota('gemini', Object.assign(${JSON.stringify(sample(0))}, { source: 'stale', at: Date.now() / 1000 - 600 }))`)
    stale()
    assert(e.run(`$('quota').className`) === 'bars', `should keep bars: ${JSON.stringify(lines(e))}`)
    assert(!e.run(`$('quota').children.some(c => c.className === 'qnote')`), 'note should be dropped')
    assert(/的数据$/.test(e.run(`$('quota').title`)), 'note should be in the title')
    e.run(`tall = 60`); stale()
    assert(e.run(`$('quota').children.some(c => c.className === 'qnote')`), 'note should come back')
    assert(!e.run(`$('quota').title`), 'title should be cleared')
  }],
  // Gemini 应用和 Antigravity 都开着时，名字下面多一行「桌面」小字：放不下先把它挪到名字同一行，保住额度条
  ['client_label_goes_inline_before_bars', async () => {
    const e = await fresh()
    e.run(`var room = false; Object.defineProperty($('foot'), 'offsetHeight', { get: () => !room && $('caption').dataset.label && !$('foot').classList.contains('oneline') ? 68 : 58 }); setQuotaStyle('bars')`)
    e.run(`setRole('companion', { label: '桌面' })`); feed(e)
    assert(e.run(`$('quota').className`) === 'bars', `should keep bars: ${JSON.stringify(lines(e))}`)
    assert(e.run(`$('foot').classList.contains('oneline')`), 'label should be inline')
    e.run(`room = true`); feed(e)
    assert(!e.run(`$('foot').classList.contains('oneline')`), 'label should go back to its own line')
  }],
  // 调大小、开关名牌都会改变放不放得下：要自己重画，不等下一次额度刷新
  ['redraws_after_resize_and_name_toggle', async () => {
    const e = await fresh(); e.run(`$('foot').offsetHeight = 70; setQuotaStyle('bars')`); feed(e)
    assert(e.run(`$('quota').className`) !== 'bars', 'starts as text')
    e.run(`$('foot').offsetHeight = 60; setSizes(1, 1, true)`); await e.advance(500)
    assert(e.run(`$('quota').className`) === 'bars', 'resize should redraw')
    e.run(`$('foot').offsetHeight = 70; setShowName(true)`)
    assert(e.run(`$('quota').className`) !== 'bars', 'showing the name should redraw')
  }],
]

;(async () => {
  const failures = []
  for (const [name, fn] of cases) {
    try { await fn() } catch (err) { failures.push({ name, error: err.message }) }
  }
  console.log(JSON.stringify({ file: path.join(WEB, 'index.html'), passed: cases.length - failures.length, failed: failures.length, failures }, null, 2))
  if (failures.length) process.exitCode = 1
})()
