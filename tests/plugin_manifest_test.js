// 插件清单校验（网页层 app/web/plugin-runtime.js）：node --test tests/plugin_manifest_test.js
const test = require('node:test')
const assert = require('node:assert')
const { validateManifest, apiCompatible } = require('../app/web/plugin-runtime.js')

// 一份合法清单（语音插件样例）；over 覆盖个别字段造非法样本
const M = (over = {}) => ({
  manifestVersion: 1, id: 'pet-voice', name: '桌宠语音', version: '1.0.0', api: '^1.0',
  type: 'script', main: 'main.js', permissions: ['events', 'audio:play'],
  events: ['pet.poseChanged'], characters: '*', hosts: '*', ...over,
})

test('合法清单：通过', () => {
  const v = validateManifest(M())
  assert.equal(v.ok, true)
  assert.deepEqual(v.errors, [])
})

test('非法 id：大写 / 太短 / 首位连字符 / 超长 / 非字符串', () => {
  for (const id of ['Pet-Voice', 'a', '-pet', 'x'.repeat(65), 123]) {
    const v = validateManifest(M({ id }))
    assert.equal(v.ok, false, id)
    assert.match(v.errors.join('；'), /id/)
  }
  assert.equal(validateManifest(M({ id: 'a1' })).ok, true)          // 2 位合法
  assert.equal(validateManifest(M({ id: 'x'.repeat(64) })).ok, true) // 64 位合法
})

test('script 缺 main / main 越包：拒载', () => {
  assert.equal(validateManifest(M({ main: undefined })).ok, false)
  assert.equal(validateManifest(M({ main: '../evil.js' })).ok, false)
  assert.equal(validateManifest(M({ main: 'main.txt' })).ok, false)
  assert.equal(validateManifest(M({ type: 'asset', main: undefined })).ok, true)   // 资产包不需要 main
})

test('未知权限：拒绝（未声明即拒绝的白名单制）', () => {
  for (const p of ['root', 'pet:character', 'fs:write', 'events:all']) {
    const v = validateManifest(M({ permissions: ['events', p] }))
    assert.equal(v.ok, false, p)
    assert.match(v.errors.join('；'), /未知权限/)
  }
  assert.equal(validateManifest(M({ permissions: ['events', 'net:api.deepseek.com'] })).ok, true)
  assert.equal(validateManifest(M({ permissions: ['events', 'net:https://api.deepseek.com'] })).ok, true)
})

test('api 不兼容：标记需要更新，不加载', () => {
  assert.equal(validateManifest(M({ api: '^2.0' })).ok, false)
  assert.equal(validateManifest(M({ api: '^1.2' })).ok, false)   // 核心 1.0 满足不了 ^1.2
  assert.equal(validateManifest(M({ api: '随便写' })).ok, false)
  assert.equal(validateManifest(M({ api: '^1.0' })).ok, true)
  assert.equal(validateManifest(M({ api: '~1.0' })).ok, false)   // 核心 1.1：~1.0 锁 minor 不满足
  assert.equal(validateManifest(M({ api: '~1.1' })).ok, true)
  assert.equal(validateManifest(M({ api: '1.0.0' })).ok, false)  // 精确锁旧版不兼容
  assert.equal(validateManifest(M({ api: '1.1.0' })).ok, true)
})

test('apiCompatible 边界', () => {
  assert.equal(apiCompatible('*', '1.0.0'), true)
  assert.equal(apiCompatible('~1.1', '1.0.0'), false)
  assert.equal(apiCompatible('^1.0', '1.9.9'), true)
  assert.equal(apiCompatible('^1.0', '2.0.0'), false)
})

test('其它格式错误：manifestVersion / type / version / events / characters', () => {
  assert.equal(validateManifest(M({ manifestVersion: 2 })).ok, false)
  assert.equal(validateManifest(M({ type: 'mod' })).ok, false)
  assert.equal(validateManifest(M({ version: '1.0' })).ok, false)
  assert.equal(validateManifest(M({ events: 'pet.pat' })).ok, false)
  assert.equal(validateManifest(M({ characters: ['claude', 3] })).ok, false)
  assert.equal(validateManifest(null).ok, false)
  assert.equal(validateManifest([]).ok, false)
})

test('contributes.menu 静态校验：合法/深度越限/parent 未声明/成环', () => {
  const ok = { manifestVersion: 1, id: 'pet-menu', name: '桌宠菜单', version: '1.0.0', api: '^1.1', type: 'script', main: 'main.js',
    contributes: { menu: [{ id: 'g', label: '组' }, { id: 'l', label: '叶', parent: 'g' }] } }
  assert.equal(validateManifest(ok).ok, true)
  assert.equal(validateManifest({ ...ok, contributes: { menu: [{ id: 'g', label: '组' }, { id: 'l', label: '叶', parent: 'g' }, { id: 'x', label: '深', parent: 'l' }] } }).ok, false)
  assert.equal(validateManifest({ ...ok, contributes: { menu: [{ id: 'l', label: '叶', parent: 'nope' }] } }).ok, false)
  assert.equal(validateManifest({ ...ok, contributes: { menu: [{ id: 'p', label: 'P', parent: 'q' }, { id: 'q', label: 'Q', parent: 'p' }] } }).ok, false)
})