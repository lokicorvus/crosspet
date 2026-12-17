import assert from "node:assert/strict"
import { existsSync } from "node:fs"
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { homedir, tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import test from "node:test"
import registerPiExtension from "../integrations/pi/crosspet.ts"

const allowedFields = new Set(["hook_event_name", "session_id", "model", "provider", "tool_name", "trigger"])

function resolveTestPython() {
  if (process.env.CROSSPET_TEST_PYTHON) return process.env.CROSSPET_TEST_PYTHON
  if (process.platform === "win32") {
    const local = process.env.LOCALAPPDATA || join(homedir(), "AppData", "Local")
    const bundled = join(local, "Programs", "CrossPet", "python", "python.exe")
    if (existsSync(bundled)) return bundled
    return "python"
  }
  return "python3"
}

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "crosspet-pi-"))
  const capture = join(root, "events.jsonl")
  const hook = join(root, "capture.cjs")
  await writeFile(hook, `
    const fs = require("node:fs")
    let input = ""
    process.stdin.on("data", chunk => { input += chunk })
    process.stdin.on("end", () => {
      fs.appendFileSync(process.env.CAPTURE_FILE, JSON.stringify({ args: process.argv.slice(2), event: JSON.parse(input) }) + "\\n")
    })
  `)
  const saved = {}
  for (const key of ["CROSSPET_DATA_DIR", "CROSSPET_PYTHON", "CROSSPET_HOOK", "CAPTURE_FILE"]) {
    saved[key] = process.env[key]
  }
  Object.assign(process.env, {
    CROSSPET_DATA_DIR: root,
    CROSSPET_PYTHON: process.execPath,
    CROSSPET_HOOK: hook,
    CAPTURE_FILE: capture,
  })
  t.after(async () => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
    await rm(root, { recursive: true, force: true })
  })
  return {
    async events() {
      const text = await readFile(capture, "utf8").catch(() => "")
      return text.trim().split("\n").filter(Boolean).map(line => JSON.parse(line))
    },
  }
}

async function waitFor(check, timeout = 4000) {
  const end = Date.now() + timeout
  while (Date.now() < end) {
    if (await check()) return
    await new Promise(resolve => setTimeout(resolve, 20))
  }
  assert.fail("等待 Pi 事件转发超时")
}

function assertMetadataOnly(events) {
  assert.equal(events.length > 0, true)
  for (const { args, event } of events) {
    assert.deepEqual(args, ["pi"])
    for (const key of Object.keys(event)) assert.equal(allowedFields.has(key), true, key)
  }
}

function fakePiHost() {
  const handlers = new Map()
  const pi = {
    on(name, fn) {
      if (!handlers.has(name)) handlers.set(name, [])
      handlers.get(name).push(fn)
    },
  }
  const emit = (name, event, ctx) => Promise.all((handlers.get(name) || []).map(fn => fn(event, ctx)))
  const makeCtx = (sid, model) => ({
    model,
    sessionManager: { getSessionId: () => sid },
  })
  return { pi, emit, makeCtx }
}

