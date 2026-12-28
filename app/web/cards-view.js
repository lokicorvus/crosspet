// 卡册界面要的数据：弹包 + 存档 → 每张卡的编号、名字、图的地址，商店的按钮，开包用哪种演出。
// 纯函数，只由卡册页面（cards.html）和桌宠页面（菜单上「有包可领」的点）调用。
// 设计：docs/superpowers/specs/2026-12-10-抽卡-design.md
;(function (root) {
  const Rules = root.CardsRules || (typeof require === 'function' ? require('./cards-rules.js') : null)
  const Store = root.CardsStore || (typeof require === 'function' ? require('./cards-store.js') : null)
  const own = (o, k) => (o && Object.hasOwn(o, k) ? o[k] : undefined)

  // 卡上写的名字：一人写她，两人「A & B」，三人以上（群像）写全员
  function cardName(pets, names) {
    const n = p => own(names, p) || p
    if (!pets.length) return 'CrossPet'
    if (pets.length === 1) return n(pets[0])
    if (pets.length === 2) return `${n(pets[0])} & ${n(pets[1])}`
    return 'CrossPet 全员'
  }

  // set：外壳给的 { id, base, data }，base 是这一弹的图所在的地址前缀；spriteBase 是立绘（characters/…）的前缀
  function model(set, spriteBase, names) {
    const data = set.data || {}, base = set.base || ''
    const total = data['总数'] || 0
    const known = c => Rules.TIERS.includes(c.tier) && typeof c.key === 'string'
    const main = (Array.isArray(data['卡']) ? data['卡'] : []).map(c => {
      const pets = Rules.cardList({ 卡: [c] })[0]?.pets || []
      return {
        key: c['卡号'], tier: c['稀有度'], num: c['编号'], label: `${c['编号']}/${total}`, name: cardName(pets, names), pets,
        img: base + c['图'], thumb: base + c['小图'], wide: !!c['横版'], sprite: null,
      }
    })
    const n = (Array.isArray(data['N卡']) ? data['N卡'] : []).map(c => {
      const pets = Rules.cardList({ N卡: [c] })[0]?.pets || []
      return {
        key: c['卡号'], tier: 'N', num: c['编号'], label: c['编号'], name: cardName(pets, names), pets,
        img: null, thumb: null, wide: false, sprite: c['图'] ? base + c['图'] : spriteBase + c['立绘'],
      }
    })
    const packArt = { all: null }
    for (const [pet, p] of Object.entries(data['卡包'] || {})) packArt[pet] = base + p
    return { id: set.id, total, names, cards: [...main, ...n].filter(known), packArt, nBack: data['N卡背景'] ? base + data['N卡背景'] : null, bg: data['背景'] ? base + data['背景'] : null }
  }

  // 图鉴：主线按编号、N 卡排最后；按 pet、档位筛；带上有几张
  function album(m, state, filter = {}) {
    const owned = (own(state.sets, m.id) || { owned: {} }).owned
    const order = c => (c.tier === 'N' ? 1 : 0)
    return m.cards
      .filter(c => (!filter.pet || c.pets.includes(filter.pet)) && (!filter.tier || c.tier === filter.tier))
      .sort((a, b) => order(a) - order(b) || (a.num < b.num ? -1 : a.num > b.num ? 1 : 0))
      .map(c => ({ ...c, have: own(owned, c.key) || 0 }))
  }

  // 还要等多久：「2 小时 15 分」「45 分」「不到 1 分」（分钟往上取整，整点不写「0 分」）
  function waitText(ms) {
    if (ms < 60_000) return '不到 1 分'
    const total = Math.ceil(ms / 60_000), h = Math.floor(total / 60), m = total % 60
    return [h ? `${h} 小时` : '', m ? `${m} 分` : ''].filter(Boolean).join(' ')
  }

  const packName = (kind, names) => (kind === 'all' ? '综合包' : `${cardName([kind], names || {})} 专包`)

  // 我的卡包：只列手上有的，综合包在前，专包照卡池的顺序，这一弹没有的角色排最后（留着不丢，但开不了）
  function myPacks(state, m, list) {
    const kinds = Rules.packKinds(list)
    for (const kind of [...Object.keys(state.petPacks || {}), ...Object.keys(state.bonus?.pets || {})]) if (!kinds.includes(kind)) kinds.push(kind)
    const packs = []
    for (const kind of kinds) {
      const n = Store.packsLeft(state, kind)
      if (n > 0) packs.push({ kind, name: packName(kind, m.names), n, canOpen: Store.canOpen(state, list, kind) })
    }
    return { total: packs.reduce((a, p) => a + p.n, 0), openable: packs.reduce((a, p) => a + (p.canOpen ? p.n : 0), 0), packs }
  }

  // 领包一行：按钮写现在能领几包，旁边写还要多久、最多攒多少
  function claimRow(state, nowMs) {
    const { n, stock, left, from } = Store.claimable(state, nowMs), one = Store.CLAIM_PACKS
    const max = Store.CLAIM_STOCK * one
    const wait = waitText(from + (stock + 1) * Store.CLAIM_GAP - nowMs)
    const note = !left ? `今天的 ${Store.CLAIMS_PER_DAY * one} 包领完了，零点后再来`
      : !n ? `还要 ${wait}，没空领会攒着，最多 ${max} 包`
      : stock >= Store.CLAIM_STOCK ? `攒满了，领走才会接着攒`
      : n === left ? '领完这些，今天的就领完了'
      : `再过 ${wait}，多 ${one} 包，最多攒 ${max} 包`
    return { ready: n > 0, packs: (n || 1) * one, note }
  }

  // 商店：领包一行、星屑，和一格一格能买的卡包（综合包在前，价钱都是星屑）
  function shop(state, m, list, nowMs) {
    const packs = Rules.packKinds(list).map(kind => ({ kind, name: packName(kind, m.names), size: Rules.packSize(kind), price: Store.priceOf(kind), canBuy: Store.canBuy(state, list, kind) }))
    return { dust: Store.dustOf(state), claim: claimRow(state, nowMs), packs }
  }

  const GLOW = ['R', 'SR', 'SSR']
  const disguise = t => (t === 'UR' || t === 'LR' ? 'SSR' : t)
  // 包里漏出来的光只看最好的那张；UR、LR 装成金（SSR），N 当 R
  function packGlow(tiers) {
    let best = 0
    for (const t of tiers) best = Math.max(best, GLOW.indexOf(disguise(t === 'N' ? 'R' : t)))
    return GLOW[best]
  }
  // 卡背开之前的光：UR、LR 也装成金
  function backGlow(tier) { return disguise(tier) }

  function revealKind(tier) {
    return { N: 'flip', R: 'flip', SR: 'sparkle', SSR: 'ssr', UR: 'ur', LR: 'lr' }[tier] || 'flip'
  }

  // 菜单上「卡册」要不要标点：现在能领包，或者有和桌宠一起挣到、还没收下的包（totals 是 Rewards.totals 给的，可以不给）
  function badge(state, nowMs, totals) { return Store.nextClaimAt(state, nowMs) <= nowMs || !!(totals && Store.takeBonus(state, totals)) }

  // 防误点：领完、买完，多出一叠，页面会挪；手快多点的一下可能落在别的按钮上，没看清就开了包、花了星屑。
  // guard：null 是不挡，否则 { what: 刚点的是什么, at: 上次点的时间(ms) }。
  // 点完以后：那个按钮的上沿从 before 挪到了 after，才开始挡；没动（不到 1 像素）就维持原样
  const SLIP_MS = 600
  function slipStart(guard, what, before, after, nowMs) {
    return Math.abs(after - before) < 1 ? guard : { what, at: nowMs }
  }
  // 又点了一下 what：挡着的时候只放行和刚才同一种的；每点一下都重新计时，停手 SLIP_MS 才不挡
  function slipClick(guard, what, nowMs) {
    if (!guard || nowMs - guard.at >= SLIP_MS) return { blocked: false, guard: null }
    return { blocked: what !== guard.what, guard: { ...guard, at: nowMs } }
  }

  // 买包先问一次：星屑花了不退，怕手滑买错角色（1.4.5 用户反馈）。点第一下只问，ASK_MS 内再点同一种才买；
  // 接着买同一种不再问，离上次买过了 REPEAT_MS、或换一种就重新问（2026-12-28 loki 定）。
  // 双击算一下：离第一下不到 ASK_MIN 的不算。ask：null 是没在问，否则 { kind, at: 开始问 / 上次买的时间(ms), bought }
  const ASK_MS = 4000, ASK_MIN = 350, REPEAT_MS = 10_000
  const askLasts = ask => (ask.bought ? REPEAT_MS : ASK_MS)
  function buyClick(ask, kind, nowMs) {
    const gap = ask && ask.kind === kind ? nowMs - ask.at : Infinity
    if (!ask || gap >= askLasts(ask)) return { buy: false, ask: { kind, at: nowMs, bought: false } }
    return !ask.bought && gap < ASK_MIN ? { buy: false, ask } : { buy: true, ask: { kind, at: nowMs, bought: true } }
  }

  // 看大图缩放与拖拽平移（纯数学，cards.html 检视卡片用）
  const ZOOM_MIN = 1, ZOOM_MAX = 4, ZOOM_DBL = 2.5
  const ZOOM_STOPS = [1, 1.5, 2, 2.5, 3, 4]
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))

  // 按缩放后的卡面与视口大小限制平移范围：卡比视口小的时候保持居中，超出时可一直拖到四角并留出少量呼吸边距
  function clampPan(scale, x, y, boxW, boxH, viewW, viewH) {
    if (!(scale > ZOOM_MIN + 0.001)) return { x: 0, y: 0 }
    const sw = (boxW || 0) * scale, sh = (boxH || 0) * scale
    const vw = viewW || 0, vh = viewH || 0
    const maxX = sw > vw - 80 ? Math.max(0, (sw - vw) / 2 + 40) : 0
    const maxY = sh > vh - 120 ? Math.max(0, (sh - vh) / 2 + 60) : 0
    return { x: clamp(x || 0, -maxX, maxX), y: clamp(y || 0, -maxY, maxY) }
  }

  // 以指针位置 (cursorX, cursorY) 为锚点缩放到 nextScale，(cx, cy) 为卡片 1× 时的中心坐标
  function zoomAt(state, nextScale, cursorX, cursorY, cx, cy, boxW, boxH, viewW, viewH) {
    const curScale = state?.scale || ZOOM_MIN
    let s = clamp(Number(nextScale) || ZOOM_MIN, ZOOM_MIN, ZOOM_MAX)
    if (s < 1.02) return { scale: ZOOM_MIN, x: 0, y: 0 }
    const dx = (cursorX ?? cx) - cx, dy = (cursorY ?? cy) - cy
    const px = (dx - (state?.x || 0)) / curScale
    const py = (dy - (state?.y || 0)) / curScale
    const p = clampPan(s, dx - px * s, dy - py * s, boxW, boxH, viewW, viewH)
    return { scale: Math.round(s * 1000) / 1000, x: p.x, y: p.y }
  }

  function panBy(state, dx, dy, boxW, boxH, viewW, viewH) {
    const s = state?.scale || ZOOM_MIN
    if (!(s > ZOOM_MIN + 0.001)) return { scale: ZOOM_MIN, x: 0, y: 0 }
    const p = clampPan(s, (state?.x || 0) + (dx || 0), (state?.y || 0) + (dy || 0), boxW, boxH, viewW, viewH)
    return { scale: s, x: p.x, y: p.y }
  }

  // 按钮 / 快捷键按档位增减缩放
  function stepZoom(scale, dir) {
    const s = clamp(Number(scale) || ZOOM_MIN, ZOOM_MIN, ZOOM_MAX)
    if (dir > 0) return ZOOM_STOPS.find(v => v > s + 0.04) ?? ZOOM_MAX
    if (dir < 0) return [...ZOOM_STOPS].reverse().find(v => v < s - 0.04) ?? ZOOM_MIN
    return s
  }

  // 滚轮与触控板双指捏合（ctrlKey）统一按像素折算，兼容按行/按页滚动的鼠标驱动
  function wheelZoom(scale, deltaY, deltaMode = 0, ctrlKey = false) {
    const s = clamp(Number(scale) || ZOOM_MIN, ZOOM_MIN, ZOOM_MAX)
    const raw = Number(deltaY) || 0
    if (!raw) return s
    const px = clamp(deltaMode === 1 ? raw * 32 : deltaMode === 2 ? raw * 300 : raw, -180, 180)
    const rate = ctrlKey ? 0.01 : 0.0022
    return s * Math.exp(-px * rate)
  }

  const api = { cardName, model, album, waitText, myPacks, shop, packGlow, backGlow, revealKind, badge, slipStart, slipClick, ASK_MS, REPEAT_MS, askLasts, buyClick,
    ZOOM_MIN, ZOOM_MAX, ZOOM_DBL, clampPan, zoomAt, panBy, stepZoom, wheelZoom }
  root.CardsView = api
  if (typeof module !== 'undefined') module.exports = api
})(typeof window !== 'undefined' ? window : globalThis)
