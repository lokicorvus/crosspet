import Cocoa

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

    /// 网页确认点在她身上了：切过去（最小化、隐藏的也拉出来），没开就打开
    func openDesktopApp(character: String, client: String?, say: @escaping (String) -> Void) {
        let ws = NSWorkspace.shared
        guard let bundle = desktopApps(character: character, client: client).first(where: { ws.urlForApplication(withBundleIdentifier: $0) != nil }),
              let url = ws.urlForApplication(withBundleIdentifier: bundle) else {
            appLog("点她打开应用：\(character)@\(client ?? "-") 没找到对应的桌面应用")
            say("say('没找到对应的桌面应用')")
            return
        }
        appLog("点她打开应用：\(character)@\(client ?? "-") → \(bundle)")
        let running = ws.runningApplications.first { $0.bundleIdentifier == bundle }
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
