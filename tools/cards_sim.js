#!/usr/bin/env node
// 卡册集齐模拟：用 app/web/cards-rules.js 的暂定数值，看一弹要多少天集齐，给 loki 定数值用。
// 模拟玩家的玩法见 playOne。
// 用法：node tools/cards_sim.js build/卡册/CP-01/cards.json [人数]
const Rules = require('../app/web/cards-rules.js')
const Store = require('../app/web/cards-store.js')

const MAX_DAYS = 365
const SET = 'SIM'

// 和测试里一样的 mulberry32：同一个种子结果一样
function mulberry32(s) {
  return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
}

// 一个玩家集齐要几天（到 MAX_DAYS 还没齐按 MAX_DAYS 算）。
// 每天：从 8 点起隔 CLAIM_GAP 领一次，领到 CLAIMS_PER_DAY 份为止，每次有包就开；没包了、星屑够就买一个综合包（比角色包每张便宜）接着开
function playOne(list, rng) {
  let s = Store.giveGift(Store.empty())
  const start = new Date(2027, 0, 1).getTime()
  for (let day = 1; day <= MAX_DAYS; day++) {
    for (let k = 0; k < Store.CLAIMS_PER_DAY; k++) {
      const next = Store.claim(s, start + (day - 1) * 86_400_000 + 8 * 3_600_000 + k * Store.CLAIM_GAP)
      if (next) s = next
      for (;;) {
        if (Store.canOpen(s, list, 'all')) s = Store.open(s, SET, list, 'all', rng).state
        else if (Store.canBuy(s, list, 'all')) s = Store.buy(s, list, 'all')
        else break
      }
    }
    const p = Store.progress(s, SET, list)
    if (p.have === p.total) return day
  }
  return MAX_DAYS
}

function simulate(list, { players, seed }) {
  const days = []
  for (let i = 0; i < players; i++) days.push(playOne(list, mulberry32(seed * 100003 + i)))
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
  console.log(`${list.length} 张，每天最多 ${Store.CLAIM_PACKS * Store.CLAIMS_PER_DAY} 包、综合包 ${Rules.PACK_PRICE.all} 星屑：p50 ${r.p50} 天，p90 ${r.p90} 天`)
}
