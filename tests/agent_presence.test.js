'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { makePage } = require('./page_harness.cjs')

function start() {
  const p = makePage()
  p.events = () => p.msgs().filter(m => 'agentStandby' in m).map(m => m.agentStandby)
  return p
}

test('默认关闭，初次上报，重复扫描不覆盖手动唤回，关闭开关立即退出待命', async () => {
  const p = start()
  p.run('setAgentPresence(false,false)')
  assert.deepEqual(p.events(), [])
  p.run('setAgentPresence(true,false); setAgentPresence(true,false)')
  assert.deepEqual(p.events(), [true])
  p.run('setAgentPresence(true,true); setAgentPresence(true,true)')
  assert.deepEqual(p.events(), [true,false])
  p.run('setAgentPresence(true,false)')
  await p.advance(500)
  p.run('setAgentPresence(true,true)')
  await p.advance(3000)
  assert.deepEqual(p.events(), [true,false])
  p.run('setAgentPresence(true,false)')
  await p.advance(3000)
  p.run('setAgentPresence(false,false)')
  assert.deepEqual(p.events(), [true,false,true,false])
  assert.deepEqual(p.errors, [])
})

test('桌面程序都关了，但 Hermes 还在工作，等最后一个会话结束才收起', async () => {
  const p = start()
  p.run(`setAgentPresence(true,true)
    setSessions('current',csess(['h','running','hermes']))
    setSessions('gpt',csess(['c','thinking','codex']))
    clientQuit('codex');setAgentPresence(true,false)`)
  await p.advance(6000)
  assert.deepEqual(p.events(), [false])
  p.run("setSessions('current',csess(['h','happy','hermes','Stop']))")
  await p.advance(3000)
  assert.deepEqual(p.events(), [false,true])
  assert.deepEqual(p.errors, [])
})

test('终端来消息即唤醒，丢了结束事件按原卡住期限收起', async () => {
  const p = start()
  p.run("setAgentPresence(true,false);setSessions('gpt',csess(['x','writing','hermes']))")
  assert.deepEqual(p.events(), [true,false])
  await p.advance(185000)
  assert.deepEqual(p.events(), [true,false,true])
  assert.deepEqual(p.errors, [])
})

test('没有会话号的命令行事件也能唤醒，关闭开关作废待执行的收起', async () => {
  const p = start()
  p.run(`setAgentPresence(true,false)
    hook('gpt','running','PreToolUse',{host:'hermes'})
    hook('gpt','happy','Stop',{host:'hermes'})
    setAgentPresence(false,false)`)
  await p.advance(5000)
  assert.deepEqual(p.events(), [true,false])
  assert.deepEqual(p.errors, [])
})

test('额外窗口不单独决定显隐', () => {
  const p = start()
  p.run("setRole('companion',{character:'gpt'}); setAgentPresence(true,false)")
  assert.deepEqual(p.events(), [])
})

test('接入补上会话号后，早先无编号的状态不再挡住收起', async () => {
  const p = start()
  p.run(`setAgentPresence(true,false)
    hook('gpt','thinking','PreToolUse',{host:'hermes'})
    hook('gpt','running','PreToolUse',{host:'hermes',session:'a'})
    setSessions('gpt',csess(['a','running','hermes']))
    setSessions('gpt',{})`)
  await p.advance(3000)
  assert.deepEqual(p.events(), [true,false,true])
  assert.deepEqual(p.errors, [])
})

test('最后一个桌面 AI 退出后收起，不能把同名命令行的工作一起清掉', async () => {
  const p = start()
  p.run(`setAgentPresence(true,true)
    hook('claude','running','PreToolUse',{host:'claude',client:'claude-desktop',session:''})
    hook('claude','thinking','PreToolUse',{host:'claude',client:'claude-cli',session:''})
    clientQuit('claude-desktop')
    setAgentPresence(true,false)`)
  await p.advance(3000)
  assert.deepEqual(p.events(), [false])
  p.run("hook('claude','happy','Stop',{host:'claude',client:'claude-cli',session:''})")
  await p.advance(2001)
  assert.deepEqual(p.events(), [false,true])
  assert.deepEqual(p.errors, [])
})

test('没有编号的事件后来有了会话，按客户端清理旧状态，最后一个会话结束即可收起', async () => {
  const p = start()
  p.run(`setAgentPresence(true,false)
    hook('gpt','running','PreToolUse',{host:'gpt',client:'codex',session:''})
    hook('gpt','running','PreToolUse',{host:'gpt',session:'a'})
    setSessions('gpt',csess(['a','running','codex']))
    setSessions('gpt',{})`)
  await p.advance(2001)
  assert.deepEqual(p.events(), [true,false,true])
  assert.deepEqual(p.errors, [])
})
