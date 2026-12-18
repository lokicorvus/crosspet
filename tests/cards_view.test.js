const test = require('node:test')
const assert = require('node:assert/strict')
const R = require('../app/web/cards-rules.js')
const S = require('../app/web/cards-store.js')
const V = require('../app/web/cards-view.js')
const data = require('./fixtures/cards/mini.json')
const set = { id: 'CP-T', base: '../cards/CP-T/', data }
const names = { claude: 'Claude', deepseek: 'DeepSeek' }
const at = (m, d, h = 12, min = 0) => new Date(2026, m - 1, d, h, min).getTime()

test('model：主线卡用弹包里的图，N 卡用立绘，编号带总数', () => {
  const m = V.model({ ...set, data: { ...data, 卡: data.卡.map(c => ({ ...c, 图: 'img/a.webp', 小图: 'thumb/a.webp', 横版: c.稀有度 === 'LR' })) } }, '../', names)
  const sr = m.cards.find(c => c.key === 'SR-claude-01')
  assert.deepEqual([sr.img, sr.thumb, sr.label, sr.name, sr.wide], ['../cards/CP-T/img/a.webp', '../cards/CP-T/thumb/a.webp', '003/5', 'Claude', false])
  const n = m.cards.find(c => c.key === 'N-claude-clawd')
  assert.equal(n.img, null)
  assert.equal(n.label, 'N001')
  assert.equal(m.cards.find(c => c.tier === 'LR').wide, true)
})
test('N 卡：有「图」从弹包读，没有从程序的立绘读', () => {
  const m = V.model({ id: 'CP-T', base: 'B/', data: { 卡: [], N卡: [
    { 编号: 'N001', 卡号: 'n1', 角色: ['gpt-x'], 立绘: 'characters/gpt-x/idle.webp', 图: 'img/abc.webp' },
    { 编号: 'N002', 卡号: 'n2', 角色: ['gpt'], 立绘: 'characters/gpt/idle.webp' }] } }, 'S/', {})
  assert.equal(m.cards.find(c => c.num === 'N001').sprite, 'B/img/abc.webp')
  assert.equal(m.cards.find(c => c.num === 'N002').sprite, 'S/characters/gpt/idle.webp')
})
test('cardName：一人、两人、全员、没人', () => {
  assert.equal(V.cardName(['claude'], names), 'Claude')
  assert.equal(V.cardName(['claude', 'deepseek'], names), 'Claude & DeepSeek')
  assert.equal(V.cardName(R.PETS, names), 'CrossPet 全员')
  assert.equal(V.cardName([], names), 'CrossPet')
})
test('album：按编号排、N 卡在后，按 pet / 档位筛，带张数', () => {
  const m = V.model(set, '../', names)
  const s = { ...S.empty(), sets: { 'CP-T': { owned: { 'R-claude-01': 2 }, dustGot: 0, dustUsed: 0 } } }
  const all = V.album(m, s, {})
  assert.equal(all.at(-1).tier, 'N')
  assert.equal(all.find(c => c.key === 'R-claude-01').have, 2)
  assert.deepEqual(V.album(m, s, { pet: 'deepseek', tier: 'R' }).map(c => c.key), ['R-deepseek-01'])
})
test('shop：免费包优先；没包时综合包标 100；角色包 300、5 张', () => {
  const m = V.model(set, '../', names), list = R.cardList(data)
  const s = S.claim(S.empty(), at(12, 20, 9))
  const a = V.shop(s, m, list, at(12, 20, 10))
  assert.deepEqual(a.packs[0], { kind: 'all', name: '综合包', size: 3, price: 'free', canOpen: true })
  assert.deepEqual(a.packs.find(p => p.kind === 'claude'), { kind: 'claude', name: 'Claude 专包', size: 5, price: 300, canOpen: false })
  assert.deepEqual(a.claim, { ready: false, at: at(12, 20, 12), wait: '2 小时' })
  assert.equal(V.shop(S.empty(), m, list, at(12, 20, 10)).packs[0].price, 100)
})
test('waitText', () => {
  assert.equal(V.waitText(2 * 3_600_000 + 15 * 60_000), '2 小时 15 分')
  assert.equal(V.waitText(45 * 60_000), '45 分')
  assert.equal(V.waitText(20_000), '不到 1 分')
})
test('packGlow / backGlow：UR、LR 装成金', () => {
  assert.equal(V.packGlow(['N', 'R', 'R']), 'R')
  assert.equal(V.packGlow(['R', 'SR', 'N']), 'SR')
  assert.equal(V.packGlow(['R', 'UR', 'N']), 'SSR')
  assert.equal(V.packGlow(['LR', 'N', 'N']), 'SSR')
  assert.equal(V.backGlow('UR'), 'SSR')
  assert.equal(V.backGlow('N'), 'N')
})
test('revealKind', () => {
  assert.deepEqual(['N', 'R', 'SR', 'SSR', 'UR', 'LR'].map(V.revealKind), ['flip', 'flip', 'sparkle', 'ssr', 'ur', 'lr'])
})
test('badge：能领包时为真', () => {
  assert.equal(V.badge(S.empty(), at(12, 20)), true)
  assert.equal(V.badge(S.claim(S.empty(), at(12, 20)), at(12, 20, 13)), false)
})
