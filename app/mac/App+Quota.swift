import Carbon
import Cocoa
import ServiceManagement
import WebKit

extension App {
    // MARK: GPT 额度（可选，默认关）：什么时候拿、从哪拿（来源见文件末尾 CodexQuotaSource）
    enum CodexWhy { case now, turnEnd, tick }

    /// 打开额度显示 / 页面就绪：马上问；Codex 回完一轮：隔 20 秒以上才问；定时（每分钟）：见 codexTickDue。
    /// 藏着、屏幕休眠时定时的不查（和 Windows 版 Pet.Quota.cs 一致）
    func refreshCodexQuota(_ why: CodexWhy) {
        guard ready, defaults.bool(forKey: "gptQuota"), !codexInFlight else { return }
        if why == .tick && (screensAsleep || userHidden) { return }
        let since = Date().timeIntervalSince(codexLiveAt)
        let askLive: Bool
        switch why {
        case .now: askLive = true
        case .turnEnd: askLive = since >= 20
        case .tick: askLive = Self.codexTickDue(since: since, busyAgo: codexBusyAt.map { Date().timeIntervalSince($0) })
        }
        if !askLive { return }
        codexLiveAt = Date()
        codexInFlight = true
        // 找程序可能要起一次登录 shell，放到后台，别卡住桌宠。程序被更新挪走的话 findBinary 下次会发现路径不在、重新找
        DispatchQueue.global(qos: .utility).async {
            let finish = { (rl: [String: Any]?, err: String?, ms: Int) in
                DispatchQueue.main.async {
                    self.codexInFlight = false
                    self.applyCodex(rateLimits: rl, error: err, ms: ms)
                }
            }
            guard let bin = CodexQuotaSource.findBinary() else { finish(nil, "没找到 codex 程序", 0); return }
            CodexQuotaSource.queryLive(binary: bin, done: finish)
        }
    }

    /// 定时到点时要不要问：Codex 在干活（10 分钟内有不是 Stop 的事件，长命令中途可能好几分钟没事件）1 分钟一次，
    /// 闲着 2 分钟一次（别处用了 Codex 也能较快跟上）。实测一次约 0.15 秒 CPU，每分钟一次平均约 0.25% 一个核心。
    /// 定时器每 60 秒一跳会有一两秒误差，门槛各留 5 秒（tests/codex_quota_probe.sh 测）
    static func codexTickDue(since: TimeInterval, busyAgo: TimeInterval?) -> Bool {
        let busy = busyAgo.map { $0 < 600 } ?? false
        return since >= (busy ? 55 : 115)
    }

    /// 交给网页：问到了就是 live；没问到、但以前问到过，就接着显示最后一次的数（stale，网页标上是几点的数据）；从没问到过就不显示
    func applyCodex(rateLimits: [String: Any]?, error: String?, ms: Int) {
        guard defaults.bool(forKey: "gptQuota") else { return }   // 查的途中关掉了额度显示
        if let rl = rateLimits { codexLast = (rl, Date()); codexNote = "" }
        else if codexLast == nil { codexNote = "问不到 Codex：\(error ?? "原因不明")" }
        if rateLimits == nil { appLog("GPT 额度查询失败：\(error ?? "原因不明")") }
        let tag = rateLimits != nil ? "Codex 服务，\(String(format: "%.1f", Double(ms) / 1000)) 秒" : "没问到：\(error ?? "原因不明")"
        lastGptQuota = "\(Self.clock()) （\(tag)）" + (codexLast.map { (rateLimits == nil ? "沿用 \(Self.hm($0.at)) 的数：" : "") + CodexQuotaSource.brief($0.rateLimits) } ?? "")
        pushSettings()
        guard let last = codexLast else { quotaJS("gpt", "setCodexQuota(null)"); return }
        var p = CodexQuotaSource.payload(source: rateLimits != nil ? "live" : "stale", rateLimits: last.rateLimits, error: error, ms: ms)
        p["at"] = last.at.timeIntervalSince1970
        guard let d = try? JSONSerialization.data(withJSONObject: p), let arg = String(data: d, encoding: .utf8) else { return }
        quotaJS("gpt", "setCodexQuota(\(arg))")   // 额外那只是 GPT、显示额度：也拿一份
    }

    // MARK: Gemini 额度（可选，默认关）
    // Antigravity 在本机跑着一个后台服务（language_server），它自己的界面就是向它要额度的。
    // 这里做同样的事：取本机接口的防伪令牌（每次启动随机生成、只在本机有效，不是账号凭据），
    // 只调额度接口、只取额度数字；令牌只在内存里用，不存盘、不外传。Antigravity 没开就不显示。
    // 令牌在哪：2.34 起（2026-11 实测 2.34.0）不再写在启动参数里，改写进 ~/.gemini/antigravity/daemon/hub_<端口>.json
    // （pid、httpsPort、httpPort、csrfToken；2.42 起 httpsPort 是 0，只开 HTTP）；更早的版本在 language_server 的 --csrf_token 参数里。两种都认，新的优先。

