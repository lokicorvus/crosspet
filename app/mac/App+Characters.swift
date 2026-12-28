import Carbon
import Cocoa
import CryptoKit
import ServiceManagement
import WebKit

extension App {
    // MARK: 角色

    func sendPlugins() {
        let fm = FileManager.default
        // 先检查停用标记，坏插件阻塞页面时可以从访达恢复。
        let disabled = fm.fileExists(atPath: pluginsDir.appendingPathComponent(".disabled").path)
        let rootOK = (try? pluginsDir.resourceValues(forKeys: [.isSymbolicLinkKey]))?.isSymbolicLink == false
        let ids = disabled || !rootOK ? [] : ((try? fm.contentsOfDirectory(atPath: pluginsDir.path)) ?? []).sorted()
        let list = ids.filter { !$0.hasPrefix(".") }.compactMap { id -> [String: String]? in
            let folder = pluginsDir.appendingPathComponent(id)
            guard (try? folder.resourceValues(forKeys: [.isSymbolicLinkKey]))?.isSymbolicLink == false else { return nil }
            let file = folder.appendingPathComponent("plugin.js")
            guard let info = try? file.resourceValues(forKeys: [.isRegularFileKey, .isSymbolicLinkKey]), info.isSymbolicLink == false,
                  info.isRegularFile == true, let code = try? Data(contentsOf: file) else { return nil }
            // 信任认的是代码内容（plugin-host.js 的 trusted），不看时间和大小：换了内容也能做成一样的
            let hash = SHA256.hash(data: code).map { String(format: "%02x", $0) }.joined()
            return ["id": id, "src": "\(file.absoluteString)?v=\(hash.prefix(16))", "hash": hash]
        }
        guard let data = try? JSONSerialization.data(withJSONObject: list), let json = String(data: data, encoding: .utf8) else { return }
        js("setPlugins(\(json), \(quote(currentVersion)), \(disabled))")
    }

    // 插件启用名单和数据的备份（数据目录里的 plugins-state.json，在 plugins 文件夹外面）。原样存取，内容和对齐规则归网页（plugin-store.js）
    var pluginStateFile: URL { root.appendingPathComponent("plugins-state.json") }
    func savePluginState(_ text: String) { try? Data(text.utf8).write(to: pluginStateFile, options: .atomic) }
    /// 没有这个文件传 null；有但读不到传 false，网页就不会拿自己那份旧的盖掉它
    func restorePluginsCode() -> String {
        do { return "restorePlugins(\(quote(String(decoding: try Data(contentsOf: pluginStateFile), as: UTF8.self))))" }
        catch CocoaError.fileReadNoSuchFile { return "restorePlugins(null)" }
        catch { return "restorePlugins(false)" }
    }

    /// 设置「角色」页卡片墙用的图：角色文件夹里的展示立绘 portrait（衣服卡）、探头头像 avatar（角色卡）和待机图 idle，只给存在的文件
    /// （页面按「展示图 → 待机图 → 色块」退）。和 Windows 版 CardImages.Of 一致
    func cardImages(_ id: String) -> [String: String] {
        let dir = charactersDir.appendingPathComponent(id), pack = PackStore.stampedVersion(dir)
        var d: [String: String] = [:]
        for stem in ["portrait", "portrait-card", "avatar", "idle", "mini"] {   // portrait-card：卡片用的小图；mini：小帮手（外观页的格子）
            if let f = ["webp", "png"].map({ dir.appendingPathComponent("\(stem).\($0)") }).first(where: { FileManager.default.fileExists(atPath: $0.path) }) {
                d[stem] = Self.imageURL(f, pack: pack)
            }
        }
        return d
    }

    /// 图的地址带上版本：皮肤更新、自己换了图以后地址跟着变。地址不变时 WebKit 一直拿内存里的旧图，重启才换（1.4.4-beta.1 更新皮肤后还显示旧立绘）。
    /// 只看修改时间不够：皮肤包里的文件时间都写死成 1980 年，所以再带上包的版本
    static func imageURL(_ file: URL, pack: String?) -> String {
        let a = try? FileManager.default.attributesOfItem(atPath: file.path)
        let at = Int(((a?[.modificationDate] as? Date)?.timeIntervalSince1970 ?? 0) * 1000), size = (a?[.size] as? NSNumber)?.intValue ?? 0
        var c = URLComponents(url: file, resolvingAgainstBaseURL: false)
        c?.queryItems = [URLQueryItem(name: "v", value: "\(pack ?? "")-\(at)-\(size)")]
        return c?.url?.absoluteString ?? file.absoluteString
    }

