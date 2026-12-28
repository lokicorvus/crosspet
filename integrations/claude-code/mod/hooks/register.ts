import type { EngineInterface, Register } from 'claude-code'

// CrossPet × Claude Code（增强版 mod）
// 和标准钩子输出同一种状态（<状态目录>/claude-state.json，另按客户端写 claude@<客户端>-state.json），另外多两样：
// - 额度：session.measure 推来的 5 小时 / 每周窗口 → claude-quota.json
// - 被打断 / 出错：turn.complete 的 reason
// - 压缩上下文：session.compact
// - 等你回答：AskUserQuestion 提问、弹出授权框（Notification）
// 状态目录和桌宠、其他接入一致：CROSSPET_STATE_DIR > Windows 的 %LOCALAPPDATA%\CrossPet\state > macOS 的 /tmp/crosspet。

let dir: string | undefined
async function stateDir($: EngineInterface): Promise<string> {
  if (dir) return dir
  const custom = await $.env.get('CROSSPET_STATE_DIR')
  const local = await $.env.get('LOCALAPPDATA')  // 只有 Windows 有这个变量
  dir = custom || (local ? `${local}\\CrossPet\\state` : '/tmp/crosspet')
  return dir
}
async function write($: EngineInterface, file: string, data: unknown): Promise<void> {
  await $.fs.write(`${await stateDir($)}/${file}`, JSON.stringify(data))
}
const ID = 'claude'

