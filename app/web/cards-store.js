// 卡册的存档：领免费的综合包、星屑买包（买和开分开，买来的包先存着）、开包、重复卡换星屑、和外壳备份合并。
// 纯函数，都不改传进来的对象。只由卡册页面调用并存进 localStorage（crosspet-cards），外壳另存一份 cards.json。
// 会花掉的东西（包、专包、星屑）存「累计得到」「累计用掉」两个数，余额现算：两份存档合并时各取多的，花掉的不会退回来。
// 星屑各弹通用，存在最上面一份；老存档里每一弹各有一份 dustGot / dustUsed，读进来时加在一起（clean 里换，换完不再有这两个字段）。
// 设计：docs/superpowers/specs/2026-12-10-抽卡-design.md、docs/superpowers/specs/2026-12-18-卡包页-design.md
//
// 存档：{ v: 1, packs: { got, used }（综合包）, petPacks: { [角色]: { got, used } }（专包，买过才有）, dust: { got, used },
//         gift: 见面礼送了多少星屑（0 = 还没送），
//         bonus: { all, pets: { [角色]: n } }（和桌宠一起挣到的包，累计数，照小本子的账同步过来，只增不减，见 rewards.js），
//         claims: { day: 'YYYY-MM-DD' | null, n: 这天领了几份, last: 从什么时候开始攒(ms)，0 = 还没领过 },
//         sets: { [弹]: { owned: { [卡号]: 张数 } } } }
;(function (root) {
  const Rules = root.CardsRules || (typeof require === 'function' ? require('./cards-rules.js') : null)
  // 领包：每小时攒一份（3 包），没领的最多攒 4 份（12 包），攒满就停；一天最多领 8 份（24 包）（2026-12-28 loki 定，原来不攒）
  const CLAIM_PACKS = 3
  const CLAIMS_PER_DAY = 8
  const CLAIM_STOCK = 4
  const CLAIM_GAP = 3_600_000
  // 见面礼：每人一次，以后出新弹不再送（2026-12-19 loki 定）。单独记，不加进 dust.got：合并、恢复、补送多少次都只算一份
  const GIFT = 500
  const DAY_RE = /^\d{4}-\d{2}-\d{2}$/
  // 弹名、卡号来自存档和弹包，可能叫 toString、constructor：只认对象自己的键，不然会读到原型上的函数
  const own = (o, k) => (Object.hasOwn(o, k) ? o[k] : undefined)

  function empty() { return { v: 1, packs: { got: 0, used: 0 }, petPacks: {}, dust: { got: 0, used: 0 }, gift: 0, bonus: { all: 0, pets: {} }, claims: { day: null, n: 0, last: 0 }, sets: {} } }

  const pad = n => String(n).padStart(2, '0')
  // 本机时区的日历日
  function dayOf(ms) { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }
  function nextMidnight(ms) { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime() }

  // 手上有几包：'all' 是综合包，其余是这个角色的专包
  function packsLeft(s, kind = 'all') {
    const p = (kind === 'all' ? s.packs : own(s.petPacks || {}, kind)) || { got: 0, used: 0 }
    const sent = (kind === 'all' ? s.bonus?.all : own(s.bonus?.pets || {}, kind)) || 0
    return Math.max(0, p.got + sent - p.used)
  }

  // 收下挣到的包：totals 是 Rewards.totals 给的累计数，每一项取多的。没有变多返回 null；gained 是这次多了几个
  function takeBonus(s, totals) {
    const old = s.bonus || { all: 0, pets: {} }
    const all = Math.max(old.all, totals.all), pets = { ...old.pets }, gained = { all: all - old.all, pets: {} }
    for (const [pet, n] of Object.entries(totals.pets)) {
      const had = own(old.pets, pet) || 0
      if (n > had) { pets[pet] = n; gained.pets[pet] = n - had }
    }
    if (!gained.all && !Object.keys(gained.pets).length) return null
    return { state: { ...s, bonus: { all, pets } }, gained }
  }

  // 下一次能领的时间（不大于 nowMs 就是现在能领）：攒满一份；今天领满 CLAIMS_PER_DAY 份就等到明天零点。
  // 系统时间往回调（now 比上次领的还早）也得等到 last + CLAIM_GAP，多领不到
  function nextClaimAt(s, nowMs) {
    const c = s.claims
    let t = c.last ? c.last + CLAIM_GAP : 0
    if (c.day === dayOf(nowMs) && c.n >= CLAIMS_PER_DAY) t = Math.max(t, nextMidnight(nowMs))
    return t
  }

  // 现在能领几份。stock：攒了几份；left：今天还能领几份；n：两个里少的那个。没领过的当攒满了。
  // from：从什么时候开始攒的，攒满以后多等的时间不算；领走 n 份就往后挪 n 小时，不满一小时的零头、今天领不下的都留着
  function claimable(s, nowMs) {
    const c = s.claims, full = CLAIM_STOCK * CLAIM_GAP
    const from = c.last ? Math.max(c.last, nowMs - full) : nowMs - full
    const today = c.day === dayOf(nowMs) ? c.n : 0
    const stock = Math.max(0, Math.floor((nowMs - from) / CLAIM_GAP)), left = Math.max(0, CLAIMS_PER_DAY - today)
    return { n: Math.min(stock, left), stock, left, from, today }
  }

  // 把攒的都领走；还不能领返回 null
  function claim(s, nowMs) {
    const { n, from, today } = claimable(s, nowMs)
    if (!n) return null
    return { ...s, packs: { ...s.packs, got: s.packs.got + n * CLAIM_PACKS }, claims: { day: dayOf(nowMs), n: today + n, last: from + n * CLAIM_GAP } }
  }

  function setOf(s, set) { return own(s.sets, set) || { owned: {} } }
  function dustOf(s) { return Math.max(0, s.dust.got + (s.gift || 0) - s.dust.used) }

  // 送见面礼；送过了返回 null
  function giveGift(s) { return s.gift ? null : { ...s, gift: GIFT } }

  // 一包多少星屑：综合包 100、角色包 300
  function priceOf(kind) { return kind === 'all' ? Rules.PACK_PRICE.all : Rules.PACK_PRICE.pet }

  // 买：卡池里没有的包不卖，星屑不够不能买
  function canBuy(s, list, kind) {
    return Rules.pool(list, kind).length > 0 && dustOf(s) >= priceOf(kind)
  }

  // 买一包存着，不开；买不了返回 null
  function buy(s, list, kind) {
    if (!canBuy(s, list, kind)) return null
    const dust = { ...s.dust, used: s.dust.used + priceOf(kind) }
    if (kind === 'all') return { ...s, dust, packs: { ...s.packs, got: s.packs.got + 1 } }
    const old = own(s.petPacks, kind) || { got: 0, used: 0 }
    return { ...s, dust, petPacks: { ...s.petPacks, [kind]: { ...old, got: old.got + 1 } } }
  }

  // 能不能开：手上有这种包，这一弹的卡池里也有（存档里留着这一弹没有的角色的包，不丢，也开不了）
  function canOpen(s, list, kind) {
    return Rules.pool(list, kind).length > 0 && packsLeft(s, kind) >= 1
  }

  // 现在能开的每一包一项，综合包在前，专包照 Rules.packKinds 的顺序
  function openList(s, list) {
    const out = []
    for (const kind of Rules.packKinds(list)) if (canOpen(s, list, kind)) for (let i = packsLeft(s, kind); i > 0; i--) out.push(kind)
    return out
  }

  // 开一包（只扣包，不扣星屑）。按 drawPack 的顺序记：
  // 之前没有的算新卡，有了的换星屑（一包里两张一样的，第二张算重复）。开不了返回 null
  function open(s, set, list, kind, rng) {
    if (!canOpen(s, list, kind)) return null
    const tierOf = Object.fromEntries(list.map(c => [c.key, c.tier]))
    const before = setOf(s, set)
    const owned = { ...before.owned }
    let dustGot = s.dust.got
    const drawn = Rules.drawPack(Rules.pool(list, kind), rng, Rules.packSize(kind)).map(key => {
      const tier = own(tierOf, key), isNew = !own(owned, key)
      const dust = isNew ? 0 : Rules.DUST_GET[tier]
      owned[key] = (own(owned, key) || 0) + 1
      dustGot += dust
      return { key, tier, isNew, dust }
    })
    const state = { ...s, dust: { ...s.dust, got: dustGot }, sets: { ...s.sets, [set]: { ...before, owned } } }
    if (kind === 'all') state.packs = { ...s.packs, used: s.packs.used + 1 }
    else { const old = own(s.petPacks, kind) || { got: 0, used: 0 }; state.petPacks = { ...s.petPacks, [kind]: { ...old, used: old.used + 1 } } }
    return { state, drawn }
  }

  // 只数这一弹 cards.json 里的卡：存档里有、卡单里删了的不算
  function progress(s, set, list) {
    const owned = setOf(s, set).owned
    return { have: list.filter(c => own(owned, c.key) > 0).length, total: list.length }
  }

  // ---- 合并（localStorage 和外壳的 cards.json）----

  const count = n => (Number.isInteger(n) && n >= 0 ? n : 0)
  const isObj = x => x !== null && typeof x === 'object' && !Array.isArray(x)

  // 坏的部分当没有：数字不是非负整数当 0、张数不是正整数丢掉、日期格式不对当 null、清洗完什么都没有的弹丢掉
  function cleanClaims(c) {
    if (!isObj(c)) return { day: null, n: 0, last: 0 }
    const day = typeof c.day === 'string' && DAY_RE.test(c.day) ? c.day : null
    return { day, n: day ? count(c.n) : 0, last: count(c.last) }
  }

  // 专包：只认对象自己的键，跳过 __proto__；两个数都是 0 的丢掉
  function cleanPetPacks(raw) {
    const out = {}
    for (const [kind, p] of Object.entries(isObj(raw) ? raw : {})) {
      if (kind === '__proto__' || !isObj(p)) continue
      const q = { got: count(p.got), used: count(p.used) }
      if (q.got || q.used) out[kind] = q
    }
    return out
  }

  function cleanBonus(b) {
    const pets = {}
    for (const [pet, n] of Object.entries(isObj(b) && isObj(b.pets) ? b.pets : {})) if (pet !== '__proto__' && count(n)) pets[pet] = n
    return { all: isObj(b) ? count(b.all) : 0, pets }
  }

  function clean(x) {
    if (!isObj(x)) return null
    const packs = isObj(x.packs) ? x.packs : {}
    const sets = {}
    // 老存档的星屑在每一弹里：没有 dust 就把各弹的加在一起；有了 dust（新存档）只认它
    let oldGot = 0, oldUsed = 0
    for (const [name, raw] of Object.entries(isObj(x.sets) ? x.sets : {})) {
      if (!isObj(raw) || name === '__proto__') continue
      oldGot += count(raw.dustGot)
      oldUsed += count(raw.dustUsed)
      const owned = {}
      for (const [k, n] of Object.entries(isObj(raw.owned) ? raw.owned : {})) if (Number.isInteger(n) && n > 0 && k !== '__proto__') owned[k] = n
      if (Object.keys(owned).length) sets[name] = { owned }
    }
    const dust = isObj(x.dust) ? { got: count(x.dust.got), used: count(x.dust.used) } : { got: oldGot, used: oldUsed }
    return {
      v: 1,
      packs: { got: count(packs.got), used: count(packs.used) },
      petPacks: cleanPetPacks(x.petPacks),
      dust,
      gift: count(x.gift),
      bonus: cleanBonus(x.bonus),
      claims: cleanClaims(x.claims),
      sets,
    }
  }

  // 两份存档：数字都取多的、卡按卡号取多的；两边都坏返回 null
  function merge(a, b) {
    const x = clean(a), y = clean(b)
    if (!x || !y) return x || y
    const sets = {}
    for (const name of new Set([...Object.keys(x.sets), ...Object.keys(y.sets)])) {
      const p = own(x.sets, name) || { owned: {} }, q = own(y.sets, name) || { owned: {} }
      const owned = { ...p.owned }
      for (const [k, n] of Object.entries(q.owned)) owned[k] = Math.max(own(owned, k) || 0, n)
      sets[name] = { owned }
    }
    const petPacks = {}
    for (const kind of new Set([...Object.keys(x.petPacks), ...Object.keys(y.petPacks)])) {
      const p = own(x.petPacks, kind) || { got: 0, used: 0 }, q = own(y.petPacks, kind) || { got: 0, used: 0 }
      petPacks[kind] = { got: Math.max(p.got, q.got), used: Math.max(p.used, q.used) }
    }
    const bonus = (takeBonus(x, y.bonus) || { state: x }).state.bonus
    // 领包记录：取晚的那天；同一天领的份数取多的。从什么时候开始攒取晚的
    const p = x.claims, q = y.claims
    const day = !p.day ? q.day : !q.day ? p.day : (p.day > q.day ? p.day : q.day)
    const n = Math.max(p.day === day ? p.n : 0, q.day === day ? q.n : 0)
    const claims = { day, n, last: Math.max(p.last, q.last) }
    return { v: 1, packs: { got: Math.max(x.packs.got, y.packs.got), used: Math.max(x.packs.used, y.packs.used) }, petPacks,
      dust: { got: Math.max(x.dust.got, y.dust.got), used: Math.max(x.dust.used, y.dust.used) }, gift: Math.max(x.gift, y.gift), bonus, claims, sets }
  }

  const api = { CLAIM_PACKS, CLAIMS_PER_DAY, CLAIM_STOCK, CLAIM_GAP, GIFT, empty, giveGift, dayOf, packsLeft, takeBonus, nextClaimAt, claimable, claim, priceOf, canBuy, buy, canOpen, openList, open, dustOf, progress, merge }
  root.CardsStore = api
  if (typeof module !== 'undefined') module.exports = api
})(typeof window !== 'undefined' ? window : globalThis)