    /// 扫描 characters/<id>/：character.json + 立绘（.webp / .png）。文件名去掉 -2、-3 后缀是姿态名，idle-blink 是眨眼帧。
    func loadCharacters() {
        followEventGeneration &+= 1
        var chars: [String: Any] = [:]
        appToCharacter = [:]
        characterIds = []
        displayNames = [:]
        let fm = FileManager.default
        let renamed = defaults.dictionary(forKey: "names") as? [String: String] ?? [:]
        let dirs = ((try? fm.contentsOfDirectory(at: charactersDir, includingPropertiesForKeys: nil)) ?? [])
            .sorted(by: { $0.lastPathComponent < $1.lastPathComponent })
        // 立绘：<文件名去掉 -2、-3> 是姿态名，idle-blink 是眨眼帧（照着 idle 本身画的）
        func sprites(_ dir: URL) -> (poses: [String: [String]], blink: String?, blinkBase: String?) {
            let pack = PackStore.stampedVersion(dir)
            let files = ((try? fm.contentsOfDirectory(atPath: dir.path)) ?? [])
                .filter { $0.hasSuffix(".webp") || $0.hasSuffix(".png") }.sorted()
            var poses: [String: [String]] = [:]
            var blink: String?, blinkBase: String?
            for f in files {
                let name = (f as NSString).deletingPathExtension
                if name == "portrait" || name == "portrait-card" || name == "avatar" { continue }   // 展示立绘、探头头像只给设置页的卡片用，不是姿态
                let url = Self.imageURL(dir.appendingPathComponent(f), pack: pack)
                if name == "idle-blink" { blink = url; continue }
                if name == "idle" { blinkBase = url }
                let pose = name.split(separator: "-").first.map(String.init) ?? name
                poses[pose, default: []].append(url)
            }
            return (poses, blink, blinkBase)
        }
        // 皮肤（另一套衣服）：character.json 里写 "skinOf": "<角色>"，不单独算角色；选了它，那个角色就用这套立绘，台词、动作逻辑照旧
        skinChoices = [:]
        var skinSprites: [String: (poses: [String: [String]], blink: String?, blinkBase: String?)] = [:]
        var skinInfo: [String: [String: Any]] = [:]
        for dir in dirs {
            guard let data = try? Data(contentsOf: dir.appendingPathComponent("character.json")),
                  let info = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                  let base = info["skinOf"] as? String else { continue }
            let sp = sprites(dir)
            guard sp.poses["idle"] != nil else { continue }
            skinChoices[base, default: []].append((dir.lastPathComponent, info["skinName"] as? String ?? dir.lastPathComponent))
            skinSprites[dir.lastPathComponent] = sp
            skinInfo[dir.lastPathComponent] = info
        }
        let chosen = defaults.dictionary(forKey: "skins") as? [String: String] ?? [:]
        for dir in dirs {
            guard let data = try? Data(contentsOf: dir.appendingPathComponent("character.json")),
                  var info = try? JSONSerialization.jsonObject(with: data) as? [String: Any], info["skinOf"] == nil else { continue }
            let id = dir.lastPathComponent
            var sp = sprites(dir)
            if let skin = chosen[id], let s = skinSprites[skin], skinChoices[id]?.contains(where: { $0.id == skin }) == true {
                info["festPoses"] = sp.poses.filter { $0.key.hasPrefix("fest_") }   // 节日集合：皮肤没画节日装时借原版的
                sp = s
                info["skin"] = skin   // 网页据此挑彩蛋（有的彩蛋只在穿某件衣服时出现）
                // 皮肤可以有自己的台词 / 登场招呼：写了的覆盖原版，没写的照旧
                if let own = skinInfo[skin]?["lines"] as? [String: Any] {
                    var lines = info["lines"] as? [String: Any] ?? [:]
                    for (k, v) in own { lines[k] = v }
                    info["lines"] = lines
                }
                if let g = skinInfo[skin]?["greeting"] { info["greeting"] = g }
            }
            let (poses, blink, blinkBase) = sp
            let isEgg = info["egg"] as? Bool == true  // 彩蛋角色：不进菜单、不绑应用
            guard isEgg ? poses["pop"] != nil : (poses["idle"] != nil || poses["default"] != nil) else { continue }
            if !isEgg { defaultNames[id] = info["name"] as? String ?? id; baseOutfit[id] = info["outfit"] as? String; accents[id] = info["accent"] as? String }
            if !isEgg, let custom = renamed[id], !custom.isEmpty { info["name"] = custom }
            if !isEgg { info["skinIds"] = (skinChoices[id] ?? []).map(\.id) }   // 装好的皮肤：随机换衣服从这里挑
            info["poses"] = poses
            info["blink"] = blink ?? NSNull()
            info["blinkBase"] = blinkBase ?? NSNull()
            chars[id] = info
            if isEgg { continue }
            characterIds.append(id)
            displayNames[id] = info["name"] as? String ?? id
            for app in (info["apps"] as? [String]) ?? [] { appToCharacter[app] = id }
        }
        guard let json = try? JSONSerialization.data(withJSONObject: ["characters": chars]),
              let arg = String(data: json, encoding: .utf8) else { return }
        manifestJSON = arg
        reactTo = chars.compactMapValues { ($0 as? [String: Any])?["reactTo"] }
        js("init(\(arg))")
        companionsJS("init(\(arg))")   // 额外那几只也换上新的清单（换衣服、改名后）
        devJS("boot(\(arg))")
        // 刚更新完（上次打开的是别的版本）：让她说一声
        let last = defaults.string(forKey: "lastVersion")
        // 「新功能」页看到哪一版了（设置里的小红点用）：没记过时，老用户按上次的版本算（有没看过的就亮），新安装按当前版本（不亮）。要在下面改掉 lastVersion 之前记
        if defaults.string(forKey: "whatsNewSeen") == nil { defaults.set(last ?? currentVersion, forKey: "whatsNewSeen") }
        if last != currentVersion {
            defaults.set(currentVersion, forKey: "lastVersion")
            // 带上上次的版本：这版（跳过的几版合在一起）有新功能就弹「新功能」卡片（见 whats-new.js）
            if last != nil, Self.isNewer(currentVersion, than: last!) { js("justUpdated(\(quote("v" + currentVersion)), \(quote(last!)))") }
        }
    }

