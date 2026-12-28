// 导入存档整条流程：临时数据目录 + 真实页面 + 真实外壳代码。只转发存档相关的消息，不启动 AI 接入、补算、更新。
import Cocoa
import WebKit

@main
@MainActor
final class MacSaveProbe: NSObject, WKScriptMessageHandler, WKNavigationDelegate {
    var app: App!, pet: WKWebView!, loads = 0
    func userContentController(_ c: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let d = message.body as? [String: Any] else { return }
        if message.name == "pet" {
            for (key, save) in [("notebookStore", app.saveNotebookFile), ("friendshipStore", app.saveFriendshipFile)] { if let s = d[key] as? [String: Any] { save(s) } }
        }
        if message.name == "settings" && d["cmd"] as? String == "importSave" { app.handleSettings(d) }
        if message.name == "cards", d["cardsReady"] != nil || d["cardsStore"] != nil { app.handleCards(d) }
    }
    // 和 App+Update.swift 的 didFinish 开头一样
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard webView === pet else { return }
        app.importingSave = false
        app.js(app.adoptSaveCode())
        app.js("restoreFriendship(\(app.savedFriendshipJSON()))")
        app.js("restoreNotebook(\(app.savedNotebookJSON()))")
        loads += 1
    }
    static func main() throws {
        _ = NSApplication.shared.setActivationPolicy(.prohibited)
        try MacSaveProbe().run()
    }
    func run() throws {
        let fm = FileManager.default, here = URL(fileURLWithPath: fm.currentDirectoryPath)
        let root = fm.temporaryDirectory.appendingPathComponent(UUID().uuidString), web = root.appendingPathComponent("web")
        try fm.createDirectory(at: root, withIntermediateDirectories: true)
        defer { try? fm.removeItem(at: root); UserDefaults.standard.removePersistentDomain(forName: ProcessInfo.processInfo.processName) }
        try fm.copyItem(at: here.appendingPathComponent("app/web"), to: web)
        app = App(root: root)
        defaults.set(["gpt": "旧名字"], forKey: "names")
        // 旧进度比存档多：混回来就看得出
        try SaveFile.write(["v": 1, "installedAt": 1, "liveSince": 1, "backfilled": true, "chars": ["claude": ["rounds": 999], "kimi": ["rounds": 5]]], to: app.notebookFile)
        try SaveFile.write(["claude+kimi": ["points": 500]], to: app.friendshipFile)
        try SaveFile.write(["v": 1, "gift": 500, "dust": ["got": 9000, "used": 0]], to: app.cardsFile)
        let store = WKWebsiteDataStore.nonPersistent()
        func page(_ name: String, _ file: String) -> WKWebView {
            let config = WKWebViewConfiguration()
            config.websiteDataStore = store
            config.userContentController.add(self, name: name)
            let v = WKWebView(frame: NSRect(x: 0, y: 0, width: 660, height: 740), configuration: config)
            v.navigationDelegate = self
            v.loadFileURL(web.appendingPathComponent(file), allowingReadAccessTo: root)
            return v
        }
        func eval(_ view: WKWebView, _ js: String) -> String {
            var result: String?
            view.evaluateJavaScript("String((()=>{\(js)})())") { v, e in result = v as? String ?? e?.localizedDescription ?? "?" }
            let until = Date().addingTimeInterval(3)
            while result == nil && Date() < until { RunLoop.main.run(until: Date().addingTimeInterval(0.02)) }
            return result ?? "timeout"
        }
        func until(_ name: String, _ ok: () -> Bool, _ why: () -> String = { "" }) {
            let end = Date().addingTimeInterval(10)
            while Date() < end { if ok() { print("PASS", name); return }; RunLoop.main.run(until: Date().addingTimeInterval(0.05)) }
            print("FAIL", name, why()); exit(1)
        }
        func file(_ url: URL) -> [String: Any] { SaveFile.read(url) ?? [:] }
        func rounds(_ o: [String: Any]) -> Int { ((o["chars"] as? [String: [String: Any]]) ?? [:]).values.reduce(0) { $0 + ($1["rounds"] as? Int ?? 0) } }
        let pageRounds = "return Object.values(JSON.parse(localStorage.getItem('crosspet-notebook')||'{}').chars||{}).reduce((n,r)=>n+(r.rounds||0),0)"

        pet = page("pet", "index.html"); app.web = pet
        let settings = page("settings", "settings.html"); app.settingsWeb = settings
        until("开始：页面里是旧进度", { loads == 1 && eval(pet, pageRounds) == "1004" }, { eval(pet, pageRounds) })
        until("设置页载入", { eval(settings, "return typeof savePicked") == "function" })

        // 选文件之后的一步：外壳把文字和现在的进度交给设置页
        let text = try String(contentsOf: here.appendingPathComponent("tests/fixtures/save-1.4.6.json"), encoding: .utf8)
        let now = app.saveFiles.pack(version: "9.9.9", names: [:], skins: [:])
        _ = eval(settings, "savePicked(\(App.json(["text": text, "current": now])))")
        let shown = eval(settings, "return [...document.querySelectorAll('#saveRows td')].map(x=>x.textContent).join('|')")
        until("对比两边都对", { shown.contains("1004") && shown.contains("130") && shown.contains("9500") && shown.contains("544") }, { shown })
        _ = eval(settings, "document.getElementById('saveApply').click()")
        until("动手前收到了确认", { app.importingSave || loads == 2 })
        app.saveNotebookFile(["chars": ["claude": ["rounds": 7777]]])   // 旧页面这时还在记账
        if loads == 1 { until("重载前旧页面写不进来", { rounds(file(app.notebookFile)) == 130 }) }
        until("桌宠页面重载了", { loads == 2 })
        until("页面里整份换掉，旧的没混回来", { eval(pet, pageRounds) == "130" }, { eval(pet, pageRounds) })
        until("好感度也换了", { eval(pet, "return Object.keys(JSON.parse(localStorage.getItem('crosspet-friendship'))).join()") == "claude+gpt" && file(app.friendshipFile).keys.sorted() == ["claude+gpt"] })
        until("名字换了", { defaults.dictionary(forKey: "names") as? [String: String] == ["claude": "小克"] })
        until("设置页说换好了", { eval(settings, "return !document.getElementById('saveNote').classList.contains('hidden') && document.getElementById('savePick').classList.contains('hidden')") == "true" })
        let backups = try fm.contentsOfDirectory(at: app.saveFiles.backups, includingPropertiesForKeys: nil)
        until("备份是原来的进度", { backups.count == 1 && rounds(file(backups[0])["notebook"] as? [String: Any] ?? [:]) == 1004 })

        let cards = page("cards", "cards.html"); app.cardsWeb = cards
        until("卡册打开后是存档里的星屑", { eval(cards, "return CardsStore.dustOf(state)") == "544" }, { eval(cards, "return JSON.stringify(state.dust)") })

        pet.reload()   // 等于重启
        until("重启后还是 130，没有混也没有重来", { loads == 3 && eval(pet, pageRounds) == "130" && rounds(file(app.notebookFile)) == 130 })
    }
}
