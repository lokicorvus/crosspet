// 卡册开包：three.js 画的一个鼓起来的卡包，沿虚线划开（左右都行、甩一下、点一下自动划），封口飞走。
// 照 本地交接/抽卡试画/开包.html 移植（包面贴图、形状 bulge / makeGeo、划开识别、封口飞走）；three.js 在 vendor/three/（本地，不连外网）。
// 普通脚本，不是 ES 模块：macOS 的 WKWebView 用 file:// 打开页面，不放行模块。先载 vendor/three/three.js 和 RoomEnvironment.js
// 用法：const p = CardsPack3D.createPack(canvas, { art, title, sub, hit }); p.onSwipe(() => …); await p.tear(); p.dispose()
//   art：包面图地址；title / sub：包面上的字；hit：接鼠标的元素（默认 canvas 的父元素）
//   live(true / false)：3D 画出来了 / 显卡把画面丢了。没画出来时页面垫一张平面包图，划开照常能用
// 漏光、发牌由页面（cards.html）做；这里只管包本身
(function () {
const THREE = window.THREE, { RoomEnvironment } = THREE

const W = 2.5, H = 4, CZ = .06, SPLIT = .86   // 封口占 6%，撕口在离顶 14%
const TW = 1000, TH = 1600                    // 包面贴图的尺寸

// 包的形状：中间鼓、两头压平；封口有锯齿竖纹；封口附近有褶
function bulge(u, v) {
  if (v < CZ || v > 1 - CZ) return .008 * Math.sin(u * Math.PI * 2 * 50)
  const vb = (v - CZ) / (1 - 2 * CZ), pv = Math.pow(Math.sin(Math.PI * vb), .55), pu = Math.pow(Math.sin(Math.PI * u), .45)
  const near = Math.pow(1 - pv, 2.2)
  const wr = near * (.018 * Math.sin(u * 38 + v * 9) + .011 * Math.sin(u * 71 - v * 23))
  return .09 * pu * pv + wr
}
function makeGeo(v0, v1, side) {
  const geo = new THREE.PlaneGeometry(W, H * (v1 - v0), 90, Math.round(160 * (v1 - v0)))
  const p = geo.attributes.position, uv = geo.attributes.uv
  for (let i = 0; i < p.count; i++) {
    const u = uv.getX(i), v = v0 + uv.getY(i) * (v1 - v0), z = bulge(u, v)
    const vb = Math.min(1, Math.max(0, (v - CZ) / (1 - 2 * CZ))), pv = Math.sin(Math.PI * vb)
    p.setXYZ(i, (u - .5) * W * (1 - .01 * pv), (v - .5) * H, z * side)   // 鼓起来的地方两边往里收一点
    uv.setXY(i, u, v)
  }
  geo.computeVertexNormals()
  return geo
}

function createPack(canvas, { art, title = 'CrossPet', sub = '', hit, live = () => {} } = {}) {
  const cw = canvas.clientWidth || 370, ch = canvas.clientHeight || 500
  const ren = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true })
  ren.setPixelRatio(Math.min(2, devicePixelRatio || 1))
  ren.setSize(cw, ch, false)
  ren.toneMapping = THREE.ACESFilmicToneMapping
  ren.toneMappingExposure = 1.05
  ren.outputColorSpace = THREE.SRGBColorSpace
  const scene = new THREE.Scene()
  const pmrem = new THREE.PMREMGenerator(ren)
  const envTex = pmrem.fromScene(new RoomEnvironment(), .04).texture
  scene.environment = envTex
  const cam = new THREE.PerspectiveCamera(30, cw / ch, .1, 50)
  cam.position.set(0, 0, 9)
  const key = new THREE.DirectionalLight(0xfff2dd, 1.3); key.position.set(-3, 4, 6); scene.add(key)
  const rim = new THREE.DirectionalLight(0xc8d8ff, 1.0); rim.position.set(4, -2, 3); scene.add(rim)

  // 包面贴图：包面图 + 封口压纹 + 锯齿边 + 字 + 撕口虚线 + 划开的亮线
  const tc = document.createElement('canvas'); tc.width = TW; tc.height = TH
  const g = tc.getContext('2d')
  const tex = new THREE.CanvasTexture(tc); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8
  const img = new Image()
  img.onload = () => draw()
  // Windows 上卡包图在 crosspet.data、页面在 crosspet.app：要按跨域请求（外壳回了 Access-Control-Allow-Origin），不然画进 canvas 传不进 WebGL
  if (art && /^https?:$/.test(new URL(art, location.href).protocol)) img.crossOrigin = 'anonymous'
  if (art) img.src = art
  let prog = 0, pdir = 1
  function draw() {
    g.globalCompositeOperation = 'source-over'
    g.fillStyle = '#121633'; g.fillRect(0, 0, TW, TH)
    if (img.complete && img.naturalWidth) {
      const s = Math.max(TW / img.naturalWidth, TH / img.naturalHeight) * 1.04, w = img.naturalWidth * s, h = img.naturalHeight * s
      g.drawImage(img, (TW - w) / 2, (TH - h) / 2 + 30, w, h)
    }
    for (const y0 of [0, TH * (1 - CZ)]) {
      g.fillStyle = 'rgba(10,12,32,.55)'; g.fillRect(0, y0, TW, TH * CZ)
      for (let x = 0; x < TW; x += 10) { g.fillStyle = 'rgba(255,255,255,.10)'; g.fillRect(x, y0, 3, TH * CZ); g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(x + 4, y0, 3, TH * CZ) }
      const sh = g.createLinearGradient(0, y0, 0, y0 + TH * CZ); sh.addColorStop(0, 'rgba(255,255,255,.10)'); sh.addColorStop(1, 'rgba(0,0,0,.30)')
      g.fillStyle = sh; g.fillRect(0, y0, TW, TH * CZ)
    }
    g.globalCompositeOperation = 'destination-out'
    for (let x = 0; x < TW; x += 20) for (const [y, d] of [[0, 1], [TH, -1]]) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + 10, y + d * 14); g.lineTo(x + 20, y); g.fill() }
    g.globalCompositeOperation = 'source-over'
    g.textAlign = 'center'; g.fillStyle = '#f7e3a2'; g.shadowColor = 'rgba(0,0,0,.8)'; g.shadowBlur = 12
    g.font = 'italic 900 96px Georgia, serif'; g.fillText(title, TW / 2, TH * .835)
    g.font = '600 38px -apple-system, "PingFang SC", "Microsoft YaHei UI", sans-serif'; g.fillText(sub, TW / 2, TH * .87)
    g.shadowBlur = 0
    const ty = TH * (1 - SPLIT)
    g.setLineDash([26, 14])
    g.strokeStyle = 'rgba(20,16,40,.7)'; g.lineWidth = 14; g.beginPath(); g.moveTo(30, ty); g.lineTo(970, ty); g.stroke()
    g.strokeStyle = '#ffe3a0'; g.lineWidth = 7; g.beginPath(); g.moveTo(30, ty); g.lineTo(970, ty); g.stroke()
    g.setLineDash([])
    if (prog > 0) {
      g.shadowColor = '#ffe9a8'; g.shadowBlur = 30; g.strokeStyle = '#fff'; g.lineWidth = 16; g.beginPath()
      if (pdir > 0) { g.moveTo(24, ty); g.lineTo(24 + 952 * prog, ty) } else { g.moveTo(976, ty); g.lineTo(976 - 952 * prog, ty) }
      g.stroke(); g.shadowBlur = 0
    }
    tex.needsUpdate = true
  }
  draw()

  const front = new THREE.MeshPhysicalMaterial({ map: tex, alphaTest: .5, metalness: .45, roughness: .32, clearcoat: 1, clearcoatRoughness: .12, side: THREE.FrontSide })
  const backM = new THREE.MeshPhysicalMaterial({ map: tex, alphaTest: .5, color: 0x3a4070, metalness: .7, roughness: .35, clearcoat: .8, side: THREE.BackSide })
  const capFront = front.clone(), capBack = backM.clone()   // 封口飞走时要变透明：单独一份材质
  const pack = new THREE.Group(); scene.add(pack)
  const body = new THREE.Group(), cap = new THREE.Group(); pack.add(body, cap)
  const geos = []
  for (const [grp, v0, v1, fm, bm] of [[body, 0, SPLIT, front, backM], [cap, SPLIT, 1, capFront, capBack]]) {
    const a = makeGeo(v0, v1, 1), b = makeGeo(v0, v1, -1)
    geos.push(a, b)
    grp.add(new THREE.Mesh(a, fm), new THREE.Mesh(b, bm))
  }

  // 显卡进程重启、驱动重置：画面没了，就算上下文回来贴图也是空的。这一包改用平面图，不再画 3D
  let lost = false, shown = false
  const onLost = () => { lost = true; live(false) }
  canvas.addEventListener('webglcontextlost', onLost)

  let tx = 0, ty = 0, rx = 0, ry = 0, capT = -1, capDone = null
  const t0 = performance.now()
  ren.setAnimationLoop(t => {
    const s = (t - t0) / 1000
    rx += (ty * .35 - rx) * .08; ry += (tx * .6 + Math.sin(s * 1.2) * .16 - ry) * .08   // 慢慢左右转，鼠标带着转
    pack.rotation.set(rx, ry, Math.sin(s * .9) * .015)
    key.position.x = -3 + Math.sin(s * .7) * 2                                       // 光慢慢扫过包面
    if (capT >= 0) {
      const k = Math.min(1, (t - capT) / 700), e = 1 - Math.pow(1 - k, 3)
      cap.position.set(e * 1.6, e * 1.4 + .2 * Math.sin(k * Math.PI), e * .8)
      cap.rotation.set(-e * .9, e * .4, -e * .7)
      for (const m of [capFront, capBack]) { m.transparent = true; m.opacity = 1 - k }
      cap.visible = k < 1
      if (k >= 1 && capDone) { const d = capDone; capDone = null; d() }
    }
    if (lost) return
    ren.render(scene, cam)
    if (!shown) { shown = true; live(true) }
  })

  // ---- 划开的识别：包周围 40px 内按下都算；左右都行；划过包宽 3/4 撕开，松手时过了 60% 也算；
  // 快速甩一下（够快、超过 70px）也算；几乎没动、很快松开算点一下（自动划开）；没划够缩回去 ----
  const area = hit || canvas.parentElement
  let state = 'ready', drag = null, swiped = null
  const box = () => {   // 包在画布中间约 250×400 的那块
    const r = canvas.getBoundingClientRect(), w = r.width * 250 / 370, h = r.height * 400 / 500
    return { left: r.left + (r.width - w) / 2, top: r.top + (r.height - h) / 2, width: w, height: h, right: r.left + (r.width + w) / 2, bottom: r.top + (r.height + h) / 2 }
  }
  const near = (e, pad = 40) => { const r = box(); return e.clientX > r.left - pad && e.clientX < r.right + pad && e.clientY > r.top - pad && e.clientY < r.bottom + pad }
  const setCut = (p, d = pdir) => { prog = p; pdir = d; draw() }
  const tween = (a, b, ms) => new Promise(res => {
    const s0 = performance.now()
    const f = t => { const k = Math.min(1, (t - s0) / ms); setCut(a + (b - a) * k * k); k < 1 ? requestAnimationFrame(f) : res() }
    requestAnimationFrame(f)
  })
  const done = () => { state = 'torn'; tx = ty = 0; if (swiped) swiped() }
  const down = e => {
    if (state !== 'ready' || !near(e)) return
    drag = { x0: e.clientX, y0: e.clientY, t0: performance.now(), w: box().width, p: 0, last: [e.clientX, performance.now()], v: 0 }
    try { area.setPointerCapture(e.pointerId) } catch {}
    area.dispatchEvent(new CustomEvent('packdrag'))
  }
  const move = e => {
    if (!drag) {
      if (state !== 'ready') return
      if (near(e, 0)) { const r = box(); tx = (e.clientX - r.left) / r.width - .5; ty = (e.clientY - r.top) / r.height - .5 } else tx = ty = 0
      return
    }
    const dx = e.clientX - drag.x0, now = performance.now()
    drag.v = (e.clientX - drag.last[0]) / Math.max(1, now - drag.last[1]); drag.last = [e.clientX, now]
    if (Math.abs(dx) > 10) pdir = Math.sign(dx)
    drag.p = Math.max(drag.p, Math.min(1, Math.abs(dx) / (drag.w * .75)))
    setCut(drag.p)
    if (drag.p >= 1) { drag = null; state = 'tearing'; done() }   // 划到头不用等松手
  }
  const up = async e => {
    if (!drag) return
    const d = drag; drag = null
    const dx = Math.abs(e.clientX - d.x0), dy = Math.abs(e.clientY - d.y0), dt = performance.now() - d.t0
    if (dx < 12 && dy < 12 && dt < 400) { state = 'tearing'; pdir = 1; await tween(0, 1, 380); return done() }   // 点一下
    if (d.p >= .6 || (dx > 70 && Math.abs(d.v) > .6)) { state = 'tearing'; await tween(d.p, 1, 140); return done() }
    tween(d.p, 0, 220)
    tx = ty = 0
    area.dispatchEvent(new CustomEvent('packcancel'))
  }
  area.addEventListener('pointerdown', down)
  area.addEventListener('pointermove', move)
  area.addEventListener('pointerup', up)
  area.addEventListener('pointercancel', up)

  return {
    onSwipe(cb) { swiped = cb },
    // 封口飞走（约 0.7 秒）
    tear() {
      state = 'torn'
      setCut(0)
      return new Promise(res => { capDone = res; capT = performance.now() })
    },
    dispose() {
      img.onload = null
      canvas.removeEventListener('webglcontextlost', onLost)
      swiped = null
      area.removeEventListener('pointerdown', down)
      area.removeEventListener('pointermove', move)
      area.removeEventListener('pointerup', up)
      area.removeEventListener('pointercancel', up)
      ren.setAnimationLoop(null)
      for (const x of [...geos, front, backM, capFront, capBack, tex, envTex]) x.dispose()
      pmrem.dispose()
      ren.dispose()
      ren.forceContextLoss()   // 连开很多包：每次都放掉 WebGL 上下文，不然浏览器到上限会丢掉最早的
    },
  }
}

window.CardsPack3D = { createPack }
})()
