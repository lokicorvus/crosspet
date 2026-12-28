// 每个页面只维护自己的命中区。跨窗口只传数据，命令和插件代码留在主页面。
globalThis.PluginPets=(()=>{
  const fail=reason=>({ok:false,reason})
  const peers=new Map(), pending=new Map(), routes=new Map()
  const page=Math.random().toString(36).slice(2)
  let identity='', generation=Math.floor(Math.random()*2**40), sequence=0, last='', scheduled=false
  let rows=[], open=false, offset=0, click=null, version='', poseAction=null, lineAction=null
  const stamp=()=>JSON.stringify([characterGeneration,charId,char()?.skin||'',roleInfo?.key,roleInfo?.client,role==='main'?claim?.key:null])
  function target() {
    if (!charId) return null
    const next=stamp()
    if (identity!==next) {
      generation++
      identity=next
      if (role==='companion') { paint([]); release() }
    }
    return {petId:role==='main'?'main':'p'+page,generation,character:charId,skin:char()?.skin||'',role,
      client:role==='main'?(claim?.key?.split('@')[1]||null):(roleInfo?.client||null)}
  }
  const same=(a,b)=>!!a && !!b && ['petId','generation','character','skin'].every(k=>a[k]===b[k])
  const ready=()=>charId && !characterTimer && !leavingNow && !document.body.classList.contains('parked') && !egg
  const state=()=>({...target(),pose,shown:mods?.shown||pose,activity:aiActivity(),hidden:pageHidden,tucked:!!tucked})
  function roster() { return window.pluginLab?.roster || companionsState?.pets || [] }
  function peer(t) { return [...peers.values()].find(p=>same(t,p.state) && matches(p.id,p.state)) }
  function valid(t) { return t==null || same(t,target()) || !!peer(t) }
  function list() {
    const others=[...peers.values()].filter(p=>matches(p.id,p.state) && !p.state.hidden)
    return [...(ready() && !pageHidden?[state()]:[]),...others.map(p=>p.state)]
  }
  function actor(id,client) {
    if (!ready() || pageHidden) return null
    if (id==='current'||standsIn(id)) return target()
    if (client) {
      const p=[...peers.values()].find(p=>p.state.character===id && p.state.client===client)
      if (p && !p.state.hidden && matches(p.id,p.state)) return p.state
    }
    if (id!==charId || (claim?.key && claim.key!==id+'@'+client)) return null
    if (!client && roster().some(p=>p.character===id && p.client)) return null
    return target()
  }
  function report(body) { toShell({pluginPeer:JSON.stringify(body)}) }
  function send(id,msg) {
    if (window.pluginLab) return window.pluginLab.peer?.(id,msg)
    toShell({companionCall:{id,fn:'pluginPeerCommand',args:[msg]}})
  }
  function changed() {
    if (scheduled) return
    scheduled=true
    Promise.resolve().then(()=>{
      scheduled=false
      visibility()
      if (role==='companion') {
        const value=ready()?state():null
        const rev=JSON.stringify(value)
        if (last!==rev) { last=rev; report({state:value}) }
        return
      }
      for (const [id,p] of peers) if (!matches(id,p.state)) peers.delete(id)
      for (const [n,a] of pending) if (!valid(a.target)) finish(n,fail('stale'))
      const rev=JSON.stringify(list())
      if (rev===last) return
      last=rev
      badges()
      mods?.emit('pets.changed')
    })
  }
  function matches(id,t) {
    return !!t && roster().some(p=>p.id===id && p.character===t.character && (p.client||null)===t.client)
  }
  function receive(id,body) {
    let msg
    try { msg=typeof body==='string'?JSON.parse(body):body } catch { return }
    if (!msg || typeof msg!=='object') return
    // 伴宠气泡桥接，防止插件无法获取伴宠气泡状态
    if (msg.bubble) {
      const p=peers.get(id)
      if (p && same(p.state,msg.bubble.target))
        mods?.emit('pet.bubbleShown',{text:msg.bubble.text,pose:msg.bubble.pose,
          target:p.state,character:p.state.character})
      return
    }
    if (Object.hasOwn(msg,'state')) {
      if (msg.state?.role==='companion' && matches(id,msg.state)) {
        const old=peers.get(id)
        peers.set(id,{id,state:msg.state,sent:same(msg.state,old?.state)?old.sent:null})
      } else peers.delete(id)
      changed()
    } else if (msg.ack) {
      const a=pending.get(msg.ack)
      if (a?.id===id) finish(msg.ack,valid(a.target) && a.owner.active?msg.result:fail('stale'))
    } else if (same(peers.get(id)?.state,msg.target)) {
      if (msg.click) run(msg.click,msg.target)
      if (['pat','poke'].includes(msg.kind)) mods?.interaction(msg.kind,msg.target.character,msg.target)
    }
  }
  function finish(n,result) {
    const a=pending.get(n)
    if (!a) return
    pending.delete(n)
    clearTimeout(a.timer)
    a.resolve(result)
  }
  function request(owner,name,args) {
    const p=peer(args.target)
    if (!p) return fail('stale')
    if (pending.size>=64) return fail('limit')
    const n=++sequence
    return new Promise(resolve=>{
      const timer=setTimeout(()=>finish(n,fail('timeout')),2500)
      pending.set(n,{id:p.id,owner,resolve,timer,target:p.state})
      const {pose,text,ms,maxLines}=args
      send(p.id,{n,owner:owner.instance,name,target:p.state,pose,text,ms,maxLines,
        until:Math.min(Date.now()+2400,args.until||Infinity)})
    })
  }
  function detach(owner) {
    for (const [n,a] of pending) if (a.owner===owner) finish(n,fail('stale'))
    for (const p of peers.values()) send(p.id,{drop:owner.instance})
    badges()
  }
  function release(owner) {
    if (poseAction && (!owner || owner===poseAction.owner)) {
      const action=poseAction
      poseAction=null
      if (action.pose===pose && action.at===poseSince && !aiActivity()) {
        clearTimeout(revertTimer)
        setPose(restPose())
      }
    }
    if (lineAction && (!owner || owner===lineAction.owner)) {
      clearTimeout(lineAction.timer)
      if (lineAction.revision===bubbleRevision) say('')
      lineAction=null
    }
  }
  function perform(m) {
    if (m.until<Date.now()) return fail('expired')
    const busy=petPluginBlocker(m.name==='reminder.show',false)
    if (busy) return {...fail('busy'),blockedBy:busy}
    const {owner,text,ms=5000,maxLines=3}=m
    const before=bubbleRevision
    if (m.pose && m.name!=='pet.say') {
      if (!Object.hasOwn(char().poses,m.pose)) return fail('invalid')
      show(m.pose,true)
      const action=poseAction={owner,pose,at:poseSince}
      clearTimeout(revertTimer)
      revertTimer=characterTimeout(()=>{
        if (poseAction!==action) return
        poseAction=null
        if (pose===action.pose && poseSince===action.at && !aiActivity()) setPose(restPose())
      },ms)
    }
    if (text) {
      say(text)
      $('bubble').classList.add('plugin-text')
      $('bubble').style.setProperty('--plugin-lines',String(maxLines))
    } else if (m.name==='pet.say') {
      if (lineAction?.owner!==owner || lineAction.revision!==bubbleRevision) return fail('busy')
      say('')
    }
    if (bubbleRevision!==before) {
      clearTimeout(lineAction?.timer)
      const action=lineAction={owner,revision:bubbleRevision}
      action.timer=characterTimeout(()=>{
        if (lineAction===action && action.revision===bubbleRevision) { lineAction=null; say('') }
      },ms)
    }
    return {ok:true}
  }
  function command(m) {
    if (role!=='companion') return
    if (m.drop) return release(m.drop)
    const live=ready() && same(m.target,target())
    if (m.rows) { if (live) paint(m.rows); return }
    if (!['pet.say','pet.show','reminder.show'].includes(m.name)) return
    report({ack:m.n,result:live?perform(m):fail('stale')})
  }

  function check(b) {
    return typeof b.command==='string' && !!b.command && (b.visible===undefined || typeof b.visible==='boolean') &&
      (b.progress==null || (Number.isFinite(b.progress) && b.progress>=0 && b.progress<=1)) &&
      ['string','number'].includes(typeof b.text) && String(b.text).trim() && [...String(b.text)].length<=10
  }
  function update(owner,a) {
    const b=mods?.core.entries('ui.badge').find(x=>x.p===owner && x.spec.id===a.id)?.spec
    if (!b) return fail('invalid')
    const next={...b}
    for (const k of ['text','progress','visible','target']) if (Object.hasOwn(a,k)) next[k]=a[k]
    if (!check(next)) return fail('invalid')
    if (next.visible!==false && !valid(next.target)) return fail('stale')
    Object.assign(b,next)
    badges()
    return {ok:true}
  }
  const keys=new WeakMap()
  function badges() {
    if (role!=='main') return
    routes.clear()
    const byPet=new Map()
    const commands=mods?.core.entries('commands.item')||[]
    for (const {p,spec:b} of mods?.core.entries('ui.badge')||[]) {
      const t=b.target??target()
      const cmd=commands.find(x=>x.p===p && x.spec.id===b.command)
      if (!cmd || !t || b.visible===false || !valid(t)) continue
      if (!keys.has(b)) keys.set(b,++sequence)
      const key=keys.get(b)
      routes.set(key,{p,cmd:cmd.spec,t,id:b.id})
      if (!byPet.has(t.petId)) byPet.set(t.petId,[])
      byPet.get(t.petId).push({key,label:p.id,text:String(b.text),progress:b.progress})
    }
    paint(byPet.get('main')||[])
    for (const p of peers.values()) {
      const rows=byPet.get(p.state.petId)||[], rev=JSON.stringify(rows)
      if (rev!==p.sent && (p.sent || rows.length)) send(p.id,{rows,target:p.state})
      p.sent=rev
    }
  }
  function run(key,t) {
    const r=routes.get(key)
    if (r?.p.active && same(t,r.t) && valid(t))
      pluginManager.panels.request(r.p,'command.run',{id:r.cmd.id,badge:{id:r.id,target:{...t}}})
  }
  function visible() {
    return rows.length && ready() && !pageHidden && !tucked && !updatingNow && farewellLine===null &&
      $('newsCard').classList.contains('hidden') && $('packGift').classList.contains('hidden')
  }
  function visibility() {
    if ($('pluginBadge')) $('pluginBadge').classList.toggle('hidden',!visible())
  }
  function paint(items,force=false) {
    const el=$('pluginBadge'), rev=JSON.stringify(items)
    if (!el || !force && rev===version) return
    version=rev
    rows=items
    if (rows.length<=1 || offset>=rows.length) { open=false; offset=0 }
    el.replaceChildren()
    function add(label,key,progress) {
      const node=document.createElement('div')
      node.textContent=label
      node.dataset.key=String(key)
      if (progress!=null) node.style.setProperty('--fraction',progress*100+'%')
      el.appendChild(node)
    }
    if (rows.length===1) add(rows[0].text,rows[0].key,rows[0].progress)
    else if (rows.length>1) {
      add(open?'×':'＋'+rows.length,0)
      if (open) {
        for (const b of rows.slice(offset,offset+4)) add(b.text+' · '+b.label,b.key,b.progress)
        if (rows.length>4) add('•••',-1)
      }
    }
    visibility()
  }
  function hit(x,y) {
    if (x==null || y==null) return false
    if (click && Date.now()-click.at<400 && Math.abs(x-click.x)+Math.abs(y-click.y)<6) return true
    if (!visible()) return false
    const el=$('pluginBadge')
    for (const node of el.children) {
      const b=toCanvas(node.getBoundingClientRect())
      if (x<b.left || x>b.left+b.width || y<b.top || y>b.top+b.height) continue
      click={x,y,at:Date.now()}
      const key=Number(node.dataset.key)
      if (key===0) { open=!open; offset=0 }
      else if (key<0) offset=offset+4>=rows.length?0:offset+4
      else {
        open=false
        if (role==='main') run(key,target())
        else report({click:key,target:target()})
      }
      paint(rows,true)
      return true
    }
    return false
  }
  return {target,valid,list,actor,changed,request,detach,receive,command,check,update,badges,hit,visibility,
    interaction(kind){ if (ready()) report({kind,target:target()}) },
    // 伴宠气泡
    bubble(text,pose){ if (role==='companion' && ready() && text) report({bubble:{text,pose,target:target()}}) },
    read:t=>!t || same(t,target())?state():peer(t)?.state||null}
})()
function pluginPeerMessage(id,body) { PluginPets.receive(id,body) }
function pluginPeerCommand(m) { PluginPets.command(m) }
