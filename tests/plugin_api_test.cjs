'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const {makePage,WEB}=require('./page_harness.cjs')
const fs=require('node:fs'), path=require('node:path')
const poses=Object.fromEntries('idle pat proud happy tired surprised reading writing asking stretch drink sleeping greet_morning'.split(' ').map(p=>[p,[p+'.webp']]))
const manifest={characters:{gpt:{name:'GPT',poses,skinIds:['winter']},z:{name:'Z',poses}}}
const sample=JSON.stringify(manifest)
const list=(...names)=>'setPlugins('+JSON.stringify(names.map(id=>({id,src:'file:///demo/'+id+'/plugin.js?v=1',hash:'1'.repeat(64)})))+',"1.4.4",false)'
const toggle=(id,enabled=true)=>'userPluginCommand('+JSON.stringify({op:'toggle',id,enabled,hash:'1'.repeat(64)})+')'
const value=(e,expr)=>JSON.parse(e.run('JSON.stringify('+expr+')'))
const scripts='document.body.children.filter(x=>x.tagName==="SCRIPT")'
async function page(...names) {
  const e=makePage()
  e.run('init('+sample+'); setPageHidden(false); setEggsEnabled(false); window.Lang={current:"zh-Hans",t:s=>s}')
  await e.advance(600)
  e.run(list(...names))
  return e
}
function attach(e,id,script){
  e.run(toggle(id))
  e.run('document.currentScript='+scripts+'.find(x=>x.src.includes("/'+id+'/"))')
  e.run(script)
  e.run('document.currentScript.onload(); document.currentScript=null')
}
async function start(body) {
  const e=await page('demo')
  attach(e,'demo','CrossPet.register({apiVersion:1,activate(ctx){window.ctx=ctx;window.log=[];'+body+'}})')
  await e.advance(300)
  assert.equal(e.run("pluginManager.core.info('demo').status"),'active')
  return e
}
test('无授权不开脚本，不空轮询。手动刷新、移除、停用标记及重新放回',async()=>{
  const e=await page('demo')
  await e.advance(9000)
  assert.equal(e.run(scripts+'.length'),0)
  assert.ok(!e.msgs().some(m=>m.scanPlugins))
  attach(e,'demo','CrossPet.register({apiVersion:1,activate(ctx){window.c=ctx}})')
  e.run("userPluginCommand({op:'refresh'});"+list('demo'))
  assert.match(e.run(scripts+'[0].src'),/refresh=/)
  assert.equal((await e.run("c.request('pet.say',{text:'x'})")).reason,'stale')
  e.run("setPlugins([], '1', true)")
  assert.equal(e.run(scripts+'.length'),0)
  // 文件没了只停实例，放回来接着用。只有用户停用过的才要重新启用
  e.run(list('demo')+';setPlugins([])')
  assert.equal(e.run(scripts+'.length'),0)
  e.run(list('demo'))
  assert.equal(e.run(scripts+'.length'),1)
  e.run(toggle('demo',false)+';setPlugins([]);'+list('demo'))
  assert.equal(e.run(scripts+'.length'),0)
  assert.deepEqual(e.errors,[])
})
test('不同范围依次覆盖。普通摸头计数、原图、停用撤销和新气泡的归属',async()=>{
  const e=await start([
    "ctx.override('interaction.response',{character:'gpt',trigger:'pat'},({event})=>event.count===2?{pose:'proud'}:undefined)",
    "ctx.override('interaction.response',()=>({pose:'pat'}))",
    "ctx.on('pet.pat',e=>log.push(e.target.role))",
    "ctx.on('pet.poke',e=>log.push(e.character))",
  ].join(';'))
  e.run("handleClick('pat')")
  assert.equal(e.state().pose,'pat')
  e.run("handleClick('pat');notePat('z');notePoke('z')")
  assert.equal(e.state().pose,'proud')
  assert.deepEqual(value(e,'log'),['main','main','companion','z'])
  e.run("say('new');"+toggle('demo',false))
  assert.equal(e.state().pose,'idle')
  assert.equal(e.state().bubble,'new')
  assert.equal(e.run('ctx.signal.aborted || mods===null'),true)
})
test('只换演出，不改实际任务。结束前去重、会话补问、启动重放与脱敏',async()=>{
  const e=await start([
    "ctx.override('task.presentation',{pose:'writing'},()=>({pose:'reading'}))",
    "ctx.override('task.celebration',()=>({pose:'proud'}))",
    "for(const k of ['task.activity','task.finished','task.inputRequested'])ctx.on(k,e=>log.push(e))"
  ].join(';'))
  e.run("const s={session:'private-id',turn:'private-turn',text:'private-text',tool:'private-tool',client:'codex'};hook('gpt','writing','PreToolUse',s)")
  assert.equal(e.state().pose,'writing')
  assert.equal(e.run("ctx.read('pet.state').shown"),'reading')
  e.run("setSessions('gpt',sess(['private-id','asking','PreToolUse']));hook('gpt','asking','Notification',s)")
  await e.advance(2600)
  e.run("hook('gpt','happy','Stop',s);hook('gpt','happy','Stop',s)")
  await e.advance(2700)   // 正在演的提问要先满足最短停留
  assert.equal(e.run("ctx.read('pet.state').shown"),'proud')
  e.run("hook('gpt','proud','AfterAgent',{turn:'two'});hook('gpt','oops','Stop',{turn:'three'});hook('gpt','surprised','Stop',{turn:'four'});hook('gpt','idle','Stop');hook('gpt','happy','Stop',{ts:Date.now()/1000-30})")
  assert.deepEqual(value(e,"log.filter(x=>x.name==='task.finished').map(e=>e.result)"),['success','success','error','interrupted'])
  assert.equal(e.run("log.filter(x=>x.name==='task.inputRequested').length"),1)
  assert.doesNotMatch(e.run("JSON.stringify([log,ctx.read('sessions.list'),ctx.read('task.snapshot')])"),/private-/)
  assert.deepEqual(e.errors,[])
})
test('姿态时间、台词、气泡时长、语言与主动动作，忙时不抢，旧目标不串台',async()=>{
  const e=await start([
    "ctx.override('pet.presentation',{pose:'pat'},()=>({pose:'happy'}))",
    "ctx.override('pet.timing',()=>({ms:900}))",
    "ctx.override('pet.line',()=>({text:'example'}))",
    "ctx.override('pet.bubble',()=>({ms:400}))",
    "ctx.add('locale.strings',{id:'key',strings:{en:'English','zh-Hans':'Hans'}})",
    "for(const k of ['pet.poseChanged','pet.bubbleShown','pet.bubbleHidden','locale.changed','pet.characterChanged'])ctx.on(k,e=>log.push(e.name))"
  ].join(';'))
  e.run("const old=ctx.read('pet.state');handleClick('pat')")
  assert.equal(e.state().bubble,'example')
  assert.equal(e.run("ctx.read('pet.state').shown"),'happy')
  await e.advance(410);assert.equal(e.state().bubble,'')
  await e.advance(500);assert.equal(e.state().pose,'idle')
  e.run("Lang.current='en';pluginManager.language();setCharacter('z',true)")
  await e.advance(450)
  assert.equal(e.run("ctx.t('key')"),'English')
  for(const name of ['pet.poseChanged','pet.bubbleShown','pet.bubbleHidden','locale.changed','pet.characterChanged'])
    assert.ok(value(e,'log').includes(name),name)
  assert.equal((await e.run("ctx.request('pet.say',{text:'x',target:old})")).reason,'stale')
  e.run("hook('z','asking','PermissionRequest')")
  assert.equal((await e.run("ctx.request('pet.show',{pose:'happy'})")).reason,'busy')
  assert.deepEqual(e.errors,[])
})
test('任务以外的选择点、别名、跟随和已安装换装，读取能力清单',async()=>{
  const e=await start([
    "ctx.override('character.alias',()=>({name:'Test'}))",
    "ctx.override('skin.choose',()=>({skin:'winter'}))",
    "ctx.override('route.responders',()=>({ids:['z']}))",
    "ctx.on('skin.changed',e=>log.push(e.skin))"
  ].join(';'))
  assert.equal(e.state().caption,'Test')
  assert.equal(e.run("standsIn('z')"),true)
  assert.equal(e.run("ctx.read('app.capabilities').override.includes('route.responders')"),true)
  assert.equal(e.run("ctx.read('app.version')"),'1.4.4')
  assert.equal(e.run("ctx.read('characters.list').length"),2)
  assert.deepEqual(value(e,"ctx.read('skins.list')"),['','winter'])
  assert.equal((await e.run("ctx.request('skin.wear',{skin:'missing'})")).reason,'invalid')
  e.run("rollOutfit('gpt');manifest.characters.gpt.skin='winter';refreshLook('gpt')")
  await e.advance(450)
  assert.ok(e.msgs().some(m=>m.wear?.skin==='winter'))
  assert.deepEqual(value(e,'log'),['winter'])
  assert.equal((await e.run("ctx.request('character.select',{id:'z'})")).ok,true)
  assert.ok(e.msgs().some(m=>m.pluginCharacter==='z'))
  e.run(toggle('demo',false))
  assert.equal(e.state().caption,'GPT')
})
test('额外日历只问候一次，待机池和睡觉时间，额度低与恢复',async()=>{
  const e=await start([
    "ctx.add('calendar.event',{id:'today',date:'10-19',pose:'happy'})",
    "ctx.override('greeting.choice',()=>({pose:'proud'}))",
    "ctx.on('pet.greeted',e=>log.push(e.pose))",
    "ctx.override('idle.pool',()=>({poses:['stretch']}))",
    "ctx.override('idle.schedule',()=>({chance:1}))",
    "ctx.override('sleep.policy',()=>({afterMs:30000}))",
    "ctx.override('quota.alert',({event})=>({low:event.remaining[0]<.5}))",
    "ctx.on('quota.recovered',e=>log.push(e.reason))"
  ].join(';'))
  e.run("timeGreet('gpt',false);timeGreet('gpt',false)")
  assert.deepEqual(value(e,'log'),['proud'])
  await e.advance(19500)
  assert.equal(e.state().pose,'stretch')
  await e.advance(20000)
  assert.equal(e.state().pose,'sleeping')
  e.run("setQuota('gpt',{low:false,bars:[{left:.2}],private:'secret'})")
  assert.equal(e.run("ctx.read('quota.snapshot').low"),true)
  assert.doesNotMatch(e.run("JSON.stringify(ctx.read('quota.snapshot'))"),/secret/)
  e.run("setQuota('gpt',{bars:[{left:.85}]})")
  assert.deepEqual(value(e,'log'),['proud','normal'])
  assert.deepEqual(e.errors,[])
})

