const assert = require('node:assert/strict')
const fs = require('node:fs')
const test = require('node:test')
const vm = require('node:vm')

function signal() {
  const callbacks = new Set()
  return {
    connect: fn => callbacks.add(fn), disconnect: fn => callbacks.delete(fn),
    emit: () => [...callbacks].forEach(fn => fn())
  }
}

function app(name) {
  return {
    resourceClass: name, resourceName: 'desktop', pid: 42, fullScreen: false,
    output: { name: 'eDP-1', geometry: { x: 0, y: 0 } },
    fullScreenChanged: signal(), outputChanged: signal(), windowClassChanged: signal(),
    get caption() { throw Error('private title') }
  }
}

test('KWin 只监听前台窗口，切换时解绑旧窗口，失焦时清除状态', () => {
  const first = app('ChatGPT'), second = app('player')
  const workspace = { activeWindow: first, windowActivated: signal(), screensChanged: signal() }
  const events = []
  vm.runInNewContext(fs.readFileSync(require.resolve('../app/linux/kwin.js'), 'utf8'), {
    workspace, crosspetBus: ':1.7',
    callDBus(dest, path, iface, method, payload) {
      assert.deepEqual([dest, path, iface, method], [':1.7', '/CrossPet', 'org.crosspet.KWin', 'Changed'])
      events.push(JSON.parse(payload))
    }
  })
  assert.deepEqual(events[0], {
    app: 'ChatGPT', instance: 'desktop', pid: 42, fullscreen: false, output: 'eDP-1', x: 0, y: 0
  })
  workspace.activeWindow = second
  workspace.windowActivated.emit()
  first.outputChanged.emit()
  first.fullScreenChanged.emit()
  first.windowClassChanged.emit()
  assert.equal(events.length, 2)
  second.fullScreen = true
  second.fullScreenChanged.emit()
  assert.equal(events[2].fullscreen, true)
  second.output = { name: 'DP-2', geometry: { x: -1280, y: 0 } }
  second.outputChanged.emit()
  assert.equal(events[3].x, -1280)
  workspace.activeWindow = null
  workspace.windowActivated.emit()
  assert.equal(events[4], null)
})