    enum AgyWhy { case now, turnEnd, tick, launch }   // launch：Antigravity 刚打开（见 watchAntigravity），只问它的服务，不找 agy 命令行

    /// 存下来的上次额度还能不能用：最多 7 天前的（周额度早重置过了，再旧的没有意义）
    static func agySaved(_ raw: [String: Any]?, now: Date = Date()) -> (quota: [String: Any], at: Date)? {
        guard let q = raw?["quota"] as? [String: Any], q["text"] is String, let t = raw?["at"] as? Double else { return nil }
        let age = now.timeIntervalSince1970 - t
        return age >= -60 && age < 7 * 86400 ? (q, Date(timeIntervalSince1970: t)) : nil
    }

    /// 每 3 秒看一眼 daemon 目录（只取两个修改时间）。变了 = Antigravity 刚打开或刚关掉：马上问，30 秒内没问到就接着试。
    /// 不然要等下一次定时（最长 60 秒），打开一会儿就关的话一次都问不到
    func watchAntigravity() {
        guard ready, defaults.bool(forKey: "agyQuota") else { return }
        let stamp = Self.agyDaemonDirs.map { stateModified(at: $0.path) }
        if stamp != agyDaemonStamp { agyDaemonStamp = stamp; agyLaunchUntil = Date().addingTimeInterval(30) }
        if Date() < agyLaunchUntil { refreshAntigravityQuota(.launch) }
    }

    static var agyCachedCliBinary: String?
    static let agyDaemonDir = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(".gemini/antigravity/daemon")
    static let agyDaemonDirs = [
        FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(".gemini/antigravity/daemon"),
        FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(".gemini/antigravity-cli/daemon"),
    ]

    static func agyCliTickDue(since: TimeInterval, busyAgo: TimeInterval?) -> Bool {
        let busy = busyAgo.map { $0 < 600 } ?? false
        return since >= (busy ? 115 : 295)
    }

    static func agyCliDue(_ why: AgyWhy, since: TimeInterval, busyAgo: TimeInterval?) -> Bool {
        switch why {
        case .now: return true
        case .turnEnd: return since >= 20
        case .tick: return agyCliTickDue(since: since, busyAgo: busyAgo)
        case .launch: return false
        }
    }

    static func agyCliBinary() -> String? {
        let fm = FileManager.default
        if let o = ProcessInfo.processInfo.environment["CROSSPET_AGY_BIN"] { return fm.isExecutableFile(atPath: o) ? o : nil }
        if let c = agyCachedCliBinary, fm.isExecutableFile(atPath: c) { return c }
        agyCachedCliBinary = nil
        if let p = CodexQuotaSource.loginShellWhich("agy"), fm.isExecutableFile(atPath: p) { agyCachedCliBinary = p; return p }
        let home = fm.homeDirectoryForCurrentUser.path
        agyCachedCliBinary = [
            "\(home)/.local/bin/agy",
            "\(home)/.gemini/antigravity-cli/bin/agy",
            "/opt/homebrew/bin/agy",
            "/usr/local/bin/agy",
        ].first { fm.isExecutableFile(atPath: $0) }
        return agyCachedCliBinary
    }