test("Pi 覆盖会话、换模型、工具、提问、压缩、完成与退出事件，不传敏感内容", async (t) => {
  const f = await fixture(t)
  const host = fakePiHost()
  registerPiExtension(host.pi)

  const gpt = { provider: "openai", id: "gpt-5.4" }
  const claude = { provider: "anthropic", id: "claude-sonnet-5" }
  const ctx = host.makeCtx("pi-s1", gpt)

  host.emit("session_start", {}, ctx)
  host.emit("model_select", { model: claude }, host.makeCtx("pi-s1", claude))
  const claudeCtx = host.makeCtx("pi-s1", claude)
  host.emit("before_agent_start", { prompt: "private prompt" }, claudeCtx)
  host.emit("turn_start", {}, claudeCtx)
  host.emit("tool_execution_start", { toolName: "find", args: { path: "/private/secret" } }, claudeCtx)
  host.emit("tool_execution_end", { toolName: "find", isError: false, result: "private output" }, claudeCtx)
  // 工具跑完后紧跟的同模型 turn_start 不重复发 BeforeModel
  host.emit("turn_start", {}, claudeCtx)
  host.emit("ui_prompt_start", { question: "private question" }, claudeCtx)
  host.emit("ui_prompt_end", { answer: "private answer" }, claudeCtx)
  host.emit("session_before_compact", {}, claudeCtx)
  host.emit("session_compact", { reason: "threshold", summary: "private summary" }, claudeCtx)
  host.emit("agent_end", {}, claudeCtx)
  host.emit("agent_settled", { aborted: false }, claudeCtx)

  await waitFor(async () => (await f.events()).length >= 10)
  await host.emit("session_shutdown", { reason: "quit" }, claudeCtx)
  const events = await f.events()
  assertMetadataOnly(events)
  assert.deepEqual(events.map(x => x.event.hook_event_name), [
    "SessionStart", "ModelChanged", "UserPromptSubmit", "BeforeModel",
    "PreToolUse", "PostToolUse", "PermissionRequest", "PermissionResult",
    "PreCompact", "PostCompact", "Stop", "SessionEnd",
  ])
  assert.equal(events[0].event.model, "openai/gpt-5.4")
  assert.equal(events[1].event.model, "anthropic/claude-sonnet-5")
  assert.equal(events[0].event.provider, "openai")
  assert.equal(events.slice(1).every(({ event }) => event.provider === "anthropic"), true)
  assert.equal(events[4].event.tool_name, "find")
  assert.equal(events[9].event.trigger, "auto")
  assert.equal(JSON.stringify(events).includes("private"), false)
})

test("Pi 区分工具报错、模型出错与用户中断", async (t) => {
  const f = await fixture(t)
  const host = fakePiHost()
  registerPiExtension(host.pi)

  const ctx = host.makeCtx("pi-err", { provider: "deepseek", id: "deepseek-chat" })
  host.emit("before_agent_start", {}, ctx)
  host.emit("tool_execution_end", { toolName: "bash", isError: true, error: "private stderr" }, ctx)
  host.emit("message_end", { message: { role: "assistant", stopReason: "error", errorMessage: "private token" } }, ctx)
  host.emit("agent_settled", { aborted: false }, ctx)

  host.emit("before_agent_start", {}, ctx)
  host.emit("agent_end", {}, ctx)
  host.emit("agent_settled", { aborted: true }, ctx)
  host.emit("agent_settled", { aborted: true }, ctx)

  await host.emit("session_shutdown", { reason: "reload" }, ctx)
  const events = await f.events()
  assertMetadataOnly(events)
  assert.deepEqual(events.map(x => x.event.hook_event_name), [
    "UserPromptSubmit", "PostToolUseFailure", "StopFailure", "UserPromptSubmit", "Interrupt",
  ])
  assert.equal(JSON.stringify(events).includes("private"), false)
})

test("Pi 自动重试只结算一次，手动压缩和切换会话各自收尾", async (t) => {
  const f = await fixture(t)
  const host = fakePiHost()
  registerPiExtension(host.pi)
  const ctx = host.makeCtx("pi-retry", { id: "gpt-5.4" })
  host.emit("turn_start", {}, ctx)
  host.emit("message_end", { message: { role: "assistant", stopReason: "error" } }, ctx)
  host.emit("agent_end", {}, ctx)
  host.emit("turn_start", {}, ctx)
  host.emit("message_end", { message: { role: "assistant", stopReason: "stop" } }, ctx)
  host.emit("agent_settled", { aborted: false }, ctx)
  host.emit("session_compact", { reason: "manual" }, ctx)
  host.emit("session_compact_failed", { reason: "manual", aborted: true }, ctx)
  await host.emit("session_shutdown", { reason: "new" }, ctx)
  const events = await f.events()
  assert.deepEqual(events.map(x => x.event.hook_event_name), [
    "BeforeModel", "Stop", "PostCompact", "Interrupt", "SessionEnd",
  ])
  assert.equal(events[2].event.trigger, "manual")
})

