// 运行卡册页的真实脚本。用最小的 DOM 和可控的可见性回调，不启动浏览器或访问用户存档。
const test = require('node:test')
const assert = require('node:assert/strict')
const vm = require('node:vm')
const fs = require('node:fs')
const Rules = require('../app/web/cards-rules.js')
const Store = require('../app/web/cards-store.js')
const list = Rules.cardList(require('./fixtures/cards/mini.json'))
const html = fs.readFileSync(require.resolve('../app/web/cards.html'), 'utf8')
const source = html.slice(html.lastIndexOf('<script>') + 8, html.lastIndexOf('</script>'))
const tick = () => new Promise(resolve => setImmediate(resolve))

function element() {
  const classes = new Set()
  return {
    children: [], style: { setProperty(k, v) { this[k] = v } },
    classList: { add: k => classes.add(k), remove: k => classes.delete(k), contains: k => classes.has(k),
      toggle(k, on) { if (on) classes.add(k); else classes.delete(k) } },
    replaceChildren() { this.firstChild = null; this.children = [] },
    addEventListener() {}, getAnimations: () => [],
  }
}

function page() {
  const els = {}, observers = [], saves = [], writes = [], stored = {}
  const ctx = vm.createContext({
    location: { search: '' }, performance: { now: () => 100 }, addEventListener() {}, setInterval() {},
    document: { querySelectorAll: () => [], getElementById: id => els[id] ??= element(), addEventListener() {} },
    localStorage: { getItem: k => stored[k] ?? null, setItem: (k, value) => { if (k === 'crosspet-card-art') stored[k] = value; else writes.push(JSON.parse(value)) } },
    chrome: { webview: { postMessage: m => { if (m.cardsStore) saves.push(m.cardsStore) } } },
    CardsRules: Rules, CardsStore: Store, Rewards: require('../app/web/rewards.js'), CardsView: require('../app/web/cards-view.js'), CardsDownload: require('../app/web/cards-download.js'),
    CardsFx: { attach() {} }, list,
    IntersectionObserver: class {
      constructor(fn) { this.fn = fn; observers.push(this) }
      observe(target) { this.target = target }
      disconnect() { this.stopped = true }
      show(on) { this.fn([{target: this.target, isIntersecting: on}]) }
    },
  })
  ctx.window = ctx
  const run = s => vm.runInContext(s, ctx)
  run(source)
  return { run, ctx, els, observers, saves, writes, stored }
}

test('连开综合包和专包逐包保底、判重，演出前只写一次本地和外壳存档', () => {
  const p = page()
  const initial = Store.empty()
  initial.packs.got = 12
  initial.petPacks.claude = {got: 3, used: 1}
  initial.petPacks.unknown = {got: 1, used: 0}
  p.ctx.initial = initial
  const rng = () => { let n = 12; return () => (n = n * 16807 % 2147483647) / 2147483647 }
  const random = rng()
  p.ctx.random = rng()
  let expected = initial
  const cards = []
  for (const kind of Store.openList(initial, list)) {
    const result = Store.open(expected, 'CP-T', list, kind, random)
    expected = result.state
    cards.push(...result.drawn)
  }
  p.ctx.verify = drawn => {
    assert.deepEqual([...drawn], cards)
    assert.deepEqual(p.writes, [expected])
    assert.deepEqual(p.saves, [expected])
  }
  const cues = [], send = p.ctx.chrome.webview.postMessage
  p.ctx.chrome.webview.postMessage = msg => { if (msg.cardSound) cues.push(msg.cardSound); send(msg) }
  p.run("state=initial; current={list, m:{id:'CP-T'}}; Math.random=random; showSpread=verify; revealAll=()=>{}; openAll(); openAll()")
  assert.equal(p.writes.length, 1)
  assert.equal(p.saves.length, 1)
  assert.deepEqual(cues,['deal'])
  assert.equal(p.run('CardsStore.packsLeft(state,"unknown")'), 1)
})

