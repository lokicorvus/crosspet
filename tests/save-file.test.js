// 导出 / 导入存档的网页层：检查文件、对比、整份换掉。node --test tests/save-file.test.js
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path')
const SaveFile = require('../app/web/save-file.js'), Notebook = require('../app/web/notebook.js')
const text = fs.readFileSync(path.join(__dirname, 'fixtures/save-1.4.6.json'), 'utf8')
const sample = () => JSON.parse(text)
const store = (init = {}) => { const m = new Map(Object.entries(init)); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) } }

test('1.4.6 的样本：一直能导入，数一个不少', () => {
  const { save, error } = SaveFile.check(text, '9.9.9')
  assert.equal(error, undefined)
  assert.deepEqual(SaveFile.summary(save), { rounds: 130, cards: 3, dust: 544, pairs: 1 })
  const raw = sample()
  assert.deepEqual(save.notebook.chars, raw.notebook.chars)
  assert.deepEqual(save.notebook.pairs, raw.notebook.pairs)
  assert.deepEqual(save.notebook.chats, raw.notebook.chats)
  assert.deepEqual(save.notebook.rewards, raw.notebook.rewards)
  assert.deepEqual(save.cards, raw.cards)
  assert.deepEqual(save.friendship, raw.friendship)
  assert.deepEqual([save.names, save.skins], [raw.names, raw.skins])
})
test('导入过的再导出、再检查，内容不变', () => {
  const { save } = SaveFile.check(text, '1.4.6')
  assert.deepEqual(SaveFile.check(JSON.stringify(save), '1.4.6').save, save)
  assert.ok(SaveFile.check('\uFEFF' + text, '1.4.6').save)   // Windows 记事本存过，开头多一个标记
})
test('不能用的文件各说各的原因', () => {
  const err = (change, v = '1.4.6') => { const s = sample(); change(s); return SaveFile.check(JSON.stringify(s), v).error }
  assert.equal(SaveFile.check(text.slice(0, 200), '1.4.6').error, SaveFile.ERRORS.bad)
  assert.equal(SaveFile.check(null, '1.4.6').error, SaveFile.ERRORS.bad)
  assert.equal(SaveFile.check(' '.repeat(SaveFile.MAX_BYTES + 1), '1.4.6').error, SaveFile.ERRORS.big)
  for (const other of ['[]', 'null', '{}', '{"app":"别的","kind":"save","v":1}']) assert.equal(SaveFile.check(other, '1.4.6').error, SaveFile.ERRORS.other)
  assert.equal(err(s => { delete s.notebook; delete s.cards; delete s.friendship }), SaveFile.ERRORS.other)
  assert.equal(err(s => { s.v = 2 }), SaveFile.ERRORS.newer)
  assert.equal(err(s => { s.appVersion = '1.5.0' }), SaveFile.ERRORS.newer)
  assert.equal(err(() => {}, '1.4.6-test.2'), undefined)
})
test('缺一部分按空的算；小本子记成已补算', () => {
  const s = sample(); delete s.notebook; delete s.friendship; s.names = null; s.skins = ['x']
  const { save } = SaveFile.check(JSON.stringify(s), '1.4.6')
  assert.deepEqual(SaveFile.summary(save), { rounds: 0, cards: 3, dust: 544, pairs: 0 })
  assert.equal(save.notebook.backfilled, true)
  assert.deepEqual([save.notebook.chars, save.friendship, save.names, save.skins], [{}, {}, {}, {}])
  assert.deepEqual(SaveFile.summary(null), { rounds: 0, cards: 0, dust: 0, pairs: 0 })
})
test('存档里塞的网页代码进不来；聊天里的 <3 留着', () => {
  const s = sample(), evil = '<img src=x onerror=alert(1)>'
  s.notebook.chars.claude.milestones.round1 = evil
  s.notebook.chars.claude.busiest.date = evil
  s.notebook.chars[evil] = s.notebook.chars.gpt
  s.skins = { claude: evil, gpt: '../../etc' }
  s.names = { [evil]: 'x', claude: '小克' }
  s.notebook.chats[0].lines.push(null, ['gpt'])
  s.notebook.chats.push(null)
  const { save } = SaveFile.check(JSON.stringify(s), '1.4.6')
  assert.ok(!JSON.stringify(save).includes('onerror'))
  assert.deepEqual([save.skins, save.names], [{}, { claude: '小克' }])
  assert.equal(save.notebook.chats[0].lines[0][1], '今天也辛苦了 <3')
  assert.equal(save.notebook.chats[0].lines.length, 2)
})
test('编号没见过就整份换：旧进度更多也不混回来', () => {
  const { save } = SaveFile.check(text, '1.4.6')
  const old = { ...Notebook.empty(1), chars: { claude: { rounds: 999 }, kimi: { rounds: 5 } } }
  const st = store({ 'crosspet-notebook': JSON.stringify(old) })
  assert.deepEqual(SaveFile.adopt(st, { stamp: 'a', ...save }), ['notebook', 'cards', 'friendship'])
  assert.deepEqual(JSON.parse(st.getItem('crosspet-notebook')), save.notebook)
  // 之后照常记账，同一个编号不会再换；再导入一次（新编号）才换
  st.setItem('crosspet-notebook', '{"new":1}')
  assert.deepEqual(SaveFile.adopt(st, { stamp: 'a', ...save }), [])
  assert.equal(st.getItem('crosspet-notebook'), '{"new":1}')
  assert.equal(SaveFile.adopt(st, { stamp: 'b', ...save }).length, 3)
  assert.deepEqual(JSON.parse(st.getItem('crosspet-notebook')), save.notebook)
})
test('没导入过什么都不动；存储写不进去不记编号', () => {
  assert.deepEqual(SaveFile.adopt(store(), { stamp: null, cards: {} }), [])
  assert.deepEqual(SaveFile.adopt(store()), [])
  const marks = {}, full = { getItem: () => null, setItem: (k, v) => { if (k === 'crosspet-cards') throw Error('满了'); marks[k] = v } }
  assert.deepEqual(SaveFile.adopt(full, { stamp: 'a', cards: {} }), [])
  assert.deepEqual(marks, {})
})
