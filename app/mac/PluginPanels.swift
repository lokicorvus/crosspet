import Cocoa
import WebKit

/// 窗口只打开包内固定页面。闭包、菜单目标和动作白名单由主桌宠页管理。
final class PluginPanels: NSObject, NSWindowDelegate, WKScriptMessageHandler, WKNavigationDelegate {
    final class Panel {
        let window: NSWindow
        let view: WKWebView
        var model: String
        var loaded = false
        init(_ w: NSWindow, _ v: WKWebView, _ json: String) {
            window = w; view = v; model = json
        }
        func paint() {
            if loaded { view.evaluateJavaScript("renderPanel(\(model))", completionHandler: nil) }
        }
    }

    private weak var app: App?
    private var entries: [(key: String, label: String, group: String)] = []
    private(set) var windows: [String:Panel] = [:]

    init(_ app: App) { self.app = app; super.init() }

    func reset() {
        entries.removeAll()
        for panel in Array(windows.values) { panel.window.close() }
    }

    func appendMenu(to menu: NSMenu) {
        guard !entries.isEmpty else { return }
        let item = NSMenuItem(title: "插件", action: nil, keyEquivalent: "")
        let children = NSMenu()
        var submenus: [String: NSMenu] = [:]
        for entry in entries {
            let command = NSMenuItem(title: entry.label, action: #selector(run(_:)), keyEquivalent: "")
            command.representedObject = entry.key
            command.target = self
            if entry.group.isEmpty { children.addItem(command); continue }
            let sub: NSMenu
            if let existing = submenus[entry.group] { sub = existing }
            else {
                sub = NSMenu()
                submenus[entry.group] = sub
                let holder = NSMenuItem(title: entry.group, action: nil, keyEquivalent: "")
                holder.submenu = sub
                children.addItem(holder)
            }
            sub.addItem(command)
        }
        item.submenu = children
        menu.addItem(item)
    }

    @objc private func run(_ sender: NSMenuItem) {
        if let key = sender.representedObject as? String, entries.contains(where: { $0.0 == key }) {
            send(["op":"menu", "key":key])
        }
    }

    private func send(_ message: [String:Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: message),
              let json = String(data:data, encoding:.utf8) else { return }
        app?.js("pluginUIMessage(\(json))")
    }

    // 只读固定的角色头像或登记过的插件图片。面板本身不扩大文件访问权限。
    private func images(_ view: [String:Any], root: URL) -> [String:Any] {
        guard var blocks = view["blocks"] as? [[String:Any]] else { return view }
        var result = view, count = 0
        for i in blocks.indices where blocks[i]["type"] as? String == "image" {
            blocks[i].removeValue(forKey: "data")
            count += 1
            guard count <= 8, let file = blocks[i]["file"] as? String,
                  file.range(of: #"\A(?:plugins/[a-zA-Z0-9_-]{1,64}/assets/[a-zA-Z0-9_-]{1,80}\.(?:png|jpg|jpeg|webp)|characters/[a-zA-Z0-9_-]{1,80}/avatar\.webp)\z"#, options:.regularExpression) != nil else { continue }
            let base = root.resolvingSymlinksInPath()
            let url = base.appendingPathComponent(file)
            guard url.resolvingSymlinksInPath().path == url.path,
                  let info = try? url.resourceValues(forKeys:[.fileSizeKey,.isRegularFileKey]),
                  info.isRegularFile == true, let size = info.fileSize, (1...262144).contains(size),
                  let data = try? Data(contentsOf:url), data.count == size else { continue }
            blocks[i]["data"] = data.base64EncodedString()
        }
        result["blocks"] = blocks
        return result
    }

    func handle(_ msg: [String:Any]) {
        guard let app, let op = msg["op"] as? String else { return }
        if op == "menu" {
            entries = (msg["entries"] as? [[String:Any]] ?? []).compactMap { e in
                guard let key = e["key"] as? String, let label = e["label"] as? String else { return nil }
                return (key, label, e["group"] as? String ?? "")
            }
            return
        }
        guard let token = msg["token"] as? String, !token.isEmpty else { return }
        if op == "close" { windows[token]?.window.close(); return }
        if op == "focus" { if let p = windows[token] { focus(p.window) }; return }
        guard op == "open" || op == "update", let model = msg["view"] as? [String:Any],
              let data = try? JSONSerialization.data(withJSONObject:images(model, root:app.root)),
              let json = String(data:data, encoding:.utf8) else { return }
        if let p = windows[token] { p.model = json; p.paint(); return }
        guard op == "open", let title = msg["title"] as? String else { return }
        let conf = WKWebViewConfiguration()
        conf.websiteDataStore = .nonPersistent()
        conf.userContentController.add(self, name:"pluginPanel")
        let w = NSWindow(contentRect:NSRect(x:0, y:0, width:440, height:App.fitHeight(560)),
                         styleMask:[.titled,.closable,.miniaturizable,.resizable], backing:.buffered, defer:false)
        w.title = title
        w.minSize = NSSize(width:340, height:280)
        w.isReleasedWhenClosed = false
        w.delegate = self
        w.center()
        let v = WKWebView(frame:w.contentView!.bounds, configuration:conf)
        v.autoresizingMask = [.width,.height]
        v.navigationDelegate = self
        w.contentView!.addSubview(v)
        windows[token] = Panel(w,v,json)
        let web = app.root.appendingPathComponent("web")
        v.loadFileURL(web.appendingPathComponent("plugin-panel.html"), allowingReadAccessTo:web)
        focus(w)
    }

    private func focus(_ window: NSWindow) {
        if window.isMiniaturized { window.deminiaturize(nil) }
        NSApp.activate(ignoringOtherApps:true)
        window.makeKeyAndOrderFront(nil)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard let panel = windows.values.first(where: { $0.view === webView }) else { return }
        panel.loaded = true
        panel.paint()
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let body = message.body as? [String:Any],
              let token = windows.first(where: { $0.value.view === message.webView })?.key else { return }
        send(["op":"action", "token":token, "body":body])
    }

    func windowWillClose(_ notification: Notification) {
        guard let w = notification.object as? NSWindow,
              let token = windows.first(where: { $0.value.window === w })?.key,
              let p = windows.removeValue(forKey:token) else { return }
        p.view.configuration.userContentController.removeScriptMessageHandler(forName:"pluginPanel")
        p.view.navigationDelegate = nil
        p.view.stopLoading()
        p.view.removeFromSuperview()
        send(["op":"closed", "token":token])
    }
}
