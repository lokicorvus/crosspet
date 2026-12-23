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

  // fetch 不报告请求体传完的时间。仅原图用 XHR，传完后还要等服务端检查。
  // XHR 不能设置 redirect:'error'，首次公开传图前把连接目标限制到收稿主机。
  // 本机联调一直用下方原来的 fetch 路径，不启用此限制。
  let restricted = false
  function transport(url, options, uploaded) {
    if (!uploaded || !root.XMLHttpRequest) return fetch(url, options)
    if (!restricted) {
      const policy = document.createElement('meta')
      policy.httpEquiv = 'Content-Security-Policy'
      policy.content = 'connect-src ' + endpoint
      document.head.append(policy)
      restricted = true
    }
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest()
      xhr.open('POST', url)
      for (const [name,value] of Object.entries(options.headers)) xhr.setRequestHeader(name, value)
      xhr.upload.onload = uploaded
      xhr.onerror = xhr.onabort = xhr.ontimeout = () => reject(Error('connection'))
      xhr.onload = () => {
        if (xhr.responseURL !== url) return reject(Error('receipt'))
        resolve({status:xhr.status, ok:xhr.status >= 200 && xhr.status < 300, json:() => JSON.parse(xhr.responseText)})
      }
      options.signal.addEventListener('abort', () => xhr.abort(), {once:true})
      xhr.send(options.body)
    })
  }

  async function request(send, path, timeout, {batch, body, uploaded, signal} = {}) {
    const post = path !== '/healthz'
    const headers = {}
    if (post) {
      headers['X-CrossPet-Device'] = clientId()
      headers['X-CrossPet-Batch'] = batch
      if (body) headers['Content-Type'] = typeof body === 'string' ? 'application/json' : 'application/octet-stream'
    }
    const c = new AbortController()
    const abort = () => c.abort()
    const timer = setTimeout(abort, timeout)
    signal?.addEventListener('abort', abort)
    try {
      const res = await send(endpoint + path, {
        method:post ? 'POST' : 'GET', body, headers, signal:c.signal,
        redirect:'error', credentials:'omit', referrerPolicy:'no-referrer'
      }, uploaded)
      if (res.status === 413) throw Error('size')
      // 唤醒中的 Render 有时返回 HTML，有时 WebKit 只报网络错误。
      const transient = [408,502,503,504].includes(res.status)
      let reply
      try { reply = await res.json() } catch (e) {
        if (!(e instanceof SyntaxError)) throw e
        if (transient || (!post && res.ok)) throw Error('connection')
        throw Error('receipt')
      }
      if (!res.ok) {
        if (transient && (!reply?.error || reply.error === 'upstream')) throw Error('connection')
        throw Error(reply?.error || 'rejected')
      }
      if (post && reply?.batch !== batch) throw Error('receipt')
      return reply
    } catch (e) {
      if (signal?.aborted) throw Error('cancelled')
      if (c.signal.aborted || e instanceof TypeError || ['AbortError','TimeoutError','NetworkError'].includes(e.name))
        throw Error('connection')
      throw e
    } finally {
      signal?.removeEventListener('abort', abort)
      clearTimeout(timer)
    }
  }

  async function health(send, timeout, signal) {
    const info = await request(send, '/healthz', timeout, {signal})
    if (info?.mode === 'paused') throw Error('paused')
    if (info?.service !== 'crosspet-intake' || info.protocol !== 1 || info.mode !== 'open') throw Error('closed')
  }

  // 选图期间只发一次匿名 GET，不轮询保活。已结束的预热不能代替提交时的开放状态检查。
  function warmup(pair, send = transport) {
    if (pair !== 'public') return null
    const c = new AbortController()
    return {ready:health(send, 20000, c.signal), cancel:() => c.abort()}
  }

  function delay(ms, signal) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        signal?.removeEventListener('abort', cancel)
        resolve()
      }, ms)
      function cancel() { clearTimeout(timer); reject(Error('cancelled')) }
      signal?.addEventListener('abort', cancel, {once:true})
    })
  }

  async function waitForService(send, progress, {warmup, signal}) {
    const delays = [2000, 4000, 8000, 12000, 16000, 20000]
    const deadline = Date.now() + 120000
    progress('wake')
    for (let attempt = 0; ; attempt++) {
      if (signal?.aborted) throw Error('cancelled')
      const remaining = deadline - Date.now()
      if (remaining <= 0) throw Error('wakeTimeout')
      try {
        if (!attempt && warmup) await warmup.ready
        else await health(send, Math.min(20000, remaining), signal)
        return
      } catch (e) {
        if (e.message !== 'connection') throw e
        const ms = delays[attempt]
        if (!ms || Date.now() + ms >= deadline) throw Error('wakeTimeout')
        progress('wakeRetry', attempt+1, delays.length)
        await delay(ms, signal)
      }
    }
  }

  async function sendPublic(draft, batch, send, progress, options) {
    const images = draft.images
    if (!images.length || images.length > 10) throw Error('count')
    if (images.some(item => !item.file.size || item.file.size > 20 * 1024 * 1024)) throw Error('size')

    await waitForService(send, progress, options)
    if (options.signal?.aborted) throw Error('cancelled')
    progress('prepare')
    const files = []
    for (const {file} of images) {
      const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
      files.push({size:file.size, sha256:Array.from(new Uint8Array(hash), b=>b.toString(16).padStart(2,'0')).join('')})
    }
    const body = JSON.stringify({author:draft.author, note:draft.note, files})
    progress('start')
    // 响应丢失不代表服务没有收到。用原批次查询 next 或最终回执，不能直接重放图片或写表请求。
    const retries = 2
    for (let attempt = 0; ; attempt++) {
      try {
        let receipt = await request(send, '/v1/start', 30000, {batch, body})
        if (!receipt.ok) {
          if (!Number.isInteger(receipt.next) || receipt.next < 0 || receipt.next > images.length) throw Error('receipt')
          for (let i = receipt.next; i < images.length; i++) {
            progress('image', i+1, images.length)
            const ack = await request(send, '/v1/image/'+i, 120000, {
              batch, body:images[i].file, uploaded:() => progress('check', i+1, images.length)
            })
            if (ack.next !== i+1) throw Error('receipt')
          }
          progress('finish')
          receipt = await request(send, '/v1/finish', 240000, {batch})
        }
        if (receipt.ok !== true || receipt.count !== images.length) throw Error('receipt')
        return receipt
      } catch (e) {
        if (e.message !== 'connection' || attempt === retries) throw e
        progress('resume', attempt+1, retries)
        await delay(2000 * (attempt+1))
      }
    }
  }

  async function submit(pair, draft, batch, send = transport, progress = () => {}, options = {}) {
    if (pair === 'public') return sendPublic(draft, batch, send, progress, options)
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
  const api = {localTarget, browserPair, warmup, submit}
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  else root.CardsSubmit = api
})(globalThis)
