// GPT（Codex）额度排版：外壳交来问 Codex 服务得到的原始额度，这里排成名牌下面那一行。两个平台共用这一份，规则只写一遍。
// source：live = 刚问到的；stale = 这次没问到（断网、没登录……），外壳把最后一次问到的数交过来，末尾标上那是几点的数据
;(function (root) {
  const pad = n => String(n).padStart(2, '0')
  const label = mins => mins >= 7 * 24 * 60 ? '本周' : mins >= 24 * 60 ? '今日' : `${Math.max(1, Math.floor(mins / 60))}小时`
  function windowsOf(rl) {
    const out = []
    for (const key of ['primary', 'secondary']) {
      const w = rl && rl[key]
      if (!w) continue
      const used = w.usedPercent
      if (typeof used !== 'number') continue
      const mins = w.windowDurationMins ?? 0
      const reset = w.resetsAt
      out.push({ label: label(mins), used, reset: typeof reset === 'number' ? reset : 0 })
    }
    return out
  }
  function when(sec, nowSec) {
    const d = new Date(sec * 1000)
    return sec - nowSec < 86400 ? `${pad(d.getHours())}:${pad(d.getMinutes())}` : `${d.getMonth() + 1}/${d.getDate()}`
  }
  // 免费重置次数：外壳把 Codex 的 rateLimitResetCredits 原样挂在 rateLimits.resetCredits 上。
  // 有明细就只数还能用、没过期的（availableCount 是服务端算好的，过期前不会刷新）；until 是最早过期的那张，0 = 不过期
  function resetsOf(c, nowSec) {
    if (!c || typeof c !== 'object') return null
    const list = Array.isArray(c.credits) ? c.credits.filter(x => x && x.status === 'available' && !(x.expiresAt > 0 && x.expiresAt <= nowSec)) : null
    const n = list ? list.length : (typeof c.availableCount === 'number' ? c.availableCount : 0)
    if (!(n > 0)) return null
    const ends = (list || []).map(x => x.expiresAt).filter(x => x > 0)
    return { n, until: ends.length ? Math.min(...ends) : 0 }
  }
  function view(p, nowSec) {
    if (!p || !p.rateLimits) return null
    const windows = windowsOf(p.rateLimits)
    if (!windows.length) return null
    // 过了重置时间、又没有新数据的窗口现在是满的，不算「快用完」
    const live = windows.filter(w => !w.reset || w.reset > nowSec)
    const maxUsed = live.length ? Math.max(...live.map(w => w.used)) : 0
    let marked = false
    const parts = windows.map(w => {
      if (w.reset > 0 && w.reset <= nowSec) return `${w.label} 剩余 100%`
      let s = `${w.label} 剩余 ${Math.max(0, 100 - Math.round(w.used))}%`
      if (!marked && w.used === maxUsed && w.reset > 0) { marked = true; s += ` · ${when(w.reset, nowSec)} 重置` }
      return s
    })
    let text = parts.join(' ｜ '), note
    if (p.source === 'stale' && typeof p.at === 'number') { const d = new Date(p.at * 1000); note = `${pad(d.getHours())}:${pad(d.getMinutes())} 的数据`; text += ` · ${note}` }
    // 额度条样式（quota-bars.js）用的结构化数据：剩余比例和重置时刻；过了重置时间的由那边当成满的。
    // 剩余比例和文字一样先取整，卡在颜色档位边上时百分比和颜色才对得上
    const bars = windows.map(w => ({ label: w.label, left: Math.max(0, 100 - Math.round(w.used)) / 100, ...(w.reset > 0 ? { reset: w.reset } : {}) }))
    const resets = resetsOf(p.rateLimits.resetCredits, nowSec)
    return { text, low: maxUsed >= 90, windows, bars, ...(note ? { note } : {}), ...(resets ? { resets } : {}), source: p.source || 'live' }
  }
  // 额度栏最后那行「GPT 可重置 1 次 · 1/9 前」：rows = [{ name, resets }]，没有可用的不显示
  function resetsLines(rows, nowSec) {
    return rows.filter(r => r.resets && r.resets.n > 0)
      .map(r => `${r.name} 可重置 ${r.resets.n} 次` + (r.resets.until > nowSec ? ` · ${when(r.resets.until, nowSec)} 前用` : ''))
  }
  root.CodexQuota = { view, resetsLines }
  if (typeof module !== 'undefined') module.exports = { view, resetsLines }
})(typeof window !== 'undefined' ? window : globalThis)
