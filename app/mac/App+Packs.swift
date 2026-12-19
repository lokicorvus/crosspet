import Cocoa
import WebKit

/// 下载、校验、装皮肤包和卡册的弹包。要不要下、失败怎么说都在网页层（app/web/skin-packs.js），这里照消息做事、报状态。
/// 一个下载器一次只下一个，排队也在网页层；皮肤、卡册各用一个（App 的 packs、cardPacks），互不取消。
/// 下着的卷在 downloads/<kind>/<文件>.part，校验过的挪到 downloads/keep/<kind>/<id>/<文件>：断了、取消了都留着，下次大小和 sha256 对得上就不再下，
/// 几百 MB 的弹包从断的那卷接着下；装好才删。测试 tests/pack_download_probe.sh
final class PackDownloader: NSObject, URLSessionDownloadDelegate {
    static let folders = ["skin": "characters", "cards": "cards"]   // 装到数据目录的哪里，由外壳定，不听网页的
    /// 地址开头。环境变量只给测试用，只认本机
    static func base(repo: String) -> String {
        if let s = ProcessInfo.processInfo.environment["CROSSPET_PACK_BASE"], URL(string: s)?.host == "127.0.0.1" { return s }
        return "https://github.com/\(repo)/releases/download"
    }

    private struct Part { let url: URL; let size: Int64; let sha256: String; let file, kept: URL }   // file：下着的 .part；kept：校验过的放这
    private struct Job {
        let kind, id, version, folder: String; let parts: [Part]; let keep: URL; var have: Set<Int> = []   // have：keep 里已经有、对得上的卷
        var index = 0; var done: Int64 = 0; var total: Int64 { parts.reduce(0) { $0 + $1.size } }
    }

    private let root: URL, repo: String
    private let report: ([String: Any]) -> Void   // 在 queue 上调
    private let queue = OperationQueue()
    private var session: URLSession!
    private var job: Job?, task: URLSessionDownloadTask?, shownPct = -1, moved: Error?
    private var kind: String?   // 最近一次下的种类：只清它的 .part

    init(root: URL, repo: String, report: @escaping ([String: Any]) -> Void) {
        self.root = root; self.repo = repo; self.report = report
        super.init()
        queue.maxConcurrentOperationCount = 1
        let c = URLSessionConfiguration.ephemeral
        c.timeoutIntervalForRequest = 30        // 多久没收到数据算断了（每收到一段重新计时）
        c.timeoutIntervalForResource = 86400    // 不限总时长：慢网下几百 MB 的弹包要下很久
        session = URLSession(configuration: c, delegate: self, delegateQueue: queue)
    }

    private func say(_ j: Job, _ state: String, pct: Int? = nil, error: String? = nil, need: Int64? = nil) {
        var m: [String: Any] = ["kind": j.kind, "id": j.id, "version": j.version, "state": state]
        if let pct { m["pct"] = pct }
        if let error { m["error"] = error }
        if let need { m["need"] = need }   // 空间不够：还差多少字节
        report(m)
    }

    /// 还剩多少空间。算上系统能腾出来的那种只有系统盘有，别的卷（外接盘）上报 0：改看普通的可用空间；都拿不到就是 nil，不拦
    private static func freeSpace(_ dir: URL) -> Int64? {
        let v = try? dir.resourceValues(forKeys: [.volumeAvailableCapacityForImportantUsageKey, .volumeAvailableCapacityKey])
        if let n = v?.volumeAvailableCapacityForImportantUsage, n > 0 { return n }
        return v?.volumeAvailableCapacity.map(Int64.init)
    }

    func get(_ m: [String: Any]) { queue.addOperation { self.begin(m) } }
    func cancel(kind: String, id: String) { queue.addOperation { if let j = self.job, j.kind == kind, j.id == id { self.finish("cancelled") } } }
    /// 页面重新载入，队列没了：正在下的停掉，不再报状态
    func drop() { queue.addOperation { self.task?.cancel(); self.task = nil; self.job = nil; self.clean() } }