    /// why：为什么换（front 跟随前台 / event 跟随事件 / host 按模型 / manual 菜单或设置 / startup / skin 换衣服），记进换角色记录（反馈「角色换得不对」用）
    func switchTo(_ id: String, why: String, via: String = "") {
        let skins = defaults.dictionary(forKey: "skins") as? [String: String] ?? [:]
        Ledger.append(switchesURL, ["from": currentId ?? "", "to": id, "skin": skins[id] ?? "", "why": why, "via": via])
        if id != currentId { appLog("换角色 \(currentId ?? "-") → \(id)（\(why)\(via.isEmpty ? "" : " " + via)）") }
        if id != currentId, notebookOwner == "main" { closeNotebook() }   // 换了角色：她的小本子收起
        currentId = id
        if !soloPet.isEmpty, soloPet != id, why == "manual" || why == "skin" {   // 固定了一个角色时自己换人：改成固定新选的这只
            defaults.set(id, forKey: "soloPet")
            pushMultiPets()
        }
        defaults.set(id, forKey: "character")   // 重启后恢复（didFinish 里）；Windows 的 SwitchTo 也是这么记的
        if dock != nil, !dockOut { DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) { [weak self] in self?.applyDock() } }   // 换了角色，切口位置跟着变
        js("setCharacter(\(quote(id)))")
        pushSettings()
    }

    /// 一个 App 里能用好几家模型（比如 DeepSeek Harness）：它的接入插件把当前角色写在 <角色>-host.json，
    /// 切到这个 App 时换成那个角色。一天内写的才算，角色不存在就还用 character.json 里绑定的
    /// 本身不对应角色、而是能用好几家模型的 App：切过去时按它的接入写的 <宿主>-host.json 换角色，
    /// 当前模型没有对应角色时不换（hostCharacter 返回宿主名，不是角色）
    func hostApp(_ bundle: String) -> String? {
        if Self.isWorkBuddy(bundle) { return "workbuddy" }
        if bundle == "dev.zcode.app" { return "zcode" }
        if bundle == "com.todesktop.230313mzl4w4u92" { return "cursor" }
        if bundle == "cn.trae.app" { return "trae" }   // TRAE 国内版
        if bundle == "com.zhukunpenglinyutong.ccgui" { return "ccgui" }
        if Self.isQoder(bundle) { return "qoder" }
        if bundle == "com.minimax.agent" || bundle == "com.minimax.agent.cn" { return "minimax" }   // MiniMax Code 桌面版
        return nil
    }

    /// WorkBuddy 桌面版。国内版是 com.tencent.workbuddy.mac（5.13.2 实测），国际版按 com.workbuddy. 开头认。
    /// 国内版包里还带着修复工具、更新进度、文件浏览器、子进程这些小程序（com.workbuddy.repair、com.tencent.workbuddy.mac.helper……），都不算
    static func isWorkBuddy(_ bundle: String) -> Bool {
        let b = bundle.lowercased()
        return b == "com.tencent.workbuddy.mac" || (b.hasPrefix("com.workbuddy.") && !["helper", "repair"].contains { b.contains($0) })
    }

    /// Qoder 桌面版。国际版是 com.qoder.app，国内版是 com.qodercn.app；IDE 没装过，按名字里带 qoder 认（推测）。
    /// QoderWork 是另一个产品、没接；安装器、操作电脑的小工具、子进程不算，不然 Qoder 关了它们还在，会以为 Qoder 还开着
    static func isQoder(_ bundle: String) -> Bool {
        let b = bundle.lowercased()
        return b.contains("qoder") && !["qoderwork", "installer", "helper", "computer", "connector", "dock"].contains { b.contains($0) }
    }

    func hostCharacter(_ id: String) -> String {
        let url = stateDir.appendingPathComponent("\(id)-host.json")
        guard let attrs = try? FileManager.default.attributesOfItem(atPath: url.path),
              let stamp = attrs[.modificationDate] as? Date, Date().timeIntervalSince(stamp) < 86400,
              let data = try? Data(contentsOf: url),
              let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            // 还不知道它在用哪个模型（刚装好、还没对话过）：先按它默认的模型换，比如 ZCode 默认是 GLM
            if let d = Self.hostDefaults[id], characterIds.contains(d) { return d }
            return id
        }
        guard let c = obj["character"] as? String, characterIds.contains(c) else { return id }   // 认不出的模型（写的 null）：不换人
        return c
    }
    static let hostDefaults = ["workbuddy": "hunyuan", "zcode": "glm", "qwen": "qwen", "qoder": "qwen", "trae": "doubao", "minimax": "minimax"]

    // 菜单和控制台都能直接 reload；统一在导航开始时撤销旧页面上的异步选择。
    // didFinish 仍按原流程恢复角色、清空 stamps 并重新跟随前台，不改 pendingSwitch 的调度。
    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        guard webView === web else { return }
        pluginPanels.reset()
        followEventGeneration &+= 1
        ready = false
        pageGathering = false   // 页面重载：集合的记录跟着丢了
    }

    /// 切到某个 AI 的 App 后，要在它上面停留一会儿才换角色：
    /// App 启动时窗口会短暂地抢焦点、让焦点，立即响应会来回闪。
    @objc func spaceChanged(_ note: Notification) {
        fullscreenOverride = false
        // 进全屏的动画要一会儿，窗口大小稳定了再看
        for delay in [0.1, 0.8] { DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak self] in self?.checkFullscreen() } }
    }

    @objc func appActivated(_ note: Notification) {
        followEventGeneration &+= 1
        spaceChanged(note)
        guard ready, let app = note.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication else { return }
        pendingSwitch?.cancel()
        pushForeground()   // 多桌宠：前台是不是 AI 软件 / 终端（开关关着、没在集合时不发）
        guard followApps, soloPet.isEmpty, let bundle = app.bundleIdentifier, let mapped = appToCharacter[bundle] ?? hostApp(bundle) else { return }
        let id = hostCharacter(mapped)
        guard id != currentId, characterIds.contains(id) else { return }
        let work = DispatchWorkItem { [weak self] in
            guard NSWorkspace.shared.frontmostApplication?.bundleIdentifier == bundle else { return }
            // 开关开着时先问 FollowPolicy.foregroundTarget（固定了主桌宠、主桌宠的角色最近有会话：不换）；关着时照旧直接换
            self?.followForeground(id, why: "front", via: bundle) { NSWorkspace.shared.frontmostApplication?.bundleIdentifier == bundle }
        }
        pendingSwitch = work
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5, execute: work)
    }

}
