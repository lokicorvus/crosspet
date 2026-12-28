import Cocoa
import WebKit
import UniformTypeIdentifiers

// macOS 上 WKWebView 没有这个代理时，点文件输入框等同于取消。张数上限和拖放共用网页校验。
extension App: WKUIDelegate {
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        guard webView === cardsWeb, frame.isMainFrame, let window = cardsWindow,
              webView.url?.standardizedFileURL == root.appendingPathComponent("web/cards.html").standardizedFileURL
        else { completionHandler(nil); return }
        let panel = NSOpenPanel()
        panel.allowedContentTypes = [.png, .jpeg, .webP]
        panel.canChooseDirectories = false
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.beginSheetModal(for: window) { response in
            completionHandler(response == .OK ? panel.urls : nil)
        }
    }
}

/// 卡册：右键「卡册」打开 web/cards.html（领包、开包、图鉴）。判断全在网页（cards-rules / cards-store / cards-view.js），
/// 这里只开窗口、把装好的弹包（数据目录 cards/<弹>/cards.json）交给页面、存备份 cards.json，照页面的消息取弹包索引、下弹包、转进度。
/// 消息约定见 cards.html；设计 docs/superpowers/specs/2026-12-10-抽卡-design.md
extension App {
    // MARK: 备份（数据目录里的 cards.json，规则同 notebook.json）

    var cardsFile: URL { root.appendingPathComponent("cards.json") }

    func saveCardsFile(_ store: [String: Any]) {
        guard !importingSave else { return }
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

    /// 装着的弹包各是哪个版本：读 cards/<弹>/.crosspet-pack.json，没有记号的（以前手放进去的）算一次、写上
    func cardsInstalled(_ sets: [[String: Any]]) -> [String: String] {
        let dir = root.appendingPathComponent("cards")
        var installed: [String: String] = [:]
        for set in sets {
            guard let id = set["id"] as? String, let v = PackStore.installedVersion(dir.appendingPathComponent(id)) else { continue }
            installed[id] = v
        }
        return installed
    }

    /// 交给 setCards 的：装好的弹、各自的版本、程序版本（页面拿它挑能下的弹）、看图的地址和当前角色
    func cardsPayload() -> [String: Any] {
        let sets = cardSets()
        var payload: [String: Any] = ["sets": sets, "installed": cardsInstalled(sets), "app": currentVersion,
                                      "spriteBase": "../", "names": displayNames, "lang": Lang.current, "test": cardsTest]
        // 仅本机联调启动器传入临时配对信息，飞书凭据不进桌宠。
        if !cardsTest, let local = ProcessInfo.processInfo.environment["CROSSPET_COMMUNITY_LOCAL"] {
            payload["communityLocal"] = local
        }
        if let id = currentId {
            if let accent = accents[id] { payload["accent"] = accent }
        }
        return payload
    }

    // MARK: 弹包下载

    /// 弹包索引叫什么：测试版（版本带 - 后缀）看 cards-index-test.json，正式版看 cards-index.json。Windows 的 VersionRule.CardsIndexName 同样规则
    static func cardsIndexName(_ version: String) -> String { version.contains("-") ? "cards-index-test.json" : "cards-index.json" }

    /// 取弹包索引交给页面：setCardsIndex(<JSON 对象>)，取不到、不是 JSON 对象就是 null。不带 cookie，15 秒超时
    func fetchCardsIndex() {
        let name = Self.cardsIndexName(currentVersion)
        guard let url = URL(string: "\(PackDownloader.base(repo: repoSlug))/packs/\(name)") else { cardsWeb?.evaluateJavaScript("setCardsIndex(null)", completionHandler: nil); return }
        let c = URLSessionConfiguration.ephemeral
        c.timeoutIntervalForRequest = 15
        c.timeoutIntervalForResource = 15
        let session = URLSession(configuration: c)
        session.dataTask(with: url) { [weak self] data, response, _ in
            var json = "null"
            if (response as? HTTPURLResponse)?.statusCode == 200, let data,
               let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any] { json = Self.json(obj) }
            DispatchQueue.main.async {
                if json == "null" { self?.appLog("弹包索引 \(name) 取不到") }
                self?.cardsWeb?.evaluateJavaScript("setCardsIndex(\(json))", completionHandler: nil)
            }
        }.resume()
        session.finishTasksAndInvalidate()
    }

    /// App.cardPacks 报上来的状态（主线程）：记下每个弹最后一条；窗口开着就转给页面。
    /// 装好了先把新的弹交给页面（setCards），再报 done——页面收到 done 时这个弹已经在了
    func cardsPackChanged(_ m: [String: Any]) {
        let id = m["id"] as? String ?? "", state = m["state"] as? String ?? ""
        if state != "downloading" { appLog("弹包 \(id)：\(state) \(m["error"] as? String ?? "")") }
        cardsPackStates[id] = m
        guard let v = cardsWeb else { return }   // 窗口关着：下载照样继续，打开时再补
        if state == "done" { v.evaluateJavaScript("setCards(\(Self.json(cardsPayload())))", completionHandler: nil) }
        v.evaluateJavaScript("packState(\(Self.json(m)))", completionHandler: nil)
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
            ownWindowChanged()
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
        v.uiDelegate = self
        v.autoresizingMask = [.width, .height]
        // 卡册一直是深色：窗口、标题栏、网页还没画出来时的底都是 cards.html 的底色 #15131a，打开不闪白
        let night = NSColor(srgbRed: 0x15 / 255.0, green: 0x13 / 255.0, blue: 0x1a / 255.0, alpha: 1)
        w.appearance = NSAppearance(named: .darkAqua)
        w.backgroundColor = night
        v.underPageBackgroundColor = night
        v.setValue(false, forKey: "drawsBackground")
        // 读权限给整个数据目录：页面要看 ../cards/<弹>/ 的卡图和 ../characters/ 的立绘
        v.loadFileURL(root.appendingPathComponent("web/cards.html"), allowingReadAccessTo: root)
        w.contentView!.addSubview(v)
        cardsWindow = w
        cardsWeb = v
        w.delegate = self
        NSApp.activate(ignoringOtherApps: true)
        w.makeKeyAndOrderFront(nil)
        ownWindowChanged()
    }

    /// cards.html 发来的：cardsReady → 先给备份、再给弹包，再补上窗口关着时的下载状态；cardsStore → 写备份；
    /// cardsIndex → 取弹包索引；packGet / packCancel → 只收卡册的（kind 是 cards），交给 cardPacks
    func handleCards(_ body: Any) {
        guard let d = body as? [String: Any], let v = cardsWeb else { return }
        if let name = d["cardSound"] as? String { sounds.card(name, at: root); return }
        if d["cardsReady"] as? Bool == true {
            let states = cardsPackStates.keys.sorted().compactMap { cardsPackStates[$0] }.map { "packState(\(Self.json($0)))" }
            v.evaluateJavaScript(([adoptSaveCode() + "restoreCards(\(savedCardsJSON()))", "setCards(\(Self.json(cardsPayload())))"] + states).joined(separator: "; "), completionHandler: nil)
        }
        if !cardsTest, let store = d["cardsStore"] as? [String: Any] { saveCardsFile(store) }   // 测试模式不写真存档（网页本来也不发，这里再拦一道）
        if d["cardsIndex"] as? Bool == true { fetchCardsIndex() }
        if let m = d["packGet"] as? [String: Any], m["kind"] as? String == "cards" { cardPacks.get(m) }
        if let m = d["packCancel"] as? [String: Any], m["kind"] as? String == "cards", let id = m["id"] as? String { cardPacks.cancel(kind: "cards", id: id) }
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
