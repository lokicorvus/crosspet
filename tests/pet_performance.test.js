'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { makePage } = require('./page_harness.cjs')

function makePet() {
  const e = makePage()
  e.run(`
    var requested = []
    Image = class { set src(url) { requested.push(url) } }
    function actor(id) {
      const poses = {}
      for (const p of ['idle','running','tired','thinking','writing','pat','edge_left','edge_right','edge_left_peek','edge_right_peek'])
        poses[p] = [id+'/'+p]
      return { name:id, poses, blink:id+'/blink', blinkBase:id+'/idle' }
    }
    var roster = { characters: {
      claude: actor('claude'), gpt: actor('gpt'),
      guest: { name:'egg', egg:true, host:'gpt', poses:{ pop:['guest/pop'], bye:['guest/bye'] } }
    } }
  `)
  return e
}

test('启动只预读目标角色，改名不重读，贴边四张和眨眼照常可用', async () => {
  const e = makePet()
  e.run("init(roster); setCharacter('gpt', true)")
  await e.advance(200)
  assert.deepEqual(Array.from(e.run('requested')).sort(), ['gpt/blink','gpt/idle'])
  await e.advance(1000)
  const urls = e.run('requested')
  assert.ok(urls.every(u => u.startsWith('gpt/')))
  assert.equal(urls.filter(u => u.includes('/edge_')).length, 4)
  assert.equal(e.run("$('blink').src"), 'gpt/blink')
  assert.equal(e.run('active.src'), 'gpt/idle')
  e.run("requested.length=0; roster.characters.claude.name='C'; init(roster)")
  await e.advance(1000)
  assert.equal(e.run('requested.length'), 0)
  assert.deepEqual(e.errors, [])
})

test('换装只准备新衣服，连续换人不加载已过期目标，换到工作角色预读正确姿态', async () => {
  const e = makePet()
  e.run("init(roster)")
  await e.advance(1000)
  e.run("requested.length=0; roster.characters.claude=actor('winter'); init(roster); refreshLook('claude')")
  await e.advance(1100)
  assert.ok(e.run("requested.length && requested.every(u=>u.startsWith('winter/'))"))
  assert.equal(e.run('active.src'), 'winter/idle')
  e.run("requested.length=0; setCharacter('gpt',true); setCharacter('claude',true)")
  await e.advance(1000)
  assert.ok(e.run("!requested.some(u=>u.startsWith('gpt/'))"))
  e.run("hook('gpt','writing','PreToolUse'); requested.length=0; setCharacter('gpt',true)")
  await e.advance(180)
  assert.ok(e.run("requested.includes('gpt/writing')"))
  await e.advance(500)
  assert.equal(e.run('active.src'), 'gpt/writing')
  assert.deepEqual(e.errors, [])
})

test('彩蛋只在选定后预读登场图，额外窗口只预读自己的角色', async () => {
  const e = makePet()
  e.run("init(roster); setCharacter('gpt', true)")
  await e.advance(1200)
  assert.ok(e.run("!requested.some(u=>u.startsWith('guest/'))"))
  assert.equal(e.run("requested.length=0; playEgg(true)"), true)
  assert.deepEqual(Array.from(e.run('requested')), ['guest/pop'])
  await e.advance(500)
  assert.equal(e.run('active.src'), 'guest/pop')
  const other = makePet()
  other.run("setRole('companion',{id:'gpt@x',character:'gpt'}); init(roster)")
  await other.advance(1200)
  assert.ok(other.run("requested.length && requested.every(u=>u.startsWith('gpt/'))"))
  assert.deepEqual([...e.errors,...other.errors], [])
})

test('空页面和无特效动作不启用逐帧循环或后台兜底计时器', async () => {
  const e = makePet()
  e.run('setPageHidden(false)')
  assert.equal(e.run('fxClock'), null)
  e.run("init(roster); setCharacter('gpt',true)")
  await e.advance(1000)
  e.run("setFx(pose,true,'none')")
  await e.advance(100)
  assert.equal(e.run('fxRaf'), 0)
  assert.equal(e.run('fxClock'), null)
  assert.deepEqual(e.errors, [])
})