// 走别家的兼容接口（DeepSeek / 智谱……）时换成对应的角色演，认不出的还是 Claude。
// 看的是模型名：每次请求前（turn.step）看这次要用的模型，回复回来再用 API 报的「实际作答的模型」校正，中途 /model 换了也跟得上。
// 不看环境变量：CC Switch 之类会把 ANTHROPIC_BASE_URL / ANTHROPIC_MODEL 写进 settings.json，
// 但 Claude 桌面 App 登录的账号照样走 Anthropic，只看环境变量会把它误认成 DeepSeek。
// 接口地址只在模型名完全认不出时参考
function characterForUrl(url: string): string | undefined {
  const u = url.toLowerCase()
  if (u.includes('deepseek.com')) return 'deepseek'
  if (u.includes('bigmodel.cn') || u.includes('z.ai') || u.includes('zhipu')) return 'glm'
  if (u.includes('moonshot') || u.includes('kimi')) return 'kimi'
  if (u.includes('x.ai')) return 'grok'
  if (u.includes('hunyuan')) return 'hunyuan'
  if (u.includes('minimax')) return 'minimax'   // api.minimaxi.com、api.minimax.io 的 Anthropic 兼容接口
  return undefined
}
// >>> model-map.json 生成的，别手改；改 integrations/model-map.json 再跑 tools/sync_ai_maps.py >>>
function modelRules(m: string): string | undefined {
  if (['glm', 'zhipu', 'chatglm', 'z.ai', 'zai-'].some(k => m.includes(k))) return 'glm'
  if (['qwen', 'dashscope', 'bailian', 'tongyi'].some(k => m.includes(k)) || ['coder-model'].includes(m)) return 'qwen'
  if (['kimi', 'moonshot'].some(k => m.includes(k))) return 'kimi'
  if (['doubao'].some(k => m.includes(k))) return 'doubao'
  if (['minimax'].some(k => m.includes(k)) || ['abab'].some(k => m.startsWith(k))) return 'minimax'
  if (['hunyuan', 'tencent/hy'].some(k => m.includes(k)) || /(^|[^a-z0-9])hy[0-9]/.test(m)) return 'hunyuan'
  if (['grok'].some(k => m.includes(k))) return 'grok'
  if (['deepseek'].some(k => m.includes(k))) return 'deepseek'
  if (['claude', 'anthropic', 'opus', 'sonnet', 'haiku'].some(k => m.includes(k))) return 'claude'
  if (['gemini'].some(k => m.includes(k))) return 'gemini'
  if (['openai'].some(k => m.includes(k)) || ['gpt', 'o1', 'o3', 'o4', 'codex', 'chatgpt'].some(k => m.startsWith(k)) || /^o[1-9]/.test(m)) return 'gpt'
  return undefined
}
// <<< model-map.json <<<
// 用户自己指定的：数据目录里的 model-characters.json，{"模型名里的一段": "角色 id"}，先于内置规则；中了好几条时字最长的算。更新不会动这个文件
// 手写的文件，写成什么样都不能影响接入：有问题就照内置规则。角色 id 要和 characters 里的文件夹名一字不差
async function characterForModel($: EngineInterface, model: string): Promise<string | undefined> {
  const m = model.toLowerCase()
  try {
    const chars = await charactersDir($)
    const text = await $.fs.read(chars.replace(/characters$/, 'model-characters.json'))
    const mine: unknown = text.length <= 65536 ? JSON.parse(text.replace(/^\uFEFF/, '')) : null
    if (mine && typeof mine === 'object' && !Array.isArray(mine)) {
      const hits = Object.entries(mine).filter(([k, c]) => k && m.includes(k.toLowerCase()) && typeof c === 'string')
        .sort(([a], [b]) => b.length - a.length || (a < b ? -1 : 1))
      const folders = hits.length ? (await $.fs.list(chars)).map(f => f.name) : []
      for (const [, cid] of hits) {
        if (folders.includes(cid) && cid !== 'current' && !cid.includes('@') && await $.fs.exists(`${chars}/${cid}/character.json`)) return cid
      }
    }
  } catch {}
  return modelRules(m)
}
// 会话 id → 正在演的角色（还没看到模型时是 Claude）
const actors = new Map<string, string>()
async function dataDir($: EngineInterface): Promise<string> {
  const override = await $.env.get('CROSSPET_DATA_DIR')
  if (override) return override
  const local = await $.env.get('LOCALAPPDATA')
  if (local) return `${local}\\CrossPet`
  const home = await $.env.get('HOME')
  if (process.platform === 'linux') {
    const xdg = await $.env.get('XDG_DATA_HOME')
    const linuxDir = `${xdg || `${home}/.local/share`}/crosspet`
    if (await $.fs.exists(`${linuxDir}/characters`)) return linuxDir
    const macDir = `${home}/Library/Application Support/CrossPet`
    if (await $.fs.exists(`${macDir}/characters`)) return macDir
    return linuxDir
  }
  return `${home}/Library/Application Support/CrossPet`
}
async function charactersDir($: EngineInterface): Promise<string> {
  const local = await $.env.get('LOCALAPPDATA')
  const sep = local ? '\\' : '/'
  return `${await dataDir($)}${sep}characters`
}
async function noteModel($: EngineInterface, model: string): Promise<void> {
  if (!model) return
  const sid = await $.session.id()
  let who = await characterForModel($, model) ?? characterForUrl((await $.env.get('ANTHROPIC_BASE_URL')) ?? '') ?? ID
  if (who !== ID && !(await $.fs.exists(`${await charactersDir($)}/${who}/character.json`))) who = ID   // 这个角色没装
  const old = actors.get(sid)
  if (old === who) return
  actors.set(sid, who)
  // 换了角色：这个会话从原来那个角色的多会话记录里拿掉，免得那边留着一张「还在忙」的卡片
  if (old) await dropSession($, old, sid)
  // 桌宠切到 Claude 的 App 时按它换角色（和 DeepSeek Harness、WorkBuddy 的 <宿主>-host.json 一样）
  await write($, `${ID}-host.json`, { character: who, model, ts: Date.now() / 1000 })
}
async function dropSession($: EngineInterface, who: string, sid: string): Promise<void> {
  try {
    const file = `${await stateDir($)}/${who}-sessions.json`
    const known = JSON.parse(await $.fs.read(file))
    if (!(sid in known)) return
    delete known[sid]
    await $.fs.write(file, JSON.stringify(known))
  } catch {}
}

