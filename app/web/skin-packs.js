// 皮肤按需下载：安装包只带皮肤目录（web/skins/catalog.json）和展示图，图要用户点了才下。
// 判断都在这里，两端外壳只管下载、校验、装好。设计见 docs/superpowers/specs/2026-12-17-皮肤按需下载-design.md
//   merge：设置页用，把没下载的皮肤并进衣服列表
//   createQueue：桌宠页面用（它一直开着，设置窗口关了下载也继续），管排队、重试、取消、自动更新、下完换不换
// packs 是外壳给的 { catalog, installed: { 皮肤 id: 版本 } }，没有皮肤目录（Linux、旧外壳）时是 null
;(function (root) {
  const KIND = 'skin'

  function merge(characters, packs, rows) {
    const skins = packs?.catalog?.skins
    if (!skins) return characters
    return characters.map(c => {
      const missing = skins.filter(s => s.skinOf === c.id && !c.skins?.some(k => k.id === s.id))
      if (!missing.length) return c
      const own = c.skins?.length ? c.skins : [{ id: '', name: c.outfit || '原版', images: c.images }]
      return { ...c, skins: [...own, ...missing.map(s => ({
        id: s.id, name: s.skinName, missing: true, size: s.size, row: rows?.[s.id] || null,
        images: { portrait: `skins/${s.id}/portrait.webp`, 'portrait-card': `skins/${s.id}/portrait-card.webp` },
      }))] }
    })
  }

  function missing(characters, packs) {
    const skins = packs?.catalog?.skins
    if (!skins) return { ids: [], totalSize: 0 }
    const ids = []
    let totalSize = 0
    for (const s of skins) {
      const c = characters?.find(x => x.id === s.skinOf)
      if (!c || c.skins?.some(k => k.id === s.id)) continue
      ids.push(s.id)
      totalSize += Number(s.size) || 0
    }
    return { ids, totalSize }
  }

  function createQueue({ send, wear, report }) {
    let packs = null, cur = null, waiting = []   // { id, user, tries, cancelling }；user = 用户点的（排前面、显示进度）
    let wish = null                               // 下完要换上的那套：只认最后点的，中途手动换了别的就不换
    const rows = {}, updated = new Set()          // updated：这次启动已经试过自动更新的
    const skinOf = id => packs?.catalog?.skins?.find(s => s.id === id)
    const row = (id, v) => { if (v) rows[id] = { pct: null, error: null, ...v }; else delete rows[id]; report({ ...rows }) }

    function start() {
      const s = skinOf(cur.id)
      send({ packGet: { kind: KIND, id: s.id, version: s.version, tag: packs.catalog.tag, parts: [{ file: s.file, size: s.size, sha256: s.sha256 }] } })
    }
    function next() {
      if (cur || !waiting.length) return
      cur = waiting.shift()
      if (!skinOf(cur.id)) { cur = null; return next() }
      if (cur.user) row(cur.id, { state: 'downloading', pct: 0 })
      start()
    }
    function add(item) {
      // 用户点的排在自动更新前面
      const at = item.user ? waiting.findIndex(w => !w.user) : -1
      if (at < 0) waiting.push(item); else waiting.splice(at, 0, item)
    }

    return {
      setPacks(p) {
        packs = p
        for (const s of p?.catalog?.skins || []) {
          const have = p.installed?.[s.id]
          if (have === undefined || have === s.version || updated.has(s.id)) continue
          updated.add(s.id)
          if (cur?.id !== s.id && !waiting.some(w => w.id === s.id)) add({ id: s.id, user: false, tries: 0 })
        }
        next()
      },
      get(id) {
        if (!skinOf(id)) return
        wish = id
        if (cur?.id === id && !cur.cancelling) {
          if (!cur.user) { cur.user = true; row(id, { state: 'downloading', pct: 0 }) }
          return
        }
        if (waiting.some(w => w.id === id && w.user)) return
        waiting = waiting.filter(w => w.id !== id)
        add({ id, user: true, tries: 0 })
        row(id, { state: 'queued' })
        next()
      },
      getAll(ids) {
        const list = Array.isArray(ids) ? ids
          : (packs?.catalog?.skins || []).filter(s => {
            const have = packs?.installed?.[s.id]
            return have === undefined || have === 'bad'
          }).map(s => s.id)
        for (const id of list) {
          if (!skinOf(id)) continue
          if (cur?.id === id && !cur.cancelling) {
            if (!cur.user) { cur.user = true; cur.batch = true; row(id, { state: 'downloading', pct: 0 }) }
            continue
          }
          if (waiting.some(w => w.id === id && w.user)) continue
          waiting = waiting.filter(w => w.id !== id)
          add({ id, user: true, batch: true, tries: 0 })
          row(id, { state: 'queued' })
        }
        next()
      },
      cancel(id) {
        if (wish === id) wish = null
        if (waiting.some(w => w.id === id)) { waiting = waiting.filter(w => w.id !== id); row(id, null); return }
        if (cur?.id === id && !cur.cancelling) { cur.cancelling = true; send({ packCancel: { kind: KIND, id } }) }
        else if (rows[id] && cur?.id !== id) row(id, null)   // 失败了停在那里的：收起提示
      },
      cancelAll() {
        wish = null
        for (const w of waiting) if (w.user) delete rows[w.id]
        waiting = waiting.filter(w => !w.user)
        for (const id of Object.keys(rows)) if (cur?.id !== id) delete rows[id]
        if (cur?.user && !cur.cancelling) { cur.cancelling = true; send({ packCancel: { kind: KIND, id: cur.id } }) }
        report({ ...rows })
      },
      /// 用户自己换了衣服或角色：下完只装好，不抢着换
      manual() { wish = null },
      onState(m) {
        if (m?.kind !== KIND || !cur || m.id !== cur.id) return
        const { id, user, cancelling } = cur
        if (m.state === 'downloading' || m.state === 'installing') {
          if (user && !cancelling) row(id, { state: m.state, pct: m.pct ?? null })
          return
        }
        if (m.state === 'failed' && !cancelling && cur.tries === 0 && m.error !== 'space') { cur.tries = 1; start(); return }
        if (m.state === 'failed' && !cancelling && m.error === 'space') {
          for (const w of waiting) if (w.batch) delete rows[w.id]
          waiting = waiting.filter(w => !w.batch)
        }
        cur = null
        const again = waiting.some(w => w.id === id)   // 取消以后又点了一次，还排着
        if (user && !again) row(id, m.state === 'failed' && !cancelling ? { state: 'failed', error: m.error || 'network' } : null)
        if (m.state === 'done' && wish === id) { wish = null; wear(skinOf(id).skinOf, id) }
        next()
      },
    }
  }

  const api = { merge, missing, createQueue }
  root.SkinPacks = api
  if (typeof module !== 'undefined') module.exports = api
})(typeof window !== 'undefined' ? window : globalThis)
