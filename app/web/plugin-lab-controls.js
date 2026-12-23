// 单独更新试跑面板，主桌宠的 700ms 状态刷新不能把它重建或抢走正在编辑的焦点。
function setupPluginLab() {
  const select=$('labPlugin'), pick=$('labCharacter'), area=$('labArea'), note=$('labNote')
  let delayed, frame, current, active=[], signature='', configKey='', timeout
  const panels=new Map()
  function panelMessage(m) {
    if (m.op==='menu') {
      $('labMenus').replaceChildren(...m.entries.map(x=>{
        const b=document.createElement('button')
        b.textContent=x.label
        b.onclick=()=>dispatch('panel',{message:{op:'menu',key:x.key}})
        return b
      }))
      return
    }
    const token=m.token
    let panel=panels.get(token)
    if (m.op==='close') { panel?.wrap.remove(); panels.delete(token); return }
    if (m.op==='focus') { panel?.wrap.scrollIntoView({block:'center'}); return }
    if (!panel && m.op==='open') {
      const wrap=document.createElement('div'), view=document.createElement('iframe')
      const close=document.createElement('button')
      close.textContent='关闭试跑面板 · '+m.title
      close.onclick=()=>{
        wrap.remove()
        panels.delete(token)
        dispatch('panel',{message:{op:'closed',token}})
      }
      panel={wrap,view}
      panels.set(token,panel)
      view.title=m.title
      view.onload=()=>{
        panel.ready=true
        view.contentWindow?.postMessage({labPanelView:panel.data},'*')
      }
      view.src='plugin-panel.html#lab-panel'
      wrap.append(close,view)
      $('labPanels').append(wrap)
    }
    if (!panel) return
    panel.data=m.view
    if (panel.ready) panel.view.contentWindow.postMessage({labPanelView:m.view},'*')
  }
  const options=(node,items)=>{
    const last=node.value
    node.replaceChildren(...items.map(x=>new Option(x.label,x.id)))
    if (items.some(x=>x.id===last)) node.value=last
  }
  function stop(reason='') {
    clearTimeout(timeout)
    clearTimeout(delayed)
    $('labLater').disabled=false
    frame?.remove()
    frame=null
    current=null
    area.hidden=true
    configKey=''
    $('labOutput').textContent=''
    $('labFields').replaceChildren()
    $('labMenus').replaceChildren()
    $('labPanels').replaceChildren()
    panels.clear()
    $('labStop').disabled=true
    note.textContent=reason
  }
  function dispatch(op,extra={}) {
    if (!frame || !current) return
    frame.contentWindow.postMessage({crosspetSimulate:{op,id:current.id,...extra}},'*')
  }
  function refresh(rows) {
    active=rows.filter(r=>r.status==='active')
    if (current && !active.some(x=>x.id===current.id && x.instance===current.instance))
      stop('原插件已停用或重载，请重新开始试跑。')
    const chars=Object.entries(manifest.characters).filter(([,c])=>!c.egg)
    const key=JSON.stringify([active.map(x=>x.id),chars.map(([id,c])=>[id,c.name])])
    if (key===signature) return
    signature=key
    options(select,active.map(x=>({id:x.id,label:x.id})))
    options(pick,chars.map(([id,c])=>({id,label:c.name||id})))
    if (!current && manifest.characters[sel] && !manifest.characters[sel].egg) pick.value=sel
    $('labStart').disabled=!active.length || !chars.length
  }
  $('labStart').onclick=()=>{
    stop()
    current=active.find(x=>x.id===select.value)
    if (!current) return
    area.hidden=false
    $('labStop').disabled=false
    note.textContent='正在加载试跑页面…'
    frame=document.createElement('iframe')
    frame.title='独立试跑桌宠'
    // file: 中的独立源无法读本机的脚本与贴图。此模式也仅试跑已信任的代码。
    frame.setAttribute('sandbox',location.protocol==='file:' ? 'allow-scripts allow-same-origin' : 'allow-scripts')
    frame.src='index.html?clock='+$('labClock').value+'#plugin-lab'
    $('labPet').append(frame)
    timeout=setTimeout(()=>{ if (frame) stop('未能启动试跑，请确认插件可加载并检查浏览器支持。') },12000)
  }
  // 使用控制台真实时间，给作者留下把光标放回试跑面板、开始输入的时间。
  $('labLater').onclick=()=>{
    $('labLater').disabled=true
    delayed=setTimeout(()=>{
      $('labLater').disabled=false
      dispatch('success')
    },3000)
  }
  $('labStop').onclick=()=>stop('已结束试跑，临时数据已清空。')
  select.onchange=()=>stop()
  $('labClock').onchange=()=>stop()
  pick.onchange=()=>dispatch('character',{character:pick.value})
  $('labLang').onchange=()=>dispatch('lang',{lang:$('labLang').value})
  for (const b of area.querySelectorAll('[data-lab]'))
    b.onclick=()=>dispatch(b.dataset.lab,b.dataset.ms?{ms:Number(b.dataset.ms)}:{session:$('labSession').value})
  addEventListener('message',e=>{
    if (e.data?.labPanelAction) {
      for (const [token,panel] of panels) if (e.source===panel.view.contentWindow)
        dispatch('panel',{message:{op:'action',token,body:e.data.labPanelAction}})
      return
    }
    const m=e.data?.crosspetLab
    if (!frame || e.source!==frame.contentWindow || !m) return
    if (m.ready) {
      dispatch('start',{manifest,version:appInfo.version,character:pick.value,lang:$('labLang').value})
      return
    }
    if (m.error && !m.id) { stop(String(m.error)); return }
    if (m.id!==current.id) return
    if (m.panel) { panelMessage(m.panel); return }
    if (m.status==='active' || m.status==='failed') clearTimeout(timeout)
    const time=new Date(m.now)
    note.textContent=time.toLocaleString()+' · '+m.status+' · '+m.character+' / '+m.pose+(m.error?' · '+m.error:'')
    $('labOutput').textContent=[
      '气泡　'+(m.bubble||'—'), '临时存档　'+m.storage,
      '排队　'+(m.pending?.length?JSON.stringify(m.pending):'—'),'',...(m.logs||[]).slice(-9)
    ].join('\n')
    const key=JSON.stringify([m.fields,m.config])
    if (configKey===key) return
    configKey=key
    const form=$('labFields')
    PluginFields.keyed(form,m.fields||[],f=>f.id+':'+f.type,field=>{
      const row=document.createElement('label')
      const label=document.createElement('span')
      const input=pluginFieldControl(field,m.config[field.id],value=>dispatch('config',{key:field.id,value}))
      row.append(label,input)
      return row
    },(row,f)=>{
      row.firstChild.textContent=f.label+' '
      row.lastChild.applyField(f,m.config[f.id])
    })
  })
  return {refresh,stop}
}
