// 运行 bash tests/mac_web_windows.sh。只打开本地测试页，不启动桌宠接入、定时任务或联网。
import Cocoa
import WebKit

@main
struct MacWebWindowTests {
    // 不强留窗口、页面或消息控制器。只检查 App 自己持有的属性是否清空会漏掉后者。
    final class References {
        weak var window: NSWindow?
        weak var view: WKWebView?
        weak var controller: WKUserContentController?

        init(_ window: NSWindow, _ view: WKWebView) {
            self.window = window
            self.view = view
            controller = view.configuration.userContentController
        }
        var released: Bool { window == nil && view == nil && controller == nil }
    }

    @MainActor
    static func waitFor(_ predicate: () -> Bool) -> Bool {
        let end = Date().addingTimeInterval(5)
        while !predicate() && Date() < end {
            autoreleasepool { RunLoop.main.run(until: Date().addingTimeInterval(0.03)) }
        }
        return predicate()
    }

    @MainActor
    static func main() throws {
        let fm = FileManager.default
        let root = fm.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        let web = root.appendingPathComponent("web", isDirectory: true)
        try fm.createDirectory(at: web, withIntermediateDirectories: true)
        defer { try? fm.removeItem(at: root) }
        let pages = ["settings", "cards", "devconsole"]
        for page in pages {
            try Data("<!doctype html><title>\(page)</title>".utf8).write(to: web.appendingPathComponent(page + ".html"))
        }
        _ = NSApplication.shared.setActivationPolicy(.prohibited)
        let app = App(root: root)
        app.integrated = []
        app.web = WKWebView()
        for page in pages {
            for early in [false, true, false] {
                let refs = autoreleasepool { () -> References in
                    let refs: References
                    switch page {
                    case "settings":
                        app.openSettingsAt(tab: "character")
                        refs = References(app.settingsWindow!, app.settingsWeb!)
                    case "cards":
                        app.openCardsTest()
                        refs = References(app.cardsWindow!, app.cardsWeb!)
                    default:
                        app.pauseRealEvents = true
                        app.openDevConsole()
                        refs = References(app.devWindow!, app.devWeb!)
                    }
                    if !early { precondition(waitFor { refs.view?.title == page }, "加载失败 " + page) }
                    refs.window?.close()
                    return refs
                }
                guard waitFor({ refs.released }) else {
                    print("FAIL", page, "window", refs.window != nil, "web", refs.view != nil, "controller", refs.controller != nil)
                    exit(1)
                }
                precondition(!app.ready && !app.pauseRealEvents && app.pendingSettingsTab == nil)
                print("PASS", page, early ? "early" : "loaded")
            }
        }
    }
}
