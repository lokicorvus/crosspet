// CrossPet 云同步（GitHub Secret Gist）：纯函数模块，零 DOM / 网络依赖。
// 采用按设备分桶的增量 CRDT（Per-Device Delta Bucket），首次合并多台独立玩过的设备时无损累加，
// 后续反复同步严格幂等不重复累加；见面礼（gift: 500）全局取 max 只算一次，领包冷却取最新防互刷。
;(function (root) {
  const Notebook = root.Notebook || (typeof require === 'function' ? require('./notebook.js') : null)
  const Diary = root.NotebookDiary || (typeof require === 'function' ? require('./notebook-diary.js') : null)
  const Rewards = root.Rewards || (typeof require === 'function' ? require('./rewards.js') : null)
  const CardsStore = root.CardsStore || (typeof require === 'function' ? require('./cards-store.js') : null)
  const Friendship = root.Friendship || (typeof require === 'function' ? require('./friendship.js') : null)

  const SCHEMA_VERSION = 1
  const GIST_DESCRIPTION = 'CrossPet Cloud Sync'
  const GIST_FILES = {
    meta: 'crosspet-meta.json',
    notebook: 'crosspet-notebook.json',
    cards: 'crosspet-cards.json',
    friendship: 'crosspet-friendship.json',
    settings: 'crosspet-settings.json',
  }
  const SYNC_SETTING_KEYS = [
    'names', 'skins', 'peakSkins', 'randomOutfit', 'language',
    'quotaStyle', 'peakStyle', 'aura', 'multiPets', 'petsRest',
    'mainPet', 'soloPet', 'showName', 'showMinis', 'minisFrom',
    'miniSlots', 'miniSkip', 'eggs', 'sitRemind', 'sitEvery',
    'waterRemind', 'waterEvery', 'powerSave', 'noSleep',
    'quotaAggregate', 'codexResets', 'geminiResets',
    'taskSound', 'askSound', 'cardSounds',
  ]
  const PACK_MS = Rewards ? Rewards.PACK_MS : 3_600_000
  const CHAT_KEEP = Notebook ? Notebook.CHAT_KEEP : 30
  const DAY_RE = /^\d{4}-\d{2}-\d{2}$/
  const NOTE_COUNTERS = ['rounds', 'workMs', 'minutes', 'pats', 'pokes', 'angry', 'before']

  const isObj = x => x !== null && typeof x === 'object' && !Array.isArray(x)
  const own = (o, k) => (isObj(o) && Object.hasOwn(o, k) ? o[k] : undefined)
  const safeKey = k => typeof k === 'string' && k.length > 0 && k !== '__proto__' && k !== 'constructor' && k !== 'prototype'
  const num = x => (typeof x === 'number' && Number.isFinite(x) && x > 0 ? x : 0)
  const int0 = x => (typeof x === 'number' && Number.isInteger(x) && x > 0 ? x : 0)
  const minPos = (a, b) => {
    const x = num(a), y = num(b)
    if (!x) return y
    if (!y) return x
    return Math.min(x, y)
  }
  const parseJson = text => {
    if (typeof text !== 'string' || !text.trim()) return null
    try {
      const v = JSON.parse(text)
      return isObj(v) ? v : null
    } catch {
      return null
    }
  }
  const stableJson = x => {
    if (x === null || typeof x !== 'object') return JSON.stringify(x)
    if (Array.isArray(x)) return '[' + x.map(stableJson).join(',') + ']'
    const keys = Object.keys(x).filter(k => x[k] !== undefined).sort()
    return '{' + keys.map(k => JSON.stringify(k) + ':' + stableJson(x[k])).join(',') + '}'
  }

  // ---- Gist 发现 / 解析 ----

  function findSyncGist(gists) {
    if (!Array.isArray(gists)) return null
    const hits = gists.filter(g => g && g.public === false && isObj(g.files) && Object.hasOwn(g.files, GIST_FILES.meta))
    if (!hits.length) return null
    hits.sort((a, b) => {
      const ta = String(a.updated_at || a.created_at || '')
      const tb = String(b.updated_at || b.created_at || '')
      return ta < tb ? 1 : ta > tb ? -1 : 0
    })
    return hits[0]
  }

  function truncatedFiles(gist) {
    if (!gist || !isObj(gist.files)) return []
    const out = []
    for (const name of Object.values(GIST_FILES)) {
      const f = own(gist.files, name)
      if (f && f.truncated === true && typeof f.raw_url === 'string' && f.raw_url) {
        out.push({ name, rawUrl: f.raw_url })
      }
    }
    return out
  }

  function parseRemoteGist(gist, rawOverrides = {}) {
    if (!gist || !isObj(gist.files)) return null
    const read = name => {
      if (isObj(rawOverrides) && Object.hasOwn(rawOverrides, name)) return parseJson(rawOverrides[name])
      const f = own(gist.files, name)
      return f && typeof f.content === 'string' ? parseJson(f.content) : null
    }
    return {
      meta: read(GIST_FILES.meta),
      notebook: read(GIST_FILES.notebook),
      cards: read(GIST_FILES.cards),
      friendship: read(GIST_FILES.friendship),
      settings: read(GIST_FILES.settings),
    }
  }

  function filterSyncSettings(settings) {
    const out = {}
    if (!isObj(settings)) return out
    for (const k of SYNC_SETTING_KEYS) {
      if (Object.hasOwn(settings, k) && settings[k] !== undefined) out[k] = settings[k]
    }
    return out
  }

  // ---- Notebook CRDT ----

  function blankNoteBucket() {
    return { chars: {}, pairs: {}, rewardsWorkMs: 0 }
  }

  function cleanNoteBucket(raw) {
    const out = blankNoteBucket()
    if (!isObj(raw)) return out
    for (const [ch, r] of Object.entries(isObj(raw.chars) ? raw.chars : {})) {
      if (!safeKey(ch) || !isObj(r)) continue
      const c = {}
      for (const k of NOTE_COUNTERS) {
        const v = num(r[k])
        if (v) c[k] = v
      }
      const days = {}
      for (const [d, n] of Object.entries(isObj(r.days) ? r.days : {})) {
        if (DAY_RE.test(d) && int0(n)) days[d] = int0(n)
      }
      if (Object.keys(days).length) c.days = days
      if (Object.keys(c).length) out.chars[ch] = c
    }
    for (const [pk, p] of Object.entries(isObj(raw.pairs) ? raw.pairs : {})) {
      if (!safeKey(pk) || !isObj(p)) continue
      const m = num(p.minutes)
      if (m) out.pairs[pk] = { minutes: m }
    }
    out.rewardsWorkMs = num(raw.rewardsWorkMs)
    return out
  }

  function addNoteBucket(target, bucket) {
    for (const [ch, r] of Object.entries(bucket.chars || {})) {
      const dst = target.chars[ch] || (target.chars[ch] = {})
      for (const k of NOTE_COUNTERS) {
        const v = num(r[k])
        if (v) dst[k] = (dst[k] || 0) + v
      }
      if (isObj(r.days)) {
        const days = dst.days || (dst.days = {})
        for (const [d, n] of Object.entries(r.days)) {
          if (DAY_RE.test(d) && int0(n)) days[d] = (days[d] || 0) + int0(n)
        }
      }
    }
    for (const [pk, p] of Object.entries(bucket.pairs || {})) {
      const dst = target.pairs[pk] || (target.pairs[pk] = { minutes: 0 })
      dst.minutes += num(p.minutes)
    }
    target.rewardsWorkMs += num(bucket.rewardsWorkMs)
  }

  function noteBucketFromDelta(prevBucket, localNote, baseOther) {
    const prev = cleanNoteBucket(prevBucket)
    const loc = isObj(localNote) ? localNote : {}
    const base = isObj(baseOther) ? baseOther : blankNoteBucket()
    const out = blankNoteBucket()
    const chars = new Set([
      ...Object.keys(prev.chars),
      ...Object.keys(isObj(loc.chars) ? loc.chars : {}),
    ])
    for (const ch of chars) {
      if (!safeKey(ch)) continue
      const p = own(prev.chars, ch) || {}
      const l = own(loc.chars, ch) || {}
      const b = own(base.chars, ch) || {}
      const c = {}
      for (const k of NOTE_COUNTERS) {
        const val = Math.max(num(p[k]), num(l[k]) - num(b[k]))
        if (val) c[k] = val
      }
      const dKeys = new Set([
        ...Object.keys(isObj(p.days) ? p.days : {}),
        ...Object.keys(isObj(l.days) ? l.days : {}),
      ])
      const days = {}
      for (const d of dKeys) {
        if (!DAY_RE.test(d)) continue
        const val = Math.max(int0(own(p.days, d)), int0(own(l.days, d)) - int0(own(b.days, d)))
        if (val) days[d] = val
      }
      if (Object.keys(days).length) c.days = days
      if (Object.keys(c).length) out.chars[ch] = c
    }
    const pKeys = new Set([
      ...Object.keys(prev.pairs),
      ...Object.keys(isObj(loc.pairs) ? loc.pairs : {}),
    ])
    for (const pk of pKeys) {
      if (!safeKey(pk)) continue
      const val = Math.max(num(own(prev.pairs, pk)?.minutes), num(own(loc.pairs, pk)?.minutes) - num(own(base.pairs, pk)?.minutes))
      if (val) out.pairs[pk] = { minutes: val }
    }
    const locWork = isObj(loc.rewards?.work) ? int0(loc.rewards.work.got) * PACK_MS + num(loc.rewards.work.ms) : 0
    out.rewardsWorkMs = Math.max(prev.rewardsWorkMs, locWork - num(base.rewardsWorkMs))
    return out
  }

  function mergeBusiest(a, b, days) {
    let best = null
    const consider = x => {
      if (!x || typeof x.date !== 'string' || !DAY_RE.test(x.date) || !int0(x.rounds)) return
      if (!best || x.rounds > best.rounds || (x.rounds === best.rounds && x.date < best.date)) {
        best = { date: x.date, rounds: int0(x.rounds) }
      }
    }
    consider(a)
    consider(b)
    for (const [d, n] of Object.entries(isObj(days) ? days : {})) {
      consider({ date: d, rounds: n })
    }
    return best
  }

  function mergeMilestones(a, b) {
    const out = {}
    for (const src of [a, b]) {
      if (!isObj(src)) continue
      for (const [k, d] of Object.entries(src)) {
        if (!safeKey(k) || typeof d !== 'string' || !DAY_RE.test(d)) continue
        if (!out[k] || d < out[k]) out[k] = d
      }
    }
    return out
  }

  function mergeWorkMeta(a, b) {
    const x = isObj(a) && typeof a.day === 'string' && DAY_RE.test(a.day) ? { day: a.day, n: int0(a.n) } : { day: null, n: 0 }
    const y = isObj(b) && typeof b.day === 'string' && DAY_RE.test(b.day) ? { day: b.day, n: int0(b.n) } : { day: null, n: 0 }
    if (!x.day) return y
    if (!y.day) return x
    if (x.day > y.day) return x
    if (y.day > x.day) return y
    return { day: x.day, n: Math.max(x.n, y.n) }
  }

  function mergeChats(a, b) {
    const seen = new Set()
    const out = []
    for (const c of [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]) {
      if (!c || !Number.isFinite(c.t) || !Array.isArray(c.lines) || seen.has(c.t)) continue
      seen.add(c.t)
      out.push(c)
    }
    out.sort((x, y) => y.t - x.t)
    return out.slice(0, CHAT_KEEP)
  }

  function buildNotebookState(devicesMap, shared, localNote, nowMs) {
    const sum = blankNoteBucket()
    for (const b of Object.values(devicesMap)) addNoteBucket(sum, b)
    const chars = {}
    const chKeys = new Set([
      ...Object.keys(sum.chars),
      ...Object.keys(shared.charsMeta || {}),
    ])
    for (const ch of chKeys) {
      if (!safeKey(ch)) continue
      const c = own(sum.chars, ch) || {}
      const m = own(shared.charsMeta, ch) || {}
      const locRec = own(localNote?.chars, ch) || {}
      const days = isObj(c.days) ? { ...c.days } : {}
      const rec = {
        firstMet: num(m.firstMet),
        minutes: num(c.minutes),
        rounds: num(c.rounds),
        workMs: num(c.workMs),
        longestMs: num(m.longestMs),
        busiest: mergeBusiest(m.busiest, null, days),
        days,
        pats: num(c.pats),
        pokes: num(c.pokes),
        angry: num(c.angry),
        before: num(c.before),
        lastTs: num(m.lastTs),
        lastEnd: num(m.lastEnd),
        nightHour: Number.isInteger(m.nightHour) ? m.nightHour : null,
        milestones: mergeMilestones(m.milestones, null),
      }
      if (isObj(locRec.today) && typeof locRec.today.day === 'string') rec.today = locRec.today
      chars[ch] = rec
    }
    const pairs = {}
    const pKeys = new Set([
      ...Object.keys(sum.pairs),
      ...Object.keys(shared.pairsMeta || {}),
    ])
    for (const pk of pKeys) {
      if (!safeKey(pk)) continue
      const pm = own(shared.pairsMeta, pk) || {}
      const p = {
        first: num(pm.first),
        minutes: num(own(sum.pairs, pk)?.minutes),
      }
      if (num(pm.last)) p.last = num(pm.last)
      if (Number.isInteger(pm.lv) && pm.lv >= 0) p.lv = pm.lv
      pairs[pk] = p
    }
    const out = {
      v: 1,
      installedAt: num(shared.installedAt),
      liveSince: num(shared.liveSince) || nowMs,
      backfilled: !!shared.backfilled,
      chars,
    }
    if (Object.keys(pairs).length) out.pairs = pairs
    if (Array.isArray(shared.chats) && shared.chats.length) out.chats = shared.chats
    if (Array.isArray(shared.events) && shared.events.length) out.events = shared.events
    const hasWork = sum.rewardsWorkMs > 0 || shared.rewardsWorkMeta?.day
    const hasPets = isObj(shared.rewardsPets) && Object.keys(shared.rewardsPets).length > 0
    if (hasWork || hasPets) {
      const got = Math.floor(sum.rewardsWorkMs / PACK_MS)
      const ms = sum.rewardsWorkMs % PACK_MS
      out.rewards = {
        work: { ms, got, day: shared.rewardsWorkMeta?.day || null, n: int0(shared.rewardsWorkMeta?.n) },
        pets: isObj(shared.rewardsPets) ? shared.rewardsPets : {},
      }
    }
    return out
  }

  function cleanRemoteNotebook(raw) {
    if (!isObj(raw) || raw.v !== SCHEMA_VERSION) return null
    const devices = {}
    for (const [id, b] of Object.entries(isObj(raw.devices) ? raw.devices : {})) {
      if (safeKey(id)) devices[id] = cleanNoteBucket(b)
    }
    return { v: SCHEMA_VERSION, devices, shared: isObj(raw.shared) ? raw.shared : {} }
  }

  function mergeNotebook(localRaw, remoteRaw, baseOtherRaw, deviceId, nowMs) {
    const local = isObj(localRaw) ? localRaw : (Notebook ? Notebook.empty(nowMs) : { v: 1, installedAt: 0, liveSince: nowMs, backfilled: false, chars: {} })
    const remote = cleanRemoteNotebook(remoteRaw)
    const remoteDevices = remote ? { ...remote.devices } : {}
    const remoteShared = remote ? remote.shared : {}
    const baseOther = cleanNoteBucket(baseOtherRaw)

    const myBucket = noteBucketFromDelta(own(remoteDevices, deviceId), local, baseOther)
    const nextDevices = { ...remoteDevices, [deviceId]: myBucket }

    const otherDevices = {}
    for (const [id, b] of Object.entries(nextDevices)) {
      if (id !== deviceId) otherDevices[id] = b
    }
    const nextOtherSum = blankNoteBucket()
    for (const b of Object.values(otherDevices)) addNoteBucket(nextOtherSum, b)

    const charsMeta = {}
    const chKeys = new Set([
      ...Object.keys(isObj(remoteShared.charsMeta) ? remoteShared.charsMeta : {}),
      ...Object.keys(isObj(local.chars) ? local.chars : {}),
    ])
    for (const ch of chKeys) {
      if (!safeKey(ch)) continue
      const rm = own(remoteShared.charsMeta, ch) || {}
      const lc = own(local.chars, ch) || {}
      const nh = Number.isInteger(rm.nightHour) ? rm.nightHour : (Number.isInteger(lc.nightHour) ? lc.nightHour : null)
      charsMeta[ch] = {
        firstMet: minPos(rm.firstMet, lc.firstMet),
        longestMs: Math.max(num(rm.longestMs), num(lc.longestMs)),
        lastTs: Math.max(num(rm.lastTs), num(lc.lastTs)),
        lastEnd: Math.max(num(rm.lastEnd), num(lc.lastEnd)),
        nightHour: nh,
        busiest: mergeBusiest(rm.busiest, lc.busiest, null),
        milestones: mergeMilestones(rm.milestones, lc.milestones),
      }
    }
    const pairsMeta = {}
    const pKeys = new Set([
      ...Object.keys(isObj(remoteShared.pairsMeta) ? remoteShared.pairsMeta : {}),
      ...Object.keys(isObj(local.pairs) ? local.pairs : {}),
    ])
    for (const pk of pKeys) {
      if (!safeKey(pk)) continue
      const rm = own(remoteShared.pairsMeta, pk) || {}
      const lp = own(local.pairs, pk) || {}
      const lv = Math.max(Number.isInteger(rm.lv) ? rm.lv : -1, Number.isInteger(lp.lv) ? lp.lv : -1)
      pairsMeta[pk] = {
        first: minPos(rm.first, lp.first),
        last: Math.max(num(rm.last), num(lp.last)),
        ...(lv >= 0 ? { lv } : {}),
      }
    }
    const rPetsA = Rewards && isObj(remoteShared.rewardsPets) ? { work: { ms: 0, got: 0, day: null, n: 0 }, pets: remoteShared.rewardsPets } : undefined
    const rPetsMerged = Rewards ? Rewards.merge(rPetsA, local.rewards) : (local.rewards || rPetsA)
    const nextShared = {
      installedAt: minPos(remoteShared.installedAt, local.installedAt),
      liveSince: minPos(remoteShared.liveSince, local.liveSince) || nowMs,
      backfilled: !!(remoteShared.backfilled || local.backfilled),
      charsMeta,
      pairsMeta,
      chats: mergeChats(remoteShared.chats, local.chats),
      events: Diary ? Diary.mergeEvents(remoteShared.events, local.events) : [],
      rewardsPets: isObj(rPetsMerged?.pets) ? rPetsMerged.pets : {},
      rewardsWorkMeta: mergeWorkMeta(remoteShared.rewardsWorkMeta, local.rewards?.work),
    }

    const mergedLocal = buildNotebookState(nextDevices, nextShared, local, nowMs)
    for (const [ch, rec] of Object.entries(mergedLocal.chars)) {
      if (charsMeta[ch]) charsMeta[ch].busiest = rec.busiest
    }
    const remoteAgg = remote ? buildNotebookState(remote.devices, remote.shared, null, nowMs) : null
    const nextRemote = { v: SCHEMA_VERSION, devices: nextDevices, shared: nextShared }
    return { mergedLocal, remoteAgg, nextRemote, nextBaseOther: nextOtherSum }
  }

  // ---- Cards CRDT ----

  function blankCardsBucket() {
    return {
      packs: { got: 0, used: 0 },
      petPacks: {},
      dust: { got: 0, used: 0 },
      bonus: { all: 0, pets: {} },
      sets: {},
    }
  }

  function cleanCardsBucket(raw) {
    const out = blankCardsBucket()
    if (!isObj(raw)) return out
    if (isObj(raw.packs)) out.packs = { got: int0(raw.packs.got), used: int0(raw.packs.used) }
    if (isObj(raw.dust)) out.dust = { got: int0(raw.dust.got), used: int0(raw.dust.used) }
    for (const [k, p] of Object.entries(isObj(raw.petPacks) ? raw.petPacks : {})) {
      if (!safeKey(k) || !isObj(p)) continue
      const g = int0(p.got), u = int0(p.used)
      if (g || u) out.petPacks[k] = { got: g, used: u }
    }
    if (isObj(raw.bonus)) {
      out.bonus.all = int0(raw.bonus.all)
      for (const [k, n] of Object.entries(isObj(raw.bonus.pets) ? raw.bonus.pets : {})) {
        if (safeKey(k) && int0(n)) out.bonus.pets[k] = int0(n)
      }
    }
    for (const [set, s] of Object.entries(isObj(raw.sets) ? raw.sets : {})) {
      if (!safeKey(set) || !isObj(s) || !isObj(s.owned)) continue
      const owned = {}
      for (const [card, n] of Object.entries(s.owned)) {
        if (safeKey(card) && int0(n)) owned[card] = int0(n)
      }
      if (Object.keys(owned).length) out.sets[set] = { owned }
    }
    return out
  }

  function addCardsBucket(target, bucket) {
    target.packs.got += int0(bucket.packs?.got)
    target.packs.used += int0(bucket.packs?.used)
    target.dust.got += int0(bucket.dust?.got)
    target.dust.used += int0(bucket.dust?.used)
    for (const [k, p] of Object.entries(bucket.petPacks || {})) {
      const dst = target.petPacks[k] || (target.petPacks[k] = { got: 0, used: 0 })
      dst.got += int0(p.got)
      dst.used += int0(p.used)
    }
    target.bonus.all += int0(bucket.bonus?.all)
    for (const [k, n] of Object.entries(bucket.bonus?.pets || {})) {
      target.bonus.pets[k] = (target.bonus.pets[k] || 0) + int0(n)
    }
    for (const [set, s] of Object.entries(bucket.sets || {})) {
      const dst = target.sets[set] || (target.sets[set] = { owned: {} })
      for (const [card, n] of Object.entries(s.owned || {})) {
        dst.owned[card] = (dst.owned[card] || 0) + int0(n)
      }
    }
  }

  function cardsBucketFromDelta(prevBucket, localCards, baseOther) {
    const prev = cleanCardsBucket(prevBucket)
    const loc = isObj(localCards) ? localCards : {}
    const base = isObj(baseOther) ? baseOther : blankCardsBucket()
    const out = blankCardsBucket()
    out.packs = {
      got: Math.max(prev.packs.got, int0(loc.packs?.got) - int0(base.packs?.got)),
      used: Math.max(prev.packs.used, int0(loc.packs?.used) - int0(base.packs?.used)),
    }
    out.dust = {
      got: Math.max(prev.dust.got, int0(loc.dust?.got) - int0(base.dust?.got)),
      used: Math.max(prev.dust.used, int0(loc.dust?.used) - int0(base.dust?.used)),
    }
    const petKeys = new Set([
      ...Object.keys(prev.petPacks),
      ...Object.keys(isObj(loc.petPacks) ? loc.petPacks : {}),
    ])
    for (const k of petKeys) {
      if (!safeKey(k)) continue
      const g = Math.max(int0(own(prev.petPacks, k)?.got), int0(own(loc.petPacks, k)?.got) - int0(own(base.petPacks, k)?.got))
      const u = Math.max(int0(own(prev.petPacks, k)?.used), int0(own(loc.petPacks, k)?.used) - int0(own(base.petPacks, k)?.used))
      if (g || u) out.petPacks[k] = { got: g, used: u }
    }
    out.bonus.all = Math.max(prev.bonus.all, int0(loc.bonus?.all) - int0(base.bonus?.all))
    const bpKeys = new Set([
      ...Object.keys(prev.bonus.pets),
      ...Object.keys(isObj(loc.bonus?.pets) ? loc.bonus.pets : {}),
    ])
    for (const k of bpKeys) {
      if (!safeKey(k)) continue
      const n = Math.max(int0(own(prev.bonus.pets, k)), int0(own(loc.bonus?.pets, k)) - int0(own(base.bonus?.pets, k)))
      if (n) out.bonus.pets[k] = n
    }
    const setKeys = new Set([
      ...Object.keys(prev.sets),
      ...Object.keys(isObj(loc.sets) ? loc.sets : {}),
    ])
    for (const set of setKeys) {
      if (!safeKey(set)) continue
      const pOwned = own(prev.sets, set)?.owned || {}
      const lOwned = own(loc.sets, set)?.owned || {}
      const bOwned = own(base.sets, set)?.owned || {}
      const owned = {}
      for (const card of new Set([...Object.keys(pOwned), ...Object.keys(lOwned)])) {
        if (!safeKey(card)) continue
        const n = Math.max(int0(own(pOwned, card)), int0(own(lOwned, card)) - int0(own(bOwned, card)))
        if (n) owned[card] = n
      }
      if (Object.keys(owned).length) out.sets[set] = { owned }
    }
    return out
  }

  function mergeClaims(a, b) {
    const clean = c => {
      if (!isObj(c)) return { day: null, n: 0, last: 0 }
      const day = typeof c.day === 'string' && DAY_RE.test(c.day) ? c.day : null
      return { day, n: day ? int0(c.n) : 0, last: int0(c.last) }
    }
    const p = clean(a), q = clean(b)
    const day = !p.day ? q.day : !q.day ? p.day : (p.day > q.day ? p.day : q.day)
    const n = Math.max(p.day === day ? p.n : 0, q.day === day ? q.n : 0)
    return { day, n, last: Math.max(p.last, q.last) }
  }

  function buildCardsState(devicesMap, shared) {
    const sum = blankCardsBucket()
    for (const b of Object.values(devicesMap)) addCardsBucket(sum, b)
    return {
      v: 1,
      packs: sum.packs,
      petPacks: sum.petPacks,
      dust: sum.dust,
      gift: int0(shared.gift),
      bonus: sum.bonus,
      claims: mergeClaims(shared.claims, null),
      sets: sum.sets,
    }
  }

  function cleanRemoteCards(raw) {
    if (!isObj(raw) || raw.v !== SCHEMA_VERSION) return null
    const devices = {}
    for (const [id, b] of Object.entries(isObj(raw.devices) ? raw.devices : {})) {
      if (safeKey(id)) devices[id] = cleanCardsBucket(b)
    }
    return { v: SCHEMA_VERSION, devices, shared: isObj(raw.shared) ? raw.shared : {} }
  }

  function mergeCards(localRaw, remoteRaw, baseOtherRaw, deviceId) {
    const local = (CardsStore ? CardsStore.merge(localRaw, null) : localRaw) || (CardsStore ? CardsStore.empty() : { v: 1, packs: { got: 0, used: 0 }, petPacks: {}, dust: { got: 0, used: 0 }, gift: 0, bonus: { all: 0, pets: {} }, claims: { day: null, n: 0, last: 0 }, sets: {} })
    const remote = cleanRemoteCards(remoteRaw)
    const remoteDevices = remote ? { ...remote.devices } : {}
    const remoteShared = remote ? remote.shared : {}
    const baseOther = cleanCardsBucket(baseOtherRaw)

    const myBucket = cardsBucketFromDelta(own(remoteDevices, deviceId), local, baseOther)
    const nextDevices = { ...remoteDevices, [deviceId]: myBucket }

    const nextOtherSum = blankCardsBucket()
    for (const [id, b] of Object.entries(nextDevices)) {
      if (id !== deviceId) addCardsBucket(nextOtherSum, b)
    }

    const nextShared = {
      gift: Math.max(int0(remoteShared.gift), int0(local.gift)),
      claims: mergeClaims(remoteShared.claims, local.claims),
    }

    const mergedLocal = buildCardsState(nextDevices, nextShared)
    const remoteAgg = remote ? buildCardsState(remote.devices, remote.shared) : null
    const nextRemote = { v: SCHEMA_VERSION, devices: nextDevices, shared: nextShared }
    return { mergedLocal, remoteAgg, nextRemote, nextBaseOther: nextOtherSum }
  }

  // ---- Friendship CRDT ----

  function cleanFriendBucket(raw) {
    const out = {}
    if (!isObj(raw)) return out
    for (const [pk, r] of Object.entries(raw)) {
      if (!safeKey(pk) || !isObj(r)) continue
      const pts = num(r.points)
      if (pts) out[pk] = { points: pts }
    }
    return out
  }

  function cleanRemoteFriend(raw) {
    if (!isObj(raw) || raw.v !== SCHEMA_VERSION) return null
    const devices = {}
    for (const [id, b] of Object.entries(isObj(raw.devices) ? raw.devices : {})) {
      if (safeKey(id)) devices[id] = cleanFriendBucket(b)
    }
    return { v: SCHEMA_VERSION, devices, shared: isObj(raw.shared) ? raw.shared : {} }
  }

  function buildFriendState(devicesMap, shared) {
    const pts = {}
    for (const b of Object.values(devicesMap)) {
      for (const [pk, r] of Object.entries(b)) {
        pts[pk] = (pts[pk] || 0) + num(r.points)
      }
    }
    const out = {}
    const keys = new Set([...Object.keys(pts), ...Object.keys(shared)])
    for (const pk of keys) {
      if (!safeKey(pk)) continue
      const m = own(shared, pk) || {}
      const rec = {
        points: num(pts[pk]),
        day: typeof m.day === 'string' && DAY_RE.test(m.day) ? m.day : '',
        today: int0(m.today),
        lastCowork: num(m.lastCowork),
      }
      if (m.giftShown === true) rec.giftShown = true
      if (int0(m.shown)) rec.shown = int0(m.shown)
      out[pk] = rec
    }
    return out
  }

  function mergeFriendship(localRaw, remoteRaw, baseOtherRaw, deviceId) {
    const local = isObj(localRaw) ? localRaw : {}
    const remote = cleanRemoteFriend(remoteRaw)
    const remoteDevices = remote ? { ...remote.devices } : {}
    const remoteShared = remote ? remote.shared : {}
    const baseOther = cleanFriendBucket(baseOtherRaw)

    const prevMy = cleanFriendBucket(own(remoteDevices, deviceId))
    const myBucket = {}
    const myKeys = new Set([...Object.keys(prevMy), ...Object.keys(local)])
    for (const pk of myKeys) {
      if (!safeKey(pk)) continue
      const [a, b] = pk.split('+')
      if (Friendship && Friendship.pairKey(a, b) !== pk) continue
      const val = Math.max(num(own(prevMy, pk)?.points), num(own(local, pk)?.points) - num(own(baseOther, pk)?.points))
      if (val) myBucket[pk] = { points: val }
    }
    const nextDevices = { ...remoteDevices, [deviceId]: myBucket }

    const nextOtherSum = {}
    for (const [id, b] of Object.entries(nextDevices)) {
      if (id === deviceId) continue
      for (const [pk, r] of Object.entries(b)) {
        const cur = nextOtherSum[pk]?.points || 0
        nextOtherSum[pk] = { points: cur + num(r.points) }
      }
    }

    const nextShared = {}
    const sKeys = new Set([...Object.keys(remoteShared), ...Object.keys(local)])
    for (const pk of sKeys) {
      if (!safeKey(pk)) continue
      const [a, b] = pk.split('+')
      if (Friendship && Friendship.pairKey(a, b) !== pk) continue
      const rm = own(remoteShared, pk) || {}
      const lc = own(local, pk) || {}
      const rDay = typeof rm.day === 'string' && DAY_RE.test(rm.day) ? rm.day : ''
      const lDay = typeof lc.day === 'string' && DAY_RE.test(lc.day) ? lc.day : ''
      const day = rDay > lDay ? rDay : lDay
      const today = Math.max(rDay === day ? int0(rm.today) : 0, lDay === day ? int0(lc.today) : 0)
      const shown = Math.max(int0(rm.shown), int0(lc.shown))
      const m = {
        day,
        today,
        lastCowork: Math.max(num(rm.lastCowork), num(lc.lastCowork)),
      }
      if (rm.giftShown === true || lc.giftShown === true) m.giftShown = true
      if (shown) m.shown = shown
      nextShared[pk] = m
    }

    const mergedLocal = buildFriendState(nextDevices, nextShared)
    const remoteAgg = remote ? buildFriendState(remote.devices, remote.shared) : null
    const nextRemote = { v: SCHEMA_VERSION, devices: nextDevices, shared: nextShared }
    return { mergedLocal, remoteAgg, nextRemote, nextBaseOther: nextOtherSum }
  }

  // ---- Settings LWW ----

  function mergeSettings(localSettings, remoteSettingsFile, cursor, nowMs) {
    const loc = filterSyncSettings(localSettings)
    const prevTimes = isObj(cursor?.settingTimes) ? { ...cursor.settingTimes } : {}
    const prevSynced = isObj(cursor?.lastSyncedSettings) ? cursor.lastSyncedSettings : {}
    const hasSyncedBefore = num(cursor?.lastSyncAt) > 0
    const remValues = isObj(remoteSettingsFile?.values) ? remoteSettingsFile.values : {}
    const remTimes = isObj(remoteSettingsFile?.times) ? remoteSettingsFile.times : {}

    // 本机改过的键更新时间戳
    for (const k of Object.keys(loc)) {
      if (!Object.hasOwn(prevSynced, k) || stableJson(loc[k]) !== stableJson(prevSynced[k])) {
        if (hasSyncedBefore) prevTimes[k] = nowMs
        else if (!num(prevTimes[k])) prevTimes[k] = nowMs
      }
    }

    const merged = {}
    const times = {}
    const allKeys = new Set([...Object.keys(loc), ...Object.keys(remValues)])
    for (const k of allKeys) {
      if (!SYNC_SETTING_KEYS.includes(k)) continue
      const hasL = Object.hasOwn(loc, k)
      const hasR = Object.hasOwn(remValues, k)
      const lt = num(own(prevTimes, k))
      const rt = num(own(remTimes, k))
      if (hasR && !hasL) {
        merged[k] = remValues[k]
        times[k] = rt || nowMs
      } else if (hasL && !hasR) {
        merged[k] = loc[k]
        times[k] = lt || nowMs
      } else if (!hasSyncedBefore && rt > 0 && !num(own(cursor?.settingTimes, k))) {
        merged[k] = remValues[k]
        times[k] = rt
      } else if (rt > lt) {
        merged[k] = remValues[k]
        times[k] = rt
      } else {
        merged[k] = loc[k]
        times[k] = lt || nowMs
      }
    }
    return {
      merged,
      nextRemote: { v: SCHEMA_VERSION, values: merged, times },
      times,
      changedRemote: stableJson(merged) !== stableJson(remValues) || stableJson(times) !== stableJson(remTimes),
    }
  }

  // ---- 摘要（首次合并对比预览）----

  function summarize(snapshot) {
    const note = isObj(snapshot?.notebook) ? snapshot.notebook : {}
    const cards = isObj(snapshot?.cards) ? snapshot.cards : {}
    const friend = isObj(snapshot?.friendship) ? snapshot.friendship : {}

    let rounds = 0, minutes = 0, pats = 0
    for (const r of Object.values(isObj(note.chars) ? note.chars : {})) {
      rounds += num(r?.rounds)
      minutes += num(r?.minutes)
      pats += num(r?.pats)
    }

    let cardsUnique = 0, cardsTotal = 0
    for (const s of Object.values(isObj(cards.sets) ? cards.sets : {})) {
      for (const n of Object.values(isObj(s?.owned) ? s.owned : {})) {
        const c = int0(n)
        if (c > 0) { cardsUnique++; cardsTotal += c }
      }
    }
    const safeCards = isObj(cards) && isObj(cards.dust) ? cards : (CardsStore ? CardsStore.merge(cards, null) || CardsStore.empty() : { packs: { got: 0, used: 0 }, dust: { got: 0, used: 0 }, petPacks: {}, bonus: { all: 0, pets: {} }, gift: 0 })
    let packsLeft = 0
    if (CardsStore) {
      packsLeft += CardsStore.packsLeft(safeCards, 'all')
      const petIds = new Set([
        ...Object.keys(isObj(safeCards.petPacks) ? safeCards.petPacks : {}),
        ...Object.keys(isObj(safeCards.bonus?.pets) ? safeCards.bonus.pets : {}),
      ])
      for (const id of petIds) packsLeft += CardsStore.packsLeft(safeCards, id)
    }
    const dust = CardsStore ? CardsStore.dustOf(safeCards) : 0

    let friendPairs = 0, totalHearts = 0
    for (const r of Object.values(friend)) {
      const p = num(r?.points)
      if (p > 0) {
        friendPairs++
        if (Friendship) totalHearts += Friendship.hearts(p)
      }
    }

    return { rounds, minutes, pats, cardsUnique, cardsTotal, packsLeft, dust, friendPairs, totalHearts }
  }

  // ---- 主入口 ----

  function computeSync({ local = {}, remote = null, cursor = null, device = {}, syncSettings = false, nowMs = Date.now() }) {
    const deviceId = safeKey(device.id) ? device.id : 'default'
    const baseRemote = isObj(cursor?.baseRemote) ? cursor.baseRemote : {}

    const nb = mergeNotebook(local.notebook, remote?.notebook, baseRemote.notebook, deviceId, nowMs)
    const cd = mergeCards(local.cards, remote?.cards, baseRemote.cards, deviceId)
    const fr = mergeFriendship(local.friendship, remote?.friendship, baseRemote.friendship, deviceId)

    let mergedSettings = filterSyncSettings(local.settings)
    let nextRemoteSettings = remote?.settings || null
    let nextSettingTimes = isObj(cursor?.settingTimes) ? cursor.settingTimes : {}
    let settingsRemoteChanged = false
    if (syncSettings) {
      const st = mergeSettings(local.settings, remote?.settings, cursor, nowMs)
      mergedSettings = st.merged
      nextRemoteSettings = st.nextRemote
      nextSettingTimes = st.times
      settingsRemoteChanged = st.changedRemote
    }

    const prevMeta = isObj(remote?.meta) ? remote.meta : {}
    const devicesMeta = { ...(isObj(prevMeta.devices) ? prevMeta.devices : {}) }
    devicesMeta[deviceId] = {
      name: String(device.name || deviceId),
      platform: String(device.platform || 'unknown'),
      lastSyncAt: nowMs,
    }
    const nextMeta = { v: SCHEMA_VERSION, schemaVersion: SCHEMA_VERSION, updatedAt: nowMs, devices: devicesMeta }

    const mergedLocal = {
      notebook: nb.mergedLocal,
      cards: cd.mergedLocal,
      friendship: fr.mergedLocal,
      settings: mergedSettings,
    }
    const nextRemoteFiles = {
      [GIST_FILES.meta]: JSON.stringify(nextMeta),
      [GIST_FILES.notebook]: JSON.stringify(nb.nextRemote),
      [GIST_FILES.cards]: JSON.stringify(cd.nextRemote),
      [GIST_FILES.friendship]: JSON.stringify(fr.nextRemote),
    }
    if (syncSettings && nextRemoteSettings) {
      nextRemoteFiles[GIST_FILES.settings] = JSON.stringify(nextRemoteSettings)
    }

    const changedLocal =
      stableJson(mergedLocal.notebook) !== stableJson(local.notebook || null) ||
      stableJson(mergedLocal.cards) !== stableJson(local.cards || null) ||
      stableJson(mergedLocal.friendship) !== stableJson(local.friendship || null) ||
      (syncSettings && stableJson(mergedLocal.settings) !== stableJson(filterSyncSettings(local.settings)))

    const changedRemote = !remote ||
      stableJson(nb.nextRemote) !== stableJson(cleanRemoteNotebook(remote.notebook)) ||
      stableJson(cd.nextRemote) !== stableJson(cleanRemoteCards(remote.cards)) ||
      stableJson(fr.nextRemote) !== stableJson(cleanRemoteFriend(remote.friendship)) ||
      settingsRemoteChanged

    const nextCursor = {
      v: SCHEMA_VERSION,
      deviceId,
      lastSyncAt: nowMs,
      baseRemote: {
        notebook: nb.nextBaseOther,
        cards: cd.nextBaseOther,
        friendship: fr.nextBaseOther,
      },
      settingTimes: nextSettingTimes,
      lastSyncedSettings: syncSettings ? mergedSettings : (cursor?.lastSyncedSettings || {}),
    }

    const remoteSnap = remote ? {
      notebook: nb.remoteAgg,
      cards: cd.remoteAgg,
      friendship: fr.remoteAgg,
    } : null

    return {
      mergedLocal,
      nextRemoteFiles,
      nextCursor,
      preview: {
        local: summarize(local),
        remote: summarize(remoteSnap),
        merged: summarize(mergedLocal),
      },
      changedLocal,
      changedRemote,
    }
  }

  const api = {
    SCHEMA_VERSION,
    GIST_DESCRIPTION,
    GIST_FILES,
    SYNC_SETTING_KEYS,
    findSyncGist,
    truncatedFiles,
    parseRemoteGist,
    filterSyncSettings,
    summarize,
    computeSync,
  }
  root.CloudSync = api
  if (typeof module !== 'undefined') module.exports = api
})(typeof window !== 'undefined' ? window : globalThis)
