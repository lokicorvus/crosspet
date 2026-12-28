// 只跑桌宠页的命中计算，不需要桌面或 WebKit。真实点击另在 KWin 验证。
const assert = require('node:assert/strict')
const fs = require('node:fs')
const test = require('node:test')
const vm = require('node:vm')
const html = fs.readFileSync(require.resolve('../app/web/index.html'), 'utf8')
const source = html.slice(html.indexOf('let spriteMask ='), html.indexOf('function sink()'))

function page() {
  const body = { left: 10, top: 20, width: 4, height: 2 }
  const caption = { left: 8, top: 30, width: 12, height: 5 }
  const ctx = {
    active: { src: 'idle', complete: true }, tucked: false, edgeInteract: null,
    shownRect: () => body, toCanvas: r => r, getComputedStyle: () => ({}),
    $: id => ['body', 'caption'].includes(id) && {
      classList: { contains: () => false }, getBoundingClientRect: () => id === 'body' ? body : caption
    },
    reads: 0,
    document: { createElement: () => ({ getContext: () => ({
      drawImage() {}, getImageData() {
        ctx.reads++
        if (ctx.active.src === 'blocked') throw Error('unreadable')
        return { data: [0, 255, 255, 0, 32, 0, 0, 180].flatMap(a => [0, 0, 0, a]) }
      }
    }) }) }
  }
  vm.runInNewContext(source, ctx)
  return { ctx, body, hits: flag => JSON.parse(ctx.hitRects(flag)) }
}

test('Linux 立绘透明的孔能穿透，保留名牌，贴边后只剩立绘', () => {
  const { ctx, body, hits } = page()
  assert.deepEqual(hits(), [[6, 16, 12, 10], [4, 26, 20, 13]])
  assert.equal(ctx.reads, 0)
  assert.deepEqual(hits(true), [[11, 20, 2, 1], [10, 21, 1, 1], [13, 21, 1, 1], [4, 26, 20, 13]])
  ctx.tucked = true
  body.left = -2
  assert.deepEqual(hits(true), [[-1, 20, 2, 1], [-2, 21, 1, 1], [1, 21, 1, 1]])
  assert.equal(ctx.reads, 1)
  ctx.active.src = 'next'
  hits(true)
  assert.equal(ctx.reads, 2)
})

test('图片未载入或画布不可读时回退到矩形，不影响其他平台', () => {
  const { ctx, hits } = page()
  ctx.active.complete = false
  assert.deepEqual(hits(true), hits())
  ctx.active.complete = true
  ctx.active.src = 'blocked'
  assert.deepEqual(hits(true), hits())
  ctx.tucked = true
  assert.deepEqual(hits(true), hits())
  assert.equal(ctx.reads, 1)
})
