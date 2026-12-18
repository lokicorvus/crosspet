'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { makePage } = require('./settings_multi_pets_test.cjs')

test('Hermes 未知模型选项跟随可选角色，失效时回到当前角色', () => {
  const p = makePage()
  p.push({ hermesFallback: 'deepseek' })
  const sel = p.$('hermesFallback')
  assert.equal(sel.value, 'deepseek')
  assert.equal(sel.options.length, 4)
  sel.value = 'gpt'; sel.onchange()
  sel.value = ''; sel.onchange()
  assert.deepEqual(p.sets('hermesFallback'), ['gpt', ''])
  p.push({ hermesFallback: 'missing' })
  assert.equal(sel.value, '')
})