test('特效按可见内容启停，藏着换卡片不会快进旧动画，画笔和睡眠仍按原帧率播放', async () => {
  const e = makePet()
  e.run(`
    function fakeSvg(animated) {
      return {
        querySelector: () => animated ? {} : null,
        t: 0, paused: false,
        pauseAnimations() { this.paused = true },
        animationsPaused() { return this.paused },
        getCurrentTime() { return this.t },
        setCurrentTime(t) { this.t = t }
      }
    }
    var testBrush = fakeSvg(true), testTerminal = fakeSvg(false), effects = [testBrush, testTerminal]
    document.querySelectorAll = selector => selector.includes('svg') ? effects : []
    cancelAnimationFrame = clearTimeout
    setPageHidden(false)
    refreshEffects()
  `)
  assert.equal(e.run('fxFps'), 60)
  await e.advance(150)
  assert.ok(e.run('testBrush.t > 0 && testBrush.paused && !testTerminal.paused'))
  e.run('setPowerSave(true)')
  assert.equal(e.run('fxFps'), 30)
  e.run('setPageHidden(true)')
  const stopped = e.run('testBrush.t')
  await e.advance(1000)
  e.run('effects.push(fakeSvg(true)); refreshEffects()')
  assert.equal(e.run('testBrush.t'), stopped)
  assert.ok(e.run('effects[2].paused && !fxClock && !fxRaf'))
  e.run('setPageHidden(false)')
  await e.advance(100)
  assert.ok(e.run('testBrush.t') > stopped && e.run('testBrush.t') < stopped + 0.15)
  e.run("pose='sleeping'; fxResting=true; applyFxRate()")
  assert.equal(e.run('fxFps'), 5)
  // 睡着只用定时器：不跟屏幕刷新空转，每秒仍前进约 5 次、不快进
  assert.equal(e.run('fxRaf'), 0)
  const asleep = e.run('testBrush.t')
  e.run('var ticks=0; const move=testBrush.setCurrentTime; testBrush.setCurrentTime=function(t){ticks++;move.call(this,t)}')
  await e.advance(1000)
  assert.equal(e.run('ticks'), 5)
  assert.ok(Math.abs(e.run('testBrush.t') - asleep - 1) < 0.25)
  assert.equal(e.run('fxRaf'), 0)
  e.run("pose='idle'; fxResting=false; applyFxRate()")
  assert.ok(e.run('fxFps === 30 && !!fxRaf'))   // 醒来回到逐帧
  e.run('effects=[testTerminal]; refreshEffects()')
  assert.ok(e.run('!fxClock && !fxRaf'))
  assert.deepEqual(e.errors, [])
})

test('窗口在屏幕外等集合时不刷新，出场恢复；贴边暂停，探出后正常刷新', async () => {
  const e = makePet()
  e.run(`
    cancelAnimationFrame = clearTimeout
    setRole('companion',{id:'gpt@gather',character:'gpt',parked:true})
    init(roster)
    setPageHidden(false)
  `)
  await e.advance(1200)
  e.run(`
    document.querySelectorAll = selector => !selector.includes('svg') ? [] : [{
      querySelector: () => ({}), pauseAnimations(){}, animationsPaused(){return true},
      setCurrentTime(){}, getCurrentTime(){return 0}
    }]
    refreshEffects()
  `)
  assert.equal(e.run('fxFps'), 0)
  e.run('arriveNow()')
  assert.equal(e.run('fxFps'), 60)
  await e.advance(800)
  e.run("setTucked('left')")
  assert.ok(e.run('!fxClock && !fxRaf'))
  e.run('setTucked(null)')
  assert.equal(e.run('fxFps'), 60)
  assert.deepEqual(e.errors, [])
})

test('两张会话卡片收起后仍在等回答，恢复同姿态的选择框特效', async () => {
  const e = makePet()
  e.run("init(roster); setCharacter('gpt',true)")
  await e.advance(1000)
  e.run("setSessions('gpt',sess(['one','asking'],['two','running']))")
  await e.advance(600)
  assert.equal(e.state().pose,'asking')
  assert.equal(e.state().fxHidden,true)
  e.run("setSessions('gpt',sess(['one','asking']))")
  await e.advance(500)
  assert.equal(e.state().pose,'asking')
  assert.equal(e.state().fxHidden,false)
  assert.ok(e.run("$('fx').innerHTML.includes(CrossFx.surroundings('asking'))"))
  assert.deepEqual(e.errors, [])
})