test('插件配置、迁移和热更保留，资源地址仅包内，预览不写账本',async()=>{
  const e=await start([
    "ctx.add('ui.settings',{id:'n',label:'N',type:'number',min:1,max:9,default:2})",
    "ctx.add('storage.migration',{version:1,run:()=>({migrated:true})})",
    "ctx.on('config.changed',e=>log.push(e.value))",
    "ctx.add('dev.scenario',{id:'demo',pose:'happy'})",
    "ctx.on('plugin.ready',()=>log.push('ready'))",
  ].join(';'))
  assert.equal((await e.run("ctx.request('config.set',{id:'n',value:10})")).reason,'invalid')
  assert.equal((await e.run("ctx.request('config.set',{id:'n',value:4})")).ok,true)
  assert.deepEqual(value(e,'log'),['ready',4])
  assert.equal((await e.run("ctx.request('storage.set',{key:'counter',value:12})")).ok,true)
  assert.equal(e.run("ctx.read('assets.resolve',{path:'assets/a.png'})"),'file:///demo/demo/assets/a.png?v=1')
  for(const file of ['../a.png','assets/../a.png','/secret.png','assets/a.js','assets/%2E.png'])
    assert.equal(e.run("ctx.read('assets.resolve',{path:'"+file+"'})"),null)
  const before=e.run("localStorage.getItem('crosspet-notebook')")
  assert.equal((await e.run("ctx.request('dev.preview',{id:'demo'})")).ok,true)
  assert.equal(e.state().pose,'idle')
  assert.equal(e.run("localStorage.getItem('crosspet-notebook')"),before)
  e.run(toggle('demo',false))
  attach(e,'demo',"CrossPet.register({apiVersion:1,activate(c){window.next=c;c.add('ui.settings',{id:'n',label:'N',type:'number',default:1});c.add('storage.migration',{version:1,run:()=>({})})}})")
  assert.deepEqual(value(e,"next.read('storage.snapshot')"),{migrated:true,counter:12})
  assert.equal(e.run("next.read('config.values').n"),4)
  assert.equal((await e.run("next.request('storage.delete',{key:'counter'})")).ok,true)
  assert.deepEqual(value(e,"next.read('storage.snapshot')"),{migrated:true})
  assert.equal(e.run("ctx.read('storage.snapshot')"),null)
})
test('隐藏时抑制周期任务，恢复不补播，撤销定时器、还原用户最新偏好',async()=>{
  const e=await start([
    "ctx.on('app.suspended',()=>log.push('pause'))",
    "ctx.on('app.resumed',()=>log.push('resume'))",
    "ctx.on('settings.changed',()=>log.push('changed'))",
    "ctx.override('settings.overlay',()=>({showName:false,aura:'off',muteDone:true}))",
    "ctx.add('timers.after',{ms:550,run:()=>log.push('after')})",
    "ctx.add('timers.at',{at:Date.now()+600,run:()=>log.push('at')})",
    "ctx.add('timers.every',{ms:500,run:()=>log.push('tick')})"
  ].join(';'))
  assert.ok(e.run("document.documentElement.classList.contains('no-name')"))
  e.run("setAuraMode('on');hook('gpt','happy','Stop')")
  assert.ok(!e.msgs().some(m=>m.taskDone))
  assert.equal(e.run("ctx.read('settings.public').aura"),'on')
  await e.advance(400)
  e.run('setPageHidden(true)')
  await e.advance(1500)
  e.run('setPageHidden(false)')
  await e.advance(420)
  assert.deepEqual(value(e,'log'),['changed','tick','after','at','pause','resume','tick'])
  e.run(toggle('demo',false))
  await e.advance(2000)
  assert.equal(e.run('log.length'),7)
  assert.ok(!e.run("document.documentElement.classList.contains('no-name')"))
  assert.ok(e.run("document.documentElement.classList.contains('aura-on')"))
})
test('停止等待中的 activate，超时、移除后返回的清理函数只执行一次',async()=>{
  const e=await page('demo')
  attach(e,'demo',"CrossPet.register({apiVersion:1,activate(ctx){window.late=ctx;window.done=0;return new Promise(resolve=>window.finish=()=>resolve(()=>done++))}})")
  assert.equal(e.run("pluginManager.core.info('demo').status"),'starting')
  await e.advance(11000)
  assert.equal(e.run("pluginManager.core.info('demo').error.stage"),'timeout')
  e.run('finish();setPlugins([])')
  await e.advance(10)
  assert.equal(e.run('done'),1)
  assert.equal((await e.run("late.request('pet.say',{text:'failed'})")).reason,'stale')
})
test('运行时规则异常、非法姿态和异步规则都不破坏默认反应',async()=>{
  const e=await start([
    "ctx.override('interaction.response',()=>{throw Error('private')})",
    "ctx.override('interaction.response',()=>({pose:'no-such-pose'}))",
    "ctx.override('interaction.response',async()=>({pose:'proud'}))",
    "ctx.override('pet.line',()=>({text:'ok'}))"
  ].join(';'))
  e.run("handleClick('pat')")
  assert.equal(e.state().pose,'pat')
  assert.equal(e.state().bubble,'ok')
  assert.doesNotMatch(e.run('JSON.stringify(pluginManager.core.diagnose())'),/private/)
  assert.ok(e.run("ctx.read('dev.trace').some(t=>t.point==='pet.line')"))
  assert.equal(e.run("pluginManager.core.diagnose().errors.length"),3)
})
test('自定提醒、既有提醒间隔和节能上限',async()=>{
  const e=await start([
    "ctx.add('reminder.kind',{id:'test',minutes:1,text:'ping',ms:8000})",
    "ctx.override('reminder.schedule',()=>({sit:10}))",
    "ctx.override('effects.budget',()=>({fps:0}))"
  ].join(';'))
  e.run("setBreakReminders({sit:true,sitEvery:60}); setPowerSave(true); lastActive=Date.now()")
  await e.advance(120000)
  assert.equal(e.state().bubble,'ping')
  assert.equal(e.run("ctx.read('app.runtime').powerSave"),true)
  assert.equal(e.run('fxFps'),0)
  e.run(toggle('demo',false))
  assert.equal(e.state().bubble,'')
  assert.deepEqual(e.errors,[])
})

