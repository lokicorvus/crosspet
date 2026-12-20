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
        let ids: Set<String> = ["com.example.mapped"]
        let names: Set<String> = ["ollama", "opencode", "opencode desktop"]
        func eligible(_ id: String, _ name: String) -> Bool {
            App.isAITarget(id, name: name, mapped: ids, names: names)
        }
        precondition(eligible("com.example.mapped", "自选助手") && eligible("com.openai.codex", "ChatGPT")
            && eligible("com.qodercn.app", "Qoder") && eligible("x", "Ollama"))
        precondition(!eligible("com.apple.mail", "Mail") && !eligible("com.anthropic.claude-code-url-handler", "Claude Code URL Handler")
            && !eligible("com.qoder.helper", "Qoder Helper"))
        precondition(eligible("x", " OpenCode ") && eligible("y", "OPENCODE Desktop") && !eligible("x", "OpenCode Helper"))
        let finder = App.pickedApplication(URL(fileURLWithPath: "/System/Library/CoreServices/Finder.app"))
        precondition(finder?["id"] == "com.apple.finder" && finder?["manual"] == "1")
        precondition(App.pickedApplication(web) == nil && App.pickedApplication(root.appendingPathComponent("Missing.app")) == nil)
        print("PASS AI apps only and manual bundle validation without launching")
        let clips = URL(fileURLWithPath: fm.currentDirectoryPath).appendingPathComponent("app/web/sounds")
        for name in ["pack", "packRise", "tear", "deal", "flip", "sparkle", "rise", "ssr", "ur", "lr", "done", "ask"] {
            let setting = name == "ask" ? "askSound" : name == "done" ? "taskSound" : "cardSounds"
            precondition(PetSounds.Cue(rawValue: name)?.setting == setting)
            let sound = NSSound(contentsOf: clips.appendingPathComponent(name + ".wav"), byReference: false)
            precondition(sound != nil && sound!.duration > 0 && sound!.duration < 1.6)
        }
        precondition(PetSounds.Cue(rawValue: "../file") == nil)
        print("PASS local sound decoding without playback")
        let app = App(root: root)
        app.panel = NSPanel(contentRect: NSRect(x: 50, y: 60, width: 100, height: 120),
                            styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        app.panel.isOpaque = false
        app.panel.backgroundColor = .clear
        defaults.register(defaults: ["layer": "ai", "hideFullscreen": false])
        app.petVisibility = .standby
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
                        precondition(app.previewingSettings && app.panel.level == .floating)
                        precondition(!app.userHidden && app.panel.alphaValue == 1)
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
                precondition(!app.previewingSettings && app.userHidden && app.panel.alphaValue == 0)
                precondition(!app.ready && !app.pauseRealEvents && app.pendingSettingsTab == nil)
                print("PASS", page, early ? "early" : "loaded")
            }
        }
        app.petVisibility = .manual
        app.openSettingsAt(tab: nil)
        precondition(app.userHidden && app.panel.alphaValue == 0)
        app.settingsWindow?.close()
        app.petVisibility = .visible
        defaults.register(defaults: ["layer": "normal"])
        app.openSettingsAt(tab: nil)
        precondition(app.panel.level == .floating)
        app.settingsWindow?.miniaturize(nil)
        precondition(waitFor { !app.previewingSettings && app.panel.level == .normal })
        app.openSettingsAt(tab: nil)
        precondition(waitFor { app.previewingSettings && app.panel.level == .floating })
        app.settingsWindow?.close()
        precondition(app.panel.level == .normal && app.layerMode == "normal")
        // 卡册：前台是 CrossPet 时陪着，切去别的程序按原层级，待命跟着收放，手动隐藏优先
        var front = true
        app.frontIsSelf = { front }
        app.openCardsTest()
        precondition(app.panel.level == .floating)
        front = false; app.applyLayer()
        precondition(app.panel.level == .normal && app.panel.alphaValue == 1)
        app.petVisibility = .standby
        precondition(app.panel.alphaValue == 0)
        front = true; app.applyLayer()
        precondition(app.panel.alphaValue == 1 && app.panel.level == .floating)
        front = false; app.applyLayer()
        precondition(app.panel.alphaValue == 0)
        front = true
        app.petVisibility = .manual; app.applyLayer()
        precondition(app.panel.alphaValue == 0)
        app.petVisibility = .visible; app.applyLayer()
        precondition(app.panel.level == .floating)
        app.cardsWindow?.close()
        precondition(app.panel.level == .normal && app.layerMode == "normal")
        print("PASS cards float, switch away, close, standby and manual hide")
        print("PASS settings preview, minimize, restore, close, standby and manual hide")
    }
}
