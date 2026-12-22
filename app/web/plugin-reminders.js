// 只在队列非空时唤醒。优先级决定下一条提醒，不会打断正在显示的内容。
;(function (root) {
  const ranks = new Map([['high', 0], ['normal', 1], ['low', 2]])
  const reject = reason => ({ok:false, reason})
  function create({ deliver, validTarget, night }) {
    const waiting = []
    let timer = null
    function arm(delay) {
      clearTimeout(timer)
      timer = null
      if (!waiting.length) return
      const deadline = Math.min(...waiting.map(x => x.until))
      timer = setTimeout(tick, Math.max(0, Math.min(delay, deadline - Date.now())))
    }
    function settle(entry, result) {
      const i = waiting.indexOf(entry)
      if (i < 0) return
      waiting.splice(i, 1)
      entry.resolve(result)
    }
    function tick() {
      const now = Date.now()
      for (const x of [...waiting]) {
        if (!x.owner.active || !validTarget(x.args.target)) settle(x, reject('stale'))
        else if (now >= x.until) settle(x, {...reject('expired'), blockedBy:x.blockedBy})
      }
      // 只让同一只宠的请求互相排队。跨窗还在等回执时不重复派发。
      const busy=new Set(waiting.filter(x=>x.sending).map(x=>x.args.target.petId))
      for (const first of [...waiting]) {
        const id=first.args.target.petId
        if (busy.has(id)) continue
        busy.add(id)
        function done(answer) {
          first.sending=false
          if (answer.reason==='busy') {
            for (const x of waiting) if (x.args.target.petId===id) x.blockedBy=answer.blockedBy
          } else settle(first,answer)
        }
        try {
          const answer=night(now)?{...reject('busy'),blockedBy:'night'}:deliver(first.owner,{...first.args,until:first.until})
          if (answer?.then) {
            first.sending=true
            answer.then(done,()=>done(reject('invalid')))
          } else done(answer)
        } catch { done(reject('invalid')) }
      }
      arm(250)
    }
    function enqueue(owner, args) {
      const {expiresIn=30000, dedupeKey, priority='normal', waitUntilIdle=true} = args
      if (!ranks.has(priority) || !Number.isInteger(expiresIn) || expiresIn<100 || expiresIn>600000 ||
          typeof waitUntilIdle !== 'boolean' || (dedupeKey != null &&
          (typeof dedupeKey !== 'string' || !dedupeKey.trim() || dedupeKey.length>100))) return reject('invalid')
      const mine = waiting.filter(x => x.owner === owner)
      if (dedupeKey && mine.some(x => x.args.dedupeKey === dedupeKey && x.args.target.petId===args.target.petId)) return reject('duplicate')
      if (!waitUntilIdle) return night(Date.now()) ? {...reject('busy'),blockedBy:'night'} : deliver(owner,args)
      if (mine.length >= 16 || waiting.length >= 64) return reject('limit')
      return new Promise(resolve => {
        waiting.push({owner,args,until:Date.now()+expiresIn,rank:ranks.get(priority),resolve})
        waiting.sort((a,b)=>a.rank-b.rank)
        arm(0)
      })
    }
    function cancel(owner, key) {
      const entries = waiting.filter(x=>x.owner===owner && (key===undefined || x.args.dedupeKey===key))
      for (const x of entries) settle(x, reject(owner.active?'cancelled':'stale'))
      if (!waiting.length) arm(0)
      return {ok:true, count:entries.length}
    }
    return { enqueue, cancel,
      status:owner=>waiting.filter(x=>x.owner===owner).map(x=>({
        target:x.args.target, dedupeKey:x.args.dedupeKey, priority:x.args.priority||'normal', until:x.until,
        blockedBy:x.blockedBy||null
      })) }
  }
  root.PluginReminders = { create }
})(typeof window === 'undefined' ? globalThis : window)