// 直接执行交给 AI 的文档里的脚本。文档和入口改变时，三端的示例不能悄悄失效。
const guide=fs.readFileSync(path.join(WEB,'../../docs/插件.md'),'utf8').replace(/\r\n/g, "\n")
const examples=Array.from(guide.matchAll(/```js\n([\s\S]+?)\n```/g),m=>m[1])
test('开发文档覆盖公开名称，五个示例可独立运行、撤销',async()=>{
  assert.equal(examples.length,5)
  for (const [i,script] of examples.entries()) {
    const e=await page('demo')
    attach(e,'demo',script)
    await e.advance(300)
    assert.equal(e.run("pluginManager.core.info('demo').status"),'active')
    const caps=value(e,"pluginManager.core.get('demo') && pluginManager.read('app.version')")
    assert.equal(caps,'1.4.4')
    if(i===0){
      e.run("handleClick('pat');handleClick('pat');handleClick('pat')")
      assert.equal(e.state().pose,'proud')
    } else if(i===1){
      e.run("hook('gpt','oops','Stop',{turn:'one'});hook('gpt','proud','AfterAgent',{turn:'two'});handleClick('pat')")
      assert.equal(e.state().bubble,'完成轮次 1')
      e.run("userPluginCommand({op:'config',id:'demo',key:'showCount',value:false}); handleClick('poke'); handleClick('pat')")
      assert.notEqual(e.state().bubble,'完成轮次 1')
    } else if(i===2){
      assert.equal(e.run('mods.overlay.muteDone'),true)
      assert.equal(e.run("mods.core.entries('reminder.kind')[0].spec.minutes"),25)
    } else if (i===3) {
      e.run("userPluginCommand({op:'config',id:'demo',key:'goal',value:2.5})")
      assert.equal(e.run("pluginManager.core.info('demo').config.goal"),3)
      e.run("for (const turn of [1,2,3]) hook('gpt','happy','Stop',{turn}); handleClick('pat')")
      assert.match(e.state().bubble,/3\/3/)
      await e.advance(5200)
      assert.match(e.state().bubble,/今日达标/)
      assert.equal(e.run("JSON.parse(localStorage.getItem('crosspet-plugin:demo')).values.today.notified"),true)
    } else {
      const menu=e.msgs().find(m=>m.pluginUI?.op==='menu').pluginUI
      await e.run("pluginUIMessage("+JSON.stringify({op:'menu',key:menu.entries[0].key})+")")
      const m=e.msgs().find(m=>m.pluginUI?.op==='open').pluginUI
      const body={block:'draft',action:'save',serial:1,field:'draft',value:'test',revision:m.view.revision}
      await e.run("pluginUIMessage("+JSON.stringify({op:'action',token:m.token,body})+")")
      assert.equal(e.run("JSON.parse(localStorage.getItem('crosspet-plugin:demo')).values.memo"),'test')
    }
    assert.deepEqual(value(e,'pluginManager.core.diagnose().errors'),[])
    e.run(toggle('demo',false))
    assert.equal(e.run('mods'),null)
    assert.deepEqual(e.errors,[])
  }
  const p=await start('')
  for(const [k,names] of Object.entries(value(p,"ctx.read('app.capabilities')")))
    for(const name of names)assert.ok(guide.includes(name),k+' '+name)
})
test('在已有额度上启用、停用阈值覆盖，不误发充值或恢复提醒',async()=>{
  const e=await page('demo')
  e.run("setQuota('gpt',{low:false,bars:[{left:.23}]});window.recovered=0")
  attach(e,'demo',"CrossPet.register({apiVersion:1,activate(ctx){ctx.on('quota.recovered',()=>recovered++);ctx.override('quota.alert',()=>({low:true}))}})")
  assert.equal(e.state().pose,'tired')
  e.run(toggle('demo',false))
  assert.equal(e.state().pose,'idle')
  assert.equal(e.run('recovered'),0)
  assert.deepEqual(e.errors,[])
})

