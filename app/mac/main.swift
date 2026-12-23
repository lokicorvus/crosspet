import Carbon
import Cocoa
import ServiceManagement
import WebKit

// 往已经退出的子进程（codex app-server）写东西时，系统默认发 SIGPIPE 把整个 App 杀掉：忽略它，写失败只返回错误
signal(SIGPIPE, SIG_IGN)

// 测试用：只问一次 GPT 额度，打印 JSON 就退出（tests/codex_quota_probe.sh）
func probeResult(_ rl: [String: Any]?, _ err: String?, _ ms: Int) -> [String: Any] {
    CodexQuotaSource.payload(source: rl != nil ? "live" : "none", rateLimits: rl, error: rl != nil ? nil : err, ms: ms)
}
if CommandLine.arguments.contains("--codex-quota-probe") {
    let sem = DispatchSemaphore(value: 0); var out: [String: Any] = [:]
    if let bin = CodexQuotaSource.findBinary() {
        // CROSSPET_CODEX_TIMEOUT：测试时把 15 秒超时缩短
        let timeout = Double(ProcessInfo.processInfo.environment["CROSSPET_CODEX_TIMEOUT"] ?? "") ?? 15
        CodexQuotaSource.queryLive(binary: bin, timeout: timeout) { rl, err, ms in
            out = probeResult(rl, err, ms); sem.signal()
        }
        sem.wait()
    } else { out = probeResult(nil, "没找到 codex 程序", 0) }
    let d = try! JSONSerialization.data(withJSONObject: out, options: [.sortedKeys])
    print(String(decoding: d, as: UTF8.self)); exit(0)
}

// 测试用：定时到点时要不要问 GPT 额度，打印 yes / no 就退出（tests/codex_quota_probe.sh）。参数：离上次问过几秒、离上次干活几秒（-1 = 没有）
if let i = CommandLine.arguments.firstIndex(of: "--codex-tick-probe") {
    let n = CommandLine.arguments.dropFirst(i + 1).compactMap { Double($0) }
    guard n.count == 2 else { print("参数不对"); exit(1) }
    print(App.codexTickDue(since: n[0], busyAgo: n[1] < 0 ? nil : n[1]) ? "yes" : "no"); exit(0)
}

// 测试用：把一份 Antigravity 额度回复排版，打印结果 JSON 就退出（tests/antigravity_quota_probe.sh）
if let i = CommandLine.arguments.firstIndex(of: "--agy-quota-probe") {
    guard i + 1 < CommandLine.arguments.count, let data = FileManager.default.contents(atPath: CommandLine.arguments[i + 1]),
          let obj = try? JSONSerialization.jsonObject(with: data) else { print("null"); exit(1) }
    let q = App.antigravityParse(obj) ?? [:]
    print(String(decoding: try! JSONSerialization.data(withJSONObject: q), as: UTF8.self)); exit(0)
}

// 测试用：从目录里找 Antigravity 的 daemon/hub_*.json，打印 {pid, token, https, http, version} 或 null 就退出（tests/antigravity_quota_probe.sh）
if let i = CommandLine.arguments.firstIndex(of: "--agy-hub-probe") {
    guard i + 1 < CommandLine.arguments.count else { print("null"); exit(1) }
    guard let h = App.antigravityHub(dirs: [URL(fileURLWithPath: CommandLine.arguments[i + 1])], alive: App.pidAlive) else { print("null"); exit(0) }
    var o: [String: Any] = ["pid": Int(h.pid), "token": h.token, "version": h.version]
    if let p = h.https { o["https"] = p }
    if let p = h.http { o["http"] = p }
    print(String(decoding: try! JSONSerialization.data(withJSONObject: o), as: UTF8.self)); exit(0)
}

// 测试用：跑一次 agy CLI 额度查询，打印结果 JSON 或错误就退出（tests/antigravity_quota_probe.sh）
if CommandLine.arguments.contains("--agy-cli-probe") {
    let sem = DispatchSemaphore(value: 0); var out = "null"
    if let bin = App.agyCliBinary() {
        let timeout = Double(ProcessInfo.processInfo.environment["CROSSPET_AGY_TIMEOUT"] ?? "") ?? 20
        App.queryAgyCli(binary: bin, timeout: timeout) { q, err, _ in
            var obj: [String: Any] = q ?? [:]
            if let err, obj.isEmpty { obj["error"] = err }
            if let d = try? JSONSerialization.data(withJSONObject: obj, options: [.sortedKeys]) {
                out = String(decoding: d, as: UTF8.self)
            }
            sem.signal()
        }
        sem.wait()
    } else { out = "{\"error\":\"没找到 agy 命令\"}" }
    print(out); exit(0)
}

