'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { makePage } = require('./page_harness.cjs')

// 用页面上的真实小帮手，单独接一组到测试容器。计时器用 page_harness 的假时钟。
function start(moves) {
  const e = makePage()
  e.run(`
    var track = document.createElement('div'), team = MiniHelper.attach(track)
    var crew = ${JSON.stringify(moves)}.map((move,i) => ({move, id:String(i), sheet:'sheet-'+i}))
    var sprite = i => track.children[i].children[0].children[0].children[0].children[0].children[0]
    var delay = i => track.children[i].style.animationDelay
    var frames = () => track.children.map((_,i) => sprite(i).className)
    var zOrder = () => track.children.map(el => el.style.zIndex).join(',')
    team.setCrew(crew)
    team.setMood('busy')
  `)
  return e
}

test('同一圈里跑、飞、游、扑换格时间各自不变，负延迟只影响绕圈位置', async () => {
  const p = start(['run','fly','swim','pounce'])
  const check = s => assert.deepEqual(Array.from(p.run('frames()')), s.split(' ').map(n => 'spr f-' + n))
  check('carry-a move-a move-a move-a')
  assert.equal(p.run('zOrder()'), '1,1,-1,-1')
  await p.advance(90); check('carry-a move-b move-a move-a')
  await p.advance(15); check('carry-a move-b move-a move-b')
  await p.advance(5); check('carry-b move-b move-a move-b')
  await p.advance(40); check('carry-b move-b move-b move-b')
  await p.advance(70); check('carry-c move-c move-b move-b')
  await p.advance(140); check('carry-b move-a move-c move-b')
  await p.advance(247); check('carry-b move-c move-a move-c')
  await p.advance(260); check('carry-b move-b move-b move-a')
  await p.advance(433); assert.equal(p.run('zOrder()'), '1,-1,-1,1')
  await p.advance(3900); assert.equal(p.run('zOrder()'), '1,1,-1,-1')
  assert.deepEqual(p.errors, [])
})

test('隐藏期间不换格也不换遮挡，恢复时从停下那一帧续播', async () => {
  const p = start(['fly','run'])
  await p.advance(2590)
  p.run('team.setPaused(true)')
  const state = p.run("frames().join(',') + zOrder()")
  await p.advance(8000)
  assert.equal(p.run("frames().join(',') + zOrder()"), state)
  p.run('team.setPaused(false)')
  await p.advance(9); assert.equal(p.run('zOrder()'), '1,-1')
  await p.advance(1); assert.equal(p.run('zOrder()'), '-1,1')
  p.run("team.setMood('read')")
  await p.advance(1100)
  assert.deepEqual(Array.from(p.run('frames()')), ['spr f-read breathe','spr f-read breathe'])
  assert.deepEqual(p.errors, [])
})

test('送礼、换衣和移除不留下旧的移动帧，送礼结束回到本来的队列', async () => {
  const p = start(['fly','run','pounce'])
  await p.advance(180)
  p.run("team.gift('1'); crew[0].sheet='changed'; team.setCrew(crew)")
  await p.advance(3000)
  assert.equal(p.run("sprite(1).className"), 'spr f-gift bow')
  assert.ok(p.run("sprite(0).style.backgroundImage.includes('changed')"))
  await p.advance(200)
  assert.equal(p.run("sprite(1).className"), 'spr f-carry-a')
  assert.equal(p.run("zOrder()"), '-1,-1,1')
  p.run("var oldSprite=sprite(1);team.setCrew([])")
  const before = p.run('oldSprite.className')
  await p.advance(200)
  assert.equal(p.run('oldSprite.className'), before)
  assert.deepEqual(p.errors, [])
})

test('待机跑一圈结束时不再依赖已移除的层级动画', async () => {
  const p = start(['run'])
  p.run("Math.random=()=>0; team.setMood('idle')")
  await p.advance(9200)
  assert.equal(p.run('sprite(0).className'),'spr f-run-b')
  p.run("var el=track.children[0]; el.onanimationend({target:el.children[0]})")
  assert.equal(p.run('sprite(0).className'),'spr f-idle bob')
  assert.equal(p.run("el.classList.contains('lap')"),false)
  assert.deepEqual(p.errors, [])
})

test('绕圈中切换反重力立即停扑跳、用抱书格，换回和暂停恢复都正确', async () => {
  const p = start(['pounce','fly'])
  await p.advance(130)
  const other = p.run('sprite(1).className'), offset = p.run('delay(1)')
  p.run("crew[0].move='run'; team.setCrew(crew)")
  assert.equal(p.run('sprite(0).className'), 'spr f-carry-b')
  assert.ok(p.run("track.children[0].classList.contains('m-run')"))
  assert.equal(p.run('sprite(1).className'), other)
  assert.equal(p.run('delay(1)'), offset)
  p.run("team.setPaused(true); crew[0].move='pounce'; team.setCrew(crew)")
  await p.advance(1500)
  p.run("team.setPaused(false)")
  assert.equal(p.run('sprite(0).className'), 'spr f-move-b')
  assert.ok(p.run("track.children[0].classList.contains('m-pounce') && !track.children[0].classList.contains('m-run')"))
  assert.deepEqual(p.errors, [])
})
