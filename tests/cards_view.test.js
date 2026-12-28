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
test('model：有「背景」带上弹包地址，没有是 null', () => {
  assert.equal(V.model({ id: 'CP-T', base: 'B/', data: { 卡: [], 背景: 'img/bg.webp' } }, 'S/', {}).bg, 'B/img/bg.webp')
  assert.equal(V.model({ id: 'CP-T', base: 'B/', data: { 卡: [] } }, 'S/', {}).bg, null)
})
test('cardName：一人、两人、全员、没人', () => {
  assert.equal(V.cardName(['claude'], names), 'Claude')
  assert.equal(V.cardName(['claude', 'deepseek'], names), 'Claude & DeepSeek')
  assert.equal(V.cardName(R.PETS, names), 'CrossPet 全员')
  assert.equal(V.cardName([], names), 'CrossPet')
})
test('album：按编号排、N 卡在后，按 pet / 档位筛，带张数', () => {
  const m = V.model(set, '../', names)
  const s = { ...S.empty(), sets: { 'CP-T': { owned: { 'R-claude-01': 2 } } } }
  const all = V.album(m, s, {})
  assert.equal(all.at(-1).tier, 'N')
  assert.equal(all.find(c => c.key === 'R-claude-01').have, 2)
  assert.deepEqual(V.album(m, s, { pet: 'deepseek', tier: 'R' }).map(c => c.key), ['R-deepseek-01'])
})
test('myPacks：只列手上有的，综合包在前，这一弹没有的角色排最后、不能开', () => {
  const m = V.model(set, '../', names), list = R.cardList(data)
  const s = { ...S.empty(), packs: { got: 2, used: 0 }, petPacks: { nobody: { got: 1, used: 0 }, claude: { got: 1, used: 0 }, gpt: { got: 1, used: 1 } } }
  const a = V.myPacks(s, m, list)
  assert.deepEqual(a.packs.map(p => [p.kind, p.n, p.canOpen]), [['all', 2, true], ['claude', 1, true], ['nobody', 1, false]])
  assert.equal(a.total, 4)
  assert.equal(a.openable, 3)
})
test('shop：综合包始终标 100；星屑够才能买', () => {
  const m = V.model(set, '../', names), list = R.cardList(data)
  const s = { ...S.claim(S.empty(), at(12, 20, 9)), dust: { got: 150, used: 0 } }
  const a = V.shop(s, m, list, at(12, 20, 9, 15))
  assert.deepEqual(a.packs[0], { kind: 'all', name: '综合包', size: 3, price: 100, canBuy: true })
  assert.deepEqual(a.packs.find(p => p.kind === 'claude'), { kind: 'claude', name: 'Claude 专包', size: 5, price: 300, canBuy: false })
  assert.equal(a.dust, 150)
  assert.deepEqual(a.claim, { ready: false, packs: 3, note: '还要 45 分，没空领会攒着，最多 12 包' })
})
test('领包一行：写清能领几包、还要多久；每句都有英文', () => {
  const m = V.model(set, '../', names), list = R.cardList(data)
  const row = (n, last, now) => V.shop({ ...S.empty(), claims: { day: '2026-12-20', n, last } }, m, list, now).claim
  const rows = [row(2, at(12, 20, 9), at(12, 20, 11, 15)), row(2, at(12, 20, 9), at(12, 20, 15)), row(7, at(12, 20, 9), at(12, 20, 11)), row(8, at(12, 20, 9), at(12, 20, 15)), row(1, at(12, 20, 9), at(12, 20, 9, 15))]
  assert.deepEqual(rows, [
    { ready: true, packs: 6, note: '再过 45 分，多 3 包，最多攒 12 包' },
    { ready: true, packs: 12, note: '攒满了，领走才会接着攒' },
    { ready: true, packs: 3, note: '领完这些，今天的就领完了' },
    { ready: false, packs: 3, note: '今天的 24 包领完了，零点后再来' },
    { ready: false, packs: 3, note: '还要 45 分，没空领会攒着，最多 12 包' },
  ])
  const vm = require('node:vm'), fs = require('node:fs'), box = vm.createContext({})
  vm.runInContext(fs.readFileSync(require.resolve('../app/web/en.js'), 'utf8').replace(/^\s*const EN\b/m, 'EN'), box)
  const Lang = require('../app/web/lang.js')
  Lang.useEnglish(box.EN)
  for (const r of rows) for (const s of [r.note, `领 ${r.packs} 包`]) assert.doesNotMatch(Lang.english(s), /[一-龥]/)
  assert.equal(Lang.english(rows[0].note), '3 more in 45 min, saves up to 12')
})
test('waitText', () => {
  assert.equal(V.waitText(2 * 3_600_000 + 15 * 60_000), '2 小时 15 分')
  assert.equal(V.waitText(2 * 3_600_000), '2 小时')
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
  assert.equal(V.badge(S.claim(S.empty(), at(12, 20)), at(12, 20, 12, 59)), false)
  assert.equal(V.badge(S.claim(S.empty(), at(12, 20)), at(12, 20, 13)), true)
})

