// CrossPet × DeepSeek Harness
// - 监听 Harness 的工作事件（收到消息 / 调工具 / 子任务 / 一轮结束），写 <状态目录>/<角色>-state.json
//   Harness 能接好几家模型：按会话实际在用的模型选角色（DeepSeek / GPT / Claude / Gemini），
//   另按客户端写一份 <角色>@deepseek-state.json（带 client，多桌宠用）；当前角色另外记在 deepseek-host.json，桌宠切到 Harness 窗口时按它换角色
// - 每 1 分钟查一次余额（发消息、一轮结束时也查，30 秒内只查一次）（有 API Key 用 Key；没有就用 Harness 里登录的账号），写 <状态目录>/deepseek-quota.json
// - 跟着 AI 出现：Harness 启动、新会话、发消息时，桌宠没开着就把它打开（用户从菜单退出后到 Harness 重开前不管；在设置 / 插件配置 autostart: false 里关掉了也不管）
// 状态目录默认 /tmp/crosspet，可在插件配置里改 stateDir。插件只观察，不改变 DeepSeek 的任何行为。
import { createHash } from "node:crypto";   // CPE 会话哈希 sha1 前 6 位
import { appendFile, mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { existsSync, readFileSync, statSync } from "node:fs";
import { spawn } from "node:child_process";
import { join } from "node:path";
import { homedir } from "node:os";
import { lowThresholds, summarize } from "./balance.js";
import { writeAtomic } from "./atomic.js";

export const name = "crosspet";
export const inject = ["credentials"];

let TABLE_DIR = null;                        // 共享表所在数据目录，apply 里赋值
const _tableCache = new Map();               // 表缓存：name → {mtime, data}，mtime 变了才重读
const ID = "deepseek";
const CLIENT = "deepseek";   // 多桌宠按「角色 + 客户端」各站一只：Harness 本身就是一个客户端（同 crosspet-hook.py 的 detect_client 用接入名）
const PLUGIN_VERSION = "1.3.15";  // 出现在 deepseek-plugin.json 里，用来确认跑的是哪一版插件。必须是三段的合法版本号（同步写进 package.json，Harness 装插件时会校验）
const BIG_JOB_TOOLS = 8;
const BALANCE_EVERY_MS = 60 * 1000;   // 定时查余额：充了值、没再对话，最多等 1 分钟（以前 10 分钟，用户充值后半天没变）。只是要一次账户余额，不耗 token

/** 读共享表（数据目录 pose-map.json / model-map.json）；缓存+mtime 失效，读不到返回 null（调用方回退内置）。
 * 输入：name 表文件名。输出：解析后的对象或 null。副作用：读一次小 JSON（mtime 未变则用缓存）。 */
function loadTable(name) {
  try {
    const p = join(TABLE_DIR, name);
    const st = statSync(p);                          // mtime 失效判断
    const c = _tableCache.get(name);
    if (c && c.mtime === st.mtimeMs) return c.data;  // 没变就用缓存
    const data = JSON.parse(readFileSync(p, "utf8"));
    _tableCache.set(name, { mtime: st.mtimeMs, data });
    return data;
  } catch { return null; }                           // 读不到 → null → 回退内置
}

/** pose 规则匹配（同钩子 _pose_rule_match）：substring/prefix/regex/equals + input_substring。输入：rule、t、input。输出：bool。 */
function poseRuleMatch(r, t, input) {
  const vals = Array.isArray(r.value) ? r.value : [r.value];
  switch (r.match) {
    case "equals": return vals.includes(t);
    case "prefix": return vals.some((v) => t.startsWith(v));
    case "substring": return vals.some((v) => t.includes(v));
    case "regex": return vals.some((v) => new RegExp(v).test(t));
    case "input_substring": return vals.some((v) => input.includes(v));
    default: return false;
  }
}

/** model 规则匹配：contains/prefix/equals 任一命中。输入：rule、s 小写串。输出：bool。 */
function modelRuleMatch(r, s) {
  const arr = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
  return arr(r.contains).some((k) => s.includes(k)) || arr(r.prefix).some((k) => s.startsWith(k)) || arr(r.equals).includes(s);
}

/** 工具名 → 姿态。优先读共享表 pose-map.json，读不到回退内置（旧装机不坏）。输入：name、args。输出：姿态名。 */
function poseForTool(name, args) {
  const t = String(name ?? "").toLowerCase();
  const input = (() => { try { return JSON.stringify(args ?? "").toLowerCase(); } catch { return ""; } })();
  if (t === "ask_user_question" || t === "ask_user") return "asking";  // 停下来问你问题、让你选选项
  if (t === "exit_plan_mode") return "asking";  // 交了计划，等你点「批准 / 继续规划」（#78）；你点完工具才返回，post-execute 会换回思考
  const table = loadTable("pose-map.json");
  if (table && Array.isArray(table.rules)) {
    for (const r of table.rules) if (poseRuleMatch(r, t, input)) return String(r.pose || "running");
    return "running";
  }
  // ---- 内置回退（v1.4.3 原规则）----
  if (t === "ask_user_question" || t === "ask_user") return "asking";
  if (/image_gen|imagegen|generate_image|draw|paint/.test(t) || input.includes("image_gen")) return "drawing";
  if (/read|grep|glob|list|view|cat/.test(t)) return "reading";
  if (/write|edit|patch|replace|create/.test(t)) return "writing";
  if (/web|fetch|browse|search|http/.test(t)) return "searching";
  if (/agent|task|subagent|delegate/.test(t)) return "delegating";
  return "running";
}

// （原批注）模型 → 角色：先看模型名，再看 provider 名（provider 是用户自己起的路由名，可能叫什么都有），都认不出算 DeepSeek。
// 插件配置里的 characters 可以覆盖，比如 { "my-gateway": "gpt" }（键是 provider 或模型名）
/** 模型/服务商 → 角色。custom（插件配置 characters）覆盖最高优先级；其次共享表 model-map.json；
 * 读不到表回退内置。都认不出由 DeepSeek 自己演。输入：provider、model、custom。输出：角色 id。 */
function characterFor(provider, model, custom = {}) {
  const p = String(provider ?? ""), m = String(model ?? "");
  if (custom[m]) return custom[m];                 // 用户自定义覆盖，最高优先级（保留 dsh 独有能力）
  if (custom[p]) return custom[p];
  const table = loadTable("model-map.json");
  if (table && Array.isArray(table.rules)) {
    const ov = table.overrides || {};              // 共享用户覆盖层，次于 custom
    for (const s of [m, p]) {
      const k = Object.keys(ov).find((k) => k && (s === k || s.toLowerCase().includes(k.toLowerCase())));
      if (k) return ov[k];
    }
    for (const s of [m.toLowerCase(), p.toLowerCase()])   // 模型名、服务商名都查（dsh 特性）
      for (const r of table.rules) if (modelRuleMatch(r, s)) return r.character;
    return ID;                                     // 认不出 → deepseek 兜底（dsh 特性）
  }
  // ---- 内置回退（v1.4.3 原 dsh 规则，含 vertex/zai-/x-ai 等与 deepseek 兜底）----
  for (const s of [m.toLowerCase(), p.toLowerCase()]) {
    if (/deepseek/.test(s)) return "deepseek";
    if (/glm|zhipu|bigmodel|chatglm|z-ai|zai-/.test(s)) return "glm";
    if (/qwen|dashscope|bailian|tongyi/.test(s)) return "qwen";
    if (/kimi|moonshot/.test(s)) return "kimi";
    if (/doubao/.test(s)) return "doubao";
    if (/minimax|^abab/.test(s)) return "minimax";
    if (/grok|x-ai|xai/.test(s)) return "grok";
    if (/claude|anthropic/.test(s)) return "claude";
    if (/gemini|google|vertex/.test(s)) return "gemini";
    if (/gpt|codex|openai|chatgpt|(^|[^a-z])o[1-9]/.test(s)) return "gpt";
  }
  return ID;
}

function failed(result) {
  if (!result || typeof result !== "object") return false;
  return result.isError === true || result.is_error === true || result.ok === false;
}

export function apply(ctx, config = {}) {
  const data = process.env.CROSSPET_DATA_DIR || join(process.env.LOCALAPPDATA || join(homedir(), "AppData", "Local"), "CrossPet");
  const dir = config.stateDir || process.env.CROSSPET_STATE_DIR || (process.platform === "win32" ? join(data, "state") : "/tmp/crosspet");
  const lowBalance = lowThresholds(config.lowBalance);  // 按币种的门槛，见 balance.js
  let tools = 0;
  let lastSession = null;                    // 【改动①】最近一次 session/event 带来的会话对象（P08：给取不到会话的事件调用处补 sid 用）

  let writes = 0;
  async function writeNow(file, data) {
    await mkdir(dir, { recursive: true });
    // 临时文件名每次不同：几次写入同时发生时（比如启动时查两次余额、连续的工作事件）不会互相抢同一个文件
    const tmp = join(dir, `.${file}.${process.pid}.${++writes}`);
    await writeAtomic(join(dir, file), JSON.stringify(data), tmp, { writeFile, rename, unlink });   // 改名撞上桌宠在读时重试、临时文件一定删掉（#62）
  }
  // 同一个文件的写入按先后排队：不排队时两次写入同时进行、谁最后改名落盘不一定，
  // 比如一轮开头写的「听」可能晚于换模型后的收尾落盘，把她盖回「听」（测试里约七次一次）
  const queues = new Map();
  function writeJson(file, data) {
    const next = (queues.get(file) || Promise.resolve()).catch(() => {}).then(() => writeNow(file, data));
    queues.set(file, next);
    next.finally(() => { if (queues.get(file) === next) queues.delete(file) }).catch(() => {});
    return next;
  }
  // 当前在用的模型对应的角色：每条会话事件都看一眼会话的请求路由（和 Harness 自带插件一样用 requestContext）
  const custom = config.characters && typeof config.characters === "object" ? config.characters : {};
  let character = ID;
  // 最近一次请求走的服务商：记在 <状态目录>/deepseek-host.json，Harness 重新打开、还没发消息时先按上次的算
  let provider = null;
  try { provider = JSON.parse(readFileSync(join(dir, `${ID}-host.json`), "utf8")).provider || null; } catch {}
  function noteRoute(session) {
    lastSession = session ?? lastSession;    // 【改动③】每条 session/event 都经过这里，顺手记下当前会话；空事件不清掉上一个（供各调用处补 sid）
    let route;
    try { route = session?.requestContext?.(); } catch { return; }
    if (!route?.provider && !route?.model) return;
    const next = characterFor(route.provider, route.model, custom);
    const switched = route.provider && route.provider !== provider;
    if (switched) {
      provider = route.provider;
      publishQuota();   // 换了服务商：余额该显示还是该藏起来
    }
    if (next === character && !switched) {
      writeJson(`${ID}-host.json`, { character, provider: route.provider ?? "", model: route.model ?? "", ts: Date.now() / 1000 }).catch(() => {});
      return;
    }
    const prev = character;
    character = next;
    writeJson(`${ID}-host.json`, { character, provider: route.provider ?? "", model: route.model ?? "", ts: Date.now() / 1000 })
      .catch(() => {});
    // 中途换了模型：一轮开头（agent/pre-step 不带会话，看不到换了模型）已经记到了换下来的那个角色身上，
    // 后面的工具、完成都记到新角色，换下来的就一直停在听 / 思考。别的会话还在用她干活时不动她
    if (next !== prev && !busyElsewhere(prev, session?.id)) state("idle", "Stop", "", prev);
  }
  function busyElsewhere(who, sid) {
    const now = Date.now() / 1000;
    return Object.entries(perChar[who] || {}).some(([id, s]) => id !== sid && s.event !== "Stop" && now - s.ts < 600);
  }

  let seenAt = 0;
  let clientChain = Promise.resolve();
  /** 【改动④】写状态。meta={raw,sid,turn,ok,name,data}：raw 供 CPE，sid/turn 补进主纸条（从调用处传入）。
   * 输入：pose、event、tool、who、meta。输出：无。副作用：写主纸条+@client 份、心跳、账本、（主文件成功后）CPE。 */
  function state(pose, event, tool = "", who = character, meta = {}) {   // 【改动④】新增第 5 参 meta，默认空对象（不传=旧行为）
    if (Date.now() - seenAt > 10000) {       // 心跳：最近一次收到消息（桌宠记下来，设置和反馈里看）（原样）
      seenAt = Date.now();
      mkdir(dir, { recursive: true }).then(() => writeFile(join(dir, "seen-deepseek"), String(Math.floor(seenAt / 1000)))).catch(() => {});
    }
    ledger(event, tool, "shown", `${who} ${pose}`);                               // 账本（原样）
    // 【改动④】主纸条补 host/session/turn（原来只有 pose/event/tool/ts）；session 用原始 id（状态文件协议同钩子），CPE 里才哈希
    const s = { pose, event, tool, ts: Date.now() / 1000, host: ID, session: meta.sid || "", turn: meta.turn || "" };
    const warn = (e) => ctx.logger?.warn?.(`crosspet: 写状态失败 ${String(e)}`);   // 失败只记警告（原样）
    const mainRaw = writeJson(`${who}-state.json`, s);                            // 【改动④】留住原始 Promise（原来直接 .catch）
    const main = mainRaw.catch(warn);                                             // 给 @client 份用的已兜错版本（原样语义）
    // 【改动④】主文件写成功后追加 CPE（mainRaw 成功才 then；失败跳过，不影响 @client 份）
    if (meta && meta.raw) mainRaw.then(() => appendCpe(meta, who, pose, tool)).catch(() => {});
    // @client 份（原样：主文件写完再写，单独排队；现在继承 s 的 host/session/turn）
    clientChain = clientChain.then(() => main).then(() => writeJson(`${who}@${CLIENT}-state.json`, { ...s, client: CLIENT })).catch(warn);
  }


  // ---- 跟着 AI 出现 ----
  // 桌宠在跑时把自己的进程号写在 <状态目录>/pet.pid；从菜单手动退出时在数据目录写 user-quit（Harness 重开或重启电脑后作废），
  // 设置里关掉时写 ai-autostart-off。用独立进程打开（detached），Harness 退出时桌宠不会被一起关掉
  const appData = process.platform === "win32"
    ? data
    : process.platform === "linux"
      ? join(process.env.XDG_DATA_HOME || join(homedir(), ".local", "share"), "crosspet")
      : join(homedir(), "Library", "Application Support", "CrossPet");
  TABLE_DIR = config.dataDir || process.env.CROSSPET_DATA_DIR || appData;   // 【改动①】共享表在数据目录（integrate.py 复制）；必须在 appData 定义之后赋值

  // ---- 事件记录（反馈「AI 干活时她没反应」用）：数据目录 events/deepseek.jsonl，格式和 crosspet-hook.py 一样（见 docs/架构.md「记录」）。
  // 只记事件名、工具名、结果，不记消息和工具参数；只留最近 200 行。插件只有一个进程，按顺序排队写就行
  const ledgerDir = join(config.dataDir || (process.env.CROSSPET_DATA_DIR ? data : appData), "events");
  let ledgerChain = Promise.resolve();
  function ledger(ev, tool, result, detail) {
    const line = JSON.stringify({ t: Math.round(Date.now() / 10) / 100, ev, tool: String(tool || "").toLowerCase().slice(0, 60), sid: "", turn: false, result, detail });
    const file = join(ledgerDir, `${ID}.jsonl`);
    ledgerChain = ledgerChain.then(async () => {
      await mkdir(ledgerDir, { recursive: true });
      await appendFile(file, line + "\n");
      const rows = (await readFile(file, "utf8")).split("\n").filter(Boolean);
      if (rows.length > 240) {
        const tmp = join(ledgerDir, `.${ID}.${process.pid}.tmp`);
        await writeAtomic(file, rows.slice(-200).join("\n") + "\n", tmp, { writeFile, rename, unlink });
      }
    }).catch(() => {});   // 记录写不了不能影响插件本身
  }

  // 【改动②】---- 统一事件流（CPE）：dsh Cordis 事件名 → 统一名；串行链排队（单进程，同 ledger 写法），滚动 400，写失败静默 ----
  // 已知限制（如实标注，P06）：追加用 appendFile（只在文件尾接一行，不整写，日常不碰别的进程写的行）；
  // 但滚动重写无跨进程锁——极端并发下重写可能覆盖其他进程（钩子/另一宿主）刚追加的行，
  // 与钩子 .events-stream.lock 0.15s 锁语义存在已知偏差。缓解：重写仅在超过 CPE_MAX(480) 行时触发。
  const CPE_KEEP = 400, CPE_MAX = 480;       // 滚动：留 400 行，超 480 才触发重写
  const DSH_CPE_MAP = {                      // Cordis 事件名 → 统一名映射表
    "agent/created": "session.start", "agent/pre-step": "session.prompt",
    "tools/pre-execute": "tool.pre", "tools/post-execute": "tool.post",
    "agent/turn-stopping": "session.turnEnd", "approval/request": "session.waitUser",
    "subagent/start": "subagent.start", "subagent/end": "subagent.stop",
    "compaction/start": "session.compactStart", "compaction/end": "session.compactEnd",
  };
  const CPE_DATA_WHITELIST = new Set(["tools", "big", "via", "source", "model", "reason"]);   // data 只留白名单键（隐私红线）
  let cpeChain = Promise.resolve(), cpeSeq = 0;   // CPE 串行链 + 序号（拼唯一 id 用）
  /** 追加一条 CPE 到 <状态目录>/events.jsonl（主状态写成功后调用）。输入：meta{raw,sid,turn,ok,name,data}、who、pose、tool。
   * 输出：无（入队）。副作用：追加一行 JSONL、滚动 400、session 哈希前 6 位、data 白名单过滤；失败静默。 */
  function appendCpe(meta, who, pose, tool) {
    const name = meta.name || DSH_CPE_MAP[meta.raw];   // 统一名：覆写优先（turn/end 的 aborted/error），否则查表
    if (!name) return;                               // 未知不进流
    const now = Date.now() / 1000;                   // 事件秒级时间戳
    cpeSeq += 1;                                     // 序号自增
    const data = {};                                 // 白名单过滤后的 data
    for (const [k, v] of Object.entries(meta.data || {})) if (CPE_DATA_WHITELIST.has(k)) data[k] = v;   // 只收白名单键
    const env = {                                    // 统一事件信封
      v: 1, id: `${Date.now()}-${process.pid}-${cpeSeq}`, ts: now, name, raw: meta.raw,   // 版本/唯一id/时间/统一名/原名
      host: ID, client: CLIENT, character: who, model: meta.model || "",   // 宿主/客户端/角色/模型
      session: meta.sid ? createHash("sha1").update(String(meta.sid)).digest("hex").slice(0, 6) : "",   // 会话只落 sha1 前 6 位
      turn: meta.turn || "", tool: String(tool || "").toLowerCase(), pose: pose || "", data,   // dsh 无显式轮次 id，turn 传空
    };
    if (meta.ok !== undefined) env.ok = meta.ok;     // 成败：明确给了才带
    const line = JSON.stringify(env);                // 一行 JSONL
    const file = join(dir, "events.jsonl");          // 事件流写状态目录（不是数据目录）
    cpeChain = cpeChain.then(async () => {           // 排队写（同 ledger 写法）
      await mkdir(dir, { recursive: true });         // 状态目录可能还没建（首条事件）
      await appendFile(file, line + "\n");           // 追加为主：只在文件尾接一行，不整读整写
      const rows = (await readFile(file, "utf8")).split("\n").filter(Boolean);   // 读回只为数行数
      if (rows.length > CPE_MAX) {                   // 滚动重写仅超长（>480 行）时触发：截回最近 400（原子替换，复用 writeAtomic）
        const tmp = join(dir, `.events-stream.${process.pid}.tmp`);   // pid 临时文件，避免同进程互踩
        await writeAtomic(file, rows.slice(-CPE_KEEP).join("\n") + "\n", tmp, { writeFile, rename, unlink });   // 无跨进程锁，极端并发可能丢行（已知偏差）
      }
    }).catch(() => {});                              // 事件流写不了不能影响插件本身
  }

  let lastEnsure = 0;
  function noteAutostart(source, result) {  // 写进 <状态目录>/autostart.txt，排查「为什么没出来」用
    const at = new Date().toLocaleString("zh-CN", { hour12: false });
    // Windows 上带 BOM：系统自带的 PowerShell 5 没有 BOM 就按 GBK 读，中文会乱码
    const bom = process.platform === "win32" ? "\ufeff" : "";
    mkdir(dir, { recursive: true }).then(() => writeFile(join(dir, "autostart.txt"), `${bom}${at} deepseek ${source}：${result}\n`)).catch(() => {});
  }
  function ensurePet(source) {
    if (config.autostart === false) return noteAutostart(source, "不打开：插件配置里 autostart 是 false");
    if (Date.now() - lastEnsure < 30000) return;
    lastEnsure = Date.now();
    try {
      // 手动退出过：Harness 是在那之后才打开的（关掉重开过、或者重启过电脑）就作废，否则先不管
      const quitFlag = join(appData, "user-quit");
      if (existsSync(quitFlag)) {
        const hm = (ms) => new Date(ms).toLocaleTimeString("zh-CN", { hour12: false });
        const started = Date.now() - process.uptime() * 1000, quitAt = statSync(quitFlag).mtimeMs;
        if (started < quitAt)
          return noteAutostart(source, `不打开：从菜单手动退出过，Harness 是在那之前就开着的（Harness 打开于 ${hm(started)}，退出于 ${hm(quitAt)}）`);
      }
      if (existsSync(join(appData, "ai-autostart-off"))) return noteAutostart(source, "不打开：设置里关掉了「AI 开始工作时自动出现」");
      try {
        process.kill(Number(readFileSync(join(dir, "pet.pid"), "utf8").trim()), 0);
        return noteAutostart(source, "已经在跑");
      } catch (e) {
        if (e?.code === "EPERM") return noteAutostart(source, "已经在跑");
      }
      let child;
      if (process.platform === "win32") {
        const local = process.env.LOCALAPPDATA || join(homedir(), "AppData", "Local");
        let exe = join(local, "Programs", "CrossPet", "CrossPet.exe");
        try {
          const chosen = readFileSync(join(local, "CrossPet", "windows-install-path.txt"), "utf8").trim();
          if (/^[a-z]:[\\/]/i.test(chosen) && /[\\/]CrossPet\.exe$/i.test(chosen) && statSync(chosen).isFile()) exe = chosen;
        } catch { }
        if (!existsSync(exe)) return noteAutostart(source, `不打开：没找到 ${exe}`);
        // 交给资源管理器打开（和从开始菜单打开一样），不带上 Harness 的进程环境；理由同 crosspet-hook.py 的 ensure_pet
        const explorer = join(process.env.SystemRoot || "C:\\Windows", "explorer.exe");
        child = spawn(explorer, [exe], { detached: true, stdio: "ignore" });
      } else if (process.platform === "darwin") {
        child = spawn("/usr/bin/open", ["-g", "-b", "io.github.crosspet"], { detached: true, stdio: "ignore" });
      } else if (process.platform === "linux") {
        const localBin = join(homedir(), ".local", "bin", "crosspet");
        const cmd = existsSync(localBin) ? localBin : "crosspet";
        child = spawn(cmd, [], { detached: true, stdio: "ignore" });
      } else return;
      child.on("error", (e) => noteAutostart(source, `打开失败：${String(e?.message ?? e)}`));
      child.unref();
      noteAutostart(source, "已打开");
    } catch (e) {
      noteAutostart(source, `出错：${String(e?.message ?? e)}`);
      ctx.logger?.warn?.(`crosspet: 打开桌宠失败 ${String(e?.message ?? e)}`);
    }
  }
  ctx.effect(() => {
    const timer = setTimeout(() => ensurePet("Harness 启动"), 2500);  // 稍微错开 Harness 自己的启动
    return () => clearTimeout(timer);
  }, "crosspet: open pet with Harness");

  // 【改动⑤】以下各事件注册：state 调用统一补第 5 参 meta（raw=Cordis 原名；sid 用 lastSession?.id 近似补齐，P08）。
  // 引擎回调（agent/*、tools/*、approval、subagent）不带会话对象，只有 session/event 自带——所以用最近会话近似；
  // 多对话并行时可能记到最近活跃的那个头上（如实标注的局限）。noteSession/sessions 卡片逻辑完全不动。
  ctx.on("agent/created", () => { state("idle", "SessionStart", "", character, { raw: "agent/created", sid: lastSession?.id }); ensurePet("新会话"); });   // 【改动⑤】补 meta；新会话首条事件时 lastSession 可能还是旧值/空，取到多少记多少
  ctx.on("agent/pre-step", async ({ messages }, next) => {
    if (messages?.length) {
      ensurePet("发消息");
      tools = 0;
      state("listening", "UserPromptSubmit", "", character, { raw: "agent/pre-step", sid: lastSession?.id });   // 【改动⑤】补 meta（引擎此回调不带会话，用最近会话补）
      pollBalanceSoon();   // 充完值回来一说话，余额马上跟上
    }
    return next();
  });
  ctx.on("tools/pre-execute", async (exec, next) => {
    tools += 1;
    state(poseForTool(exec.name, exec.arguments), "PreToolUse", String(exec.name ?? ""), character, { raw: "tools/pre-execute", sid: lastSession?.id });   // 【改动⑤】补 meta
    return next();
  });
  ctx.on("tools/post-execute", async (exec, result, next) => {
    state(failed(result) ? "oops" : "thinking", "PostToolUse", String(exec.name ?? ""), character,
      { raw: "tools/post-execute", name: failed(result) ? "tool.fail" : "tool.post", ok: !failed(result), sid: lastSession?.id });   // 【改动⑤】补 meta：失败覆写统一名 tool.fail
    return next();
  });
  ctx.on("agent/turn-stopping", () => {
    const n = tools;                         // 【改动⑤】清零前记下本轮工具数
    state(tools >= BIG_JOB_TOOLS ? "proud" : "happy", "Stop", "", character,
      { raw: "agent/turn-stopping", ok: true, data: { tools: n, big: n >= BIG_JOB_TOOLS }, sid: lastSession?.id });   // 【改动⑤】补 meta（统一名查表=session.turnEnd）
    tools = 0;
    pollBalanceSoon();   // 这一轮花掉的钱
  });
  // 要你授权：只旁听，决定原样交回给 Harness。自动放行的请求也会经过这里，
  // 所以超过 0.4 秒还没答复（真的在等人）才换成等你回答的表情，免得干活时一闪一闪
  ctx.on("approval/request", async (_request, next) => {
    const waiting = setTimeout(() => state("asking", "PermissionRequest", "", character, { raw: "approval/request", sid: lastSession?.id }), 400);   // 【改动⑤】补 meta；定时器触发时取当时的最近会话
    try {
      return await next();
    } finally {
      clearTimeout(waiting);
    }
  });
  ctx.on("subagent/start", () => state("delegating", "SubagentStart", "", character, { raw: "subagent/start", sid: lastSession?.id }));   // 【改动⑤】补 meta；子任务归属父会话，记最近主会话
  // 压缩上下文：会话日志里的 compaction/start、compaction/end
  // ---- 多会话：按对话另记 <角色>-sessions.json（{会话id: {pose, event, ts, client}}）----
  // 好几个对话同时在干活时桌宠演「手忙脚乱」，每个对话一张小卡片。全靠 session/event：每条都带着是哪个对话，
  // 一轮开始 / 调工具 / 工具结果 / 请求授权 / 一轮结束都有。子任务（subagent）的会话不算单独的对话
  const perChar = {};      // 角色 → {会话id: 状态}
  const turnTools = {};    // 会话id → 这一轮用了几次工具
  let sessionsDirty = new Set(), sessionsTimer = null;
  function noteSession(session, pose, ev) {
    const header = session?.header;
    if (!session?.id || header?.origin === "subagent" || header?.parentSession !== undefined) return;
    let who = ID;
    try { const r = session.requestContext?.(); if (r?.provider || r?.model) who = characterFor(r.provider, r.model, custom); } catch {}
    const now = Date.now() / 1000;
    for (const [c, map] of Object.entries(perChar)) if (c !== who && map[session.id]) { delete map[session.id]; sessionsDirty.add(c); }   // 中途换了模型
    const map = (perChar[who] ??= {});
    map[session.id] = { pose, event: ev, ts: now, client: CLIENT };
    for (const [k, v] of Object.entries(map)) if (now - v.ts > 600) delete map[k];
    sessionsDirty.add(who);
    // 合并 0.2 秒内的连续事件再写盘
    sessionsTimer ??= setTimeout(() => {
      sessionsTimer = null;
      for (const c of sessionsDirty) writeJson(`${c}-sessions.json`, perChar[c] || {}).catch(() => {});
      sessionsDirty = new Set();
    }, 200);
  }
  function sessionPose(session, event) {
    const sid = session?.id, d = event?.data ?? {};
    switch (event?.type) {
      case "turn/start": turnTools[sid] = 0; return noteSession(session, "listening", "UserPromptSubmit");
      case "step/start": return noteSession(session, "thinking", "PreInvocation");
      case "tool/call":
        turnTools[sid] = (turnTools[sid] || 0) + 1;
        return noteSession(session, poseForTool(d.name, d.arguments), "PreToolUse");
      case "tool/result": return noteSession(session, d.message?.isError || d.error ? "oops" : "thinking", "PostToolUse");
      case "approval/asked": return noteSession(session, "asking", "PermissionRequest");
      case "approval/decided": return noteSession(session, "thinking", "PostToolUse");
      case "compaction/start": return noteSession(session, "compact", "PreCompact");
      case "turn/end": {
        const kind = d.reason?.kind, n = turnTools[sid] || 0;
        delete turnTools[sid];
        return noteSession(session, kind === "aborted" ? "surprised" : kind === "error" ? "oops" : kind === "completed" ? (n >= BIG_JOB_TOOLS ? "proud" : "happy") : "idle", "Stop");
      }
    }
  }

  ctx.on("session/event", (session, event) => {
    noteRoute(session);               // 看路由换角色（内部已加 lastSession 跟踪，见【改动③】）
    try { sessionPose(session, event); } catch {}
    // 一轮结束都会记 turn/end（reason.kind：completed / aborted / error / blocked）；
    // 正常完成由 agent/turn-stopping 处理，这里补上被你打断、出错停下的情况，不然会一直停在思考
    if (event?.type === "turn/end") {
      const kind = event.data?.reason?.kind;
      if (kind === "aborted") { tools = 0; state("surprised", "Stop", "", character, { raw: "session/event", name: "session.interrupt", sid: session?.id }); }   // 【改动⑤】打断→interrupt；回调自带 session，精确
      else if (kind === "error") { tools = 0; state("oops", "Stop", "", character, { raw: "session/event", name: "session.turnError", ok: false, sid: session?.id }); }   // 【改动⑤】出错→turnError
    }
    if (event?.type === "compaction/start") state("compact", "PreCompact", "", character, { raw: "compaction/start", sid: session?.id });   // 【改动⑤】压缩开始（自带 session）
    else if (event?.type === "compaction/end") state("thinking", "PostCompact", "", character, { raw: "compaction/end", sid: session?.id });   // 【改动⑤】压缩结束（自带 session）
  });
  ctx.on("subagent/end", () => state("thinking", "SubagentStop", "", character, { raw: "subagent/end", sid: lastSession?.id }));   // 【改动⑤】补 meta；子任务结束回思考

  // ---- 余额 ----
  // 两条路，都是 Harness 官方接口，Key / 登录凭据都只在 Harness 内部使用，插件只拿到余额数字：
  // 1. 配置了 API Key（模型页填的 sk-…）：用凭据接口取 Key，调官方余额接口（值只在内存里用，不写盘、不打日志）
  // 2. 没有 Key、但在 Harness 里登录了 DeepSeek 账号：调 Harness 自己的账号服务 deepseekAccount.getBalance
  // 账号服务不是每个版本都有：用 ctx.inject 声明成「有就用」，没有时插件照常工作
  let account = null;
  try {
    ctx.inject(["deepseekAccount"], (sub) => {
      account = sub.deepseekAccount;
      sub.effect(() => {
        pollBalance();
        return () => { account = null; };
      }, "crosspet: account balance");
    });
  } catch (e) {
    // 万一这个版本的 Harness 不支持：只是少了「用账号查余额」，工作状态和用 Key 查余额照常
    ctx.logger?.warn?.(`crosspet: 账号服务不可用 ${String(e?.message ?? e)}`);
  }

  // 余额只属于 DeepSeek 官方的两个服务商（登录的账号、填的 API Key）。正在用别家的服务商
  // （OpenCode Go、OpenRouter、自定义网关……）时官方余额跟她干活没关系：不显示，也不因为余额低没精神。
  // 只做转发、扣的还是官方账号的网关（#55 @suiahae：本机的 Magpie），在插件配置 officialProviders 里加上它的名字就照样显示
  const OFFICIAL = new Set(["deepseek-account", "deepseek-official",
    ...(Array.isArray(config.officialProviders) ? config.officialProviders.filter((p) => typeof p === "string" && p) : [])]);
  let lastQuota = null;
  function publishQuota() {
    // hidden：查没查到都写成空时，看得出是这条规矩藏的（#55：以前分不清是没查到还是故意不显示）
    if (provider && !OFFICIAL.has(provider)) return writeJson(`${ID}-quota.json`, { text: "", low: false, hidden: "provider", provider }).catch(() => {});
    if (lastQuota) return writeJson(`${ID}-quota.json`, lastQuota).catch(() => {});
    return Promise.resolve();
  }
  const setQuota = (q) => { lastQuota = q; return publishQuota(); };

  // entries：[{ currency, amount }]。显示、余额低、充值比对的规则都在 balance.js（两条路共用）
  const show = (entries, available = true) => {
    const q = summarize(entries, { available, low: lowBalance });
    return q ? setQuota(q).then(() => "ok") : "no-balance";
  };

  async function balanceByKey() {
    const hit = await ctx.credentials.resolve("DEEPSEEK_API_KEY");
    if (!hit?.value) return "no-key";
    const res = await fetch("https://api.deepseek.com/user/balance", {
      headers: { Authorization: `Bearer ${hit.value}`, Accept: "application/json" },
    });
    if (!res.ok) return `HTTP ${res.status}`;
    const body = await res.json();
    // 有人民币也有美元时一次返回两项，顺序不固定（#10）：全部按币种读，不取第 0 项
    const infos = Array.isArray(body?.balance_infos) ? body.balance_infos : [];
    return show(infos.map((i) => ({ currency: i?.currency, amount: i?.total_balance })), body?.is_available !== false);
  }

  async function balanceByAccount() {
    if (!account?.getBalance) return "no-account";
    const r = await account.getBalance({
      version: "crosspet", locale: "zh-CN", timezoneOffsetSeconds: -new Date().getTimezoneOffset() * 60,
    });
    if (r === null) return "not-signed-in";
    if (r?.status !== "ready") return "failed";
    // 现金钱包 + 赠送钱包，同一币种加在一起，各币种分别显示
    const wallets = [...(r.value || []), ...(r.bonusWallets || [])];
    return show(wallets.map((w) => ({ currency: w?.currency, amount: w?.balance })));
  }

  // 每次查余额都把过程记到 deepseek-plugin.json（只有结果代码，没有 Key / 令牌），
  // 余额不显示时看它就知道卡在哪一步：Harness 的日志不落盘，没有别的办法看
  const diagnose = (info) => writeJson(`${ID}-plugin.json`, { plugin: PLUGIN_VERSION, at: new Date().toISOString(),
    accountService: !!account?.getBalance, ...info }).catch(() => {});

  // 发消息、一轮结束时也查：间隔太近（默认 30 秒内查过）就不再查，连着对话时不会问得太勤。
  // 查余额只是向 DeepSeek 官方要一次账户余额，不消耗 token。balanceGapMs 可在插件配置里改（测试时设 0）
  const balanceGap = typeof config.balanceGapMs === "number" ? config.balanceGapMs : 30 * 1000;
  let lastPollAt = 0;
  function pollBalanceSoon() {
    if (Date.now() - lastPollAt < balanceGap) return;
    pollBalance();
  }

  async function pollBalance() {
    lastPollAt = Date.now();
    let byKey = "not-tried", byAccount = "not-tried";
    try {
      byKey = await balanceByKey().catch((e) => `error: ${String(e?.message ?? e)}`);
      if (byKey !== "ok") byAccount = await balanceByAccount().catch((e) => `error: ${String(e?.message ?? e)}`);
      await diagnose({ apiKey: byKey, account: byAccount });
      if (byKey === "ok" || byAccount === "ok") return;
      if (byKey === "no-key" && ["no-account", "not-signed-in"].includes(byAccount)) {
        // 两样都没有：名牌上说清楚怎么办，别一声不吭
        await setQuota({ text: "余额：请在 Harness 登录账号或填 API Key", low: false });
        return;
      }
      ctx.logger?.warn?.(`crosspet: 查余额失败（API Key：${byKey}，账号：${byAccount}）`);
    } catch (e) {
      await diagnose({ apiKey: byKey, account: byAccount, error: String(e?.message ?? e) });
      ctx.logger?.warn?.(`crosspet: 查余额失败 ${String(e?.message ?? e)}`);
    }
  }
  // 定时查的间隔：插件配置里的 balanceIntervalMs，0 = 不定时查（只在启动、发消息、一轮结束时查），
  // 不写或写错（不是数、负数）按默认每分钟。常开着 Harness、人又不在时可以调慢或关掉（#29，@mkinnqijn）
  const every = config.balanceIntervalMs;
  const balanceInterval = typeof every === "number" && Number.isFinite(every) && every >= 0 ? every : BALANCE_EVERY_MS;
  ctx.effect(() => {
    pollBalance();
    if (balanceInterval === 0) return () => {};
    const timer = setInterval(pollBalance, balanceInterval);
    return () => clearInterval(timer);
  }, "crosspet: balance timer");
}
