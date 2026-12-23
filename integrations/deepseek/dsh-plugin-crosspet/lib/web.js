// DeepSeek Harness Web 端辅助：零硬编码端口解析、本机回环校验、URL 凭据脱敏、焦点探针与多实例聚合。
// 保持零第三方依赖，桌面版或缺失 webServer/webApp 的旧版 Harness 也能直接加载。

export const FOCUS_PATH = "/__crosspet/focus";
export const FOCUS_STALE_SEC = 45;
export const INSTANCE_RETENTION_SEC = 24 * 3600;
export const MAX_FOCUS_BODY_BYTES = 4096;

/** 判断主机名或 IP 是否属于本机回环地址（127/8、localhost、::1 及 IPv4 映射形式）。 */
export function isLoopbackHost(host) {
  if (typeof host !== "string") return false;
  let h = host.trim().toLowerCase();
  if (!h) return false;
  if (h.startsWith("[") && h.endsWith("]")) h = h.slice(1, -1);
  if (h === "localhost" || h.endsWith(".localhost")) return true;
  if (h === "::1" || h === "0:0:0:0:0:0:0:1") return true;
  if (/^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h)) return true;
  if (/^::ffff:127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h)) return true;
  if (/^::ffff:7f[0-9a-f]{2}:[0-9a-f]{1,4}$/.test(h)) return true;
  return false;
}

/** 纵深校验 POST /__crosspet/focus 的 Origin 头：缺省放行；若存在须为 http(s) 且是本机回环或与 Host 同源。 */
export function isAllowedFocusOrigin(originHeader, hostHeader) {
  if (originHeader === undefined || originHeader === null || originHeader === "") return true;
  if (typeof originHeader !== "string") return false;
  let u;
  try { u = new URL(originHeader.trim()); } catch { return false; }
  if (u.protocol !== "http:" && u.protocol !== "https:") return false;
  if (isLoopbackHost(u.hostname)) return true;
  if (typeof hostHeader === "string" && hostHeader.trim()) {
    return u.host.toLowerCase() === hostHeader.trim().toLowerCase();
  }
  return false;
}

/**
 * 校验并脱敏 HTTP(S) URL：拒绝非 http/https 与含 userinfo 的地址，剥离 query 与 hash。
 * dsh 的 webserver/entry-url 可能带登录 token，绝不能把 token 写进状态文件。
 */
export function sanitizeHttpUrl(raw) {
  if (typeof raw !== "string") return "";
  const text = raw.trim();
  if (!text) return "";
  let u;
  try { u = new URL(text); } catch { return ""; }
  if (u.protocol !== "http:" && u.protocol !== "https:") return "";
  if (u.username || u.password) return "";
  return u.origin + (u.pathname || "/");
}

/** 按优先级解析无凭据的对外根地址，绝不硬编码任何端口号。 */
export function resolveWebUrl({ configUrl, advertisedUrl, origin } = {}) {
  return sanitizeHttpUrl(configUrl) || sanitizeHttpUrl(advertisedUrl) || sanitizeHttpUrl(origin);
}

