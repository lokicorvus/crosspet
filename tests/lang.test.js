// 繁体显示：转换表和三个外壳共用的转换规则
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path')
const lines = fs.readFileSync(path.join(__dirname, '../app/web/zh-hant.js'), 'utf8').replace(/\r\n/g, "\n").split('\n')
const table = JSON.parse(lines[1])
const { convert, useTable } = require('../app/web/lang.js')
useTable(table)

test('表的格式：第一行赋值，第二行一整行 JSON（外壳只读第二行）', () => {
  assert.equal(lines[0], 'globalThis.ZH_HANT =')
  assert.equal([...table.c].length % 2, 0)
  assert.equal(table.c.length, [...table.c].length)   // 没有四字节的字：C#、JS 按两个一组取
})
test('台湾用词', () => {
  for (const [a, b] of [['设置…', '設定…'], ['打开文件夹', '打開資料夾'], ['换角色', '換角色'], ['跟随前台 AI 应用', '跟隨前台 AI 應用'], ['用户', '使用者']]) assert.equal(convert(a), b)
})
test('一个简体对几个繁体的字', () => {
  for (const [a, b] of [['今天干活被发现了', '今天工作被發現了'], ['干嘛', '幹嘛'], ['小鱼干', '小魚乾'], ['账本里', '帳本裡'], ['这只是一只猫', '這只是一隻貓'], ['游累了', '游累了'], ['玩游戏', '玩遊戲'], ['别气', '別氣'], ['女王准了', '女王准了'], ['头发', '頭髮'], ['没关系', '沒關係']]) assert.equal(convert(a), b)
})
test('没有中文的不变，转过的再转一遍也不变', () => {
  assert.equal(convert('GPT 5h 80%'), 'GPT 5h 80%')
  const once = convert('她的设置窗口里有好几只桌宠，干完活发消息')
  assert.equal(convert(once), once)
})
test('桌宠、设置、小本子都接上了', () => {
  for (const f of ['index.html', 'settings.html', 'notebook.html']) assert.match(fs.readFileSync(path.join(__dirname, '../app/web', f), 'utf8'), /src="lang\.js"/)
})

// 英文
const web = f => fs.readFileSync(path.join(__dirname, '../app/web', f), 'utf8').replace(/\r\n/g, "\n")
const EN = JSON.parse(web('en.js').split('\n').slice(1).join('\n'))
const { english, useEnglish } = require('../app/web/lang.js')
const NEWS = require('../app/web/whats-new.js')
useEnglish(EN, NEWS.LIST)
const HAN = /[㐀-鿿]/