test("Pi 同一模型只换服务商时保留新路由，不传模型配置", async (t) => {
  const f = await fixture(t)
  const host = fakePiHost()
  registerPiExtension(host.pi)
  const model = { provider: "relay", id: "gpt-5.4", headers: { token: "private" } }
  const ctx = host.makeCtx("switch", model)
  const next = { ...model, provider: "relay-compat" }
  host.emit("turn_start", {}, ctx)
  host.emit("model_select", { model: next }, ctx)
  host.emit("turn_start", {}, host.makeCtx("switch", next))
  await host.emit("session_shutdown", { reason: "reload" }, ctx)
  const events = await f.events()
  assertMetadataOnly(events)
  assert.deepEqual(events.map(({ event }) => [event.hook_event_name, event.provider, event.model]), [
    ["BeforeModel", "relay", "relay/gpt-5.4"],
    ["ModelChanged", "relay-compat", "relay-compat/gpt-5.4"],
    ["BeforeModel", "relay-compat", "relay-compat/gpt-5.4"],
  ])
  assert.equal(JSON.stringify(events).includes("private"), false)
})

async function hookFixture(t, character) {
  const root = await mkdtemp(join(tmpdir(), "crosspet-pi-e2e-"))
  const data = join(root, "data")
  const state = join(root, "state")
  const characterDir = join(data, "characters", character)
  await mkdir(characterDir, { recursive: true })
  await mkdir(state)
  await writeFile(join(characterDir, "character.json"), JSON.stringify({ name: character }))
  await writeFile(join(characterDir, "idle.webp"), "test")
  await writeFile(join(data, "ai-autostart-off"), "test")

  const saved = {}
  const env = {
    CROSSPET_DATA_DIR: data,
    CROSSPET_STATE_DIR: state,
    CROSSPET_PYTHON: resolveTestPython(),
    CROSSPET_HOOK: fileURLToPath(new URL("../integrations/crosspet-hook.py", import.meta.url)),
  }
  for (const [key, value] of Object.entries(env)) {
    saved[key] = process.env[key]
    process.env[key] = value
  }
  t.after(async () => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
    await rm(root, { recursive: true, force: true })
  })

  const host = fakePiHost()
  registerPiExtension(host.pi)

  return { host, data, state }
}

test("Pi 通过自定义服务商调用 GPT 时，公共钩子按模型选角色并保留服务商", async (t) => {
  const { host, state } = await hookFixture(t, "gpt")
  const ctx = host.makeCtx("custom", { provider: "relay-compat", id: "gpt-5.4" })
  host.emit("turn_start", {}, ctx)
  host.emit("tool_execution_start", { toolName: "bash" }, ctx)
  await host.emit("session_shutdown", { reason: "reload" }, ctx)
  const route = JSON.parse(await readFile(join(state, "pi-host.json"), "utf8"))
  assert.equal(route.character, "gpt")
  assert.equal(route.provider, "relay-compat")
  assert.equal(route.model, "relay-compat/gpt-5.4")
  const action = JSON.parse(await readFile(join(state, "gpt@pi-state.json"), "utf8"))
  assert.equal(action.pose, "running")
  assert.equal(action.provider, "relay-compat")
})

test("Pi 扩展到真实公共钩子的端到端链路", async (t) => {
  const { host, data, state } = await hookFixture(t, "claude")
  const ctx = host.makeCtx("real-pi", { provider: "anthropic", id: "claude-sonnet-5" })
  host.emit("before_agent_start", { prompt: "private prompt" }, ctx)
  host.emit("turn_start", {}, ctx)
  host.emit("tool_execution_start", { toolName: "find", args: { pattern: "*.ts" } }, ctx)
  host.emit("agent_settled", { aborted: false }, ctx)

  const stateFile = join(state, "claude-state.json")
  await waitFor(async () => {
    const current = JSON.parse(await readFile(stateFile, "utf8").catch(() => "{}"))
    return current.event === "Stop"
  }, 6000)

  const current = JSON.parse(await readFile(stateFile, "utf8"))
  assert.equal(current.pose, "happy")
  assert.equal(current.host, "pi")
  assert.equal(current.session, "real-pi")

  const client = JSON.parse(await readFile(join(state, "claude@pi-state.json"), "utf8"))
  assert.equal(client.client, "pi")
  const hostRoute = JSON.parse(await readFile(join(state, "pi-host.json"), "utf8"))
  assert.equal(hostRoute.character, "claude")
  assert.equal(hostRoute.model, "anthropic/claude-sonnet-5")
  assert.equal(existsSync(join(state, "seen-pi")), true)

  const records = (await readFile(join(data, "events", "pi.jsonl"), "utf8")).trim().split("\n")
  assert.equal(JSON.parse(records.at(-1)).result, "shown")
})
