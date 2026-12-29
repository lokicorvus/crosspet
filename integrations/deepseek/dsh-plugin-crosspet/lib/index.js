// CrossPet × DeepSeek Harness
// - 监听 Harness 的工作事件（收到消息 / 调工具 / 子任务 / 一轮结束），写 <状态目录>/<角色>-state.json
//   Harness 能接好几家模型：按会话实际在用的模型选角色（DeepSeek / GPT / Claude / Gemini），
//   另按客户端写一份 <角色>@deepseek-state.json（带 client，多桌宠用）；当前角色另外记在 deepseek-host.json，桌宠切到 Harness 窗口时按它换角色
// - 每 1 分钟查一次余额（发消息、一轮结束时也查，30 秒内只查一次）（有 API Key 用 Key；没有就用 Harness 里登录的账号），写 <状态目录>/deepseek-quota.json
// - 跟着 AI 出现：Harness 启动、新会话、发消息时，桌宠没开着就把它打开（用户从菜单退出后到 Harness 重开前不管；在设置 / 插件配置 autostart: false 里关掉了也不管）
// 状态目录默认 /tmp/crosspet，可在插件配置里改 stateDir。插件只观察，不改变 DeepSeek 的任何行为。
import { appendFile, mkdir, readFile, rename, stat, unlink, writeFile } from "node:fs/promises";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { spawn } from "node:child_process";
import { join } from "node:path";
import { homedir } from "node:os";
import { lowThresholds, summarize } from "./balance.js";
import { writeAtomic } from "./atomic.js";
import { keepOtherQuota, mergeSessions, processAlive, readObject, withLock } from "./shared.js";
import {
  FOCUS_PATH,
  FOCUS_STALE_SEC,
  MAX_FOCUS_BODY_BYTES,
  buildFocusScript,
  focusEndpoint,
  hostPortFromUrl,
  isAllowedFocusOrigin,
  isLoopbackHost,
  mergeFocusState,
  resolveWebUrl,
  sanitizeLoopbackClientUrl,
} from "./web.js";

export const name = "crosspet";
export const inject = ["credentials"];

const ID = "deepseek";
const CLIENT = "deepseek";   // 多桌宠按「角色 + 客户端」各站一只：Harness 本身就是一个客户端（同 crosspet-hook.py 的 detect_client 用接入名）
const PLUGIN_VERSION = "1.4.1";  // 出现在 deepseek-plugin.json 里，用来确认跑的是哪一版插件。必须是三段的合法版本号（同步写进 package.json，Harness 装插件时会校验）
const BIG_JOB_TOOLS = 8;
const BALANCE_EVERY_MS = 60 * 1000;   // 定时查余额：充了值、没再对话，最多等 1 分钟（以前 10 分钟，用户充值后半天没变）。只是要一次账户余额，不耗 token
const PROCESS_STARTED_AT = Math.floor(Date.now() / 1000 - process.uptime());   // 供 Windows 宿主校验进程创建时间，防止 PID 复用误判