test('英文：整句、句式、拆开查，查不到的照旧', () => {
  for (const [a, b] of [['设置…', 'Settings…'], ['更新到 v1.5.0？', 'Update to v1.5.0?'], ['3 分钟前', '3 min ago'], ['GPT · 群星', 'GPT · Stargazer'],
    ['按当前模型换角色；新开的会话生效；上次收到消息：刚刚', 'Character follows the current model; Applies to new sessions; last message just now'],
    ['工作状态 + 余额；完全退出再打开 Harness 生效；上次收到消息：3 分钟前', 'Activity and balance. Fully quit and reopen Harness to apply; last message 3 min ago'],
    ['更新到 v2？\n\n会自动下载、安装并重新打开，设置、角色和 AI 接入都保留。', 'Update to v2?\n\nIt downloads, installs and reopens by itself. Your settings, characters and AI connections are kept.'],
    ['5小时 剩余 50% · 10:00 重置 · 本周 剩余 80%', '5h 50% left · resets 10:00 · Week 80% left'], ['本周 剩余 8% · 12/3 重置 · 09:05 的数据', 'Week 8% left · resets 12/3 · as of 09:05'],
    ['今天想吃白米饭', '今天想吃白米饭']]) assert.equal(english(a), b)
})
test('英文：译文里没有漏下的中文，占位符对得上', () => {
  for (const [k, v] of Object.entries(EN)) {
    assert.doesNotMatch(v, HAN, k)
    for (const m of v.matchAll(/\{(\d)\}/g)) assert.match(k, new RegExp(`\\{${m[1]}#?\\}`), k)
  }
})
test('英文：设置页写着的字都有译文（加了新设置，en.js 也要加）', () => {
  const t = web('settings.html').split('<script')[0].replace(/<!--[\s\S]*?-->|<style[\s\S]*?<\/style>/g, '').replace(/<(\w+)[^>]*data-no-lang[^>]*>[^<]*<\/\1>/g, '')
  const miss = []
  for (const m of t.matchAll(/>([^<>]+)<|(?:title|placeholder|aria-label)="([^"]*)"/g)) { const s = (m[1] || m[2]).trim(); if (HAN.test(s) && HAN.test(english(s))) miss.push(s) }
  assert.deepEqual(miss, [])
})
test('英文：接入页每个 AI 的说明、衣服名都有译文', () => {
  const miss = [], root = path.join(__dirname, '..')
  for (const f of ['app/mac/App+Integrations.swift', 'app/windows/src/Pet.Integrations.cs', 'app/linux/app.py'])
    for (const m of fs.readFileSync(path.join(root, f), 'utf8').matchAll(/^\s*\("[a-z-]+", "([^"]+)", "([^"]+)"\)/gm)) for (const s of [m[1], m[2].replace(/\\\\/g, '\\')]) if (HAN.test(english(s))) miss.push(s)
  for (const d of fs.readdirSync(path.join(root, 'characters'))) {
    const f = path.join(root, 'characters', d, 'character.json')
    if (!fs.existsSync(f) || d.startsWith('egg-')) continue
    const c = JSON.parse(fs.readFileSync(f, 'utf8'))
    for (const s of [c.name, c.skinName, c.baseOutfit, c.outfit]) if (typeof s === 'string' && HAN.test(english(s))) miss.push(s)
  }
  assert.deepEqual(miss, [])
})
test('英文：设置里列出来的新功能都有译文', () => {
  for (const v of NEWS.recent(NEWS.LIST, NEWS.LIST[0].version)) for (const x of v.items) { assert.equal(x.en?.length, 2, x.title); assert.doesNotMatch(x.en.join(), HAN) }
})
test('英文：台词词典是最新的（改了 docs/prompts/台词/英文 要跑 node tools/en_lines.js build），和界面词典不冲突', () => {
  assert.equal(web('en-lines.js'), require('../tools/en_lines.js').build())
  const L = JSON.parse(web('en-lines.js').split('\n').slice(1).join('\n'))
  for (const k of Object.keys(L)) if (k in EN) assert.equal(EN[k], L[k], k)
  useEnglish({ ...L, ...EN }, NEWS.LIST)
  for (const [a, b] of [['认识你12天了', "I've known you for 12 days."], ['中秋节快乐！今天多歇歇', 'Happy Mid-Autumn Festival! Get plenty of rest today.'], ['Claude：偷偷看了一眼，抱歉', 'Claude: I took a little peek, sorry.']]) assert.equal(english(a), b)
  for (const id of fs.readdirSync(path.join(__dirname, '../characters'))) {
    if (!fs.existsSync(path.join(__dirname, `../characters/${id}/character.json`))) continue
    const c = JSON.parse(fs.readFileSync(path.join(__dirname, `../characters/${id}/character.json`), 'utf8'))
    // 重置提醒的占位（{when} 等）填了字才会显示，这里填个样子
    const fill = s => s.replace(/\{(\w+)\}/g, (m, k) => ({ when: '12/09 08:00', ago: '3 小时前', window: '接下来 24 小时内' })[k] || '5')
    assert.deepEqual([c.greeting, ...Object.values(c.lines || {}).flat()].filter(s => typeof s === 'string').map(fill).filter(s => HAN.test(english(s))), [], id)
  }
})
test('英文：菜单里拼了快捷键的几项（暂时隐藏（⌃⌥P））', () => {
  useEnglish(EN, NEWS.LIST)
  assert.equal(english('暂时隐藏（⌃⌥P）'), 'Hide (⌃⌥P)')
  assert.equal(english('取消隐藏（Ctrl+Alt+P）'), 'Unhide (Ctrl+Alt+P)')
  assert.equal(english('暂时隐藏'), 'Hide')
})
test('英文：小本子里通用的批注、留言、提示和桌宠自己拼的几句也有译文', () => {
  useEnglish({ ...JSON.parse(web('en-lines.js').split('\n').slice(1).join('\n')), ...EN }, NEWS.LIST)
  const NL = require('../app/web/notebook-lines.js'), NF = require('../app/web/notebook-friends.js')
  const flat = v => typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(flat) : v && typeof v === 'object' ? Object.values(v).flatMap(flat) : []
  const fill = s => s.replace(/\{(\w+)\}/g, '5')
  const all = [...flat(NL.NOTES['*']), ...flat(NL.SIGNS['*']), ...flat(NF.GREET['*']), ...flat(NF.DATA_MSG['*']), ...flat(NF.CAMEO['*']), ...flat(NF.HINT),
    'Claude到！', 'Claude 在这儿～', '唔…你回来啦', '我先走啦～下次重新打开 AI 我再出来', '已阅', '一般 · 还能更好', '咕噜 · 咕噜', '喵 · GEMINI', 'GROK · 别乱翻', '嗯哼，仅对你全天免费。 ']
  assert.deepEqual(all.map(fill).filter(s => HAN.test(english(s))), [])
})

