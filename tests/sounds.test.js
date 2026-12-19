'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { makePage } = require('./page_harness.cjs')
const { make } = require('../tools/make-sounds.js')

test('提示音和各档抽卡音效可重建，PCM 格式、峰值、首尾及音长适合桌面播放', () => {
  const samples = make()
  assert.deepEqual(Object.keys(samples).sort(), ['ask','deal','done','flip','lr','pack','packRise','rise','sparkle','ssr','tear','ur'])
  for (const [id, b] of Object.entries(samples)) {
    assert.ok(fs.readFileSync(path.resolve(__dirname, '../app/web/sounds', id + '.wav')).equals(b), id)
    assert.equal(b.toString('ascii', 0, 4), 'RIFF')
    assert.equal(b.readUInt32LE(4), b.length - 8)
    assert.equal(b.readUInt16LE(20), 1)
    assert.equal(b.readUInt16LE(22), 1)
    assert.equal(b.readUInt32LE(24), 44100)
    assert.equal(b.readUInt16LE(34), 16)
    assert.equal(b.readUInt32LE(40), b.length - 44)
    assert.ok(b.length < 1.5 * 88200, id)
    assert.equal(b.readInt16LE(44), 0)
    assert.equal(b.readInt16LE(b.length - 2), 0)
    let peak = 0, sum = 0
    for (let i = 44; i < b.length; i += 2) {
      const v = b.readInt16LE(i) / 32768
      peak = Math.max(peak, Math.abs(v))
      sum += v * v
    }
    assert.ok(peak > .1 && peak < .3, id)
    assert.ok(Math.sqrt(sum * 2 / (b.length - 44)) > .005, id)
  }
})

async function setup() {
  const p = makePage()
  p.run("init({characters:{gpt:{name:'GPT',poses:{idle:['i']}},claude:{name:'Claude',poses:{idle:['c']}}}})")
  await p.advance(500)
  p.run('setPageHidden(false)')
  p.tones = () => p.msgs().filter(m => m.taskDone).length
  p.asks = () => p.msgs().filter(m => m.taskAsk).length
  return p
}

test('只在主动完成一轮时提示，同轮转发、额外窗口和短时间扎堆只响一次', async () => {
  const p = await setup()
  p.run("hook('gpt','happy','Stop',{session:'chat',turn:'abc'}); hook('claude','proud','AfterAgent')")
  assert.equal(p.tones(), 1)
  await p.advance(1500)
  p.run("hook('gpt','happy','Stop',{session:'chat',turn:'abc'})")
  assert.equal(p.tones(), 1)
  p.run("hook('claude','proud','AfterAgent',{session:'another',turn:'abc'})")
  assert.equal(p.tones(), 2)
  await p.advance(2000)
  p.run("role='companion'; hook('gpt','happy','Stop')")
  assert.equal(p.tones(), 2)
  assert.deepEqual(p.errors, [])
})

test('启动重放、过期事件、异常、中断、子任务和摸头不提示，遮挡不漏掉任务结束', async () => {
  const p = await setup()
  p.run("hook('gpt','happy','Stop',{ts:(Date.now()-1000)/1000}); hook('gpt','oops','Stop'); hook('gpt','surprised','Stop'); hook('gpt','happy','SubagentStop'); show('happy',true)")
  await p.advance(8000)
  p.run("hook('gpt','happy','Stop',{ts:(Date.now()-7000)/1000}); hook('gpt','happy','Stop',{ts:NaN})")
  assert.equal(p.tones(), 0)
  p.run("setPageHidden(true); hook('current','happy','Stop',{ts:Date.now()/1000})")
  assert.equal(p.tones(), 1)
})

test('同一轮可多次等选择，无论先收到问题还是授权通知，等同一个回答只响一次', async () => {
  const p = await setup()
  p.run("const turn = {host:'gpt',session:'chat',turn:'one'}; hook('gpt','asking','PreToolUse',turn)")
  assert.equal(p.asks(), 1)
  await p.advance(1800)
  p.run("hook('gpt','asking','Notification',turn); hook('gpt','asking','PermissionRequest',turn)")
  assert.equal(p.asks(), 1)
  p.run("hook('gpt','thinking','PostToolUse',turn); hook('gpt','asking','PermissionRequest',turn)")
  assert.equal(p.asks(), 2)
  await p.advance(1300)
  p.run("hook('gpt','happy','Stop',turn); hook('claude','asking','BeforeTool'); hook('current','asking','Elicitation')")
  assert.equal(p.tones(), 1)
  assert.equal(p.asks(), 3)
  assert.deepEqual(p.errors, [])
})