// >>> pose-map.json 生成的，别手改；改 integrations/pose-map.json 再跑 tools/sync_ai_maps.py >>>
function poseRules(t, input) {
  if (['askuserquestion', 'request_user_input', 'functions.request_user_input', 'ask_user_question', 'ask_user', 'ask_question', 'clarify', 'request_user_input_async', 'functions.request_user_input_async'].includes(t)) return 'asking'
  if (['exit_plan_mode'].includes(t)) return 'asking'
  if (['image_gen', 'imagegen', 'generate_image', 'video_gen', 'draw', 'paint'].some(k => t.includes(k)) || ['image_gen'].some(k => input.includes(k))) return 'drawing'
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
function poseForTool(name, args) {
  const input = (() => { try { return JSON.stringify(args ?? "").toLowerCase(); } catch { return ""; } })();
  return poseRules(String(name ?? "").toLowerCase(), input);
}

// >>> model-map.json 生成的，别手改；改 integrations/model-map.json 再跑 tools/sync_ai_maps.py >>>
function modelRules(m) {
  if (['deepseek'].some(k => m.includes(k))) return 'deepseek'
  if (['glm', 'zhipu', 'chatglm', 'z.ai', 'zai-', 'bigmodel', 'z-ai'].some(k => m.includes(k))) return 'glm'
  if (['qwen', 'dashscope', 'bailian', 'tongyi'].some(k => m.includes(k)) || ['coder-model'].includes(m)) return 'qwen'
  if (['kimi', 'moonshot'].some(k => m.includes(k))) return 'kimi'
  if (['doubao'].some(k => m.includes(k))) return 'doubao'
  if (['minimax'].some(k => m.includes(k)) || ['abab'].some(k => m.startsWith(k))) return 'minimax'
  if (['hunyuan', 'tencent/hy'].some(k => m.includes(k)) || /(^|[^a-z0-9])hy[0-9]/.test(m)) return 'hunyuan'
  if (['grok', 'x-ai', 'xai'].some(k => m.includes(k))) return 'grok'
  if (['claude', 'anthropic'].some(k => m.includes(k))) return 'claude'
  if (['gemini', 'google', 'vertex'].some(k => m.includes(k))) return 'gemini'
  if (['openai', 'gpt', 'codex'].some(k => m.includes(k)) || ['gpt', 'o1', 'o3', 'o4', 'codex', 'chatgpt'].some(k => m.startsWith(k)) || /(^|[^a-z])o[1-9]/.test(m)) return 'gpt'
  return null
}
// <<< model-map.json <<<
// 用户自己指定的：数据目录里的 model-characters.json，{"模型名里的一段": "角色 id"}，先于内置规则；中了好几条时字最长的算。更新不会动这个文件
// 手写的文件，写成什么样都不能影响接入：有问题就照内置规则。角色 id 要和 characters 里的文件夹名一字不差
function myCharacter(dataDir, names) {
  try {
    const text = readFileSync(join(dataDir, "model-characters.json"), "utf8");
    const mine = text.length <= 65536 ? JSON.parse(text.replace(/^\uFEFF/, "")) : null;
    if (!mine || typeof mine !== "object" || Array.isArray(mine)) return null;
    const rows = Object.entries(mine).filter(([k, c]) => k && typeof c === "string").sort(([a], [b]) => b.length - a.length || (a < b ? -1 : 1));
    const folders = readdirSync(join(dataDir, "characters"));
    for (const s of names) for (const [key, cid] of rows)
      if (s.includes(key.toLowerCase()) && folders.includes(cid) && cid !== "current" && !cid.includes("@")
        && existsSync(join(dataDir, "characters", cid, "character.json"))) return cid;
  } catch {}
  return null;
}

// 模型 → 角色：先看模型名，再看 provider 名（provider 是用户自己起的路由名，可能叫什么都有），都认不出算 DeepSeek。
// 插件配置里的 characters 可以覆盖，比如 { "my-gateway": "gpt" }（键是 provider 或模型名）
function characterFor(provider, model, custom = {}, dataDir = "") {
  const p = String(provider ?? ""), m = String(model ?? "");
  if (custom[m]) return custom[m];
  if (custom[p]) return custom[p];
  const names = [m.toLowerCase(), p.toLowerCase()];
  return myCharacter(dataDir, names) ?? modelRules(names[0]) ?? modelRules(names[1]) ?? ID;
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
  const writeJson = (file, data) => queue(file, () => writeNow(file, data));
  // 桌面版和 dsh web 会写同一份：锁住、读出来、改自己的那部分再写。change(现在的内容) 返回新内容，undefined = 不写
  const updateJson = (file, change) => queue(file, async () => {
    await mkdir(dir, { recursive: true });
    await withLock(join(dir, `.${file}.dsh-lock`), async () => {
      const data = await change(await readObject(join(dir, file)));
      if (data !== undefined) await writeNow(file, data);
    });
  });
  function queue(file, work) {
    const next = (queues.get(file) || Promise.resolve()).catch(() => {}).then(work);
    queues.set(file, next);
    next.finally(() => { if (queues.get(file) === next) queues.delete(file) }).catch(() => {});
    return next;
  }
  // 当前在用的模型对应的角色：每条会话事件都看一眼会话的请求路由（和 Harness 自带插件一样用 requestContext）
  const custom = config.characters && typeof config.characters === "object" ? config.characters : {};
  const defaultWebTitle = typeof config.webTitle === "string" && config.webTitle.trim() ? config.webTitle.trim().slice(0, 120) : "DeepSeek Harness";
  const profileName = (() => { try { return String(ctx.get?.("profileContext")?.name || ""); } catch { return ""; } })();
  let character = ID;
  // 最近一次请求走的服务商 / 模型：记在 <状态目录>/deepseek-host.json，Harness 重新打开、还没发消息时先按上次的算
  let provider = null;
  let model = "";
  try {
    const savedHost = JSON.parse(readFileSync(join(dir, `${ID}-host.json`), "utf8"));
    if (savedHost && typeof savedHost === "object") {
      provider = savedHost.provider || null;
      model = savedHost.model || "";
      if (typeof savedHost.character === "string" && savedHost.character) character = savedHost.character;
    }
  } catch {}
  let webServerRef = null;
  let webAppRef = null;
  let lastClientUrl = "";
  let lastWebTitle = defaultWebTitle;
  function webMeta() {
    const isWeb = Boolean((webServerRef || webAppRef) && profileName !== "desktop");
    if (!isWeb) return profileName ? { profile: profileName, pid: process.pid } : {};
    let advertised = "";
    try { advertised = webAppRef?.getAdvertisedUrl?.() || ""; } catch {}
    let origin = "";
    try { origin = webServerRef?.getOrigin?.() || ""; } catch {}
    const url = resolveWebUrl({ configUrl: config.webUrl, advertisedUrl: advertised, origin });
    const parsed = hostPortFromUrl(url);
    const host = String(webServerRef?.host || parsed.host || "");
    const rawPort = webServerRef?.port;
    const port = Number.isInteger(rawPort) && rawPort > 0 ? rawPort : parsed.port;
    return {
      surface: "web",
      profile: profileName || "web",
      url,
      ...(lastClientUrl ? { clientUrl: lastClientUrl } : {}),
      host,
      port,
      title: lastWebTitle || defaultWebTitle,
      pid: process.pid,
      startedAt: PROCESS_STARTED_AT,
    };
  }
  function writeHost(who = character, prov = provider ?? "", mod = model ?? "") {
    return writeJson(`${ID}-host.json`, {
      character: who,
      provider: prov,
      model: mod,
      ...webMeta(),
      ts: Date.now() / 1000,
    }).catch(() => {});
  }
  function noteRoute(session) {
    let route;
    try { route = session?.requestContext?.(); } catch { return; }
    if (!route?.provider && !route?.model) return;
    const next = characterFor(route.provider, route.model, custom, petDir);
    const switched = route.provider && route.provider !== provider;
    model = route.model ?? "";
    if (switched) {
      provider = route.provider;
      publishQuota();   // 换了服务商：余额该显示还是该藏起来
    }
    if (next === character && !switched) {
      writeHost(character, route.provider ?? "", model);
      return;
    }
    const prev = character;
    character = next;
    writeHost(character, route.provider ?? "", model);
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
  function state(pose, event, tool = "", who = character) {
    if (Date.now() - seenAt > 10000) {   // 心跳：最近一次收到消息（桌宠记下来，设置和反馈里看）
      seenAt = Date.now();
      mkdir(dir, { recursive: true }).then(() => writeFile(join(dir, "seen-deepseek"), String(Math.floor(seenAt / 1000)))).catch(() => {});
    }
    ledger(event, tool, "shown", `${who} ${pose}`);
    const s = { pose, event, tool, ts: Date.now() / 1000, source: CLIENT, originClient: CLIENT };
    const warn = (e) => ctx.logger?.warn?.(`crosspet: 写状态失败 ${String(e)}`);
    const main = writeJson(`${who}-state.json`, s).catch(warn);
    // 主文件写完再按客户端另写一份 <角色>@deepseek-state.json（多桌宠时额外那只读它，带 client）。
    // 不管桌宠开没开多桌宠都写，插件不知道设置；写失败和主文件一样只记个警告。
    // 这份单独排队：几次主文件写入同时进行、完成先后不定，不排队的话旧状态可能最后落盘、盖掉新的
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

  // ---- 事件记录（反馈「AI 干活时她没反应」用）：数据目录 events/deepseek.jsonl，格式和 crosspet-hook.py 一样（见 docs/架构.md「记录」）。
  // 只记事件名、工具名、结果，不记消息和工具参数；只留最近 200 行。每个 Harness 自己按顺序排队写
  const petDir = config.dataDir || (process.env.CROSSPET_DATA_DIR ? data : appData);
  const ledgerDir = join(petDir, "events");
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

  ctx.on("agent/created", () => { state("idle", "SessionStart"); ensurePet("新会话"); });
  ctx.on("agent/pre-step", async ({ messages }, next) => {
    if (messages?.length) {
      ensurePet("发消息");
      tools = 0;
      state("listening", "UserPromptSubmit");
      pollBalanceSoon();   // 充完值回来一说话，余额马上跟上
    }
    return next();
  });
  ctx.on("tools/pre-execute", async (exec, next) => {
    tools += 1;
    state(poseForTool(exec.name, exec.arguments), "PreToolUse", String(exec.name ?? ""));
    return next();
  });
  ctx.on("tools/post-execute", async (exec, result, next) => {
    state(failed(result) ? "oops" : "thinking", "PostToolUse", String(exec.name ?? ""));
    return next();
  });
  ctx.on("agent/turn-stopping", () => {
    state(tools >= BIG_JOB_TOOLS ? "proud" : "happy", "Stop");
    tools = 0;
    pollBalanceSoon();   // 这一轮花掉的钱
  });
  // 要你授权：只旁听，决定原样交回给 Harness。自动放行的请求也会经过这里，
  // 所以超过 0.4 秒还没答复（真的在等人）才换成等你回答的表情，免得干活时一闪一闪
  ctx.on("approval/request", async (_request, next) => {
    const waiting = setTimeout(() => state("asking", "PermissionRequest"), 400);
    try {
      return await next();
    } finally {
      clearTimeout(waiting);
    }
  });
  ctx.on("subagent/start", () => state("delegating", "SubagentStart"));
  // 压缩上下文：会话日志里的 compaction/start、compaction/end
  // ---- 多会话：按对话另记 <角色>-sessions.json（{会话id: {pose, event, ts, client}}）----
  // 好几个对话同时在干活时桌宠演「手忙脚乱」，每个对话一张小卡片。全靠 session/event：每条都带着是哪个对话，
  // 一轮开始 / 调工具 / 工具结果 / 请求授权 / 一轮结束都有。子任务（subagent）的会话不算单独的对话
  const perChar = {};      // 角色 → {会话id: 状态}
  const turnTools = {};    // 会话id → 这一轮用了几次工具
  let sessionsDirty = {}, sessionsTimer = null;   // 角色 → {会话id: 状态，null = 删掉}，等着写盘的
  function noteSession(session, pose, ev) {
    const header = session?.header;
    if (!session?.id || header?.origin === "subagent" || header?.parentSession !== undefined) return;
    let who = ID;
    try { const r = session.requestContext?.(); if (r?.provider || r?.model) who = characterFor(r.provider, r.model, custom, petDir); } catch {}
    const now = Date.now() / 1000;
    for (const [c, map] of Object.entries(perChar)) if (c !== who && map[session.id]) { delete map[session.id]; (sessionsDirty[c] ??= {})[session.id] = null; }   // 中途换了模型
    const map = (perChar[who] ??= {});
    map[session.id] = { pose, event: ev, ts: now, source: CLIENT, client: CLIENT };
    for (const [k, v] of Object.entries(map)) if (now - v.ts > 600) delete map[k];
    (sessionsDirty[who] ??= {})[session.id] = map[session.id];
    // 合并 0.2 秒内的连续事件再写盘
    sessionsTimer ??= setTimeout(() => {
      sessionsTimer = null;
      for (const [c, changes] of Object.entries(sessionsDirty))
        updateJson(`${c}-sessions.json`, (old) => mergeSessions(old, changes, perChar[c] || {}, Date.now() / 1000)).catch(() => {});
      sessionsDirty = {};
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
      case "compaction/end": return noteSession(session, "thinking", "PostCompact");
      case "turn/end": {
        const kind = d.reason?.kind, n = turnTools[sid] || 0;
        delete turnTools[sid];
        return noteSession(session, kind === "aborted" ? "surprised" : kind === "error" ? "oops" : kind === "completed" ? (n >= BIG_JOB_TOOLS ? "proud" : "happy") : "idle", "Stop");
      }
    }
  }

  ctx.on("session/event", (session, event) => {
    noteRoute(session);
    try { sessionPose(session, event); } catch {}
    // 一轮结束都会记 turn/end（reason.kind：completed / aborted / error / blocked）；
    // 正常完成由 agent/turn-stopping 处理，这里补上被你打断、出错停下的情况，不然会一直停在思考
    if (event?.type === "turn/end") {
      const kind = event.data?.reason?.kind;
      if (kind === "aborted") { tools = 0; state("surprised", "Stop"); }
      else if (kind === "error") { tools = 0; state("oops", "Stop"); }
    }
    if (event?.type === "compaction/start") state("compact", "PreCompact");
    else if (event?.type === "compaction/end") state("thinking", "PostCompact");
  });
  ctx.on("subagent/end", () => state("thinking", "SubagentStop"));

  // ---- Web 端上下文与标签页焦点探针 ----
  // 仅在 dsh web 存在 webServer 且非 desktop profile 时启用；全链路动态读取监听端口，不硬编码 3080 或 8877。
  // 焦点探针默认仅对本机回环监听开启，避免远程部署时外部访问者触发本机桌宠切换。
  const tabs = new Map();
  let focusTimer = null;
  function flushFocus(forceEntry) {
    const nowSec = Date.now() / 1000;
    for (const [tid, info] of tabs.entries()) {
      if (nowSec - info.ts > FOCUS_STALE_SEC) tabs.delete(tid);
    }
    let activeTab = null;
    for (const info of tabs.values()) {
      if (info.focused && (!activeTab || info.ts >= activeTab.ts)) activeTab = info;
    }
    if (activeTab?.title) lastWebTitle = activeTab.title;
    if (activeTab?.clientUrl) lastClientUrl = activeTab.clientUrl;
    const meta = webMeta();
    const entry = forceEntry === null ? null : {
      profile: meta.profile || "web",
      url: meta.url || "",
      clientUrl: lastClientUrl,
      host: meta.host || "",
      port: meta.port || 0,
      title: lastWebTitle || defaultWebTitle,
      focused: forceEntry === undefined ? Boolean(activeTab) : Boolean(forceEntry.focused),
      startedAt: PROCESS_STARTED_AT,
      ts: nowSec,
    };
    const file = `${ID}-web-focus.json`;
    return updateJson(file, (existing) => mergeFocusState(existing, process.pid, entry, nowSec)).catch(() => {});
  }
  function scheduleFocus(delayMs = 150) {
    if (focusTimer) return;
    focusTimer = setTimeout(() => { focusTimer = null; flushFocus(); }, delayMs);
  }
  function currentAdvertisedUrl() {
    let advertised = "";
    try { advertised = webAppRef?.getAdvertisedUrl?.() || ""; } catch {}
    let origin = "";
    try { origin = webServerRef?.getOrigin?.() || ""; } catch {}
    return resolveWebUrl({ configUrl: config.webUrl, advertisedUrl: advertised, origin });
  }
  function attachWebSurface(sub) {
    const ws = sub.webServer;
    if (!ws || profileName === "desktop") return;
    sub.effect(() => {
      webServerRef = ws;
      writeHost();
      flushFocus();   // 依 tabs 真实状态写入，避免热重载或延迟挂载时覆盖已聚焦标签页
      const disposers = [];
      const allowFocus = config.webFocus !== false && isLoopbackHost(String(ws.host || ""));
      if (allowFocus) {
        try {
          if (typeof ws.register === "function") {
            const unreg = ws.register({
              kind: "exact",
              path: FOCUS_PATH,
              auth: "required",
              handler: async (req, res) => {
                if (req.method !== "POST") { res.statusCode = 405; res.end(); return; }
                const headers = req.headers || {};
                if (!isAllowedFocusOrigin(headers.origin, headers.host)) { res.statusCode = 403; res.end(); return; }
                const ctype = String(headers["content-type"] || "").toLowerCase();
                if (!ctype.includes("application/json")) { res.statusCode = 415; res.end(); return; }
                let size = 0;
                const chunks = [];
                try {
                  for await (const chunk of req) {
                    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), "utf8");
                    size += buf.byteLength;
                    if (size > MAX_FOCUS_BODY_BYTES) { res.statusCode = 413; res.end(); return; }
                    chunks.push(buf);
                  }
                } catch {
                  // 页面卸载（beforeunload）或客户端中途断流时安静结束，避免在 dsh 控制台刷 warn
                  if (!res.writableEnded && !res.destroyed) { res.statusCode = 400; res.end(); }
                  return;
                }
                let payload;
                try { payload = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { res.statusCode = 400; res.end(); return; }
                const tabId = typeof payload?.tabId === "string" && payload.tabId.trim() ? payload.tabId.trim().slice(0, 80) : "";
                if (!tabId) { res.statusCode = 400; res.end(); return; }
                const focused = Boolean(payload?.focused);
                const title = typeof payload?.title === "string" ? payload.title.trim().slice(0, 120) : "";
                // 只记录无凭据的根路径（含 --public-url 子路径），不把具体会话子路径落盘
                const basePath = focusEndpoint(currentAdvertisedUrl()).slice(0, -FOCUS_PATH.length) || "/";
                const clientUrl = sanitizeLoopbackClientUrl(payload?.origin, basePath);
                if (focused) {
                  tabs.set(tabId, { focused: true, title, clientUrl, ts: Date.now() / 1000 });
                  if (title) lastWebTitle = title;
                } else {
                  if (title && tabs.has(tabId)) lastWebTitle = title;
                  tabs.delete(tabId);
                }
                if (clientUrl && clientUrl !== lastClientUrl) { lastClientUrl = clientUrl; writeHost(); }
                scheduleFocus(120);
                res.statusCode = 204;
                res.end();
              },
            });
            if (typeof unreg === "function") disposers.push(unreg);
          }
          if (typeof sub.on === "function") {
            const off = sub.on("webserver/index-inject", (table) => {
              if (!Array.isArray(table)) return;
              const ep = focusEndpoint(currentAdvertisedUrl());
              table.push({ kind: "script", placement: "body", text: buildFocusScript(ep) });
            });
            if (typeof off === "function") disposers.push(off);
          }
        } catch (e) {
          ctx.logger?.warn?.(`crosspet: 注册 Web 焦点探针失败 ${String(e?.message ?? e)}`);
        }
      }
      return () => {
        if (focusTimer) { clearTimeout(focusTimer); focusTimer = null; }
        tabs.clear();
        for (const d of disposers) { try { d(); } catch {} }
        flushFocus(null);
        if (webServerRef === ws) webServerRef = null;
      };
    }, "crosspet: web surface");
  }
  try { ctx.inject(["webServer"], attachWebSurface); } catch {}
  try {
    ctx.inject(["webApp"], (sub) => {
      if (profileName === "desktop") return;
      sub.effect(() => {
        webAppRef = sub.webApp;
        writeHost();
        flushFocus();
        return () => { if (webAppRef === sub.webApp) webAppRef = null; };
      }, "crosspet: web app url");
    });
  } catch {}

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
  // pid：哪个 Harness 写的。桌面版登录了、网页版没登录时，网页版不能把余额盖成「请登录」
  const writeQuota = (q) => updateJson(`${ID}-quota.json`, async (old) => {
    const ageSec = await stat(join(dir, `${ID}-quota.json`)).then((s) => (Date.now() - s.mtimeMs) / 1000, () => Infinity);
    return keepOtherQuota(old, q, { pid: process.pid, ageSec, alive: processAlive }) ? undefined : { ...q, pid: process.pid };
  }).catch(() => {});
  function publishQuota() {
    // hidden：查没查到都写成空时，看得出是这条规矩藏的（#55：以前分不清是没查到还是故意不显示）
    if (provider && !OFFICIAL.has(provider)) return writeQuota({ text: "", low: false, hidden: "provider", provider });
    if (lastQuota) return writeQuota(lastQuota);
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
        await setQuota({ text: "余额：请在 Harness 登录账号或填 API Key", low: false, missing: "credentials" });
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
