// 设置只渲染登记的数据。插件与字段都有稳定身份，避免整表重建造成误提交。
function setUserPlugins(text) {
  const list = $('userPluginList')
  if (!list) return
  const {disabled,blocked,rows}=JSON.parse(text)
  const {keyed,setText}=PluginFields
  const send=(op,extra={})=>post({cmd:'userPlugins',op,...extra})
  const el=(tag,cls='',text='')=>{
    const node=document.createElement(tag)
    if (cls) node.className=cls
    node.textContent=text
    return node
  }
  const button=(label,action)=>{
    const b=el('button','',label)
    b.type='button'
    b.onclick=action
    return b
  }
  const states={active:'运行中',starting:'启动中',failed:'启动失败',off:'已停用',changed:'这份代码和你上次信任的不一样，已停下。看过没问题再点「信任并启用」',
    missing:'找不到文件，放回插件文件夹会自动恢复'}
  function makeEntry(row) {
    if (row.notice) return el('small')
    const box=el('div','plugin-entry')
    const top=el('div','item'), label=el('div','label',row.id)
    const status=el('small'), dev=el('small'), error=el('small','warn'), ctl=el('div','ctl')
    const toggle=button('',()=>send('toggle',{id:row.id,enabled:!box.running,hash:box.hash}))
    const fields=el('div'), actions=el('div'), details=el('details')
    const rules=el('small'), hits=el('div')
    details.append(el('summary','','替换规则'),rules,hits)
    label.append(status,dev,error)
    ctl.append(toggle)
    top.append(label,ctl)
    box.append(top,fields,actions,details)
    box.parts={status,dev,error,toggle,fields,actions,details,rules,hits}
    return box
  }
  function paint(box,row) {
    if (row.notice) { setText(box,row.notice); return }
    const {id,enabled,error}=row, part=box.parts
    const changed=row.status==='changed'
    box.running=enabled && !changed
    box.hash=row.hash
    setText(part.status,error?.stage==='version'?(error.newer?'这个插件要更新版的 CrossPet 才能用，文件和数据都留着':'插件里的 apiVersion 写得不对'):states[row.status])
    setText(part.dev,row.dev?'开发中，代码改了会直接运行，不再问你':'')
    setText(part.error,error?id+'/plugin.js'+(error.line?' · '+error.line:'')+' · '+error.stage:'')
    setText(part.toggle,box.running?'停用':'信任并启用')
    const active=row.status==='active'
    const fields=active?row.fields:[]
    let group
    keyed(part.fields,fields,f=>f.id+':'+f.type,field=>{
      const wrap=el('div'), head=el('h3'), label=el('label','item')
      const caption=el('span','label'), title=el('span'), note=el('small')
      const input=pluginFieldControl(field,row.config[field.id],value=>
        send('config',{id,key:field.id,value,instance:row.instance}))
      caption.append(title,note)
      label.append(caption,input)
      wrap.append(head,label)
      wrap.parts={input,head,title,note}
      return wrap
    },fieldUpdate)
    function fieldUpdate(wrap,f) {
      const {head,title,note,input}=wrap.parts
      head.hidden=!f.group || group===f.group
      setText(head,f.group||'')
      group=f.group
      setText(title,f.label)
      setText(note,f.description||'')
      note.hidden=!f.description
      input.applyField(f,row.config[f.id])
    }
    const buttons=active?row.scenarios.map(key=>({key:'preview:'+key,label:'预览 · '+key,op:'preview',scenario:key})):[]
    if (active) for (const pn of row.panels||[]) buttons.push({key:'panel:'+pn.id,label:'打开 · '+pn.label,op:'panel',panel:pn.id})
    if (active && Object.keys(row.config).length) buttons.unshift({key:'reset',label:'恢复插件默认设置',op:'reset'})
    if (changed) buttons.unshift({key:'drop',label:'停用',op:'toggle',enabled:false})
    else if (enabled && row.status!=='missing') buttons.unshift(row.dev?{key:'dev-off',label:'改回每次确认',op:'dev',enabled:false}:
      {key:'dev-on',label:'开发中，自动重载',op:'dev',enabled:true})
    keyed(part.actions,buttons,b=>b.key,b=>button(b.label,()=>send(b.op,{id:row.id,key:b.scenario,panel:b.panel,...('enabled' in b?{enabled:b.enabled}:{instance:row.instance})})),()=>{})
    part.details.hidden=!active || !row.rules.length
    setText(part.rules,active?row.rules.join(' · '):'')
    if (active) setText(part.hits,row.trace.map(t=>t.point+' → '+t.fields.join(', ')).join(' · '))
  }
  const blockedText={unreadable:'插件的存档暂时读不到，先不运行插件，免得盖掉它。每隔几秒会再试一次。',
    full:'插件的存档没能完整恢复，先不运行插件，免得盖掉它。每隔几秒会再试一次。',
    newer:'插件的存档是更新版的 CrossPet 存的，这一版读不了，先不运行插件。更新 CrossPet 就能继续用，文件和数据都留着。'}
  const entries=blocked?[{notice:blockedText[blocked]}]:disabled?[{notice:'检测到 .disabled，已跳过所有本地插件。移走标记后点刷新。'}]:
    !rows.length?[{notice:'还没有插件。在插件文件夹里新建 my-pet/plugin.js，保存后点刷新。'}]:rows
  keyed(list,entries,row=>row.notice?'notice':row.id+':'+(row.instance||0),makeEntry,paint)
  $('userPluginStop').disabled=!!blocked || !rows.some(r=>r.enabled)
  window.Lang?.apply()
}

