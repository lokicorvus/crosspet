// 控制台在单独的桌宠页试跑一个已启用的可信插件。只替换该页的时钟和存储。
// 正式页不会安装替身，控制台不调用主桌宠的工作事件或借用它的存档。
;(() => {
  if (window.parent === window || location.hash !== '#plugin-lab') return
  const send = payload => parent.postMessage({crosspetLab:payload}, '*')
  window.pluginLab = {failed:true}
  const memory = new Map()
  const store = {
    getItem:key=>memory.get(String(key)) ?? null,
    setItem:(key,v)=>memory.set(String(key),String(v)),
    removeItem:key=>memory.delete(String(key)), clear:()=>memory.clear(),
    key:i=>[...memory.keys()][i] ?? null, get length(){return memory.size}
  }
  try {
    Object.defineProperty(window,'localStorage',{value:store})
    if (window.localStorage!==store) throw Error()
    Object.defineProperty(window,'sessionStorage',{value:store})
  } catch {
    send({error:'试跑存储不可用，已取消加载。'})
    return
  }
  const RealDate = Date
  const date = new RealDate()
  if (new URL(location.href).searchParams.get('clock')==='midnight') date.setHours(23,59,54,0)
  else date.setHours(10,0,0,0)
  let now = date.getTime(), serial=0, task=0, id='', initialized=false
  const timers = new Map()
  window.Date = class extends RealDate {
    constructor(...args) { super(...(args.length ? args : [now])) }
    static now() { return now }
  }
  function schedule(fn, ms, repeat, args) {
    if (typeof fn!=='function') throw Error('invalid timer')
    ms=Math.max(repeat?1:0,Number(ms)||0)
    const key=++serial
    timers.set(key,{at:now+ms,repeat:repeat?ms:0,fn,args})
    return key
  }
  window.setTimeout=(fn,ms,...args)=>schedule(fn,ms,false,args)
  window.setInterval=(fn,ms,...args)=>schedule(fn,ms,true,args)
  window.clearTimeout=window.clearInterval=key=>timers.delete(key)
  const logs=[]
  function log(text) {
    logs.push(new Date().toTimeString().slice(0,8)+'  '+text)
    if (logs.length>24) logs.shift()
  }
  async function advance(ms) {
    const end=now+ms
    for (let n=0;n<30000;n++) {
      let first=null
      for (const t of timers) if (t[1].at<=end && (!first || t[1].at<first[1].at)) first=t
      if (!first) { now=end; return }
      const [key,t]=first
      now=t.at
      if (t.repeat) t.at+=t.repeat
      else timers.delete(key)
      t.fn(...t.args)
      await Promise.resolve()
    }
    throw Error('timers')
  }
  function status() {
    const info=pluginManager?.core.info(id)
    if (!info) return
    const q=pluginManager.core.get(id)
    const current=mods?.read('pet.state')
    send({id,now,logs,status:info.status,pose:current?.shown||pose,character:charId,
      bubble:$('bubble').classList.contains('hide')?'':$('bubble').textContent,
      pending:q?pluginManager.read('reminder.pending',{},q):[],
      error:info.error?.stage||'',config:info.config,fields:info.fields,
      storage:JSON.stringify(q?.data.values || {}).slice(0,1800)})
  }
  const rounds=new Map()
  let companion=null, departed=null, badges=[], badgeIndex=0, generation=0
  function join() {
    if (companion) leave()
    companion={character:charId,skin:char()?.skin||'',role:'companion',petId:'sim-peer',generation:++generation,
      pose:'idle',shown:'idle',client:'lab-cli',hidden:false,tucked:false,activity:null}
    window.pluginLab.roster=[{id:'sim',character:charId,client:companion.client}]
    pluginPeerMessage('sim',{state:companion})
  }
  function leave() {
    if (companion) departed=companion
    companion=null; badges=[]
    window.pluginLab.roster=[]
    pluginPeerMessage('sim',{state:null})
  }
  window.pluginLab={
    status,log,roster:[],
    peer(id,m) {
      if (!companion || id!=='sim' || m.drop) return
      if (m.rows) { badges=m.rows; badgeIndex=0; log('同伴角标 '+badges.map(b=>b.text).join(' / ')); return }
      log('同伴收到 '+m.name)
      pluginPeerMessage(id,{ack:m.n,result:companion.activity?{ok:false,reason:'busy',blockedBy:companion.activity}:{ok:true}})
    },
    panel:panel=>send({id,panel}),
    report(name,r){log(name+' → '+(r.ok?'ok':r.reason+(r.blockedBy?' / '+r.blockedBy:'')))}
  }
  // 网络和系统命令不参与模拟。试跑只读内置网页、当前用户信任的插件及本地立绘。
  const csp=document.createElement('meta')
  csp.httpEquiv='Content-Security-Policy'
  csp.content="default-src 'none'; script-src 'unsafe-inline' file: https://crosspet.app https://crosspet.data; style-src 'unsafe-inline' file: https://crosspet.app; img-src file: data: https://crosspet.app https://crosspet.data; font-src file: https://crosspet.app"
  document.head.append(csp)
  const cases={
    success:['happy','Stop'], error:['oops','Stop'], interrupted:['surprised','Stop'],
    begin:['listening','UserPromptSubmit'], resume:['thinking','PostToolUse'], work:['writing','PreToolUse'], ask:['asking','PermissionRequest'], idle:['idle','SessionEnd']
  }
  async function run(m) {
    if (m.op==='start' && !initialized) {
      if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(m.id)) return
      initialized=true
      id=m.id
      setSizes(1,1,true)
      setLanguage(m.lang||'zh-Hans')
      init(m.manifest)
      setCharacter(m.character,true)
      setEggsEnabled(false)
      setShowMinis(false)
      await advance(800)
      const base=location.protocol==='file:' ? new URL('../plugins/',location.href) : new URL('https://crosspet.data/plugins/')
      const src=new URL(id+'/plugin.js?lab='+RealDate.now(),base).href
      setPlugins([{id,src}],m.version,false)
      userPluginCommand({op:'toggle',id,enabled:true})
      log('载入 '+id)
    } else if (initialized && m.id===id && pluginManager.core.get(id)?.active) {
      if (Object.hasOwn(cases,m.op)) {
        const [state,event]=cases[m.op]
        const session=['A','B','C'].includes(m.session)?m.session:'A'
        if (m.op==='begin' || !rounds.has(session)) rounds.set(session,String(++task))
        const peer=companion && session==='C' && companion.character===charId
        const s={pose:state,event,ts:now/1000,source:'lab',client:peer?'lab-cli':'lab-desktop',session,turn:rounds.get(session)}
        if (peer) {
          companion={...companion,pose:state,shown:state,activity:['Stop','SessionEnd'].includes(event)?null:state==='asking'?'asking':'work'}
          pluginPeerMessage('sim',{state:companion})
        }
        applyCharState(charId,s)
        setSessions(charId,{...sessions[charId],[session]:s})
        if (['Stop','SessionEnd'].includes(event)) rounds.delete(session)
      } else if (m.op==='join') join()
      else if (m.op==='leave') leave()
      else if (m.op==='touchPeer' && companion) pluginPeerMessage('sim',{kind:'pat',target:companion})
      else if (m.op==='peerBadge' && badges.length) pluginPeerMessage('sim',{click:badges[badgeIndex++%badges.length].key,target:companion})
      else if (m.op==='oldPeer' && departed) {
        const r=await pluginManager.core.request(pluginManager.core.get(id),'pet.show',{pose:'idle',target:departed})
        log('旧目标 → '+(r.reason||'ok'))
      } else if (m.op==='pat' || m.op==='poke') handleClick(m.op)
      else if (m.op==='advance' && [1000,5000,30000,60000,1500000].includes(m.ms)) await advance(m.ms)
      else if (m.op==='character' && manifest.characters[m.character]) {
        setCharacter(m.character,true)
        await advance(400)
      } else if (m.op==='failWrite') {
        window.pluginLab.failWrite=true
        log('仅试跑实例的下一次 storage.set 将返回 limit')
      } else if (m.op==='panel') {
        // 回调可能在等待时钟快进。不能阻塞后续 advance 命令。
        Promise.resolve(pluginUIMessage(m.message)).then(status,()=>log('panel error'))
      } else if (m.op==='config') userPluginCommand({op:'config',id,key:m.key,value:m.value})
      else if (m.op==='reset') userPluginCommand({op:'reset',id})
      else if (m.op==='lang') setLanguage(m.lang)
      else return
      log(m.op+(m.ms?' +'+m.ms/1000+'s':''))
      await advance(0)
    }
    await Promise.resolve()
    status()
  }
  let chain=Promise.resolve()
  window.addEventListener('message',e=>{
    const m=e.data?.crosspetSimulate
    if (e.source!==parent || !m) return
    chain=chain.then(()=>run(m)).catch(()=>send({error:'试跑中断，请重开并检查脚本或定时器。'}))
  })
  window.addEventListener('click',e=>{
    if (e.target.closest?.('#pluginBadge')) PluginPets.hit((e.clientX-fitX)/fit,(e.clientY-fitY)/fit)
  })
  window.addEventListener('load',()=>send({ready:true}))
})()
