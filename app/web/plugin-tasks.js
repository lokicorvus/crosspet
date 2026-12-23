// 会话文件和角色状态可能乱序到达。所有原始键留在这个闭包内，按页分配不复用的代号。
function createPluginTasks(emit, actor, legacy) {
  const refs=new Map(), seen=new Set(), waits=new Map(), compacting=new Map(), last=new Map(), revisions=new Map()
  const epoch=Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10)
  let serial=0
  const safe=v=>typeof v==='string' && /^[\w-]{1,60}$/.test(v)?v:null
  function ref(kind,key) {
    if (!key) return null
    let entry=refs.get(key)
    const now=Date.now()
    if (!entry || now-entry.at>3600000) entry={id:kind+epoch+'-'+(++serial)}
    refs.delete(key)
    refs.set(key,{...entry,at:now})
    if (refs.size>4096) refs.delete(refs.keys().next().value)
    return entry.id
  }
  function summary(id,s,sid=s.session) {
    const client=safe(s.client||s.originClient), host=safe(s.host)
    const source=safe(s.source) || (host==='gpt'?'codex':host==='claude'?'claude-hooks':
      host==='gemini'?(client==='antigravity'||client==='gemini'?client:null):host) ||
      (['cursor','codex','deepseek','antigravity'].includes(client)?client:null)
    const scope=source || (client?'client:'+client:host?'host:'+host:'legacy:'+id)
    const sessionRef=ref('s',sid && JSON.stringify([scope,sid]))
    const turnRef=ref('t',sessionRef && s.turn && JSON.stringify([sessionRef,s.turn]))
    const category=s.after||s.pose
    return {character:id==='current'?null:id,source,client,sessionRef,turnRef,actor:actor(id,client),
      pose:safe(s.pose),event:safe(s.event),ts:s.ts,
      toolCategory:['reading','writing','running','drawing','searching','delegating','asking'].includes(category)?category:null,
      replay:!!s.after}
  }
  function first(key) {
    if (seen.has(key)) return false
    seen.add(key)
    if (seen.size>2048) seen.delete(seen.values().next().value)
    return true
  }
  function clear(key,reason) {
    const w=waits.get(key)
    if (!w) return
    waits.delete(key)
    clearTimeout(w.timer)
    emit('task.inputCleared',{...w.data,requestedAt:w.data.ts,ts:Date.now()/1000,reason})
  }
  const PHASES={PreCompact:['task.compactStarted','compact'],PostCompact:['task.compactFinished',null],
    SubagentStart:['task.subagentStarted','delegating'],SubagentStop:['task.subagentFinished',null]}
  const WORKING=['UserPromptSubmit','BeforeAgent','PreToolUse','BeforeTool','PostToolUse','AfterTool','PreInvocation','BeforeModel',
    'Stop','AfterAgent','SessionEnd']
  // 压缩和子任务。同一件事主状态和会话卡各有一份，外壳先交哪份、隔一次轮询才交另一份都有可能，
  // 所以先攒 0.6 秒（两次轮询），去掉重复，按发生的先后报
  let phaseQueue=[], phaseTimer=null
  // 旧的 DeepSeek 插件和 1.3.16 的主状态都不带会话编号，它的会话卡带。两份对不上号，有卡片时压缩和提问只看卡片
  const cardOnly=(id,d,card)=>!card && d.source==='deepseek' && !d.sessionRef &&
    Object.values(sessions[id]||{}).some(x=>x?.source==='deepseek' || x?.client==='deepseek')
  function collect(id,s,sid,card) {
    if (!s || !Number.isFinite(s.ts) || devActive || devHeld()) return
    const d=summary(id,s,sid)
    const key=d.sessionRef || JSON.stringify([d.source||d.client||id,sid||''])
    const add=x=>{ if (phaseQueue.length<512) phaseQueue.push({id,s,sid,key,...x}) }
    for (const r of Array.isArray(s.recent)?s.recent:[{event:d.event,ts:s.ts}]) {
      if (!Object.hasOwn(PHASES,r?.event) || !freshSound(r.ts)) continue
      if (cardOnly(id,d,card) && r.event.endsWith('Compact')) continue
      if (first('phase:'+key+':'+r.event+':'+r.ts)) add({event:r.event,ts:r.ts,turn:typeof r.turn==='string'?r.turn:s.turn})
    }
    // 有的接入只报压缩开始：同一个会话的主对话接着干活了，就是压完了。认不出会话时别的对话也会走到这，不猜
    if (sid && !s.child && WORKING.includes(d.event) && (compacting.has(key) || phaseQueue.some(x=>x.key===key && x.event==='PreCompact')))
      add({ts:s.ts})
    if (phaseQueue.length && !phaseTimer) phaseTimer=setTimeout(flushPhases,600)
  }
  function flushPhases() {
    phaseTimer=null
    const rows=phaseQueue.sort((a,b)=>a.ts-b.ts || !a.event-!b.event)
    phaseQueue=[]
    for (const {id,s,sid,key,event,ts,turn} of rows) {
      if (!event) { if (ts>compacting.get(key)?.data.ts) compactEnd(key,'inferred',ts); continue }
      if (event==='PostCompact') { compactEnd(key,'completed',ts); continue }
      const [name,pose]=PHASES[event]
      const data={...summary(id,{...s,turn},sid),ts,event,pose,toolCategory:null,replay:false}
      if (event==='PreCompact') {
        compactEnd(key,'replaced',ts)
        compacting.set(key,{data,timer:setTimeout(()=>compactEnd(key,'expired'),600000)})
      }
      emit(name,data)
    }
  }
  function compactEnd(key,reason,ts=Date.now()/1000) {
    const open=compacting.get(key)
    if (!open || ts<open.data.ts) return
    compacting.delete(key)
    clearTimeout(open.timer)
    emit('task.compactFinished',{...open.data,event:'PostCompact',pose:null,ts,startedAt:open.data.ts,reason})
  }
  function observe(id,s,sid=s.session,card=false) {
    if (!s || !Number.isFinite(s.ts) || devActive || devHeld()) return
    const d=summary(id,s,sid)
    if (!card) { last.set(id,d); collect(id,s,sid,false) }
    const start=['UserPromptSubmit','BeforeAgent'].includes(d.event)
    const end=['Stop','AfterAgent','SessionEnd'].includes(d.event)
    const key=d.sessionRef || JSON.stringify([d.source||d.client||id,sid||''])
    const run=d.turnRef || JSON.stringify([key,s.turn||s.ts])
    const shadow=cardOnly(id,d,card)
    const asking=d.pose==='asking' && !shadow && ['PreToolUse','BeforeTool','Notification','PermissionRequest','Elicitation'].includes(d.event)
    const prev=waits.get(key)
    const fresh=freshSound(s.ts)
    if (prev && (sid || d.turnRef) && s.ts>=prev.data.ts && (fresh || d.event==='SessionEnd')) {
      const other=d.turnRef && prev.data.turnRef && d.turnRef!==prev.data.turnRef
      if (other && (start||asking)) clear(key,'replaced')
      else if (!other && end) clear(key,'ended')
      else if (!other && !asking && (start || (!prev.async && !s.asyncAskTs &&
        ['PostToolUse','AfterTool','ElicitationResult','PreToolUse','BeforeTool'].includes(d.event)))) clear(key,'continued')
    }
    if (!fresh) return
    if (start && (!card || d.turnRef) && !seen.has('end:'+run) && first('start:'+run)) emit('task.started',d)
    if (!card) {
      emit('task.activity',d)
      legacy(id,d)
    }
    const ts=asking?s.ts:s.asyncAskTs
    // 旧会话卡只有角色、sid 和时间，随后同一条带客户端的主状态补到，不能重复提醒。
    if (!card && sid && !waits.has(key)) {
      const legacy=refs.get(JSON.stringify(['legacy:'+id,sid]))?.id
      const old=waits.get(legacy)
      if (old && legacy!==key && old.data.ts===ts) {
        clearTimeout(old.timer)
        waits.delete(legacy)
        old.timer=setTimeout(()=>clear(key,'expired'),Companions.stuckAfter({pose:'asking'}))
        waits.set(key,old)
      }
    }
    if (!end && freshSound(ts) && !waits.has(key) && first('ask:'+key+':'+ts) && !(d.turnRef && seen.has('end:'+run))) {
      if (waits.size>=128) clear(waits.keys().next().value,'expired')
      const data={...d,ts,requestRef:'q'+epoch+'-'+(++serial)}
      const timer=setTimeout(()=>clear(key,'expired'),Math.max(0,ts*1000+Companions.stuckAfter({pose:'asking'})-Date.now()))
      waits.set(key,{data,timer,async:!!s.asyncAskTs})
      emit('task.inputRequested',data)
    }
    // 仅有会话卡、没有轮次号时留给原有主状态收尾，避免重复计数。
    const result=outcome(s)
    if (result && (!card || d.turnRef) && first('end:'+run)) emit('task.finished',{...d,result})
  }
  function list(id) {
    return Object.entries(sessions[id]||{}).filter(([,s])=>s && Number.isFinite(s.ts))
      .map(([sid,s])=>summary(id,s,sid))
  }
  function sessionsChanged(id) {
    for (const [sid,s] of Object.entries(sessions[id]||{})) collect(id,s,sid,true)
    const rows=list(id)
    const rev=JSON.stringify(rows.map(({actor,...r})=>JSON.stringify(r)).sort())
    if ((revisions.get(id)||'[]')===rev) return
    revisions.set(id,rev)
    for (const [sid,s] of Object.entries(sessions[id]||{})) observe(id,s,sid,true)
    emit('sessions.changed',{character:id==='current'?null:id})
  }
  function outcome(s) {
    if (!['Stop','AfterAgent'].includes(s.event)) return null
    if (s.pose==='happy'||s.pose==='proud') return 'success'
    return s.pose==='oops'?'error':s.pose==='surprised'?'interrupted':null
  }
  return {summary,outcome,activity:observe,sessionsChanged,list:()=>Object.keys(sessions).flatMap(list),
    snapshot:id=>last.get(id) || (Number.isFinite(charState[id]?.ts)?summary(id,charState[id]):null),
    reset(){ for (const w of waits.values()) clearTimeout(w.timer); waits.clear()
      for (const c of compacting.values()) clearTimeout(c.timer); compacting.clear(); clearTimeout(phaseTimer); phaseTimer=null; phaseQueue=[]; last.clear(); revisions.clear() }}
}
