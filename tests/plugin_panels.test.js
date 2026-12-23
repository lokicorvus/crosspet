'use strict'
const test = require('node:test'), assert = require('node:assert/strict')
const {makePage,flush} = require('./page_harness.cjs')
async function setup(names=['a']) {
  const e=makePage()
  e.run("init({characters:{gpt:{name:'GPT',poses:{idle:['g']}}}});setPageHidden(false)")
  await e.advance(600)
  const scan=(ids,version=1)=>e.run('setPlugins('+JSON.stringify(ids.map(id=>({id,src:'file:///'+id+'/plugin.js?v='+version,hash:String(version).repeat(64)})))+')')
  const command=(id,enabled)=>e.run('userPluginCommand('+JSON.stringify({op:'toggle',id,enabled,hash:'1'.repeat(64)})+')')
  function install(id,body) {
    command(id,true)
    e.run('userPluginCommand('+JSON.stringify({op:'dev',id,enabled:true})+')')
    e.run("document.currentScript=document.body.children.find(s=>s.tagName==='SCRIPT'&&s.src.includes('/"+id+"/'))")
    e.run("CrossPet.register({apiVersion:1,activate(ctx){window['ctx"+id+"']=ctx;"+body+"}})")
    e.run('document.currentScript.onload();document.currentScript=null')
  }
  scan(names)
  const send=msg=>e.run('pluginUIMessage('+JSON.stringify(msg)+')')
  const msgs=op=>e.msgs().map(x=>x.pluginUI).filter(x=>x?.op===op)
  const menu=()=>msgs('menu').at(-1)?.entries||[]
  const req=(id,name,params={id:'tasks'})=>e.run('ctx'+id+'.request('+JSON.stringify(name)+','+JSON.stringify(params)+')')
  return {e,scan,command,install,send,msgs,menu,req}
}
const board = "let n=0;ctx.add('ui.panel',{id:'tasks',title:'A',menuLabel:'清单',render:()=>({blocks:[{type:'text',id:'count',text:String(n)},{type:'list',id:'rows',rows:[{id:'p',label:'<b>test</b>',actions:[{id:'done',label:'Done'}]}]}]}),onAction(e){n++;window.last=e}})"
test('两个插件同名面板彼此独立；重复打开聚焦；关闭不唤起；卸载撤销窗口和菜单',async()=>{
  const {install,menu,msgs,send,req,command}=await setup(['a','b'])
  install('a',board);install('b',board)
  assert.equal(menu().length,2)
  assert.deepEqual(menu().map(x=>x.label),['清单 · a','清单 · b'])
  send({op:'menu',key:menu()[0].key})
  const first=msgs('open')[0]
  assert.ok(first)
  await req('a','panel.open')
  assert.equal(msgs('open').length,1)
  assert.equal(msgs('focus').at(-1).token,first.token)
  await req('b','panel.open')
  const other=msgs('open')[1]
  assert.notEqual(first.token,other.token)
  send({op:'closed',token:first.token})
  assert.equal((await req('a','panel.refresh')).ok,true)
  assert.equal(msgs('open').length,2)
  command('b',false)
  assert.equal(msgs('close').at(-1).token,other.token)
  assert.equal(menu().length,1)
})
test('只转发当前版本的合法操作，旧窗口、旧脚本和未知动作都被拒绝',async()=>{
  const {e,install,send,msgs,req,scan,menu}=await setup()
  install('a',board)
  const key=menu()[0].key
  await req('a','panel.open')
  const {token,view}=msgs('open')[0]
  const action={op:'action',token,body:{revision:view.revision,serial:1,block:'rows',action:'done',rowId:'p'}}
  for(const patch of [{rowId:'other'},{action:'other'},{revision:0}]){
    send({...action,body:{...action.body,...patch}})
    await flush()
    assert.equal(e.run('window.last'),undefined)
  }
  send(action);await flush()
  assert.equal(e.run('last.rowId'),'p')
  assert.equal(msgs('update').at(-1).view.blocks[0].text,'1')
  e.run('window.last=null')
  send(action);await flush()
  assert.equal(e.run('window.last'),null)
  scan(['a'],2)
  install('a',board)
  send({op:'menu',key})
  send(action);await flush()
  assert.equal(e.run('window.last'),null)
  assert.equal(msgs('open').length,1)
  assert.equal(msgs('close').at(-1).token,token)
})
test('命令和菜单复用，动态撤销立即生效；拒绝含重复 id 的列表',async()=>{
  const {e,install,menu,send,req}=await setup()
  install('a',"window.n=0;ctx.add('commands.item',{id:'add',run(){n++}});window.off=ctx.add('ui.menu',{id:'entry',command:'add',label:'增加'});ctx.add('ui.panel',{id:'bad',title:'Bad',render:()=>({blocks:[{type:'list',id:'x',rows:[{id:'x',label:'a'},{id:'x',label:'b'}]}]})})")
  send({op:'menu',key:menu()[0].key})
  await req('a','command.run',{id:'add'})
  assert.equal(e.run('n'),2)
  e.run('off()')
  assert.equal(menu().length,0)
  assert.equal((await req('a','panel.open',{id:'bad'})).ok,false)
})

