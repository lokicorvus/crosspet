// 云同步设置页与桌宠页钩子回归测试
//   node tests/cloud_sync_page_test.cjs
'use strict'
const assert = require('node:assert/strict')
const { makePage: petPage } = require('./page_harness.cjs')
const { makePage: settingsPage, click } = require('./settings_multi_pets_test.cjs')

const cases = [
  ['设置页：外壳没传 cloudSync 时整张卡片隐藏', () => {
    const p = settingsPage()
    p.push({ cloudSync: null })
    assert.ok(p.$('cloudSyncCard').classList.contains('hidden'))
  }],
  ['设置页：未连接时填写 Token/Gist 并点连接发 cloudSyncConnect', () => {
    const p = settingsPage()
    p.push({ cloudSync: { connected: false, syncSettings: true } })
    assert.ok(!p.$('cloudSyncCard').classList.contains('hidden'))
    assert.ok(!p.$('cloudSyncSetup').classList.contains('hidden'))
    assert.ok(p.$('cloudSyncConnected').classList.contains('hidden'))
    p.$('cloudSyncToken').value = 'ghp_test123'
    p.$('cloudSyncGistId').value = 'abc123'
    click(p.$('cloudSyncConnect'))
    assert.deepEqual(p.posted.at(-1), { cmd: 'cloudSyncConnect', token: 'ghp_test123', gistId: 'abc123', syncSettings: true })
  }],
  ['设置页：预览合并表渲染并可确认或取消', () => {
    const p = settingsPage()
    p.push({
      cloudSync: {
        connected: false,
        syncSettings: false,
        preview: {
          local: { rounds: 10, cardsUnique: 2, packsLeft: 3, dust: 500, friendPairs: 1 },
          remote: { rounds: 7, cardsUnique: 3, packsLeft: 2, dust: 80, friendPairs: 2 },
          merged: { rounds: 17, cardsUnique: 4, packsLeft: 5, dust: 580, friendPairs: 2 },
        },
      },
    })
    assert.ok(!p.$('cloudSyncPreview').classList.contains('hidden'))
    assert.equal(p.$('cloudSyncPreviewBody').children.length, 5)
    assert.ok(p.$('cloudSyncPreviewBody').textContent.includes('17'))
    click(p.$('cloudSyncConfirm'))
    assert.deepEqual(p.posted.at(-1), { cmd: 'cloudSyncConfirm', syncSettings: false })
    click(p.$('cloudSyncCancel'))
    assert.deepEqual(p.posted.at(-1), { cmd: 'cloudSyncCancelPreview' })
  }],
  ['设置页：已连接时支持立即同步、断开、切换偏好同步与错误展示', () => {
    const p = settingsPage()
    p.push({
      cloudSync: {
        connected: true,
        gistId: '12345678abcdef',
        lastSyncAt: 1700000000000,
        syncing: false,
        syncSettings: false,
        error: '网络超时',
      },
    })
    assert.ok(p.$('cloudSyncSetup').classList.contains('hidden'))
    assert.ok(!p.$('cloudSyncConnected').classList.contains('hidden'))
    assert.ok(p.$('cloudSyncMeta').textContent.includes('12345678'))
    assert.equal(p.$('cloudSyncNote').textContent, '网络超时')
    assert.ok(p.$('cloudSyncNote').classList.contains('warn'))
    click(p.$('cloudSyncNow'))
    assert.deepEqual(p.posted.at(-1), { cmd: 'cloudSyncNow' })
    click(p.$('cloudSyncDisconnect'))
    assert.deepEqual(p.posted.at(-1), { cmd: 'cloudSyncDisconnect' })
    p.$('cloudSyncSettingsToggle').checked = true
    p.$('cloudSyncSettingsToggle').onchange()
    assert.deepEqual(p.posted.at(-1), { cmd: 'cloudSyncSet', syncSettings: true })
  }],
  ['桌宠页面：computeCloudSync 与 applySyncedProgress 正常写回且不回发保存消息', () => {
    const e = petPage()
    e.run(`init({ characters: { gpt: { name: 'GPT', lines: {}, poses: { idle: ['i.webp'] } } } })`)
    const res = JSON.parse(e.run(`computeCloudSync({ local: { notebook: { v: 1, installedAt: 10, liveSince: 10, backfilled: false, chars: { gpt: { rounds: 2, minutes: 5, pats: 1 } } }, cards: null, friendship: { 'claude+gpt': { points: 10 } } }, remote: null, cursor: null, device: { id: 'd1', name: 'PC', platform: 'windows' }, syncSettings: false, nowMs: 100 })`))
    assert.equal(res.mergedLocal.notebook.chars.gpt.rounds, 2)
    e.shellMsgs.length = 0
    e.run(`applySyncedProgress(${JSON.stringify({ notebook: res.mergedLocal.notebook, friendship: res.mergedLocal.friendship })})`)
    assert.ok(!e.shellMsgs.some(x => x.msg.notebookStore || x.msg.friendshipStore))
  }],
]

let failed = 0
for (const [name, run] of cases) {
  try { run(); console.log('ok  ', name) }
  catch (e) { failed++; console.log('FAIL', name, '—', e.message.split('\n')[0]) }
}
console.log(`${cases.length - failed}/${cases.length} 通过`)
process.exit(failed ? 1 : 0)
