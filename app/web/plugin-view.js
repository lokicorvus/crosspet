// 独立视图只收纯数据，不执行来自插件的脚本。窗口身份由外壳绑定。
;(() => {
  const {keyed,setText}=PluginFields
  const content=document.getElementById('content'), hint=document.getElementById('hint')
  const dialog=document.getElementById('verify')
  const lab=window.parent!==window && location.hash==='#lab-panel'
  let revision=0, serial=0, pending=null, confirmation=null
  function el(tag,cls='') {
    const node=document.createElement(tag)
    node.className=cls
    if (tag==='button') node.type='button'
    return node
  }
  function notice(text='') {
    hint.textContent=text
    hint.hidden=!text
  }
  function submit(body, rule, field) {
    if (rule.disabled) return
    if (pending) { notice('正在处理上一次操作，请稍候。'); return }
    const stamp=revision
    const send=()=>{
      if (stamp!==revision) { notice('内容已更新，请重新操作。'); return }
      const data={...body,revision,serial:++serial}
      pending={serial,field,value:body.value,clear:rule.clear}
      content.setAttribute('aria-busy','true')
      notice()
      if (lab) parent.postMessage({labPanelAction:data},'*')
      else if (window.chrome?.webview) window.chrome.webview.postMessage(data)
      else window.webkit?.messageHandlers?.pluginPanel?.postMessage(data)
    }
    if (!rule.confirm) { send(); return }
    document.getElementById('question').textContent=rule.confirm
    confirmation=send
    dialog.showModal()
  }
  document.getElementById('approve').onclick=()=>{
    const action=confirmation
    confirmation=null
    dialog.close()
    action?.()
  }
  document.getElementById('cancel').onclick=()=>{ confirmation=null; dialog.close() }
  dialog.oncancel=()=>{ confirmation=null }

  function buttons(node, actions, where) {
    keyed(node,actions,a=>a.id,()=>el('button'),(b,a)=>{
      setText(b,a.label)
      b.className=a.style||''
      b.disabled=!!a.disabled
      b.dataset.action=a.id
      b.onclick=()=>submit({...where,action:a.id,value:a.value},a)
    })
  }
  function input(node, spec, where) {
    const kind=spec.multiline?'textarea':'input'
    if (node.kind!==kind || node.inputId!==spec.id) {
      const label=el('label','input-label'), box=el('div','input-box')
      const field=el(kind), button=el('button','primary')
      if (kind==='input') field.type='text'
      field.maxLength=2000
      field.oninput=()=>{ field.edited=true }
      field.oncompositionstart=()=>{ field.composing=true }
      field.oncompositionend=()=>{ field.composing=false; field.edited=true }
      label.onclick=()=>field.focus()
      box.append(field,button)
      node.replaceChildren(label,box)
      Object.assign(node,{kind,inputId:spec.id,field,button,caption:label})
    }
    const {field,button,caption}=node
    setText(caption,spec.label)
    setText(button,spec.button)
    field.dataset.field=spec.id
    field.setAttribute('aria-label',spec.label||spec.placeholder||spec.id)
    field.placeholder=spec.placeholder
    button.disabled=field.disabled=spec.disabled
    if (!field.edited && !field.composing && field.value!==spec.value) field.value=spec.value
    const commit=()=>{
      if (field.composing || field.disabled || (!spec.allowEmpty && !field.value.trim())) return
      submit({...where,field:spec.id,action:spec.submit,value:field.value},spec,field)
    }
    button.onclick=commit
    field.onkeydown=e=>{
      if (e.key==='Enter' && !e.isComposing && !field.composing && e.keyCode!==229 &&
          (!spec.multiline || e.ctrlKey || e.metaKey)) {
        e.preventDefault()
        commit()
      }
    }
  }
  function list(node,b) {
    if (!node.items) {
      node.empty=el('div','empty')
      node.items=el('div')
      node.append(node.empty,node.items)
    }
    setText(node.empty,b.empty)
    node.empty.hidden=!!b.rows.length
    keyed(node.items,b.rows,r=>r.id,()=>{
      const row=el('div'), line=el('div','line'), copy=el('div','copy')
      const check=el('input'), title=el('div','name'), detail=el('div','detail')
      const edit=el('div'), actions=el('div','actions')
      check.type='checkbox'
      copy.append(title,detail)
      line.append(check,copy)
      row.append(line,edit,actions)
      row.parts={check,title,detail,edit,actions}
      return row
    },(row,r)=>{
      const {check,title,detail,edit,actions}=row.parts
      const where={block:b.id,rowId:r.id}
      row.className='entry'+(r.current?' current':'')+(r.checked?' done':'')
      row.classList.toggle('compact',!r.input && r.actions.length===1 && r.actions[0].label.length<=6)
      row.dataset.row=r.id
      setText(title,r.label)
      setText(detail,r.detail)
      check.hidden=r.checked===null
      check.disabled=!r.toggle
      check.checked=!!r.checked
      check.setAttribute('aria-label',r.label)
      check.onclick=e=>{
        e.preventDefault()
        submit({...where,action:r.toggle,value:!r.checked},r)
      }
      buttons(actions,r.actions,where)
      edit.hidden=!r.input
      if (r.input) input(edit,r.input,where)
      else if (edit.kind) { edit.replaceChildren(); edit.kind=null }
    })
  }
  // 路径和大小由外壳检查，网页再核对格式。坏文件只留下文字。
  function localImage(file,data) {
    if (typeof data!=='string' || data.length>349528 || !/^[a-zA-Z0-9+/]+=*$/.test(data)) return null
    const type=data.startsWith('iVBORw0KGgo')?'png':data.startsWith('/9j/')?'jpeg':
      data.length>=16 && data.startsWith('UklGR') && atob(data.slice(0,16)).slice(8)==='WEBP'?'webp':null
    if (!type || !file?.endsWith('.'+type) && !(type==='jpeg' && file?.endsWith('.jpg'))) return null
    return 'data:image/'+type+';base64,'+data
  }
  function paint(node,b) {
    const where={block:b.id}
    node.dataset.block=b.id
    if (b.type==='progress') {
      node.className='meter'
      if (!node.firstChild) node.append(el('span'),el('progress'))
      setText(node.firstChild,[b.label,Math.round(b.value*100)+'%'].filter(Boolean).join(' · '))
      node.lastChild.value=b.value
      node.lastChild.setAttribute('aria-label',b.label||b.id)
    } else if (b.type==='slider') {
      node.className='slider-field'
      if (!node.control) {
        node.caption=el('span')
        node.control=el('input')
        node.control.type='range'
        node.append(node.caption,node.control)
      }
      setText(node.caption,b.label)
      node.control.min=b.min
      node.control.max=b.max
      node.control.step=b.step
      node.control.setAttribute('aria-label',b.label||b.id)
      if (document.activeElement!==node.control) node.control.value=b.value
      node.control.oninput=()=>setText(node.caption,[b.label,node.control.value].filter(Boolean).join(' · '))
      node.control.onchange=()=>submit({...where,action:b.action,value:Number(node.control.value)},b)
    } else if (b.type==='image') {
      node.className='thumbnail'
      if (!node.firstChild) node.append(el('img'),el('span'))
      const image=node.firstChild
      setText(node.lastChild,b.alt||'—')
      if (node.payload!==b.data || !image.dataset.checked) {
        node.payload=b.data
        image.dataset.checked='1'
        image.hidden=true
        image.removeAttribute('src')
        const src=localImage(b.file,b.data)
        if (src) {
          image.onerror=()=>{ image.hidden=true }
          image.onload=()=>{ image.hidden=!(image.naturalWidth && image.naturalWidth<=4096 && image.naturalHeight<=4096) }
          image.src=src
        }
      }
    } else if (b.type==='text') {
      node.className='txt '+b.tone
      setText(node,b.text)
    } else if (b.type==='input') input(node,b,where)
    else if (b.type==='list') { node.className='list'; list(node,b) }
    else if (b.type==='button'||b.type==='buttons') {
      node.className='actions'
      buttons(node,b.actions||[b],where)
    } else {
      node.className='choice-field'
      if (!node.control) {
        node.caption=el('span')
        node.control=b.type==='select'?el('select'):el('div','choices')
        node.append(node.caption,node.control)
      }
      setText(node.caption,b.label)
      node.caption.hidden=!b.label
      const choice=node.control
      choice.setAttribute('aria-label',b.label||b.id)
      if (b.type==='select') {
        const signature=JSON.stringify(b.options)
        if (choice.signature!==signature) {
          choice.replaceChildren(...b.options.map(o=>new Option(o.label,o.value)))
          choice.signature=signature
        }
        choice.value=b.value
        choice.onchange=()=>{
          const value=choice.value
          choice.value=b.value
          submit({...where,action:b.action,value},b)
        }
      } else {
        keyed(choice,b.options,o=>o.value,()=>el('button'),(button,o)=>{
          setText(button,o.label)
          button.setAttribute('aria-pressed',String(o.value===b.value))
          button.onclick=()=>submit({...where,action:b.action,value:o.value},b)
        })
      }
    }
  }
  window.renderPanel=view=>{
    if (!view || view.revision<revision) return
    if (dialog.open && view.revision!==revision) {
      confirmation=null
      dialog.close()
      notice('内容已更新，请重新操作。')
    }
    revision=view.revision
    window.Lang?.set(view.lang,false)
    if (pending && pending.serial===view.ack?.serial) {
      const {field,value,clear}=pending
      if (view.ack.error) notice(view.ack.error==='stale'?'内容已更新，请重新操作。':'操作未完成，请重试。')
      else if (field && field.value===value && !field.composing) {
        field.edited=!clear
        if (clear) {
          field.value=''
          // 保存期间用户可能已 Tab 到下一行，不能把焦点又抢回来。
          if (document.activeElement===field || document.activeElement===field.nextElementSibling) field.focus()
        }
      }
      if (!view.ack.error) notice()
      pending=null
      content.removeAttribute('aria-busy')
    }
    keyed(content,view.blocks,b=>b.type+':'+b.id,()=>el('div'),paint)
  }
  if (lab) addEventListener('message',e=>{
    if (e.source===parent && e.data?.labPanelView) window.renderPanel(e.data.labPanelView)
  })
})()