test('并发会话里被覆盖的选择也能提醒，重读会话表、转发和补演已答完的动作不重复响', async () => {
  const p = await setup()
  p.run("hook('gpt','writing','PreToolUse',{session:'a'}); const map = sess(['a','writing'],['b','asking','PreToolUse']); setSessions('gpt',map)")
  assert.equal(p.asks(), 1)
  await p.advance(1300)
  p.run("setSessions('gpt',map); hook('gpt','asking','Notification',{session:'b'}); setSessions('gpt',sess(['b','asking','PostToolUse']))")
  assert.equal(p.asks(), 1)
  p.run("setSessions('gpt',sess(['b','asking','PreToolUse']))")
  assert.equal(p.asks(), 2)
  assert.deepEqual(p.errors, [])
})

test('异步选项立即返回后仍能补响，主状态与会话表按提问原始时间去重', async () => {
  const p = await setup()
  p.run(`const asked = Date.now()/1000
    hook('gpt','thinking','PostToolUse',{after:'asking',session:'x',asyncAskTs:asked})`)
  assert.equal(p.asks(), 1)
  await p.advance(1600)
  p.run("setSessions('gpt',{x:{pose:'writing',event:'PreToolUse',ts:Date.now()/1000,asyncAskTs:asked}})")
  assert.equal(p.asks(), 1)
  p.run("setSessions('gpt',{y:{pose:'writing',event:'PreToolUse',ts:Date.now()/1000,asyncAskTs:Date.now()/1000}})")
  assert.equal(p.asks(), 2)
})

test('启动旧问题、未来时间、非提问、切姿态、已答复与额外窗口都不发选择提示', async () => {
  const p = await setup()
  p.run("hook('gpt','asking','Notification',{ts:Date.now()/1000-1}); show('asking',true)")
  await p.advance(7000)
  p.run(`hook('gpt','asking','PreToolUse',{ts:Date.now()/1000-6})
    hook('gpt','asking','PreToolUse',{ts:Date.now()/1000+2})
    hook('gpt','asking','PostToolUse'); hook('gpt','running','PreToolUse')
    hook('gpt','thinking','PostToolUse',{after:'asking',afterTs:42})
    role='companion'; hook('claude','asking','Elicitation'); setSessions('claude',sess(['c','asking']))`)
  assert.equal(p.asks(), 0)
  assert.equal(p.tones(), 0)
})

test('丢掉的旧提问和过期异步时间都不占用紧接着的有效提示', async () => {
  const p = await setup()
  p.run(`hook('gpt','asking','Notification',{ts:Date.now()/1000-1})
    hook('claude','thinking','PostToolUse',{asyncAskTs:Date.now()/1000-2})`)
  assert.equal(p.asks(), 0)
  p.run("hook('gpt','asking','PermissionRequest')")
  assert.equal(p.asks(), 1)
})

test('三处声音独立保存，关着也能分档试听，未接入卡册的平台不显示抽卡开关', () => {
  const p = require('./settings_multi_pets_test.cjs').makePage()
  p.push({cardSounds:true, taskSound:false, askSound:false})
  const card = p.q('input[data-key=cardSounds]'), task = p.q('input[data-key=taskSound]')
  const ask = p.q('input[data-key=askSound]')
  assert.ok(card.checked && !task.checked && !ask.checked)
  assert.deepEqual(p.$('cardCue').options.map(o => o.value).sort(),
    Object.keys(make()).filter(id => !['ask', 'done'].includes(id)).sort())
  p.q('[data-action=previewTaskSound]').onclick()
  p.q('[data-action=previewAskSound]').onclick()
  p.$('cardCue').value = 'lr'
  p.q('[data-action=previewCardSound]').onclick()
  assert.deepEqual(p.posted.filter(m=>m.cmd==='action').map(m=>m.name), ['previewTaskSound','previewAskSound','previewCardSound'])
  assert.equal(p.posted.at(-1).cue, 'lr')
  assert.deepEqual(p.sets('taskSound'), [])
  assert.deepEqual(p.sets('askSound'), [])
  card.checked = false; card.onchange()
  task.checked = true; task.onchange()
  ask.checked = true; ask.onchange()
  assert.deepEqual(p.sets('askSound'), [true])
  assert.deepEqual(p.sets('taskSound'), [true])
  assert.deepEqual(p.sets('cardSounds'), [false])
  p.push({taskSound:true, askSound:false})
  assert.ok(card.closest('.item').classList.contains('hidden'))
  assert.equal(task.checked, true)
  assert.equal(ask.checked, false)
})
