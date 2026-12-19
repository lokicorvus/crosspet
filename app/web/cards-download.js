// 卡册弹包下载：索引 + 已装版本 + 程序版本 → 每一弹该显示什么；再加一个下载队列。
// 判断都在这里，两端外壳只管下载、校验、装好。队列的规矩同 skin-packs.js（只是没有换装、自动更新）。
//   rows：卡册页用。state：ready（装着且最新）/ get（没装）/ update（装着旧版，旧的照常能开）/ tooOld（要先更新 CrossPet）
//   createQueue：管排队、重试、取消，一次只下一个
;(function (root) {
  const KIND = 'cards'

  // 同 app/mac/App+Update.swift 的 isNewer：先比 主.次.补丁；一样时正式版比测试版新；测试版按后缀逐段比
  function parse(v) {
    const s = String(v ?? '').replace(/^[vV\s]+|\s+$/g, '')
    const i = s.indexOf('-')
    const core = (i < 0 ? s : s.slice(0, i)).split('.').map(x => parseInt(x, 10) || 0)
    const pre = i < 0 ? [] : s.slice(i + 1).split('.')
    return { core, pre }
  }
  const isNum = x => /^\d+$/.test(x)
  function compareVersion(a, b) {
    const x = parse(a), y = parse(b)
    for (let i = 0; i < Math.max(x.core.length, y.core.length, 3); i++) {
      const p = x.core[i] || 0, q = y.core[i] || 0
      if (p !== q) return p > q ? 1 : -1
    }
    if (!x.pre.length || !y.pre.length) return x.pre.length === y.pre.length ? 0 : (x.pre.length ? -1 : 1)
    for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
      if (i >= x.pre.length) return -1
      if (i >= y.pre.length) return 1
      const p = x.pre[i], q = y.pre[i]
      if (p === q) continue
      if (isNum(p) && isNum(q)) return Number(p) > Number(q) ? 1 : -1
      if (isNum(p)) return -1   // 数字段比文字段小（semver 规则）
      if (isNum(q)) return 1
      return p > q ? 1 : -1
    }
    return 0
  }

  const nameOf = id => `第 ${(String(id).match(/(\d+)$/)?.[1] || '').replace(/^0+(?=\d)/, '')} 弹`

  function rows(index, installed, app) {
    installed = installed || {}
    const out = []
    const seen = new Set()
    for (const s of index?.sets || []) {
      seen.add(s.id)
      const have = installed[s.id]
      let state
      if (have === undefined) state = 'get'
      else if (have !== s.version) state = 'update'
      else state = 'ready'
      if (state !== 'ready' && s.minApp && compareVersion(s.minApp, app) > 0) state = 'tooOld'
      out.push({ id: s.id, name: s.name || nameOf(s.id), state, size: s.size || 0, version: s.version, parts: s.parts || [], update: state === 'update' })
    }
    for (const id of Object.keys(installed)) {
      if (seen.has(id)) continue
      out.push({ id, name: nameOf(id), state: 'ready', size: 0, version: installed[id], parts: [], update: false })
    }
    return out
  }

  function createQueue({ send, report }) {
    let cur = null, waiting = []   // { r: rows() 的一行, tries, cancelling }
    const state = {}
    const row = (id, v) => { if (v) state[id] = { pct: null, error: null, ...v }; else delete state[id]; report({ ...state }) }

    function start() {
      const { id, version, parts, tag } = cur.r
      send({ packGet: { kind: KIND, id, version, tag: tag || 'packs', parts } })
    }
    function next() {
      if (cur || !waiting.length) return
      cur = waiting.shift()
      row(cur.r.id, { state: 'downloading', pct: 0 })
      start()
    }

    return {
      add(r) {
        if (!r?.id) return
        if (cur?.r.id === r.id && !cur.cancelling) return
        if (waiting.some(w => w.r.id === r.id)) return
        waiting.push({ r, tries: 0, cancelling: false })
        row(r.id, { state: 'queued' })
        next()
      },
      cancel(id) {
        if (waiting.some(w => w.r.id === id)) { waiting = waiting.filter(w => w.r.id !== id); row(id, null); return }
        if (cur?.r.id === id && !cur.cancelling) { cur.cancelling = true; send({ packCancel: { kind: KIND, id } }) }
        else if (state[id] && cur?.r.id !== id) row(id, null)   // 失败了停在那里的：收起提示
      },
      onState(m) {
        if (m?.kind !== KIND || !cur || m.id !== cur.r.id) return
        const { r, cancelling } = cur
        if (m.state === 'downloading' || m.state === 'installing') {
          if (!cancelling) row(r.id, { state: m.state, pct: m.pct ?? null })
          return
        }
        if (m.state === 'failed' && !cancelling && cur.tries === 0 && m.error !== 'space') { cur.tries = 1; start(); return }
        cur = null
        const again = waiting.some(w => w.r.id === r.id)   // 取消以后又点了一次，还排着
        if (!again) row(r.id, m.state === 'failed' && !cancelling ? { state: 'failed', error: m.error || 'network' } : null)
        next()
      },
    }
  }

  const api = { rows, createQueue, compareVersion }
  root.CardsDownload = api
  if (typeof module !== 'undefined') module.exports = api
})(typeof window !== 'undefined' ? window : globalThis)