test('终端每三秒只安排一轮淡入，隐藏时停表，卡片移除后不再唤醒', async () => {
  const p = makePage()
  p.run(`
    var calls=[], stopped=0
    var terminalGroup = {
      isConnected:true,
      querySelectorAll: () => [0,1,2].map(i => ({
        animate(_, opts) {
          calls.push([opts.duration, opts.delay])
          return { pause(){}, cancel(){stopped++} }
        }
      }))
    }
    document.querySelectorAll = q => q.includes('.terminal') && terminalGroup.isConnected ? [terminalGroup] : []
    refreshEffects()
  `)
  assert.equal(p.run('calls.length'), 0)
  p.run('setPageHidden(false)')
  const times = () => JSON.parse(p.run('JSON.stringify(calls.slice(-3))'))
  assert.deepEqual(times(), [[150,0],[150,750],[150,1500]])
  await p.advance(800)
  p.run('setPageHidden(true)')
  await p.advance(6000)
  assert.equal(p.run('calls.length'), 3)
  p.run('setPageHidden(false)')
  assert.deepEqual(times(), [[150,-800],[150,-50],[150,700]])
  await p.advance(2199)
  assert.equal(p.run('calls.length'), 6)
  await p.advance(1)
  assert.deepEqual(times(), [[150,0],[150,750],[150,1500]])
  p.run('terminalGroup.isConnected=false;refreshEffects()')
  await p.advance(6000)
  assert.equal(p.run('calls.length'), 9)
  assert.equal(p.run('stopped'), 9)
  assert.equal(p.run('terminals.size'), 0)
  assert.deepEqual(p.errors, [])
})

test('只有 Windows、Mac 的默认待机拆分闪星，保留原路径、坐标系和错开的起点', async () => {
  const e = makePet()
  e.run("init(roster); setCharacter('gpt',true)")
  await e.advance(1000)
  // 页面夹具不解析 SVG。给两条实际闪烁曲线补上本测试用到的 DOM 接口。
  e.run(`
    const fx = $('fx'), svg = document.createElement('svg')
    svg.setAttribute('viewBox','0 0 580 560')
    svg.cloneNode = () => {
      const copy = document.createElement('svg')
      copy.setAttribute('viewBox',svg.getAttribute('viewBox'))
      return copy
    }
    const paths = ['0s','1.5s'].map(begin => {
      const path = document.createElement('path'), anim = document.createElement('animate')
      path.setAttribute('opacity','0')
      anim.setAttribute('begin',begin)
      path.appendChild(anim); svg.appendChild(path)
      return path
    })
    svg.querySelectorAll = () => paths.map(p => p.children[0])
    fx.firstElementChild = svg
    fx.appendChild(svg)
    setFx('idle',true)
  `)
  assert.ok(e.run('fx.children.length === 1 && fx.children[0] === svg'))
  e.run("window.chrome={webview:{postMessage(){}}}; char().fx={idle:'victory'}; setFx('idle',true)")
  assert.ok(e.run("fx.children[0]===svg && fx.innerHTML.includes(CrossFx.named.victory)"))
  e.run("char().fx={}; setFx('idle',true)")
  assert.equal(e.run('fx.children.length'), 2)
  assert.ok(e.run(`fx.children.every((s,i) => s.classList.contains('idle-star')
    && s.style.animationDelay === ['0s','1.5s'][i] && s.getAttribute('viewBox') === '0 0 580 560'
    && s.children[0] === paths[i] && !paths[i].children.length && paths[i].getAttribute('opacity') === null)`))
  e.run('setPowerSave(true)')
  assert.ok(e.run("fx.classList.contains('save')"))
  e.run('setPowerSave(false)')
  assert.equal(e.run("fx.classList.contains('save')"), false)
  assert.deepEqual(e.errors, [])
})

