const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const C = require('../app/web/cards-community.js')
const { useEnglish, english } = require('../app/web/lang.js')
const web = f => fs.readFileSync(path.join(__dirname, '..', 'app', 'web', f), 'utf8')
const valid = { images: [{}], author: '小满', note: '' }

test('提示词只含方向、宽高比和像素尺寸，中英文都能直接复制', () => {
  assert.equal(C.PROMPT.join(''), '请生成一张竖图，宽高比为 2:3，尺寸为 1024 × 1536 像素。')
  useEnglish(JSON.parse(web('en.js').split('\n').slice(1).join('\n')), [])
  assert.equal(C.PROMPT.map(english).join(''), 'Use a 2:3 portrait aspect ratio, 1024 × 1536 pixels.')
})

test('卡面只校验竖图比例，允许同等比例的其他分辨率', () => {
  for (const size of [[1024,1536], [2048,3072], [512,768]]) assert.equal(C.checkSize(...size), '')
  for (const size of [[0,0], [1536,1024], [512,512], [1024,1535]]) assert.match(C.checkSize(...size), /2:3/)
})

test('整批只要求卡面、非空署名，备注可不填', () => {
  assert.equal(C.checkDraft(valid), null)
  for (const [input, field] of [[{images:[]},'chooseArt'], [{author:'  '},'creatorName'], [{images:Array(11).fill({})},'removeArt']]) {
    assert.equal(C.checkDraft({...valid, ...input})[0], field)
  }
})

test('拦截明显联系方式，保留正常中英文署名和创作说明', () => {
  for (const [input, field] of [[{author:'ｗｗｗ.test.cn'},'creatorName'], [{note:'QQ群 123456'},'workNote'],
    [{note:'https://example.org'},'workNote'], [{note:'me@domain.test'},'workNote']]) {
    assert.equal(C.checkDraft({...valid, ...input})[0], field)
  }
  assert.equal(C.checkDraft({...valid, author:'@画手77', note:'Claude & Gemini 在看星星。'}), null)
})

test('公开投稿只在点击后发送，不持久化草稿或调用反馈机器人', () => {
  const html = web('cards.html')
  assert.match(html, /<script src="cards-community.js"><\/script>/)
  assert.match(html, /<button id="submitFeishu"[^>]*type="button"[^>]*disabled/)
  assert.match(html, /id="submissionFile"[^>]* multiple /)
  assert.doesNotMatch(html, /id="(?:workName|reviewTitle|rights)"/)
  assert.doesNotMatch(web('cards-community.js'), /\b(?:fetch|XMLHttpRequest|postMessage|sendBeacon|localStorage|sessionStorage|innerHTML)\b/)
})

const png = i => new Blob([String(i)], {type:'image/png'})
const mockDecode = async () => ({width:1024, height:1536})

test('分次加入最多十张，不多解码；按下标移除后可补充，顺序和文件不串', async () => {
  const images = [], files = Array.from({length:11}, (_,i)=>png(i))
  let decoded = 0
  const read = url => { decoded++; return mockDecode(url) }
  try {
    assert.deepEqual(await C.addImages(images, files.slice(0,3), read), [])
    assert.match((await C.addImages(images, files.slice(3), read))[0], /10/)
    assert.equal(decoded, 10)
    assert.equal(images.length, 10)
    images.forEach((item,i) => assert.equal(item.file, files[i]))
    const removed = images[4].url
    C.removeImage(images, 4)
    assert.equal(require('node:buffer').resolveObjectURL(removed), undefined)
    assert.equal(images[4].file, files[5])
    assert.deepEqual(await C.addImages(images, [files[10]], read), [])
    assert.equal(images[9].file, files[10])
    assert.equal(C.checkDraft({...valid, images}), null)
  } finally { while (images.length) C.removeImage(images,0) }
})