    static func parseAgyCliOutput(_ text: String) -> ([String: Any]?, String?) {
        let raw = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !raw.isEmpty else { return (nil, "agy usage 没有输出") }
        var obj: [String: Any]?
        if raw.hasPrefix("{"), raw.hasSuffix("}"), let data = raw.data(using: .utf8) {
            obj = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
        }
        if obj == nil {
            for line in raw.split(whereSeparator: \.isNewline).reversed() {
                let s = line.trimmingCharacters(in: .whitespacesAndNewlines)
                if s.hasPrefix("{"), s.hasSuffix("}"), let data = s.data(using: .utf8),
                   let cand = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] {
                    obj = cand; break
                }
            }
        }
        guard let root = obj else { return (nil, "agy usage 输出不是 JSON") }
        if let st = root["status"] as? String, !st.isEmpty, st != "SUCCESS" {
            return (nil, (root["error"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? "agy usage 状态 \(st)")
        }
        if let parsed = antigravityParse(root) { return (parsed, nil) }
        return (nil, "agy usage 没给额度")
    }

    static func queryAgyCli(binary: String, timeout: TimeInterval = 20, done: @escaping ([String: Any]?, String?, Int) -> Void) {
        let started = Date()
        let p = Process(); p.executableURL = URL(fileURLWithPath: binary); p.arguments = ["usage", "--json"]
        // #95：不让 agy 顺带检查更新（约 15 分钟一次，会再起一个 agy；Windows 上闪黑框）。只对查额度这一次，用户自己用 agy 照常更新。和 Windows 的 QuietCli 一致
        var env = ProcessInfo.processInfo.environment; env["AGY_CLI_DISABLE_AUTO_UPDATE"] = "true"; p.environment = env
        let outPipe = Pipe(), errPipe = Pipe()
        p.standardInput = FileHandle.nullDevice; p.standardOutput = outPipe; p.standardError = errPipe
        let lock = NSLock(); var finished = false; var buffer = Data(); var errBuffer = Data()
        var outClosed = false; var errClosed = false
        func finish(_ q: [String: Any]?, _ err: String?) {
            lock.lock(); defer { lock.unlock() }
            guard !finished else { return }
            finished = true
            outPipe.fileHandleForReading.readabilityHandler = nil
            errPipe.fileHandleForReading.readabilityHandler = nil
            if p.isRunning { p.terminate() }
            done(q, err, Int(Date().timeIntervalSince(started) * 1000))
        }
        func tryCompleteLocked() -> (Bool, [String: Any]?, String?) {
            guard outClosed && errClosed else { return (false, nil, nil) }
            let text = String(decoding: buffer, as: UTF8.self)
            let errText = String(decoding: errBuffer, as: UTF8.self)
            let (q, err) = parseAgyCliOutput(text)
            if q != nil { return (true, q, nil) }
            if err == "agy usage 没有输出" || err == "agy usage 输出不是 JSON" {
                let errLast = errText.split(whereSeparator: \.isNewline).map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.last { !$0.isEmpty }
                return (true, nil, errLast ?? err)
            }
            return (true, nil, err)
        }
        outPipe.fileHandleForReading.readabilityHandler = { h in
            let chunk = h.availableData
            lock.lock()
            if chunk.isEmpty {
                outClosed = true
                let (ready, q, err) = tryCompleteLocked()
                lock.unlock()
                if ready { finish(q, err) }
                return
            }
            buffer.append(chunk)
            lock.unlock()
        }
        errPipe.fileHandleForReading.readabilityHandler = { h in
            let chunk = h.availableData
            lock.lock()
            if chunk.isEmpty {
                errClosed = true
                let (ready, q, err) = tryCompleteLocked()
                lock.unlock()
                if ready { finish(q, err) }
                return
            }
            if errBuffer.count < 8192 { errBuffer.append(chunk.prefix(8192 - errBuffer.count)) }
            lock.unlock()
        }
        do { try p.run() } catch {
            agyCachedCliBinary = nil
            finish(nil, "起不来 agy：\(error.localizedDescription)")
            return
        }
        DispatchQueue.global().asyncAfter(deadline: .now() + timeout) { finish(nil, "超时（\(Int(timeout)) 秒没回）") }
    }

    func refreshAntigravityQuota(_ why: AgyWhy = .now) {
        guard ready, defaults.bool(forKey: "agyQuota"), !agyInFlight else { return }
        if (why == .tick || why == .launch) && (screensAsleep || userHidden) { return }
        agyInFlight = true
        let cached = agyRoute
        let cliDue = Self.agyCliDue(why, since: Date().timeIntervalSince(agyCliAt), busyAgo: agyBusyAt.map { Date().timeIntervalSince($0) })
        DispatchQueue.global(qos: .utility).async { [weak self] in
            guard let self else { return }
            let server = Self.antigravityHub(dirs: Self.agyDaemonDirs, alive: Self.pidAlive) ?? (why == .launch ? nil : Self.antigravityServer())   // 旧版没有 hub 文件，要列一遍进程：30 秒里反复试时不做
            let finishMissingOrFailed: (Bool) -> Void = { hasServer in
                DispatchQueue.main.async {
                    if !hasServer { self.agyUnreadSince = nil } else if self.agyUnreadSince == nil { self.agyUnreadSince = Date() }
                }
                // 没找到 agy 也算问过一次：找它要起登录 shell，不能每分钟来一遍
                if cliDue { DispatchQueue.main.async { self.agyCliAt = Date() } }
                if cliDue, let bin = Self.agyCliBinary() {
                    Self.queryAgyCli(binary: bin) { q, err, ms in
                        DispatchQueue.main.async {
                            self.agyInFlight = false
                            guard defaults.bool(forKey: "agyQuota") else { return }
                            if let q {
                                self.agyRoute = nil
                                self.agyUnreadSince = nil
                                self.agyLast = (q, Date())
                                self.agyLiveFromCli = true
                                self.lastAgyNote = "\(Self.clock()) （agy 命令行，\(String(format: "%.1f", Double(ms) / 1000)) 秒）"
                                if let json = try? JSONSerialization.data(withJSONObject: q), let arg = String(data: json, encoding: .utf8) {
                                    self.quotaJS("gemini", "setQuota('gemini', \(arg))")
                                }
                            } else {
                                self.agyLiveFromCli = false
                                self.lastAgyNote = (hasServer ? self.lastAgyNote + "；" : "\(Self.clock()) ") + "agy 命令行失败：\(err ?? "原因不明")"
                                self.pushAgyStale()
                            }
                        }
                    }
                    return
                }
                DispatchQueue.main.async {
                    self.agyInFlight = false
                    guard defaults.bool(forKey: "agyQuota") else { return }
                    let keepCliLive = !cliDue && self.agyLiveFromCli && self.agyLast != nil
                    if !hasServer && !keepCliLive {
                        let extra = cliDue ? "，也没找到 agy 命令" : ""
                        self.lastAgyNote = "\(Self.clock()) 没找到 Antigravity 的服务进程（daemon/hub_*.json 和启动参数里都没有令牌\(extra)）"
                    }
                    if !keepCliLive {
                        self.agyLiveFromCli = false
                        self.pushAgyStale()
                    }
                }
            }
            guard let server else { finishMissingOrFailed(false); return }
            Self.askAgy(server, cached: cached?.pid == server.pid ? cached?.route : nil) { q, route, tried in
                DispatchQueue.main.async {
                    self.lastAgyNote = "\(Self.clock()) \(server.note)" + (route.map { "，走 \($0)" } ?? "")
                        + (tried.isEmpty ? "" : "，没通的：" + tried.joined(separator: "、"))
                    self.agyRoute = route.map { (server.pid, $0) }
                    guard let q, let json = try? JSONSerialization.data(withJSONObject: q), let arg = String(data: json, encoding: .utf8) else {
                        DispatchQueue.global(qos: .utility).async { finishMissingOrFailed(true) }   // 找 agy 要起登录 shell，不能占着主线程
                        return
                    }
                    self.agyInFlight = false
                    self.agyUnreadSince = nil
                    self.agyLaunchUntil = .distantPast
                    guard defaults.bool(forKey: "agyQuota") else { return }   // 查的途中关掉了额度显示
                    self.agyLast = (q, Date())
                    self.agyLiveFromCli = false
                    self.quotaJS("gemini", "setQuota('gemini', \(arg))")
                }
            }
        }
    }

    static func pidAlive(_ pid: Int32) -> Bool { pid > 0 && (kill(pid, 0) == 0 || errno == EPERM) }

    /// 新版（2.34 起）：Antigravity 把本机服务的 pid、端口、令牌写在 daemon/hub_<端口>.json（桌面版和 CLI 目录都扫）。
    /// 可能留着上次没删掉的旧文件，所以只认进程还活着的；有几个就取最新改过的那个
    static func antigravityHub(dirs: [URL], alive: (Int32) -> Bool) -> AgyService? {
        let fm = FileManager.default
        var found: [(service: AgyService, at: Date)] = []
        for dir in dirs {
            guard let names = try? fm.contentsOfDirectory(atPath: dir.path) else { continue }
            for n in names where n.hasPrefix("hub_") && n.hasSuffix(".json") {
                let url = dir.appendingPathComponent(n)
                guard let data = fm.contents(atPath: url.path),
                      let obj = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
                      let pid = (obj["pid"] as? NSNumber)?.int32Value, alive(pid),
                      let token = obj["csrfToken"] as? String, !token.isEmpty else { continue }
                // 2.42 起 httpsPort 写 0，意思是没开
                func port(_ key: String) -> Int? { (obj[key] as? NSNumber).map(\.intValue).flatMap { (1..<65536).contains($0) ? $0 : nil } }
                let at = (try? fm.attributesOfItem(atPath: url.path)[.modificationDate] as? Date) ?? .distantPast
                found.append((AgyService(pid: pid, token: token, https: port("httpsPort"), http: port("httpPort"),
                                         version: obj["lsVersion"] as? String ?? ""), at))
            }
        }
        return found.max { $0.at < $1.at }?.service
    }

    /// 旧版：找到 Antigravity 的 language_server 进程，从启动参数 --csrf_token 里取令牌。
    /// 进程在、但哪儿都没有令牌（以后又换了地方）：也返回，token 是空的，好告诉用户「读不到」
    static func antigravityServer() -> AgyService? {
        guard let out = run("/bin/ps", ["-axo", "pid=,command="]) else { return nil }
        var bare: AgyService?
        for line in out.split(separator: "\n") where line.contains("Antigravity.app/Contents/Resources/bin/language_server") {
            let parts = line.split(separator: " ").map(String.init)
            guard let pid = Int32(parts.first ?? "") else { continue }
            for (i, a) in parts.enumerated() {
                if a.hasPrefix("--csrf_token=") { return AgyService(pid: pid, token: String(a.dropFirst("--csrf_token=".count)), from: "启动参数") }
                if a == "--csrf_token", i + 1 < parts.count { return AgyService(pid: pid, token: parts[i + 1], from: "启动参数") }
            }
            if bare == nil { bare = AgyService(pid: pid, token: "") }
        }
        return bare
    }

    static func listeningPorts(_ pid: Int32) -> [Int] {
        guard let out = run("/usr/sbin/lsof", ["-nP", "-a", "-p", "\(pid)", "-iTCP", "-sTCP:LISTEN"]) else { return [] }
        return out.split(separator: "\n").dropFirst().compactMap { line in
            line.split(separator: " ").first { $0.contains("127.0.0.1:") }.flatMap { Int($0.split(separator: ":").last ?? "") }
        }
    }

    static func run(_ path: String, _ args: [String]) -> String? {
        let p = Process(), pipe = Pipe()
        p.executableURL = URL(fileURLWithPath: path); p.arguments = args
        p.standardOutput = pipe; p.standardError = FileHandle.nullDevice
        guard (try? p.run()) != nil else { return nil }
        let data = pipe.fileHandleForReading.readDataToEndOfFile()
        p.waitUntilExit()
        return String(data: data, encoding: .utf8)
    }

    // ---- 怎么连（三端同一套规则：Windows 在 AntigravityQuota.Connect.cs，Linux 在 quota.py 的 ask_service）----
    // 这是 Antigravity 内部用的接口，端口和协议说换就换（2.42 起从 HTTPS 换成了 HTTP）。所以不认死一种：
    // 上次通的 → 文件里写的 → 它实际在听的端口，两种协议都试；哪个通就记住哪个，失效了重新找。
    static func agyRoutes(cached: AgyRoute?, https: Int?, http: Int?, listening: [Int]) -> [AgyRoute] {
        var all = [cached, https.map { AgyRoute(scheme: "https", port: $0) }, http.map { AgyRoute(scheme: "http", port: $0) }].compactMap { $0 }
        for p in listening { all += [AgyRoute(scheme: "https", port: p), AgyRoute(scheme: "http", port: p)] }
        return all.reduce(into: []) { if !$0.contains($1) { $0.append($1) } }
    }

    /// 交回（额度，通的那种连法，没通的各是什么结果）。结果里不带令牌，反馈「额度不对」时给人看。在后台线程上回调
    static func askAgy(_ s: AgyService, cached: AgyRoute?, done: @escaping ([String: Any]?, AgyRoute?, [String]) -> Void) {
        guard !s.token.isEmpty else { done(nil, nil, []); return }
        let first = agyRoutes(cached: cached, https: s.https, http: s.http, listening: [])
        tryAgy(first[...], token: s.token, tried: []) { q, route, tried in
            if q != nil { done(q, route, tried); return }
            let more = agyRoutes(cached: nil, https: nil, http: nil, listening: listeningPorts(s.pid)).filter { !first.contains($0) }
            tryAgy(more[...], token: s.token, tried: tried, done: done)
        }
    }

    private static func tryAgy(_ routes: ArraySlice<AgyRoute>, token: String, tried: [String], done: @escaping ([String: Any]?, AgyRoute?, [String]) -> Void) {
        guard let route = routes.first else { done(nil, nil, tried); return }
        askAgyRoute(route, token: token) { q, why in
            if let q { done(q, route, tried) }
            else { tryAgy(routes.dropFirst(), token: token, tried: tried + ["\(route) \(why)"], done: done) }
        }
    }

    /// 一种连法：先问「额度汇总」（RetrieveUserQuotaSummary：和 Antigravity 的「View Usage」同一份数据，刚对话完就更新），
    /// 旧版 Antigravity 没有这个接口时退回「用户状态」（GetUserStatus：里面的额度是模型列表顺带的一份缓存，会慢几分钟）。
    /// 2026-10-14 实测：View Usage 已经 98%，用户状态里还是 100%
    static let agyMethods = ["RetrieveUserQuotaSummary", "GetUserStatus"]
    private static func askAgyRoute(_ route: AgyRoute, token: String, method: Int = 0, why: String = "", done: @escaping ([String: Any]?, String) -> Void) {
        agySession.dataTask(with: agyRequest(route, method: agyMethods[method], token: token)) { data, resp, _ in
            guard let code = (resp as? HTTPURLResponse)?.statusCode else { done(nil, why.isEmpty ? "连不上" : why); return }   // 连都连不上，换接口也没用
            if code == 200, let data, let obj = try? JSONSerialization.jsonObject(with: data), let q = antigravityParse(obj) { done(q, ""); return }
            let why = !why.isEmpty ? why : code == 200 ? "回复里没有额度" : "HTTP \(code)"
            if method + 1 < agyMethods.count { askAgyRoute(route, token: token, method: method + 1, why: why, done: done) } else { done(nil, why) }
        }.resume()
    }

    /// 只连本机：不走系统代理（有的代理软件连 127.0.0.1 也接管，HTTP 会把令牌交给它）
    static let agySession: URLSession = {
        let c = URLSessionConfiguration.ephemeral
        c.connectionProxyDictionary = [:]
        return URLSession(configuration: c, delegate: LocalhostTrust(), delegateQueue: nil)
    }()

    /// 服务开着却一直读不到：满一分钟才说（它刚启动时本来就要等几秒）。定时每 60 秒查一次，留 5 秒余量，免得差一点又等一轮
    static func agyUnreadDue(_ since: Date?, now: Date = Date()) -> Bool { since.map { now.timeIntervalSince($0) >= 55 } ?? false }

    /// 没问到（Antigravity 关了、或者问不通）：问到过就接着交最后一次的数，标上 source: stale 和几点问到的（网页标「HH:mm 的数据」，
    /// 过了重置时间的窗口算满，见 agy-quota.js）；从没问到过：Antigravity 开着就说「暂时读不到额度」（网页写字），没开就不显示。和 GPT 额度（applyCodex）一样
    func pushAgyStale() {
        guard defaults.bool(forKey: "agyQuota") else { return }   // 查的途中关掉了额度显示
        guard let last = agyLast else {
            quotaJS("gemini", "setQuota('gemini', \(Self.agyUnreadDue(agyUnreadSince) ? "{unread:true}" : "null"))"); return
        }
        var q = last.quota
        q["source"] = "stale"; q["at"] = last.at.timeIntervalSince1970
        guard let json = try? JSONSerialization.data(withJSONObject: q), let arg = String(data: json, encoding: .utf8) else { return }
        quotaJS("gemini", "setQuota('gemini', \(arg))")
    }

    static func agyRequest(_ route: AgyRoute, method: String, token: String) -> URLRequest {
        var req = URLRequest(url: URL(string: "\(route.scheme)://127.0.0.1:\(route.port)/exa.language_server_pb.LanguageServerService/\(method)")!)
        req.httpMethod = "POST"
        req.timeoutInterval = 5
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.setValue(token, forHTTPHeaderField: "X-Codeium-Csrf-Token")
        req.httpBody = #"{"metadata":{"ideName":"antigravity","extensionName":"antigravity","locale":"en"}}"#.data(using: .utf8)
        return req
    }

    /// 额度汇总或用户状态，哪种都认（汇总优先）
    static func antigravityParse(_ obj: Any) -> [String: Any]? { antigravitySummary(obj) ?? antigravityQuota(obj) }

    /// 额度汇总（RetrieveUserQuotaSummary）：Antigravity 自己分好组（「Gemini Models」「Claude and GPT models」「Gemini 4 Argon」……），
    /// 每组一个或几个窗口（5h / 本周 / 今日……）。交出两样东西：
    /// - text：关闭「合并显示各家额度」时用的，每组一行，一个组只留一个窗口（见下面的挑法），用「｜」隔开
    /// - bars：结构化的额度条（和别家的 bars 同一个格式）：每个窗口一项 {label, left, reset?, group}，同一个池的窗口挨着排（短窗口在前）。
    ///   label = 「池名 窗口名」（Gemini 5小时 / Argon 本周 / Claude/GPT 本周）；left 是剩余比例 0–1；reset 是重置时刻（Unix 秒，没有就不写）；
    ///   group 是池名（额外加的，网页层不用去拆 label）。合并显示怎么排（Gemini + Arg 一行、Agy C/G 另起一行）由网页层按 bars 决定
    static func antigravitySummary(_ obj: Any) -> [String: Any]? {
        guard let root = obj as? [String: Any] else { return nil }
        let groups: [[String: Any]]?
        if let gs = (root["response"] as? [String: Any])?["groups"] as? [[String: Any]] {
            groups = gs
        } else if (root["status"] as? String).map({ $0 == "SUCCESS" }) ?? true,
                  let gs = ((root["command"] as? [String: Any])?["data"] as? [String: Any])?["groups"] as? [[String: Any]] {
            groups = gs
        } else {
            groups = nil
        }
        guard let groups else { return nil }
        let iso = ISO8601DateFormatter()
        let isoFrac = ISO8601DateFormatter()
        isoFrac.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let fmt = DateFormatter()
        func parseISO(_ raw: String?) -> Date? {
            guard let raw, !raw.isEmpty, let d = iso.date(from: raw) ?? isoFrac.date(from: raw), d.timeIntervalSince1970 > 0 else { return nil }
            return d
        }
        typealias Cell = (label: String, left: Double, reset: Date?)
        func piece(_ c: Cell) -> String {
            var s = "\(c.label) 剩余 \(Int((c.left * 100).rounded()))%"
            if let d = c.reset {   // 每行都标重置时间（5h 窗口很快就重置，知道多久能用上比知道还剩多少更有用）
                fmt.dateFormat = d.timeIntervalSinceNow < 86400 ? "HH:mm" : "M/d"
                s += " · \(fmt.string(from: d)) 重置"
            }
            return s
        }
        var rows: [Cell] = []
        var bars: [[String: Any]] = []
        let sorted = groups.enumerated().sorted { a, b in
            let ta = (a.element["displayName"] as? String) ?? (a.element["name"] as? String) ?? ""
            let tb = (b.element["displayName"] as? String) ?? (b.element["name"] as? String) ?? ""
            let ga = ta.contains("Gemini") ? 0 : 1, gb = tb.contains("Gemini") ? 0 : 1
            return ga != gb ? ga < gb : a.offset < b.offset
        }.map { $0.element }
        for g in sorted {
            let title = (g["displayName"] as? String) ?? (g["name"] as? String) ?? ""
            // 只合并普通的两个池；「Gemini 4 Argon」这类独立额度池保留 Antigravity 给的名字，不然会和普通 Gemini 分不出来
            let isGemini = title.lowercased() == "gemini models", isGPT = !isGemini && (title.contains("Claude") || title.contains("GPT"))
            let name = isGemini ? "Gemini" : isGPT ? "Claude/GPT" : title
            let buckets = g["buckets"] as? [[String: Any]] ?? []
            var cands: [(win: String, window: String, left: Double, reset: Date?)] = []
            for b in buckets {
                // 比例为 0 时会被省略（protobuf 转 JSON 不写默认值）：窗口在、比例不在 = 用完了
                let left = ((b["remainingFraction"] as? NSNumber) ?? (b["remaining_fraction"] as? NSNumber))?.doubleValue ?? 0
                // 认得的窗口写中文（和 Claude / GPT 的「5小时」「本周」一致）；不认得的先用接口给的名字，再不行用窗口 id，不留空
                let win = b["window"] as? String ?? ""
                let disp = ((b["displayName"] as? String).flatMap { $0.isEmpty ? nil : $0 })
                    ?? ((b["name"] as? String).flatMap { $0.isEmpty ? nil : $0 })
                    ?? win
                let window = ["weekly": "本周", "daily": "今日", "5h": "5小时"][win] ?? disp
                let reset = parseISO((b["resetTime"] as? String) ?? (b["reset_time"] as? String))
                cands.append((win, window, left, reset))
            }
            // 每组在 text 里只留一行：
            // 有 5h 窗口、且 5h 没满 → 显示 5h（和它的重置时间）；5h 满了 → 显示别的窗口里最紧的（一般是周额度）；
            // 例外：最紧的窗口 ≤10% 时不管 5h 怎样都显示它，周额度快用完了不能被 5h 盖住。
            // 一样紧的窗口取重置得更晚的（真正限制你什么时候能继续用的是它），不看接口给的顺序
            let tightest = cands.reduce(nil as (win: String, window: String, left: Double, reset: Date?)?) { best, c in
                guard let b = best else { return c }
                return c.left < b.left || (c.left == b.left && (c.reset ?? .distantPast) > (b.reset ?? .distantPast)) ? c : b
            }
            guard let t = tightest else { continue }
            let five = cands.first { $0.win == "5h" }
            let pick = t.left > 0.1 && five != nil && five!.left < 1 ? five! : t
            rows.append((cands.count > 1 ? "\(name) \(pick.window)" : name, pick.left, pick.reset))
            // bars：每个窗口一项（不只是挑出来的那个），短窗口在前
            let pool = isGemini ? "Gemini" : isGPT ? "Claude/GPT" : title.replacingOccurrences(of: "^Gemini\\s+(\\d+\\s+)?", with: "", options: .regularExpression)
            let order = ["5h": 0, "daily": 1, "weekly": 2]
            for c in cands.sorted(by: { (order[$0.win] ?? 3) < (order[$1.win] ?? 3) }) {
                var bar: [String: Any] = ["label": "\(pool) \(c.window)", "left": c.left, "group": pool]
                if let d = c.reset { bar["reset"] = Int(d.timeIntervalSince1970) }
                bars.append(bar)
            }
        }
        guard !rows.isEmpty else { return nil }
        return ["text": rows.map(piece).joined(separator: " ｜ "), "low": (rows.map { $0.left }.min() ?? 1) <= 0.1, "bars": bars]
    }

    /// 用户状态（GetUserStatus，旧版 Antigravity 的退路）：额度按「额度池」共享：Gemini 模型一个池，Claude 和 GPT 模型一个池（Antigravity 的「View Usage」也是这两组）。
    /// 固定显示这两行，Gemini 在前。
    /// 不写死「5 小时 / 每周」：24 小时内重置显示时刻，否则显示日期，免费版和会员都适用。
    static func antigravityQuota(_ obj: Any) -> [String: Any]? {
        guard let st = (obj as? [String: Any])?["userStatus"] as? [String: Any],
              let cfg = st["cascadeModelConfigData"] as? [String: Any],
              let models = cfg["clientModelConfigs"] as? [[String: Any]] else { return nil }
        // 固定两行，和 Antigravity 自己「View Usage」的分组一样：Gemini 模型一行，Claude 和 GPT 模型一行。
        // 数字相同也不合并（以前按「剩余 + 重置时间」合并，行数会变来变去，和 Antigravity 对不上）。和 Windows 版 AntigravityQuota.Parse 一致
        var groups: [(name: String, left: Double, reset: Date?)] = []
        let iso = ISO8601DateFormatter()
        for m in models {
            guard let qi = m["quotaInfo"] as? [String: Any] else { continue }
            // 不可用的模型不算：比如只给 Ultra 套餐的「Gemini 4 Argon」，别的账号里标着 disabled、额度信息是空的，
            // 以前被当成「剩 0%」排在第一行（2026-10-14 两位用户反馈）
            if m["disabled"] as? Bool == true || (qi["remainingFraction"] == nil && qi["resetTime"] == nil) { continue }
            let left = (qi["remainingFraction"] as? NSNumber)?.doubleValue ?? 0  // 用完时这个字段会被省略（但还有重置时间）
            let reset = (qi["resetTime"] as? String).flatMap { iso.date(from: $0) }
            let name = (m["label"] as? String ?? "").hasPrefix("Gemini") ? "Gemini" : "Claude/GPT"
            if let i = groups.firstIndex(where: { $0.name == name }) {
                if left < groups[i].left { groups[i].left = left; groups[i].reset = reset ?? groups[i].reset }
            } else {
                groups.append((name, left, reset))
            }
        }
        guard !groups.isEmpty else { return nil }
        groups.sort { ($0.name == "Gemini" ? 0 : 1) < ($1.name == "Gemini" ? 0 : 1) }
        let minLeft = groups.map { $0.left }.min() ?? 1
        let fmt = DateFormatter()
        let parts = groups.enumerated().map { i, g -> String in
            var piece = "\(g.name) 剩余 \(Int((g.left * 100).rounded()))%"
            // 重置时间标在第一行（Gemini）上；别的那行快用完了也标
            if i == 0 || g.left <= 0.1, let d = g.reset {
                fmt.dateFormat = d.timeIntervalSinceNow < 86400 ? "HH:mm" : "M/d"
                piece += " · \(fmt.string(from: d)) 重置"
            }
            return piece
        }
        return ["text": parts.joined(separator: " ｜ "), "low": minLeft <= 0.1]
    }

}

/// 连 Antigravity 本机服务的一种办法
struct AgyRoute: Equatable, CustomStringConvertible {
    let scheme: String, port: Int
    var description: String { "\(scheme) \(port)" }
}

/// Antigravity 的本机服务。端口 nil = 文件里没写、或者写的 0（没开）；token 空 = 进程在，但找不到令牌
struct AgyService {
    let pid: Int32, token: String
    var https: Int?, http: Int?
    var version = "", from = "daemon 文件"
    var note: String {
        token.isEmpty ? "找到服务进程，但 daemon/hub_*.json 和启动参数里都没有令牌"
            : "找到服务进程（令牌来自\(from)\(version.isEmpty ? "" : "，Antigravity \(version)")）"
    }
}
