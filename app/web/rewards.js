// 干活送卡包的账：一起干活满 1 小时得一个综合包，和她第一次达成小成就得一个她的专包。
// 纯函数，都不改传进来的对象。账本放在小本子存档的 rewards 里，只由主桌宠页面写；
// 卡册页面只读，把累计数同步进自己的存档（cards-store.js 的 bonus）。
// 设计：docs/superpowers/specs/2026-12-19-干活送卡包-design.md
//
// 账本：{ work: { ms: 不满 1 小时的零头, got: 累计得到的综合包, day: 'YYYY-MM-DD' | null, n: 这天得了几个 },
//         pets: { [角色]: [成就编号…] } }
// 更新前就达成的成就记成 'old:编号'，不管几个一共算 1 个包；之后达成的记编号，一个算 1 个包。
;(function (root) {
  // 网页上 cards-rules.js 在后面才载入，用到时再取
  const rules = () => root.CardsRules || (typeof require === 'function' ? require('./cards-rules.js') : null)
  const PACK_MS = 3_600_000
  // 一轮最多算这么久：没正常结束的一轮会记成十几个小时
  const ROUND_CAP_MS = 1_800_000
  const WORK_PER_DAY = 3
  const OLD = 'old:'
  const DAY_RE = /^\d{4}-\d{2}-\d{2}$/

  const isObj = x => x !== null && typeof x === 'object' && !Array.isArray(x)
  const count = n => (Number.isInteger(n) && n >= 0 ? n : 0)
  const own = (o, k) => (Object.hasOwn(o, k) ? o[k] : undefined)
  const pad = n => String(n).padStart(2, '0')
  const dayOf = ms => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }

  function empty() { return { work: { ms: 0, got: 0, day: null, n: 0 }, pets: {} } }

  // 同一个成就既有 x 又有 old:x 时留 x；排好序，两个方向合并出来一样
  function tidy(ids) {
    const set = new Set(ids)
    return [...set].filter(id => !(id.startsWith(OLD) && set.has(id.slice(OLD.length)))).sort()
  }
  // 坏的部分当没有；整个不是账本返回 null
  function clean(x) {
    if (!isObj(x)) return null
    const w = isObj(x.work) ? x.work : {}
    const day = typeof w.day === 'string' && DAY_RE.test(w.day) ? w.day : null
    const pets = {}
    for (const [ch, ids] of Object.entries(isObj(x.pets) ? x.pets : {})) {
      if (ch === '__proto__' || !Array.isArray(ids)) continue
      const good = tidy(ids.filter(id => typeof id === 'string' && id))
      if (good.length) pets[ch] = good
    }
    return { work: { ms: Math.min(Number.isFinite(w.ms) && w.ms > 0 ? w.ms : 0, PACK_MS - 1), got: count(w.got), day, n: day ? count(w.n) : 0 }, pets }
  }

  const seen = (r, ch, id) => { const ids = own(r.pets, ch) || []; return ids.includes(id) || ids.includes(OLD + id) }
  const put = (r, ch, ids) => ({ ...r, pets: { ...r.pets, [ch]: tidy([...(own(r.pets, ch) || []), ...ids]) } })

  function addOld(r, ch, ids) {
    const fresh = ids.filter(id => !seen(r, ch, id))
    return fresh.length ? put(r, ch, fresh.map(id => OLD + id)) : r
  }
  // 第一次跑：小本子里已经达成的都算老的
  function settle(chars) {
    let r = empty()
    for (const [ch, rec] of Object.entries(isObj(chars) ? chars : {})) r = addOld(r, ch, Object.keys(rec?.milestones || {}))
    return r
  }
  function grant(r, ch, id) {
    return seen(r, ch, id) ? { rewards: r, packs: 0 } : { rewards: put(r, ch, [id]), packs: 1 }
  }

  // 干完一轮。一轮封顶半小时、零头不到 1 小时，所以一次最多得 1 个；当天拿满以后零头清掉，再干的不算
  function addWork(r, startMs, endMs) {
    const day = dayOf(endMs), n = r.work.day === day ? r.work.n : 0
    const add = Math.min(ROUND_CAP_MS, Math.max(0, endMs - startMs))
    if (!add || n >= WORK_PER_DAY) return { rewards: r, packs: 0 }
    const ms = r.work.ms + add
    if (ms < PACK_MS) return { rewards: { ...r, work: { ...r.work, ms, day, n } }, packs: 0 }
    const full = n + 1 >= WORK_PER_DAY
    return { rewards: { ...r, work: { ms: full ? 0 : ms - PACK_MS, got: r.work.got + 1, day, n: n + 1 } }, packs: 1 }
  }

  // 两份账本：成就取并集；干活取得到多的那份，一样多依次比零头、日期、当天几个
  function merge(a, b) {
    const x = clean(a), y = clean(b)
    if (!x || !y) return x || y || undefined
    const key = w => [w.got, w.ms, w.day || '', w.n], p = key(x.work), q = key(y.work)
    const i = p.findIndex((v, k) => v !== q[k])
    let r = { work: i < 0 || p[i] > q[i] ? x.work : y.work, pets: {} }
    for (const ch of [...new Set([...Object.keys(x.pets), ...Object.keys(y.pets)])].sort()) r = put(r, ch, [...(own(x.pets, ch) || []), ...(own(y.pets, ch) || [])])
    return r
  }

  // 一共挣到多少：没有专包的角色（自定义的）算综合包
  function totals(r) {
    const x = clean(r) || empty(), pets = {}
    let all = x.work.got
    for (const [ch, ids] of Object.entries(x.pets)) {
      const fresh = ids.filter(id => !id.startsWith(OLD)).length
      const n = fresh + (fresh < ids.length ? 1 : 0)
      if (rules().PETS.includes(ch)) pets[ch] = n
      else all += n
    }
    return { all, pets }
  }

  const api = { PACK_MS, ROUND_CAP_MS, WORK_PER_DAY, empty, settle, addOld, grant, addWork, merge, totals }
  root.Rewards = api
  if (typeof module !== 'undefined') module.exports = api
})(typeof window !== 'undefined' ? window : globalThis)
