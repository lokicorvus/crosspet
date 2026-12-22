// 普通卡册固定使用公开服务。只有本机联调可以覆盖为 127.0.0.1，弹包和链接参数不能指定收件地址。
;(function (root) {
  function localTarget(pair) {
    if (typeof pair !== 'string') return null
    const m = /^([1-9]\d{3,4}):([A-Za-z0-9_-]{43})$/.exec(pair)
    if (!m || Number(m[1]) < 1024 || Number(m[1]) > 65535) return null
    return { url: 'http://127.0.0.1:' + m[1] + '/submit', session: m[2] }
  }

  function browserPair() {
    if (location.protocol !== 'http:' || location.hostname !== '127.0.0.1') return null
    const token = document.querySelector('meta[name="community-local"]')?.content
    return token && token !== 'public' ? location.port + ':' + token : null
  }

  const endpoint = 'https://crosspet-intake.onrender.com'
  // 为投稿单独生成随机标识，不读取硬件序列号，也不复用问题反馈的设备号。
  let installation
  function clientId() {
    if (installation) return installation
    try {
      const key = 'crosspet-community-id'
      const old = localStorage.getItem(key)
      if (/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(old)) return (installation = old)
      installation = crypto.randomUUID()
      localStorage.setItem(key, installation)
    } catch { installation ||= crypto.randomUUID() }
    return installation
  }

  async function sendPublic(draft, batch, send, progress) {
    const images = draft.images
    if (!images.length || images.length > 10) throw Error('count')
    if (images.some(item => !item.file.size || item.file.size > 20 * 1024 * 1024)) throw Error('size')

    async function api(path, method, body, timeout) {
      const c = new AbortController()
      const timer = setTimeout(() => c.abort(), timeout)
      try {
        const headers = {}
        if (method === 'POST') {
          headers['X-CrossPet-Device'] = clientId()
          headers['X-CrossPet-Batch'] = batch
          if (body) headers['Content-Type'] = typeof body === 'string' ? 'application/json' : 'application/octet-stream'
        }
        const res = await send(endpoint + path, {
          method, body, headers, signal:c.signal, redirect:'error', credentials:'omit', referrerPolicy:'no-referrer'
        })
        if (res.status === 413) throw Error('size')
        const reply = await res.json()
        if (!res.ok) throw Error(reply.error || 'connection')
        if (method === 'POST' && reply.batch !== batch) throw Error('receipt')
        return reply
      } finally { clearTimeout(timer) }
    }

    progress('wake')
    const health = await api('/healthz', 'GET', undefined, 110000)
    if (health.mode === 'paused') throw Error('paused')
    if (health.service !== 'crosspet-intake' || health.protocol !== 1 || health.mode !== 'open') throw Error('closed')
    const files = []
    for (const {file} of images) {
      const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
      files.push({size:file.size, sha256:Array.from(new Uint8Array(hash), b=>b.toString(16).padStart(2,'0')).join('')})
    }
    const start = JSON.stringify({author:draft.author, note:draft.note, files})
    let receipt = await api('/v1/start', 'POST', start, 30000)
    if (!receipt.ok) {
      if (!Number.isInteger(receipt.next) || receipt.next < 0 || receipt.next > images.length) throw Error('receipt')
      for (let i = receipt.next; i < images.length; i++) {
        progress('image', i+1, images.length)
        const ack = await api('/v1/image/'+i, 'POST', images[i].file, 120000)
        if (ack.next !== i+1) throw Error('receipt')
      }
      progress('finish')
      receipt = await api('/v1/finish', 'POST', undefined, 240000)
    }
    if (receipt.ok !== true || receipt.count !== images.length) throw Error('receipt')
    return receipt
  }

  async function submit(pair, draft, batch, send = fetch, progress = () => {}) {
    if (pair === 'public') return sendPublic(draft, batch, send, progress)
    const target = localTarget(pair)
    if (!target) throw Error('offline')
    const body = new FormData()
    body.append('batch', batch)
    body.append('author', draft.author)
    body.append('note', draft.note)
    // 不发送玩家本机的文件名、路径、设备号、日志或卡册存档。
    for (const {file} of draft.images) body.append('images', file, 'art')
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 180000)
    try {
      const res = await send(target.url, {
        method:'POST', headers:{'X-CrossPet-Session':target.session}, body,
        credentials:'omit', redirect:'error', referrerPolicy:'no-referrer', signal:controller.signal
      })
      if (res.status === 413) throw Error('size')
      const result = await res.json()
      if (!res.ok || !result.ok || result.batch !== batch || result.count !== draft.images.length)
        throw Error(result.error || 'receipt')
      return result
    } finally { clearTimeout(timer) }
  }
  const api = {localTarget, browserPair, submit}
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  else root.CardsSubmit = api
})(globalThis)