// 事件记录（反馈「AI 干活时她没反应」用）：<数据目录>/events/claude-mod.jsonl，格式和 crosspet-hook.py 一样（见 docs/架构.md「记录」）。
// 只记事件名、工具名、会话 id 的哈希、结果，不记内容；只留最近 200 行。events 文件夹由桌宠启动时建好
function shortHash(s: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0 }
  return h.toString(16).padStart(8, '0').slice(0, 6)
}
// 同一个进程里的写入排队（并行的工具调用会同时触发），免得两次整读整写互相覆盖、丢行。
// 两个 Claude Code 进程同时写还可能丢一两行：引擎没有文件锁，这里接受（只是少几行记录，不会写坏格式以外的东西）
let ledgerChain: Promise<void> = Promise.resolve()
function ledger($: EngineInterface, ev: string, tool: string, sid: string, result: string, detail: string): void {
  ledgerChain = ledgerChain.then(() => writeLedger($, ev, tool, sid, result, detail))
}
async function writeLedger($: EngineInterface, ev: string, tool: string, sid: string, result: string, detail: string): Promise<void> {
  try {
    const file = `${(await charactersDir($)).replace(/[\\/]characters$/, '')}/events/claude-mod.jsonl`
    let rows: string[] = []
    try { rows = (await $.fs.read(file)).split('\n').filter(Boolean) } catch {}
    rows.push(JSON.stringify({ t: Math.round(Date.now() / 10) / 100, ev, tool: tool.toLowerCase().slice(0, 60), sid: sid ? shortHash(sid) : '', turn: false, result, detail }))
    if (rows.length > 240) rows = rows.slice(-200)
    await $.fs.write(file, rows.join('\n') + '\n')
  } catch {}   // 记录写不了不能影响 Claude
}

// 这条事件来自哪个客户端（多桌宠按「角色 + 客户端」各站一只），规则同 crosspet-hook.py 的 detect_client：
// Claude 桌面 App 和终端加载的是同一个 mod，只能看 CLAUDE_CODE_ENTRYPOINT 分，claude-desktop 是桌面，其他值（cli、sdk、IDE 插件）或没有都算终端
async function clientOf($: EngineInterface): Promise<string> {
  let entry: string | undefined
  try { entry = await $.env.get('CLAUDE_CODE_ENTRYPOINT') } catch {}
  return entry === 'claude-desktop' ? 'claude-desktop' : 'claude-cli'
}

// 写状态；同时按会话另外记一份 <角色>-sessions.json（{会话id: {pose, event, ts, client}}），
// 同时开着好几个会话在干活时，桌宠演「手忙脚乱」，每个会话一张小卡片
type State = { pose: string; event: string; tool: string; ts: number; child?: boolean }
// 最近 5 秒的压缩、子任务开始和结束，跟着会话卡一起写，免得连着来时后一条盖掉前一条（同 crosspet-hook.py 的 recent）
type Phase = { event: string; ts: number }
const recents = new Map<string, Phase[]>()
function notePhase(sid: string, event: string, at: number): Phase {
  const old = (recents.get(sid) ?? []).filter(r => at - r.ts < 5)
  // 同一毫秒派出两个也要分得开
  const phase = { event, ts: Math.max(at, (old.at(-1)?.ts ?? 0) + 0.001) }
  recents.set(sid, [...old, phase].slice(-32))
  return phase
}
// 会话卡整份读、整份写，排队来，免得并行的子任务互相盖掉
let cardChain: Promise<void> = Promise.resolve()
function writeCard($: EngineInterface, who: string, sid: string, card?: Record<string, unknown>): Promise<void> {
  return cardChain = cardChain.then(async () => {
    const file = `${await stateDir($)}/${who}-sessions.json`
    let known: Record<string, Record<string, unknown>> = {}
    try { known = JSON.parse(await $.fs.read(file)) } catch {}
    const now = Date.now() / 1000
    const next = { ...(card ?? known[sid]) }
    if (typeof next.ts !== 'number') return   // 这个会话还没有卡片
    delete next.recent
    const recent = (recents.get(sid) ?? []).filter(r => now - r.ts < 5)
    if (recent.length) next.recent = recent
    known[sid] = next
    for (const k of Object.keys(known)) if (now - Number(known[k].ts) > 600) delete known[k]
    await $.fs.write(file, JSON.stringify(known))
  }).catch(() => {})
}
// 子任务的开始和结束只记进会话卡给插件看，不改她的动作：派活时已经演过了，后台子任务做完时主对话可能早就停了
async function noteSubagent($: EngineInterface, event: string): Promise<void> {
  const sid = await $.session.id()
  notePhase(sid, event, Date.now() / 1000)
  await writeCard($, actors.get(sid) ?? ID, sid)
}
async function setState($: EngineInterface, state: State): Promise<void> {
  await write($, 'seen-claude-mod', Math.floor(Date.now() / 1000)).catch(() => {})   // 心跳：最近一次收到消息。写数字：write 会 JSON.stringify，传字符串会多一层引号（#44）
  let sid = ''
  try { sid = await $.session.id() } catch {}
  const who = actors.get(sid) ?? ID
  const client = await clientOf($)
  const phase = state.event === 'PreCompact' || state.event === 'PostCompact' ? notePhase(sid, state.event, state.ts) : undefined
  const attributed = { ...state, originClient: client, source: "claude-mod", session: sid, ...(phase ? { recent: [phase] } : {}) }
  await write($, `${who}-state.json`, attributed)
  // 另外按客户端写一份 <角色>@<客户端>-state.json（多桌宠时额外那只读它）：不管桌宠开没开多桌宠都写，mod 不知道设置。
  // 主文件已经写好了，这份写不了就算了，不能因为它让 Claude 的事件报错
  await write($, `${who}@${client}-state.json`, { ...attributed, client }).catch(() => {})
  ledger($, state.event, state.tool, sid, 'shown', `${who} ${state.pose}`)   // 不等它写完：记录不该拖慢状态更新
  await writeCard($, who, sid, { pose: state.pose, event: state.event, ts: state.ts, client, source: attributed.source, ...(state.child ? { child: true } : {}) })
}
const BIG_JOB_TOOLS = 8