test('一次性延时任务与角色绑定，异步结果不会落到换上来的角色',async()=>{
  const e=await start("ctx.add('timers.after',{ms:1000,run:()=>log.push('stale')})")
  e.run("setCharacter('z',true)")
  await e.advance(1200)
  assert.deepEqual(value(e,'log'),[])
})

test('提醒队列按优先级等空闲，待机闲话可让位，插件气泡不可抢，同键去重', async()=>{
  const e=await start('')
  e.run("hook('gpt','writing','PreToolUse')")
  const low=e.run("ctx.request('reminder.enqueue',{text:'low',priority:'low',ms:1200,dedupeKey:'a'})")
  const high=e.run("ctx.request('reminder.enqueue',{text:'high',priority:'high',ms:1200})")
  assert.equal((await e.run("ctx.request('reminder.enqueue',{text:'again',dedupeKey:'a'})")).reason,'duplicate')
  assert.equal((await e.run("ctx.request('reminder.show',{text:'busy'})")).blockedBy,'work')
  await e.advance(2800)
  e.run("hook('gpt','idle','SessionEnd')")
  await e.advance(400)
  assert.equal((await high).ok,true)
  assert.equal(e.state().bubble,'high')
  assert.equal((await e.run("ctx.request('reminder.show',{text:'other'})")).blockedBy,'bubble')
  await e.advance(2000)
  assert.equal((await low).ok,true)
  assert.equal(e.state().bubble,'low')
  await e.advance(1400)
  assert.equal(e.state().bubble,'')
  assert.deepEqual(e.errors,[])
})
test('提醒限时、主动取消、换角、停用都给出明确结果',async()=>{
  const e=await start('')
  e.run('setPageHidden(true)')
  const ask=()=>e.run("ctx.request('reminder.enqueue',{dedupeKey:'test',text:'late',expiresIn:1200})")
  const first=ask()
  assert.equal((await e.run("ctx.request('reminder.cancel',{dedupeKey:'test'})")).ok,true)
  assert.equal((await first).reason,'cancelled')
  const expired=ask();await e.advance(1300)
  assert.deepEqual(JSON.parse(JSON.stringify(await expired)),{ok:false,reason:'expired',blockedBy:'hidden'})
  const stale=ask();e.run("setCharacter('z',true)");await e.advance(500)
  assert.equal((await stale).reason,'stale')
  const closed=ask();e.run(toggle('demo',false))
  assert.equal((await closed).reason,'stale')
  await e.advance(2000)
  assert.ok(!e.says().some(x=>x.line==='late'))
})
test('待机回收不误清后来出现的气泡，支持换行、行数和主动覆盖',async()=>{
  const e=await start("ctx.on('pet.pat',()=>ctx.request('pet.say',{text:'a\\nb',ms:4500,maxLines:2}))")
  e.run("handleClick('pat')")
  await e.advance(4100)
  assert.equal(e.state().pose,'idle')
  assert.equal(e.state().bubble,'a\nb')
  await e.advance(450)
  assert.equal(e.state().bubble,'')
  e.run("handleClick('pat');say('other')")
  await e.advance(4600)
  assert.equal(e.state().bubble,'other')
  assert.equal((await e.run("ctx.request('pet.say',{text:'a',maxLines:4})")).reason,'invalid')
})
test('姿态查询按当前已穿的皮肤取真实图，不把替补算作可用',async()=>{
  const e=await start('')
  assert.ok(value(e,"ctx.read('poses.list')").includes('happy'))
  assert.equal(e.run("ctx.read('poses.has',{pose:'proud'})"),true)
  assert.equal(e.run("ctx.read('poses.has',{pose:'missing'})"),false)
  assert.equal(e.run("ctx.read('poses.has',{pose:'constructor'})"),false)
  assert.deepEqual(value(e,"ctx.read('poses.list',{character:'missing'})"),[])
  e.run("manifest.characters.gpt.poses={idle:['i']}")
  assert.equal(e.run("ctx.read('poses.has',{pose:'proud'})"),false)
  assert.equal(e.run("ctx.read('poses.has',{character:'z',pose:'proud'})"),true)
})
test('设置的步长、整数、联动、翻译和恢复默认值使用同一套校验',async()=>{
  const e=await start([
    "ctx.add('ui.settings',{id:'on',label:{'zh-Hans':'开关',en:'Enable'},type:'boolean',default:true})",
    "ctx.add('ui.settings',{id:'n',type:'integer',min:1,max:9,default:3,group:'group',label:'n',description:'desc',visibleWhen:{id:'on',value:true}})",
    "ctx.add('ui.settings',{id:'x',type:'number',min:0.1,step:0.2,default:0.3,label:'x'})",
    "ctx.on('config.changed',({id})=>log.push(ctx.read('config.values')[id]))"
  ].join(';'))
  for (const [id,v,allowed] of [['n',2.5,false],['n',7,true],['x',0.4,false],['x',0.7,true],['on',false,true]])
    assert.equal((await e.run("ctx.request('config.set',"+JSON.stringify({id,value:v})+")")).ok,allowed)
  const info=()=>value(e,"pluginManager.core.info('demo')")
  assert.equal(info().fields[0].label,'开关')
  assert.ok(!info().fields.some(f=>f.id==='n'))
  e.run("Lang.current='en';pluginManager.language()")
  assert.equal(info().fields[0].label,'Enable')
  e.run("Lang.current='ja';pluginManager.language()")   // 插件没写日文：先用英文
  assert.equal(info().fields[0].label,'Enable')
  assert.equal((await e.run("ctx.request('config.reset')")).ok,true)
  assert.deepEqual(info().config,{on:true,n:3,x:0.3})
  assert.deepEqual(value(e,'log'),[7,0.7,false,true,3,0.3])
  assert.equal(info().fields[1].description,'desc')
})

