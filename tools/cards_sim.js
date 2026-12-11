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
// 每天：领综合包、全开掉；再用星屑买角色包，每次挑这一弹里缺卡最多的那个角色
function playOne(list, rng) {
  const pets = Rules.packKinds(list).filter(k => k !== 'all')
  let s = Store.empty()
  const start = new Date(2027, 0, 1, 12).getTime()
  for (let day = 1; day <= MAX_DAYS; day++) {
    s = Store.grant(s, start + (day - 1) * 86_400_000)
    while (Store.canOpen(s, SET, list, 'all')) s = Store.open(s, SET, list, 'all', rng).state
    for (;;) {
      const owned = (s.sets[SET] || { owned: {} }).owned
      let best = null, most = 0
      for (const p of pets) {
        const missing = Rules.pool(list, p).filter(c => !owned[c.key]).length
        if (missing > most) { most = missing; best = p }
      }
      if (!best || !Store.canOpen(s, SET, list, best)) break
      s = Store.open(s, SET, list, best, rng).state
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
  console.log(`${list.length} 张，每天 ${Store.DAILY} 包、角色包 ${Rules.PACK_PRICE} 星屑：p50 ${r.p50} 天，p90 ${r.p90} 天`)
}