// 跟着 AI 出现：会话开始 / 发消息时看一眼，桌宠没开着就打开。用户从菜单手动退出过（user-quit）就先不管，
// 直到 Claude 关掉重开或重启电脑（Claude 是在退出之后才打开的，记号就作废）；在设置里关了（ai-autostart-off）就不管。
// 不等它跑完，失败也不影响 Claude；一分钟内最多看一次
let lastEnsure = 0
// Claude 程序是什么时候打开的（毫秒）：顺着父进程往上找到 launchd 下面那一层。sh 的 $PPID 就是这个引擎进程
async function appStartedAt($: EngineInterface): Promise<number> {
  const { stdout } = await $.process.run(['/bin/sh', '-c', 'echo $PPID; /bin/ps -A -o pid=,ppid=,etime='])
  const [first, ...lines] = stdout.trim().split('\n')
  const procs = new Map<number, [number, number]>()
  for (const line of lines) {
    const [pid, ppid, etime] = line.trim().split(/\s+/)
    if (!etime) continue
    const [days, clock] = etime.includes('-') ? etime.split('-') : ['0', etime]
    const secs = clock.split(':').reduce((a, b) => a * 60 + Number(b), 0) + Number(days) * 86400
    procs.set(Number(pid), [Number(ppid), secs])
  }
  let pid = Number(first)
  while (procs.has(pid) && procs.get(pid)![0] > 1 && procs.has(procs.get(pid)![0])) pid = procs.get(pid)![0]
  return procs.has(pid) ? Date.now() - procs.get(pid)![1] * 1000 : 0
}
async function ensurePet($: EngineInterface): Promise<void> {
  if (Date.now() - lastEnsure < 60_000) return
  lastEnsure = Date.now()
  const local = await $.env.get('LOCALAPPDATA')
  if (local) {  // Windows：交给随包 Python 跑钩子脚本的 --ensure（查单实例互斥量、用独立进程打开）
    await $.process.run([`${local}\\Programs\\CrossPet\\python\\python.exe`, `${local}\\CrossPet\\crosspet-hook.py`, '--ensure'], { timeoutMs: 10_000 })
    return
  }
  // macOS：不用 Python（没装开发者工具的 Mac 上调 python3 会弹安装框）
  const data = await dataDir($)
  if (await $.fs.exists(`${data}/ai-autostart-off`)) return
  if (await $.fs.exists(`${data}/user-quit`) && await appStartedAt($) <= (await $.fs.stat(`${data}/user-quit`)).mtimeMs) return
  try {
    const pid = (await $.fs.read(`${await stateDir($)}/pet.pid`)).trim()
    if (/^\d+$/.test(pid) && (await $.process.run(['/bin/kill', '-0', pid])).exitCode === 0) return  // 在跑
  } catch {}
  if (process.platform === 'linux') {
    await $.process.run(['python3', `${data}/crosspet-hook.py`, '--ensure'], { timeoutMs: 10_000 })
    return
  }
  await $.process.run(['/usr/bin/open', '-g', '-b', 'io.github.crosspet'], { timeoutMs: 10_000 })  // -g：后台打开，不抢焦点
}

