// 导出 / 导入存档：检查选中的文件、算两边对比、把导入的那份换进网页的存储。
// 纯函数；选文件、写文件、备份由外壳做。设计：docs/superpowers/specs/2026-12-25-导出导入存档-design.md
//
// 文件：{ app: 'CrossPet', kind: 'save', v: 1, appVersion, exportedAt, notebook, cards, friendship, names, skins }
// 以后改了格式：V 加 1，在 upgrade 里把旧的转成新的。旧存档要一直能导入（tests/fixtures/save-1.4.6.json 是样本，不许改）
;(function (root) {
  const need = (name, file) => root[name] || (typeof require === 'function' ? require(file) : null)
  const V = 1
  const MAX_BYTES = 5 * 1024 * 1024
  const KEYS = { notebook: 'crosspet-notebook', cards: 'crosspet-cards', friendship: 'crosspet-friendship' }
  const ERRORS = {
    bad: '这个文件读不出来，可能坏了',
    other: '这不是 CrossPet 的存档',
    big: '文件太大了，不像是 CrossPet 的存档',
    newer: '这份存档来自更新的版本，请先更新 CrossPet',
  }
  const isObj = x => x !== null && typeof x === 'object' && !Array.isArray(x)
  const ID = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/

  // 1.4.6-test.2 和 1.4.6 算同一版
  const parts = v => String(v || '').replace(/^v/, '').split('-')[0].split('.').map(n => parseInt(n, 10) || 0)
  function newer(a, b) {
    const x = parts(a), y = parts(b)
    for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0)
    return false
  }

  // 台词以外的字（日期、编号）小本子直接拼进网页：带网页符号的一律清空。台词那几项显示时会转义，原样留着
  const TEXT = new Set(['lines', 'text', 'quote', 'chats'])
  function scrub(x, key) {
    if (TEXT.has(key)) return x
    if (typeof x === 'string') return /[<>&"'`]/.test(x) ? '' : x
    if (Array.isArray(x)) return x.map(v => scrub(v))
    if (!isObj(x)) return x
    return Object.fromEntries(Object.entries(x).filter(([k]) => k !== '__proto__' && !/[<>&"'`]/.test(k)).map(([k, v]) => [k, scrub(v, k)]))
  }
  // 名字、衣服：{ 角色编号: 字 }
  function strings(x, ok) {
    return Object.fromEntries(Object.entries(isObj(x) ? x : {}).filter(([k, v]) => ID.test(k) && typeof v === 'string' && v && ok(v)))
  }

  const upgrade = raw => raw   // 目前只有 v1

  // 走平时更新后读老进度的同一套合并；缺的部分按空的算
  function normalize(raw) {
    const Notebook = need('Notebook', './notebook.js'), CardsStore = need('CardsStore', './cards-store.js'), Friendship = need('Friendship', './friendship.js')
    const note = isObj(raw.notebook) ? scrub(raw.notebook) : {}
    // 聊天的每一行得是 [角色, 台词]：坏的一行会让小本子打不开
    if (Array.isArray(note.chats)) note.chats = note.chats.map(c => (isObj(c) && Array.isArray(c.lines)
      ? { ...c, lines: c.lines.filter(l => Array.isArray(l) && l.length === 2 && l.every(x => typeof x === 'string')) } : null))
    const since = Number.isFinite(note.liveSince) ? note.liveSince : Date.now()
    return {
      app: 'CrossPet', kind: 'save', v: V, appVersion: String(raw.appVersion || ''), exportedAt: String(raw.exportedAt || ''),
      // backfilled：不再把这台电脑的旧记录补算进去
      notebook: { ...Notebook.merge(Notebook.empty(since), note), backfilled: true },
      cards: CardsStore.merge(isObj(raw.cards) ? scrub(raw.cards) : null, null) || CardsStore.empty(),
      friendship: Friendship.merge({}, isObj(raw.friendship) ? scrub(raw.friendship) : null),
      names: strings(raw.names, v => v.length <= 40),
      skins: strings(raw.skins, v => ID.test(v)),
    }
  }

  // 检查选中的文件：能用返回 { save }，不能用返回 { error }
  function check(text, appVersion) {
    if (typeof text !== 'string') return { error: ERRORS.bad }
    if (text.length > MAX_BYTES) return { error: ERRORS.big }
    let raw
    try { raw = JSON.parse(text.replace(/^\uFEFF/, '')) } catch { return { error: ERRORS.bad } }
    if (!isObj(raw) || raw.app !== 'CrossPet' || raw.kind !== 'save' || !Number.isInteger(raw.v) || raw.v < 1) return { error: ERRORS.other }
    if (raw.v > V || (appVersion && newer(raw.appVersion, appVersion))) return { error: ERRORS.newer }
    if (![raw.notebook, raw.cards, raw.friendship].some(isObj)) return { error: ERRORS.other }
    try { return { save: normalize(upgrade(raw)) } } catch { return { error: ERRORS.bad } }
  }

  // 对比用的四个数。现在这份也走一遍 normalize，两边算法一样
  function summary(raw) {
    const s = normalize(isObj(raw) ? raw : {}), CardsStore = need('CardsStore', './cards-store.js')
    return {
      rounds: Object.values(s.notebook.chars).reduce((n, r) => n + (r.rounds || 0), 0),
      cards: Object.values(s.cards.sets).reduce((n, x) => n + Object.keys(x.owned).length, 0),
      dust: CardsStore.dustOf(s.cards),
      pairs: Object.values(s.friendship).filter(r => r.points > 0).length,
    }
  }

  // 页面载入时、和备份合并之前调：外壳给的导入编号没见过，就整份换成文件里的，不合并。
  // 每一份各记各的编号：哪个页面先开都行，换过的不会再换
  function adopt(storage, { stamp, ...saved } = {}) {
    if (!stamp) return []
    const done = []
    for (const [part, key] of Object.entries(KEYS)) {
      if (!isObj(saved[part])) continue
      try {
        if (storage.getItem(`crosspet-import-${part}`) === stamp) continue
        storage.setItem(key, JSON.stringify(saved[part]))
        storage.setItem(`crosspet-import-${part}`, stamp)
        done.push(part)
      } catch {}
    }
    return done
  }

  const api = { V, MAX_BYTES, ERRORS, KEYS, check, summary, adopt }
  root.SaveFile = api
  if (typeof module !== 'undefined') module.exports = api
})(typeof window !== 'undefined' ? window : globalThis)
