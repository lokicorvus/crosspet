// DeepSeek Harness 插件按模型选角色：node --test tests/deepseek_character_for.test.mjs
// 每条会话事件看一眼请求路由，把对应角色写进 <状态目录>/deepseek-host.json；桌宠切到 Harness 窗口时按它换角色
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply } from '../integrations/deepseek/dsh-plugin-crosspet/lib/index.js'

async function hostCharacterFor(provider, model, config = {}) {
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ is_available: false, balance_infos: [] }) })
  const stateDir = mkdtempSync(join(tmpdir(), 'crosspet-dsh-char-'))
  const handlers = {}, effects = []
  const ctx = { on(n, f) { (handlers[n] ||= []).push(f) }, inject() { throw new Error('none') }, effect(f) { effects.push(f) },
    logger: { warn() {} }, credentials: { resolve: async () => ({ value: 'sk-test' }) } }
  apply(ctx, { stateDir, dataDir: stateDir, autostart: false, ...config })   // dataDir：事件记录也写进临时目录，别写到真实的数据目录
  for (const h of handlers['session/event'] || []) h({ requestContext: () => ({ provider, model }) }, {})
  // 电脑忙时 50 毫秒不一定写得出来：等文件出现，再留一点时间给后面的写入
  for (let i = 0; i < 60 && !existsSync(join(stateDir, 'deepseek-host.json')); i++) await new Promise((r) => setTimeout(r, 50))
  await new Promise((r) => setTimeout(r, 50))
  effects.map((f) => f()).forEach((s) => typeof s === 'function' && s())
  return JSON.parse(readFileSync(join(stateDir, 'deepseek-host.json'), 'utf8')).character
}

test('千问：模型名或服务商名认出来都换成 qwen', async () => {
  for (const [provider, model] of [['', 'qwen3.8-max'], ['', 'Qwen3-Coder'], ['dashscope', 'qwen-plus'], ['bailian', 'qwen-max'], ['tongyi', 'qwen-turbo']]) {
    assert.equal(await hostCharacterFor(provider, model), 'qwen', `${provider}/${model}`)
  }
})
test('别家的模型照旧映射，不受千问那条影响', async () => {
  assert.equal(await hostCharacterFor('deepseek', 'deepseek-chat'), 'deepseek')
  assert.equal(await hostCharacterFor('zhipu', 'glm-4.6'), 'glm')
  assert.equal(await hostCharacterFor('anthropic', 'claude-sonnet-4'), 'claude')
  assert.equal(await hostCharacterFor('', 'gpt-5'), 'gpt')
})
test('Grok：模型名或服务商名（xai / x-ai）认出来换成 grok', async () => {
  for (const [provider, model] of [['', 'grok-4.7'], ['openrouter', 'x-ai/grok-code-fast-2'], ['xai', 'grok-4-fast']]) {
    assert.equal(await hostCharacterFor(provider, model), 'grok', `${provider}/${model}`)
  }
})
test('Kimi：模型名或服务商名（moonshot）认出来换成 kimi', async () => {
  for (const [provider, model] of [['', 'kimi-k2.6'], ['moonshot', 'moonshot-v1-128k'], ['openrouter', 'moonshotai/kimi-k2']]) {
    assert.equal(await hostCharacterFor(provider, model), 'kimi', `${provider}/${model}`)
  }
})
test('豆包：模型名里带 doubao 认出来换成 doubao', async () => {
  for (const [provider, model] of [['', 'doubao-seed-1-6-250615'], ['volcengine', 'doubao-1.5-pro-32k'], ['doubao', 'ep-20260101-abcde']]) {
    assert.equal(await hostCharacterFor(provider, model), 'doubao', `${provider}/${model}`)
  }
})
test('MiniMax：模型名里带 minimax 或老模型 abab 换成 minimax', async () => {
  for (const [provider, model] of [['', 'MiniMax-M2.5'], ['openrouter', 'minimax/minimax-m2'], ['minimax', 'abab6.5s-chat']]) {
    assert.equal(await hostCharacterFor(provider, model), 'minimax', `${provider}/${model}`)
  }
})
test('混元：hy 加数字也算，别的词里带 hy 的不算', async () => {
  for (const [provider, model] of [['', 'hy4.1-flash'], ['tencent', 'Hy3'], ['openrouter', 'tencent/hy3-preview'], ['', 'hunyuan-t1']]) {
    assert.equal(await hostCharacterFor(provider, model), 'hunyuan', `${provider}/${model}`)
  }
  assert.equal(await hostCharacterFor('some-gateway', 'why3-large'), 'deepseek')
})
test('认不出的还是由 DeepSeek 自己来演', async () => {
  assert.equal(await hostCharacterFor('some-gateway', 'mystery-model-1'), 'deepseek')
})
test('配置里的 characters 覆盖优先于内置判断', async () => {
  assert.equal(await hostCharacterFor('dashscope', 'qwen3.8-max', { characters: { dashscope: 'gpt' } }), 'gpt')
})
test('用户在 model-characters.json 里指定的先算；插件配置里的 characters 更优先；角色没装就照内置规则', async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'crosspet-dsh-mine-'))
  mkdirSync(join(dataDir, 'characters/grok'), { recursive: true })
  writeFileSync(join(dataDir, 'characters/grok/character.json'), '{}')
  writeFileSync(join(dataDir, 'model-characters.json'), '{"My-Route": "grok", "glm": "nobody"}')
  assert.equal(await hostCharacterFor('my-route', 'x1', { dataDir }), 'grok')
  assert.equal(await hostCharacterFor('', 'glm-4.6', { dataDir }), 'glm')
  for (const bad of ['["grok"]', '{"glm":"grok/"}', '{"glm":"GROK"}', '{', '['.repeat(5000)]) {
    writeFileSync(join(dataDir, 'model-characters.json'), bad)
    assert.equal(await hostCharacterFor('', 'glm-4.0', { dataDir }), 'glm', bad.slice(0, 30))
  }
  writeFileSync(join(dataDir, 'model-characters.json'), '{"5": "nobody", "My-Route": "grok"}')
  assert.equal(await hostCharacterFor('my-route', 'x1', { dataDir, characters: { 'my-route': 'gpt' } }), 'gpt')
})