function pluginFieldControl(f,value,commit) {
  const input=document.createElement(f.type==='select'?'select':'input')
  input.dataset.pluginField=f.id
  const toggle=f.type==='boolean', range=f.type==='range',
    numeric=f.type==='integer'||f.type==='number'||range
  if (toggle) input.type='checkbox'
  else if (range) input.type='range'
  else if (numeric) input.type='number'
  else if (f.type==='text') { input.type='text'; input.maxLength=300 }
  let stored=value, composing=false, dirty=false, options='', conflict=false
  const val=range?document.createElement('span'):null
  if (val) val.className='val'
  const write=v=>{ if(toggle) input.checked=v; else input.value=v; if(val) val.textContent=v+(f.suffix||'') }
  const warn=on=>{
    conflict=on
    // 提示放在整行下面。滑条外面多包了一层
    const row=range?input.parentNode?.parentNode:input.parentNode
    if (!row) return
    let warning=row.parentNode.querySelector('.plugin-conflict')
    if (on && !warning) {
      warning=document.createElement('div')
      warning.className='plugin-conflict'
      warning.setAttribute('role','status')
      warning.append('选项已在别处更新，保留当前输入？')
      for (const [label,keep] of [['保留输入',true],['采用新值',false]]) {
        const b=document.createElement('button')
        b.type='button'
        b.textContent=label
        b.onclick=()=>{ warn(false); if (keep) submit(); else { dirty=false; write(stored) } }
        warning.append(b)
      }
      row.after(warning)
    }
    if (!on) warning?.remove()
  }
  input.applyField=(field,v)=>{
    input.setAttribute('aria-label',field.label)
    if (f.type==='select' && JSON.stringify(field.options)!==options) {
      options=JSON.stringify(field.options)
      input.replaceChildren(...field.options.map(x=>new Option(x,x)))
    }
    if (numeric) {
      input.step=String(field.step??(field.type==='integer'?1:'any'))
      if (Number.isFinite(field.min)) input.min=field.min
      if (Number.isFinite(field.max)) input.max=field.max
    }
    if (!dirty && !composing) {
      if (toggle ? input.checked!==v : input.value!==String(v)) write(v)
    } else if (stored!==v && !toggle && f.type!=='select') {
      warn(input.value!==String(v))
    }
    stored=v
  }
  function submit() {
    if (composing || conflict) return
    dirty=false
    if (numeric && (!input.validity.valid || !Number.isFinite(input.valueAsNumber))) {
      write(stored); return
    }
    const next=toggle?input.checked:numeric?input.valueAsNumber:input.value
    if (next!==stored) commit(next)
  }
  input.oncompositionstart=()=>{composing=true}
  input.oncompositionend=()=>{composing=false;dirty=true}
  input.oninput=()=>{dirty=true; if(val) val.textContent=input.value+(f.suffix||'')}
  input.onchange=submit
  input.applyField(f,value)
  if (toggle) {
    // 与设置页外观开关同款（ui-base.css .switch）
    const sw=document.createElement('label')
    sw.className='switch'
    sw.append(input,document.createElement('span'))
    sw.applyField=input.applyField
    return sw
  }
  if (!range) return input
  // 与设置页人物大小拉条同款：滑条 + 当前值 + 还原，紧凑靠右
  const wrap=document.createElement('div')
  wrap.className='ctl plugin-range'
  const reset=document.createElement('button')
  reset.type='button'
  reset.textContent='还原'
  reset.onclick=()=>{ if (f.default!==stored) commit(f.default) }
  wrap.append(input,val,reset)
  wrap.applyField=input.applyField
  return wrap
}
