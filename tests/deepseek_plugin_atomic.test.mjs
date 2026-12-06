// DeepSeek Harness 插件写状态文件（先写临时文件再改名）：node --test tests/deepseek_plugin_atomic.test.mjs
// Windows 上桌宠每 0.3 秒读一次状态文件，改名正好撞上就报 EPERM / EBUSY。以前不重试也不删临时文件，
// 状态目录里攒了几百个 .deepseek-host.json.<pid>.<n>（#62）。这里用假的 fs 模拟改名失败
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { writeAtomic } from '../integrations/deepseek/dsh-plugin-crosspet/lib/atomic.js'

function fakeFs(renameFailures, code = 'EPERM') {
  const files = new Map()
  let left = renameFailures
  return {
    files,
    renames: 0,
    async writeFile(p, s) { files.set(p, s) },
    async rename(from, to) {
      this.renames++
      if (left !== 0) { if (left > 0) left--; throw Object.assign(new Error(code), { code }) }
      files.set(to, files.get(from)); files.delete(from)
    },
    async unlink(p) { if (!files.delete(p)) throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' }) },
  }
}
const tmps = (fs) => [...fs.files.keys()].filter((p) => p.includes('.tmp-') || /\/\.[^/]+\.\d+\.\d+$/.test(p))

test('改名一次成功：目标写好，不留临时文件', async () => {
  const fs = fakeFs(0)
  await writeAtomic('/s/a.json', '{"x":1}', '/s/.a.json.1.1', fs, 0)
  assert.equal(fs.files.get('/s/a.json'), '{"x":1}')
  assert.deepEqual(tmps(fs), [])
})

test('改名撞上读文件（EPERM）两次：重试后成功，不留临时文件', async () => {
  const fs = fakeFs(2)
  await writeAtomic('/s/a.json', '{"x":2}', '/s/.a.json.1.2', fs, 0)
  assert.equal(fs.files.get('/s/a.json'), '{"x":2}')
  assert.equal(fs.renames, 3)
  assert.deepEqual(tmps(fs), [])
})

test('改名一直失败（EBUSY）：直接覆盖写目标，临时文件删掉', async () => {
  const fs = fakeFs(-1, 'EBUSY')
  await writeAtomic('/s/a.json', '{"x":3}', '/s/.a.json.1.3', fs, 0)
  assert.equal(fs.files.get('/s/a.json'), '{"x":3}')
  assert.deepEqual(tmps(fs), [])
})

test('写临时文件就失败：报错，不留半截临时文件', async () => {
  const fs = fakeFs(0)
  fs.writeFile = async (p) => { fs.files.set(p, ''); throw Object.assign(new Error('ENOSPC'), { code: 'ENOSPC' }) }
  await assert.rejects(writeAtomic('/s/a.json', '{}', '/s/.a.json.1.4', fs, 0))
  assert.deepEqual(tmps(fs), [])
})