/** 校验完整 URL 或 origin + pathname；仅当为本机回环时返回脱敏地址，保留 pathname，用于本机反向代理场景兜底。 */
export function sanitizeLoopbackClientUrl(originOrUrl, pathname) {
  const clean = sanitizeHttpUrl(originOrUrl);
  if (!clean) return "";
  let parsed;
  try { parsed = new URL(clean); } catch { return ""; }
  if (!isLoopbackHost(parsed.hostname)) return "";
  if (typeof pathname === "string") {
    const path = pathname.startsWith("/") && !pathname.startsWith("//")
      ? pathname.split(/[?#]/, 1)[0]
      : "/";
    return sanitizeHttpUrl(parsed.origin + (path || "/"));
  }
  return clean;
}

/** 由对外根地址推导焦点上报路径（支持 --public-url 带子路径，如 /ui/ -> /ui/__crosspet/focus）。 */
export function focusEndpoint(advertisedUrl) {
  const clean = sanitizeHttpUrl(advertisedUrl);
  if (!clean) return FOCUS_PATH;
  try {
    const p = new URL(clean).pathname.replace(/\/+$/, "");
    return (p && p !== "/" ? p : "") + FOCUS_PATH;
  } catch {
    return FOCUS_PATH;
  }
}

/** 从 URL 提取 host 与有效端口号（默认 80/443）。 */
export function hostPortFromUrl(raw) {
  const clean = sanitizeHttpUrl(raw);
  if (!clean) return { host: "", port: 0 };
  try {
    const u = new URL(clean);
    const port = u.port ? Number(u.port) : (u.protocol === "https:" ? 443 : 80);
    return { host: u.hostname, port: Number.isInteger(port) ? port : 0 };
  } catch {
    return { host: "", port: 0 };
  }
}

/**
 * 合并写入同机多实例 Web 焦点快照（按 pid 索引），防止不同端口的 dsh web 互相覆盖。
 * 返回值同时保留顶层 focused/title/url/clientUrl/pid/ts（选中最优先的实例）以便宿主直接读取。
 */
export function mergeFocusState(existing, pid, entry, nowSec = Date.now() / 1000) {
  const instances = {};
  const prev = existing && typeof existing.instances === "object" && existing.instances ? existing.instances : {};
  for (const [k, v] of Object.entries(prev)) {
    if (!v || typeof v !== "object") continue;
    const ts = Number(v.ts || 0);
    const age = nowSec - ts;
    if (!Number.isFinite(age) || age > INSTANCE_RETENTION_SEC) continue;
    instances[k] = {
      ...v,
      ts,
      startedAt: Number.isFinite(Number(v.startedAt)) ? Number(v.startedAt) : 0,
      focused: Boolean(v.focused) && age <= FOCUS_STALE_SEC,
    };
  }
  if (entry) {
    instances[String(pid)] = {
      profile: String(entry.profile || "web"),
      url: sanitizeHttpUrl(entry.url),
      clientUrl: sanitizeLoopbackClientUrl(entry.clientUrl),
      host: String(entry.host || ""),
      port: Number.isInteger(entry.port) ? entry.port : 0,
      title: String(entry.title || "DeepSeek Harness").slice(0, 120),
      focused: Boolean(entry.focused),
      startedAt: Number.isFinite(Number(entry.startedAt)) ? Number(entry.startedAt) : 0,
      ts: Number.isFinite(entry.ts) ? entry.ts : nowSec,
    };
  } else {
    delete instances[String(pid)];
  }

  let best = null;
  let bestPid = 0;
  for (const [k, v] of Object.entries(instances)) {
    const p = Number(k);
    if (!Number.isInteger(p) || p <= 0) continue;
    const freshFocused = Boolean(v.focused) && nowSec - v.ts <= FOCUS_STALE_SEC;
    const bestFocused = best ? Boolean(best.focused) && nowSec - best.ts <= FOCUS_STALE_SEC : false;
    if (!best || (freshFocused && !bestFocused) || (freshFocused === bestFocused && v.ts >= best.ts)) {
      best = v;
      bestPid = p;
    }
  }
  return {
    focused: best ? Boolean(best.focused) && nowSec - best.ts <= FOCUS_STALE_SEC : false,
    profile: best?.profile || "",
    url: best?.url || "",
    clientUrl: best?.clientUrl || "",
    host: best?.host || "",
    port: best?.port || 0,
    title: best?.title || "",
    pid: bestPid,
    startedAt: best?.startedAt || 0,
    ts: best?.ts || nowSec,
    instances,
  };
}

/** 极简无依赖前端焦点探针脚本（仅上报可见性/焦点、标题与无凭据根路径，端口无关）。 */
export function buildFocusScript(endpoint = FOCUS_PATH) {
  const safePath = JSON.stringify(String(endpoint || FOCUS_PATH)).replace(/<\//g, "<\\/");
  return `(() => {
  if (window.__crosspetFocusProbe) return;
  window.__crosspetFocusProbe = true;
  const endpoint = ${safePath};
  const key = "crosspet:tabId";
  let tabId = "";
  try {
    tabId = sessionStorage.getItem(key) || (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now());
    sessionStorage.setItem(key, tabId);
  } catch { tabId = String(Math.random()).slice(2) + Date.now(); }
  let last = null;
  const send = (focused, beacon) => {
    const title = (document.title || "").slice(0, 120);
    const body = JSON.stringify({ tabId, focused: !!focused, title, origin: location.origin, pathname: location.pathname });
    if (!beacon && last === body) return;
    last = body;
    try {
      if (beacon && navigator.sendBeacon) {
        navigator.sendBeacon(endpoint, new Blob([body], { type: "application/json" }));
        return;
      }
      fetch(endpoint, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body, keepalive: !!beacon }).catch(() => {});
    } catch {}
  };
  const active = () => document.visibilityState === "visible" && (typeof document.hasFocus !== "function" || document.hasFocus());
  const sync = () => send(active(), false);
  window.addEventListener("focus", sync, { passive: true });
  // 焦点进入同页 iframe（如文档预览 / 内置浏览器）时 blur 会触发，但下一拍 document.hasFocus() 仍为 true
  window.addEventListener("blur", () => setTimeout(sync, 0), { passive: true });
  document.addEventListener("visibilitychange", sync, { passive: true });
  window.addEventListener("pagehide", () => send(false, true), { passive: true });
  window.addEventListener("beforeunload", () => send(false, true), { passive: true });
  try {
    const titleEl = document.querySelector("title") || document.head;
    if (titleEl && typeof MutationObserver === "function") {
      let titleTimer = null;
      new MutationObserver(() => {
        if (!active() || titleTimer) return;
        titleTimer = setTimeout(() => { titleTimer = null; sync(); }, 250);
      }).observe(titleEl, { childList: true, characterData: true, subtree: true });
    }
  } catch {}
  setInterval(() => { if (active()) { last = null; send(true, false); } }, 15000);
  sync();
})();`;
}
