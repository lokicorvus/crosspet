// 设置里「皮肤放在哪」这行写什么：判断在 app/web/data-folder.js
const test = require('node:test')
const assert = require('node:assert/strict')
const { skin } = require('../app/web/data-folder.js')
const base = { path: 'C:\\x', custom: false, away: false, size: 111e6, moving: null, error: null, need: 0 }

test('皮肤：默认位置写占多大，没有「恢复默认」', () => {
  const v = skin(base)
  assert.match(v.note, /111 MB/); assert.equal(v.reset, false); assert.equal(v.bad, false); assert.equal(v.change, true)
})
test('皮肤：正在搬时按钮都不能点（0% 也算）', () => {
  const v = skin({ ...base, custom: true, moving: 0 })
  assert.match(v.note, /0%/); assert.deepEqual([v.change, v.reset, v.open], [false, false, false])
})
test('皮肤：每种失败都有话说', () => {
  const copy = skin({ ...base, error: 'copy' }).note
  for (const e of ['own', 'occupied', 'used', 'write', 'save', 'busy']) { const n = skin({ ...base, error: e }).note; assert.ok(n && n !== copy, e) }
  assert.equal(skin({ ...base, error: '没见过的' }).note, copy)
  assert.match(skin({ ...base, error: 'space', need: 1200001 }).note, /约 2 MB/)
})
test('皮肤：盘没插上，写明会接回来，还能换地方、恢复默认', () => {
  const v = skin({ ...base, path: 'E:\\皮肤', custom: true, away: true })
  assert.equal(v.path, 'E:\\皮肤'); assert.match(v.note, /接回来/); assert.equal(v.bad, true); assert.deepEqual([v.change, v.reset], [true, true])
})
