'use strict'
// 宿主补丁 A/B/C/D/E 回归：伴宠气泡桥接、slider 块、设置页面板按钮、菜单分组、设置页 range 滑条
const test = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), path = require('node:path')
const { makePage, flush } = require('./page_harness.cjs')

async function setup(names = ['a']) {
  const e = makePage()
  e.run("init({characters:{gpt:{name:'GPT',poses:{idle:['g']}}}});setPageHidden(false)")
  await e.advance(600)
  const scan = ids => e.run('setPlugins(' + JSON.stringify(ids.map(id => ({ id, src: 'file:///' + id + '/plugin.js?v=1', hash: '1'.repeat(64) }))) + ')')
  const command = (id, enabled) => e.run('userPluginCommand(' + JSON.stringify({ op: 'toggle', id, enabled, hash: '1'.repeat(64) }) + ')')
  function install(id, body) {
    command(id, true)
    e.run('userPluginCommand(' + JSON.stringify({ op: 'dev', id, enabled: true }) + ')')
    e.run("document.currentScript=document.body.children.find(s=>s.tagName==='SCRIPT'&&s.src.includes('/" + id + "/'))")
    e.run("CrossPet.register({apiVersion:1,activate(ctx){window['ctx" + id + "']=ctx;" + body + "}})")
    e.run('document.currentScript.onload();document.currentScript=null')
  }
  scan(names)
  const send = msg => e.run('pluginUIMessage(' + JSON.stringify(msg) + ')')
  const msgs = op => e.msgs().map(x => x.pluginUI).filter(x => x?.op === op)
  const menu = () => msgs('menu').at(-1)?.entries || []
  const req = (id, name, params = { id: 'tasks' }) => e.run('ctx' + id + '.request(' + JSON.stringify(name) + ',' + JSON.stringify(params) + ')')
  return { e, install, send, msgs, menu, req }
}

test('B：slider 块校验、渲染字段与拖动提交', async () => {
  const { e, install, send, msgs, req } = await setup()
  install('a', "window.last=null;ctx.add('ui.panel',{id:'tasks',title:'A',render:()=>({blocks:[{type:'slider',id:'vol',min:0,max:100,step:1,value:80,label:'音量'}]}),onAction(x){window.last=x}})")
  await req('a', 'panel.open')
  const { token, view } = msgs('open')[0]
  const b = view.blocks[0]
  assert.equal(b.type, 'slider')
  assert.equal(b.min, 0); assert.equal(b.max, 100); assert.equal(b.step, 1)
  assert.equal(b.action, 'vol'); assert.equal(b.value, 80)
  send({ op: 'action', token, body: { revision: view.revision, serial: 1, block: 'vol', action: 'vol', value: 42 } })
  await flush()
  assert.equal(e.run('last.value'), 42)
  assert.equal(e.run('typeof last.value'), 'number')
})

test('B：非法 slider（min>=max / 越界）渲染被拒', async () => {
  const { install, req } = await setup()
  install('a', "ctx.add('ui.panel',{id:'tasks',title:'A',render:()=>({blocks:[{type:'slider',id:'vol',min:5,max:5,value:5}]})})")
  assert.equal((await req('a', 'panel.open')).ok, false)
})

test('D：menuGroup 透传到菜单清单，未指定为 null', async () => {
  const { install, menu } = await setup()
  install('a', "ctx.add('commands.item',{id:'c',run(){}});ctx.add('ui.panel',{id:'tasks',title:'A',menuLabel:'调试面板',menuGroup:'桌宠音频',render:()=>({blocks:[]})});ctx.add('ui.menu',{id:'m',label:'旧式',command:'c'});ctx.add('ui.menu',{id:'m2',label:'分组',command:'c',menuGroup:'另一组'})")
  const entries = menu()
  assert.equal(entries.length, 3)
  const byLabel = Object.fromEntries(entries.map(x => [x.label, x.group]))
  assert.equal(byLabel['调试面板'], '桌宠音频')
  assert.equal(byLabel['分组'], '另一组')
  assert.equal(byLabel['旧式'], null)
})

test('C：info().panels 暴露带 menuLabel 的面板；op:panel 打开面板', async () => {
  const { e, install, msgs } = await setup()
  install('a', "ctx.add('ui.panel',{id:'tasks',title:'A',menuLabel:'调试面板',render:()=>({blocks:[]})});ctx.add('ui.panel',{id:'hidden',title:'H',render:()=>({blocks:[]})})")
  const panels = JSON.parse(e.run("JSON.stringify(pluginManager.core.info('a').panels)"))
  assert.deepEqual(panels, [{ id: 'tasks', label: '调试面板' }])
  e.run("userPluginCommand({op:'panel',id:'a',panel:'tasks'})")
  assert.equal(msgs('open').length, 1)
})

