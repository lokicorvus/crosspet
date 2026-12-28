// 卡册开包演出的粒子：炸开、往里收、光环、星光拉线。画在一张铺满窗口的 canvas 上。
// 照 docs/superpowers/specs/2026-12-10-抽卡-试做/reveal.html 移植；速度、寿命按帧间隔算（60 帧为 1），高刷屏、卡顿时快慢一样。
;(function (root) {
  const PAL = {
    gold: ['#fff3c4', '#ffd36e', '#f2b93a', '#ffffff'],
    violet: ['#e2c8ff', '#c79bff', '#9b6bf0', '#ffffff'],
    blue: ['#cfe1ff', '#8fb8ff', '#5a8ef0', '#ffffff'],
    rainbow: ['#ff7eb3', '#ffd36e', '#7ef0c2', '#7eb8ff', '#c99bff', '#ffffff'],
    platinum: ['#ffffff', '#fff8de', '#ffe9a8', '#f2d48a', '#e8eef8'],
  }
  let cv = null, cx = null, parts = [], raf = 0, last = 0

  function attach(canvas) {
    cv = canvas
    // 只看商店或图鉴时，不分配铺满整个 Retina 窗口的粒子画布。
    cv.width = cv.height = 0
    addEventListener('resize', fit)
    cv.addEventListener('contextrestored', fit)   // 显卡重启后缩放会丢，不重设的话高分屏上只清得掉左上一块，粒子留在画面上
  }
  function fit() {
    if (!cx) return
    const d = devicePixelRatio || 1
    cv.width = innerWidth * d
    cv.height = innerHeight * d
    cx.setTransform(d, 0, 0, d, 0, 0)
  }
  const colors = pal => PAL[pal] || PAL.gold

  function burst(x, y, n, pal, speed = 9, life = 70, star = true) {
    const c = colors(pal)
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = speed * (.3 + Math.random())
      parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: .06, life, age: 0, r: 1.5 + Math.random() * 3, c: c[i % c.length], star: star && Math.random() < .4 })
    }
    run()
  }
  function converge(x, y, n, pal, dur = 40) {
    const c = colors(pal)
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, d = 180 + Math.random() * 260
      parts.push({ x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, tx: x, ty: y, conv: true, life: dur, age: 0, r: 1.2 + Math.random() * 2.2, c: c[i % c.length] })
    }
    run()
  }
  function ring(x, y, pal, n = 1) {
    const c = colors(pal)
    for (let k = 0; k < n; k++) parts.push({ x, y, ring: true, life: 50, age: -k * 10, r: 10, c: c[k % c.length] })
    run()
  }
  // 清掉所有粒子（每次演出开始前、收回时）
  function clear() {
    parts = []
    if (raf) cancelAnimationFrame(raf)
    raf = 0
    if (cx) cx.clearRect(0, 0, innerWidth, innerHeight)
  }

  function star(x, y, r) {
    cx.beginPath()
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, rr = i % 2 ? r * .35 : r * 1.8; cx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr) }
    cx.closePath()
    cx.fill()
  }
  function run() {
    if (raf || !cv) return
    if (!cx) {
      cx = cv.getContext('2d')
      if (!cx) { parts = []; return }
      fit()
    }
    last = performance.now()
    const step = now => {
      const k = Math.min(4, (now - last) / (1000 / 60))   // 帧间隔，60 帧为 1；切走再回来最多算 4 帧
      last = now
      cx.clearRect(0, 0, innerWidth, innerHeight)
      cx.globalCompositeOperation = 'lighter'
      parts = parts.filter(p => p.age < p.life)
      for (const p of parts) {
        p.age += k
        if (p.age < 0) continue
        const t = p.age / p.life
        if (p.ring) {
          cx.strokeStyle = p.c; cx.globalAlpha = 1 - t; cx.lineWidth = 3 * (1 - t) + .5
          cx.beginPath(); cx.arc(p.x, p.y, p.r + t * Math.max(innerWidth, innerHeight) * .6, 0, Math.PI * 2); cx.stroke()
          continue
        }
        if (p.conv) {
          const e = t * t
          cx.globalAlpha = Math.min(1, t * 3); cx.fillStyle = p.c
          cx.beginPath(); cx.arc(p.x + (p.tx - p.x) * e, p.y + (p.ty - p.y) * e, p.r, 0, Math.PI * 2); cx.fill()
          continue
        }
        const drag = Math.pow(.97, k)
        p.vx *= drag; p.vy = p.vy * drag + p.g * k; p.x += p.vx * k; p.y += p.vy * k
        cx.globalAlpha = 1 - t; cx.fillStyle = p.c
        if (p.star) star(p.x, p.y, p.r)
        else { cx.beginPath(); cx.arc(p.x, p.y, p.r, 0, Math.PI * 2); cx.fill() }
      }
      cx.globalAlpha = 1
      if (parts.length) raf = requestAnimationFrame(step)
      else { raf = 0; cx.clearRect(0, 0, innerWidth, innerHeight) }
    }
    raf = requestAnimationFrame(step)
  }

  const api = { attach, burst, converge, ring, clear, count: () => parts.length }
  root.CardsFx = api
  if (typeof module !== 'undefined') module.exports = api
})(typeof window !== 'undefined' ? window : globalThis)
