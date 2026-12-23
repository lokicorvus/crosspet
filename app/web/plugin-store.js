// 插件的启用名单和各插件自己的数据：平时存在网页存储里，外壳在数据目录另存一份 plugins-state.json（和 friendship.json 一个道理）。
// 网页存储被清掉、换电脑只搬了数据目录，插件文件还在，但会全变成没启用、数据清空。对用户来说就是插件没了。
// 两份各带一个递增的版号 rev，载入时版号大的为准。外壳只原样存取这段文本，不解析。
;(function (root) {
  const KEY='crosspet-enabled-plugins-v1', REV='crosspet-plugins-rev', TRUST='crosspet-plugin-trust-v1', DATA='crosspet-plugin:'
  const idOK=id=>typeof id==='string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(id)
  const object=x=>!!x && typeof x==='object' && !Array.isArray(x)
  const names=list=>Array.isArray(list) ? [...new Set(list.filter(idOK))] : []
  const parse=text=>{ try { return JSON.parse(text) } catch { return null } }

  const hashOK=x=>typeof x==='string' && /^[0-9a-f]{64}$/.test(x)
  // 信任的是哪一份代码：hash 是启用时 plugin.js 的摘要，dev 是开了「开发中，自动重载」的。坏的扔掉，那个插件重新确认一次就好
  const cleanTrust=x=>({hash:Object.fromEntries(Object.entries(object(x?.hash)?x.hash:{}).filter(([id,h])=>idOK(id) && hashOK(h))),
    dev:names(x?.dev)})
  function trust(store) { return cleanTrust(parse(store.getItem(TRUST))) }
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
    return { v:1, rev:revision(store), enabled:enabled(store), trust:trust(store), data }
  }
  // 和 plugins.js 读数据时的要求一样，差一项它就会当成没有数据
  const dataOK=x=>object(x) && object(x.values) && object(x.config) && Number.isSafeInteger(x.version)

  /**
   * 载入时对齐两份。text：文件原文；null 是没有这个文件；false 是有、但这会儿读不到。
   * 返回 {save, blocked}。save 是要交给外壳存的文本。blocked 时插件先别运行、也别写文件：手上这份可能是旧的，
   * 写出去会盖掉好的，用户停用过的插件也会重新跑起来。unreadable 读不到、full 网页存储写不进、newer 是更新版 CrossPet 存的。
   * 名单和版号最后写：中途写满了版号还是旧的，下次再来一遍。
   */
  function restore(store,text) {
    if (text===false) return {save:null,blocked:'unreadable'}
    const saved=parse(text), local=read(store)
    if (object(saved) && Number.isSafeInteger(saved.v) && saved.v>1) return {save:null,blocked:'newer'}
    const shape=object(saved) && saved.v===1 && Number.isSafeInteger(saved.rev) && saved.rev>0 &&
      Array.isArray(saved.enabled) && object(saved.data)
    const whole=shape && saved.enabled.every(idOK) && Object.entries(saved.data).every(([id,x])=>idOK(id) && dataOK(x))
    const empty=!local.rev && !local.enabled.length && !Object.keys(local.data).length
    try {
      // 文件有坏的地方：网页这边有就用网页的，没有才把能用的捡回来
      if (shape && (whole || empty) && saved.rev>=local.rev) {
        const newer=saved.rev>local.rev
        for (const [id,x] of Object.entries(saved.data))
          if (idOK(id) && dataOK(x) && (newer || store.getItem(DATA+id)===null)) store.setItem(DATA+id,JSON.stringify(x))
        if (newer || store.getItem(KEY)===null) store.setItem(KEY,JSON.stringify(names(saved.enabled)))
        if (newer || store.getItem(TRUST)===null) store.setItem(TRUST,JSON.stringify(cleanTrust(saved.trust)))
        if (newer) store.setItem(REV,String(saved.rev))
        return {save:null,blocked:null}
      }
      if (empty) return {save:null,blocked:null}
      if (!local.rev || shape && !whole) store.setItem(REV,String(Math.max(local.rev,shape?saved.rev:0)+1))
    } catch { return {save:null,blocked:'full'} }
    return {save:JSON.stringify(read(store)),blocked:null}
  }

  root.PluginStore={ KEY, DATA, REV, TRUST, idOK, hashOK, enabled, trust, revision, read, restore }
  if (typeof module!=='undefined') module.exports=root.PluginStore
})(typeof window!=='undefined'?window:globalThis)
