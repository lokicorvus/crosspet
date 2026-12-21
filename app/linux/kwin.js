// KWin 6 临时脚本，crosspetBus 由启动脚本的进程填入当前连接的唯一名称。
// 只关心前台窗口，不读取标题，也不订阅鼠标移动或所有窗口的几何变化。
let watched = null

function publish() {
    const w = workspace.activeWindow
    const output = w && w.output
    const state = w && {
        app: w.resourceClass, instance: w.resourceName, pid: w.pid, fullscreen: w.fullScreen,
        output: output && output.name, x: output && output.geometry.x, y: output && output.geometry.y
    }
    callDBus(crosspetBus, '/CrossPet', 'org.crosspet.KWin', 'Changed', JSON.stringify(state || null))
}

function focusChanged() {
    if (watched) {
        try {
            watched.fullScreenChanged.disconnect(publish)
            watched.outputChanged.disconnect(publish)
            watched.windowClassChanged.disconnect(publish)
        } catch (_) { /* 旧窗口可能已销毁 */ }
    }
    watched = workspace.activeWindow
    if (watched) {
        watched.fullScreenChanged.connect(publish)
        watched.outputChanged.connect(publish)
        watched.windowClassChanged.connect(publish)
    }
    publish()
}

workspace.windowActivated.connect(focusChanged)
workspace.screensChanged.connect(publish)
focusChanged()