test('选入多张时跳过非图片、损坏图和横图，合格图片仍能入选', async () => {
  const images = [], validFile = png(4), urls = []
  const read = async url => {
    urls.push(url)
    if (urls.length === 1) throw Error('bad')
    if (urls.length === 2) return {width:1536, height:1024}
    return mockDecode(url)
  }
  const issues = await C.addImages(images, [new Blob(['text']), png(2), png(3), validFile], read)
  assert.equal(issues.length, 3)
  assert.equal(images.length, 1)
  assert.equal(images[0].file, validFile)
  C.removeImage(images,0)
  for (const url of urls) assert.equal(require('node:buffer').resolveObjectURL(url), undefined)
})

const Submission = require('../app/web/cards-submit.js')
const session = 'k'.repeat(43)
const pair = '52703:' + session

test('只有本机端口和临时配对码能启用投稿，拒绝自定义 URL', () => {
  for (const bad of [null, '', 'https://bad.example', '127.0.0.1:8888', '80:'+session, '70000:'+session, pair+'/path'])
    assert.equal(Submission.localTarget(bad),null)
  assert.equal(Submission.localTarget(pair).url, 'http://127.0.0.1:52703/submit')
})

test('一次提交十张，只上传原图、署名、备注、批次；无回执或数量不符不能报成功', async () => {
  const draft = {author:'小满', note:'', images:Array.from({length:10},(_,i)=>({file:png(i)}))}
  const batch = 'test-batch'
  const send = async (url,options) => {
    assert.equal(url,'http://127.0.0.1:52703/submit')
    assert.equal(options.headers['X-CrossPet-Session'],session)
    assert.equal(options.redirect,'error')
    assert.equal(options.credentials,'omit')
    assert.deepEqual([...new Set(options.body.keys())],['batch','author','note','images'])
    assert.equal(options.body.getAll('images').length,10)
    assert.equal(options.body.get('note'),'')
    return {ok:true,json:async()=>({ok:true,batch,count:10})}
  }
  assert.equal((await Submission.submit(pair,draft,batch,send)).count,10)
  await assert.rejects(Submission.submit(null,draft,batch,send), /offline/)
  for (const receipt of [{ok:true,batch,count:1},{ok:true,batch:'other',count:10},{}])
    await assert.rejects(Submission.submit(pair,draft,batch,async()=>({ok:true,json:async()=>receipt})),/receipt/)
})

const publicRoute = 'public'
const sampleHealth = { service: 'crosspet-intake', protocol: 1, mode: 'open' }
const reply = data => ({ok:true,status:200,json:async()=>data})

test('公开投稿固定收稿主机，不接受来自链接或试用参数的其他主机', async () => {
  await assert.rejects(Submission.submit('pilot:other.onrender.com:'+session,{},'test',()=>assert.fail()),/offline/)
  assert.match(web('cards-community.js'), /browserPair\(\) \|\| 'public'/)
})

test('公开版先唤醒再分张传，续传时跳过已收的原图，全批回执才算完成', async () => {
  const batch = crypto.randomUUID()
  const draft = {author:'小满',note:'同一组',images:Array.from({length:10},(_,i)=>({file:png(i)}))}
  const paths=[], steps=[]
  const send = async (url,opts,uploaded) => {
    const path = new URL(url).pathname
    paths.push(path)
    assert.equal(opts.credentials,'omit')
    assert.equal(opts.redirect,'error')
    if (path==='/healthz') {
      assert.equal(opts.body,undefined)
      assert.equal(opts.headers.Authorization,undefined)
      return reply(sampleHealth)
    }
    assert.equal(opts.headers['X-CrossPet-Batch'],batch)
    assert.equal(opts.headers.Authorization,undefined)
    assert.match(opts.headers['X-CrossPet-Device'],/^[a-f0-9-]{36}$/)
    assert.equal(new URL(url).origin,'https://crosspet-intake.onrender.com')
    if (path==='/v1/start') {
      const meta=JSON.parse(opts.body)
      assert.deepEqual(Object.keys(meta),['author','note','files'])
      assert.equal(meta.files.length,10)
      assert.match(meta.files[0].sha256,/^[0-9a-f]{64}$/)
      assert.equal(meta.author,'小满')
      return reply({batch,next:8})
    }
    if (path==='/v1/finish') return reply({ok:true,count:10,batch})
    const index=Number(path.split('/').at(-1))
    assert.equal(opts.body,draft.images[index].file)
    uploaded()
    return reply({batch,next:index+1})
  }
  const result=await Submission.submit(publicRoute,draft,batch,send,(...args)=>steps.push(args))
  assert.equal(result.count,10)
  assert.deepEqual(paths,['/healthz','/v1/start','/v1/image/8','/v1/image/9','/v1/finish'])
  assert.deepEqual(steps,[['wake'],['prepare'],['start'],['image',9,10],['check',9,10],
    ['image',10,10],['check',10,10],['finish']])
})

