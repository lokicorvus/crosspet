// DeepSeek Harness Web 端适配测试：零硬编码端口解析、凭据脱敏、焦点探针、多实例聚合与非 loopback 禁探针。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { apply } from '../integrations/deepseek/dsh-plugin-crosspet/lib/index.js'
import {
  FOCUS_PATH,
  buildFocusScript,
  focusEndpoint,
  isLoopbackHost,
  mergeFocusState,
  resolveWebUrl,
  sanitizeHttpUrl,
  sanitizeLoopbackClientUrl,
} from '../integrations/deepseek/dsh-plugin-crosspet/lib/web.js'

test('isLoopbackHost 识别常见本机回环并拒绝外部地址', () => {
  for (const ok of ['127.0.0.1', '127.0.1.9', 'localhost', 'foo.localhost', '::1', '[::1]', '::ffff:127.0.0.1']) {
    assert.equal(isLoopbackHost(ok), true, ok)
  }
  for (const bad of ['', '0.0.0.0', '10.0.0.7', '192.168.1.10', 'example.com', 'evil-localhost.com']) {
    assert.equal(isLoopbackHost(bad), false, bad)
  }
})

test('sanitizeHttpUrl 剥离 query/hash 并拒绝非 http(s) 与 userinfo', () => {
  assert.equal(sanitizeHttpUrl('http://127.0.0.1:8877/ui/?token=secret#frag'), 'http://127.0.0.1:8877/ui/')
  assert.equal(sanitizeHttpUrl('https://app.example:8443'), 'https://app.example:8443/')
  assert.equal(sanitizeHttpUrl('http://user:pass@127.0.0.1:8877/'), '')
  assert.equal(sanitizeHttpUrl('javascript:alert(1)'), '')
  assert.equal(sanitizeHttpUrl('file:///C:/Windows/win.ini'), '')
})

test('resolveWebUrl 与 focusEndpoint 按优先级动态适配任意端口和子路径', () => {
  assert.equal(
    resolveWebUrl({ configUrl: 'http://127.0.0.1:8877/?token=x', advertisedUrl: 'http://127.0.0.1:3080/', origin: 'http://127.0.0.1:9999' }),
    'http://127.0.0.1:8877/',
  )
  assert.equal(
    resolveWebUrl({ advertisedUrl: 'https://app.example/ui/?k=1', origin: 'http://127.0.0.1:3080' }),
    'https://app.example/ui/',
  )
  assert.equal(resolveWebUrl({ origin: 'http://127.0.0.1:54321' }), 'http://127.0.0.1:54321/')
  assert.equal(focusEndpoint('http://127.0.0.1:8877/'), FOCUS_PATH)
  assert.equal(focusEndpoint('https://app.example/ui/'), '/ui' + FOCUS_PATH)
})

test('sanitizeLoopbackClientUrl 仅接收回环并保留子路径', () => {
  assert.equal(sanitizeLoopbackClientUrl('http://127.0.0.1:8877', '/panel?token=abc'), 'http://127.0.0.1:8877/panel')
  assert.equal(sanitizeLoopbackClientUrl('http://127.0.0.1:8877/panel'), 'http://127.0.0.1:8877/panel')
  assert.equal(sanitizeLoopbackClientUrl('https://evil.example', '/'), '')
})

test('mergeFocusState 保留同机多端口实例并优先选中新鲜聚焦的实例', () => {
  const now = 1000
  let s = mergeFocusState(null, 101, { url: 'http://127.0.0.1:3080/', port: 3080, focused: true, ts: now - 5 }, now)
  s = mergeFocusState(s, 202, { url: 'http://127.0.0.1:8877/', clientUrl: 'http://127.0.0.1:8877/ui', port: 8877, focused: false, ts: now }, now)
  assert.equal(s.pid, 101)
  assert.equal(s.focused, true)
  assert.equal(s.instances['202'].clientUrl, 'http://127.0.0.1:8877/ui')
  // 202 拿到焦点后切换过去，101 仍保留
  s = mergeFocusState(s, 202, { url: 'http://127.0.0.1:8877/', port: 8877, focused: true, ts: now + 1 }, now + 1)
  assert.equal(s.pid, 202)
  assert.equal(s.url, 'http://127.0.0.1:8877/')
  assert.ok(s.instances['101'])
  // 101 退出后移除
  s = mergeFocusState(s, 101, null, now + 2)
  assert.equal(s.instances['101'], undefined)
  assert.equal(s.pid, 202)
})

