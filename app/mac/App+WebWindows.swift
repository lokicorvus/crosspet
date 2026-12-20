import Cocoa
import WebKit

// 三个独立窗口共用 App 作为弱代理。用完就拆掉网页消息通道，避免每次打开都留下一份监听。
extension App: NSWindowDelegate {
    func windowDidMiniaturize(_ notification: Notification) {
        if let w = notification.object as? NSWindow, w === settingsWindow || w === cardsWindow { ownWindowChanged() }
    }

    func windowDidDeminiaturize(_ notification: Notification) {
        if let w = notification.object as? NSWindow, w === settingsWindow || w === cardsWindow { ownWindowChanged() }
    }

    func windowWillClose(_ notification: Notification) {
        guard let window = notification.object as? NSWindow else { return }
        if window === settingsWindow {
            detachPage(settingsWeb, channel: "settings")
            pendingSettingsTab = nil
            pendingSettingsFocusKey = nil
            settingsWeb = nil
            settingsWindow = nil
            ownWindowChanged()
        } else if window === cardsWindow {
            sounds.stop(setting: "cardSounds")
            detachPage(cardsWeb, channel: "cards")
            cardsWeb = nil
            cardsWindow = nil
            ownWindowChanged()
            refreshCardsBadge()   // 刚领过包时刷新菜单上的点
        } else if window === devWindow {
            detachPage(devWeb, channel: "dev")
            devWeb = nil
            devWindow = nil
            pauseRealEvents = false
            js("devRelease()")
        }
    }

    private func detachPage(_ view: WKWebView?, channel: String) {
        guard let view else { return }
        view.navigationDelegate = nil
        view.configuration.userContentController.removeScriptMessageHandler(forName: channel)
        view.stopLoading()
        view.removeFromSuperview()
    }
}