// 防误点：领完、买完、收下以后，鼠标底下可能换成了别的按钮
test('防误点：按钮没动（差不到 1 像素也算没动）就不挡，马上点别的也行', () => {
  assert.equal(V.slipStart(null, 'claude', 300, 300, 1000), null)
  assert.equal(V.slipStart(null, 'claude', 300, 300.6, 1000), null)
  assert.deepEqual(V.slipClick(null, 'open', 1001), { blocked: false, guard: null })
})
test('防误点：按钮动了，连着点别的一直挡，停手 600 毫秒才放行', () => {
  let g = V.slipStart(null, 'claude', 300, 500, 1000)
  for (let t = 1200; t <= 4000; t += 200) {
    const r = V.slipClick(g, 'open', t)
    assert.equal(r.blocked, true, t)
    g = r.guard
  }
  assert.equal(V.slipClick(g, 'open', 4599).blocked, true)
  assert.deepEqual(V.slipClick(g, 'open', 4600), { blocked: false, guard: null })
})
test('防误点：接着买同一种不挡，但也算点了一下，从这一下重新计时', () => {
  const g = V.slipStart(null, 'claude', 500, 300, 1000)
  const r = V.slipClick(g, 'claude', 1500)
  assert.equal(r.blocked, false)
  assert.equal(V.slipClick(r.guard, 'gpt', 2000).blocked, true)
  assert.equal(V.slipClick(r.guard, 'gpt', 2100).blocked, false)
})
test('防误点：正挡着的时候又买了一包、这回没动，原来的照旧挡', () => {
  const g = V.slipStart(null, 'claude', 500, 300, 1000)
  assert.equal(V.slipStart(g, 'claude', 300, 300, 1100), g)
})

test('myPacks：只有送的专包、没买过的角色也列出来', () => {
  const m = V.model(set, '../', names)
  const s = { ...S.empty(), bonus: { all: 0, pets: { claude: 1, nobody: 2 } } }
  assert.deepEqual(V.myPacks(s, m, R.cardList(data)).packs.map(p => [p.kind, p.n, p.canOpen]), [['claude', 1, true], ['nobody', 2, false]])
})
test('badge：没看过的送的包也标点', () => {
  const s = S.claim(S.empty(), at(12, 20)), now = at(12, 20, 12, 5)
  assert.equal(V.badge(s, now), false)
  assert.equal(V.badge(s, now, { all: 0, pets: {} }), false)
  assert.equal(V.badge(s, now, { all: 1, pets: {} }), true)
})

test('大图缩放：clampPan 在 1× 归零，放大后按视口尺寸限制平移边界', () => {
  assert.deepEqual(V.clampPan(1, 50, -30, 380, 570, 960, 700), { x: 0, y: 0 })
  // 1.5× 竖卡宽 570 < 880 保持水平居中，高 855 > 580 允许竖向拖到上下边
  const p1 = V.clampPan(1.5, 120, 999, 380, 570, 960, 700)
  assert.equal(p1.x, 0)
  assert.equal(p1.y, (570 * 1.5 - 700) / 2 + 60)
  // 3× 宽高都超出视口：四向均可拖到边缘
  const p2 = V.clampPan(3, -9999, -9999, 380, 570, 960, 700)
  assert.equal(p2.x, -((380 * 3 - 960) / 2 + 40))
  assert.equal(p2.y, -((570 * 3 - 700) / 2 + 60))
})