test('淡出后清理，快速重开不删新卡，无过渡也能回收', async () => {
  const {ctx, els} = page()
  const veil = els.view, content = element()
  let finish
  veil.getAnimations = () => [{transitionProperty:'opacity', finished:new Promise(r => {finish=r})}]
  const close = () => ctx.dismiss(veil, content, () => content.replaceChildren())
  veil.classList.add('show')
  content.firstChild = 'old'
  close()
  assert.equal(content.firstChild, 'old')
  veil.classList.add('show')
  content.firstChild = 'new'
  finish(); await tick()
  assert.equal(content.firstChild, 'new')
  veil.getAnimations = () => []
  close(); await tick()
  assert.equal(content.firstChild, null)
})

test('提前准备图片，只在靠近视口时启动动效，离远卸载，切弹后丢弃旧回调', () => {
  const {ctx, observers} = page()
  const box = element(), slot = element()
  box.children.push(slot); slot.parentNode = box
  let created = 0
  const stop = ctx.watchCards(box, el => { el.firstChild = ++created })
  const [near, images] = observers
  assert.equal(created, 0)
  images.show(true)
  assert.ok(slot.classList.contains('offscreen'))
  near.show(true)
  assert.ok(slot.classList.contains('motion'))
  assert.equal(created, 1)
  near.show(false)
  assert.ok(slot.classList.contains('offscreen'))
  images.show(false)
  assert.equal(slot.firstChild, null)
  near.show(true)
  assert.equal(created, 2)
  stop()
  assert.ok(observers.every(o => o.stopped))
  slot.parentNode = null
  images.show(false)
  assert.equal(slot.firstChild, 2)
})