test('A：伴宠气泡经 pluginPeer 桥接为 pet.bubbleShown，陌生 peers 拒绝', async () => {
  const { e, install } = await setup()
  install('a', "window.ev=[];ctx.on('pet.bubbleShown',x=>ev.push(x))")
  e.run("window.pluginLab={roster:[{id:'c1',character:'gpt'}]}")
  const st = { role: 'companion', petId: 'pX', generation: 1, character: 'gpt', skin: '', client: null, pose: 'idle', hidden: false }
  e.run('pluginPeerMessage(' + JSON.stringify('c1') + ',' + JSON.stringify(JSON.stringify({ state: st })) + ')')
  const bubble = { text: '你好呀', pose: 'happy', target: { petId: 'pX', generation: 1, character: 'gpt', skin: '' } }
  e.run('pluginPeerMessage(' + JSON.stringify('c1') + ',' + JSON.stringify(JSON.stringify({ bubble })) + ')')
  const ev = e.run('ev')
  assert.equal(ev.length, 1)
  assert.equal(ev[0].text, '你好呀')
  assert.equal(ev[0].pose, 'happy')
  assert.equal(ev[0].target.character, 'gpt')
  assert.equal(ev[0].target.role, 'companion')
  // target 与 peer 状态不符 → 丢弃
  const bad = { ...bubble, target: { ...bubble.target, generation: 99 } }
  e.run('pluginPeerMessage(' + JSON.stringify('c1') + ',' + JSON.stringify(JSON.stringify({ bubble: bad })) + ')')
  assert.equal(e.run('ev.length'), 1)
})
test('E：range 设置登记校验与 config 提交', async () => {
  const { e, install } = await setup()
  install('a', "ctx.add('ui.settings',{id:'vol',label:'音量',type:'range',min:0,max:100,step:1,default:80,suffix:'%'})")
  assert.throws(() => e.run("ctxa.add('ui.settings',{id:'bad',label:'B',type:'range',min:5,max:5,default:5})"))
  assert.throws(() => e.run("ctxa.add('ui.settings',{id:'bad2',label:'B',type:'range',min:0,default:5})"))
  assert.throws(() => e.run("ctxa.add('ui.settings',{id:'bad3',label:'B',type:'range',min:0,max:100,default:80,suffix:'too long suffix'})"))
  const fields = JSON.parse(e.run("JSON.stringify(pluginManager.core.info('a').fields)"))
  assert.equal(fields[0].type, 'range')
  assert.equal(fields[0].default, 80)
  assert.equal((await e.run("ctxa.request('config.set',{id:'vol',value:42})")).ok, true)
  assert.equal((await e.run("ctxa.request('config.set',{id:'vol',value:101})")).ok, false)
  assert.equal((await e.run("ctxa.request('config.set',{id:'vol',value:4.5})")).ok, false)
})

test('E：设置页 range 渲染滑条+当前值+还原，拖动与还原提交', async () => {
  const { e } = await setup()
  e.run(fs.readFileSync(path.join(__dirname, '../app/web/plugin-settings.js'), 'utf8'))
  const f = { id: 'vol', label: '音量', type: 'range', min: 0, max: 100, step: 1, default: 80, suffix: '%' }
  e.run('window.f=' + JSON.stringify(f) + ';window.committed=[];window.ctl=pluginFieldControl(f,80,v=>{committed.push(v);ctl.applyField(f,v)})')
  const desc = JSON.parse(e.run("JSON.stringify({tag:ctl.tagName,cls:ctl.className,input:ctl.children[0].type,val:ctl.children[1].textContent,reset:ctl.children[2].textContent})"))
  assert.deepEqual(desc, { tag: 'DIV', cls: 'ctl plugin-range', input: 'range', val: '80%', reset: '还原' })
  e.run("window.i=ctl.children[0];i.validity={valid:true};Object.defineProperty(i,'valueAsNumber',{get(){return Number(this.value)}});i.value='42';i.oninput();i.onchange()")
  assert.deepEqual(JSON.parse(e.run('JSON.stringify(committed)')), [42])
  assert.equal(e.run('ctl.children[1].textContent'), '42%')
  e.run('ctl.children[2].onclick()')
  assert.deepEqual(JSON.parse(e.run('JSON.stringify(committed)')), [42, 80])
})

test('E：boolean 渲染为宿主同款开关 label.switch', async () => {
  const { e } = await setup()
  e.run(fs.readFileSync(path.join(__dirname, '../app/web/plugin-settings.js'), 'utf8'))
  e.run("window.sw=pluginFieldControl({id:'on',label:'启用',type:'boolean',default:true},true,v=>{window.lastBool=v})")
  const desc = JSON.parse(e.run("JSON.stringify({tag:sw.tagName,cls:sw.className,kids:sw.children.map(c=>c.tagName)})"))
  assert.deepEqual(desc, { tag: 'LABEL', cls: 'switch', kids: ['INPUT', 'SPAN'] })
  e.run("sw.children[0].checked=false;sw.children[0].onchange()")
  assert.equal(e.run('lastBool'), false)
})

test('E：滑条的冲突提示放在整行下面，不挤进行里', async () => {
  const { e } = await setup()
  e.run(fs.readFileSync(path.join(__dirname, '../app/web/plugin-settings.js'), 'utf8'))
  e.run("window.f={id:'vol',label:'音量',type:'range',min:0,max:100,step:1,default:80};window.ctl=pluginFieldControl(f,80,()=>{})")
  // 假 DOM 的 append 不收纯文字，这里跳过
  e.run(`window.make=document.createElement.bind(document)
    document.createElement=t=>{const n=make(t),add=n.append.bind(n);n.append=(...x)=>add(...x.filter(y=>typeof y!=='string'));return n}`)
  // 真页面的层次：外框 > 这一行 > 控件
  e.run(`window.placed=[]
    window.row={name:'row',after:n=>placed.push(n.className)}
    window.outer={name:'outer',querySelector:()=>null}
    row.parentNode=outer
    Object.defineProperty(ctl,'parentNode',{value:row})
    ctl.after=()=>placed.push('行里')
    ctl.querySelector=()=>null; row.querySelector=()=>null
    if (ctl.children[0].parentNode!==ctl) Object.defineProperty(ctl.children[0],'parentNode',{value:ctl})
    window.i=ctl.children[0];i.value='60';i.oninput();ctl.applyField(f,20)`)
  assert.deepEqual(JSON.parse(e.run('JSON.stringify(placed)')), ['plugin-conflict'])
})
