'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { makePage } = require('./page_harness.cjs')

async function setup() {
  const p = makePage()
  p.run(`
    function guest(host, hostSkin) {
      const steps = ['pop','pretend','caught','bye','escape']
      return { name:'visitor', caption:'visitor', egg:true, host, hostSkin,
        lines:Object.fromEntries(steps.map(k=>[k,[k]])),
        poses:Object.fromEntries(steps.map(k=>[k,['guest/'+k+'.png']])) }
    }
    const demo = {characters:{
      gpt:{name:'GPT',skin:'gpt-miracle',poses:{idle:['winter.webp']}},
      visitor:guest('gpt','gpt-miracle'), other:guest('gpt','gpt-astra'),
      base:guest('gpt',''), mismatch:guest('claude','gpt-miracle')
    }}
    init(demo)
  `)
  await p.advance(800)
  return p
}

test('彩蛋按主人和皮肤一起匹配，不借用其他衣服或原版访客', async () => {
  const p = await setup()
  for (const [skin, id] of [['gpt-miracle','visitor'],['gpt-astra','other'],['','base'],['unknown',undefined]]) {
    p.run("demo.characters.gpt.skin="+JSON.stringify(skin))
    assert.equal(p.run("eggFor('gpt')"),id)
  }
})

test('关闭随机彩蛋时摸头不会召唤，手动召唤仍可用', async () => {
  const p = await setup()
  p.run("setEggsEnabled(false); Math.random=()=>0; handleClick('pat')")
  assert.equal(p.run('!!egg'),false)
  assert.equal(p.run('playEgg(true)'),true)
})

test('设置单击开应用时也能点破访客，连续点击不打开 AI，离场后恢复', async () => {
  const p = await setup()
  assert.equal(p.run('playEgg(true)'),true)
  await p.advance(2700)
  assert.equal(p.state().pose,'pretend')
  p.run('appClick(110,178); appClick(110,178)')
  assert.equal(p.state().pose,'caught')
  assert.equal(p.msgs().filter(m=>m.openApp).length,0)
  await p.advance(2100)
  assert.equal(p.state().pose,'bye')
  await p.advance(2700)
  assert.equal(p.state().charId,'gpt')
  p.run('appClick(110,178)')
  assert.equal(p.msgs().filter(m=>m.openApp).length,1)
  assert.deepEqual(p.errors,[])
})

test('没人点只演 escape，切换皮肤后不会残留旧访客', async () => {
  const p = await setup()
  p.run('playEgg(true)')
  await p.advance(43000)
  assert.equal(p.state().pose,'escape')
  await p.advance(2800)
  assert.equal(p.state().charId,'gpt')
  p.run("playEgg(true)")
  await p.advance(3100)
  p.run("init({characters:{...demo.characters, gpt:{name:'GPT',skin:'gpt-astra',poses:{idle:['stars.webp']}}}});refreshLook('gpt')")
  await p.advance(800)
  assert.equal(p.state().charId,'gpt')
  assert.equal(p.run('!!egg'),false)
  assert.equal(p.run("eggFor('gpt')"),'other')
  assert.deepEqual(p.errors,[])
})

test('登场过渡时换装不冒出旧访客，离场过渡时切角色不会切回旧主人', async () => {
  const p = await setup()
  p.run("playEgg(true); init({ characters: {...demo.characters, gpt:{name:'GPT',skin:'gpt-astra',poses:{idle:['stars.webp']}} } })")
  await p.advance(900)
  assert.equal(p.run("eggFor('gpt')"), 'other')
  assert.equal(p.run("!!egg"), false)
  assert.equal(p.run('playEgg(true)'), true)
  await p.advance(2650)
  assert.equal(p.state().charId, 'other')
  p.run("endEgg(); manifest.characters.kimi={name:'Kimi',poses:{idle:['k.webp']}}; setCharacter('kimi',true)")
  await p.advance(800)
  assert.equal(p.state().charId,'kimi')
  assert.deepEqual(p.errors,[])
})