test('buildFocusScript 不含闭合 script 标签、使用给定端点且 blur 延迟复核以防 iframe 误失焦', () => {
  const js = buildFocusScript('/ui/__crosspet/focus')
  assert.ok(!js.includes('</script'))
  assert.ok(js.includes('"/ui/__crosspet/focus"'))
  assert.ok(js.includes('setTimeout(sync, 0)'))
})

function webHarness({ host = '127.0.0.1', port = 8877, advertisedUrl, profile = 'web', config = {}, savedHost, deferWebApp = false } = {}) {
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ is_available: false, balance_infos: [] }) })
  const dataDir = mkdtempSync(join(tmpdir(), 'crosspet-dsh-web-'))
  const stateDir = join(dataDir, 'state')
  mkdirSync(stateDir, { recursive: true })
  if (savedHost) writeFileSync(join(stateDir, 'deepseek-host.json'), JSON.stringify(savedHost))
  const routes = new Map()
  const injectHandlers = []
  const cleanups = []
  let webAppCb = null
  const webServer = {
    host,
    port,
    protocol: 'http:',
    getOrigin: () => `http://${host}:${port}`,
    register(route) { routes.set(route.path, route); return () => routes.delete(route.path) },
  }
  const webApp = { getAdvertisedUrl: () => advertisedUrl ?? `http://${host}:${port}/?token=should-not-leak` }
  const sub = {
    webServer,
    webApp,
    on(ev, fn) { if (ev === 'webserver/index-inject') injectHandlers.push(fn); return () => {} },
    effect(fn) { const c = fn(); if (typeof c === 'function') cleanups.push(c) },
  }
  const ctx = {
    get: (k) => (k === 'profileContext' ? { name: profile } : undefined),
    on() {},
    effect() {},
    inject(deps, cb) {
      if (deps.includes('webServer')) return cb(sub)
      if (deps.includes('webApp')) {
        if (deferWebApp) { webAppCb = cb; return }
        return cb(sub)
      }
      throw new Error('none')
    },
    logger: { warn() {} },
    credentials: { resolve: async () => ({ value: '' }) },
  }
  apply(ctx, { stateDir, dataDir, autostart: false, balanceIntervalMs: 0, balanceGapMs: 1e9, ...config })
  const read = (f) => { try { return JSON.parse(readFileSync(join(stateDir, f), 'utf8')) } catch { return undefined } }
  const until = async (f, ok) => {
    const deadline = Date.now() + 5000
    for (;;) {
      const v = read(f)
      if (ok(v)) return v
      if (Date.now() > deadline) assert.fail(`等待超时 ${f}: ${JSON.stringify(v)}`)
      await new Promise((r) => setTimeout(r, 15))
    }
  }
  async function postFocus(body, method = 'POST', headers = {}) {
    const route = routes.get(FOCUS_PATH)
    assert.ok(route, 'focus route registered')
    assert.equal(route.auth, 'required')
    const req = body instanceof Readable ? body : Readable.from(body === undefined ? [] : [typeof body === 'string' ? Buffer.from(body) : body])
    req.method = method
    req.headers = { 'content-type': 'application/json', host: `${host}:${port}`, origin: `http://${host}:${port}`, ...headers }
    const res = Object.assign(new EventEmitter(), { statusCode: 200, writableEnded: false, destroyed: false, end() { this.writableEnded = true; this.ended = true } })
    await route.handler(req, res)
    return res
  }
  const mountWebApp = () => { if (webAppCb) webAppCb(sub) }
  return { routes, injectHandlers, cleanups, until, read, postFocus, mountWebApp }
}