test('同一种特效只建一次，再用时从头播；升级进度不留', async () => {
  const e = makePet()
  e.run("init(roster); setCharacter('gpt',true)")
  await e.advance(1000)
  e.run(`
    // 页面夹具不解析 SVG：写进内容时补一个带动画接口的节点
    var rewoundOnPage = false, built = 0, fx = $('fx')
    Object.defineProperty(fx, 'innerHTML', { configurable:true, set(v) {
      const svg = document.createElement('svg')
      Object.assign(svg, { t:0, paused:false, pauseAnimations(){this.paused=true}, setCurrentTime(t){this.t=t; rewoundOnPage=fx.children.includes(this)} })
      built++; this.children = [svg]
    } })
    fxPool.clear()
    drawFx(fx,'甲',false,true); var first = fx.children[0]
    first.t = 9; first._fxT = 4; first._fxLast = 9
    drawFx(fx,'乙',false,true)
    drawFx(fx,'甲',false,true)
  `)
  assert.ok(e.run('built === 2 && fx.children.length === 1 && fx.children[0] === first'))
  assert.ok(e.run('rewoundOnPage'))   // 换下之前就倒带，拆下来以后再倒 WebKit 会算错
  assert.ok(e.run('first.t === 0 && first.paused && first._fxT === 0 && first._fxLast === 0'))
  e.run("fxPool.clear(); setFx(pose,true); pose='update'; CrossFx.updateProgress=10; setFx('update',true); CrossFx.updateProgress=20; setFx('update',true)")
  assert.equal(e.run('fxPool.size'), 1)
  assert.deepEqual(e.errors, [])
})

test('Mac 也拆分闪星，Linux 照旧', () => {
  const e = makePet()
  assert.equal(e.run("navigator={platform:'MacIntel'}; compositesStars()"), true)
  assert.equal(e.run("navigator={platform:'Linux x86_64'}; compositesStars()"), false)
})

test('光晕颜色只写在光晕自己身上，不碰整页的根节点', async () => {
  const e = makePet()
  e.run(`
    var rootWrites = [], auraWrites = []
    document.documentElement.style.setProperty = k => rootWrites.push(k)
    $('aura').style.setProperty = k => auraWrites.push(k)
    init(roster); setCharacter('gpt',true); setPose('thinking',true)
  `)
  await e.advance(500)
  assert.ok(e.run("auraWrites.includes('--aura') && auraWrites.includes('--aura-o')"))
  assert.equal(e.run("rootWrites.filter(k => k.startsWith('--aura')).length"), 0)
  assert.deepEqual(e.errors, [])
})

test('多会话卡片：同一种道具的图反复用，两张同时要就各用各的，卡片撤掉后还能再用', async () => {
  const e = makePet()
  e.run("init(roster); setCharacter('gpt',true)")
  await e.advance(1000)
  e.run(`
    var made = 0, rewoundOnPage = []
    document.createElementNS = (_, tag) => {
      const s = document.createElement(tag); made++
      Object.assign(s, { t:0, pauseAnimations(){this.paused=true}, setCurrentTime(t){this.t=t; rewoundOnPage.push(!!this.parentNode)}, querySelectorAll:()=>[], getBBox:()=>({x:0,y:0,width:10,height:10}) })
      return s
    }
    function put(c, p) { c.shownAt = 0; setCardPose(c, p) }
    var one = newCard(), two = newCard()
    put(one,'running'); var terminalSvg = one.svg
    put(two,'running')
  `)
  assert.ok(e.run('one.svg !== two.svg && made === 2'))   // 同时显示，不能抢同一张
  e.run("terminalSvg.t=7; terminalSvg._fxT=3; terminalSvg._fxLast=7; put(one,'reading'); put(one,'running')")
  assert.ok(e.run('one.svg === terminalSvg && made === 3 && one.el.children.includes(terminalSvg)'))
  assert.ok(e.run('terminalSvg.t === 0 && terminalSvg.paused && terminalSvg._fxT === 0 && terminalSvg._fxLast === 0'))
  assert.ok(e.run('rewoundOnPage.length > 0 && rewoundOnPage[0]'))   // 换下之前就倒带
  e.run("for (let i=0;i<50;i++) { put(one, i%2 ? 'running' : 'reading'); put(two, i%2 ? 'reading' : 'running') }")
  assert.ok(e.run('made <= 4'))
  // 撤掉的卡片：图还回去，还没到点的换图作废
  e.run("setCardPose(two,'searching'); dropCard(one); dropCard(two); var before = made, three = newCard(); put(three,'running')")
  await e.advance(2000)
  assert.ok(e.run('made === before && three.svg.parentNode === three.el'))
  assert.deepEqual(e.errors, [])
})
