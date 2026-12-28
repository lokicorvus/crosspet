#!/usr/bin/env node
// 角色台词翻成英文（Gemini 翻）：
//   node tools/en_lines.js brief <id>   生成给 Gemini 的说明 docs/prompts/台词/英文/<id>-*-给Gemini.md
//   node tools/en_lines.js check <id>   检查交回的 docs/prompts/台词/英文/<id>-*.json
//   node tools/en_lines.js build        把 英文/ 里所有 JSON 合成 app/web/en-lines.js（改了译文就跑一次）
//   node tools/en_lines.js brief-extra <id>   新角色上线后，别人那几份里多出来的、和她有关的句子（她和别人的对话、留言、她的彩蛋），
//                                             出一份 <id>-补译-给Gemini.md；交回的存成 <id>-补译.json
//   node tools/en_lines.js merge-extra <id>   把 <id>-补译.json 分进各自那份（claude-小本子.json 这些），再跑 check、build
// 中文从 character.json 和 app/web 里取：她自己说的话、她和每个角色的桌面对话、小本子里的留言。
// <id> 是角色、性格不一样的皮肤（口吻表里那几套），egg（所有彩蛋角色），或 common（不属于哪个角色的：没有专属台词时用的那套、桌宠自己拼的几句）
const fs = require('fs'), path = require('path')
const ROOT = path.join(__dirname, '..'), DIR = path.join(ROOT, 'docs/prompts/台词'), OUT = path.join(DIR, '英文')
const read = f => fs.readFileSync(f, 'utf8')
const web = f => require(path.join(ROOT, 'app/web', f + '.js'))
const HAN = /[㐀-鿿]/
const voices = () => Object.fromEntries(read(path.join(DIR, '口吻表.md')).split('\n').map(l => l.split('|').map(s => s.trim())).filter(c => /^[A-Z]$/.test(c[2] || '')).map(c => [c[1], { letter: c[2], name: c[3], voice: c[4] }]))
const flat = v => typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(flat) : v && typeof v === 'object' ? Object.values(v).flatMap(flat) : []

// 一句只翻一次：按这个顺序，前面的角色翻过的（她们之间的对话、通用的话）后面不再出
const moods = () => Object.fromEntries(read(path.join(DIR, '口吻表.md')).split('## 性格不一样的皮肤')[1].split('\n').map(l => l.split('|').map(s => s.trim())).filter(c => /^[a-z]+-[a-z]+$/.test(c[1] || '')).map(c => [c[1], { name: c[2], voice: c[3] }]))
const ORDER = ['claude', 'deepseek', 'gpt', 'gemini', 'glm', 'grok', 'qwen', 'kimi', 'doubao', 'minimax', 'hunyuan', ...Object.keys(moods()), 'egg', 'common']
function parts(id) {
  const seen = new Set()
  for (const x of ORDER.includes(id) ? ORDER.slice(0, ORDER.indexOf(id)) : ORDER) collect(x, seen)
  return collect(id, seen)
}

function eggs(seen) {
  const STEP = { pop: '溜进来', pretend: '装样子', caught: '被发现', bye: '被发现后走', escape: '得手走人' }, groups = []
  for (const d of fs.readdirSync(path.join(ROOT, 'characters')).filter(d => d.startsWith('egg-')).sort()) for (const [k, v] of Object.entries(JSON.parse(read(path.join(ROOT, 'characters', d, 'character.json'))).lines || {}))
    groups.push({ title: `${d} · ${k}：${STEP[k] || k}`, max: 60, list: v.filter(s => HAN.test(s) && !seen.has(s) && seen.add(s)) })
  return { c: { name: '彩蛋角色' }, V: { egg: { letter: '', name: '彩蛋角色', voice: '每段不一样，看下面的表' } }, others: [], tight: new Set(), files: [['台词', groups.filter(g => g.list.length)]] }
}