// 测试用：agy CLI 定时到点时要不要问，打印 yes / no（tests/antigravity_quota_probe.sh）。参数：离上次问过几秒、离上次干活几秒（-1 = 没有）
if let i = CommandLine.arguments.firstIndex(of: "--agy-cli-tick-probe") {
    let n = CommandLine.arguments.dropFirst(i + 1).compactMap { Double($0) }
    guard n.count == 2 else { print("参数不对"); exit(1) }
    print(App.agyCliTickDue(since: n[0], busyAgo: n[1] < 0 ? nil : n[1]) ? "yes" : "no"); exit(0)
}

// 测试用：真问一次 Antigravity 额度（不打印令牌），打印 {quota, route, tried} 就退出。后面带一个目录就从那里找 hub 文件
// （tests/antigravity_quota_probe.sh 用假服务）；不带就问本机正在跑的 Antigravity，手动实测用
if let i = CommandLine.arguments.firstIndex(of: "--agy-live-probe") {
    let dirs = i + 1 < CommandLine.arguments.count ? [URL(fileURLWithPath: CommandLine.arguments[i + 1])] : App.agyDaemonDirs
    guard let s = App.antigravityHub(dirs: dirs, alive: App.pidAlive) else { print("null（没找到 daemon/hub_*.json）"); exit(1) }
    let sem = DispatchSemaphore(value: 0)
    var o: [String: Any] = [:], ok = false
    App.askAgy(s, cached: nil) { q, route, tried in
        ok = q != nil
        o = ["quota": q ?? NSNull(), "route": route?.description ?? NSNull(), "tried": tried]
        sem.signal()
    }
    sem.wait()
    print(String(decoding: try! JSONSerialization.data(withJSONObject: o), as: UTF8.self)); exit(ok ? 0 : 1)
}

// 测试用：算一次「换大小时窗口放在哪」，打印 x y 宽 高 就退出（tests/window_place_probe.sh）
if let i = CommandLine.arguments.firstIndex(of: "--window-place-probe") {
    let a = Array(CommandLine.arguments.dropFirst(i + 1))
    let n = a.dropFirst().compactMap { Double($0) }.map { CGFloat($0) }
    guard let anchor = App.Anchor(rawValue: a.first ?? ""), n.count == 9 else { print("参数不对"); exit(1) }
    let r = App.placeWindow(old: NSRect(x: n[0], y: n[1], width: n[2], height: n[3]), size: NSSize(width: n[4], height: n[5]),
                            oldFoot: n[6], newFoot: n[7], anchor: anchor, visibleMinY: n[8])
    print([r.minX, r.minY, r.width, r.height].map { String(format: "%g", Double($0)) }.joined(separator: " ")); exit(0)
}

// 测试用：「跟随系统」时，系统是这些语言分别显示什么（Lang.forSystem），一行一个
if let i = CommandLine.arguments.firstIndex(of: "--lang-probe") {
    for tag in CommandLine.arguments.dropFirst(i + 1) { print(Lang.forSystem(tag)) }
    exit(0)
}

// 测试用：额外那几只第一次出现放在哪，每行打印一只的 x y 宽 高就退出（tests/companion_place_probe.sh）。
// 参数：主桌宠 x y 宽 高、几只、每只宽 高、可见区 x y 宽 高
if let i = CommandLine.arguments.firstIndex(of: "--companion-place-probe") {
    let n = CommandLine.arguments.dropFirst(i + 1).compactMap { Double($0) }.map { CGFloat($0) }
    guard n.count == 11 else { print("参数不对"); exit(1) }
    let slots = App.companionSlots(main: NSRect(x: n[0], y: n[1], width: n[2], height: n[3]), count: Int(n[4]),
                                   size: NSSize(width: n[5], height: n[6]), visible: NSRect(x: n[7], y: n[8], width: n[9], height: n[10]))
    for r in slots { print([r.minX, r.minY, r.width, r.height].map { String(format: "%g", Double($0)) }.joined(separator: " ")) }
    exit(0)
}

// 测试用：「回到右下角」会清掉给的这些设置里的哪几个，每行一个（tests/companion_place_probe.sh）
if let i = CommandLine.arguments.firstIndex(of: "--gather-spots-probe") {
    for key in App.gatherSpotKeys(CommandLine.arguments.dropFirst(i + 1)) { print(key) }
    exit(0)
}

