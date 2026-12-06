// 写状态文件：先写临时文件再改名，桌宠读到的总是完整的一份（测试 tests/deepseek_plugin_atomic.test.mjs）。
// Windows 上桌宠每 0.3 秒读一次状态文件，改名正好撞上它在读就报 EPERM / EBUSY：隔一小会儿重试几次，
// 还不行就直接覆盖写目标（偶尔读到半截，下次轮询就好了，比这一条状态丢掉强）。
// 不管成没成，临时文件都删掉：以前失败就留在状态目录里，用久了攒几百个（#62）
const BUSY = new Set(["EPERM", "EBUSY", "EACCES"]);

/** fs：{ writeFile, rename, unlink }（node:fs/promises 里的同名函数）；delayMs：重试间隔，测试传 0 */
export async function writeAtomic(target, text, tmp, fs, delayMs = 20) {
  try {
    await fs.writeFile(tmp, text);
    for (let i = 0; ; i++) {
      try { await fs.rename(tmp, target); return; }
      catch (e) {
        if (!BUSY.has(e?.code)) throw e;
        if (i >= 2) break;
        if (delayMs) await new Promise((r) => setTimeout(r, delayMs * (i + 1)));
      }
    }
    await fs.writeFile(target, text);
  } finally {
    await fs.unlink(tmp).catch(() => {});
  }
}
