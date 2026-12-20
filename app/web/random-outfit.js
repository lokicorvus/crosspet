// 随机换衣服（设置里默认关，#70）：什么时候换、换哪套。发给外壳换装在 index.html；纯函数，网页和 tests/random_outfit.test.js 共用。
// 换在退场以后：她离开桌面满 8 秒（告别演完了）再悄悄换好，下次出来就是新的一套。
;(function (root) {
  const LEFT_MS = 8000
  const DEFAULT_MODE = 'switch'
  const DEFAULT_MINUTES = 30
  const MIN_MINUTES = 5
  const MAX_MINUTES = 1440

  const fresh = () => ({ here: [], left: {} })   // here：上次看时在桌面上的；left：角色 → 什么时候走的
  const normalizeMode = mode => mode === 'interval' ? 'interval' : DEFAULT_MODE
  const normalizeMinutes = v => {
    const n = Number(v)
    if (!Number.isFinite(n)) return DEFAULT_MINUTES
    return Math.min(MAX_MINUTES, Math.max(MIN_MINUTES, Math.round(n)))
  }
  const intervalDue = (lastMs, nowMs, minutes) => nowMs - lastMs >= normalizeMinutes(minutes) * 60000

  // 每隔几秒调一次。onStage：现在在桌面上的角色（主桌宠 + 额外那几只）。返回 { state, roll: 该换衣服的角色 | null }。
  // 一次只换一个：一起解散时外壳不用连着重读好几遍立绘
  function step(state, onStage, nowMs) {
    const here = [...new Set(onStage)], left = { ...state.left }
    for (const id of state.here) if (!here.includes(id)) left[id] = nowMs
    for (const id of here) delete left[id]   // 又回来了：不换
    const roll = Object.keys(left).filter(id => nowMs - left[id] >= LEFT_MS).sort((a, b) => left[a] - left[b])[0] || null
    if (roll) delete left[roll]
    return { state: { here, left }, roll }
  }

  // 挑一套和现在不一样的：'' 是原版；c.skinIds 是外壳清单里已经装好的皮肤。没别的可换返回 null
  function choose(c, rand = Math.random) {
    const worn = c?.skin || ''
    const others = ['', ...(c?.skinIds || [])].filter(id => id !== worn)
    if (!c?.skinIds?.length || !others.length) return null
    return others[Math.min(others.length - 1, Math.floor(rand() * others.length))]
  }

  const api = {
    fresh, step, choose,
    LEFT_MS, DEFAULT_MODE, DEFAULT_MINUTES, MIN_MINUTES, MAX_MINUTES,
    normalizeMode, normalizeMinutes, intervalDue,
  }
  root.RandomOutfit = api
  if (typeof module !== 'undefined') module.exports = api
})(typeof window !== 'undefined' ? window : globalThis)