// 不属于哪个角色的：小本子里没有专属批注、留言时用的那套（'*'），和桌宠页面、外壳里拼着名字说的几句。
// 界面词典 en.js 里有的（更新、出错这类提示）不算台词，不收
function common(seen) {
  const EN = JSON.parse(read(path.join(ROOT, 'app/web/en.js')).split('\n').slice(1).join('\n'))
  const NL = web('notebook-lines'), NF = web('notebook-friends'), NT = web('notebook-themes')
  const group = (title, max, list) => ({ title, max, list: list.filter(s => typeof s === 'string' && HAN.test(s) && !(s in EN) && !seen.has(s) && seen.add(s)) })
  const said = []
  for (const f of ['app/web/index.html', ...fs.readdirSync(path.join(ROOT, 'app/mac')).filter(f => f.endsWith('.swift')).map(f => 'app/mac/' + f)]) {
    const s = read(path.join(ROOT, f))
    for (const m of s.matchAll(/\b(?:say|farewell)\(\s*(?:`([^`]*)`|'([^']*)')/g)) said.push((m[1] ?? m[2]).replace(/\$\{[^}]*\bname\}/g, '{name}'))
    for (const m of s.matchAll(/`([^`$]*\$\{[\w.()]+\.name\}[^`$]*)`/g)) if (HAN.test(m[1])) said.push(m[1].replace(/\$\{[^}]*\bname\}/g, '{name}'))   // say(c.greeting || `${c.name} 在这儿～`) 这种
  }
  const signs = NT.IDS.map(id => NT.themeFor(id).sign).filter(Boolean)
  const groups = [
    group('桌宠自己说的几句，{name} 是她的名字', 45, said.filter(s => !/\$\{/.test(s))),
    group('小本子：手写批注', 18, flat(NL.NOTES['*'])),
    group('小本子：落款', 28, flat(NL.SIGNS['*'])),
    group('小本子：角色没挑出落款时的默认落款（带名字的是那个角色的）', 28, signs),
    group('朋友留言：刚认识、慢慢熟了', 70, flat(NF.GREET['*'])),
    group('朋友留言：带数字', 70, flat(NF.DATA_MSG['*'])),
    group('路过别人的本子', 40, flat(NF.CAMEO['*'])),
  ]
  return { c: { name: '通用台词' }, V: { common: { letter: '', name: '通用台词', voice: '不是哪一个角色的，谁说都得像，看下面的说明' } }, others: [], tight: new Set(), files: [['台词', groups.filter(g => g.list.length)]] }
}

function collect(id, seen) {
  if (id === 'egg') return eggs(seen)
  if (id === 'common') return common(seen)
  const c = JSON.parse(read(path.join(ROOT, 'characters', id, 'character.json')))
  const V = voices(), M = moods(), base = M[id] ? c.skinOf : id, others = Object.keys(V).filter(x => x !== base)
  if (M[id]) c.name = M[id].name
  for (const s in M) V[s] = { ...M[s], letter: V[s.split('-')[0]].letter }   // 皮肤用原角色的字母
  const PC = web('pair-chat'), T = web('pet-talk'), NL = web('notebook-lines'), NF = web('notebook-friends'), NE = web('notebook-events'), NB = web('notebook')
  const local = Function('return ' + read(path.join(ROOT, 'app/web/index.html')).match(/const LOCAL_LINES = (\{[\s\S]*?\n\})/)[1])()
  const hint = {}
  for (const m of read(path.join(DIR, '模板/台词.md')).matchAll(/^\| (\w+) \| (.+?) \|$/gm)) hint[m[1]] = m[2].replace(/（\d 句）/, '')
  const tight = new Set(flat(web('notebook-lines').NOTES[id]))   // 气泡和手写批注用同一句时，按批注的长度算
  const group = (title, max, list) => ({ title, max, list: list.filter(s => typeof s === 'string' && HAN.test(s) && !seen.has(s) && seen.add(s)) })
  const of = t => [t[id], t['*']]

  const own = [group('出场', 45, [c.greeting])]
  for (const [k, v] of Object.entries({ ...local, ...c.lines })) own.push(group(hint[k] ? `${k}：${hint[k]}` : k, /^reset[A-Z]/.test(k) ? 80 : 45, v))
  if (id === 'gpt') for (const [k, v] of Object.entries(web('codex-resets').LINES)) own.push(group(`${k}：通用说法`, 80, v))
  // 只换衣服、性格不变的皮肤跟她一起翻
  for (const d of fs.readdirSync(path.join(ROOT, 'characters'))) {
    const f = path.join(ROOT, 'characters', d, 'character.json')
    const s = fs.existsSync(f) && JSON.parse(read(f))
    if (!s || s.skinOf !== id || M[d]) continue
    own.push(group(`穿「${s.skinName}」：出场`, 45, [s.greeting]), group(`穿「${s.skinName}」：被夸、关系升级`, 45, [...flat(PC.OUTFITS[d]), ...flat(PC.LEVEL_LINES[d])]))
    for (const [k, v] of Object.entries(s.lines || {})) own.push(group(`穿「${s.skinName}」：${hint[k] || k}`, 45, v))
    if (NL.NOTES[d]) own.push(group(`穿「${s.skinName}」：小本子批注`, 18, flat(NL.NOTES[d])))
    if (NL.SIGNS[d]) own.push(group(`穿「${s.skinName}」：小本子落款`, 28, flat(NL.SIGNS[d])))
  }
  if (M[id]) own.push(group('刚换上这身衣服', 45, flat(PC.OUTFITS[id])))
  own.push(group('别人换了新衣服，她夸一句', 45, [PC.PRAISE[id]]), group('和别人关系升级时说', 45, flat(PC.LEVEL_LINES[id])))
  for (const [k, t] of Object.entries({ rounds: '今天谁干的活多', pats: '对方被摸头更多', together: '一起待了 h 小时', known: '认识 d 天' })) own.push(group(`和朋友比：${t}`, 45, flat(of(T.DATA[k]))), group(`朋友说「${t}」，她接话`, 45, flat(of(T.DATA_REPLY[k]))))
  for (const t of T.TOPICS) own.push(group(`几只一起聊天：${t.id}`, 45, ['open', 'follow', 'close'].flatMap(p => flat(of(t[p])))))
  const R = { done: '朋友干完一大轮活', redhot: '朋友被晃到气冒烟', jealous: '用户摸了朋友没摸她', sleep: '朋友睡着了', poke: '朋友被戳了', oops: '朋友出错了' }
  for (const k in R) own.push(group(`${R[k]}，她说`, 45, flat(of(T.REACT[k]))), group(`她自己遇上「${R[k]}」，回朋友`, 45, flat(of(T.REACT_BACK[k] || {}))))
  for (const k in T.REACT_PAIR) for (const p in T.REACT_PAIR[k]) if (p.startsWith(id + '>')) own.push(group(`${R[k]}（${p}）`, 45, T.REACT_PAIR[k][p]))
  own.push(group('小本子：手写批注', 18, flat(NL.NOTES[id])), group('小本子：落款', 28, flat(NL.SIGNS[id])), group('小本子：纪念日、成就时她说', 45, Object.values(NB.MILESTONES).map(m => m.line)))

  const say = ex => ex.filter(x => Array.isArray(x)).map(([w, s]) => `${V[w].letter}:${s}`).join('|')
  const talk = others.map(o => {
    const L = PC.LINES[[id, o].sort().join('+')]
    return L && group(`和 ${V[o].name} 在桌面上的对话（每句 45）`, 45, L.flat().map(say))
  }).filter(Boolean)
  if (M[id]) {
    for (const o of others) if (PC.SKIN_PAIRS[id]?.[o]) talk.push(group(`和 ${V[o].name} 在桌面上的对话（每句 45）`, 45, PC.SKIN_PAIRS[id][o].flat().map(say)))
    for (const k in PC.COMBOS) if (k.split('+').includes(id)) talk.push(group(`${k.split('+').map(x => V[x].name).join(' 和 ')} 在桌面上的对话（每句 45）`, 45, PC.COMBOS[k].flat().map(say)))
  }

  const note = [group('刚认识时的留言', 70, flat(NF.GREET[id])), group('留言里带数字', 70, flat(NF.DATA_MSG[id])), group('路过别人的本子', 40, flat(NF.CAMEO[id])), group('送小帮手', 70, flat(of(NE.GIFT_LINE)))]
  for (const k in NE.EVENT_MSG) note.push(group(`有事的日子：${k}`, 70, flat(of(NE.EVENT_MSG[k]))))
  for (const k in NE.EVENT_REPLY) note.push(group(`别人给她留言（${k}），她回`, 40, flat(of(NE.EVENT_REPLY[k]))))
  for (const [a, b] of others.flatMap(o => [[id, o], [o, id]])) {
    const list = Object.values(NF.MSG[a]?.[b] || {}).flat().map(m => say([...m.t, ...(m.r ? [[b, m.r]] : [])]))
    if (list.length) note.push(group(`${V[a].name} 写给 ${V[b].name} 的本子（每句 70）`, 70, list))
  }
  return { c, V, others, tight, files: [['台词', [...own, ...talk]], ['小本子', note]].map(([n, g]) => [n, g.filter(x => x.list.length)]) }
}

function brief(id) {
  const { c, V, others, files } = parts(id)
  fs.mkdirSync(OUT, { recursive: true })
  files.forEach(([name, groups], i) => {
    const used = others.filter(o => groups.some(g => g.list.some(s => new RegExp(`(^|\\|)${V[o].letter}:`).test(s))))
    const json = '{\n' + groups.map(g => `  ${JSON.stringify(g.title + (g.title.includes('每句') ? '' : `（每句 ${g.max}）`))}: {\n` + g.list.map(s => `    ${JSON.stringify(s)}: ""`).join(',\n') + '\n  }').join(',\n') + '\n}'
    const fill = { 名字: c.name, id, 第几份: `（${i + 1}/${files.length} ${name}）`, 存到: `docs/prompts/台词/英文/${id}-${name}.json`, 口吻: V[id].voice, 设定: read(path.join(DIR, '英文设定', id + '.md')).trim(), JSON: json,
      别人: used.length ? `\n对话里的其他人（字母 = 是谁）：${V[id].letter} = ${c.name}。\n\n` + used.map(o => `- ${V[o].letter} = ${V[o].name}：${V[o].voice}`).join('\n') + '\n\nGemini 的「喵」、GLM 的「嗯哼」这类口癖，换成英语里自然、统一的一种说法，别句句都加。' : '' }
    const out = path.join(OUT, `${id}-${name}-给Gemini.md`)
    fs.writeFileSync(out, read(path.join(DIR, '模板/英文台词.md')).replace(/\{\{(.+?)\}\}/g, (m, k) => { if (!(k in fill)) throw new Error('模板里有不认识的 ' + m); return fill[k] }))
    console.log(`${path.relative(ROOT, out)}：${groups.length} 组 ${groups.reduce((a, g) => a + g.list.length, 0)} 条`)
  })
}

function check(id) {
  const bad = [], one = new Map()
  const turns = s => /^[A-Z]:/.test(s) ? s.split('|').map(x => [x[0], x.slice(2)]) : [['', s]]
  const { tight, files } = parts(id)
  for (const [name, groups] of files) {
    const f = path.join(OUT, `${id}-${name}.json`)
    if (!fs.existsSync(f)) { bad.push(`还没交：${path.relative(ROOT, f)}`); continue }
    const got = Object.assign({}, ...Object.values(JSON.parse(read(f)))), want = new Set()
    for (const g of groups) for (const zh of g.list) {
      want.add(zh)
      const en = got[zh]
      if (typeof en !== 'string' || !en.trim()) { bad.push(`没翻：${zh}`); continue }
      const a = turns(zh), b = a[0][0] ? turns(en) : [['', en]]
      if (a.map(x => x[0]).join() !== b.map(x => x[0]).join()) { bad.push(`对话对不上：${zh} → ${en}`); continue }
      a.forEach(([, z], i) => {
        const e = b[i][1].trim(), slots = s => (s.match(/\{\w+\}/g) || []).sort().join()
        const max = tight.has(z) ? Math.min(18, g.max) : g.max
        if (e.length > max) bad.push(`超过 ${max} 个字符（${e.length}）：${e}`)
        if (/[　-鿿＀-￯…]/.test(e)) bad.push(`有中文或全角标点：${e}`)
        if (slots(z) !== slots(e)) bad.push(`数字占位对不上：${z} → ${e}`)
        if (one.has(z) && one.get(z) !== e) bad.push(`同一句翻得不一样：${z} → ${one.get(z)} / ${e}`); else one.set(z, e)
      })
    }
    for (const k of Object.keys(got)) if (!want.has(k)) bad.push(`多出来的：${k}`)
  }
  return bad
}

// 新角色加进来以后，排在她前面的角色那几份会多出和她有关的句子（一句只翻一次，归在先出现的那份里）。
// 只收和她有关的：组名或句子里有她的名字 / id，或对话里有她的字母；别的漏翻不在这里管
function extraGroups(id) {
  const { c, V } = parts(id), me = V[id], out = []
  for (const x of ORDER) {
    if (x === id) continue
    for (const [name, groups] of parts(x).files) {
      const f = path.join(OUT, `${x}-${name}.json`)
      const got = fs.existsSync(f) ? Object.assign({}, ...Object.values(JSON.parse(read(f)))) : {}
      for (const g of groups) {
        const mine = s => g.title.includes(c.name) || g.title.includes(id) || s.includes(c.name) || new RegExp(`(^|\\|)${me.letter}:`).test(s)
        const list = g.list.filter(s => !(typeof got[s] === 'string' && got[s].trim()) && mine(s))
        if (list.length) out.push({ file: `${x}-${name}`, title: g.title + (g.title.includes('每句') ? '' : `（每句 ${g.max}）`), list })
      }
    }
  }
  return out
}

function briefExtra(id) {
  const { c, V } = parts(id), groups = extraGroups(id)
  const letters = Object.entries(V).filter(([k, v]) => v.letter && !k.includes('-')).map(([k, v]) => `- ${v.letter} = ${v.name}：${v.voice}`).join('\n')
    + '\n\n性格不一样的皮肤（字母用原角色的，口吻按皮肤）：\n\n' + Object.entries(V).filter(([k]) => k.includes('-')).map(([k, v]) => `- ${v.name}：${v.voice}`).join('\n')
  const json = '{\n' + groups.map(g => `  ${JSON.stringify(g.file + ' · ' + g.title)}: {\n` + g.list.map(s => `    ${JSON.stringify(s)}: ""`).join(',\n') + '\n  }').join(',\n') + '\n}'
  const fill = { 名字: c.name + ' 和大家', id, 第几份: '（补译：她和别人的对话、留言、彩蛋）', 存到: `docs/prompts/台词/英文/${id}-补译.json`, 口吻: V[id].voice, 设定: read(path.join(DIR, '英文设定', id + '.md')).trim(), JSON: json,
    别人: `\n对话里的人（字母 = 是谁）：\n\n${letters}\n\n彩蛋那几组是别的角色来冒充 ${c.name}，是谁见上面口吻里的说明。Gemini 的「喵」、GLM 的「嗯哼」这类口癖，换成英语里自然、统一的一种说法，别句句都加。` }
  const out = path.join(OUT, `${id}-补译-给Gemini.md`)
  fs.writeFileSync(out, read(path.join(DIR, '模板/英文台词.md')).replace(/\{\{(.+?)\}\}/g, (m, k) => { if (!(k in fill)) throw new Error('模板里有不认识的 ' + m); return fill[k] })
    .replace(/这份由 `node tools\/en_lines.js brief [^`]+`/, `这份由 \`node tools/en_lines.js brief-extra ${id}\``))
  console.log(`${path.relative(ROOT, out)}：${groups.length} 组 ${groups.reduce((a, g) => a + g.list.length, 0)} 条`)
}

function mergeExtra(id) {
  const got = JSON.parse(read(path.join(OUT, `${id}-补译.json`))), touched = new Set()
  for (const [key, lines] of Object.entries(got)) {
    const [file, ...rest] = key.split(' · '), title = rest.join(' · '), f = path.join(OUT, `${file}.json`)
    const j = fs.existsSync(f) ? JSON.parse(read(f)) : {}
    j[title] = { ...(j[title] || {}), ...lines }
    fs.writeFileSync(f, JSON.stringify(j, null, 2) + '\n'); touched.add(file)
  }
  console.log(`分进了：${[...touched].join('、')}`)
}

// 对话拆成一句一句；{n}、{h} 这些换成 lang.js 认的 {0#}，{fest} 换成 {0}
function build() {
  const out = {}
  const at = f => ORDER.indexOf(f.replace(/-[^-]+\.json$/, ''))   // 同一句两处翻得不一样，用原角色的
  for (const f of fs.readdirSync(OUT).filter(f => f.endsWith('.json')).sort((a, b) => at(a) - at(b))) for (const g of Object.values(JSON.parse(read(path.join(OUT, f))))) for (const [zh, en] of Object.entries(g)) {
    const talk = /^[A-Z]:/.test(zh), a = talk ? zh.split('|') : [zh], b = talk ? en.split('|') : [en]
    a.forEach((z, i) => {
      let k = talk ? z.slice(2) : z, e = (talk ? b[i].slice(2) : b[i]).trim()
      if (!HAN.test(k)) return
      ;[...new Set(k.match(/\{\w+\}/g) || [])].forEach((s, n) => { k = k.replaceAll(s, `{${n}${/^\{(n|m|h|d|since|avg|chance)\}$/.test(s) ? '#' : ''}}`); e = e.replaceAll(s, `{${n}}`) })
      out[k] ??= e
    })
  }
  return 'globalThis.EN_LINES =\n{\n' + Object.entries(out).map(([k, e]) => `${JSON.stringify(k)}: ${JSON.stringify(e)}`).join(',\n') + '\n}\n'
}
module.exports = { build }

if (require.main === module) {
const [cmd, id] = process.argv.slice(2)
if (cmd === 'brief' && id) brief(id)
else if (cmd === 'check' && id) { const bad = check(id); console.log(bad.length ? bad.join('\n') : '通过'); process.exit(bad.length ? 1 : 0) }
else if (cmd === 'brief-extra' && id) briefExtra(id)
else if (cmd === 'merge-extra' && id) mergeExtra(id)
else if (cmd === 'build') { const s = build(); fs.writeFileSync(path.join(ROOT, 'app/web/en-lines.js'), s); console.log(`app/web/en-lines.js：${s.split('\n').length - 4} 句`) }
else { console.log('node tools/en_lines.js brief|check <角色 id>'); process.exit(1) }
}
