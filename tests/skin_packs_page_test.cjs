// 皮肤按需下载的两个页面：桌宠页面（app/web/index.html，管下载队列）、设置页「角色」（app/web/settings.html，显示和发命令）。
//   node tests/skin_packs_page_test.cjs
'use strict'
const assert = require('node:assert')
const { makePage: petPage } = require('./page_harness.cjs')
const { makePage: settingsPage, click } = require('./settings_multi_pets_test.cjs')

const catalog = { tag: 'packs', skins: [{ id: 'a', skinOf: 'gpt', skinName: '群星', version: 'v1', file: 'a-v1.zip', size: 4350000, sha256: 'ff' }] }
const packs = { catalog, installed: {} }
const GPT = { id: 'gpt', name: 'GPT', outfit: '原版', images: { portrait: 'p.webp', idle: 'i.webp' } }
const base = { character: 'gpt', characters: [GPT], skinPacks: packs, skinRows: {} }
const cards = p => p.$('outfits').querySelectorAll('button')
const badge = p => cards(p)[1].querySelector('.dl').textContent
const row = (state, more = {}) => ({ ...base, skinRows: { a: { state, pct: null, error: null, ...more } } })

const cases = [
  ['桌宠页面：点了下载 → packGet；下完 → 换上；状态报给设置页', async () => {
    const e = petPage()
    e.run(`init({ characters: { gpt: { name: 'GPT', lines: {}, poses: { idle: ['i.webp'] } } } })`)
    e.run(`setSkinPacks(${JSON.stringify(packs)}); skinCommand({ get: 'a' })`)
    const msgs = () => e.shellMsgs.map(x => x.msg)
    assert.deepStrictEqual(msgs().find(m => m.packGet).packGet, { kind: 'skin', id: 'a', version: 'v1', tag: 'packs', parts: [{ file: 'a-v1.zip', size: 4350000, sha256: 'ff' }] })
    e.run(`packState({ kind: 'skin', id: 'a', state: 'downloading', pct: 42 })`)
    assert.equal(msgs().filter(m => m.skinRows).at(-1).skinRows.a.pct, 42)
    e.run(`packState({ kind: 'skin', id: 'a', state: 'done' })`)
    assert.deepStrictEqual(msgs().find(m => m.wear), { wear: { id: 'gpt', skin: 'a' } })
  }],
  ['桌宠页面：中途手动换了别的 → 下完不换；取消 → packCancel', async () => {
    const e = petPage()
    e.run(`setSkinPacks(${JSON.stringify(packs)}); skinCommand({ get: 'a' }); skinCommand({ manual: true }); packState({ kind: 'skin', id: 'a', state: 'done' })`)
    assert.ok(!e.shellMsgs.some(x => x.msg.wear))
    e.run(`skinCommand({ get: 'a' }); skinCommand({ cancel: 'a' })`)
    assert.deepStrictEqual(e.shellMsgs.at(-1).msg, { packCancel: { kind: 'skin', id: 'a' } })
  }],
  ['设置页：没有皮肤目录（Linux、旧外壳）和现在一样', () => {
    const p = settingsPage(); p.push({ ...base, skinPacks: null })
    assert.equal(cards(p).length, 1)
    assert.ok(p.$('outfits').classList.contains('hidden'))
    assert.equal(p.qa('.dl').length, 0)
  }],
  ['设置页：没下载的显示展示图和大小，点了下载、不换衣服', () => {
    const p = settingsPage(); p.push(base)
    assert.equal(cards(p).length, 2)
    const b = cards(p)[1]
    assert.ok(b.classList.contains('missing'))
    assert.equal(b.querySelector('img').src, 'skins/a/portrait-card.webp')
    assert.equal(badge(p), '4.4 MB')
    click(b)
    assert.deepStrictEqual(p.posted.at(-1), { cmd: 'skinGet', skin: 'a' })
    assert.ok(!p.posted.some(m => m.cmd === 'skin'))
  }],
  ['设置页：进度原地更新，不重建卡片；点一下取消', () => {
    const p = settingsPage(); p.push(base)
    const b = cards(p)[1]
    p.push(row('queued')); assert.equal(badge(p), '排队中')
    p.push(row('downloading', { pct: 42 })); assert.equal(badge(p), '42%')
    assert.strictEqual(cards(p)[1], b)
    assert.ok(b.classList.contains('busy'))
    click(b); assert.deepStrictEqual(p.posted.at(-1), { cmd: 'skinCancel', skin: 'a' })
  }],
  ['设置页：双击没下载的 = 下载，第二下不算取消', () => {
    const p = settingsPage(); p.push(base)
    const b = cards(p)[1]
    b.onclick({ detail: 1 }); p.push(row('downloading', { pct: 0 })); b.onclick({ detail: 2 })
    assert.deepStrictEqual(p.posted.filter(m => /^skin/.test(m.cmd)), [{ cmd: 'skinGet', skin: 'a' }])
  }],
  ['设置页：失败能重试，空间不够说清楚', () => {
    const p = settingsPage(); p.push(row('failed', { error: 'network' }))
    assert.equal(badge(p), '没下成，点这里重试')
    click(cards(p)[1]); assert.deepStrictEqual(p.posted.at(-1), { cmd: 'skinGet', skin: 'a' })
    p.push(row('failed', { error: 'space' })); assert.equal(badge(p), '硬盘空间不够')
  }],
  ['设置页：下好了就是普通衣服，点了换上', () => {
    const p = settingsPage(); p.push(base)
    p.push({ ...base, skinPacks: { catalog, installed: { a: 'v1' } }, characters: [{ ...GPT, skin: '', skins: [{ id: '', name: '原版', images: GPT.images }, { id: 'a', name: '群星', images: { portrait: 'a.webp' } }] }] })
    assert.ok(!cards(p)[1].classList.contains('missing') && !cards(p)[1].querySelector('.dl'))
    click(cards(p)[1]); assert.deepStrictEqual(p.posted.at(-1), { cmd: 'skin', id: 'gpt', skin: 'a' })
  }],
  ['设置页：峰谷换装里不列没下载的', () => {
    const p = settingsPage()
    const ds = { ...GPT, id: 'deepseek', skin: '', skins: [{ id: '', name: '女仆装' }, { id: 'have', name: '睡衣' }] }
    const cat = { tag: 'packs', skins: [{ ...catalog.skins[0], skinOf: 'deepseek' }] }
    p.push({ ...base, character: 'deepseek', characters: [ds], skinPacks: { catalog: cat, installed: {} } })
    assert.equal(cards(p).length, 3)
    const values = p.$('peakOutfits').querySelectorAll('option').map(o => o.value)
    assert.ok(values.includes('have') && !values.includes('a'), values.join())
  }],
  ['桌宠页面：skinCommand({ get: "*" }) 批量入队不抢换装，cancel: "*" 取消全部', async () => {
    const two = { tag: 'packs', skins: [catalog.skins[0], { ...catalog.skins[0], id: 'b', file: 'b-v1.zip' }] }
    const e = petPage()
    e.run(`setSkinPacks(${JSON.stringify({ catalog: two, installed: {} })}); skinCommand({ get: '*' })`)
    const gets = e.shellMsgs.filter(x => x.msg.packGet).map(x => x.msg.packGet.id)
    assert.deepStrictEqual(gets, ['a'])
    e.run(`packState({ kind: 'skin', id: 'a', state: 'done' }); packState({ kind: 'skin', id: 'b', state: 'done' })`)
    assert.ok(!e.shellMsgs.some(x => x.msg.wear))
    e.run(`skinCommand({ get: '*' }); skinCommand({ cancel: '*' })`)
    assert.ok(e.shellMsgs.some(x => x.msg.packCancel?.kind === 'skin' && x.msg.packCancel?.id === 'a'))
    e.run(`packState({ kind: 'skin', id: 'a', state: 'cancelled' })`)
    assert.deepStrictEqual(e.shellMsgs.filter(x => x.msg.skinRows).at(-1).msg, { skinRows: {} })
  }],
  ['设置页：一键下载全部皮肤显示、隐藏、进度与取消全部', () => {
    const p = settingsPage()
    p.push({ ...base, skinPacks: null })
    assert.ok(p.$('skinAllRow').classList.contains('hidden'))
    p.push(base)
    assert.ok(!p.$('skinAllRow').classList.contains('hidden'))
    assert.equal(p.$('skinAllBtn').textContent, '下载全部皮肤')
    assert.equal(p.$('skinAllNote').textContent, '还有 1 套未下载（约 4.4 MB）')
    click(p.$('skinAllBtn'))
    assert.deepStrictEqual(p.posted.at(-1), { cmd: 'skinGet', skin: '*' })
    p.push({ ...base, skinRows: { a: { state: 'downloading', pct: 30, error: null }, b: { state: 'queued', pct: null, error: null } } })
    assert.equal(p.$('skinAllBtn').textContent, '取消全部')
    assert.equal(p.$('skinAllNote').textContent, '正在下载（剩余 2 套）…')
    click(p.$('skinAllBtn'))
    assert.deepStrictEqual(p.posted.at(-1), { cmd: 'skinCancel', skin: '*' })
    p.push(row('failed', { error: 'space' }))
    assert.equal(p.$('skinAllNote').textContent, '硬盘空间不够，已暂停批量下载')
    assert.ok(p.$('skinAllNote').classList.contains('warn'))
    p.push({ ...base, skinPacks: { catalog, installed: { a: 'v1' } }, characters: [{ ...GPT, skin: '', skins: [{ id: '', name: '原版', images: GPT.images }, { id: 'a', name: '群星', images: { portrait: 'a.webp' } }] }] })
    assert.ok(p.$('skinAllRow').classList.contains('hidden'))
  }],
]

;(async () => {
  let failed = 0
  for (const [name, run] of cases) {
    try { await run(); console.log('ok  ', name) } catch (e) { failed++; console.log('FAIL', name, '—', e.message.split('\n')[0]) }
  }
  console.log(`${cases.length - failed}/${cases.length} 通过`)
  process.exit(failed ? 1 : 0)
})()
