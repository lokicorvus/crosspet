// CrossPet × Pi：只把事件元数据交给共同的 crosspet-hook.py。
import { spawn } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import { homedir } from "node:os"
import { dirname, join } from "node:path"

const HOST = "pi"
const ALLOWED_FIELDS = ["model", "provider", "tool_name", "trigger"] as const

interface PiModel {
  provider?: string
  id?: string
}

interface PiExtensionContext {
  model?: PiModel
  sessionManager?: {
    getSessionId?: () => string | undefined
  }
}

interface PiExtensionAPI {
  on(event: string, handler: (event: any, ctx: PiExtensionContext) => void): void
}

function modelName(model?: PiModel | string | null): string {
  if (!model) return ""
  if (typeof model === "string") return model
  const provider = String(model.provider || "")
  const id = String(model.id || "")
  return provider && id && !id.startsWith(`${provider}/`) ? `${provider}/${id}` : id || provider
}

function crosspetDataDir(): string {
  if (process.env.CROSSPET_DATA_DIR) return process.env.CROSSPET_DATA_DIR
  if (process.platform === "win32") {
    return join(process.env.LOCALAPPDATA || join(homedir(), "AppData", "Local"), "CrossPet")
  }
  if (process.platform === "linux") {
    return join(process.env.XDG_DATA_HOME || join(homedir(), ".local", "share"), "crosspet")
  }
  return join(homedir(), "Library", "Application Support", "CrossPet")
}

function resolvePython(root: string): string {
  if (process.env.CROSSPET_PYTHON) return process.env.CROSSPET_PYTHON
  if (process.platform !== "win32") return "python3"
  try {
    const hint = readFileSync(join(root, "windows-install-path.txt"), "utf8").replace(/^\uFEFF/, "").trim()
    if (hint) {
      const bundled = join(dirname(hint), "python", "python.exe")
      if (existsSync(bundled)) return bundled
    }
  } catch {}
  return join(process.env.LOCALAPPDATA || join(homedir(), "AppData", "Local"), "Programs", "CrossPet", "python", "python.exe")
}

function createSender() {
  let chain = Promise.resolve()
  let closed = false
  let active: ReturnType<typeof spawn> | null = null

  function dispatch(event: Record<string, string>) {
    if (closed) return Promise.resolve()
    const root = crosspetDataDir()
    const hook = process.env.CROSSPET_HOOK || join(root, "crosspet-hook.py")
    if (!existsSync(hook)) return Promise.resolve()
    const python = resolvePython(root)

    return new Promise<void>((resolve) => {
      let child: ReturnType<typeof spawn>
      try {
        child = spawn(python, [hook, HOST], { stdio: ["pipe", "ignore", "ignore"], windowsHide: true })
      } catch {
        resolve()
        return
      }
      active = child
      let finished = false
      const timer = setTimeout(() => {
        try { child.kill() } catch {}
        finish()
      }, 8000)
      function finish() {
        if (finished) return
        finished = true
        clearTimeout(timer)
        if (active === child) active = null
        resolve()
      }
      child.on("error", finish)
      child.on("exit", finish)
      child.stdin?.on("error", () => {})
      child.stdin?.end(JSON.stringify(event))
    })
  }

  function send(name: string, sid: string, fields: Record<string, string | undefined> = {}) {
    if (closed) return
    const event: Record<string, string> = { hook_event_name: name, session_id: String(sid || "") }
    for (const key of ALLOWED_FIELDS) {
      if (fields[key]) event[key] = String(fields[key])
    }
    chain = chain.then(() => dispatch(event)).catch(() => {})
  }
  send.close = async () => {
    // Pi 会等 session_shutdown 返回，给末尾的 Stop 和 SessionEnd 留出时间，但不能卡住退出。
    let timeout: ReturnType<typeof setTimeout> | undefined
    await Promise.race([chain, new Promise<void>(resolve => { timeout = setTimeout(resolve, 2000) })])
    clearTimeout(timeout)
    closed = true
    try { active?.kill() } catch {}
  }
  return send
}

