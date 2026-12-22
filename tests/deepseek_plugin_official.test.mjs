// DeepSeek 余额只在官方服务商时显示；officialProviders 可以把只做转发的网关也算上（#55）：
// node --test tests/deepseek_plugin_official.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply } from '../integrations/deepseek/dsh-plugin-crosspet/lib/index.js'

// 上次走的服务商记在 deepseek-host.json（Harness 重新打开、还没发消息时按它算），启动查一次余额后读写出来的余额文件
async function quotaWith(provider, config = {}) {
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ is_available: true, balance_infos: [{ currency: 'CNY', total_balance: '3.00' }] }) })
  const effects = []
  const ctx = { on() {}, inject() { throw new Error('none') }, effect(f) { effects.push(f) }, logger: { warn() {} },
    credentials: { resolve: async () => ({ value: 'sk-test' }) } }
  const tmp = mkdtempSync(join(tmpdir(), 'crosspet-dsh-'))
  writeFileSync(join(tmp, 'deepseek-host.json'), JSON.stringify({ character: 'deepseek', provider, model: 'deepseek/deepseek-flash' }))
  apply(ctx, { stateDir: tmp, dataDir: tmp, autostart: false, balanceIntervalMs: 0, ...config })
  const stops = effects.map((f) => f())
  await new Promise((r) => setTimeout(r, 100))
  stops.forEach((s) => typeof s === 'function' && s())
  return JSON.parse(readFileSync(join(tmp, 'deepseek-quota.json'), 'utf8'))
}

test('官方服务商：照常显示余额，余额低就喊饿', async () => {
  const q = await quotaWith('deepseek-account')
  assert.match(q.text, /3\.00/)
  assert.equal(q.low, true)
})

test('别家的服务商（自定义网关）：不显示，文件里写明是按服务商藏的', async () => {
  assert.deepEqual(await quotaWith('magpie'), { text: '', low: false, hidden: 'provider', provider: 'magpie', pid: process.pid })
})

test('officialProviders 里写了的网关：当官方的显示', async () => {
  const q = await quotaWith('magpie', { officialProviders: ['magpie', 'magpie-responses'] })
  assert.match(q.text, /3\.00/)
  assert.equal(q.low, true)
  assert.equal(q.hidden, undefined)
})

test('officialProviders 写错（不是数组、里面有空的）：不出错，还按原来的规矩', async () => {
  assert.equal((await quotaWith('magpie', { officialProviders: 'magpie' })).hidden, 'provider')
  assert.equal((await quotaWith('magpie', { officialProviders: ['', null, 'other'] })).hidden, 'provider')
})