test('临近夜间推迟的提醒到期后不会在白天补发，立即提醒保留原有行为',async()=>{
  const night=makePage(Date.UTC(2026,9,19,23,10))
  night.run('init('+sample+');setPageHidden(false);setEggsEnabled(false)')
  await night.advance(600)
  night.run(list('night'))
  attach(night,'night',"CrossPet.register({apiVersion:1,activate(ctx){window.c=ctx}})")
  const once=await night.run("c.request('reminder.enqueue',{text:'notice',waitUntilIdle:false})")
  assert.equal(once.blockedBy,'night')
  const r=night.run("c.request('reminder.enqueue',{text:'late',expiresIn:500})")
  await night.advance(510)
  assert.equal((await r).reason,'expired')
  assert.equal(night.run("c.read('reminder.pending').length"),0)
  assert.ok(!night.says().some(x=>x.line==='late'))
  assert.ok((await night.run("c.request('reminder.show',{text:'explicit'})")).ok)
})
test('两个插件同名去重键独立，旧实例卸载不影响另一条提醒',async()=>{
  const e=await page('a','b')
  for(const name of ['a','b']) attach(e,name,"CrossPet.register({apiVersion:1,activate(ctx){window."+name+"Ctx=ctx}})")
  e.run("hook('gpt','asking','PermissionRequest')")
  const one=e.run("aCtx.request('reminder.enqueue',{text:'one',dedupeKey:'same'})")
  const two=e.run("bCtx.request('reminder.enqueue',{text:'two',dedupeKey:'same'})")
  await e.advance(500)
  assert.equal(e.run("bCtx.read('reminder.pending')[0].blockedBy"),'asking')
  e.run(toggle('a',false))
  assert.equal((await one).reason,'stale')
  await e.advance(3000)
  e.run("hook('gpt','idle','SessionEnd')")
  await e.advance(500)
  assert.equal((await two).ok,true)
  assert.equal(e.state().bubble,'two')
  assert.equal(e.run("bCtx.read('reminder.pending').length"),0)
})
test('进阶示例等待期间关闭提醒会撤销，下一次成功才标记已经提醒',async()=>{
  const e=await page('demo')
  attach(e,'demo',examples[3])
  await e.advance(300)
  e.run("for (const turn of [1,2,3]) hook('gpt','happy','Stop',{turn})")
  await e.advance(300)
  const saved=()=>value(e,"JSON.parse(localStorage.getItem('crosspet-plugin:demo')).values.today")
  assert.equal(saved().notified,false)
  e.run("userPluginCommand({op:'config',id:'demo',key:'notify',value:false})")
  await e.advance(8000)
  assert.equal(saved().notified,false)
  assert.ok(!e.says().some(x=>x.line?.includes('今日达标')))
  e.run("userPluginCommand({op:'config',id:'demo',key:'notify',value:true});hook('gpt','proud','AfterAgent',{turn:4})")
  await e.advance(7000)
  assert.equal(saved().notified,true)
  assert.equal(e.says().filter(x=>x.line?.includes('今日达标')).length,1)
})

