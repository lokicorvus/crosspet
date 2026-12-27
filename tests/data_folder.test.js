// 设置里「皮肤放在哪」「网页缓存放在哪」这两行写什么：判断在 app/web/data-folder.js
const test = require('node:test')
const assert = require('node:assert/strict')
const { skin, web } = require('../app/web/data-folder.js')
const base = { path: 'C:\\x', custom: false, size: 111e6, moving: null, error: null, need: 0 }

test('皮肤：默认位置写占多大，没有「恢复默认」', () => {
  const v = skin(base)
  assert.match(v.note, /111 MB/); assert.equal(v.reset, false); assert.equal(v.bad, false); assert.equal(v.change, true)
})
test('皮肤：正在搬时按钮都不能点（0% 也算）', () => {
  const v = skin({ ...base, custom: true, moving: 0 })
  assert.match(v.note, /0%/); assert.deepEqual([v.change, v.reset, v.open], [false, false, false])
})
test('皮肤：每种失败都有话说，盘没插上会说已经换回默认', () => {
  for (const e of ['own', 'occupied', 'write', 'copy', 'save', 'busy', 'missing', '没见过的']) assert.ok(skin({ ...base, error: e }).note, e)
  assert.match(skin({ ...base, error: 'missing' }).note, /换回默认/)
  assert.match(skin({ ...base, error: 'space', need: 1200001 }).note, /约 2 MB/)
})
test('网页缓存：选了新位置，提示重开，给「现在重开」和「取消」', () => {
  const v = web({ ...base, pending: 'D:\\a' })
  assert.match(v.note, /重开/); assert.match(v.note, /D:\\a/); assert.equal(v.restart, true)
})
test('网页缓存：自己选的位置能恢复默认，上次没搬成说原因', () => {
  assert.equal(web({ ...base, custom: true }).reset, true)
  assert.match(web({ ...base, error: 'space', need: 5e6 }).note, /空间不够/)
  assert.equal(web(base).restart, false)
})