type Limit = { kind: string; percentUsed: number; resetsAt?: string }

// >>> pose-map.json 生成的，别手改；改 integrations/pose-map.json 再跑 tools/sync_ai_maps.py >>>
function poseRules(t: string): string {
  if (['askuserquestion', 'request_user_input', 'functions.request_user_input', 'ask_user_question', 'ask_user', 'ask_question', 'clarify', 'request_user_input_async', 'functions.request_user_input_async'].includes(t)) return 'asking'
  if (['image_gen', 'imagegen', 'generate_image', 'video_gen', 'draw', 'paint'].some(k => t.includes(k))) return 'drawing'
  if (['image_synthesize', 'gen_videos', 'submit_video_generation', 'batch_image_to_video', 'batch_text_to_video'].includes(t)) return 'drawing'
  if (['_understand'].some(k => t.endsWith(k)) || ['workspace_semantic_search', 'code_review'].includes(t)) return 'reading'
  if (['assignment_'].some(k => t.startsWith(k))) return 'delegating'
  if (['search_files', 'session_search', 'read_terminal', 'vision_analyze'].includes(t)) return 'reading'
  if (['view_image'].some(k => t.includes(k)) || ['find_by_name', 'find', 'zoom_image', 'ls'].includes(t)) return 'reading'
  if (['browser'].some(k => t.startsWith(k)) || ['read_url_content'].includes(t)) return 'searching'
  if (['read', 'grep', 'glob', 'list', 'view', 'cat'].some(k => t.includes(k))) return 'reading'
  if (['write', 'edit', 'patch', 'replace', 'create'].some(k => t.includes(k))) return 'writing'
  if (['web', 'fetch', 'browse', 'search', 'http'].some(k => t.includes(k))) return 'searching'
  if (['agent', 'task', 'subagent', 'delegate'].some(k => t.includes(k))) return 'delegating'
  return 'running'
}
// <<< pose-map.json <<<
const poseForTool = (tool: string) => poseRules(tool.toLowerCase())

// 各窗口显示「剩余」百分比，只给剩得最少的那个标重置时间
export function quotaOf(limits: Limit[]) {
  const shown = limits.filter(l => l.kind === 'five_hour' || l.kind === 'seven_day' || l.kind === 'spend_limit')
  if (shown.length === 0) return null
  const top = shown.reduce((a, b) => (b.percentUsed > a.percentUsed ? b : a))
  const pad = (n: number) => String(n).padStart(2, '0')
  const parts = shown.map(l => {
    const label = l.kind === 'five_hour' ? '5小时' : l.kind === 'seven_day' ? '本周' : '花费'
    let piece = `${label} 剩余 ${Math.max(0, 100 - Math.round(l.percentUsed))}%`
    if (l === top && l.resetsAt) {
      const d = new Date(l.resetsAt)
      const soon = d.getTime() - Date.now() < 86_400_000
      piece += ` · ${soon ? `${pad(d.getHours())}:${pad(d.getMinutes())}` : `${d.getMonth() + 1}/${d.getDate()}`} 重置`
    }
    return piece
  })
  // 额度条样式（CrossPet 设置里「额度显示样式：额度条」）用的结构化数据：剩余比例 0–1、重置时刻 Unix 秒
  const bars = shown.map(l => ({
    label: l.kind === 'five_hour' ? '5小时' : l.kind === 'seven_day' ? '本周' : '花费',
    left: Math.max(0, 100 - Math.round(l.percentUsed)) / 100,
    ...(l.resetsAt ? { reset: Math.round(new Date(l.resetsAt).getTime() / 1000) } : {}),
  }))
  return { text: parts.join(' ｜ '), low: top.percentUsed >= 90, bars }
}

