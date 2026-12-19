import type { EngineInterface, Register } from 'claude-code'

// CrossPet × Claude Code（增强版 mod）
// 和标准钩子输出同一种状态（<状态目录>/claude-state.json，另按客户端写 claude@<客户端>-state.json），另外多两样：
// - 额度：session.measure 推来的 5 小时 / 每周窗口 → claude-quota.json
// - 被打断 / 出错：turn.complete 的 reason
// - 压缩上下文：session.compact
// - 等你回答：AskUserQuestion 提问、弹出授权框（Notification）
// 状态目录和桌宠、其他接入一致：CROSSPET_STATE_DIR > Windows 的 %LOCALAPPDATA%\CrossPet\state > macOS 的 /tmp/crosspet。

import { createHash } from 'node:crypto'   // CPE 会话哈希需 sha1（mod 现有 shortHash 是 FNV，不能复用）

// 统一事件流（CPE）：mod 引擎事件名 → 统一名；串行链排队（同 ledgerChain 思路），写失败静默
// 已知限制（如实标注）：引擎 $.fs 只有 read/write/exists/stat（按 register.ts 现有用法核实），无追加、无文件锁 API。
// 跨进程极端并发可能丢行（两个宿主同时整读整写会互相覆盖），与钩子 .events-stream.lock 0.15s 锁语义存在已知偏差。
// 缓解：滚动重写仅在超过 480 行时才触发（绝大多数追加不整写，覆盖窗口已缩到最小），彻底解决留待引擎提供追加/锁 API。
const CPE_MAP: Record<string, string> = {
  'session.start': 'session.start',
  'prompt.submit': 'session.prompt',
  'tool.call': 'tool.pre',
  'turn.complete': 'session.turnEnd',
  'classic.Notification': 'session.waitUser',
  'session.compact': 'session.compactStart',
  'turn.step': 'session.modelChanged',
}
const CPE_DATA_WHITELIST = new Set(['tools', 'big', 'via', 'source', 'model', 'reason'])  // data 白名单，杜绝内容落盘
let cpeChain: Promise<void> = Promise.resolve()   // 同一进程内 CPE 写入排队（并行工具调用会同时触发）
let cpeSeq = 0                                    // 进程内自增序号
function shortSid(s: string): string {            // 会话 id → sha1 前 6 位（对外只给哈希短码）
  return s ? createHash('sha1').update(s).digest('hex').slice(0, 6) : ''
}
type Cpe = { raw: string; name?: string; ok?: boolean; data?: Record<string, unknown>; tool?: string; pose?: string; model?: string; character?: string }
function emitCpe($: EngineInterface, cpe: Cpe): void {   // 入队即返回，不拖慢状态更新；失败静默
  cpeChain = cpeChain.then(() => writeCpe($, cpe)).catch(() => {})
}
/** 落盘一条 CPE。输入：引擎接口 $、事件描述 cpe（raw 必填，name/ok/data 等可选）。
 * 输出：Promise，无返回值；任何失败静默吞掉，绝不影响 Claude。
 * 写法：引擎 $.fs 无追加/锁 API（按现有用法核实），只能整读→追加一行→整写回；
 * 滚动重写仅在超过 480 行时触发，跨进程极端并发仍可能丢行（已知偏差，见上方注释）。 */