// 日文
const dictOf = f => JSON.parse(web(f).split('\n').slice(1).join('\n'))
test('日文：格式和占位符对得上，两份词典不重复', () => {
  const JA = dictOf('ja.js'), JL = dictOf('ja-lines.js')
  for (const [k, v] of [...Object.entries(JA), ...Object.entries(JL)]) {
    assert.ok(typeof v === 'string' && v.trim(), k)
    const slots = s => [...new Set([...s.matchAll(/\{(\d)#?\}/g)].map(m => m[1]))].sort().join()
    assert.equal(slots(v), slots(k), k)
  }
  assert.deepEqual(Object.keys(JL).filter(k => k in JA), [])
})
test('日文：整句、句式、拆开查；没翻的显示英文，英文不受影响', t => {
  const { japanese, useJapanese } = require('../app/web/lang.js')
  const JA = { ...dictOf('ja-lines.js'), ...dictOf('ja.js') }, all = { ...dictOf('en-lines.js'), ...EN }
  useEnglish(all, NEWS.LIST)
  useJapanese({ ...all, ...JA }, NEWS.LIST)
  for (const [a, b] of [['设置…', '設定…'], ['3 分钟前', '3 分前'], ['混元', 'Hunyuan'], ['混元：你定吧', 'Hunyuan：決めていいよ'], ['退出 CrossPet', 'CrossPet を終了'],
    ['5小时 剩余 50% · 10:00 重置', '5時間 残り 50% · 10:00 リセット'], ['职场正装 Qwen', 'お仕事スーツ Qwen']]) assert.equal(japanese(a), b)
  assert.equal(english('设置…'), 'Settings…')
  assert.equal(english('职场正装 Qwen'), 'Office Wear Qwen')
  useJapanese({ ...all, ...JA, '还没翻成日文的一句': 'Not in Japanese yet' }, [])
  assert.equal(japanese('还没翻成日文的一句'), 'Not in Japanese yet')
  const miss = Object.keys(all).filter(k => !(k in JA))
  if (miss.length) t.diagnostic(`还差 ${miss.length} 条日文（先显示英文）：${miss.slice(0, 5).join(' / ')}`)
})

test('设置页和卡册都引共用样式 ui-base.css，设置页的颜色变量只在那里定义', () => {
  for (const f of ['settings.html', 'cards.html']) assert.match(web(f), /href="ui-base\.css"/, f)
  assert.match(web('ui-base.css'), /--accent:/)
  assert.doesNotMatch(web('settings.html'), /--accent:\s*color-mix/)
})

test('卡册页接上了 lang.js，写着的字都有译文', () => {
  const html = web('cards.html')
  assert.match(html, /src="lang\.js"/)
  const t = html.split('<script')[0].replace(/<!--[\s\S]*?-->|<style[\s\S]*?<\/style>/g, '').replace(/<(\w+)[^>]*data-no-lang[^>]*>[^<]*<\/\1>/g, '')
  const miss = []
  for (const m of t.matchAll(/>([^<>]+)<|(?:title|placeholder|aria-label)="([^"]*)"/g)) { const s = (m[1] || m[2]).trim(); if (HAN.test(s) && HAN.test(english(s))) miss.push(s) }
  // 脚本里拼出来的字（按钮、副标题、空状态）
  for (const s of ['今天的 {0} 包领完了，零点后再来', '还要 {0} 分，没空领会攒着，最多 {0} 包', '攒满了，领走才会接着攒', '领完这些，今天的就领完了', '再过 {0} 小时 {0} 分，多 {0} 包，最多攒 {0} 包', '星屑 {0}', '我的卡包 · {0} 包', '还没有卡包，在下面领或者买', '这一弹没有她的卡', '{0} 张', '买 · {0} 星屑', '再点一下就买', '接着买 · {0} 星屑', '全部角色', '全部档位', '综合包', '{0} 专包', '+{0} 星屑', '已收集 {0} / {1}', 'N 卡 {0} / {1}', '领 {0} 包', '收下', '全部翻开', '全部开完（{0} 包）',
    // 下载卡图那一栏
    '卡图', '正在看有哪些卡…', '连不上，稍后再试', '重试', '下载', '取消', '下载第 1 弹卡图（约 400 MB）', '下完不用联网也能开包', '第 1 弹有新卡（约 1,200 MB）', '第 1 弹',
    '排队中', '正在装…', '没下完，网断了', '下坏了', '硬盘空间不够', '硬盘空间不够，还差约 {0} MB', '没装上', '更新 CrossPet 后才能下第 2 弹'])
    if (HAN.test(english(s.replace(/\{\d\}/g, '2')))) miss.push(s)
  assert.deepEqual(miss, [])
})