export const register: Register = on => {
  let tools = 0

  on('session.start', async ($, e, next) => {
    void ensurePet($).catch(() => {})
    await setState($, { pose: 'idle', event: 'SessionStart', tool: '', ts: Date.now() / 1000 })
    const usage = await $.session.usage()
    const q = quotaOf(usage.rateLimits)
    if (q) await write($, `${ID}-quota.json`, q)
    return next(e)
  })

  on('prompt.submit', async ($, e, next) => {
    void ensurePet($).catch(() => {})
    tools = 0
    await setState($, { pose: 'listening', event: 'UserPromptSubmit', tool: '', ts: Date.now() / 1000 })
    return next(e)
  })

  // 每次向模型发请求前：这次用的是哪个模型（只看主对话，子任务的不算）
  on('turn.step', async function* ($, e, next) {
    if (!e.agentId) await noteModel($, e.model).catch(() => {})
    const r = yield* next(e)
    if (!e.agentId && r?.usage?.model) await noteModel($, r.usage.model).catch(() => {})   // API 报的实际作答模型
    return r
  })

  on('tool.call', async ($, e, next) => {
    tools += 1
    const child = e.agentId ? { child: true } : {}
    await setState($, { pose: poseForTool(e.tool), event: 'PreToolUse', tool: e.tool, ts: Date.now() / 1000, ...child })
    const r = await next(e)
    const failed = 'deny' in r && r.deny !== undefined ? true : r.isError === true
    await setState($, { pose: failed ? 'oops' : 'thinking', event: 'PostToolUse', tool: e.tool, ts: Date.now() / 1000, ...child })
    return r
  })

  on('turn.complete', async ($, e, next) => {
    const r = await next(e)
    if (e.agentId) return r   // 子任务也会走到这：主对话还没完，不能演「做完了」、不能清工具数
    const pose =
      e.reason === 'answer' ? (tools >= BIG_JOB_TOOLS ? 'proud' : 'happy') : e.reason === 'aborted' ? 'surprised' : 'oops'
    tools = 0
    await setState($, { pose, event: 'Stop', tool: '', ts: Date.now() / 1000 })
    return r
  })

  // 要你授权 / MCP 要你填表：只认真的弹到你面前的那一刻（和标准钩子一样用 Notification）。
  // 不用 tool.check 的「ask」判定：auto 模式、PreToolUse 钩子会在弹框前自动放行，那样她干活时会一直举着选项卡
  on('classic.Notification', async ($, e, next) => {
    const kind = String(e.notification_type ?? '').toLowerCase()
    if (kind === 'permission_prompt' || kind === 'elicitation_dialog')
      await setState($, { pose: 'asking', event: 'Notification', tool: '', ts: Date.now() / 1000 })
    return next(e)
  })

  on('classic.SubagentStart', async ($, e, next) => {
    await noteSubagent($, 'SubagentStart').catch(() => {})
    return next(e)
  })
  on('classic.SubagentStop', async ($, e, next) => {
    await noteSubagent($, 'SubagentStop').catch(() => {})
    return next(e)
  })

  // 压缩上下文（/compact 或自动）：只管主对话，后台预先压缩（precompute）和子任务的不算
  on('session.compact', async ($, e, next) => {
    const shown = (e.trigger === 'manual' || e.trigger === 'auto') && !e.agentId
    if (shown) await setState($, { pose: 'compact', event: 'PreCompact', tool: '', ts: Date.now() / 1000 })
    const r = await next(e)
    // 自动压缩发生在一轮中途，压完接着干活；手动 /compact 压完这一轮就结束了，后面不会再有 Stop，得自己收尾
    if (shown && e.trigger === 'manual') notePhase(await $.session.id().catch(() => ''), 'PostCompact', Date.now() / 1000)
    if (shown) await setState($, e.trigger === 'manual'
      ? { pose: 'happy', event: 'Stop', tool: '', ts: Date.now() / 1000 }
      : { pose: 'thinking', event: 'PostCompact', tool: '', ts: Date.now() / 1000 })
    return r
  })

  on('session.measure', async ($, e, next) => {
    const q = quotaOf(e.rateLimits.map(l => ({ kind: l.kind, percentUsed: l.percentUsed, resetsAt: l.resetsAt })))
    if (q) await write($, `${ID}-quota.json`, q)
    return next(e)
  })
}
