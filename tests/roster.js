// 上线的角色（不含彩蛋、皮肤），直接从 characters/ 读。测试里不要手写角色名单：
// 2026-12 发现名单写死在四个测试里，MiniMax 加进来以后一条都没查到她。
const fs = require('fs'), path = require('path')
const DIR = path.join(__dirname, '..', 'characters')
const BASES = fs.readdirSync(DIR).filter(id => {
  const f = path.join(DIR, id, 'character.json')
  if (!fs.existsSync(f)) return false
  const j = JSON.parse(fs.readFileSync(f, 'utf8'))
  return !j.egg && !j.skinOf
}).sort()
module.exports = { BASES, DIR }
