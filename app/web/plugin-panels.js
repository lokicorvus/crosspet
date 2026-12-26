// 三端共用登记、校验与分发。插件函数只留在主桌宠。面板只拿纯数据。
;(function (root) {
  const kinds = ['commands.item', 'ui.menu', 'ui.panel']
  const actions = ['command.run','panel.open','panel.refresh','panel.close']
  const ok = () => ({ok:true}), no = reason => ({ok:false,reason})
  function requireValue(value) { if (!value) throw Error('invalid panel specification') }
  function text(v, max=300) {
    requireValue(typeof v==='string' && v.length<=max)
    return v
  }
  function id(v) {
    requireValue(typeof v==='string' && /^[a-zA-Z0-9_.-]{1,80}$/.test(v))
    return v
  }
  function array(v, limit) {
    requireValue(Array.isArray(v) && v.length<=limit)
    return v
  }
  function unique(list, format) {
    const out=list.map(format)
    requireValue(new Set(out.map(x=>x.id)).size===out.length)
    return out
  }
  function spec(kind,s) {
    const key=id(s.id)
    if (kind==='commands.item') {
      requireValue(typeof s.run==='function')
      return {id:key,run:s.run}
    }
    if (kind==='ui.menu') {
      requireValue(!!s.command!==!!s.panel)
      return {id:key,label:text(s.label,80),menuGroup:s.menuGroup?text(s.menuGroup,80):null,
        ...(s.command?{command:id(s.command)}:{panel:id(s.panel)})}
    }
    requireValue(typeof s.render==='function' && (s.onAction==null || typeof s.onAction==='function'))
    requireValue(s.title?.trim())
    return {id:key,title:text(s.title,80),menuLabel:s.menuLabel?text(s.menuLabel,80):null,
      menuGroup:s.menuGroup?text(s.menuGroup,80):null,
      render:s.render,onAction:s.onAction}
  }

  function button(b) {
    return {id:id(b.id),label:text(b.label,80),disabled:!!b.disabled,
      style:['primary','danger'].includes(b.style)?b.style:'normal',
      confirm:b.confirm?text(b.confirm,300):null}
  }
  const buttons = list => unique(array(list||[],12),button)
  function input(x) {
    return {id:id(x.id),label:text(x.label??'',100),placeholder:text(x.placeholder??'',120),
      value:text(x.value??'',2000),multiline:!!x.multiline,disabled:!!x.disabled,
      submit:id(x.submit??x.id),button:text(x.button??'提交',60),clear:x.clear!==false,
      allowEmpty:!!x.allowEmpty,confirm:x.confirm?text(x.confirm,300):null}
  }
  function row(x) {
    return {id:id(x.id),label:text(x.label),detail:text(x.detail??'',600),
      current:!!x.current,checked:typeof x.checked==='boolean'?x.checked:null,
      toggle:x.toggle?id(x.toggle):null,actions:buttons(x.actions),input:x.input?input(x.input):null}
  }
  function block(x) {
    const b={type:x.type,id:id(x.id)}
    switch(x.type) {
      case 'progress':
        requireValue(Number.isFinite(x.value) && x.value>=0 && x.value<=1)
        return {...b,value:x.value,label:text(x.label??'',120)}
      case 'slider':
        requireValue(Number.isFinite(x.value) && Number.isFinite(x.min) && Number.isFinite(x.max)
          && x.min<x.max && x.value>=x.min && x.value<=x.max)
        return {...b,value:x.value,min:x.min,max:x.max,
          step:Number.isFinite(x.step)&&x.step>0?x.step:1,
          label:text(x.label??'',120),action:id(x.action??x.id)}
      case 'image':
        requireValue(!!x.asset!==!!x.character)
        return {...b,...(x.asset?{asset:id(x.asset)}:{character:id(x.character)}),alt:text(x.alt??'',120)}
      case 'text': return {...b,text:text(x.text,4000),tone:['title','muted','warning'].includes(x.tone)?x.tone:'normal'}
      case 'input': return {...b,...input(x)}
      case 'button': return {...b,...button(x)}
      case 'buttons': return {...b,actions:buttons(x.actions)}
      case 'list': return {...b,rows:unique(array(x.rows,500),row),empty:text(x.empty??'暂无内容')}
      case 'select': case 'filters': {
        const options=array(x.options,x.type==='filters'?12:100).map(o=>typeof o==='string'?
          {value:text(o,100),label:o}:{value:text(o.value,100),label:text(o.label,100)})
        requireValue(options.length && new Set(options.map(o=>o.value)).size===options.length)
        const value=x.value??options[0].value
        requireValue(options.some(o=>o.value===value))
        return {...b,options,value,label:text(x.label??'',100),action:id(x.action??x.id)}
      }
      default: throw Error('unknown block')
    }
  }
  function model(result) {
    if (result?.then) {
      Promise.resolve(result).catch(()=>{})
      throw Error('panel render must be synchronous')
    }
    const blocks=unique(array(result?.blocks,64),block)
    // 给 WebView2 的消息预留 JSON 转义空间，同时限制误生成的超大视图。
    requireValue(JSON.stringify(blocks).length<=262144)
    return blocks
  }
  function allowed(blocks,body) {
    const b=blocks.find(x=>x.id===body.block)
    if (!b || typeof body.action!=='string') return false
    let target=b
    if (b.type==='list') {
      target=b.rows.find(x=>x.id===body.rowId)
      if (!target) return false
      if (target.toggle===body.action && target.checked!==null) return body.value===!target.checked
    } else if (body.rowId!=null) return false
    const field=b.type==='input'?b:target.input
    if (field && body.field===field.id && body.action===field.submit)
      return !field.disabled && typeof body.value==='string' && body.value.length<=2000 &&
        (field.allowEmpty || !!body.value.trim())
    if (body.field!=null) return false
    if (b.type==='slider') return b.action===body.action && typeof body.value==='number'
      && Number.isFinite(body.value) && body.value>=b.min && body.value<=b.max
    if (b.options) return b.action===body.action && b.options.some(o=>o.value===body.value)
    if (body.value!=null) return false
    return (b.type==='button'?[b]:target.actions||[]).some(a=>a.id===body.action && !a.disabled)
  }
  function create(core, post, locale) {
    const windows=new Map(), menu=new Map(), ids=new WeakMap()
    let sequence=0, sent='[]'
    const page=Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)
    const serial=()=>page+'-'+(++sequence)
    const find=(p,kind,key)=>core.entries(kind).find(x=>x.p===p && x.spec.id===key)?.spec
    function close(win, notify=true) {
      if (!windows.delete(win.token)) return
      if (notify) post({op:'close',token:win.token})
    }
    function render(w, opening=false, ack=null) {
      if (!w.p.active || !windows.has(w.token)) return no('stale')
      let blocks
      try {
        blocks=core.render(w.p,()=>model(w.spec.render()))
        const images=blocks.filter(b=>b.type==='image')
        requireValue(images.length<=8)
        for (const b of images) {
          const asset=b.asset && find(w.p,'assets.image',b.asset)
          if (asset) b.file='plugins/'+w.p.id+'/'+asset.path
          else if (b.character && /^[a-zA-Z0-9_-]+$/.test(b.character)) b.file='characters/'+b.character+'/avatar.webp'
        }
      } catch {
        core.report(w.p,'panel.render')
        if (opening) close(w,false)
        else if (ack) respond(w,ack.serial,'render')
        return no('render')
      }
      // 同伴姿态和任务快照可能连续变化。相同视图不让在途的点击、确认框或草稿失效。
      // 有操作回执时即使内容相同也必须发送，否则面板会一直处于提交中。
      const lang=locale(), signature=JSON.stringify([lang,blocks])
      if (!opening && !ack && signature===w.signature) return ok()
      w.signature=signature
      w.blocks=blocks
      const view={blocks,lang,revision:++w.revision,ack}
      post({op:opening?'open':'update',token:w.token,title:w.spec.title,view})
      return ok()
    }
    function respond(w,serial,error) {
      if (windows.has(w.token)) post({op:'update',token:w.token,title:w.spec.title,
        view:{blocks:w.blocks,lang:locale(),revision:w.revision,ack:{serial,error}}})
    }
    function refreshMenu() {
      menu.clear()
      const entries=[]
      for (const kind of ['ui.panel','ui.menu']) for (const {p,spec:s} of core.entries(kind)) {
        const label=s.menuLabel||s.label
        if (!label) continue
        if (kind==='ui.menu' && !find(p,s.command?'commands.item':'ui.panel',s.command||s.panel)) continue
        if (!ids.has(s)) ids.set(s,serial())
        const key=ids.get(s)
        menu.set(key,{p,s,kind})
        entries.push({key,label,plugin:p.id,group:s.menuGroup||null})
      }
      // 同名菜单标出来源；同名面板仍以各自的实例和令牌路由。
      const labels=new Set(), duplicates=new Set()
      for (const e of entries) {
        if (labels.has(e.label)) duplicates.add(e.label)
        labels.add(e.label)
      }
      for (const e of entries) if (duplicates.has(e.label)) e.label+=' · '+e.plugin
      const json=JSON.stringify(entries)
      if (json!==sent) { sent=json; post({op:'menu',entries}) }
      for (const w of [...windows.values()]) {
        if (find(w.p,'ui.panel',w.spec.id)!==w.spec) close(w)
      }
    }
    function drop(p) {
      for (const w of [...windows.values()]) if (w.p===p) close(w)
      refreshMenu()
    }
    async function request(p,name,args) {
      if (!p.active) return no('stale')
      if (name==='command.run') {
        const command=find(p,'commands.item',args.id)
        if (!command) return no('invalid')
        try { await command.run(args.badge); return p.active?ok():no('stale') }
        catch { core.report(p,name); return no('error') }
      }
      const s=find(p,'ui.panel',args.id)
      if (!s) return no('invalid')
      const w=[...windows.values()].find(x=>x.spec===s)
      if (name==='panel.refresh') return w?render(w):ok()
      if (name==='panel.close') { if (w) close(w); return ok() }
      if (w) { post({op:'focus',token:w.token}); return ok() }
      const win={p,spec:s,token:serial(),blocks:[],revision:0,last:0,busy:false}
      windows.set(win.token,win)
      return render(win,true)
    }
    async function receive(msg) {
      if (!msg) return
      if (msg.op==='menu') {
        const item=menu.get(msg.key)
        if (!item) return
        const {p,s,kind}=item
        if (find(p,kind,s.id)!==s) return
        return request(p,s.command?'command.run':'panel.open',{id:s.command||s.panel||s.id})
      }
      const w=windows.get(msg.token)
      if (!w || !w.p.active) return
      if (msg.op==='closed') { close(w,false); return }
      if (msg.op!=='action' || !msg.body) return
      const b=msg.body
      if (!Number.isSafeInteger(b.serial) || b.serial<=0) return
      if (w.busy) return respond(w,b.serial,'busy')
      if (b.revision!==w.revision || b.serial<=w.last) return respond(w,b.serial,'stale')
      if (!allowed(w.blocks,b) || !w.spec.onAction) return respond(w,b.serial,'invalid')
      w.busy=true
      w.last=b.serial
      try {
        const result=await w.spec.onAction({action:b.action,block:b.block,rowId:b.rowId,field:b.field,
          value:b.value,revision:b.revision})
        // 提交被拒时仍要渲染插件给出的校验提示，失败回执阻止输入框清空。
        if (result===false || result?.ok===false) return render(w,false,{serial:b.serial,error:'rejected'})
        render(w,false,{serial:b.serial})
      } catch {
        core.report(w.p,'panel.action')
        respond(w,b.serial,'error')
      } finally { w.busy=false }
    }
    function refreshAll() { for (const w of windows.values()) render(w) }
    const state=(p,args)=>({open:[...windows.values()].some(w=>w.p===p && w.spec.id===args?.id)})
    return {refreshMenu,refreshAll,request,receive,state,drop}
  }
  root.CrossPetPanelHost={create,kinds,actions,spec}
})(typeof window==='undefined'?globalThis:window)