async function writeCpe($: EngineInterface, cpe: Cpe): Promise<void> {
  try {
    const name = cpe.name ?? CPE_MAP[cpe.raw]     // 统一名：优先覆写（status/reason 依赖），否则查表；未知不进流
    if (!name) return
    let sid = ''; try { sid = await $.session.id() } catch {}
    const who = cpe.character ?? actors.get(sid) ?? ID
    const client = await clientOf($)
    const now = Date.now() / 1000
    cpeSeq += 1
    const data: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(cpe.data ?? {})) if (CPE_DATA_WHITELIST.has(k)) data[k] = v   // 白名单过滤
    const env: Record<string, unknown> = {
      v: 1, id: `${Date.now()}-${process.pid}-${cpeSeq}`, ts: now, name, raw: cpe.raw,
      host: 'claude-mod', client, character: who, model: cpe.model ?? '',
      session: shortSid(sid), turn: '', tool: (cpe.tool ?? '').toLowerCase(), pose: cpe.pose ?? '', data,
    }
    if (cpe.ok !== undefined) env.ok = cpe.ok
    const file = `${await stateDir($)}/events.jsonl`
    let rows: string[] = []
    try { rows = (await $.fs.read(file)).split('\n').filter(Boolean) } catch {}   // 读不到当空文件（首条事件）
    rows.push(JSON.stringify(env))                   // 追加为主：在内存里接上新一行
    if (rows.length > 480) rows = rows.slice(-400)   // 滚动重写仅超长（>480 行）时触发，截回最近 400 行；平时不裁剪
    await $.fs.write(file, rows.join('\n') + '\n')   // 引擎无追加 API，只能整写回；无锁，跨进程并发可能丢行（已知偏差）
  } catch {}   // 事件流写不了不能影响 Claude
}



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
  if (u.includes('minimax')) return 'minimax'   // api.minimaxi.com、api.minimax.io 的 Anthropic 兼容接口
  return undefined
}
function characterForModel(model: string): string | undefined {
  const m = model.toLowerCase()
  if (/glm|zhipu|chatglm|z\.ai|zai-/.test(m)) return 'glm'
  // 和 crosspet-hook.py 的 character_for_model 同一个顺序
  if (/qwen|dashscope|bailian|tongyi/.test(m)) return 'qwen'
  if (/kimi|moonshot/.test(m)) return 'kimi'
  if (m.includes('doubao')) return 'doubao'
  if (m.includes('minimax') || m.startsWith('abab')) return 'minimax'
  if (m.includes('grok')) return 'grok'
  if (m.includes('deepseek')) return 'deepseek'
  if (/claude|anthropic|opus|sonnet|haiku/.test(m)) return 'claude'
  if (m.includes('gemini')) return 'gemini'
  if (/^(gpt|o[1-9]|codex|chatgpt)/.test(m) || m.includes('openai')) return 'gpt'
  return undefined
}
// 会话 id → 正在演的角色（还没看到模型时是 Claude）
const actors = new Map<string, string>()
const lastModels = new Map<string, string>()   // 会话 id → 上次模型名（modelChanged 去重用；与 actors 并列新增）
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
// 输入：$ = 引擎句柄；model = 本次请求的模型名（turn.step 里 API 报告的实际作答模型也走这里）。
// 输出：无返回值（Promise<void>）。副作用：更新 actors/lastModels；换角色时清理旧角色的会话卡片、写 <宿主>-host.json；换模型时发 session.modelChanged。
async function noteModel($: EngineInterface, model: string): Promise<void> {
  if (!model) return                                        // 没报模型名：什么都不做（原样）
  const sid = await $.session.id()                          // 本会话 id（原样）
  let who = characterForModel(model) ?? characterForUrl((await $.env.get('ANTHROPIC_BASE_URL')) ?? '') ?? ID   // 模型名→角色；认不出看中转地址；再认不出用主桌宠（原样）
  if (who !== ID && !(await $.fs.exists(`${await charactersDir($)}/${who}/character.json`))) who = ID   // 这个角色没装→回退主桌宠（原样）
  // ↓ 新增：仅换模型时发 modelChanged（raw=turn.step）；character 用刚算出的 who（actors 可能还没更新）
  const prevModel = lastModels.get(sid)                     // 这个会话上次用的模型名
  if (prevModel !== model) {                                // 模型字符串变了才发（首次也算：prevModel 为 undefined）
    lastModels.set(sid, model)                              // 记住本次模型名
    emitCpe($, { raw: 'turn.step', name: 'session.modelChanged', model, character: who, data: { model } })   // 发统一事件
  }
  // ↑ 新增结束；以下全部原样
  const old = actors.get(sid)                               // 这个会话之前在演的角色
  if (old === who) return                                   // 角色没变：到此为止（原样；注意 modelChanged 在这之前已发——同角色换模型也要报）
  actors.set(sid, who)                                      // 记住新角色（原样）
  // 换了角色：这个会话从原来那个角色的多会话记录里拿掉，免得那边留着一张「还在忙」的卡片（原样）
  if (old) await dropSession($, old, sid)
  // 桌宠切到 Claude 的 App 时按它换角色（和 DeepSeek Harness、WorkBuddy 的 <宿主>-host.json 一样）（原样）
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
type State = { pose: string; event: string; tool: string; ts: number }
async function setState($: EngineInterface, state: State, cpe?: Cpe): Promise<void> {
  await write($, 'seen-claude-mod', Math.floor(Date.now() / 1000)).catch(() => {})   // 心跳（原样）
  let sid = ''
  try { sid = await $.session.id() } catch {}
  const who = actors.get(sid) ?? ID
  const client = await clientOf($)
  await write($, `${who}-state.json`, state)          // 主文件（原样，:140）
  // 主文件写成功后追加 CPE（入队即返回，不拖慢；raw 用引擎事件名，pose/tool 取状态值）
  if (cpe) emitCpe($, { ...cpe, pose: state.pose, tool: state.tool })
  await write($, `${who}@${client}-state.json`, { ...state, client }).catch(() => {})   // @client 份（原样）
  ledger($, state.event, state.tool, sid, 'shown', `${who} ${state.pose}`)              // 账本（原样）
  try {
    const file = `${await stateDir($)}/${who}-sessions.json`
    let known: Record<string, { pose: string; event: string; ts: number; client?: string }> = {}
    try { known = JSON.parse(await $.fs.read(file)) } catch {}
    known[sid] = { pose: state.pose, event: state.event, ts: state.ts, client }
    const now = Date.now() / 1000
    for (const k of Object.keys(known)) if (now - known[k].ts > 600) delete known[k]
    await $.fs.write(file, JSON.stringify(known))
  } catch {}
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

function poseForTool(tool: string): string {
  const t = tool.toLowerCase()
  if (t === 'askuserquestion') return 'asking'  // 停下来问你问题、让你选选项
  if (/image_gen|imagegen|generate_image|draw|paint/.test(t)) return 'drawing'
  if (/read|grep|glob|list|view|cat/.test(t)) return 'reading'
  if (/write|edit|patch|replace|create/.test(t)) return 'writing'
  if (/web|fetch|browse|search|http/.test(t)) return 'searching'
  if (/agent|task|subagent|delegate/.test(t)) return 'delegating'
  return 'running'
}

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
    // 各事件注册处的 `setState` 调用补 `cpe` 参数 
    await setState($, { pose: 'idle', event: 'SessionStart', tool: '', ts: Date.now() / 1000 }, { raw: 'session.start' })
    const usage = await $.session.usage()
    const q = quotaOf(usage.rateLimits)
    if (q) await write($, `${ID}-quota.json`, q)
    return next(e)
  })

  on('prompt.submit', async ($, e, next) => {
    void ensurePet($).catch(() => {})
    tools = 0
    // 各事件注册处的 `setState` 调用补 `cpe` 参数 
    await setState($, { pose: 'listening', event: 'UserPromptSubmit', tool: '', ts: Date.now() / 1000 }, { raw: 'prompt.submit' })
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
    // 各事件注册处的 `setState` 调用补 `cpe` 参数 
    await setState($, { pose: poseForTool(e.tool), event: 'PreToolUse', tool: e.tool, ts: Date.now() / 1000 }, { raw: 'tool.call', name: 'tool.pre' })
    const r = await next(e)
    const failed = 'deny' in r && r.deny !== undefined ? true : r.isError === true
    // 各事件注册处的 `setState` 调用补 `cpe` 参数 
    await setState($, { pose: failed ? 'oops' : 'thinking', event: 'PostToolUse', tool: e.tool, ts: Date.now() / 1000 }, { raw: 'tool.call', name: 'tool.post', ok: !failed })
    return r
  })

  on('turn.complete', async ($, e, next) => {
  const r = await next(e)                     // 先把事件交给下一棒，拿到处理结果
  const turnTools = tools                     // 清零前记下本轮工具数（turnEnd 的 data 要用）
  const pose = e.reason === 'answer'          // 按结束原因选姿态：
    ? (turnTools >= BIG_JOB_TOOLS ? 'proud' : 'happy')   // 正常作答：干了不少活→得意，否则→开心
    : e.reason === 'aborted' ? 'surprised' : 'oops'      // 被打断→惊讶；其余（出错）→哎呀
  tools = 0                                   // 本轮工具计数清零，下一轮从头数
  await setState($, { pose, event: 'Stop', tool: '', ts: Date.now() / 1000 },   // 写桌宠状态（原字段不变）
    { raw: 'turn.complete',                   // CPE 信封：raw 用引擎事件名
      name: e.reason === 'aborted' ? 'session.interrupt'      // 统一名：打断→interrupt
        : e.reason === 'answer' ? 'session.turnEnd'           // 正常作答→turnEnd
        : 'session.turnError',                              // 其余→turnError
      ok: e.reason === 'answer' ? true : e.reason === 'aborted' ? undefined : false,   // 成功true/打断不定/出错false
      data: e.reason === 'answer' ? { tools: turnTools, big: turnTools >= BIG_JOB_TOOLS } : undefined })   // 仅正常作答带工具数
  return r                                    // 把下一棒的结果原样交回上游
})

  // 要你授权 / MCP 要你填表：只认真的弹到你面前的那一刻（和标准钩子一样用 Notification）。
  // 不用 tool.check 的「ask」判定：auto 模式、PreToolUse 钩子会在弹框前自动放行，那样她干活时会一直举着选项卡
  on('classic.Notification', async ($, e, next) => {
    const kind = String(e.notification_type ?? '').toLowerCase()
    if (kind === 'permission_prompt' || kind === 'elicitation_dialog')
      // 各事件注册处的 `setState` 调用补 `cpe` 参数
      await setState($, { pose: 'asking', event: 'Notification', tool: '', ts: Date.now() / 1000 }, { raw: 'classic.Notification' })
    return next(e)
  })

  // 压缩上下文（/compact 或自动）：只管主对话，后台预先压缩（precompute）和子任务的不算
  on('session.compact', async ($, e, next) => {
    const shown = (e.trigger === 'manual' || e.trigger === 'auto') && !e.agentId   // 只认主对话的手动/自动压缩；预压缩、子任务忽略
    if (shown) await setState($, { pose: 'compact', event: 'PreCompact', tool: '', ts: Date.now() / 1000 },   // 压缩前：埋头整理姿态（
      { raw: 'session.compact', name: 'session.compactStart' })                    // CPE 信封：统一名 compactStart
    const r = await next(e)                     // 把事件交给下一棒，拿到处理结果
    // 自动压缩发生在一轮中途，压完接着干活；手动 /compact 压完这一轮就结束了，后面不会再有 Stop，得自己收尾
    if (shown) await setState($, e.trigger === 'manual'
      ? { pose: 'happy', event: 'Stop', tool: '', ts: Date.now() / 1000 }          // 手动：开心收尾
      : { pose: 'thinking', event: 'PostCompact', tool: '', ts: Date.now() / 1000 },   // 自动：回到思考继续干活
      { raw: 'session.compact', name: e.trigger === 'manual' ? 'session.turnEnd' : 'session.compactEnd',   // 手动→turnEnd（自己收尾），自动→compactEnd
        ok: e.trigger === 'manual' ? true : undefined })                           // 手动算成功结束；自动只是中途插曲，不定成败
    return r                                    // 把下一棒的结果原样交回上游
  })

  on('session.measure', async ($, e, next) => {
    const q = quotaOf(e.rateLimits.map(l => ({ kind: l.kind, percentUsed: l.percentUsed, resetsAt: l.resetsAt })))
    if (q) await write($, `${ID}-quota.json`, q)
    return next(e)
  })
}