    private func begin(_ m: [String: Any]) {
        guard let kind = m["kind"] as? String, let id = m["id"] as? String else { return }
        if job != nil { finish("cancelled") }
        let version = m["version"] as? String ?? "", tag = m["tag"] as? String ?? ""
        let raw = m["parts"] as? [[String: Any]] ?? []
        let folder = Self.folders[kind] ?? "", ok = !folder.isEmpty && PackStore.validName(id)   // kind、id 要拼进路径：先核对
        let dir = root.appendingPathComponent("downloads/\(ok ? kind : "")"), keep = root.appendingPathComponent("downloads/keep/\(ok ? kind : "")/\(ok ? id : "")")
        let parts = raw.compactMap { p -> Part? in
            guard let file = p["file"] as? String, PackStore.validName(file), let size = (p["size"] as? NSNumber)?.int64Value, size > 0,
                  let sha = p["sha256"] as? String, let url = URL(string: "\(Self.base(repo: repo))/\(tag)/\(file)") else { return nil }
            return Part(url: url, size: size, sha256: sha.lowercased(), file: dir.appendingPathComponent(file + ".part"), kept: keep.appendingPathComponent(file))
        }
        var j = Job(kind: kind, id: id, version: version, folder: folder, parts: parts, keep: keep)
        guard ok, [version, tag].allSatisfy(PackStore.validName), !parts.isEmpty, parts.count == raw.count else { say(j, "failed", error: "install"); return }
        // 上次留下的卷：大小、sha256 都对才算，不对的删掉重下；这次不要的（换了版本）也删
        let fm = FileManager.default
        for name in (try? fm.contentsOfDirectory(atPath: keep.path)) ?? [] where !parts.contains(where: { $0.kept.lastPathComponent == name }) { try? fm.removeItem(at: keep.appendingPathComponent(name)) }
        for (i, p) in parts.enumerated() where fm.fileExists(atPath: p.kept.path) {
            let size = (try? fm.attributesOfItem(atPath: p.kept.path))?[.size] as? NSNumber
            if size?.int64Value == p.size, PackStore.sha256(file: p.kept) == p.sha256 { j.have.insert(i) } else { try? fm.removeItem(at: p.kept) }
        }
        // 压缩包、解压出来的、换的时候旧的那份同时在：留 2.5 倍。keep 里已有的不用再下
        try? fm.createDirectory(at: root, withIntermediateDirectories: true)
        let need = j.total - j.have.reduce(0) { $0 + parts[$1].size }
        if let free = Self.freeSpace(root), Double(free) < Double(need) * 2.5 { say(j, "failed", error: "space", need: Int64((Double(need) * 2.5 - Double(free)).rounded(.up))); return }
        job = j; self.kind = kind; shownPct = -1
        do { try fm.createDirectory(at: dir, withIntermediateDirectories: true); try fm.createDirectory(at: keep, withIntermediateDirectories: true) } catch { finish("failed", error: "install"); return }
        next()
    }

    /// 下一卷：keep 里有的跳过，都有了就装
    private func next() {
        guard var j = job else { return }
        while j.index < j.parts.count, j.have.contains(j.index) { j.done += j.parts[j.index].size; j.index += 1 }
        job = j
        progress(j, 0)
        if j.index < j.parts.count { fetch(); return }
        say(j, "installing")
        do {
            try PackStore.install(zips: j.parts.map(\.kept), id: j.id, version: j.version, folder: j.folder, root: root)
            try? FileManager.default.removeItem(at: j.keep)
            finish("done")
        } catch { NSLog("CrossPet 装包失败 \(j.kind) \(j.id)：\(error)"); finish("failed", error: "install") }
    }

    private func fetch() {
        guard let j = job else { return }
        moved = nil
        task = session.downloadTask(with: j.parts[j.index].url)
        task?.resume()
    }
    private func progress(_ j: Job, _ bytes: Int64) {
        let pct = min(100, Int(Double(j.done + bytes) / Double(j.total) * 100))
        if pct != shownPct { shownPct = pct; say(j, "downloading", pct: pct) }
    }
    /// 只清自己这个种类的 .part：另一个下载器可能正下着别的种类。keep 不清
    private func clean() {
        guard let kind else { return }
        for u in (try? FileManager.default.contentsOfDirectory(at: root.appendingPathComponent("downloads/\(kind)"), includingPropertiesForKeys: nil)) ?? [] where u.pathExtension == "part" { try? FileManager.default.removeItem(at: u) }
    }
    private func finish(_ state: String, error: String? = nil) {
        guard let j = job else { return }
        job = nil; task?.cancel(); task = nil
        clean()
        say(j, state, error: error)
    }

