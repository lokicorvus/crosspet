// 卡册的规则：一弹有哪些卡、角色专包的卡池、开一包抽到什么、星屑和包价。
// 纯函数，不碰存档（存档在 cards-store.js）。随机数由调用方传进来（rng() 返回 [0,1)），测试用固定种子。
// 设计：docs/superpowers/specs/2026-12-10-抽卡-design.md
;(function (root) {
  const TIERS = ['N', 'R', 'SR', 'SSR', 'UR', 'LR']   // LR 是群像卡；皮肤大人卡（隐藏卡）算 UR（2026-12-11 loki 定）
  // ↓ 数值是暂定的：等集齐模拟（tools/cards_sim.js）的结果 loki 定。改数只改这一处
  const RATES = { N: 52, R: 27, SR: 15, SSR: 4.5, UR: 1.4, LR: 0.1 }   // 每格的概率（百分数）
  const DUST_GET = { N: 2, R: 10, SR: 30, SSR: 100, UR: 300, LR: 1200 } // 抽到重复卡给多少星屑
  const PACK_PRICE = { all: 100, pet: 300 }   // 星屑买一包：综合包 100、角色包 300（综合包也能免费领）
  // ↑
  // 星屑只能买包，不能直接换卡；也没有新卡保底，每包纯靠运气（2026-12-11 loki 定）。集齐的节奏靠一天能领几次包。
  // 一包重复卡给的星屑要远少于包价，不然买包、开包、再买停不下来
  const PACK_SIZE = { all: 3, pet: 5 }   // 综合包 3 张，角色包 5 张
  const LAST_SLOT_MIN = 'R'   // 每包最后一张保底这一档以上（两种包一样）：抽到 N 换成 R，不抬高更高的档
  const PETS = ['claude', 'deepseek', 'doubao', 'gemini', 'glm', 'gpt', 'grok', 'kimi', 'minimax', 'qwen']

  // 'deepseek-knit' → 'deepseek'：皮肤算本人；彩蛋（egg-…）和不认识的不算任何人
  function basePet(id) {
    const base = String(id || '').split('-')[0]
    return PETS.includes(base) ? base : null
  }

  function petsOf(roles) {
    const out = []
    for (const r of roles) { const p = basePet(r); if (p && !out.includes(p)) out.push(p) }
    return out
  }

  // 弹包的 cards.json → [{ key, tier, pets }]：主线卡在前，N 卡在后
  function cardList(bundle) {
    const main = (bundle && bundle['卡']) || [], n = (bundle && bundle['N卡']) || []
    // 不认识的档位整张不要：新一弹不用发版本就能上，旧版程序可能遇到新档位，没有概率和星屑数会把星屑算坏
    return [
      ...main.map(c => ({ key: c['卡号'], tier: c['稀有度'], pets: petsOf(Array.isArray(c['角色']) ? c['角色'] : []) })),
      ...n.map(c => ({ key: c['卡号'], tier: 'N', pets: petsOf([c['角色']]) })),
    ].filter(c => TIERS.includes(c.tier) && typeof c.key === 'string')
  }

  // 商店里能买的包：综合包在前，后面是这一弹里有她的卡的角色专包
  function packKinds(list) {
    return ['all', ...PETS.filter(p => list.some(c => c.pets.includes(p)))]
  }

  // 'all' 是整弹；否则是带她的卡（皮肤、双人、群像都算，彩蛋不算）
  function pool(list, kind) {
    return kind === 'all' ? list : list.filter(c => c.pets.includes(kind))
  }

  // minTier 是保底：照常抽，抽到更低的就补成 minTier 这一档，SSR 以上的概率不跟着变（2026-12-19 loki 定）
  function rollTier(rng, minTier) {
    const total = TIERS.reduce((n, t) => n + RATES[t], 0)
    let x = rng() * total, i = TIERS.findIndex(t => (x -= RATES[t]) < 0)
    if (i < 0) i = TIERS.length - 1   // 浮点误差落到最后
    return TIERS[Math.max(i, minTier ? TIERS.indexOf(minTier) : 0)]
  }

  function packSize(kind) { return kind === 'all' ? PACK_SIZE.all : PACK_SIZE.pet }

  // 这一档卡池里没有：往下一档一档找，下面都没有再往上找
  function pickIn(byTier, tier, rng) {
    const i = TIERS.indexOf(tier)
    const order = [...TIERS.slice(0, i + 1).reverse(), ...TIERS.slice(i + 1)]
    for (const t of order) {
      const cards = byTier[t]
      if (cards && cards.length) return cards[Math.min(cards.length - 1, Math.floor(rng() * cards.length))].key
    }
    return null
  }

  // 开一包 size 张：前几格随便抽，最后一格保底 LAST_SLOT_MIN 以上；返回卡号（卡池空返回 []）
  function drawPack(cards, rng, size = PACK_SIZE.all) {
    if (!cards || !cards.length) return []
    const byTier = {}
    for (const c of cards) (byTier[c.tier] = byTier[c.tier] || []).push(c)
    const keys = []
    for (let i = 0; i < size; i++) keys.push(pickIn(byTier, rollTier(rng, i === size - 1 ? LAST_SLOT_MIN : null), rng))
    return keys
  }

  const api = { TIERS, RATES, DUST_GET, PACK_PRICE, PACK_SIZE, LAST_SLOT_MIN, PETS, basePet, cardList, packKinds, pool, packSize, rollTier, drawPack }
  root.CardsRules = api
  if (typeof module !== 'undefined') module.exports = api
})(typeof window !== 'undefined' ? window : globalThis)
