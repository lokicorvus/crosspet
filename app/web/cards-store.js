// 卡册的存档：每天领包、开包、重复卡换星屑、星屑换卡、和外壳备份合并。
// 纯函数，都不改传进来的对象。只由卡册页面调用并存进 localStorage（crosspet-cards），外壳另存一份 cards.json。
// 会花掉的东西（包、星屑）存「累计得到」「累计用掉」两个数，余额现算：两份存档合并时各取多的，花掉的不会退回来。
// 设计：docs/superpowers/specs/2026-12-10-抽卡-design.md
//
// 存档：{ v: 1, packs: { got, used }, lastDay: 'YYYY-MM-DD' | null,
//         sets: { [弹]: { owned: { [卡号]: 张数 }, dustGot, dustUsed } } }
;(function (root) {
  const Rules = root.CardsRules || (typeof require === 'function' ? require('./cards-rules.js') : null)
  const DAILY = 3    // 每天给几包（暂定，loki 定）
  const CAP = 21     // 没开的包最多攒到几包：很久没打开也不会一下子给几百包
  const DAY_RE = /^\d{4}-\d{2}-\d{2}$/
  // 弹名、卡号来自存档和弹包，可能叫 toString、constructor：只认对象自己的键，不然会读到原型上的函数
  const own = (o, k) => (Object.hasOwn(o, k) ? o[k] : undefined)

  function empty() { return { v: 1, packs: { got: 0, used: 0 }, lastDay: null, sets: {} } }

  const pad = n => String(n).padStart(2, '0')
  // 本机时区的日历日
  function dayOf(ms) { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }
  // 两个日历日差几天：按 UTC 的零点算，不受夏令时那一小时影响
  function daysBetween(a, b) {
    const t = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d) }
    return Math.round((t(b) - t(a)) / 86_400_000)
  }

  function packsLeft(s) { return Math.max(0, s.packs.got - s.packs.used) }

  // 今天还没领就给包。系统时间往回调（今天不晚于上次领的那天）什么都不给，也不把 lastDay 改小
  function grant(s, nowMs) {
    const today = dayOf(nowMs)
    let add
    if (!s.lastDay) add = DAILY
    else {
      const days = daysBetween(s.lastDay, today)
      if (days <= 0) return s
      add = Math.max(0, Math.min(days * DAILY, CAP - packsLeft(s)))
    }
    return { ...s, packs: { ...s.packs, got: s.packs.got + add }, lastDay: today }
  }

  function setOf(s, set) { return own(s.sets, set) || { owned: {}, dustGot: 0, dustUsed: 0 } }
  function dustOf(s, set) { const x = setOf(s, set); return Math.max(0, x.dustGot - x.dustUsed) }

  // 开一包：用掉一包，按 drawPack 的顺序记；之前没有的算新卡，有了的换星屑（一包里两张一样的，第二张算重复）
  function open(s, set, list, kind, rng) {
    if (packsLeft(s) < 1) return null
    const cards = Rules.pool(list, kind)
    if (!cards.length) return null
    const tierOf = Object.fromEntries(list.map(c => [c.key, c.tier]))
    const before = setOf(s, set)
    const owned = { ...before.owned }
    let dustGot = before.dustGot
    const drawn = Rules.drawPack(cards, rng).map(key => {
      const tier = own(tierOf, key), isNew = !own(owned, key)
      const dust = isNew ? 0 : Rules.DUST_GET[tier]
      owned[key] = (own(owned, key) || 0) + 1
      dustGot += dust
      return { key, tier, isNew, dust }
    })
    const state = { ...s, packs: { ...s.packs, used: s.packs.used + 1 }, sets: { ...s.sets, [set]: { ...before, owned, dustGot } } }
    return { state, drawn }
  }

  // 星屑换一张没有的卡；卡号不在这一弹里、已经有了、星屑不够都返回 null
  function exchange(s, set, list, key) {
    const card = list.find(c => c.key === key)
    if (!card) return null
    const x = setOf(s, set), cost = Rules.DUST_COST[card.tier]
    if (own(x.owned, key) || dustOf(s, set) < cost) return null
    return { ...s, sets: { ...s.sets, [set]: { ...x, owned: { ...x.owned, [key]: 1 }, dustUsed: x.dustUsed + cost } } }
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
      lastDay: typeof x.lastDay === 'string' && DAY_RE.test(x.lastDay) ? x.lastDay : null,
      sets,
    }
  }

  // 两份存档：数字都取多的、卡按卡号取多的、上次领包日取晚的；两边都坏返回 null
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
    const lastDay = !x.lastDay ? y.lastDay : !y.lastDay ? x.lastDay : (x.lastDay > y.lastDay ? x.lastDay : y.lastDay)
    return { v: 1, packs: { got: Math.max(x.packs.got, y.packs.got), used: Math.max(x.packs.used, y.packs.used) }, lastDay, sets }
  }

  const api = { DAILY, CAP, empty, dayOf, packsLeft, grant, open, dustOf, exchange, progress, merge }
  root.CardsStore = api
  if (typeof module !== 'undefined') module.exports = api
})(typeof window !== 'undefined' ? window : globalThis)