test('服务未开放、错误回执或数量不符都不报成功；已确认批次不用再传',async()=>{
  const batch=crypto.randomUUID(), draft={author:'作者',note:'',images:[{file:png(1)}]}
  const submit = fn => Submission.submit(publicRoute,draft,batch,fn)
  await assert.rejects(submit(async url=>{assert.match(url,/healthz$/);return reply({...sampleHealth,mode:'closed'})}),/closed/)
  for (const wrong of [{batch,next:-1},{batch,next:2},{batch:'other',next:0},{ok:true,batch,count:2}]) {
    await assert.rejects(submit(async url=>reply(url.endsWith('healthz')?sampleHealth:wrong)),/receipt/)
  }
  const ack={ok:true,count:1,batch}
  assert.deepEqual(await submit(async url=>reply(url.endsWith('healthz')?sampleHealth:ack)),ack)
})

const one = {author:'作者',note:'测试备注',images:[{file:png(1)}]}
const gateway = status => ({ok:false,status,json:async()=>{throw new SyntaxError('HTML')}})
const flush = () => new Promise(resolve => setImmediate(resolve))

test('去投稿只预热公开服务，未提交不带作品、标识或凭据，提交复用在途请求', async () => {
  assert.equal(Submission.warmup(pair, assert.fail), null)
  const batch = crypto.randomUUID()
  let release
  const pending = new Promise(resolve => { release=resolve })
  const calls = []
  const send = async (url,opts) => {
    calls.push(new URL(url).pathname)
    if (opts.method==='GET') {
      assert.equal(url,'https://crosspet-intake.onrender.com/healthz')
      assert.deepEqual(opts.headers,{})
      assert.equal(opts.body,undefined)
      assert.equal(opts.credentials,'omit')
      assert.equal(opts.referrerPolicy,'no-referrer')
      assert.equal(opts.redirect,'error')
      return pending
    }
    return reply({batch,count:1,ok:true})
  }
  const warmup = Submission.warmup(publicRoute,send)
  await flush()
  assert.deepEqual(calls,['/healthz'])
  const submit = Submission.submit(publicRoute,one,batch,send,undefined,{warmup})
  await flush()
  assert.deepEqual(calls,['/healthz'])
  release(reply(sampleHealth))
  await submit
  assert.deepEqual(calls,['/healthz','/v1/start'])
})

test('唤醒遇到 502、503 加载页及 WebKit 超时会退避重试，准备好前不发内容', async t => {
  t.mock.timers.enable({apis:['setTimeout','Date']})
  const batch = crypto.randomUUID(), steps=[], times=[]
  const send = async (url,{method}) => {
    if (method==='POST') return reply({batch,ok:true,count:1})
    times.push(Date.now())
    if (times.length===1) return gateway(502)
    if (times.length===2) return gateway(503)
    if (times.length===3) throw new TypeError('Load failed')
    return reply(sampleHealth)
  }
  const result = Submission.submit(publicRoute,one,batch,send,(...args)=>steps.push(args))
  for (const ms of [2000,4000,8000]) { await flush(); t.mock.timers.tick(ms) }
  assert.equal((await result).ok,true)
  assert.deepEqual(times,[0,2000,6000,14000])
  assert.deepEqual(steps.filter(s=>s[0]==='wakeRetry').map(s=>s[1]),[1,2,3])
})