test('Web 模式写入动态端口且剥离 token，并保留既有模型路由与支持焦点上报/清理', async () => {
  const h = webHarness({
    port: 8877,
    savedHost: { character: 'qwen', provider: 'qwen-token-plan', model: 'Qwen4-Max' },
  })
  const host = await h.until('deepseek-host.json', (v) => v?.surface === 'web' && v?.port === 8877)
  assert.equal(host.url, 'http://127.0.0.1:8877/')
  assert.equal(host.character, 'qwen')
  assert.equal(host.provider, 'qwen-token-plan')
  assert.equal(host.profile, 'web')
  assert.ok(!JSON.stringify(host).includes('should-not-leak'))

  // index-inject 注入脚本文本
  const table = []
  for (const fn of h.injectHandlers) fn(table)
  assert.equal(table.length, 1)
  assert.equal(table[0].kind, 'script')
  assert.equal(table[0].placement, 'body')

  // 两个 tab 聚焦/失焦互不误伤
  assert.equal((await h.postFocus(JSON.stringify({ tabId: 't1', focused: true, title: 'DeepSeek Harness', origin: 'http://127.0.0.1:9988', pathname: '/?token=x' }))).statusCode, 204)
  assert.equal((await h.postFocus(JSON.stringify({ tabId: 't2', focused: true, title: 'DeepSeek Harness', origin: 'http://127.0.0.1:9988', pathname: '/' }))).statusCode, 204)
  assert.equal((await h.postFocus(JSON.stringify({ tabId: 't1', focused: false }))).statusCode, 204)
  const focus1 = await h.until('deepseek-web-focus.json', (v) => v?.focused === true && v?.clientUrl === 'http://127.0.0.1:9988/')
  assert.equal(focus1.pid, process.pid)

  // 非 POST / 跨站 Origin / 非 JSON / 多字节超限 / 断流被安全拦截
  assert.equal((await h.postFocus('', 'GET')).statusCode, 405)
  assert.equal((await h.postFocus('{}', 'POST', { origin: 'https://evil.example' })).statusCode, 403)
  assert.equal((await h.postFocus('{}', 'POST', { 'content-type': 'text/plain' })).statusCode, 415)
  assert.equal((await h.postFocus('x'.repeat(5000))).statusCode, 413)
  assert.equal((await h.postFocus('中'.repeat(1500))).statusCode, 413)   // 4500 UTF-8 字节 > 4096
  const broken = new Readable({ read() { this.destroy(new Error('aborted')) } })
  assert.equal((await h.postFocus(broken)).statusCode, 400)
  assert.ok(host.startedAt > 0)
  assert.ok(focus1.startedAt > 0)

  // 所有 tab 失焦
  assert.equal((await h.postFocus(JSON.stringify({ tabId: 't2', focused: false }))).statusCode, 204)
  await h.until('deepseek-web-focus.json', (v) => v?.focused === false)

  // 插件卸载后从 instances 清除自身 pid
  for (const c of h.cleanups) c()
  const after = await h.until('deepseek-web-focus.json', (v) => v && !v.instances?.[String(process.pid)])
  assert.equal(after.focused, false)
})

test('非 loopback 监听默认禁用焦点探针', async () => {
  const h = webHarness({ host: '10.0.0.7', port: 8877 })
  await h.until('deepseek-host.json', (v) => v?.surface === 'web')
  assert.equal(h.routes.has(FOCUS_PATH), false)
  assert.equal(h.injectHandlers.length, 0)
})

test('webApp 延迟挂载或重载时不会把已聚焦的标签页覆盖回 false', async () => {
  const h = webHarness({ port: 3080, advertisedUrl: 'http://127.0.0.1:8877/', deferWebApp: true })
  await h.until('deepseek-host.json', (v) => v?.port === 3080)
  assert.equal((await h.postFocus(JSON.stringify({ tabId: 'live-1', focused: true, title: 'DeepSeek Harness', origin: 'http://127.0.0.1:8877' }))).statusCode, 204)
  await h.until('deepseek-web-focus.json', (v) => v?.focused === true)
  h.mountWebApp()
  const updated = await h.until('deepseek-web-focus.json', (v) => v?.url === 'http://127.0.0.1:8877/')
  assert.equal(updated.focused, true)
})

test('标签页失焦时保留最新对话标题且探针脚本监听 title 变化', async () => {
  const h = webHarness({ port: 3080 })
  await h.until('deepseek-host.json', (v) => v?.port === 3080)
  assert.equal((await h.postFocus(JSON.stringify({ tabId: 'chat-1', focused: true, title: 'DeepSeek Harness', origin: 'http://127.0.0.1:3080' }))).statusCode, 204)
  await h.until('deepseek-web-focus.json', (v) => v?.focused === true && v?.title === 'DeepSeek Harness')
  // 对话中标题刚变化便失焦：应同步保留最新标题便于宿主精确切回已有标签页
  assert.equal((await h.postFocus(JSON.stringify({ tabId: 'chat-1', focused: false, title: '项目代码审计 — DeepSeek Harness', origin: 'http://127.0.0.1:3080' }))).statusCode, 204)
  const blurred = await h.until('deepseek-web-focus.json', (v) => v?.focused === false && v?.title === '项目代码审计 — DeepSeek Harness')
  assert.equal(blurred.title, '项目代码审计 — DeepSeek Harness')
  const script = buildFocusScript('/__crosspet/focus')
  assert.match(script, /MutationObserver/)
})