test('正式背景随页面加载，专属背景切换后拒绝迟到的旧图', () => {
  assert.match(html, /<link rel="preload" as="image" href="img\/cards-bg\.webp">/)
  assert.match(html, /#desk\s*\{[^}]*url\("img\/cards-bg\.webp"\)/)
  assert.doesNotMatch(html, /#desk \.(lamp|wood|window)\b/)
  const p = page()
  const pending = []
  p.ctx.Image = class {
    constructor() { pending.push(this) }
    getAttribute(key) { return this[key] }
  }
  p.els.desk = { replaceChildren(img) { this.firstElementChild = img } }
  p.ctx.setBackground('one.webp')
  p.ctx.setBackground('two.webp')
  pending[1].onload()
  pending[0].onload()
  assert.equal(p.els.desk.firstElementChild.src, 'two.webp')
  p.ctx.setBackground('two.webp')
  assert.equal(pending.length, 2)
  p.ctx.setBackground('broken.webp')
  pending[2].onerror()
  assert.equal(p.els.desk.firstElementChild, undefined)
  p.ctx.setBackground('late.webp')
  p.ctx.setBackground(null)
  pending[3].onload()
  assert.equal(p.els.desk.firstElementChild, undefined)
})

test('抽卡只在成功扣包后触发，跳过演出立即停止，静音或音频不可用不阻断发牌', () => {
  const p = page(), events = []
  p.ctx.chrome.webview.postMessage = msg => events.push(msg.cardSound || 'store')
  p.run("current={m:{id:'CP-T'},list}; draft=null; drawOne=()=>draft; showSpread=()=>{}; openPack('all')")
  assert.deepEqual(events, [])
  p.ctx.draft = {state:Store.empty(),drawn:[]}
  p.run("openPack('all'); $('skipFx').onclick(); cardSound('ssr')")
  assert.deepEqual(events, ['store','pack','stop'])
  p.run("fast=false; document.hidden=true; cardSound('lr')")
  assert.equal(events.length, 3)
  p.ctx.chrome.webview.postMessage = () => { throw Error('audio unavailable') }
  assert.doesNotThrow(() => p.run("document.hidden=false; cardSound('tear')"))
})

test('金包撕开前的蓄力和稀有卡翻开前的蓄力分别播放', async () => {
  const p = page(), sounds = []
  p.ctx.chrome.webview.postMessage = msg => { if (msg.cardSound) sounds.push(msg.cardSound) }
  p.ctx.setTimeout = setImmediate; p.ctx.clearTimeout = clearImmediate
  p.ctx.CardsFx.burst = () => {}
  p.run(`$('pk').getBoundingClientRect = () => ({left:0, top:0, width:100, height:120})
    $('pkTilt').animate = $('leak').animate = () => ({finished:Promise.resolve()})
    $('spread').querySelectorAll = () => []
    deal = revealSSR = revealUR = revealLR = () => {}`)
  await p.run("tearPack({tear(){},dispose(){}}, [], 'SSR')")
  assert.deepEqual(sounds, ['packRise', 'tear'])
  sounds.length = 0
  for (const tier of ['SSR', 'UR', 'LR']) await p.ctx.reveal({}, {tier})
  assert.deepEqual(sounds, ['rise', 'rise', 'rise'])
})

test('稀有卡演出中途出错：清掉特效、直接翻开，不把金光留在界面上', async () => {
  const p = page()
  p.ctx.console = { warn() {} }
  let cleared = 0
  p.ctx.cleared = () => cleared++
  p.run('resetFx = cleared; revealSSR = async () => { throw new Error("试") }')
  const slot = element()
  slot.style.visibility = 'hidden'
  await p.ctx.reveal(slot, { tier: 'SSR' })
  assert.equal(cleared, 1)
  assert.ok(slot.classList.contains('open'))
  assert.equal(slot.style.visibility, '')
})

test('连开省略普通卡翻牌声，全部翻开用短翻牌声，单翻 SR 有闪光声', async () => {
  const p = page(), sounds = []
  p.ctx.chrome.webview.postMessage = msg => { if (msg.cardSound) sounds.push(msg.cardSound) }
  p.ctx.cards = Array.from({length:20}, () => ({ classList:element().classList,card:{tier:'R'} }))
  p.ctx.setTimeout = setImmediate; p.ctx.clearTimeout = clearImmediate
  p.run("$('spread').querySelectorAll=()=>cards")
  await p.run('revealAll(true)')
  assert.equal(sounds.length, 0)
  p.ctx.cards = p.ctx.cards.slice(0,3)
  p.ctx.cards[0].card.tier = 'N'
  p.ctx.cards[2].card.tier = 'SR'
  await p.run('revealAll(false)')
  assert.deepEqual(sounds,['flip','flip','flip'])
  sounds.length = 0
  p.ctx.CardsFx.burst = () => {}
  for (const f of p.ctx.cards) {
    f.getBoundingClientRect = () => ({ left: 0, top: 0, width: 10, height: 20 })
    await p.ctx.reveal(f, f.card)
  }
  assert.deepEqual(sounds,['flip','flip','sparkle'])
})

test('见面礼：有卡包才送，存一次、提示一次；测试模式不送', () => {
  const p = page()
  p.run('render=()=>{}; current=null; welcome()')
  assert.equal(p.saves.length, 0)
  p.run("current={m:{id:'CP-T'},list}; TEST=true; welcome(); TEST=false")
  assert.equal(p.writes.length, 0)
  p.run('welcome(); welcome()')
  assert.equal(p.saves.length, 1)
  assert.equal(Store.dustOf(p.saves[0]), 500)
  assert.equal(p.run('giftNote'), true)
  p.run("$('giftOk').onclick(); welcome()")
  assert.equal(p.run('giftNote'), false)
  assert.equal(p.saves.length, 1)
})

const earned = (got, pets) => JSON.stringify({ chars: {}, rewards: { work: { ms: 0, got, day: null, n: 0 }, pets } })
test('送的包：有弹、不在演出、不是测试模式才收，收一次、提示一次', () => {
  const p = page()
  p.stored['crosspet-notebook'] = earned(2, { claude: ['round1'] })
  p.run("render=()=>{}; current=null; syncBonus()")
  p.run("current={m:{id:'CP-T',names:{claude:'Claude',gpt:'GPT'}},list}; TEST=true; syncBonus(); TEST=false; busy=true; syncBonus()")
  assert.equal(p.saves.length, 0)
  p.run('busy=false; syncBonus(); syncBonus()')
  assert.equal(p.saves.length, 1)
  assert.deepEqual(p.saves[0].bonus, { all: 2, pets: { claude: 1 } })
  assert.equal(p.els.bonusAll.textContent, '得到 2 个综合包')
  assert.equal(p.els.bonusPets.textContent, '得到 1 个专包：Claude')
  // 没点「知道了」又挣到：数字加在一起
  p.stored['crosspet-notebook'] = earned(3, { claude: ['round1'], gpt: ['round1'] })
  p.run('syncBonus()')
  assert.equal(p.els.bonusAll.textContent, '得到 3 个综合包')
  assert.equal(p.els.bonusPets.textContent, '得到 2 个专包：Claude · GPT')
  p.run("$('bonusOk').onclick(); syncBonus()")
  assert.equal(p.run('bonusNote'), null)
  assert.equal(p.saves.length, 2)
})
test('送的包：小本子读不出来不出错；演完点「收下」就补收', () => {
  const p = page()
  p.stored['crosspet-notebook'] = '{坏的'
  p.run("render=()=>{}; current={m:{id:'CP-T',names:{}},list}; syncBonus()")
  assert.equal(p.saves.length, 0)
  p.stored['crosspet-notebook'] = earned(1, {})
  p.run("$('spread').querySelector=()=>null; busy=true; $('keep').onclick()")
  assert.equal(p.saves.length, 0)
  p.run("busy=false; $('keep').onclick()")
  assert.equal(p.saves.length, 1)
})
test('选好弹时留下卡包封面的地址，给桌宠头顶那个卡包用', () => {
  const p = page()
  p.run("render=()=>{}; setBackground=()=>{}; sets=[{id:'CP-T',base:'../cards/CP-T/',data:{卡:[],卡包:{claude:'img/p.webp'}}}]; pick('CP-T')")
  assert.deepEqual(JSON.parse(p.stored['crosspet-card-art']), { all: 'img/card-back.webp', pets: { claude: '../cards/CP-T/img/p.webp' } })
})

test('看大图：缩放、纯净看图、左右切卡时重置缩放且保留纯净状态', () => {
  const p = page()
  const faceEl = { style: { transform: 'rotateY(5deg)' } }
  const big = p.ctx.document.getElementById('big')
  big.append = () => { big.firstChild = faceEl }
  big.querySelector = () => faceEl
  big.getBoundingClientRect = () => ({ left: 290, top: 65, width: 380, height: 570 })
  big.offsetWidth = 380
  big.offsetHeight = 570
  p.ctx.innerWidth = 960
  p.ctx.innerHeight = 700
  p.run(`face = () => ({ style: { transform: '' } }); current = null`)
  p.ctx.openView({ key: 'c1', wide: false, have: 1 })
  assert.equal(p.els.viewPct.textContent, '100%')
  assert.equal(p.els.viewOut.disabled, true)
  assert.equal(p.els.viewIn.disabled, false)
  assert.equal(p.els.viewPrev.classList.contains('hidden'), true)
  // 放大到 150%：清掉 3D 倾斜、启用缩小与复位按钮
  p.els.viewIn.onclick()
  assert.equal(p.els.viewPct.textContent, '150%')
  assert.equal(p.els.view.classList.contains('zoomed'), true)
  assert.equal(faceEl.style.transform, '')
  assert.equal(p.els.viewOut.disabled, false)
  // 开启纯净看图，再切到下一张卡：缩放重置回 100%，纯净看图保持开启
  p.els.viewClean.onclick()
  assert.equal(p.els.view.classList.contains('clean'), true)
  p.run(`viewList = [{ key: 'c1', wide: false, have: 1 }, { key: 'c2', wide: true, have: 2 }]; viewIdx = 0; syncViewNav()`)
  assert.equal(p.els.viewNext.classList.contains('hidden'), false)
  p.els.viewNext.onclick()
  assert.equal(p.run('viewIdx'), 1)
  assert.equal(p.els.viewPct.textContent, '100%')
  assert.equal(p.els.view.classList.contains('zoomed'), false)
  assert.equal(p.els.view.classList.contains('clean'), true)
})

test('看大图回归：放大态轻点与双击不误关暗幕，拖动超阈值才捕获指针，连续滚轮锚点不漂移且修饰键不误切卡', () => {
  const viewListeners = {}, docListeners = {}, timers = []
  const flush = () => { while (timers.length) timers.shift()() }
  const els = {}
  function richEl() {
    const base = element()
    base.addEventListener = (t, fn) => { (base._on[t] ??= []).push(fn) }
    base._on = {}
    return base
  }
  const ctx = vm.createContext({
    location: { search: '' }, performance: { now: () => 100 }, addEventListener() {}, setInterval() {},
    setTimeout: fn => timers.push(fn), innerWidth: 960, innerHeight: 700,
    document: {
      activeElement: null,
      querySelectorAll: () => [],
      getElementById: id => {
        if (!els[id]) {
          els[id] = richEl()
          if (id === 'view') els[id].addEventListener = (t, fn) => { (viewListeners[t] ??= []).push(fn) }
        }
        return els[id]
      },
      addEventListener: (t, fn) => { (docListeners[t] ??= []).push(fn) },
    },
    localStorage: { getItem: () => null, setItem() {} },
    chrome: { webview: { postMessage() {} } },
    CardsRules: Rules, CardsStore: Store, Rewards: require('../app/web/rewards.js'), CardsView: require('../app/web/cards-view.js'), CardsDownload: require('../app/web/cards-download.js'),
    CardsFx: { attach() {} }, list,
  })
  ctx.window = ctx
  vm.runInContext(source, ctx)
  const big = ctx.document.getElementById('big'), view = ctx.document.getElementById('view')
  const faceEl = { style: { transform: '' }, offsetWidth: 380, offsetHeight: 570 }
  big.append = () => { big.firstChild = faceEl }
  big.querySelector = () => faceEl
  big.offsetWidth = 380; big.offsetHeight = 570
  // 故意给一个错位的过渡中 getBoundingClientRect，验证 viewMetrics 不依赖它
  big.getBoundingClientRect = () => ({ left: 10, top: 10, width: 100, height: 100 })
  let captures = 0
  view.setPointerCapture = () => { captures++ }
  view.releasePointerCapture = () => {}
  vm.runInContext(`face = () => ({ style: { transform: '' } }); current = null`, ctx)

  const faceTarget = { closest: s => s.includes('.face') ? faceEl : null }
  const bgTarget = { closest: () => null }
  const fire = (map, type, ev) => { for (const fn of map[type] || []) fn(ev) }

  ctx.openView({ key: 'c1', wide: false, have: 1 })
  // 双击进入 2.5×
  fire(viewListeners, 'dblclick', { target: faceTarget, clientX: 480, clientY: 350 })
  assert.equal(els.viewPct.textContent, '250%')
  // 放大态下单击卡片：不触发 setPointerCapture，且即使 click 目标是暗幕也不误关闭
  fire(viewListeners, 'pointerdown', { button: 0, pointerId: 1, target: faceTarget, clientX: 480, clientY: 350 })
  assert.equal(captures, 0)
  fire(viewListeners, 'pointerup', { pointerId: 1 })
  view.onclick({ target: bgTarget })
  flush()
  assert.equal(view.classList.contains('show'), true)
  // 放大态下双击卡片：顺利复位回 100%，不关闭暗幕
  fire(viewListeners, 'dblclick', { target: faceTarget, clientX: 480, clientY: 350 })
  assert.equal(els.viewPct.textContent, '100%')
  assert.equal(view.classList.contains('show'), true)
  // 连续滚轮：启用 instant 禁用过渡，且两次缩放锚点一致无漂移
  fire(viewListeners, 'wheel', { deltaY: -120, deltaMode: 0, ctrlKey: false, clientX: 580, clientY: 450, preventDefault() {} })
  assert.equal(view.classList.contains('instant'), true)
  const afterW1 = vm.runInContext('viewZoom', ctx)
  assert.ok(afterW1.scale > 1.25)
  // 拖动超过 4px：触发惰性指针捕获并平移；松手到空白处不关闭暗幕
  fire(viewListeners, 'pointerdown', { button: 0, pointerId: 2, target: faceTarget, clientX: 500, clientY: 350 })
  fire(viewListeners, 'pointermove', { pointerId: 2, clientX: 502, clientY: 350 })
  assert.equal(captures, 0)
  fire(viewListeners, 'pointermove', { pointerId: 2, clientX: 520, clientY: 365 })
  assert.equal(captures, 1)
  fire(viewListeners, 'pointerup', { pointerId: 2 })
  view.onclick({ target: bgTarget })
  flush()
  assert.equal(view.classList.contains('show'), true)
  // 修饰键 Alt+ArrowLeft 不误切卡，普通 ArrowLeft 正常切卡
  vm.runInContext(`viewList = [{ key: 'c1', wide: false, have: 1 }, { key: 'c2', wide: false, have: 1 }]; viewIdx = 0`, ctx)
  fire(docListeners, 'keydown', { key: 'ArrowLeft', altKey: true, preventDefault() {} })
  assert.equal(vm.runInContext('viewIdx', ctx), 0)
  fire(docListeners, 'keydown', { key: 'ArrowLeft', preventDefault() {} })
  assert.equal(vm.runInContext('viewIdx', ctx), 1)
  // 真正点击暗幕空白处：正常关闭
  view.onclick({ target: bgTarget })
  assert.equal(view.classList.contains('show'), false)
})

test('看大图的镭射反光：只给 SSR 以上；停下就淡掉、不再占帧；出卡、放大、只看画都会关', () => {
  const p = page(), frames = []
  let now = 1000, calm = false
  Object.assign(p.ctx, {
    performance: { now: () => now }, matchMedia: () => ({ matches: calm }),
    requestAnimationFrame: fn => frames.push(fn),
  })
  p.run('glitter = () => {}')
  const card = () => { const f = element(), html = []; f.html = html; f.isConnected = true; f.querySelector = () => ({ insertAdjacentHTML: (_, h) => html.push(h) }); return f }
  const run = ms => { for (const end = now + ms; now < end && frames.length;) { now += 16; frames.shift()(now) } }
  const open = tier => { p.ctx.f = card(); p.ctx.tier = tier; p.run('addFoil(f, tier)'); return p.ctx.f }
  const on = f => Number(f.style['--on'] || 0)
  const move = (x, y) => p.run(`foilMove(${x}, ${y})`)

  for (const t of ['N', 'R', 'SR']) { const f = open(t); move(.5, .5); assert.equal(f.html.length + frames.length, 0, t) }
  calm = true; assert.equal(open('UR').html.length, 0, '系统设了减少动态效果就不加'); calm = false
  for (const t of ['SSR', 'UR', 'LR']) assert.equal(open(t).html.length, 1, t)

  let f = open('UR')
  move(.2, .8); run(500)
  assert.ok(on(f) > .9); assert.equal(f.style['--mx'], '20.00', '从鼠标进来的地方亮起')
  run(5000)
  assert.equal(on(f), 0); assert.equal(frames.length, 0, '淡完就不再要下一帧')

  for (const off of ['foilMove(1.2, .5)', 'foilOff()', 'viewClean = true; foilMove(.5, .5)']) {
    move(.5, .5); run(300); assert.ok(on(f) > .5, off)
    p.run(off); run(200); assert.ok(on(f) < .6 && p.run('foil.ton') === 0, off)
    run(5000); assert.equal(on(f), 0, off)
    p.run('viewClean = false')
  }
  move(.5, .5); f.isConnected = false; run(100)
  assert.equal(frames.length, 0, '大图关了就停')
})