export default function crosspetPiExtension(pi: PiExtensionAPI) {
  const enqueue = createSender()
  let fallbackSid = `pi-${process.pid}`
  let lastTurnModel = ""
  let turnActive = false
  let lastAssistantError = false

  function sessionId(ctx?: PiExtensionContext): string {
    try {
      const sid = ctx?.sessionManager?.getSessionId?.()
      if (sid) fallbackSid = String(sid)
    } catch {}
    return fallbackSid
  }

  function send(name: string, ctx: PiExtensionContext, fields: Record<string, string> = {}, model = ctx?.model) {
    // 保留完整模型名用于会话缓存，另传服务商标识，不转发模型对象中的请求头等配置。
    enqueue(name, sessionId(ctx), { model: modelName(model), provider: model?.provider, ...fields })
  }

  function finishTurn(event: any, ctx: PiExtensionContext) {
    if (!turnActive) return
    turnActive = false
    const name = event?.aborted ? "Interrupt" : lastAssistantError ? "StopFailure" : "Stop"
    lastAssistantError = false
    lastTurnModel = ""
    send(name, ctx)
  }

  pi.on("session_start", (_event, ctx) => {
    send("SessionStart", ctx)
  })

  pi.on("model_select", (event, ctx) => {
    const model = event?.model ?? ctx?.model
    if (modelName(model)) send("ModelChanged", ctx, {}, model)
  })

  pi.on("before_agent_start", (_event, ctx) => {
    turnActive = true
    lastAssistantError = false
    lastTurnModel = ""
    send("UserPromptSubmit", ctx)
  })

  // 同一轮里每个工具跑完紧接着一次 turn_start；此时 PostToolUse 已经切回思考并捎带了工具动作，
  // 若模型没变就不重复报 BeforeModel，避免 0.3 秒轮询周期内把工具动作盖掉。
  pi.on("turn_start", (_event, ctx) => {
    turnActive = true
    const model = modelName(ctx?.model)
    if (lastTurnModel && lastTurnModel === model) return
    lastTurnModel = model
    send("BeforeModel", ctx)
  })

  pi.on("tool_execution_start", (event, ctx) => {
    turnActive = true
    send("PreToolUse", ctx, { tool_name: String(event?.toolName || "") })
  })

  pi.on("tool_execution_end", (event, ctx) => {
    const name = event?.isError === true ? "PostToolUseFailure" : "PostToolUse"
    send(name, ctx, { tool_name: String(event?.toolName || "") })
  })

  pi.on("message_end", (event) => {
    const msg = event?.message
    if (msg?.role === "assistant") {
      lastAssistantError = msg.stopReason === "error"
    }
  })

  pi.on("ui_prompt_start", (_event, ctx) => {
    send("PermissionRequest", ctx)
  })

  pi.on("ui_prompt_end", (_event, ctx) => {
    send("PermissionResult", ctx)
  })

  pi.on("session_before_compact", (_event, ctx) => {
    send("PreCompact", ctx)
  })

  pi.on("session_compact", (event, ctx) => {
    const trigger = event?.reason === "manual" ? "manual" : "auto"
    send("PostCompact", ctx, { trigger })
  })

  pi.on("session_compact_failed", (event, ctx) => {
    if (event?.reason === "manual") send(event.aborted ? "Interrupt" : "StopFailure", ctx)
  })

  // agent_end 后 Pi 还可能重试或继续执行，只有 agent_settled 能确定最终是否中断。
  pi.on("agent_settled", (event, ctx) => finishTurn(event, ctx))

  pi.on("session_shutdown", async (event, ctx) => {
    if (event?.reason !== "reload") {
      send("SessionEnd", ctx)
    }
    await enqueue.close()
  })
}