test('收稿一直离线会停止等待，取消唤醒或退避后也不会再发请求', async t => {
  t.mock.timers.enable({apis:['setTimeout','Date']})
  let calls=0
  const send = async (url,opts) => {
    calls++
    assert.equal(opts.method,'GET')
    return new Promise((_,reject)=>opts.signal.addEventListener('abort',()=>reject(new DOMException('','AbortError'))))
  }
  const warmup = Submission.warmup(publicRoute,send)
  warmup.cancel()
  await assert.rejects(warmup.ready,/cancelled/)
  const controller = new AbortController()
  const stopped = Submission.submit(publicRoute,one,'test',async()=>{calls++;return gateway(502)},undefined,{signal:controller.signal})
  await flush()
  controller.abort()
  await assert.rejects(stopped,/cancelled/)
  t.mock.timers.tick(120000)
  assert.equal(calls,2)
  const timeout = assert.rejects(Submission.submit(publicRoute,one,'test',send),/wakeTimeout/)
  for (let i=0;i<25;i++) { t.mock.timers.tick(5000); await flush() }
  await timeout
  assert.ok(calls>3 && calls<=9)
})

test('暂停、超额、重复及回执错误不自动重试', async () => {
  for (const [status,error] of [[200,'paused'],[503,'closed'],[429,'daily'],[409,'duplicate'],[502,'receipt']]) {
    let calls=0
    await assert.rejects(Submission.submit(publicRoute,one,'test',async url=>{
      if (url.endsWith('healthz') && error!=='paused') return reply(sampleHealth)
      calls++
      if (error==='paused') return reply({...sampleHealth,mode:'paused'})
      return {ok:false,status,json:async()=>({error})}
    }),{message:error})
    assert.equal(calls,1)
  }
})

test('连续网关错误有上限，唤醒用完 6 次重试不发内容，投稿最多自动恢复 2 次', async t => {
  t.mock.timers.enable({apis:['setTimeout','Date']})
  for (const phase of ['wake','submit']) {
    const paths=[]
    const send = async url => {
      paths.push(new URL(url).pathname)
      if (phase==='submit' && url.endsWith('healthz')) return reply(sampleHealth)
      return gateway(502)
    }
    await assert.rejects(Submission.submit(publicRoute,one,'test',send,(step,n)=>{
      if (step==='resume' || step==='wakeRetry') setImmediate(()=>t.mock.timers.tick([0,2000,4000,8000,12000,16000,20000][n]))
    }),phase==='wake' ? /wakeTimeout/ : /connection/)
    assert.deepEqual(paths,phase==='wake' ? Array(7).fill('/healthz') : ['/healthz',...Array(3).fill('/v1/start')])
  }
})

test('原图和飞书回执分别丢失时用原批次查进度，跳过已收原图和已写入的整批', async t => {
  t.mock.timers.enable({apis:['setTimeout']})
  const batch = crypto.randomUUID(), calls=[], recovery=[]
  let starts=0
  const send = async (url,opts) => {
    if (url.endsWith('healthz')) return reply(sampleHealth)
    assert.equal(opts.headers['X-CrossPet-Batch'],batch)
    calls.push(new URL(url).pathname)
    if (url.endsWith('start')) {
      starts++
      return reply(starts===3 ? {batch,ok:true,count:1} : {batch,next:starts-1})
    }
    if (url.endsWith('image/0')) throw new TypeError('Load failed')
    return gateway(502)
  }
  const result=await Submission.submit(publicRoute,one,batch,send,(step,n)=>{
    if (step==='resume') {
      recovery.push(n)
      setImmediate(()=>t.mock.timers.tick(5000))
    }
  })
  assert.equal(result.ok,true)
  assert.deepEqual(recovery,[1,2])
  assert.deepEqual(calls,['/v1/start','/v1/image/0','/v1/start','/v1/finish','/v1/start'])
})
