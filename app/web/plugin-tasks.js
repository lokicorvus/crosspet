// 会话文件和角色状态可能乱序到达。所有原始键留在这个闭包内，按页分配不复用的代号。
function createPluginTasks(emit, actor, legacy) {
  const refs=new Map(), seen=new Set(), waits=new Map(), last=new Map(), revisions=new Map()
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
  function observe(id,s,sid=s.session,card=false) {
    if (!s || !Number.isFinite(s.ts) || devActive || devHeld()) return
    const d=summary(id,s,sid)
    if (!card) last.set(id,d)
    const start=['UserPromptSubmit','BeforeAgent'].includes(d.event)
    const end=['Stop','AfterAgent','SessionEnd'].includes(d.event)
    const key=d.sessionRef || JSON.stringify([d.source||d.client||id,sid||''])
    const run=d.turnRef || JSON.stringify([key,s.turn||s.ts])
    const asking=d.pose==='asking' && ['PreToolUse','BeforeTool','Notification','PermissionRequest','Elicitation'].includes(d.event)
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
    reset(){ for (const w of waits.values()) clearTimeout(w.timer); waits.clear(); last.clear(); revisions.clear() }}
}