// 测试用：一只一只放（companionOrigin 的纯计算），参数同上，第 5 个是这一轮一共几只；后面每两个数是第几只记过的位置（-1 -1 = 没记过）
if let i = CommandLine.arguments.firstIndex(of: "--companion-seq-probe") {
    let n = CommandLine.arguments.dropFirst(i + 1).compactMap { Double($0) }.map { CGFloat($0) }
    guard n.count >= 11 else { print("参数不对"); exit(1) }
    let main = NSRect(x: n[0], y: n[1], width: n[2], height: n[3]), size = NSSize(width: n[5], height: n[6])
    let vf = NSRect(x: n[7], y: n[8], width: n[9], height: n[10]), total = Int(n[4])
    var placed: [NSRect] = []
    for k in 0..<total {
        let j = 11 + 2 * k
        let saved = j + 1 < n.count && n[j] >= 0 ? NSRect(x: n[j], y: n[j + 1], width: size.width, height: size.height) : nil
        let r = App.companionPick(main: main, others: placed, saved: saved, total: total, size: size, visible: vf)
        placed.append(r)
        print([r.minX, r.minY, r.width, r.height].map { String(format: "%g", Double($0)) }.joined(separator: " "))
    }
    exit(0)
}

// 测试用：上次贴着边的重新出现放哪（App.companionDockSpot）。参数：left|right、原来的 x y 宽 高、可见区 x y 宽 高、别只的 x y（一样大）…
if let i = CommandLine.arguments.firstIndex(of: "--companion-dock-probe") {
    let a = CommandLine.arguments.dropFirst(i + 1), n = a.dropFirst().compactMap { Double($0) }.map { CGFloat($0) }
    guard let side = a.first, n.count >= 8 else { print("参数不对"); exit(1) }
    let others = stride(from: 8, to: n.count - 1, by: 2).map { NSRect(x: n[$0], y: n[$0 + 1], width: n[2], height: n[3]) }
    let r = App.companionDockSpot(want: NSRect(x: n[0], y: n[1], width: n[2], height: n[3]), others: others, side: side,
                                  visible: NSRect(x: n[4], y: n[5], width: n[6], height: n[7]))
    print([r.minX, r.minY].map { String(format: "%g", Double($0)) }.joined(separator: " "))
    exit(0)
}

// 测试用：皮肤包（tests/pack_store_probe.sh）。参数：命令 参数…
if let i = CommandLine.arguments.firstIndex(of: "--pack-probe") {
    let a = Array(CommandLine.arguments.dropFirst(i + 1)), url = { (n: Int) in URL(fileURLWithPath: a[n]) }
    switch a.first {
    case "version" where a.count == 2: print(PackStore.version(of: url(1)) ?? "null")
    case "installed" where a.count == 2: print(PackStore.installedVersion(url(1)) ?? "null")
    case "names": print(a.dropFirst().map { PackStore.validName($0) ? "yes" : "no" }.joined(separator: " "))
    case "sync" where a.count == 3:
        print(PackStore.shouldSync(url(1), catalog: (try? JSONSerialization.jsonObject(with: Data(a[2].utf8))) as? [String: Any]) ? "yes" : "no")
    case "install" where a.count >= 5:
        do { try PackStore.install(zips: a.dropFirst(4).map { URL(fileURLWithPath: $0) }, id: a[2], version: a[3], folder: "characters", root: url(1)); print("ok") } catch { print("failed") }
    case "newer" where a.count == 3: print(App.isNewer(a[1], than: a[2]) ? "yes" : "no")
    case "recover" where a.count == 2: PackStore.recover(root: url(1)); print("ok")
    default: print("参数不对"); exit(1)
    }
    exit(0)
}

// 测试用：下载地址开头（tests/pack_download_probe.sh）
if CommandLine.arguments.contains("--pack-base-probe") { print(PackDownloader.base(repo: "a/b")); exit(0) }
// 测试用：真的下一次皮肤包，每次状态变化打印一行（tests/pack_download_probe.sh）。参数：数据目录、packGet 的 JSON
if let i = CommandLine.arguments.firstIndex(of: "--pack-download-probe") {
    guard i + 2 < CommandLine.arguments.count,
          let m = (try? JSONSerialization.jsonObject(with: Data(CommandLine.arguments[i + 2].utf8))) as? [String: Any] else { print("参数不对"); exit(1) }
    let sem = DispatchSemaphore(value: 0)
    let d = PackDownloader(root: URL(fileURLWithPath: CommandLine.arguments[i + 1]), repo: "a/b") { s in
        let state = s["state"] as? String ?? ""
        print([state, s["error"] as? String, ((s["need"] as? Int64) ?? 0) > 0 ? "need" : nil].compactMap { $0 }.joined(separator: " "))   // need：空间不够时报了还差多少
        if !["downloading", "installing"].contains(state) { sem.signal() }
    }
    d.get(m); sem.wait(); exit(0)
}

let app = NSApplication.shared
let delegate = App()
app.delegate = delegate
app.setActivationPolicy(.accessory)
app.mainMenu = App.editingMainMenu()
app.run()

/// 只信任本机 127.0.0.1 的自签名证书（Antigravity 后台服务用的是自签名 HTTPS）
