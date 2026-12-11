// 卡册的存档：领免费的综合包、开包、重复卡换星屑、星屑买包、和外壳备份合并。
// 纯函数，都不改传进来的对象。只由卡册页面调用并存进 localStorage（crosspet-cards），外壳另存一份 cards.json。
// 会花掉的东西（包、星屑）存「累计得到」「累计用掉」两个数，余额现算：两份存档合并时各取多的，花掉的不会退回来。
// 设计：docs/superpowers/specs/2026-12-10-抽卡-design.md
//
// 存档：{ v: 1, packs: { got, used }, claims: { day: 'YYYY-MM-DD' | null, n: 这天领了几次, last: 上次领的时间(ms) },
//         sets: { [弹]: { owned: { [卡号]: 张数 }, dustGot, dustUsed } } }
;(function (root) {
  const Rules = root.CardsRules || (typeof require === 'function' ? require('./cards-rules.js') : null)
  // 领包：隔 3 小时能领一次、一次 3 包，一天最多 4 次（12 包）；没领的不往后攒（2026-12-11 loki 定一天最多 12 包）
  const CLAIM_PACKS = 3
  const CLAIMS_PER_DAY = 4
  const CLAIM_GAP = 3 * 3_600_000
  const DAY_RE = /^\d{4}-\d{2}-\d{2}$/
  // 弹名、卡号来自存档和弹包，可能叫 toString、constructor：只认对象自己的键，不然会读到原型上的函数
  const own = (o, k) => (Object.hasOwn(o, k) ? o[k] : undefined)

  function empty() { return { v: 1, packs: { got: 0, used: 0 }, claims: { day: null, n: 0, last: 0 }, sets: {} } }

  const pad = n => String(n).padStart(2, '0')
  // 本机时区的日历日
  function dayOf(ms) { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }
  function nextMidnight(ms) { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime() }

  function packsLeft(s) { return Math.max(0, s.packs.got - s.packs.used) }

  // 下一次能领的时间（不大于 nowMs 就是现在能领）：离上次满 3 小时；今天领满 4 次就等到明天零点。
  // 系统时间往回调（now 比上次领的还早）也得等到上次领的时间 + 3 小时，多领不到
  function nextClaimAt(s, nowMs) {
    const c = s.claims
    let t = c.last ? c.last + CLAIM_GAP : 0
    if (c.day === dayOf(nowMs) && c.n >= CLAIMS_PER_DAY) t = Math.max(t, nextMidnight(nowMs))
    return t
  }

  // 领一次：给 CLAIM_PACKS 包；还不能领返回 null
  function claim(s, nowMs) {
    if (nextClaimAt(s, nowMs) > nowMs) return null
    const today = dayOf(nowMs)
    const n = s.claims.day === today ? s.claims.n + 1 : 1
    return { ...s, packs: { ...s.packs, got: s.packs.got + CLAIM_PACKS }, claims: { day: today, n, last: nowMs } }
  }

  function setOf(s, set) { return own(s.sets, set) || { owned: {}, dustGot: 0, dustUsed: 0 } }
  function dustOf(s, set) { const x = setOf(s, set); return Math.max(0, x.dustGot - x.dustUsed) }

  // 这包怎么付：综合包先用免费的包，没有了再用星屑；角色包只能用星屑。付不起返回 null
  function payment(s, set, kind) {
    if (kind === 'all' && packsLeft(s) >= 1) return 'free'
    const price = kind === 'all' ? Rules.PACK_PRICE.all : Rules.PACK_PRICE.pet
    return dustOf(s, set) >= price ? price : null
  }

  // 能不能开这种包（卡池空的不能开）
  function canOpen(s, set, list, kind) {
    return Rules.pool(list, kind).length > 0 && payment(s, set, kind) !== null
  }

  // 开一包（综合包 / 角色包，付法见 payment）。按 drawPack 的顺序记：
  // 之前没有的算新卡，有了的换星屑（一包里两张一样的，第二张算重复）。开不了返回 null
  function open(s, set, list, kind, rng) {
    if (!canOpen(s, set, list, kind)) return null
    const pay = payment(s, set, kind)
    const tierOf = Object.fromEntries(list.map(c => [c.key, c.tier]))
    const before = setOf(s, set)
    const owned = { ...before.owned }
    let dustGot = before.dustGot
    const drawn = Rules.drawPack(Rules.pool(list, kind), rng, Rules.packSize(kind)).map(key => {
      const tier = own(tierOf, key), isNew = !own(owned, key)
      const dust = isNew ? 0 : Rules.DUST_GET[tier]
      owned[key] = (own(owned, key) || 0) + 1
      dustGot += dust
      return { key, tier, isNew, dust }
    })
    const after = { ...before, owned, dustGot, dustUsed: before.dustUsed + (pay === 'free' ? 0 : pay) }
    const state = { ...s, packs: { ...s.packs, used: s.packs.used + (pay === 'free' ? 1 : 0) }, sets: { ...s.sets, [set]: after } }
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

  function clean(x) {
    if (!isObj(x)) return null
    const packs = isObj(x.packs) ? x.packs : {}
    const sets = {}
    for (const [name, raw] of Object.entries(isObj(x.sets) ? x.sets : {})) {
      if (!isObj(raw) || name === '__proto__') continue
      const owned = {}
      for (const [k, n] of Object.entries(isObj(raw.owned) ? raw.owned : {})) if (Number.isInteger(n) && n > 0 && k !== '__proto__') owned[k] = n
      const set = { owned, dustGot: count(raw.dustGot), dustUsed: count(raw.dustUsed) }
      if (Object.keys(owned).length || set.dustGot || set.dustUsed) sets[name] = set
    }
    return {
      v: 1,
      packs: { got: count(packs.got), used: count(packs.used) },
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
      const p = own(x.sets, name) || { owned: {}, dustGot: 0, dustUsed: 0 }, q = own(y.sets, name) || { owned: {}, dustGot: 0, dustUsed: 0 }
      const owned = { ...p.owned }
      for (const [k, n] of Object.entries(q.owned)) owned[k] = Math.max(own(owned, k) || 0, n)
      sets[name] = { owned, dustGot: Math.max(p.dustGot, q.dustGot), dustUsed: Math.max(p.dustUsed, q.dustUsed) }
    }
    // 领包记录：取晚的那天；同一天领的次数取多的。上次领的时间取晚的
    const p = x.claims, q = y.claims
    const day = !p.day ? q.day : !q.day ? p.day : (p.day > q.day ? p.day : q.day)
    const n = Math.max(p.day === day ? p.n : 0, q.day === day ? q.n : 0)
    const claims = { day, n, last: Math.max(p.last, q.last) }
    return { v: 1, packs: { got: Math.max(x.packs.got, y.packs.got), used: Math.max(x.packs.used, y.packs.used) }, claims, sets }
  }

  const api = { CLAIM_PACKS, CLAIMS_PER_DAY, CLAIM_GAP, empty, dayOf, packsLeft, nextClaimAt, claim, canOpen, open, dustOf, progress, merge }
  root.CardsStore = api
  if (typeof module !== 'undefined') module.exports = api
})(typeof window !== 'undefined' ? window : globalThis)
