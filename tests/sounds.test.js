'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { makePage } = require('./page_harness.cjs')
const { make } = require('../tools/make-sounds.js')

test('十个独立提示音可重建，PCM 格式、峰值、首尾及音长适合桌面播放', () => {
  const samples = make()
  assert.equal(Object.keys(samples).length, 10)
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

test('两处声音独立保存，关着也能试听，未接入卡册的平台不显示抽卡开关', () => {
  const p = require('./settings_multi_pets_test.cjs').makePage()
  p.push({cardSounds:true, taskSound:false})
  const card = p.q('input[data-key=cardSounds]'), task = p.q('input[data-key=taskSound]')
  assert.ok(card.checked && !task.checked)
  p.q('[data-action=previewTaskSound]').onclick()
  p.q('[data-action=previewCardSound]').onclick()
  assert.deepEqual(p.posted.filter(m=>m.cmd==='action').map(m=>m.name), ['previewTaskSound','previewCardSound'])
  assert.deepEqual(p.sets('taskSound'), [])
  card.checked = false; card.onchange()
  task.checked = true; task.onchange()
  assert.deepEqual(p.sets('taskSound'), [true])
  assert.deepEqual(p.sets('cardSounds'), [false])
  p.push({taskSound:true})
  assert.ok(card.closest('.item').classList.contains('hidden'))
  assert.equal(task.checked, true)
})