    func urlSession(_ s: URLSession, downloadTask t: URLSessionDownloadTask, didWriteData: Int64, totalBytesWritten n: Int64, totalBytesExpectedToWrite: Int64) {
        guard t === task, let j = job, (t.response as? HTTPURLResponse)?.statusCode == 200 else { return }
        progress(j, n)
    }
    func urlSession(_ s: URLSession, downloadTask t: URLSessionDownloadTask, didFinishDownloadingTo tmp: URL) {
        guard t === task, let j = job, (t.response as? HTTPURLResponse)?.statusCode == 200 else { return }
        let to = j.parts[j.index].file   // 临时文件出了这个函数就没了：马上挪走
        do { try? FileManager.default.removeItem(at: to); try FileManager.default.moveItem(at: tmp, to: to) } catch { moved = error }
    }
    func urlSession(_ s: URLSession, task t: URLSessionTask, didCompleteWithError error: Error?) {
        guard t === task, var j = job else { return }   // 取消了的、上一个的：不管
        guard error == nil, (t.response as? HTTPURLResponse)?.statusCode == 200 else { finish("failed", error: "network"); return }
        guard moved == nil else { finish("failed", error: "install"); return }
        let p = j.parts[j.index]
        let size = (try? FileManager.default.attributesOfItem(atPath: p.file.path))?[.size] as? NSNumber
        guard size?.int64Value == p.size, PackStore.sha256(file: p.file) == p.sha256 else { finish("failed", error: "checksum"); return }
        do { try? FileManager.default.removeItem(at: p.kept); try FileManager.default.moveItem(at: p.file, to: p.kept) } catch { finish("failed", error: "install"); return }
        j.have.insert(j.index); job = j
        next()
    }
}

extension App {
    // MARK: 皮肤按需下载（页面和外壳的消息见 docs/superpowers/plans/2026-12-17-皮肤按需下载.md）

    /// 随程序走的皮肤目录：有哪些皮肤、哪个版本、下载哪个文件
    static func skinCatalog(_ web: URL) -> [String: Any]? {
        (try? Data(contentsOf: web.appendingPathComponent("skins/catalog.json"))).flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] }
    }

    /// 桌宠页面载入完：告诉它有哪些皮肤、装着哪个版本。老用户的皮肤第一次要算版本（几十 MB），放后台；
    /// 没算完之前不发——发早了会把装着的当成没装
    func startSkinPacks() {
        packs.drop()   // 页面重新载入过：上一个页面的队列没了
        skinRows = [:]
        guard let catalog = Self.skinCatalog(root.appendingPathComponent("web")) else { return }
        let ids = (catalog["skins"] as? [[String: Any]] ?? []).compactMap { $0["id"] as? String }, dir = charactersDir
        DispatchQueue.global(qos: .utility).async { [weak self] in
            var installed: [String: String] = [:]
            for id in ids {
                let d = dir.appendingPathComponent(id)
                if FileManager.default.fileExists(atPath: d.appendingPathComponent("character.json").path), let v = PackStore.installedVersion(d) { installed[id] = v }
            }
            DispatchQueue.main.async { self?.pushSkinPacks(["catalog": catalog, "installed": installed]) }
        }
    }
    func pushSkinPacks(_ p: [String: Any]) {
        skinPacks = p
        js("setSkinPacks(\(Self.json(p)))")
        pushSettings()
    }
    static func json(_ o: Any) -> String { (try? JSONSerialization.data(withJSONObject: o)).flatMap { String(data: $0, encoding: .utf8) } ?? "null" }

    /// 下载状态（主线程）：装好的先载入立绘、更新清单，再告诉页面——页面收到 done 马上会要求换上，那时这套得已经能选
    func packChanged(_ m: [String: Any]) {
        let id = m["id"] as? String ?? "", state = m["state"] as? String ?? ""
        if state != "downloading" { appLog("皮肤包 \(id)：\(state) \(m["error"] as? String ?? "")") }
        if state == "done", m["kind"] as? String == "skin" {
            loadCharacters()
            let worn = defaults.dictionary(forKey: "skins") as? [String: String] ?? [:]
            for (c, skin) in worn where skin == id { js("refreshLook(\(quote(c)))"); companionsJS("refreshLook(\(quote(c)))") }
            if var p = skinPacks {
                var installed = p["installed"] as? [String: String] ?? [:]
                installed[id] = m["version"] as? String
                p["installed"] = installed
                pushSkinPacks(p)
            }
        }
        js("packState(\(Self.json(m)))")
    }

    /// 桌宠页面发来的：packGet / packCancel（只收皮肤，卡册的弹包走卡册窗口）/ skinRows（给设置页看的进度）
    func handlePackMessage(_ d: [String: Any]) {
        if let m = d["packGet"] as? [String: Any], m["kind"] as? String == "skin" { packs.get(m) }
        if let m = d["packCancel"] as? [String: Any], m["kind"] as? String == "skin", let id = m["id"] as? String { packs.cancel(kind: "skin", id: id) }
        if let rows = d["skinRows"] as? [String: Any] { skinRows = rows; pushSettings() }
    }

    /// 用户自己换了衣服或角色：正在下的那套下完只装好，不抢着换上
    func pickedByHand() { js("skinCommand({ manual: true })") }
}
