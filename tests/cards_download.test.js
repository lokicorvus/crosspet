const test = require('node:test')
const assert = require('node:assert/strict')
const CD = require('../app/web/cards-download.js')

const part = { file: 'CP-01-aaaa-1.zip', size: 10, sha256: 'x' }
const set = (o = {}) => ({ id: 'CP-01', name: '第 1 弹', version: 'aaaa', minApp: '1.4.0', size: 10, cards: 3, parts: [part], ...o })
const idx = (o, more = []) => ({ v: 1, tag: 'packs', sets: [set(o), ...more] })
const rows = CD.rows

test('没装：get', () => {
  const r = rows(idx(), {}, '1.5.0')[0]
  assert.equal(r.state, 'get')
  assert.equal(r.update, false)
  assert.equal(r.name, '第 1 弹')
  assert.equal(r.size, 10)
  assert.equal(r.version, 'aaaa')
  assert.deepEqual(r.parts, [part])
})
test('装着最新：ready', () => assert.equal(rows(idx(), { 'CP-01': 'aaaa' }, '1.5.0')[0].state, 'ready'))
test('装着旧版：update', () => {
  const r = rows(idx(), { 'CP-01': 'old' }, '1.5.0')[0]
  assert.equal(r.state, 'update')
  assert.equal(r.update, true)
  assert.equal(r.version, 'aaaa')
})
test('minApp 比程序新：tooOld，不下', () => {
  assert.equal(rows(idx({ minApp: '1.6.0' }), {}, '1.5.0-beta.2')[0].state, 'tooOld')
  assert.equal(rows(idx({ minApp: '1.6.0' }), { 'CP-01': 'old' }, '1.5.0')[0].state, 'tooOld')
})
test('没有 minApp：不限制', () => assert.equal(rows(idx({ minApp: undefined }), {}, '0.1.0')[0].state, 'get'))
test('索引取不到：已装的照常是 ready', () => {
  const r = rows(null, { 'CP-02': 'v2', 'CP-01': 'v1' }, '1.5.0')
  assert.deepEqual(r.map(x => [x.id, x.state]), [['CP-02', 'ready'], ['CP-01', 'ready']])
  assert.equal(r[0].name, '第 2 弹')
  assert.equal(r[0].size, 0)
  assert.deepEqual(r[0].parts, [])
  assert.equal(r[0].version, 'v2')
})
test('已装但索引里没有：ready，排最后', () => {
  const r = rows(idx({}, [set({ id: 'CP-02', name: '第 2 弹' })]), { 'CP-09': 'z', 'CP-01': 'aaaa' }, '1.5.0')
  assert.deepEqual(r.map(x => [x.id, x.state]), [['CP-01', 'ready'], ['CP-02', 'get'], ['CP-09', 'ready']])
  assert.equal(r[2].name, '第 9 弹')
})
test('compareVersion：1.5.0-beta.2 < 1.5.0 < 1.5.1', () => {
  const c = CD.compareVersion
  assert.equal(c('1.5.0-beta.2', '1.5.0'), -1)
  assert.equal(c('1.5.0', '1.5.0-beta.2'), 1)
  assert.equal(c('1.5.0', '1.5.1'), -1)
  assert.equal(c('1.5.0', '1.5.0'), 0)
  assert.equal(c('1.10.0', '1.9.0'), 1)
  assert.equal(c('1.5.0-beta.1', '1.5.0-beta.2'), -1)
  assert.equal(c('1.5.0-beta.10', '1.5.0-beta.9'), 1)
  assert.equal(c('v1.5', '1.5.0'), 0)
})

function mk() {
  const sent = [], reports = []
  const q = CD.createQueue({ send: m => sent.push(m), report: r => reports.push(r) })
  return { q, sent, reports, last: () => reports[reports.length - 1] }
}
const row = (id = 'CP-01') => ({ id, version: 'aaaa', parts: [part], tag: 'packs' })

test('队列：add 发 packGet，带 parts、version、tag', () => {
  const { q, sent, last } = mk()
  q.add(row())
  assert.deepEqual(sent, [{ packGet: { kind: 'cards', id: 'CP-01', version: 'aaaa', tag: 'packs', parts: [part] } }])
  assert.deepEqual(last(), { 'CP-01': { state: 'downloading', pct: 0, error: null } })
})
test('队列：进度和完成', () => {
  const { q, last } = mk()
  q.add(row())
  q.onState({ kind: 'cards', id: 'CP-01', state: 'downloading', pct: 40 })
  assert.deepEqual(last()['CP-01'], { state: 'downloading', pct: 40, error: null })
  q.onState({ kind: 'cards', id: 'CP-01', state: 'installing', pct: 100 })
  assert.equal(last()['CP-01'].state, 'installing')
  q.onState({ kind: 'cards', id: 'CP-01', state: 'done' })
  assert.deepEqual(last(), {})
})
test('队列：第一次网络失败自动重试一次，第二次报 failed', () => {
  const { q, sent, last } = mk()
  q.add(row())
  q.onState({ kind: 'cards', id: 'CP-01', state: 'failed', error: 'network' })
  assert.equal(sent.length, 2)
  assert.equal(last()['CP-01'].state, 'downloading')
  q.onState({ kind: 'cards', id: 'CP-01', state: 'failed', error: 'network' })
  assert.equal(sent.length, 2)
  assert.deepEqual(last()['CP-01'], { state: 'failed', pct: null, error: 'network' })
})
test('队列：空间不够不重试', () => {
  const { q, sent, last } = mk()
  q.add(row())
  q.onState({ kind: 'cards', id: 'CP-01', state: 'failed', error: 'space' })
  assert.equal(sent.length, 1)
  assert.equal(last()['CP-01'].error, 'space')
})
test('队列：皮肤的 packState 不理', () => {
  const { q, sent, reports } = mk()
  q.add(row())
  const n = reports.length
  q.onState({ kind: 'skin', id: 'CP-01', state: 'failed', error: 'network' })
  q.onState({ kind: 'skin', id: 'CP-01', state: 'done' })
  assert.equal(sent.length, 1)
  assert.equal(reports.length, n)
})
test('队列：下着 A 再点 B，B 排队，A 下完才发 B', () => {
  const { q, sent, last } = mk()
  q.add(row('CP-01'))
  q.add(row('CP-02'))
  assert.equal(sent.length, 1)
  assert.equal(last()['CP-02'].state, 'queued')
  q.onState({ kind: 'cards', id: 'CP-01', state: 'done' })
  assert.equal(sent.length, 2)
  assert.equal(sent[1].packGet.id, 'CP-02')
  assert.equal(last()['CP-01'], undefined)
  assert.equal(last()['CP-02'].state, 'downloading')
})
test('队列：取消排队中的和下载中的', () => {
  const { q, sent, last } = mk()
  q.add(row('CP-01'))
  q.add(row('CP-02'))
  q.cancel('CP-02')
  assert.equal(last()['CP-02'], undefined)
  q.cancel('CP-01')
  assert.deepEqual(sent[1], { packCancel: { kind: 'cards', id: 'CP-01' } })
  q.onState({ kind: 'cards', id: 'CP-01', state: 'failed', error: 'cancelled' })
  assert.deepEqual(last(), {})
  assert.equal(sent.length, 2)
})
test('队列：失败后可再点重下', () => {
  const { q, sent, last } = mk()
  q.add(row())
  q.onState({ kind: 'cards', id: 'CP-01', state: 'failed', error: 'space' })
  q.add(row())
  assert.equal(sent.length, 2)
  assert.equal(last()['CP-01'].state, 'downloading')
})
