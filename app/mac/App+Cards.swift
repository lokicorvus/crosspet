import Cocoa
import WebKit

/// 卡册：右键「卡册」打开 web/cards.html（领包、开包、图鉴）。判断全在网页（cards-rules / cards-store / cards-view.js），
/// 这里只开窗口、把装好的弹包（数据目录 cards/<弹>/cards.json）交给页面、存备份 cards.json。
/// 消息约定见 cards.html；设计 docs/superpowers/specs/2026-12-10-抽卡-design.md
extension App {
    // MARK: 备份（数据目录里的 cards.json，规则同 notebook.json）

    var cardsFile: URL { root.appendingPathComponent("cards.json") }

    func saveCardsFile(_ store: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: store, options: [.sortedKeys]) else { return }
        try? data.write(to: cardsFile, options: .atomic)
    }

    /// 交给 restoreCards 的参数：文件里的 JSON 对象，没有 / 坏了就是 null
    func savedCardsJSON() -> String {
        guard let data = try? Data(contentsOf: cardsFile),
              (try? JSONSerialization.jsonObject(with: data)) is [String: Any],
              let text = String(data: data, encoding: .utf8) else { return "null" }
        return text
    }

    /// 装好的弹包：cards/<弹>/cards.json，读得了、是 JSON 对象才算；按弹号排（最新的在后）。
    /// base 是页面（web/cards.html）看图的相对地址
    func cardSets() -> [[String: Any]] {
        let dir = root.appendingPathComponent("cards")
        let names = (try? FileManager.default.contentsOfDirectory(atPath: dir.path)) ?? []
        return names.sorted().compactMap { name in
            guard let data = try? Data(contentsOf: dir.appendingPathComponent(name).appendingPathComponent("cards.json")),
                  let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return nil }
            return ["id": name, "base": "../cards/\(name)/", "data": obj]
        }
    }

    // MARK: 弹包下载（App.cardPacks 报上来的状态，主线程）

    func cardsPackChanged(_ m: [String: Any]) {
        let state = m["state"] as? String ?? ""
        if state != "downloading" { appLog("弹包 \(m["id"] as? String ?? "")：\(state) \(m["error"] as? String ?? "")") }
    }

    // MARK: 窗口

    @objc func openCards() { showCards(test: false) }
    @objc func openCardsTest() { showCards(test: true) }

    func showCards(test: Bool) {
        if let w = cardsWindow, cardsTest != test { w.close() }   // 开着的是另一种模式：关掉重开
        cardsTest = test
        if let w = cardsWindow {
            NSApp.activate(ignoringOtherApps: true)
            w.makeKeyAndOrderFront(nil)
            return
        }
        let config = WKWebViewConfiguration()
        config.userContentController.add(DevBridge(app: self, kind: .cards), name: "cards")
        // file:// 下 WebKit 把每张图都当跨域：画进 canvas 就被「污染」，撕包的卡包贴图传不进 WebGL（包不显示）。
        // 打开这项后同一数据目录下的图算同源（数据目录本来就整个给了读权限）
        config.preferences.setValue(true, forKey: "allowFileAccessFromFileURLs")
        let w = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 960, height: Self.fitHeight(700)),
                         styleMask: [.titled, .closable, .resizable, .miniaturizable], backing: .buffered, defer: false)
        w.title = Lang.t("CrossPet 卡册") + (test ? " · " + Lang.t("测试模式") : "")
        w.isReleasedWhenClosed = false
        w.minSize = NSSize(width: 720, height: 520)
        w.center()
        let v = WKWebView(frame: w.contentView!.bounds, configuration: config)
        v.autoresizingMask = [.width, .height]
        // 读权限给整个数据目录：页面要看 ../cards/<弹>/ 的卡图和 ../characters/ 的立绘
        v.loadFileURL(root.appendingPathComponent("web/cards.html"), allowingReadAccessTo: root)
        w.contentView!.addSubview(v)
        cardsWindow = w
        cardsWeb = v
        NotificationCenter.default.addObserver(forName: NSWindow.willCloseNotification, object: w, queue: .main) { [weak self] _ in
            self?.cardsWeb = nil
            self?.cardsWindow = nil
            self?.refreshCardsBadge()   // 关窗口时可能刚领过包：菜单上的点跟着更新
        }
        NSApp.activate(ignoringOtherApps: true)
        w.makeKeyAndOrderFront(nil)
    }

    /// cards.html 发来的：cardsReady → 先给备份、再给弹包；cardsStore → 写备份
    func handleCards(_ body: Any) {
        guard let d = body as? [String: Any], let v = cardsWeb else { return }
        if d["cardsReady"] as? Bool == true {
            var payload: [String: Any] = ["sets": cardSets(), "spriteBase": "../", "names": displayNames, "lang": Lang.current, "test": cardsTest]
            if let id = currentId {
                if let accent = accents[id] { payload["accent"] = accent }
                let skin = (defaults.dictionary(forKey: "skins") as? [String: String])?[id] ?? ""
                if let idle = cardImages(skin.isEmpty ? id : skin)["idle"] ?? cardImages(id)["idle"] { payload["hero"] = idle }
            }
            let json = (try? JSONSerialization.data(withJSONObject: payload)).flatMap { String(data: $0, encoding: .utf8) } ?? "{}"
            v.evaluateJavaScript("restoreCards(\(savedCardsJSON())); setCards(\(json))", completionHandler: nil)
        }
        if !cardsTest, let store = d["cardsStore"] as? [String: Any] { saveCardsFile(store) }   // 测试模式不写真存档（网页本来也不发，这里再拦一道）
    }

    // MARK: 菜单上的点（现在能领包）

    /// 菜单是每次右键现建的：先用上一次的结果，同时问一次桌宠页面，下次右键就是新的
    func refreshCardsBadge() {
        guard ready else { return }
        web.evaluateJavaScript("typeof cardsBadge === 'function' && cardsBadge()") { [weak self] r, _ in
            self?.cardsBadge = (r as? Bool) == true
        }
    }
}
