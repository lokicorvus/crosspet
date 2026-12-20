// 设置页「角色」页的多桌宠设置：开关、主桌宠、什么时候去休息、她们的友谊。
// 跑的是 app/web/settings.html 里整段真实脚本（加上它引的几个辅助脚本），DOM 是这里手写的小假页面；不开窗口、不联网。
//   node tests/settings_multi_pets_test.cjs
'use strict'
const fs = require('fs'), path = require('path'), vm = require('vm')
const WEB = path.join(__dirname, '..', 'app', 'web')
const HTML = fs.readFileSync(path.join(WEB, 'settings.html'), 'utf8')

// ---- 小假 DOM：够这一页用就行 ----
const VOID = new Set(['input', 'br', 'meta', 'img', 'link', 'hr'])
const camel = s => s.replace(/-([a-z])/g, (_, c) => c.toUpperCase())
class ClassList {
  constructor() { this.set = new Set() }
  add(...a) { a.forEach(x => this.set.add(x)) }
  remove(...a) { a.forEach(x => this.set.delete(x)) }
  contains(x) { return this.set.has(x) }
  toggle(x, force) { const on = force === undefined ? !this.set.has(x) : !!force; if (on) this.set.add(x); else this.set.delete(x); return on }
  toString() { return [...this.set].join(' ') }
}
class Text { constructor(t) { this.nodeType = 3; this.data = String(t); this.parentNode = null } get textContent() { return this.data } }
class El {
  constructor(tag) {
    this.nodeType = 1; this.tagName = String(tag).toUpperCase(); this.attrs = {}; this.dataset = {}
    this.classList = new ClassList(); this.children = []; this.childNodes = []; this.parentNode = null
    this.style = { setProperty() {} }; this.checked = false; this.disabled = false; this._value = ''
  }
  get id() { return this.attrs.id || '' } set id(v) { this.attrs.id = String(v) }
  get className() { return this.classList.toString() } set className(v) { this.classList.set = new Set(String(v).split(/\s+/).filter(Boolean)) }
  get type() { return (this.attrs.type || '').toLowerCase() } set type(v) { this.attrs.type = v }
  get name() { return this.attrs.name || '' }
  setAttribute(k, v) {
    v = String(v); this.attrs[k] = v
    if (k === 'class') this.className = v
    if (k.startsWith('data-')) this.dataset[camel(k.slice(5))] = v
    if (k === 'checked') this.checked = true
    if (k === 'disabled') this.disabled = true
    if (k === 'value') this._value = v
  }
  getAttribute(k) { return k === 'class' ? this.className : k in this.attrs ? this.attrs[k] : null }
  hasAttribute(k) { return k === 'class' ? this.classList.set.size > 0 : k in this.attrs }
  get value() {
    if (this.tagName === 'SELECT') { const o = this.options.find(o => o.selected) || this.options[0]; return o ? o.value : '' }
    if (this.tagName === 'OPTION') return 'value' in this.attrs ? this.attrs.value : this.textContent
    return this._value
  }
  set value(v) {
    v = String(v)
    if (this.tagName === 'SELECT') { for (const o of this.options) o.selected = o.value === v; return }
    if (this.tagName === 'OPTION') { this.attrs.value = v; return }
    this._value = v
  }
  get options() { return this.querySelectorAll('option') }
  _add(n) {
    if (typeof n === 'string') n = new Text(n)
    if (n.parentNode) n.parentNode._remove(n)
    n.parentNode = this; this.childNodes.push(n); if (n.nodeType === 1) this.children.push(n)
    return n
  }
  _remove(n) { this.childNodes = this.childNodes.filter(x => x !== n); this.children = this.children.filter(x => x !== n); n.parentNode = null }
  append(...ns) { ns.forEach(n => this._add(n)) }
  appendChild(n) { return this._add(n) }
  remove() { if (this.parentNode) this.parentNode._remove(this) }
  replaceChildren(...ns) { for (const n of [...this.childNodes]) this._remove(n); this.append(...ns) }
  get textContent() { return this.childNodes.map(n => n.textContent).join('') }
  set textContent(v) { this.replaceChildren(); if (v !== '' && v != null) this._add(String(v)) }
  get innerHTML() { return this._html || '' }
  set innerHTML(v) { this._html = String(v); this.replaceChildren(); parseInto(this, String(v)) }
  get offsetWidth() { return 0 }
  scrollIntoView() {} focus() {} select() {}
  descendants() { const out = []; const walk = e => { for (const c of e.children) { out.push(c); walk(c) } }; walk(this); return out }
  matches(sel) { return sel.split(',').some(s => matchChain(this, s.trim())) }
  querySelectorAll(sel) { return this.descendants().filter(e => e.matches(sel)) }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null }
  closest(sel) { for (let e = this; e && e.nodeType === 1; e = e.parentNode) if (e.matches(sel)) return e; return null }
}
// 一节简单选择器：tag#id.cls[attr][attr=val]
function matchSimple(el, s) {
  const re = /^([a-zA-Z][\w-]*)|#([\w-]+)|\.([\w-]+)|\[([\w-]+)(?:=["']?([^"'\]]*)["']?)?\]/g
  let m, used = 0
  while ((m = re.exec(s)) && m[0]) {
    used += m[0].length
    if (m[1] && el.tagName !== m[1].toUpperCase()) return false
    if (m[2] && el.id !== m[2]) return false
    if (m[3] && !el.classList.contains(m[3])) return false
    if (m[4]) { const v = el.getAttribute(m[4]); if (v === null) return false; if (m[5] !== undefined && v !== m[5]) return false }
  }
  if (used !== s.length) throw Error('假 DOM 不认识这个选择器：' + s)
  return true
}
function matchChain(el, sel) {
  const parts = sel.split(/\s+/)
  if (!matchSimple(el, parts.pop())) return false
  let e = el.parentNode
  while (parts.length) {
    const p = parts[parts.length - 1]
    while (e && e.nodeType === 1 && !matchSimple(e, p)) e = e.parentNode
    if (!e || e.nodeType !== 1) return false
    parts.pop(); e = e.parentNode
  }
  return true
}
function parseInto(root, html) {
  const re = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|([^<]+)/g
  let m, cur = root
  while ((m = re.exec(html))) {
    if (m[4] !== undefined) { const t = m[4].replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'); cur._add(t); continue }
    if (!m[2]) continue
    const tag = m[2].toLowerCase()
    if (m[1]) { for (let e = cur; e && e !== root; e = e.parentNode) if (e.tagName === tag.toUpperCase()) { cur = e.parentNode; break } continue }
    const el = new El(tag)
    const ar = /([\w-:]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g
    let a
    while ((a = ar.exec(m[3]))) if (a[1] !== '/') el.setAttribute(a[1], a[2] ?? a[3] ?? a[4] ?? '')
    if (tag === 'option' && el.hasAttribute('selected')) el.selected = true
    cur._add(el)
    if (!VOID.has(tag) && !/\/\s*$/.test(m[3])) cur = el
  }
}

function makePage() {
  const posted = [], store = new Map()
  const bodyHtml = HTML.slice(HTML.indexOf('<body>') + 6, HTML.indexOf('<script'))
  const body = new El('body'); parseInto(body, bodyHtml)
  const document = {
    body, activeElement: null,
    documentElement: { style: { setProperty() {} } },
    getElementById: id => body.querySelector('#' + id),
    querySelector: s => body.querySelector(s), querySelectorAll: s => body.querySelectorAll(s),
    createElement: t => new El(t), execCommand: () => false,
  }
  function Option(text, value, defSel, sel) { const o = new El('option'); o.textContent = text; o.value = value; o.selected = !!sel; return o }
  const ctx = vm.createContext({
    document, Option, console, navigator: {},
    setTimeout: () => 0, clearTimeout() {},
    localStorage: { getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) },
    chrome: { webview: { postMessage: m => posted.push(JSON.parse(JSON.stringify(m))) } },
  })
  ctx.window = ctx
  for (const [, src] of HTML.matchAll(/<script src="([^"]+)"><\/script>/g))
    vm.runInContext(fs.readFileSync(path.join(WEB, src), 'utf8'), ctx, { filename: src })
  const inline = HTML.match(/<script>([\s\S]*?)<\/script>/)[1]
  vm.runInContext(inline, ctx, { filename: 'settings.html' })
  return {
    posted, store, document, ctx,
    $: id => document.getElementById(id),
    q: s => document.querySelector(s), qa: s => document.querySelectorAll(s),
    push(extra) { ctx.__s = { ...BASE, ...extra }; vm.runInContext('setState(__s)', ctx) },
    sets: key => posted.filter(m => m.cmd === 'set' && m.key === key).map(m => m.value),
  }
}
const BASE = {
  version: '1.4.0', size: 1, textSize: 1, textLinked: true, aura: 'auto', peakStyle: 'bar', quotaStyle: 'text',
  followApps: true, followEvents: true, eggs: true,
  character: 'claude',
  characters: [{ id: 'claude', name: 'Claude' }, { id: 'gpt', name: 'GPT' }, { id: 'deepseek', name: '小鲸' }],
}
const ROWS = [{ a: 'claude', b: 'gpt', label: 'Claude ♥ GPT', hearts: 5 }, { a: 'deepseek', b: 'gpt', label: '小鲸 ♥ GPT', hearts: 2 }]

function assert(cond, detail) { if (!cond) throw Error(detail) }
const hidden = el => { for (let e = el; e && e.nodeType === 1; e = e.parentNode) if (e.classList.contains('hidden')) return true; return false }
const sw = p => p.q('input[data-key=multiPets]')
const click = el => { if (el.type === 'radio' || el.type === 'checkbox') el.checked = el.type === 'radio' ? true : !el.checked; (el.onchange || el.onclick)?.() }

const cases = [
  ['开关在「角色」页，文案照设计稿', p => {
    const s = sw(p); assert(s, '没有 data-key=multiPets 的开关')
    const card = s.closest('.card'); assert(card && card.dataset.tab === 'character', '开关不在「角色」页')
    const label = s.closest('.item').querySelector('.label').textContent
    assert(label.includes('几个 AI 各显示一只'), '开关标题不对：' + label)
    assert(label.includes('同时开着几个 AI 时，每个各来一只'), '开关说明不对：' + label)
    const main = p.$('mainPetRow').textContent, rest = p.$('petsRestRow').textContent
    for (const t of ['主桌宠', '先来的当', '固定为']) assert(main.includes(t), '主桌宠一行缺：' + t)
    for (const t of ['她们什么时候在', '干活时出来，闲下来就走', '干活时出来，程序关了才走', '程序开着就在，关了才走']) assert(rest.includes(t), '休息一行缺：' + t)
    assert(p.$('friendship').closest('.card').dataset.tab === 'character' && p.$('friendship').textContent.includes('她们的友谊'), '友谊区不在「角色」页')
  }],
  ['开关关着：两个选项收起，友谊区不显示', p => {
    p.push({ multiPets: false, friendship: ROWS })
    assert(!sw(p).checked, '开关该是关的')
    assert(hidden(p.$('mainPetRow')) && hidden(p.$('petsRestRow')), '关着时两个选项该收起')
    assert(hidden(p.$('friendship')), '从没打开过开关，友谊区不该显示')
  }],
  ['没推 multiPets（老外壳）：按默认关', p => {
    p.push({})
    assert(!sw(p).checked && hidden(p.$('mainPetRow')) && hidden(p.$('petsRestRow')) && hidden(p.$('friendship')), '默认该是关的、选项收起')
  }],
  ['点开关发 set multiPets true（和现有开关同一种消息）', p => {
    p.push({ multiPets: false })
    click(sw(p))
    assert(JSON.stringify(p.posted.at(-1)) === JSON.stringify({ cmd: 'set', key: 'multiPets', value: true }), '发的消息不对：' + JSON.stringify(p.posted.at(-1)))
    click(sw(p))
    assert(JSON.stringify(p.posted.at(-1)) === JSON.stringify({ cmd: 'set', key: 'multiPets', value: false }), '再点该发 false')
  }],
  ['开关开着：两个选项出来', p => {
    p.push({ multiPets: true })
    assert(sw(p).checked, '开关该是开的')
    assert(!hidden(p.$('mainPetRow')) && !hidden(p.$('petsRestRow')), '开着时两个选项该显示')
  }],
  ['友谊两行：两个头像框、名字和关系、10 颗像素心', p => {
    p.push({ multiPets: true, friendship: ROWS, characters: [{ id: 'claude', name: 'Claude', images: { avatar: 'file:///c/avatar.webp' } }, { id: 'gpt', name: 'GPT', images: { idle: 'file:///g/idle.webp' } }] })
    assert(!hidden(p.$('friendship')), '开着、有记录时友谊区该显示')
    const rows = p.$('friendRows').querySelectorAll('.friend')
    assert(rows.length === 2, '该有两行，实际 ' + rows.length)
    const name = r => r.querySelector('.friend-name').textContent
    assert(name(rows[0]) === 'Claude & GPT好朋友' && name(rows[1]) === '小鲸 & GPT认识了', '名字 / 关系不对（名字用 label，改过的名字也跟着）：' + JSON.stringify([name(rows[0]), name(rows[1])]))
    const faces = rows[0].querySelectorAll('.friend-face')
    assert(faces.length === 2, '每行两个头像框')
    assert(faces[0].querySelector('img').getAttribute('src') === 'file:///c/avatar.webp' || faces[0].querySelector('img').src === 'file:///c/avatar.webp', '有探头头像用头像')
    assert((faces[1].querySelector('img').src || faces[1].querySelector('img').getAttribute('src')) === 'file:///g/idle.webp', '没有头像退到待机图')
    assert(!rows[1].querySelectorAll('.friend-face')[0].querySelector('img'), '外壳没给图的角色只留空框')
    const on = r => r.querySelectorAll('.pixel-heart.on').length
    assert(rows[0].querySelectorAll('.pixel-heart').length === 10 && on(rows[0]) === 5, '5 颗心该是 10 颗里亮 5 颗')
    assert(rows[1].querySelectorAll('.pixel-heart').length === 10 && on(rows[1]) === 2, '2 颗心该亮 2 颗')
    assert(!/\d/.test(p.$('friendRows').textContent), '不显示数字')
  }],
  ['满心、1 颗都画 10 个位置', p => {
    p.push({ multiPets: true, friendship: [{ a: 'claude', b: 'gpt', label: 'Claude ♥ GPT', hearts: 10 }, { a: 'claude', b: 'deepseek', label: 'Claude ♥ 小鲸', hearts: 1 }] })
    const rows = p.$('friendRows').querySelectorAll('.friend')
    assert(rows[0].querySelectorAll('.pixel-heart.on').length === 10 && rows[0].textContent.includes('挚友'), '10 颗心该全亮、挚友')
    assert(rows[1].querySelectorAll('.pixel-heart.on').length === 1 && rows[1].querySelectorAll('.pixel-heart').length === 10, '1 颗心该亮 1 颗')
  }],
  ['友谊：正在攒的那颗按 ¼ ½ ¾ 涂一部分，鼠标提示写几分之几；满 10 颗不涂', p => {
    p.push({ multiPets: true, friendship: [{ a: 'claude', b: 'gpt', label: 'Claude ♥ GPT', hearts: 4, partial: 0.75 }, { a: 'claude', b: 'deepseek', label: 'Claude ♥ 小鲸', hearts: 0, partial: 0.5 },
                                           { a: 'deepseek', b: 'gpt', label: '小鲸 ♥ GPT', hearts: 10, partial: 0.5 }] })
    const rows = [...p.$('friendRows').querySelectorAll('.friend')]
    const hearts = r => [...r.querySelectorAll('.pixel-heart')].map(h => h.className.replace('pixel-heart', '').trim())
    assert(JSON.stringify(hearts(rows[0])) === JSON.stringify(['on', 'on', 'on', 'on', 'q3', '', '', '', '', '']), '4¾：' + JSON.stringify(hearts(rows[0])))
    assert(rows[0].querySelector('.pixel-hearts').title === '4¾ / 10', '提示：' + rows[0].querySelector('.pixel-hearts').title)
    assert(hearts(rows[1])[0] === 'q2' && rows[1].querySelector('.pixel-hearts').title === '½ / 10', '½：' + JSON.stringify(hearts(rows[1])))
    assert(hearts(rows[2]).every(c => c === 'on') && rows[2].querySelector('.pixel-hearts').title === '10 / 10', '满 10 颗')
  }],
  ['友谊：0 心的对折叠成一行，点开才显示', p => {
    p.push({ multiPets: true, friendship: [...ROWS, { a: 'claude', b: 'deepseek', label: 'Claude ♥ 小鲸', hearts: 0, partial: 0 }] })
    const seen = () => p.$('friendRows').querySelectorAll('.friend').filter(r => !hidden(r)).length
    assert(seen() === 2, '默认该只看得见有心的 2 行，实际 ' + seen())
    const t = p.$('friendZeroToggle')
    assert(t && !hidden(t) && t.textContent.includes('还有 1 对'), '该有一行「还有 1 对……」：' + (t && t.textContent))
    click(t)
    assert(seen() === 3 && t.textContent.includes('收起'), '点开后该看得见 3 行、这一行变「收起」')
    click(t)
    assert(seen() === 2, '再点收回去')
    p.push({ multiPets: true, friendship: [{ a: 'claude', b: 'gpt', label: 'Claude ♥ GPT', hearts: 0 }] })
    assert(seen() === 0 && !hidden(p.$('friendZeroToggle')) && p.$('friendZeroToggle').textContent.includes('还有 1 对'), '全是 0 心时只显示那一行')
  }],
  ['友谊：没有 0 心的对时没有折叠那一行', p => {
    p.push({ multiPets: true, friendship: ROWS })
    const t = p.$('friendZeroToggle')
    assert(!t || hidden(t), '全部有心时不该有「还有 N 对」')
  }],
  ['友谊：整张卡片收起记得住', p => {
    p.push({ multiPets: true, friendship: ROWS })
    const t = p.$('friendToggle')
    assert(t && t.textContent.includes('她们的友谊') && t.getAttribute('aria-expanded') === 'true', '标题该是能点的按钮、默认展开')
    click(t)
    assert(hidden(p.$('friendRows')) && t.getAttribute('aria-expanded') === 'false', '点了该收起')
    p.push({ multiPets: true, friendship: ROWS })
    assert(hidden(p.$('friendRows')), '重新推数据后照旧收着')
    const again = makePage()
    for (const [k, v] of p.store) again.store.set(k, v)
    again.push({ multiPets: true, friendship: ROWS })
    assert(hidden(again.$('friendRows')), '重开设置窗口后照旧收着')
    click(again.$('friendToggle'))
    assert(!hidden(again.$('friendRows')), '再点展开')
  }],
  ['没有记录：整块不显示', p => {
    p.push({ multiPets: true, friendship: [] })
    assert(hidden(p.$('friendship')), '空数组时友谊区该藏起来')
    p.push({ multiPets: true })
    assert(hidden(p.$('friendship')), '没推 friendship 时友谊区该藏起来')
  }],
  ['打开过再关上：友谊区还在但灰掉，选项收起', p => {
    p.push({ multiPets: true, friendship: ROWS })
    p.push({ multiPets: false, friendship: ROWS })
    assert(!hidden(p.$('friendship')), '打开过开关，关上后友谊区还该显示')
    assert(p.$('friendship').classList.contains('dim'), '关着时友谊区该灰掉')
    assert(hidden(p.$('mainPetRow')) && hidden(p.$('petsRestRow')), '关着时选项该收起')
    p.push({ multiPets: true, friendship: ROWS })
    assert(!p.$('friendship').classList.contains('dim'), '开着时不灰')
  }],
  ['「打开过」记得住：重开设置窗口，开关关着也显示友谊', p => {
    p.push({ multiPets: true, friendship: ROWS })
    const again = makePage()
    for (const [k, v] of p.store) again.store.set(k, v)
    again.push({ multiPets: false, friendship: ROWS })
    assert(!hidden(again.$('friendship')) && again.$('friendship').classList.contains('dim'), '重开后该记得打开过')
  }],
  ['主桌宠：下拉列出外壳给的角色；"" = 先来的当', p => {
    p.push({ multiPets: true, mainPet: '' })
    const sel = p.$('mainPetSelect')
    assert(sel.options.map(o => o.value).join() === 'claude,gpt,deepseek', '下拉角色不对：' + sel.options.map(o => o.value).join())
    assert(sel.options.map(o => o.textContent).join() === 'Claude,GPT,小鲸', '下拉名字不对')
    assert(p.q('input[name=mainPet][value=rule]').checked && !p.q('input[name=mainPet][value=fixed]').checked, '"" 该选中先来的当')
    p.push({ multiPets: true })
    assert(p.q('input[name=mainPet][value=rule]').checked, '没推 mainPet 时按先来的当')
  }],
  ['两个选项行不带 .sub（页头版本号那一行的灰色小字样式）', p => {
    p.push({ multiPets: true })
    for (const id of ['mainPetRow', 'petsRestRow']) assert(!p.$(id).classList.contains('sub') && !p.$(id).closest('.sub'), id + ' 撞上了 .sub 样式')
  }],
  ['没有角色可选：「固定为」灰掉', p => {
    p.push({ multiPets: true, characters: [] })
    assert(p.q('input[name=mainPet][value=fixed]').disabled && p.$('mainPetSelect').disabled, '下拉是空的，「固定为」该灰掉')
    p.push({ multiPets: true })
    assert(!p.q('input[name=mainPet][value=fixed]').disabled && !p.$('mainPetSelect').disabled, '有角色时不灰')
  }],
  ['心的颜色用页面的配色变量，深浅色各一份', () => {
    assert(!/\.heart[^{]*\{[^}]*#[0-9a-f]{3,6}/i.test(HTML), '.heart 里不该写死颜色')
    // 配色变量在共用样式 ui-base.css 里（设置页、卡册共用）
    const css = HTML + fs.readFileSync(path.join(WEB, 'ui-base.css'), 'utf8')
    assert((css.match(/--heart:\s*#[0-9a-f]{6}/gi) || []).length === 2, '浅色、深色各该定义一份 --heart')
  }],
  ['主桌宠：固定为某个角色', p => {
    p.push({ multiPets: true, mainPet: 'gpt' })
    assert(p.q('input[name=mainPet][value=fixed]').checked && p.$('mainPetSelect').value === 'gpt', '该选中固定为 GPT')
  }],
  ['主桌宠：点选项、换下拉发 set mainPet', p => {
    p.push({ multiPets: true, mainPet: '' })
    p.$('mainPetSelect').value = 'deepseek'
    click(p.q('input[name=mainPet][value=fixed]'))
    assert(JSON.stringify(p.posted.at(-1)) === JSON.stringify({ cmd: 'set', key: 'mainPet', value: 'deepseek' }), '点「固定为」该发下拉里的角色：' + JSON.stringify(p.posted.at(-1)))
    p.push({ multiPets: true, mainPet: 'deepseek' })
    click(p.q('input[name=mainPet][value=rule]'))
    assert(JSON.stringify(p.posted.at(-1)) === JSON.stringify({ cmd: 'set', key: 'mainPet', value: '' }), '点「先来的当」该发 ""')
    p.push({ multiPets: true, mainPet: '' })
    p.$('mainPetSelect').value = 'gpt'; p.$('mainPetSelect').onchange()
    assert(JSON.stringify(p.posted.at(-1)) === JSON.stringify({ cmd: 'set', key: 'mainPet', value: 'gpt' }), '换下拉该直接固定为那个角色')
  }],
  ['主桌宠：固定 GPT → 点「先来的当」→ 再点「固定为」：还是 GPT，不落回第一个（Claude）', p => {
    p.push({ multiPets: true, mainPet: 'gpt' })
    click(p.q('input[name=mainPet][value=rule]'))
    p.push({ multiPets: true, mainPet: '' })
    assert(p.$('mainPetSelect').value === 'gpt', '先来的当时下拉该留着 gpt：' + p.$('mainPetSelect').value)
    click(p.q('input[name=mainPet][value=fixed]'))
    assert(JSON.stringify(p.posted.at(-1)) === JSON.stringify({ cmd: 'set', key: 'mainPet', value: 'gpt' }), '再点固定为该发 gpt：' + JSON.stringify(p.posted.at(-1)))
  }],
  ['主桌宠：固定的角色不在了（删掉了）还列着，免得悄悄换掉', p => {
    p.push({ multiPets: true, mainPet: 'grok' })
    assert(p.$('mainPetSelect').value === 'grok', '下拉该显示 grok')
  }],
  ['点她打开对应应用：外壳支持时显示，默认双击，三档可切换', p => {
    const row = p.q('[data-only=appClick]'), on = () => [...p.$('appClick').children].filter(b => b.classList.contains('on')).map(b => b.dataset.v).join()
    p.push({})
    assert(row.classList.contains('hidden'), '其他平台隐藏此项')
    assert(on() === 'double', '默认该是双击')
    for (const v of ['off', 'double', 'single']) {
      p.push({ appClick: v })
      assert(!row.classList.contains('hidden') && on() === v, '显示当前点击方式 ' + v)
      click(p.q(`#appClick [data-v=${v}]`))
      assert(JSON.stringify(p.posted.at(-1)) === JSON.stringify({ cmd: 'set', key: 'appClick', value: v }), '保存新的点击方式 ' + v)
    }
  }],
  ['休息：默认 auto；点「一直留着」发 stay', p => {
    p.push({ multiPets: true })
    assert(p.q('input[name=petsRest][value=auto]').checked && !p.q('input[name=petsRest][value=stay]').checked, '默认该选干完活就休息')
    click(p.q('input[name=petsRest][value=stay]'))
    assert(JSON.stringify(p.posted.at(-1)) === JSON.stringify({ cmd: 'set', key: 'petsRest', value: 'stay' }), '该发 stay')
    p.push({ multiPets: true, petsRest: 'stay' })
    assert(p.q('input[name=petsRest][value=stay]').checked, '推回 stay 该选中')
    click(p.q('input[name=petsRest][value=auto]'))
    assert(JSON.stringify(p.posted.at(-1)) === JSON.stringify({ cmd: 'set', key: 'petsRest', value: 'auto' }), '该发 auto')
  }],
  ['什么时候在：「AI 程序开着就在」发 open，推回 open 选中；不认得的值当 auto', p => {
    p.push({ multiPets: true })
    click(p.q('input[name=petsRest][value=open]'))
    assert(JSON.stringify(p.posted.at(-1)) === JSON.stringify({ cmd: 'set', key: 'petsRest', value: 'open' }), '该发 open')
    p.push({ multiPets: true, petsRest: 'open' })
    assert(p.q('input[name=petsRest][value=open]').checked && !p.q('input[name=petsRest][value=auto]').checked, '推回 open 该选中')
    p.push({ multiPets: true, petsRest: 'whatever' })
    assert(p.q('input[name=petsRest][value=auto]').checked, '不认得的值该当 auto')
  }],
  ['新功能页：QQ 群一直在最下面，不跟着某一版（旧版本收起来也看得到）', p => {
    p.push({ appVersion: '1.3.9', whatsNewSeen: '1.3.9' })
    const list = p.$('newsList')
    const qq = list.querySelector('.news-qq')
    assert(qq && qq.textContent.includes('QQ 交流群') && qq.querySelector('button.qq-copy'), '没有 QQ 群那一行')
    assert(list.querySelectorAll('button.qq-copy').length === 1, 'QQ 群按钮不止一个')
    const kids = list.children
    assert(kids[kids.length - 2] === qq && kids[kids.length - 1].classList.contains('news-more'), 'QQ 群该在「更早的更新记录」上面')
  }],
  ['谁来演：固定一个角色时收起两个「跟随」；几个 AI 各显示一只时整行收起', p => {
    const rule = p.q('input[name=soloPet][value=rule]'), fixed = p.q('input[name=soloPet][value=fixed]'), sel = p.$('soloPetSelect')
    p.push({ character: 'gpt' })
    assert(rule.checked && !fixed.checked && !hidden(p.$('soloPetRow')) && !hidden(p.q('input[data-key=followApps]')), '默认该是「跟着 AI 换人」')
    assert(sel.value === 'gpt', '下拉该默认选着现在这只：' + sel.value)
    click(fixed)
    assert(JSON.stringify(p.posted.at(-1)) === JSON.stringify({ cmd: 'set', key: 'soloPet', value: 'gpt' }), '固定：' + JSON.stringify(p.posted.at(-1)))
    p.push({ character: 'gpt', soloPet: 'gpt' })
    assert(fixed.checked && !rule.checked && hidden(p.q('input[data-key=followApps]')) && hidden(p.q('input[data-key=followEvents]')), '固定后两个「跟随」该收起')
    sel.value = 'deepseek'; sel.onchange()
    assert(JSON.stringify(p.posted.at(-1)) === JSON.stringify({ cmd: 'set', key: 'soloPet', value: 'deepseek' }), '换下拉：' + JSON.stringify(p.posted.at(-1)))
    click(rule)
    assert(JSON.stringify(p.posted.at(-1)) === JSON.stringify({ cmd: 'set', key: 'soloPet', value: '' }), '改回跟着 AI：' + JSON.stringify(p.posted.at(-1)))
    p.push({ multiPets: true })
    assert(hidden(p.$('soloPetRow')) && !hidden(p.q('input[data-key=followApps]')), '几个 AI 各显示一只时该收起「谁来演」')
  }],
  ['打开哪个应用：每个角色各记各的；列表没到、程序删了也显示选的是谁；关掉点她打开时收起', p => {
    const row = p.$('appTargetRow'), who = p.$('appTargetPet'), sel = p.$('appTarget')
    const last = () => JSON.stringify(p.posted.at(-1))
    p.push({ character: 'gpt' }); assert(hidden(row), '旧外壳没有 appTargets，该收起')
    p.push({ character: 'gpt', appClick: 'double', appTargets: { gpt: { id: 'old', name: '删掉的程序' } } })
    assert(!hidden(row) && who.value === 'gpt' && sel.value === 'old', '列表没到也该显示选过的：' + who.value + ' ' + sel.value)
    p.ctx.setApps([{ id: 'a.qoder', name: 'Qoder' }, { id: 'b.zed', name: 'Zed' }, { id: '', name: '坏的' }])
    assert(sel.options.map(o => o.textContent).join() === '自动,删掉的程序,Qoder,Zed', '选项：' + sel.options.map(o => o.textContent))
    who.value = 'deepseek'; who.onchange()
    assert(sel.value === '' && sel.options.length === 3, '换角色后该是自动：' + sel.value)
    sel.value = 'a.qoder'; sel.onchange()
    assert(last() === JSON.stringify({ cmd: 'appTarget', character: 'deepseek', app: { id: 'a.qoder', name: 'Qoder' } }), '选应用：' + last())
    p.push({ character: 'gpt', appClick: 'double', appTargets: { deepseek: { id: 'a.qoder', name: 'Qoder' } } })
    assert(who.value === 'deepseek' && sel.value === 'a.qoder', '推状态后该留在刚才选的角色上')
    sel.value = ''; sel.onchange()
    assert(last() === JSON.stringify({ cmd: 'appTarget', character: 'deepseek', app: null }), '改回自动：' + last())
    p.push({ character: 'gpt', appClick: 'off', appTargets: {} }); assert(hidden(row), '关着时该收起')
    p.ctx.showTab('character'); assert(last() === JSON.stringify({ cmd: 'listApps' }), '打开角色页该要列表：' + last())
  }],
  ['Kimi 可以打开 OpenCode 或 Qoder，缺失项只调起手选，对话框取消不清空绑定', p => {
    const who = p.$('appTargetPet'), sel = p.$('appTarget')
    const choose = key => { sel.value = key; sel.onchange(); return p.posted.at(-1) }
    const labels = () => sel.options.map(o => o.textContent)
    const pets = [{ id: 'kimi', name: 'Kimi' }, { id: 'gpt', name: 'GPT' }]
    const state = { characters: pets, character: 'kimi', appClick: 'double', appTargets: {} }
    p.push(state)
    p.ctx.setApps([], true)
    assert(labels().join() === '自动,OpenCode（未检测到）,Qoder（未检测到）,Cursor（未检测到）,Trae（未检测到）,选择其他应用…', labels())
    const missing = choose('pick:OpenCode')
    assert(missing.cmd === 'pickApp' && missing.character === 'kimi' && sel.value === '', '缺失时应手选，取消后回到自动')
    const op = { id: 'op', name: 'OpenCode Desktop' }, q = { id: 'cn', name: 'Qoder CN IDE' }
    p.ctx.setApps([{ id: 'kimiapp', name: 'Kimi' }, q, op], true)
    assert(labels().join() === '自动,OpenCode Desktop,Qoder CN IDE,Cursor（未检测到）,Trae（未检测到）,Kimi,选择其他应用…', labels())
    const set = choose('op')
    assert(set.cmd === 'appTarget' && set.character === 'kimi' && set.app.id === 'op', 'Kimi → OpenCode')
    p.push({ ...state, appTargets: { kimi: op } })
    const browse = choose('pick:other')
    assert(browse.cmd === 'pickApp' && browse.character === 'kimi' && sel.value === 'op', '手选前保留绑定')
    const change = choose('cn')
    assert(change.character === 'kimi' && change.app.id === 'cn', 'Kimi → Qoder')
    p.ctx.setApps([q], true)
    assert(sel.value === op.id && labels().includes('OpenCode Desktop（已选，未检测到）') && !labels().includes('OpenCode（未检测到）'), '卸载后保留绑定并标注，不能重复列出')
    const manual = { id: 'local:123', name: 'OpenCode', manual: true }
    p.ctx.setApps([q], true)
    p.push({ ...state, appTargets: { kimi: manual } })
    assert(sel.value === manual.id && !labels().some(l => l === 'OpenCode（未检测到）'), '手选后不再显示同名缺失项')
    who.value = 'gpt'; who.onchange()
    assert(sel.value === '' && labels().includes('OpenCode（未检测到）'), '另一只桌宠保持自动')
    p.ctx.setApps([{ id: 'oc', name: '编程助手', exe: 'opencode.exe' }, q], true)
    assert(!labels().includes('OpenCode（未检测到）'), 'Windows 按 exe 去重')
    const other = choose('cn')
    assert(other.character === 'gpt' && other.app.id === 'cn', 'GPT → Qoder')
    assert(choose('').app === null, '手动改回自动')
  }],
  ['现有开关照旧', p => {
    p.push({ followApps: true })
    const f = p.q('input[data-key=followApps]')
    assert(f.checked, 'followApps 该是开的')
    click(f)
    assert(JSON.stringify(p.posted.at(-1)) === JSON.stringify({ cmd: 'set', key: 'followApps', value: false }), 'followApps 消息变了')
  }],
  // 久坐、喝水提醒（「通用」页；设计见 docs/superpowers/specs/2026-11-17-break-reminders-design.md）
  ['久坐、喝水提醒：两行在「通用」页，下拉选项 30–120 分钟，按 state 显示', p => {
    for (const [sw, sel] of [['sitRemind', 'sitEvery'], ['waterRemind', 'waterEvery']]) {
      const box = p.q(`input[data-key=${sw}]`); assert(box, '没有开关 ' + sw)
      assert(box.closest('.card').dataset.tab === 'general', sw + ' 不在「通用」页')
      assert(box.closest('.item') === p.$(sel)?.closest('.item'), sel + ' 下拉和开关不在同一行')
      const opts = p.$(sel).children.map(o => o.value)
      assert(JSON.stringify(opts) === JSON.stringify(['30', '45', '60', '90', '120']), sel + ' 选项不对：' + opts)
    }
    p.push({ sitRemind: false, sitEvery: 45, waterRemind: true, waterEvery: 90 })
    assert(p.$('sitEvery').value === '45' && p.$('waterEvery').value === '90', '下拉没按 state 显示：' + p.$('sitEvery').value + ' ' + p.$('waterEvery').value)
    assert(!p.q('input[data-key=sitRemind]').checked && p.q('input[data-key=waterRemind]').checked, '开关没按 state 显示')
  }],
  ['久坐、喝水提醒：换间隔发数字', p => {
    p.push({ waterRemind: true, waterEvery: 60 })
    p.$('waterEvery').value = '30'; p.$('waterEvery').onchange()
    assert(JSON.stringify(p.posted.at(-1)) === JSON.stringify({ cmd: 'set', key: 'waterEvery', value: 30 }), '该发数字 30：' + JSON.stringify(p.posted.at(-1)))
    p.$('sitEvery').value = '120'; p.$('sitEvery').onchange()
    assert(JSON.stringify(p.posted.at(-1)) === JSON.stringify({ cmd: 'set', key: 'sitEvery', value: 120 }), '该发数字 120')
  }],
  ['久坐、喝水提醒：外壳没给间隔时显示默认 45 / 60', p => {
    p.push({})
    assert(p.$('sitEvery').value === '45' && p.$('waterEvery').value === '60', '默认值不对：' + p.$('sitEvery').value + ' ' + p.$('waterEvery').value)
  }],
  ['随机换衣服：模式切换与自定义间隔显示及夹值', p => {
    const chars = [{ id: 'claude', name: 'Claude', skins: [{ id: 'hoodie', name: '卫衣' }] }, { id: 'gpt', name: 'GPT' }]
    p.push({ characters: chars, randomOutfit: false })
    assert(hidden(p.$('randomOutfitModeRow')), '关着时应隐藏时机行')
    assert(hidden(p.$('randomOutfitMinutesRow')), '关着时应隐藏间隔行')
    p.push({ characters: chars, randomOutfit: true, randomOutfitMode: 'switch', randomOutfitMinutes: 30 })
    assert(!hidden(p.$('randomOutfitModeRow')), '开启时应显示时机行')
    assert(hidden(p.$('randomOutfitMinutesRow')), 'switch 模式应隐藏间隔行')
    p.$('randomOutfitMode').children[1].onclick()
    assert(JSON.stringify(p.posted.at(-1)) === JSON.stringify({ cmd: 'set', key: 'randomOutfitMode', value: 'interval' }), '应发 interval 模式')
    p.push({ characters: chars, randomOutfit: true, randomOutfitMode: 'interval', randomOutfitMinutes: 20 })
    assert(!hidden(p.$('randomOutfitMinutesRow')), 'interval 模式应显示间隔行')
    assert(p.$('randomOutfitMinutes').value === '20', '间隔应按 state 显示 20')
    p.$('randomOutfitMinutes').value = '2'; p.$('randomOutfitMinutes').onchange()
    assert(p.$('randomOutfitMinutes').value === '5', '下限应夹为 5')
    assert(JSON.stringify(p.posted.at(-1)) === JSON.stringify({ cmd: 'set', key: 'randomOutfitMinutes', value: 5 }), '应发归一化后的 5')
    p.$('randomOutfitMinutes').value = '9999'; p.$('randomOutfitMinutes').onchange()
    assert(p.$('randomOutfitMinutes').value === '1440', '上限应夹为 1440')
    assert(JSON.stringify(p.posted.at(-1)) === JSON.stringify({ cmd: 'set', key: 'randomOutfitMinutes', value: 1440 }), '应发归一化后的 1440')
    p.$('randomOutfitMinutes').value = 'abc'; p.$('randomOutfitMinutes').onchange()
    assert(p.$('randomOutfitMinutes').value === '30', '非法值应回退 30')
    p.ctx.goSetting({ tab: 'character', key: 'randomOutfitMinutes' })
    assert(p.$('randomOutfitMinutesRow').classList.contains('flash'), 'goSetting 应高亮间隔行')
  }],
]

if (require.main !== module) module.exports = { makePage, click, hidden }   // skin_packs_page_test.cjs 也用这套假页面
else {
  let failed = 0
  for (const [name, run] of cases) {
    try { run(makePage()); console.log('ok  ', name) }
    catch (e) { failed++; console.log('FAIL', name, '—', e.message) }
  }
  console.log(`${cases.length - failed}/${cases.length} 通过`)
  process.exit(failed ? 1 : 0)
}
