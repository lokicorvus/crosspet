// 设置里的「反馈问题」页：点选遇到了什么，附上排查要用的信息，发到飞书群。表单的 HTML 在 settings.html（id 都是 fb 开头）。
// 和外壳通信走设置页那条通道，外面包一层 {cmd:'feedback', msg}：
//   页面 → 外壳：{cmd:'get'}（打开这页时）；{cmd:'collect', kind, target, want, key}（选好类型和补选时，want 是要收集的段落 id）；{cmd:'send', body}
//   外壳 → 页面：setFacts(facts)（形状见 feedback-plan.js；收集的结果带回 collect 时的 key）；onSent(ok, message)
//   key 防串：换了类型后，上一类迟到的结果不能当成这一类的发出去
// 选哪些段、怎么排、超长怎么缩都在 feedback-plan.js（设计见 docs/superpowers/specs/2026-10-21-feedback-redesign-design.md）
;(function (root) {
  function create(send) {
    const $ = id => document.getElementById(id), P = root.FeedbackPlan
    const post = msg => send({ cmd: 'feedback', msg })
    let facts = { header: {}, integrations: [], characters: [], quotas: [], sections: {} }
    let kind = null, target = null, still = null, collectedFor = null, receivedFor = null, sending = false, pendingSend = null

    const kindOf = () => P.KINDS.find(k => k.id === kind)
    const key = () => `${kind}|${target || ''}`
    function chips(el, options, selected, pick) {
      el.replaceChildren(...options.map(o => {
        const b = document.createElement('button'); b.className = 'chip' + (o.id === selected ? ' on' : ''); b.textContent = o.label
        b.onclick = () => pick(o.id); return b
      }))
    }
    function renderKinds() {
      $('fbKinds').replaceChildren(...P.KINDS.map(k => {
        const b = document.createElement('button'); b.className = 'kind' + (k.id === kind ? ' on' : '')
        b.append(k.label); if (k.sub) { const s = document.createElement('small'); s.textContent = k.sub; b.append(s) }
        b.onclick = () => { if (kind !== k.id) { kind = k.id; target = null; still = null; refresh() } }
        return b
      }))
    }
    const FOLLOW_Q = { ai: '是哪个 AI 在干活？', character: '是哪个角色？', quota: '哪一家的额度？' }
    function refresh() {
      renderKinds()
      const k = kindOf(), opts = k ? P.followOptions(kind, facts) : []
      const needFollow = !!(k && k.follow), needStill = !!(k && k.askStill)
      $('fbFollowBox').classList.toggle('hidden', !needFollow)
      if (needFollow) { $('fbFollowQ').textContent = FOLLOW_Q[k.follow]; chips($('fbFollow'), opts, target, id => { target = id; refresh() }) }
      $('fbStillBox').classList.toggle('hidden', !needStill)
      if (needStill) chips($('fbStill'), P.STILL, still, id => { still = id; refresh() })
      $('fbTextBox').classList.toggle('hidden', !k)
      const optional = kind === 'idea'
      $('fbNeed').textContent = optional ? '可以不填' : '必填'
      if (k) $('fbText').placeholder = k.hint
      const chosen = k && (!needFollow || target) && (!needStill || still)
      const textOk = optional || $('fbText').value.trim().length >= 2
      $('fbSend').disabled = sending || !(chosen && textOk)
      if (k && (!needFollow || target) && collectedFor !== key()) collect()
      if (!$('fbPreview').classList.contains('hidden')) renderPreview()
    }
    function collect() {
      if (!kindOf()) return
      collectedFor = key(); receivedFor = null
      facts.sections = {}   // 上一类的段落作废
      post({ cmd: 'collect', kind, target: target || '', want: P.sectionsFor(kind, target || '', facts), key: collectedFor })
    }
    const card = partial => P.buildCard({ kind, target: target || '', still, text: $('fbText').value.trim(), attach: $('fbAttach').checked, facts, partial })
    // 预览：把卡片摊成纯文本，和真正发出去的一样
    function renderPreview() {
      if (!kindOf()) { $('fbPreview').textContent = '先在上面选一个'; return }
      const c = card().card
      const lines = [c.header.title.content, '']
      for (const e of c.elements) {
        if (e.tag === 'div' && e.text) lines.push(e.text.content)
        else if (e.tag === 'div' && e.fields) lines.push(e.fields.map(f => f.text.content).join('　'))
        else if (e.tag === 'note') lines.push('', ...e.elements.map(x => x.content))
      }
      $('fbPreview').textContent = lines.join('\n')
    }
    function setFacts(f) {
      // 只更新开头 / 选项的那次（不带 key）不动已经收到的段落；收集的结果只认当前这一类的
      const mine = f.key != null && f.key === key()
      facts = { ...facts, ...f, sections: mine ? { ...(f.sections || {}) } : facts.sections }
      if (mine) receivedFor = f.key
      refresh()
      if (pendingSend && mine) { clearTimeout(pendingSend); pendingSend = null; doSend() }
    }
    const doSend = partial => post({ cmd: 'send', body: JSON.stringify(card(partial)) })
    const showDone = on => { $('fbForm').classList.toggle('hidden', on); $('fbDone').classList.toggle('hidden', !on) }
    function reset() {
      kind = target = still = collectedFor = receivedFor = null
      $('fbText').value = ''; $('fbMsg').textContent = ''; $('fbPreview').classList.add('hidden')
      showDone(false); refresh()
    }
    function onSent(ok, message) {
      sending = false
      if (ok) { showDone(true); return }
      $('fbMsg').textContent = message || '没发出去，稍后再试试'
      $('fbMsg').classList.add('err')
      refresh()
    }
    // 打开这一页：问外壳要最新的信息（外壳会重新诊断）。写到一半切走再回来，写的都还在；上一条已经发出去了就换张新的
    function open() {
      if (!sending && !$('fbDone').classList.contains('hidden')) reset()
      else refresh()
      post({ cmd: 'get' })
    }

    $('fbText').oninput = () => { $('fbMsg').classList.remove('err'); refresh() }
    // 回车只换行，不发送：以前一按就发，打字上屏、想换行时都会误发（群友反馈）
    $('fbAttach').onchange = () => refresh()
    // 链接在勾选框的 <label> 里：不拦住默认动作的话，点它会顺带把「附上」的勾取消掉
    $('fbPeek').onclick = e => { e.preventDefault(); $('fbPreview').classList.toggle('hidden'); refresh() }
    $('fbAgain').onclick = () => reset()
    $('fbSend').onclick = () => {
      sending = true; refresh()
      $('fbMsg').textContent = '正在发送…'; $('fbMsg').classList.remove('err')
      // 外壳还没把这一类的信息交回来：等它，最多 8 秒；到点就照发，卡片里写明没收齐
      if ($('fbAttach').checked && receivedFor !== key()) {
        if (collectedFor !== key()) collect()
        pendingSend = setTimeout(() => { pendingSend = null; doSend(true) }, 8000); return
      }
      doSend()
    }
    return { open, setFacts, onSent }
  }
  root.FeedbackForm = { create }
})(window)
