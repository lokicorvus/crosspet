// 显示语言：外壳调 setLanguage('zh-Hans' | 'zh-Hant' | 'en' | 'ja')。代码、台词、角色文件里都只写简体，繁体在「显示出来的那一刻」按 zh-hant.js 转，
// 所以新台词、新角色不用另写一份。改的是页面上的文字节点和几个提示属性，存下的数据、发给外壳的内容都还是简体。
// 不想被转的（输入框、语言选项本身）：元素上写 data-no-lang。台湾用词在 tools/zh-hant-words.txt
;(function (root) {
  'use strict'
  const KEY = 'crosspet-lang', HAN = /[㐀-鿿]/, ATTRS = ['title', 'placeholder', 'aria-label', 'data-label']
  let current = 'zh-Hans', chars = null, words = null, longest = 1

  function useTable(table) {
    chars = new Map(); words = new Map(); longest = 1
    for (let i = 0; i + 1 < table.c.length; i += 2) chars.set(table.c[i], table.c[i + 1])
    for (const k of Object.keys(table.p)) { words.set(k, table.p[k]); if (k.length > longest) longest = k.length }
  }
  // 从左往右，先找最长的词，找不到再逐字换（三个外壳的写法和这里一致）
  function convert(s) {
    if (!words) { if (!root.ZH_HANT) return s; useTable(root.ZH_HANT) }
    let out = ''
    for (let i = 0; i < s.length;) {
      let hit = null, n = Math.min(longest, s.length - i)
      for (; n > 1; n--) { hit = words.get(s.substr(i, n)); if (hit !== undefined) break }
      if (n > 1) { out += hit; i += n } else { out += chars.get(s[i]) || s[i]; i++ }
    }
    return out
  }
  // 英文：en.js 里「简体 → 英文」，{0} 是随便什么、{0#} 是数字、时刻、日期；先整句，再按句式（固定字多的先试），再按行、「；」「 · 」拆开各查各的。
  // 台词在 en-lines.js（tools/en_lines.js 生成）。查不到的照旧显示简体。三个外壳的写法和这里一致
  // 日文同一套规则：ja.js、ja-lines.js 盖在英文上面，日文还没翻的先显示英文
  const dicts = {}
  const squeeze = s => s.trim().replace(/\s+/g, ' ')
  function compile(table) {
    const exact = new Map(), forms = []
    for (const k of Object.keys(table)) {
      if (!/\{\d#?\}/.test(k)) { exact.set(squeeze(k), table[k]); continue }   // 键也去掉首尾空白，和查的时候一样
      const idx = [], parts = k.split(/(\{\d#?\})/)
      const re = parts.map(p => { const m = /^\{(\d)(#?)\}$/.exec(p); if (!m) return p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); idx.push(m[1]); return m[2] ? '([0-9.,:/]+)' : '(.+?)' }).join('')
      forms.push({ key: k, size: k.replace(/\{\d#?\}/g, '').length, re: new RegExp('^' + re + '$', 's'), idx, out: table[k] })
    }
    forms.sort((a, b) => b.size - a.size || (a.key < b.key ? -1 : 1))
    return { exact, forms }
  }
  // 「新功能」的标题、正文：whats-new.js 每条带着 en；日文写在词典里，没写的用英文
  function addNews(d, news, keep) {
    for (const v of news || []) for (const x of v.items) if (x.en) [x.title, x.text].forEach((zh, i) => { if (!keep || !d.exact.has(squeeze(zh))) d.exact.set(squeeze(zh), x.en[i]) })
    return d
  }
  const useEnglish = (table, news) => { dicts.en = addNews(compile(table), news) }
  const useJapanese = (table, news) => { dicts.ja = addNews(compile(table), news, true) }
  const news = () => root.WhatsNew && root.WhatsNew.LIST
  function english(s) {
    if (!dicts.en) { if (!root.EN || !root.EN_LINES) return s; useEnglish({ ...root.EN_LINES, ...root.EN }, news()) }
    return lookup(dicts.en, s, '; ')
  }
  function japanese(s) {
    if (!dicts.ja) { if (!root.EN || !root.EN_LINES || !root.JA || !root.JA_LINES) return s; useJapanese({ ...root.EN_LINES, ...root.EN, ...root.JA_LINES, ...root.JA }, news()) }
    return lookup(dicts.ja, s, '；')
  }
  function lookup(dict, s, semi) {
    const { exact, forms } = dict
    if (!HAN.test(s)) return s
    const core = squeeze(s)
    const hit = exact.get(core)
    if (hit !== undefined) return s.match(/^\s*/)[0] + hit + s.match(/\s*$/)[0]
    for (const f of forms) {
      const m = f.re.exec(s.trim())
      if (!m) continue
      const got = {}
      f.idx.forEach((n, i) => { got[n] = lookup(dict, m[i + 1].trim(), semi) })
      return s.match(/^\s*/)[0] + f.out.replace(/\{(\d)\}/g, (_, n) => got[n] ?? '') + s.match(/\s*$/)[0]
    }
    for (const [sep, join] of [['\n', '\n'], ['；', semi], [' · ', ' · ']]) if (s.includes(sep)) {
      const cut = s.split(sep), done = cut.map(x => lookup(dict, x, semi))
      if (done.some((x, i) => x !== cut[i])) return done.join(join)
    }
    return s
  }
  const render = s => current === 'zh-Hant' ? convert(s) : current === 'en' ? english(s) : current === 'ja' ? japanese(s) : s
  const t = s => typeof s === 'string' && HAN.test(s) ? render(s) : s

  // 转过的记着原文：换语言时从原文重新转；自己改出来的变化不再转一遍
  const texts = new WeakMap(), attrs = new WeakMap()
  const skipped = el => !!el?.closest?.('[data-no-lang], script, style, textarea')
  function doText(n) {
    const old = texts.get(n), v = n.data, mine = old && old.out === v
    if (mine && old.lang === current) return
    const src = mine ? old.src : v
    if (!HAN.test(src) || (!mine && (current === 'zh-Hans' || skipped(n.parentElement)))) return
    const out = render(src)
    if (out !== src) texts.set(n, { src, out, lang: current }); else texts.delete(n)
    if (out !== v) n.data = out
  }
  function doAttrs(el) {
    for (const a of ATTRS) {
      const v = el.getAttribute?.(a)
      if (!v) continue
      let m = attrs.get(el)
      const old = m && m[a], mine = old && old.out === v
      if (mine && old.lang === current) continue
      const src = mine ? old.src : v
      if (!HAN.test(src) || (!mine && (current === 'zh-Hans' || (a !== 'placeholder' && skipped(el))))) continue
      const out = render(src)
      if (out !== src) { if (!m) attrs.set(el, m = {}); m[a] = { src, out, lang: current } } else if (m) delete m[a]
      if (out !== v) el.setAttribute(a, out)
    }
  }
  function walk(n) {
    if (n.nodeType === 3) return doText(n)
    if (n.nodeType !== 1) return
    doAttrs(n)
    const w = document.createTreeWalker(n, 5)   // 5 = 元素 + 文字
    while (w.nextNode()) w.currentNode.nodeType === 3 ? doText(w.currentNode) : doAttrs(w.currentNode)
  }
  let watching = null
  function apply() {
    walk(document.documentElement)
    if (current !== 'zh-Hans') {
      if (!watching) {
        watching = new MutationObserver(list => {
          for (const m of list) {
            if (m.type === 'characterData') doText(m.target)
            else if (m.type === 'attributes') doAttrs(m.target)
            else m.addedNodes.forEach(walk)
          }
        })
        watching.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS })
      }
    } else if (watching) { watching.disconnect(); watching = null }
  }
  function set(lang, save = true) {
    const next = ['zh-Hant', 'en', 'ja'].includes(lang) ? lang : 'zh-Hans'
    if (save) try { localStorage.setItem(KEY, next) } catch {}
    if (next === current) return
    current = next
    if (typeof pluginManager !== "undefined") pluginManager?.language()
    const html = document.documentElement
    html.lang = { 'zh-Hant': 'zh-TW', en: 'en', ja: 'ja' }[next] || 'zh-CN'
    html.classList.toggle('en', next === 'en')
    html.classList.toggle('ja', next === 'ja')
    html.classList.toggle('hant', next === 'zh-Hant')
    const files = next === 'zh-Hans' ? [] : next === 'zh-Hant' ? [!root.ZH_HANT && 'zh-hant.js'].filter(Boolean)
      : [!root.EN_LINES && 'en-lines.js', !root.EN && 'en.js', next === 'ja' && !root.JA_LINES && 'ja-lines.js', next === 'ja' && !root.JA && 'ja.js'].filter(Boolean)
    let left = files.length
    if (!left) return apply()
    const done = () => { if (!--left) apply() }
    for (const f of files) { const s = document.createElement('script'); s.src = f; s.onload = s.onerror = done; document.head.append(s) }
  }
  root.Lang = { t, convert, set, apply: () => { if (current !== 'zh-Hans') apply() }, get current() { return current } }
  root.setLanguage = lang => set(lang)
  if (typeof module !== 'undefined' && module.exports) { module.exports = { convert, useTable, english, useEnglish, japanese, useJapanese }; return }
  // 苹方、雅黑是简体字形：繁体换成对应的繁体字体
  const st = document.createElement('style')
  st.textContent = 'html.hant, html.hant body { font-family: -apple-system, "PingFang TC", "Microsoft JhengHei UI", "Noto Sans CJK TC", "Segoe UI", sans-serif !important; }'
  // 日文界面里汉字用日文字形
  st.textContent += ' html.ja, html.ja body { font-family: -apple-system, "Hiragino Sans", "Yu Gothic UI", "Meiryo", "Noto Sans CJK JP", sans-serif !important; }'
  document.head?.append(st)
  // 上次的语言先用上，免得外壳告诉之前闪一下简体
  const boot = () => { try { const last = localStorage.getItem(KEY); if (last) set(last, false) } catch {} }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot()
})(typeof globalThis !== 'undefined' ? globalThis : window)
