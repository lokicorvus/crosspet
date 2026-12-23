// 桌面版和 dsh web 可以同时开着，各是一个进程、各跑一份插件，写的却是同一个状态目录。
// 这里管「先读再改」的写法，免得后写的把先写的盖掉（测试 tests/deepseek_plugin_shared.test.mjs）
import { open, readFile, stat, unlink } from "node:fs/promises";

const KEEP_SEC = 600;          // 多久没动静的会话不再记（同 crosspet-hook.py 的 SESSION_KEEP）
const QUOTA_KEEP_SEC = 600;    // 另一个 Harness 多久没写过余额，就不用再让着它
const STALE_LOCK_MS = 3000;    // 锁文件放了这么久：占着它的进程多半没了

/** 两个 Harness 之间排队改同一个文件。Node 没有 flock，用「只能新建」的锁文件；等不到也照样做，不能拖住 AI。
 *  和 Python 钩子（flock）之间没有锁，但先读再改，撞上的机会只有读写之间那几毫秒 */
export async function withLock(path, work, waitMs = 400) {
  const deadline = Date.now() + waitMs;
  let mine = false;
  while (!mine) {
    try { await (await open(path, "wx")).close(); mine = true; }
    catch {
      const age = await stat(path).then((s) => Date.now() - s.mtimeMs, () => 0);
      if (age > STALE_LOCK_MS) await unlink(path).catch(() => {});
      else if (Date.now() > deadline) break;
      else await new Promise((r) => setTimeout(r, 10));
    }
  }
  try { return await work(); } finally { if (mine) await unlink(path).catch(() => {}); }
}

export async function readObject(path) {
  try {
    const v = JSON.parse(await readFile(path, "utf8"));
    return v && typeof v === "object" && !Array.isArray(v) ? v : null;
  } catch { return null; }
}

/** 会话表：只改自己动过的那几条，别的程序记的留着。changes：{会话id: 状态，或 null 表示删掉}；
 *  all：自己记得的全部，文件不在了（状态目录被清掉）时用它补 */
export function mergeSessions(existing, changes, all, now) {
  const merged = existing ? { ...existing, ...changes } : { ...all, ...changes };
  return Object.fromEntries(Object.entries(merged).filter(([, v]) => v && typeof v === "object" && now - Number(v.ts || 0) < KEEP_SEC));
}

const noNumber = (q) => !q?.text || !!q.hidden || !!q.missing;

/** 自己没有余额可显示（没登录、用的是别家服务商）时，别盖掉另一个还开着的 Harness 查到的余额 */
export function keepOtherQuota(existing, next, { pid, ageSec, alive }) {
  if (!noNumber(next) || !existing || noNumber(existing)) return false;
  return Number.isInteger(existing.pid) && existing.pid !== pid && ageSec < QUOTA_KEEP_SEC && alive(existing.pid);
}

export function processAlive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e?.code === "EPERM"; }
}