test('同时两轮逆序结束、会话卡重放、来源隔离、未知轮次和隐私',async()=>{
  const e=await start("for(const k of ['task.started','task.finished','sessions.changed'])ctx.on(k,x=>log.push(x))")
  e.run("const a={source:'codex',client:'codex',session:'private-session',turn:'private-turn'},b={...a,session:'private-b'};for(const x of [a,b])hook('gpt','listening','UserPromptSubmit',x)")
  e.run("const map=Object.fromEntries([a,b].map(x=>[x.session,{...x,ts:Date.now()/1000,pose:'listening',event:'UserPromptSubmit'}]));setSessions('gpt',map);setSessions('gpt',Object.fromEntries(Object.entries(map).reverse()))")
  e.run("for(const x of [b,a,a])hook('gpt','happy','Stop',x)")
  const [one,two,change,second,first]=value(e,'log')
  assert.equal(e.run('log.length'),5)
  assert.equal(change.name,'sessions.changed')
  assert.notEqual(one.sessionRef,two.sessionRef)
  assert.notEqual(one.turnRef,two.turnRef)
  assert.equal(one.turnRef,first.turnRef)
  assert.equal(two.turnRef,second.turnRef)
  assert.equal(e.run("ctx.read('sessions.list')[0].sessionRef"),two.sessionRef)
  assert.equal(e.run("ctx.read('task.snapshot').turnRef"),one.turnRef)
  assert.equal(first.actor.petId,'main')
  e.run("hook('gpt','listening','UserPromptSubmit',{...a,source:'cursor'});hook('gpt','happy','Stop')")
  assert.notEqual(e.run('log[5].turnRef'),one.turnRef)
  assert.equal(e.run('log[6].turnRef'),null)
  assert.doesNotMatch(e.run('JSON.stringify(log)'),/private/)
})
const PHASE="for(const k of ['task.compactStarted','task.compactFinished','task.subagentStarted','task.subagentFinished'])ctx.on(k,x=>log.push(x))"
const phases=e=>value(e,"log.map(x=>x.name.slice(5)+(x.reason?':'+x.reason:''))")
const settle=e=>e.advance(700)
test('压缩：主状态和会话卡谁先到都一样，明说压完、接着干活、超时各结束一次',async()=>{
  for (const order of ['main();card()','card();main()']) {
    const e=await start(PHASE)
    // 一次轮询之间就压完了：主状态只剩结束，会话卡两条都在。手动压缩的事件已改名成 Stop
    e.run("const a={source:'codex',session:'private-a',turn:'1'},t=Date.now()/1000,u=t+.05;const main=()=>hook('gpt','happy','Stop',{...a,ts:u,recent:[{event:'PostCompact',ts:u}]}),card=()=>setSessions('gpt',{[a.session]:{...a,event:'Stop',pose:'happy',ts:u,recent:[{event:'PreCompact',ts:t},{event:'PostCompact',ts:u}]}});"+order)
    await settle(e)
    assert.deepEqual(phases(e),['compactStarted','compactFinished:completed'],order)
    assert.equal(e.run('log[1].startedAt===log[0].ts && log[1].sessionRef===log[0].sessionRef && log[1].ts>log[0].ts'),true)
    assert.doesNotMatch(e.run('JSON.stringify(log)'),/private/)
  }
  const e=await start(PHASE)
  e.run("const a={source:'codex',session:'a',turn:'1'};hook('gpt','compact','PreCompact',a)")
  await e.advance(300)
  // 别的对话、自己的子任务在干活，都不算压完
  e.run("hook('gpt','reading','PreToolUse',{...a,session:'b'});hook('gpt','reading','PreToolUse',{...a,child:true})")
  await settle(e)
  assert.deepEqual(phases(e),['compactStarted'])
  e.run("hook('gpt','reading','PreToolUse',a);hook('gpt','thinking','PostToolUse',a)")
  await settle(e)
  assert.deepEqual(phases(e),['compactStarted','compactFinished:inferred'])
  e.run("log.length=0;hook('gpt','compact','PreCompact',a)")
  await e.advance(602000)
  assert.deepEqual(phases(e),['compactStarted','compactFinished:expired'])
  e.run("log.length=0;hook('gpt','compact','PreCompact',{source:'x'})")
  await settle(e)
  e.run("hook('gpt','reading','PreToolUse',{source:'x'})")
  await settle(e)
  assert.deepEqual(phases(e),['compactStarted'],'认不出会话的不猜')
  assert.deepEqual(e.errors,[])
})
test('子任务：派出好几个各报一次，先后和轮次照发生时的，旧记录不重播，停用后不再报',async()=>{
  const e=await start(PHASE)
  e.run("const n=Date.now()/1000,a={source:'claude-hooks',session:'s',turn:'B'},rec=[[-9,'Start'],[0,'Start'],[.01,'Start'],[.02,'Stop']].map(([d,k])=>({event:'Subagent'+k,ts:n+d,turn:'A'}));hook('gpt','thinking','SubagentStop',{...a,ts:n+.02,recent:rec.slice(3)});for(const ts of [n+.02,n+.03])setSessions('gpt',{s:{...a,event:'UserPromptSubmit',pose:'listening',ts,recent:[...rec,null,{event:'toString',ts:n}]}})")
  await settle(e)
  assert.deepEqual(phases(e),['subagentStarted','subagentStarted','subagentFinished'])
  assert.equal(e.run("new Set(log.map(x=>x.turnRef)).size===1 && log[0].turnRef!==ctx.read('sessions.list')[0].turnRef"),true)
  e.run("log.length=0;hook('gpt','thinking','SubagentStop',a);"+toggle('demo',false))
  await settle(e)
  assert.deepEqual(phases(e),[])
  assert.deepEqual(e.errors,[])
})
test('两个对话一起干活：Cursor 被盖掉的从会话卡补，DeepSeek 不重复提问、压缩不串',async()=>{
  const e=await start(PHASE+";for(const k of ['task.inputRequested','task.inputCleared'])ctx.on(k,x=>log.push(x))")
  e.run("const now=()=>Date.now()/1000,card=(source,event,pose)=>({source,client:source,event,pose,ts:now()});setSessions('gpt',{A:card('cursor','PreCompact','compact'),B:card('cursor','PostToolUse','thinking')});hook('gpt','thinking','PostToolUse',{source:'cursor',session:'B'})")
  await settle(e)
  assert.deepEqual(phases(e),['compactStarted'])
  e.run("setSessions('gpt',{A:card('cursor','PostToolUse','thinking')})")
  await settle(e)
  assert.deepEqual(phases(e),['compactStarted','compactFinished:inferred'])
  // DeepSeek 的主状态不带会话编号
  e.run("log.length=0;const ds=map=>setSessions('gpt',map),main=(ev,p)=>hook('gpt',p,ev,{source:'deepseek'});ds({A:card('deepseek','PreToolUse','asking')});main('PreToolUse','asking')")
  await e.advance(300)
  e.run("ds({A:card('deepseek','PostToolUse','thinking')});main('PostToolUse','thinking')")
  await e.advance(601000)
  assert.deepEqual(phases(e),['inputRequested','inputCleared:continued'])
  e.run("log.length=0;const A=card('deepseek','PreCompact','compact');ds({A});main('PreCompact','compact')")
  await settle(e)
  e.run("const B=card('deepseek','PreCompact','compact');ds({A,B});main('PreCompact','compact')")
  await settle(e)
  e.run("const A2=card('deepseek','PostCompact','thinking');ds({A:A2,B});main('PostCompact','thinking')")
  await settle(e)
  e.run("ds({A:A2,B:card('deepseek','PostCompact','thinking')});main('PostCompact','thinking')")
  await settle(e)
  assert.deepEqual(phases(e),['compactStarted','compactStarted','compactFinished:completed','compactFinished:completed'])
  assert.deepEqual(value(e,'[log[0].sessionRef===log[2].sessionRef,log[1].sessionRef===log[3].sessionRef]'),[true,true])
  assert.deepEqual(e.errors,[])
})
test('异步问题返回不等于处理完，继续、结束、过期各清一次',async()=>{
  const e=await start("for(const k of ['task.inputRequested','task.inputCleared'])ctx.on(k,x=>log.push(x))")
  e.run("const a={source:'codex',session:'a',turn:'1'},b={...a,session:'b'};hook('gpt','asking','PreToolUse',{...a,asyncAskTs:Date.now()/1000});hook('gpt','asking','PermissionRequest',b)")
  await e.advance(300)
  e.run("for(const x of [a,b])hook('gpt','thinking','PostToolUse',x)")
  assert.equal(e.run("log.length"),3)
  assert.equal(e.run("log[2].turnRef===log[1].turnRef"),true)
  assert.equal(e.run("!!log[2].requestRef && log[2].requestRef===log[1].requestRef && log[0].requestRef!==log[1].requestRef"),true)
  e.run("hook('gpt','happy','Stop',a);hook('gpt','happy','Stop',a);hook('gpt','asking','PermissionRequest',{...b,turn:'2'})")
  await e.advance(601000)
  assert.deepEqual(value(e,"log.filter(x=>x.reason).map(x=>x.reason)"),['continued','ended','expired'])
})
test('同名的两个页面之间只转发纯数据，各自应答，换绑定和离场后旧目标失效',async()=>{
  const e=await start("for(const k of ['pet.pat','pets.changed','task.activity'])ctx.on(k,x=>log.push(x))")
  const other=makePage()
  const info={id:'gpt@cli',client:'cli',key:'gpt@cli',character:'gpt'}
  e.run('companionsState={pets:['+JSON.stringify(info)+']}')
  other.run("setRole('companion',"+JSON.stringify(info)+");init("+sample+");setPageHidden(false)")
  await other.advance(700)
  let i=0,j=0
  async function wire() {
    for (const m of e.msgs().slice(i)) if (m.companionCall?.fn==='pluginPeerCommand')
      other.run('pluginPeerCommand('+JSON.stringify(m.companionCall.args[0])+')')
    i=e.msgs().length
    await other.advance(1)
    for (const m of other.msgs().slice(j)) if (m.pluginPeer)
      e.run("pluginPeerMessage('gpt@cli',"+JSON.stringify(m.pluginPeer)+")")
    j=other.msgs().length
    await e.advance(1)
  }
  await wire()
  assert.equal(other.run('pluginManager'),null)
  assert.equal(e.run("ctx.read('pets.list').length"),2)
  other.run("handleClick('pat')")
  await wire()
  e.run("const peer=log.find(x=>x.name==='pet.pat').target;window.answer=ctx.request('pet.say',{text:'peer',target:peer})")
  await wire()
  assert.equal((await e.run("answer")).ok,true)
  assert.equal(other.state().bubble,'peer')
  assert.notEqual(e.state().bubble,'peer')
  assert.equal(e.run("ctx.read('pet.state',{target:peer}).client"),'cli')
  e.run("hook('gpt','writing','PreToolUse',{client:'cli'})")
  assert.equal(e.run("log.find(x=>x.name==='task.activity').actor.petId"),e.run("peer.petId"))
  e.run("window.pendingReply=ctx.request('pet.show',{pose:'happy',target:peer});companionsState.pets[0].client='desktop';PluginPets.changed()")
  await e.advance(1)
  assert.equal((await e.run('pendingReply')).reason,'stale')
  assert.equal((await e.run("ctx.request('pet.say',{text:'stale',target:peer})")).reason,'stale')
  other.run("leaveNow()")
  await wire()
  assert.equal(e.run("ctx.read('pets.list').length"),1)
  assert.deepEqual(e.errors.concat(other.errors),[])
})
test('独立提醒队列，同一个键可投不同目标，忙的同伴不拦主宠',async()=>{
  const e=await start('')
  e.run("const t={petId:'p1',role:'companion',generation:7,character:'gpt',skin:'',client:'cli'};companionsState={pets:[{...t,id:'w'}]};pluginPeerMessage('w',{state:t});say('');setPose('idle');window.left=ctx.request('reminder.enqueue',{target:t,dedupeKey:'x',text:'busy'});window.right=ctx.request('reminder.enqueue',{dedupeKey:'x',text:'free'})")
  await e.advance(50)
  assert.equal((await e.run('right')).ok,true)
  assert.equal(e.state().bubble,'free')
  e.run(toggle('demo',false))
  assert.equal((await e.run('left')).reason,'stale')
})
test('角标点击与双击、共享选择、更新撤销、停用收回命中区',async()=>{
  const e=await start("ctx.add('commands.item',{id:'open',run:x=>log.push(x)});window.undo=ctx.add('ui.badge',{id:'one',text:1,command:'open'})")
  const before=e.run("JSON.parse(hitRects()).length")
  e.run("handleClick('pat',44,44);appClick(44,44)")
  assert.equal(e.run('log[0].target.petId'),'main')
  assert.equal(e.run('log.length'),1)
  assert.equal(e.msgs().some(m=>m.openApp||m.patted),false)
  assert.equal((await e.run("ctx.request('badge.update',{id:'one',progress:2})")).reason,'invalid')
  assert.equal((await e.run("ctx.request('badge.update',{id:'one',progress:0,text:'0%'})")).ok,true)
  e.run("ctx.add('ui.badge',{id:'two',text:'B',command:'open'})")
  await e.advance(500)
  e.run("handleClick('pat',50,50)")
  assert.equal(e.run("$('pluginBadge').children.length"),3)
  e.run("undo();setPageHidden(true)")
  await e.advance(10)
  assert.equal(e.run("$('pluginBadge').classList.contains('hidden')"),true)
  e.run("setPageHidden(false);"+toggle('demo',false))
  assert.equal(e.run('JSON.parse(hitRects()).length'),before-1)
})