test('大图缩放：zoomAt 保持指针下方图像点不动，接近 1× 自动吸附归零', () => {
  const cx = 480, cy = 350, boxW = 380, boxH = 570, viewW = 960, viewH = 700
  // 指针在中心偏右下 (580, 450)：缩放到 3× 时，未超边界前的平移应把该点留在原位
  const z = V.zoomAt({ scale: 1, x: 0, y: 0 }, 3, 580, 450, cx, cy, boxW, boxH, viewW, viewH)
  assert.equal(z.scale, 3)
  assert.equal(z.x, -130) // maxX = (1140-960)/2 + 40 = 130，dx - dx*3 = -200 被夹紧至 -130
  assert.equal(z.y, -200) // maxY = (1710-700)/2 + 60 = 565，dy - dy*3 = -200 精准锚定
  assert.deepEqual(V.zoomAt(z, 1.01, 580, 450, cx, cy, boxW, boxH, viewW, viewH), { scale: 1, x: 0, y: 0 })
  assert.equal(V.zoomAt(z, 9, cx, cy, cx, cy, boxW, boxH, viewW, viewH).scale, V.ZOOM_MAX)
})

test('大图缩放：panBy 与 stepZoom 档位切换', () => {
  assert.deepEqual(V.panBy({ scale: 1, x: 0, y: 0 }, 40, 40, 380, 570, 960, 700), { scale: 1, x: 0, y: 0 })
  const moved = V.panBy({ scale: 3, x: 0, y: 0 }, 50, -80, 380, 570, 960, 700)
  assert.deepEqual(moved, { scale: 3, x: 50, y: -80 })
  assert.equal(V.stepZoom(1, 1), 1.5)
  assert.equal(V.stepZoom(1.5, 1), 2)
  assert.equal(V.stepZoom(2.5, 1), 3)
  assert.equal(V.stepZoom(4, 1), 4)
  assert.equal(V.stepZoom(2.5, -1), 2)
  assert.equal(V.stepZoom(1, -1), 1)
})

test('大图缩放：wheelZoom 归一化按行/按页滚动并提高触控板捏合灵敏度', () => {
  assert.equal(V.wheelZoom(1.5, 0, 0, false), 1.5)
  // 按行滚动（deltaMode=1，-3 行 = -96px）应有明显放大而非几乎不动
  const byLine = V.wheelZoom(1, -3, 1, false)
  assert.ok(byLine > 1.2 && byLine < 1.3, `expected ~1.235, got ${byLine}`)
  // 按页滚动（deltaMode=2）同样受单次上限保护
  const byPage = V.wheelZoom(1, -1, 2, false)
  assert.ok(byPage > 1.4 && byPage < 1.55, `expected ~1.486, got ${byPage}`)
  // 触控板双指捏合（ctrlKey=true）小幅度 deltaY 灵敏度高于普通滚轮
  const pinch = V.wheelZoom(1, -10, 0, true)
  const normal = V.wheelZoom(1, -10, 0, false)
  assert.ok(pinch > normal + 0.05)
})

test('买包先问一次：双击、换一种、隔太久都不买；接着买同一种不再问', () => {
  const asked = at => ({ kind: 'gpt', at, bought: false }), bought = at => ({ kind: 'gpt', at, bought: true })
  assert.deepEqual(V.buyClick(null, 'gpt', 1000), { buy: false, ask: asked(1000) })
  assert.deepEqual(V.buyClick(asked(1000), 'gpt', 1200), { buy: false, ask: asked(1000) })
  assert.deepEqual(V.buyClick(asked(1000), 'gpt', 1000 + V.ASK_MS), { buy: false, ask: asked(1000 + V.ASK_MS) })
  assert.deepEqual(V.buyClick(asked(1000), 'gpt', 2000), { buy: true, ask: bought(2000) })
  assert.deepEqual(V.buyClick(bought(2000), 'gpt', 2100), { buy: true, ask: bought(2100) })
  assert.deepEqual(V.buyClick(bought(2000), 'claude', 2500), { buy: false, ask: { kind: 'claude', at: 2500, bought: false } })
  assert.deepEqual(V.buyClick(bought(2000), 'gpt', 2000 + V.REPEAT_MS), { buy: false, ask: asked(2000 + V.REPEAT_MS) })
})
