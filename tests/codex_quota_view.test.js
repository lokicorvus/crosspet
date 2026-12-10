process.env.TZ = 'Asia/Shanghai'
const test = require('node:test')
const assert = require('node:assert')
const { view, resetsLines } = require('../app/web/codex-quota.js')

const NOW = Date.UTC(2026, 9, 12, 4, 0, 0) / 1000   // 2026-10-12 12:00 北京时间
const win = (used, mins, reset) => ({ usedPercent: used, windowDurationMins: mins, resetsAt: reset })

test('实时：两个窗口，重置时间标在用得最多的那个上', () => {
  const v = view({ source: 'live', at: NOW, rateLimits: { primary: win(3, 300, NOW + 3600), secondary: win(40, 10080, NOW + 3 * 86400) } }, NOW)
  assert.strictEqual(v.text, '5小时 剩余 97% ｜ 本周 剩余 60% · 10/15 重置')
  assert.strictEqual(v.low, false)
  assert.deepStrictEqual(v.windows, [{ label: '5小时', used: 3, reset: NOW + 3600 }, { label: '本周', used: 40, reset: NOW + 3 * 86400 }])
  assert.strictEqual(v.source, 'live')
})

test('问不到时保留最后一次的数，标上那是几点的数据', () => {
  const v = view({ source: 'stale', at: NOW - 1800, rateLimits: { primary: win(91, 300, NOW + 1800), secondary: null } }, NOW)
  assert.strictEqual(v.text, '5小时 剩余 9% · 12:30 重置 · 11:30 的数据')
  assert.strictEqual(v.low, true)
  assert.strictEqual(v.source, 'stale')
})

test('旧数据里已经过了重置时间的窗口显示 100%，不参与 low', () => {
  const v = view({ source: 'stale', at: NOW - 7200, rateLimits: { primary: win(95, 300, NOW - 10), secondary: win(20, 10080, NOW + 86400 * 2) } }, NOW)
  assert.strictEqual(v.text, '5小时 剩余 100% ｜ 本周 剩余 80% · 10/14 重置 · 10:00 的数据')
  assert.strictEqual(v.low, false)
})

test('小数百分比四舍五入；只有一个窗口', () => {
  const v = view({ source: 'live', at: NOW, rateLimits: { primary: win(12.6, 10080, NOW + 86400 * 5) } }, NOW)
  assert.strictEqual(v.text, '本周 剩余 87% · 10/17 重置')
})

test('没有可用窗口 / 空 payload 返回 null', () => {
  assert.strictEqual(view(null, NOW), null)
  assert.strictEqual(view({ source: 'live', rateLimits: { primary: null, secondary: null } }, NOW), null)
  assert.strictEqual(view({ source: 'live', rateLimits: { primary: { windowDurationMins: 300 } } }, NOW), null)
})

test('「今日」窗口标签', () => {
  const v = view({ source: 'live', at: NOW, rateLimits: { primary: win(0, 1440, 0) } }, NOW)
  assert.strictEqual(v.text, '今日 剩余 100%')
})

test('额度条样式：view 带 bars（剩余比例、重置时刻），问不到时 note 写是几点的数据', () => {
  const v = view({ source: 'live', at: NOW, rateLimits: { primary: win(3, 300, NOW + 3600), secondary: win(40, 10080, NOW + 3 * 86400) } }, NOW)
  assert.deepStrictEqual(v.bars, [{ label: '5小时', left: 0.97, reset: NOW + 3600 }, { label: '本周', left: 0.6, reset: NOW + 3 * 86400 }])
  assert.strictEqual(v.note, undefined)
  const s = view({ source: 'stale', at: NOW - 1800, rateLimits: { primary: win(91, 300, NOW + 1800), secondary: null } }, NOW)
  assert.strictEqual(s.note, '11:30 的数据')
  assert.deepStrictEqual(s.bars, [{ label: '5小时', left: 0.09, reset: NOW + 1800 }])
  const noReset = view({ source: 'live', at: NOW, rateLimits: { primary: { usedPercent: 50, windowDurationMins: 300 } } }, NOW)
  assert.deepStrictEqual(noReset.bars, [{ label: '5小时', left: 0.5 }])
})

test('额度条的百分比和文字一致：used 是小数时先取整（69.5 → 文字 30%，条也是 30%，颜色同一档）', () => {
  const v = view({ source: 'live', at: NOW, rateLimits: { primary: win(69.5, 300, NOW + 3600) } }, NOW)
  assert.match(v.text, /剩余 30%/)
  assert.strictEqual(v.bars[0].left, 0.3)
})

const credit = (status, expiresAt) => ({ id: 'x', resetType: 'codexRateLimits', status, grantedAt: NOW - 86400, expiresAt })
test('免费重置次数：只数还能用、没过期的，until 是最早过期的那张', () => {
  const rl = r => ({ source: 'live', at: NOW, rateLimits: { primary: win(100, 10080, NOW + 86400), resetCredits: r } })
  const v = view(rl({ availableCount: 3, credits: [credit('available', NOW + 30 * 86400), credit('available', NOW - 10), credit('used', NOW + 86400), credit('available', NOW + 5 * 86400)] }), NOW)
  assert.deepStrictEqual(v.resets, { n: 2, until: NOW + 5 * 86400 })
  assert.strictEqual(view(rl({ availableCount: 1 }), NOW).resets.n, 1)                      // 没明细就信 availableCount
  assert.strictEqual(view(rl({ availableCount: 0, credits: [] }), NOW).resets, undefined)
  assert.strictEqual(view(rl(undefined), NOW).resets, undefined)                             // 老版本 Codex 没这个字段
})

test('免费重置那一行：只列有的，带最早的过期日', () => {
  const lines = resetsLines([{ name: 'GPT', resets: { n: 1, until: NOW + 30 * 86400 } }, { name: 'Claude' }, { name: 'X', resets: { n: 2, until: 0 } }], NOW)
  assert.deepStrictEqual(lines, ['GPT 可重置 1 次 · 11/11 前用', 'X 可重置 2 次'])
})
