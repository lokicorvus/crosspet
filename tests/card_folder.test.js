// 设置里「卡图放在哪」这一行写什么：判断在 app/web/card-folder.js
const test = require('node:test')
const assert = require('node:assert/strict')
const { view } = require('../app/web/card-folder.js')
const base = { path: 'C:\\x', custom: false, missing: false, size: 412e6, moving: null, error: null, need: 0 }

test('默认位置：写占多大，没有「恢复默认」', () => {
  const v = view(base)
  assert.match(v.note, /412 MB/); assert.equal(v.reset, false); assert.equal(v.bad, false); assert.equal(v.change, true)
})
test('还没量完不乱说；没下载过提醒可以先换盘', () => {
  assert.equal(view({ ...base, size: null }).note, '')
  assert.match(view({ ...base, size: 0 }).note, /还没有下载/)
})
test('正在搬：显示进度，按钮都不能点（0% 也算在搬）', () => {
  const v = view({ ...base, custom: true, moving: 0 })
  assert.match(v.note, /0%/); assert.deepEqual([v.change, v.reset, v.open], [false, false, false])
})
test('文件夹不在：说怎么办，不能点「打开」，能恢复默认', () => {
  const v = view({ ...base, custom: true, missing: true })
  assert.match(v.note, /硬盘没插上/); assert.equal(v.open, false); assert.equal(v.reset, true); assert.equal(v.bad, true)
})
test('没换成：每种原因都有话说，差多少往上取整', () => {
  for (const e of ['own', 'occupied', 'write', 'copy', 'save', 'busy', '没见过的']) assert.ok(view({ ...base, error: e }).note, e)
  assert.match(view({ ...base, error: 'space', need: 1200001 }).note, /约 2 MB/)
})