test('拒绝保存时刷新作者的错误块并返回失败回执；迟到的异步渲染不能重开窗口',async()=>{
  const {e,install,send,msgs,req}=await setup()
  install('a',"let note='';ctx.add('ui.panel',{id:'tasks',title:'Note',render:()=>({blocks:[{type:'input',id:'title'},{type:'text',id:'msg',text:note}]}),async onAction({value}){if(value==='wait')await new Promise(r=>window.resolvePanel=r);note='over limit';return false}})")
  await req('a','panel.open')
  const {token,view}=msgs('open')[0]
  const body={revision:view.revision,serial:1,action:'title',block:'title',field:'title',value:'too long'}
  await send({op:'action',token,body})
  const updated=msgs('update').at(-1).view
  assert.equal(updated.blocks[1].text,'over limit')
  assert.equal(updated.ack.error,'rejected')
  const late=send({op:'action',token,body:{...body,serial:2,revision:updated.revision,value:'wait'}})
  await req('a','panel.close')
  e.run('resolvePanel()')
  await late
  assert.equal(msgs('open').length,1)
  assert.equal(msgs('update').length,1)
})

test('本地图片仅登记相对路径，坏路径与超范围进度被拒绝',async()=>{
  const {e,install,req,msgs}=await setup()
  install('a',"ctx.add('assets.image',{id:'icon',path:'assets/ok.png'});window.fraction=.5;ctx.add('ui.panel',{id:'tasks',title:'A',render:()=>({blocks:[{type:'image',id:'self',asset:'icon',src:'https://bad/'},{type:'image',id:'avatar',character:'gpt'},{type:'progress',id:'work',value:fraction}]})})")
  for(const path of ['assets/../x.png','assets/a.svg','https://test/a.png','/private/a.png','assets/%2e.png'])
    assert.throws(()=>e.run("ctxa.add('assets.image',{id:'other',path:"+JSON.stringify(path)+"})"))
  assert.equal((await req('a','panel.open')).ok,true)
  const blocks=msgs('open')[0].view.blocks
  assert.equal(blocks[0].file,'plugins/a/assets/ok.png')
  assert.equal(blocks[1].file,'characters/gpt/avatar.webp')
  assert.equal(blocks[2].value,.5)
  assert.equal(blocks[0].src,undefined)
  e.run('fraction=1.5')
  assert.equal((await req('a','panel.refresh')).reason,'render')
})

test('重复推送相同视图时保留正在传递的点击，操作回执不能省略',async()=>{
  const {e,install,send,msgs,req}=await setup()
  install('a',"window.calls=0;ctx.add('ui.panel',{id:'tasks',title:'A',render:()=>({blocks:[{type:'button',id:'go',label:'A'}]}),onAction(){calls++}})")
  await req('a','panel.open')
  const {token,view}=msgs('open')[0]
  for(let i=0;i<5;i++) await req('a','panel.refresh')
  assert.equal(msgs('update').length,0)
  await send({op:'action',token,body:{revision:view.revision,serial:1,block:'go',action:'go'}})
  assert.equal(e.run('calls'),1)
  assert.equal(msgs('update')[0].view.ack.serial,1)
})
