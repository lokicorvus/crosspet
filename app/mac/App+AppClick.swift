import Cocoa
import UniformTypeIdentifiers

/// 点桌宠切到她代表的 AI 应用，没开就打开（设置 → 角色 → 点她打开对应应用；Windows 版见 DirectHost.HandleAppClick）。
/// appClick：double 双击（默认，单击还是摸头）/ single 单击（摸头用右键菜单）/ off 关。
/// 点在「新功能」卡片上不算：外壳只管是第几下，交给网页 appClick(x, y) 判断，点在她身上网页回 { openApp, client }
extension App {
    var appClickMode: String {
        let s = defaults.string(forKey: "appClick")
        return s == "single" || s == "off" ? s! : "double"
    }

    /// DragView 的单击（clickCount 第几下）→ 摸头，或者交给网页去开应用。x、y 是画布坐标
    func petClicked(count: Int, x: Double, y: Double, js run: (String) -> Void) {
        let at = String(format: "%.1f, %.1f", x, y)
        switch appClickMode {
        case "single": run("appClick(\(at))")
        case "double" where count >= 2: run("appClick(\(at))")   // 第一下已经摸过头了，第二下只开应用
        default: run("handleClick('pat', \(at))")
        }
    }

    /// 这些包名就算没在跑也认得（宿主程序按前缀认的 WorkBuddy、Qoder 只在开着时找得到）
    static let knownDesktopBundles = [claudeDesktopBundle, "com.openai.codex", "com.openai.chat", "com.google.antigravity",
                                      "dev.zcode.app", "com.todesktop.230313mzl4w4u92", "cn.trae.app", "com.zhukunpenglinyutong.ccgui", "com.minimax.agent", "com.minimax.agent.cn"]

    /// 有客户端归属时按客户端找（代表 Cursor 的 Claude 开 Cursor）；没有归属才用角色自己绑的应用，再加上默认由她演的宿主（hostDefaults，自己的排前面）。
    /// 在跑的排前面；Codex 和旧版 ChatGPT 共用客户端，优先新版
    func desktopApps(character: String, client: String?) -> [String] {
        let running = NSWorkspace.shared.runningApplications.filter { !$0.isTerminated && $0.activationPolicy == .regular }.compactMap(\.bundleIdentifier)
        let all = Set(running + Array(appToCharacter.keys) + Self.knownDesktopBundles)
        func own(_ b: String) -> Bool { appToCharacter[b] == character || hostApp(b) == character }
        let mine = all.filter { b in
            if let client, !client.isEmpty { return clientOf(b) == client }
            return own(b) || hostApp(b).flatMap { Self.hostDefaults[$0] } == character   // GLM 自己没有桌面应用，开 ZCode
        }
        return mine.sorted { a, b in
            let ra = running.contains(a), rb = running.contains(b)
            if ra != rb { return ra }
            if own(a) != own(b) { return own(a) }
            if (a == "com.openai.codex") != (b == "com.openai.codex") { return a == "com.openai.codex" }
            return a < b
        }
    }

    // MARK: 打开哪个应用（设置页，每个角色各记各的）

    /// { 角色 id: { id: bundle id, name } }，没选过的不在里面
    var appTargets: [String: [String: String]] { defaults.dictionary(forKey: "appTargets") as? [String: [String: String]] ?? [:] }

    /// 只列桌面 AI。优先认已绑定的包名，补充没有自动跟随规则的独立客户端。
    static func isAITarget(_ id: String, name: String, mapped: Set<String>, names: Set<String>) -> Bool {
        if mapped.contains(id) || knownDesktopBundles.contains(id) { return true }
        if isQoder(id) || (id.hasPrefix("com.workbuddy.") && !id.lowercased().contains("helper")) { return true }
        return names.contains(name.trimmingCharacters(in: .whitespacesAndNewlines).lowercased())
    }

    static func installedApps(mapped: Set<String>, names: Set<String>, in roots: [String] = ["/Applications", NSHomeDirectory() + "/Applications"]) -> [[String: String]] {
        let fm = FileManager.default
        var out: [[String: String]] = [], seen: Set<String> = [Bundle.main.bundleIdentifier ?? ""]
        func scan(_ dir: String, _ deeper: Bool) {
            for name in (try? fm.contentsOfDirectory(atPath: dir)) ?? [] where !name.hasPrefix(".") {
                let path = dir + "/" + name
                if !name.hasSuffix(".app") { if deeper { scan(path, false) }; continue }
                guard let id = NSDictionary(contentsOfFile: path + "/Contents/Info.plist")?["CFBundleIdentifier"] as? String,
                      !seen.contains(id) else { continue }
                let shown = fm.displayName(atPath: path)
                let label = shown.hasSuffix(".app") ? String(shown.dropLast(4)) : shown
                let fileLabel = String(name.dropLast(4))
                guard isAITarget(id, name: label, mapped: mapped, names: names) || names.contains(fileLabel.lowercased()),
                      NSWorkspace.shared.urlForApplication(withBundleIdentifier: id) != nil else { continue }
                seen.insert(id)
                out.append(["id": id, "name": names.contains(fileLabel.lowercased()) ? fileLabel : label])
            }
        }
        for r in roots { scan(r, true) }
        return out.sorted { $0["name"]!.localizedStandardCompare($1["name"]!) == .orderedAscending }
    }

