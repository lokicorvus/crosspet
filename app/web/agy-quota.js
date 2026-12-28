// Antigravity 的 Gemini 额度按设置「显示哪些」挑（设计见 docs/superpowers/specs/2026-11-24-gemini-额度显示模式-design.md，测试 tests/agy_quota.test.js）。
// 外壳交来 { text, low, bars }：text 每组挑一行（Gemini、Claude/GPT），bars 是每组每个窗口一项、带 group。
// - week（默认）：只看 Gemini 组的各个窗口，排得和 GPT / Claude 的额度一样：「5小时 剩余 89% · 15:35 重置 ｜ 本周 剩余 95%」
//   （文字格式同 codex-quota.js：只在剩得最少的那个后面标重置时间；过了重置时间的算满）
// - cg：原样，就是外壳挑的两组各一行
// 两种都会在旧数据后面标「HH:mm 的数据」，不是今天的标「M/D 的数据」（见 view）
// 外壳交来 { unread: true }：Antigravity 开着，却一直读不到额度（多半是它更新后改了接口），也没有旧数据可用。说一声，免得以为是自己没设好
;(function (root) {
  const pad = n => String(n).padStart(2, '0')
  function when(sec, nowSec) {
    const d = new Date(sec * 1000)
    return sec - nowSec < 86400 ? `${pad(d.getHours())}:${pad(d.getMinutes())}` : `${d.getMonth() + 1}/${d.getDate()}`
  }

  // Antigravity 关了 / 问不到时外壳接着交最后一次的数（source: 'stale'，at 是几点问到的）：和 GPT 一样在后面标「HH:mm 的数据」。
  // 桌宠重启后也会先交上次存下的（最多 7 天前的），所以可能不是今天的：只写时刻会看错，改写日期
  function view(q, mode, nowSec) {
    if (q?.unread) return { text: '暂时读不到额度', low: false }
    const v = pick(q?.source === 'stale' ? refill(q, nowSec) : q, mode, nowSec)
    if (!v || q.source !== 'stale' || !(q.at > 0)) return v
    const d = new Date(q.at * 1000), today = d.toDateString() === new Date(nowSec * 1000).toDateString()
    const note = `${today ? `${pad(d.getHours())}:${pad(d.getMinutes())}` : `${d.getMonth() + 1}/${d.getDate()}`} 的数据`
    return { ...v, text: `${v.text} · ${note}`, note }
  }

  // 旧数据里有窗口过了重置时间：text 是问到那时排好的，按 bars 重排一遍，过了的算满（week 模式本来就从 bars 排，cg 模式直接用 text）
  function refill(q, nowSec) {
    if (!Array.isArray(q.bars) || !q.bars.some(b => b.reset > 0 && b.reset <= nowSec)) return q
    const bars = q.bars.map(b => b.reset > 0 && b.reset <= nowSec ? { label: b.label, left: 1, group: b.group } : b)
    const groups = [...new Set(bars.map(b => b.group))].map(g => {
      const list = bars.filter(b => b.group === g)
      // 每组挑哪个窗口：和外壳排 text 的规矩一样（5 小时没满就写它，最紧的不到 10% 时写最紧的）
      const tight = list.reduce((a, b) => b.left < a.left || (b.left === a.left && (b.reset || 0) > (a.reset || 0)) ? b : a)
      const five = list.find(b => String(b.label).endsWith('5小时'))
      const b = tight.left > 0.1 && five && five.left < 1 ? five : tight
      return { left: b.left, text: `${list.length > 1 ? b.label : g} 剩余 ${Math.round(b.left * 100)}%` + (b.reset > 0 ? ` · ${when(b.reset, nowSec)} 重置` : '') }
    })
    return { ...q, bars, text: groups.map(g => g.text).join(' ｜ '), low: groups.some(g => g.left <= 0.1) }
  }

  function pick(q, mode, nowSec) {
    if (mode === 'cg' || !q || !Array.isArray(q.bars)) return q
    const own = q.bars.filter(b => b.group === 'Gemini')
    if (!own.length) return q
    const bars = own.map(b => ({ label: String(b.label).replace(/^Gemini\s+/, ''), left: b.left, ...(b.reset ? { reset: b.reset } : {}) }))
    const past = b => b.reset > 0 && b.reset <= nowSec
    const pct = b => Math.max(0, Math.min(100, Math.round((+b.left || 0) * 100)))
    const live = bars.filter(b => !past(b))
    const least = live.length ? Math.min(...live.map(pct)) : 100
    let marked = false
    const text = bars.map(b => {
      if (past(b)) return `${b.label} 剩余 100%`
      let s = `${b.label} 剩余 ${pct(b)}%`
      if (!marked && pct(b) === least && b.reset > 0) { marked = true; s += ` · ${when(b.reset, nowSec)} 重置` }
      return s
    }).join(' ｜ ')
    return { text, low: least <= 10, bars }
  }

  root.AgyQuota = { view }
  if (typeof module !== 'undefined') module.exports = { view }
})(typeof window !== 'undefined' ? window : globalThis)
