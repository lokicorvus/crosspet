#!/usr/bin/env node
// 卡册集齐模拟：用 app/web/cards-rules.js 的暂定数值，看一弹要多少天集齐，给 loki 定数值用。
// 每个模拟玩家：每天中午领包、把手上的包全开掉，再用星屑按换卡价从低到高把能换的缺卡换掉。
// 用法：node tools/cards_sim.js build/卡册/CP-01/cards.json [人数]
const Rules = require('../app/web/cards-rules.js')
const Store = require('../app/web/cards-store.js')

const MAX_DAYS = 365
const SET = 'SIM'

// 和测试里一样的 mulberry32：同一个种子结果一样
function mulberry32(s) {
  return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
}

// 一个玩家集齐要几天（到 MAX_DAYS 还没齐按 MAX_DAYS 算）
function playOne(list, kind, rng) {
  const byCost = [...list].sort((a, b) => Rules.DUST_COST[a.tier] - Rules.DUST_COST[b.tier])
  let s = Store.empty()
  const start = new Date(2027, 0, 1, 12).getTime()
  for (let day = 1; day <= MAX_DAYS; day++) {
    s = Store.grant(s, start + (day - 1) * 86_400_000)
    while (Store.packsLeft(s) > 0) {
      const r = Store.open(s, SET, list, kind, rng)
      if (!r) break
      s = r.state
    }
    for (const c of byCost) { const next = Store.exchange(s, SET, list, c.key); if (next) s = next }
    const p = Store.progress(s, SET, list)
    if (p.have === p.total) return day
  }
  return MAX_DAYS
}

function simulate(list, { players, seed, kind = 'all' }) {
  const days = []
  for (let i = 0; i < players; i++) days.push(playOne(list, kind, mulberry32(seed * 100003 + i)))
  days.sort((a, b) => a - b)
  const at = q => days[Math.max(0, Math.ceil(q * days.length) - 1)]
  return { p50: at(0.5), p90: at(0.9), days }
}

module.exports = { simulate }

if (require.main === module) {
  const [file, n] = process.argv.slice(2)
  if (!file) { console.error('用法：node tools/cards_sim.js <cards.json> [人数]'); process.exit(2) }
  const list = Rules.cardList(JSON.parse(require('fs').readFileSync(file, 'utf8')))
  const r = simulate(list, { players: Number(n) || 1000, seed: 1 })
  console.log(`${list.length} 张，每天 ${Store.DAILY} 包：p50 ${r.p50} 天，p90 ${r.p90} 天`)
}