    /// 设置页要程序列表：后台扫，扫完交回去
    func sendInstalledApps() {
        let mapped = Set(appToCharacter.keys), file = root.appendingPathComponent("web/ai-apps.txt")
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            let catalog = (try? String(contentsOf: file, encoding: .utf8)) ?? ""
            let names = Set(catalog.split(whereSeparator: { $0.isNewline }).map { $0.lowercased() })
            let apps = App.installedApps(mapped: mapped, names: names)
            guard let data = try? JSONSerialization.data(withJSONObject: apps), let text = String(data: data, encoding: .utf8) else { return }
            DispatchQueue.main.async {
                self?.offeredApps = apps
                self?.settingsWeb?.evaluateJavaScript("setApps(\(text), true)", completionHandler: nil)
            }
        }
    }

    /// 手选允许应用程序目录之外的客户端。路径只从系统面板获取，打开时重验包名。
    static func pickedApplication(_ url: URL) -> [String: String]? {
        guard url.isFileURL, url.pathExtension.lowercased() == "app",
              let bundle = Bundle(url: url), let id = bundle.bundleIdentifier, !id.isEmpty,
              id != Bundle.main.bundleIdentifier, id != "io.github.crosspet",
              let executable = bundle.executableURL, FileManager.default.isExecutableFile(atPath: executable.path)
        else { return nil }
        return ["id": id, "name": url.deletingPathExtension().lastPathComponent, "path": url.path, "manual": "1"]
    }

    func pickApp(_ character: String) {
        guard characterIds.contains(character), let window = settingsWindow, window.attachedSheet == nil else { return }
        let panel = NSOpenPanel()
        panel.allowedContentTypes = [.applicationBundle]
        panel.canChooseDirectories = false
        panel.allowsMultipleSelection = false
        panel.directoryURL = URL(fileURLWithPath: "/Applications")
        panel.message = Lang.t("选择桌面应用")
        panel.beginSheetModal(for: window) { [weak self] response in
            guard response == .OK, let self, self.characterIds.contains(character) else { return }
            guard let url = panel.url, let target = Self.pickedApplication(url) else {
                self.settingsWeb?.evaluateJavaScript("appPickFailed()", completionHandler: nil)
                return
            }
            var all = self.appTargets
            all[character] = target
            defaults.set(all, forKey: "appTargets")
            self.pushSettings()
        }
    }

    /// 设置页选了（app 为空 = 改回自动）。只认刚才列出去的程序
    func setAppTarget(_ character: String, _ app: [String: Any]?) {
        guard characterIds.contains(character) else { return }
        var all = appTargets
        if let app {
            guard let hit = offeredApps.first(where: { $0["id"] == app["id"] as? String }) else { return }
            all[character] = hit
        } else { all.removeValue(forKey: character) }
        defaults.set(all, forKey: "appTargets")
    }

    /// 网页确认点在她身上了：切过去（最小化、隐藏的也拉出来），没开就打开
    func openDesktopApp(character: String, client: String?, say: @escaping (String) -> Void) {
        let ws = NSWorkspace.shared
        // 给她选过应用（设置「打开哪个应用」）：一律开那个，删了也不改开别的
        let candidates = appTargets[character]?["id"].map { [$0] } ?? desktopApps(character: character, client: client)
        let targetURL: URL?
        if let target = appTargets[character], let path = target["path"] {
            let file = URL(fileURLWithPath: path)
            targetURL = Self.pickedApplication(file)?["id"] == target["id"] ? file : nil
        } else {
            targetURL = candidates.lazy.compactMap { ws.urlForApplication(withBundleIdentifier: $0) }.first
        }
        guard let url = targetURL, let bundle = Bundle(url: url)?.bundleIdentifier else {
            appLog("点她打开应用：\(character)@\(client ?? "-") 没找到对应的桌面应用")
            say("say('没找到对应的桌面应用')")
            return
        }
        appLog("点她打开应用：\(character)@\(client ?? "-") → \(bundle)")
        let running = ws.runningApplications.first { $0.bundleIdentifier == bundle && $0.bundleURL == url }
        running?.unhide()
        running?.activate(options: [.activateAllWindows])
        let config = NSWorkspace.OpenConfiguration()
        config.activates = true
        ws.openApplication(at: url, configuration: config) { [weak self] _, error in
            guard let error else { return }
            DispatchQueue.main.async {
                self?.appLog("点她打开应用：\(bundle) 没能打开：\(error.localizedDescription)")
                say("say('桌面应用没能打开')")
            }
        }
    }
}
