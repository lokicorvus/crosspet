// 主页面与插件运行时之间的适配层。外壳只扫描本地文件、转发设置和执行平台操作。
// 不把插件提供的字符串拼进外壳要执行的程序。启用名单只由主页面持有。
function setPlugins(list, version, disabled) { pluginManager?.files(list, version, disabled) }
function userPluginCommand(msg) { pluginManager?.command(msg) }
// 外壳载入完、init 之前调；对不齐时 plugin-host 每 3 秒要一次（pluginRestore），外壳再调。
// text 是 plugins-state.json 的原文，没有这个文件是 null，有但读不到是 false。规则见 plugin-store.js
let pluginsBlocked=null
function restorePlugins(text) {
  if (role!=='main' || window.pluginLab) return
  const was=pluginsBlocked
  let next
  try { next=PluginStore.restore(localStorage,text) } catch { next={save:null,blocked:'full'} }
  pluginsBlocked=next.blocked
  if (next.save) toShell({pluginStore:next.save})
  if (was!==next.blocked) pluginManager?.restored()
}
function pluginUIMessage(message) { return pluginManager?.panels.receive(message) }
function createPluginHost() {
  const {KEY,REV,TRUST,idOK,hashOK}=PluginStore
  const ok=()=>({ok:true}), no=reason=>({ok:false,reason})
  const short=s=>typeof s==='string' && s.length<=300
  const duration=n=>Number.isFinite(n) && n>=100 && n<=30000
  const boolean=(_,v)=>typeof v==='boolean'
  const characterIDs=()=>Object.keys(manifest.characters).filter(id=>!manifest.characters[id].egg)
  const outfits=id=>['',...(manifest.characters[id]?.skinIds || [])]
  const locale=()=>window.Lang?.current || 'zh-Hans'
  const {target,valid:validTarget}=PluginPets
  const validPose=p=>typeof p==='string' && Object.hasOwn(char()?.poses||{},p)
  let enabled=[], listing=[], version=null, disabled=false, timer=null, lastView='', reload=0
  let eventNum=0, sentCharacter=null, lastLocale=locale(), pendingView=false, settingsOpen=false
  let poseOwner=null, bubbleOwner=null, bubbleTimer=null, bubbleSeq=0, visual=null, preview=null
  const counts=new Map(), reminders=new Map(), quotaState=new Map()
  const original={showName:true, aura:'auto', muteDone:false, muteAsk:false}
  let overlay={...original}
  let backupTimer=null, retryTimer=null, rev=0, trust={hash:{},dev:[]}
  function loadState() {
    try { enabled=PluginStore.enabled(localStorage); trust=PluginStore.trust(localStorage); rev=PluginStore.revision(localStorage) } catch {}
  }
  loadState()
  // 启用、停用马上存，不等 0.3 秒：停用了又马上退出，下次不能自己跑起来
  function save() { stored(); if (!window.pluginLab && !pluginsBlocked) backup() }
  // 名单和插件数据每次变都让外壳另存一份。插件可能连着写，攒 0.3 秒交一次。
  // 网页存储写不进时，名单以手上的为准照样交出去；网页那边版号没跟上，下次载入会用文件里的
  function stored() {
    if (pluginsBlocked) return
    rev++
    try { localStorage.setItem(KEY,JSON.stringify(enabled)); localStorage.setItem(TRUST,JSON.stringify(trust)); localStorage.setItem(REV,String(rev)) } catch {}
    if (!window.pluginLab && !backupTimer) backupTimer=setTimeout(backup,300)
  }
  function backup() {
    clearTimeout(backupTimer); backupTimer=null
    try { toShell({pluginStore:JSON.stringify({...PluginStore.read(localStorage),rev,enabled,trust})}) } catch {}
  }
  function retry() { toShell({pluginRestore:true}) }
  function restored() {
    loadState()
    if (!pluginsBlocked && enabled.length) scan()
    sync()
  }
  const core=CrossPetPlugins.create({
    character:()=>charId ? {id:charId,name:char()?.name,skin:char()?.skin||''} : null,
    target, validTarget, read, request, changed, detach, stored, hidden:()=>pageHidden,
  })
  const queue = PluginReminders.create({
    validTarget, night:BreakReminders.isNight,
    deliver:(owner,args)=>core.request(owner,'reminder.show',args)
  })
  const panels=CrossPetPanelHost.create(core, message=>{
    if (window.pluginLab) window.pluginLab.panel(message)
    else toShell({pluginUI:message})
  },locale)
  window.CrossPet=core.api
  function emit(name, data={}) {
    if (!mods || devActive || devHeld()) return
    core.emit(name,{v:1,id:'e'+(++eventNum),name,ts:Date.now()/1000,character:charId,target:target(),...data})
  }
  function view(force=false) {
    if (!settingsOpen) return
    const rows=listing.map(f=>({id:f.id,hash:f.hash,enabled:enabled.includes(f.id),dev:trust.dev.includes(f.id),...core.info(f.id),
      ...(enabled.includes(f.id) && !trusted(f) ? {status:'changed',error:null} : {})}))
    if (!disabled && !pluginsBlocked) for (const id of lost()) rows.push({id,enabled:true,...core.info(id),status:'missing'})
    const json=JSON.stringify({disabled,blocked:pluginsBlocked,rows})
    if (force || json!==lastView) { lastView=json; toShell({userPluginView:json}) }
  }
  function changed(why) {
    if (why!=='error') {
      mods=core.diagnose().loaded.length ? api : null
      panels.refreshMenu()
      PluginPets.badges()
      if (!mods) tasks.reset()
      if (why==='config' || why==='start' || why==='sync' || why==='rules' || why==='items') refresh()
    }
    if (window.pluginLab) Promise.resolve().then(()=>window.pluginLab.status())
    if (!pendingView && settingsOpen) {
      pendingView=true
      Promise.resolve().then(()=>{ pendingView=false; view() })
    }
  }
  function scan() { toShell({scanPlugins:true}) }
  function sync() {
    const next=disabled || pluginsBlocked ? [] : enabled.map(id=>listing.find(f=>f.id===id)).filter(f=>f && trusted(f))
    core.sync(next.map(f=>({id:f.id,src:f.src+(reload ? '&refresh='+reload : '')})))
    const wait=!window.pluginLab && !!pluginsBlocked && pluginsBlocked!=='newer'
    if (wait && !retryTimer) retryTimer=setInterval(retry,3000)
    if (!wait && retryTimer) { clearInterval(retryTimer); retryTimer=null }
    const watch=!disabled && !pluginsBlocked && enabled.length>0   // 文件不见了也接着看，放回来就恢复
    if (!window.pluginLab && watch && !timer) timer=setInterval(scan,3000)
    if (!watch && timer) { clearInterval(timer); timer=null }
    view()
  }
  // 插件和桌宠页面同权，信任的是那一份代码，不是文件夹名：内容变了先停下，等用户再点一次。自己在写的开「开发中」就不问
  function trusted(f) { return !!window.pluginLab || trust.dev.includes(f.id) || trust.hash[f.id]===f.hash }
  // 启用着、这次没扫到文件的。编辑器保存、磁盘一时读不到、更新中途都会这样，所以只停实例，不动名单：只有用户自己停用才算停用
  function lost() { return enabled.filter(id=>!listing.some(f=>f.id===id)) }
  function files(list, ver, safe) {
    if (!Array.isArray(list)) return
    version=ver||version; disabled=!!safe
    listing=list.filter(f=>idOK(f?.id) && typeof f.src==='string' && (window.pluginLab || hashOK(f.hash)))
    sync()
  }
  function command(msg) {
    if (role!=='main' || !msg) return
    const {op,id}=msg
    settingsOpen=true
    if (op==='list' || op==='refresh') {
      lastView=''
      if (op==='refresh') reload=Date.now()
      scan(); return
    }
    if (pluginsBlocked) return
    if (op==='off') { enabled=[]; trust={hash:{},dev:[]}; save(); sync(); return }
    const file=listing.find(x=>x.id===id)
    if (op==='toggle' && !disabled && msg.enabled!==true && (file || enabled.includes(id))) {
      enabled=enabled.filter(x=>x!==id)
      delete trust.hash[id]
      trust.dev=trust.dev.filter(x=>x!==id)
      save(); sync()
    }
    // 带着用户看到的那份的摘要：点之前文件又变了就不算数，让他再看一眼
    if (op==='toggle' && !disabled && msg.enabled===true && file && (window.pluginLab || msg.hash===file.hash)) {
      if (!enabled.includes(id)) enabled.push(id)   // 重新确认的不挪位置，规则的先后不变
      trust.hash[id]=file.hash
      save(); sync()
    }
    if (op==='dev' && !disabled && file && enabled.includes(id) && trusted(file)) {
      trust.dev=trust.dev.filter(x=>x!==id)
      trust.hash[id]=file.hash   // 关掉时认现在这份
      if (msg.enabled===true) trust.dev.push(id)
      save(); sync()
    }
    const p=core.get(id)
    if (msg.instance!=null && msg.instance!==p?.instance) return
    if (p?.active && op==='config') core.configure(p,msg.key,msg.value)
    if (p?.active && op==='reset') core.reset(p)
    if (p?.active && op==='preview') request('dev.preview',{id:msg.key},p)
    if (p?.active && op==='panel') panels.request(p,'panel.open',{id:msg.panel})
    view(true)
  }
  function detach(p) {
    PluginPets.detach(p)
    panels.drop(p)
    queue.cancel(p)
    if (preview?.owner===p) endPreview()
    // 核心已经清掉本实例的登记项，顺便清理不再在场的提醒。
    const live=new Set(core.entries('reminder.kind').map(x=>x.spec))
    for (const item of reminders.keys()) if (!live.has(item)) reminders.delete(item)
    if (poseOwner===p) {
      poseOwner=null
      clearTimeout(revertTimer)
      setPose(restPose())
    }
    if (bubbleOwner===p) { bubbleOwner=null; say('') }
  }
  function refresh() {
    applySettings()
    // 阈值覆盖是临时的。停用或换规则后立刻还原，不等下一次额度轮询。
    for (const [id,q] of Object.entries(quota)) {
      if (!q) continue
      const next=adjustQuota(id,q)
      quota[id]=next
      if (next.low===q.low) continue
      quotaState.set(id,quotaView(next))
      if (id===charId && !egg && !multi && ['idle','tired'].includes(pose)) setPose(restPose())
    }
    if (charId && char()) {
      caption()
      if (visual && !visual.owner.active && pose===visual.original) {
        visual=null
        showImage(pick(framesFor(pose)),true)
        $('body').className=MOTION[pose]||'m-bob'
        setFx(pose)
      }
      applyFxRate()
    }
  }
  function setPref(k,v) {
    const changed=original[k]!==v
    original[k]=v
    if (mods && changed) { applySettings(); emit('settings.changed',{key:k,value:v}) }
    return mods ? overlay[k] : v
  }
  function applySettings() {
    overlay=core.choose('settings.overlay',{},original,(k,v)=>k==='aura'?['auto','on','off'].includes(v):typeof v==='boolean').current
    document.documentElement.classList.toggle('no-name',!overlay.showName)
    for (const mode of ['on','off']) document.documentElement.classList.toggle('aura-'+mode,overlay.aura===mode)
  }
  function caption() {
    if (!char()) return
    const {name}=core.choose('character.alias',{character:charId},{name:char().name},(_,v)=>short(v)&&!!v).current
    $('caption').textContent=name
  }
  function language() {
    if (locale()!==lastLocale) { lastLocale=locale(); refresh(); view(); panels.refreshAll(); emit('locale.changed',{locale:lastLocale}) }
  }
  function characterChanged() {
    const t=target()
    if (!t) return
    const old=sentCharacter
    sentCharacter=t
    if (!mods) return
    refresh()
    if (old?.character!==charId) {
      emit('pet.characterChanged',{from:old?.character||null,skin:t.skin})
      core.emit('character',charId)
    } else if (old.skin!==t.skin) emit('skin.changed',{from:old.skin,skin:t.skin})
  }
  function adjustQuota(id,q) {
    if (!q) return q
    const base=q.pluginBaseLow ?? !!q.low
    const remaining=Array.isArray(q.bars)?q.bars.map(b=>b?.left):[]
    const {low}=core.choose('quota.alert',{character:id,remaining},{low:base},boolean).current
    return {...q,pluginBaseLow:base,low}
  }
  function quotaView(q) {
    if (!q) return null
    return {low:!!q.low,windows:(Array.isArray(q.bars)?q.bars:[]).slice(0,12).map(b=>({
      left:Number.isFinite(b?.left)?b.left:null,reset:Number.isFinite(b?.reset)?b.reset:null
    })),balances:Object.fromEntries(Object.entries(q.balances||{}).filter(([k,v])=>/^[A-Z]{3}$/.test(k)&&Number.isFinite(v)))}
  }
  function quotaChanged(id,q,ev) {
    const data=quotaView(q)
    const old=quotaState.get(id)
    if (JSON.stringify(data)===JSON.stringify(old)) return
    quotaState.set(id,data)
    emit('quota.changed',{character:id,quota:data})
    core.emit('quota',id,data)
    if ((old?.low && data && !data.low) || ev) emit('quota.recovered',{character:id,reason:ev||'normal',quota:data})
  }
  const tasks=createPluginTasks(emit,PluginPets.actor,(id,d)=>core.emit('state',id==='current'?charId:id,d))
  const {summary,activity,sessionsChanged,outcome}=tasks
  function read(name,q={},owner) {
    switch (name) {
      case 'app.version': return version
      case 'app.runtime': return {hidden:pageHidden,powerSave,paused:devActive||devHeld(),tucked:!!tucked}
      case 'locale.current': return locale()
      case 'panel.state': return panels.state(owner,q)
      case 'settings.public': return {...original,powerSave,noSleep:neverSleep}
      case 'pet.state': return PluginPets.read(q?.target)
      case 'pets.list': return PluginPets.list()
      case 'characters.list': return characterIDs().map(id=>({id,name:manifest.characters[id].name,skin:manifest.characters[id].skin||''}))
      case 'skins.list': {
        const id=q?.character||charId
        return characterIDs().includes(id)?outfits(id):[]
      }
      case 'poses.list':
      case 'poses.has': {
        const id = q?.character ?? charId
        const poses = characterIDs().includes(id) ? manifest.characters[id].poses : null
        const names = Object.keys(poses || {}).filter(key=>Array.isArray(poses[key]) && poses[key].length)
        return name==='poses.list' ? names : names.includes(q?.pose)
      }
      case 'reminder.pending': return queue.status(owner)
      case 'task.snapshot': return tasks.snapshot(q?.character||charId)
      case 'sessions.list': return tasks.list()
      case 'quota.snapshot': return quotaView(quota[q?.character||charId])
      default: return null
    }
  }
  function interaction(kind,character,other=false) {
    const t=other===true?{role:'companion',character}:other || target()
    emit('pet.'+kind,{character,target:t})
    if (!other) core.emit('click',kind)
  }

  function ordinary(kind,initial) {
    const key=charId+'/'+kind
    counts.set(key,(counts.get(key)||0)+1)
    const decision=core.choose('interaction.response',{trigger:kind,count:counts.get(key)},
      {pose:initial,skip:false},(k,v)=>k==='pose'?validPose(v):typeof v==='boolean')
    if (decision.current.skip) return
    show(decision.current.pose,true)
    if (decision.owners.pose && pose===decision.current.pose) {
      poseOwner=decision.owners.pose
      bubbleOwner=poseOwner
      if (!TRANSIENT[pose]) expire(poseOwner,4000)
    }
  }
  // 只换渲染，不改 AI 状态或完成结果，避免出现误记账和错误的等待提示。
  function presentation(original,from) {
    endPreview()
    poseOwner=null
    let shown=original, owner=null
    const state=charState[charId]
    function choose(point,event) {
      const r=core.choose(point,event,{pose:shown},(_,v)=>validPose(v))
      shown=r.current.pose
      if (r.owners.pose) owner=r.owners.pose
    }
    if (!tucked && !egg && !updatingNow && farewellLine===null && !devHeld()) {
      if (state && state.pose===original) {
        const data=summary(charId,state)
        choose('task.presentation',data)
        if (outcome(state)==='success') choose('task.celebration',data)
      }
      choose('pet.presentation',{pose:original,from})
    }
    visual=owner ? {original,shown,owner} : null
    return shown
  }
  function poseChanged(from,to,shown) {
    emit('pet.poseChanged',{from,to,shown})
  }
  // 只有本体的普通待机台词可以给提醒让位。动作结束时只收自己的气泡。
  let idleLine = false
  function line(text, options = {}) {
    idleLine = false
    clearTimeout(bubbleTimer); bubbleTimer=null; bubbleSeq++; bubbleOwner=null
    if (!text || farewellLine!==null || updatingNow || devActive || devHeld()) return text
    const event={pose}
    const a=core.choose('pet.line',event,{text,skip:false},(k,v)=>k==='text'?short(v):typeof v==='boolean')
    const b=core.choose('pet.bubble',event,{ms:0,skip:false},(k,v)=>k==='ms'?duration(v):typeof v==='boolean')
    if (a.current.skip || b.current.skip) return ''
    bubbleOwner=options.owner||a.owners.text||b.owners.ms||null
    idleLine = options.idle===true && !bubbleOwner
    if (bubbleOwner) {
      const el=$('bubble')
      el.classList.add('plugin-text')
      el.style.setProperty('--plugin-lines', String(options.maxLines ?? 3))
    }
    if (options.ms || b.current.ms) closeBubble(options.ms || b.current.ms)
    return a.current.text
  }
  function closeBubble(ms) {
    clearTimeout(bubbleTimer)
    const seq=bubbleSeq
    bubbleTimer=setTimeout(()=>{ if (seq===bubbleSeq) say('') },ms)
  }
  function expire(p,ms) {
    const seq=bubbleSeq
    clearTimeout(revertTimer)
    revertTimer=characterTimeout(()=>{
      if (poseOwner!==p) return
      const own=bubbleOwner===p
      setPose(restPose())
      if (own && seq===bubbleSeq) say('')
    },ms)
  }
  function endPreview() {
    if (!preview) return
    preview.el.remove(); clearTimeout(preview.timer); preview=null
  }
  function request(name,args,p) {
    if (!p.active || !validTarget(args.target)) return no('stale')
    if (name==='command.run' && args.badge) return no('invalid')
    if (name==='badge.update') return PluginPets.update(p,args)
    const remote=args.target && args.target.petId!=='main'
    if (remote && !['pet.show','pet.say','reminder.show','reminder.enqueue'].includes(name)) return no('invalid')
    if (CrossPetPanelHost.actions.includes(name)) return panels.request(p,name,args)
    if (window.pluginLab && ['settings.open','character.select','skin.wear'].includes(name)) return no('simulation')
    if (name==='settings.open') {
      const tab=args.tab||'general'
      if (!['general','character','look','ai','quota','news','feedback'].includes(tab)) return no('invalid')
      toShell({openSettings:tab}); return ok()
    }
    if (name==='dev.preview') {
      const item=core.entries('dev.scenario').find(x=>x.p===p && x.spec.id===args.id)?.spec
      if (!item || !validPose(item.pose)) return no('invalid')
      if (aiActivity() || updatingNow || egg || tucked || characterTimer || farewellLine!==null) return no('busy')
      // 预览独立覆盖图，绝不调用 hook、say、setPose 或写小本子。
      endPreview()
      const el=document.createElement('img')
      el.style.cssText='position:absolute;inset:0;width:100%;height:100%;object-fit:contain;z-index:50;pointer-events:none'
      el.src=framesFor(item.pose)[0]
      $('body').appendChild(el)
      preview={el,owner:p,timer:setTimeout(endPreview,2500)}
      return ok()
    }
    if (name==='reminder.cancel') {
      if (args.dedupeKey!==undefined && typeof args.dedupeKey!=='string') return no('invalid')
      return queue.cancel(p,args.dedupeKey)
    }
    if (args.ms!=null && !duration(args.ms)) return no('invalid')
    if (args.maxLines!=null && ![1,2,3].includes(args.maxLines)) return no('invalid')
    if (args.text!=null && !short(args.text)) return no('invalid')
    if (remote) {
      const c=manifest.characters[PluginPets.read(args.target).character]
      if (name==='pet.say' && !short(args.text) || name==='pet.show' && !args.pose ||
          args.pose && !Object.hasOwn(c?.poses||{},args.pose)) return no('invalid')
    }
    if (name==='reminder.show' || name==='reminder.enqueue') {
      if (!args.text?.trim() && !args.pose) return no('invalid')
      if (!remote && args.pose && !validPose(args.pose)) return no('invalid')
    }
    if (name==='reminder.enqueue') {
      const bound = args.target ?? target()
      if (!bound || !remote && characterTimer) return {...no('busy'),blockedBy:'switching'}
      return queue.enqueue(p,{...args,target:bound})
    }
    if (remote) return PluginPets.request(p,name,args)
    const blockedBy=petPluginBlocker(name==='reminder.show',idleLine)
    if (blockedBy) return {...no('busy'),blockedBy}
    if (name==='character.select') {
      if (!characterIDs().includes(args.id)) return no('invalid')
      toShell({pluginCharacter:args.id}); return ok()
    }
    if (name==='skin.wear') {
      const id=args.character||charId
      if (!characterIDs().includes(id) || !outfits(id).includes(args.skin)) return no('invalid')
      if ((manifest.characters[id].skin||'')!==args.skin) toShell({wear:{id,skin:args.skin}})
      return ok()
    }
    if (name==='pet.show' || (name==='reminder.show' && args.pose)) {
      if (!validPose(args.pose)) return no('invalid')
      const seq=bubbleSeq
      show(args.pose,true)
      poseOwner=p
      if (args.text) say(args.text,{owner:p,maxLines:args.maxLines})
      else if (bubbleSeq!==seq) bubbleOwner=p
      expire(p,args.ms||TRANSIENT[pose]||5000)
      return ok()
    }
    if (!short(args.text)) return no('invalid')
    if (!args.text && bubbleOwner!==p) return no('busy')
    say(args.text,{owner:p,maxLines:args.maxLines,ms:args.ms||5000})
    return !args.text || !$('bubble').classList.contains('hide') ? ok() : no('suppressed')
  }
  function minute() {
    const now=Date.now()
    const live=new Set()
    for (const {p,spec} of core.entries('reminder.kind')) {
      live.add(spec)
      const next=reminders.get(spec) || p.started+spec.minutes*60000
      if (now<next) continue
      if (!BreakReminders.isNight(now) && now-next<600000) {
        const ttl = Math.max(100, 600000-(now-next))
        core.request(p,'reminder.enqueue',{...spec,priority:'low',dedupeKey:'kind:'+spec.id,expiresIn:ttl})
      }
      reminders.set(spec, now+spec.minutes*60000)
    }
    for (const item of reminders.keys()) if (!live.has(item)) reminders.delete(item)
  }
  function calendar(id,day,done) {
    for (const {p,spec:s} of core.entries('calendar.event')) {
      const key='custom:'+day+':'+p.id+':'+s.id
      if (s.date===day.slice(-5) && (!s.character||s.character===id) && !done.includes(key) && validPose(s.pose))
        return {key,pose:s.pose}
    }
    return null
  }
  function skin(id,selected,reason) {
    return core.choose('skin.choose',{character:id,reason},{skin:selected},(_,v)=>outfits(id).includes(v)).current.skin
  }
  function fireGreeting(id,p,slot,fest) { emit('pet.greeted',{character:id,pose:p,slot,festival:fest||null}) }
  const api={core,panels,files,command,setPref,language,characterChanged,caption,calendar,fireGreeting,quotaChanged,adjustQuota,
    read,activity,sessionsChanged,interaction,ordinary,presentation,poseChanged,line,skin,emit,minute,
    get timedBubble(){return bubbleTimer!=null && bubbleOwner?.active},
    get overlay(){return overlay}, get shown(){return visual?.shown||pose},
    pick:(point,event,defaults,check=boolean)=>core.choose(point,event,defaults,check).current,
    timing:(pose,ms)=>core.choose('pet.timing',{pose},{ms},(_,v)=>duration(v)).current.ms,
    restored,
    close(){ if (backupTimer) backup(); clearInterval(retryTimer); retryTimer=null; clearInterval(timer); timer=null; core.sync([]) }}
  if (pluginsBlocked) sync()
  else if (enabled.length) scan()
  return api
}

function petPluginBlocker(reminder,idleLine) {
  if (pageHidden) return 'hidden'
  if (!charId || characterTimer) return 'switching'
  if (egg || multi || updatingNow || farewellLine!==null) return 'scene'
  if (tucked) return 'docked'
  if (devHeld() || devActive) return 'paused'
  const activity=aiActivity()
  if (pose==='asking' || activity==='asking') return 'asking'
  if (activity) return 'work'
  if (!reminder) return null
  if (!['idle','sleeping','tired'].includes(pose)) return 'pose'
  if (!$('bubble').classList.contains('hide') && !idleLine) return 'bubble'
  return null
}
