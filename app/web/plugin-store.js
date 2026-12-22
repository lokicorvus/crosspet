// 插件的启用名单和各插件自己的数据：平时存在网页存储里，外壳在数据目录另存一份 plugins-state.json（和 friendship.json 一个道理）。
// 网页存储被清掉、换电脑只搬了数据目录，插件文件还在，但会全变成没启用、数据清空。对用户来说就是插件没了。
// 两份各带一个递增的版号 rev，载入时版号大的为准。外壳只原样存取这段文本，不解析。
;(function (root) {
  const KEY='crosspet-enabled-plugins-v1', REV='crosspet-plugins-rev', DATA='crosspet-plugin:'
  const idOK=id=>typeof id==='string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(id)
  const object=x=>!!x && typeof x==='object' && !Array.isArray(x)
  const names=list=>Array.isArray(list) ? [...new Set(list.filter(idOK))] : []
  const parse=text=>{ try { return JSON.parse(text) } catch { return null } }

  function enabled(store) { return names(parse(store.getItem(KEY))) }
  function revision(store) {
    const rev=Number(store.getItem(REV))
    return Number.isSafeInteger(rev) && rev>0 ? rev : 0
  }
  function read(store) {
    const data={}
    for (let i=0; i<store.length; i++) {
      const key=store.key(i), id=key.startsWith(DATA) ? key.slice(DATA.length) : ''
      const value=idOK(id) ? parse(store.getItem(key)) : null
      if (object(value)) data[id]=value
    }
    return { v:1, rev:revision(store), enabled:enabled(store), data }
  }
  // 名单或数据刚写进网页存储后调
  function bump(store) { store.setItem(REV,String(revision(store)+1)) }

  /**
   * 载入时对齐两份。text 是文件原文，没有 / 读不到是 null。返回要交给外壳存的文本，不用存就返回 null。
   * 网页存储里有、文件里没有的插件数据不删。版号最后写：中途写满了，下次载入会再来一遍。
   */
  function restore(store,text) {
    const saved=parse(text), local=read(store)
    const good=object(saved) && saved.v===1 && Number.isSafeInteger(saved.rev) && saved.rev>0 &&
      Array.isArray(saved.enabled) && object(saved.data)
    if (good && saved.rev>local.rev) {
      for (const [id,value] of Object.entries(saved.data))
        if (idOK(id) && object(value)) store.setItem(DATA+id,JSON.stringify(value))
      store.setItem(KEY,JSON.stringify(names(saved.enabled)))
      store.setItem(REV,String(saved.rev))
      return null
    }
    if (!local.rev && !local.enabled.length && !Object.keys(local.data).length) return null
    if (good && saved.rev===local.rev) return null
    if (!local.rev) bump(store)
    return JSON.stringify(read(store))
  }

  root.PluginStore={ KEY, DATA, idOK, enabled, read, bump, restore }
  if (typeof module!=='undefined') module.exports=root.PluginStore
})(typeof window!=='undefined'?window:globalThis)
