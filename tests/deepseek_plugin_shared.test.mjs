// 桌面版和 dsh web 同时开着，写同一个状态目录，不能互相覆盖：node --test tests/deepseek_plugin_shared.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { keepOtherQuota, mergeSessions, withLock } from '../integrations/deepseek/dsh-plugin-crosspet/lib/shared.js'

const PLUGIN = new URL('../integrations/deepseek/dsh-plugin-crosspet/lib/index.js', import.meta.url).href
const read = (f) => { try { return JSON.parse(readFileSync(f, 'utf8')) } catch { return undefined } }
async function until(f, ok) {
  const deadline = Date.now() + 8000
  for (;;) {
    const v = read(f)
    if (ok(v)) return v
    if (Date.now() > deadline) assert.fail(`等不到 ${f}：${JSON.stringify(v)}`)
    await new Promise((r) => setTimeout(r, 15))
  }
}
/** 真的另起一个进程当 Harness；balance：余额，null = 没登录也没有 Key */
function harness(dir, id, balance) {
  const code = `
    import { apply } from ${JSON.stringify(PLUGIN)}
    globalThis.fetch = async () => ({ ok: true, json: async () => ({ is_available: true, balance_infos: [{ currency: 'CNY', total_balance: '${balance}' }] }) })
    const on = {}
    apply({ on(n, f) { (on[n] ||= []).push(f) }, inject() {}, effect(f) { f() }, logger: { warn() {} },
      credentials: { resolve: async () => (${balance === null} ? null : { value: 'sk-test' }) } },
      { stateDir: ${JSON.stringify(join(dir, 'state'))}, dataDir: ${JSON.stringify(dir)}, autostart: false, balanceGapMs: 1e9, balanceIntervalMs: 100 })
    const fire = (sid) => { for (const h of on['session/event']) h({ id: sid, header: {}, requestContext: () => ({ provider: 'deepseek-official', model: 'deepseek-chat' }) }, { type: 'turn/start', data: {} }) }
    for (let i = 0; i < 5; i++) { fire('${id}-' + i); await new Promise((r) => setTimeout(r, 210)) }
    setInterval(() => {}, 1000)`
  return spawn(process.execPath, ['--input-type=module', '-e', code], { stdio: ['ignore', 'ignore', 'inherit'] })
}

test('两个 Harness 同时干活：会话一条不少，没登录的不盖掉另一个的余额', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'crosspet-dsh-two-')), state = join(dir, 'state')
  const kids = [harness(dir, 'desktop', '12.34'), harness(dir, 'web', null)]
  try {
    const all = await until(join(state, 'deepseek-sessions.json'), (v) => Object.keys(v || {}).length === 10)
    assert.ok(all['desktop-0'] && all['web-4'])
    await until(join(state, 'deepseek-quota.json'), (v) => /12\.34/.test(v?.text || ''))
    for (let i = 0; i < 20; i++) {   // 之后没登录的那个一直在查，也不能盖掉
      assert.match(read(join(state, 'deepseek-quota.json')).text, /12\.34/)
      await new Promise((r) => setTimeout(r, 40))
    }
  } finally { await Promise.all(kids.map((k) => new Promise((r) => { k.on('exit', r); k.kill() }))) }
  // 登录的那个关掉以后，另一个照常说「请登录」
  const web = harness(dir, 'web', null)
  try { await until(join(state, 'deepseek-quota.json'), (v) => v?.missing === 'credentials') } finally { web.kill() }
})

test('会话表：别的程序记的留着，自己删的删掉，过期的清掉；文件没了用自己记得的补', () => {
  const now = 10000, s = (ts, client = 'deepseek') => ({ pose: 'thinking', ts, client })
  const merged = mergeSessions({ codex: s(now - 5, 'codex'), old: s(now - 700), moved: s(now - 9), junk: 'gpt-5' }, { mine: s(now), moved: null }, {}, now)
  assert.deepEqual(Object.keys(merged).sort(), ['codex', 'mine'])
  assert.deepEqual(Object.keys(mergeSessions(null, { b: s(now) }, { a: s(now - 1), b: s(now) }, now)).sort(), ['a', 'b'])
})

test('余额：只在另一个还开着、刚写过真余额时才让着它', () => {
  const real = { text: '余额 ¥5', low: false, pid: 7 }, none = { text: '余额：请登录', missing: 'credentials' }, me = { pid: 8, ageSec: 5, alive: () => true }
  assert.equal(keepOtherQuota(real, none, me), true)
  assert.equal(keepOtherQuota(real, { text: '', hidden: 'provider' }, me), true)
  assert.equal(keepOtherQuota(real, { text: '余额 ¥9' }, me), false)
  assert.equal(keepOtherQuota(real, none, { ...me, pid: 7 }), false)
  assert.equal(keepOtherQuota(real, none, { ...me, alive: () => false }), false)
  assert.equal(keepOtherQuota(real, none, { ...me, ageSec: 900 }), false)
  assert.equal(keepOtherQuota({ text: '余额 ¥5' }, none, me), false)   // 旧版插件写的，没有 pid
})

test('锁：上次没删掉的锁文件不会一直挡着；用完删掉', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'crosspet-dsh-lock-')), lock = join(dir, 'l')
  writeFileSync(lock, ''); const old = new Date(Date.now() - 60000); utimesSync(lock, old, old)
  assert.equal(await withLock(lock, async () => 1), 1)
  assert.equal(existsSync(lock), false)
  writeFileSync(lock, '')   // 别人正占着：等一会儿照做，不删别人的
  assert.equal(await withLock(lock, async () => 2, 50), 2)
  assert.equal(existsSync(lock), true)
})
