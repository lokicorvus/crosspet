import CryptoKit
import Foundation

/// 下载的皮肤包怎么认版本、怎么装、装到一半断了怎么恢复。不碰界面、不联网；Windows 版 PackStore.cs 规则一样。
/// 设计 docs/superpowers/specs/2026-12-17-皮肤按需下载-design.md，测试 tests/pack_store_probe.sh
enum PackStore {
    static let stampName = ".crosspet-pack.json"
    struct Failure: Error, CustomStringConvertible { let description: String; init(_ s: String) { description = s } }

    /// 版本 = 文件夹里每个文件的路径和内容算出来的（和 tools/packs.py 的 version_of 一致）。
    /// 按 UTF-8 字节排序，不能用本地化排序：idle-2.webp 要排在 idle.webp 前面
    static func version(of dir: URL) -> String? {
        guard let all = try? FileManager.default.subpathsOfDirectory(atPath: dir.path) else { return nil }
        let files = all.filter { rel in
            let parts = rel.split(separator: "/")
            guard let last = parts.last, parts[0] != "raw", last != "Thumbs.db", last != "desktop.ini",
                  !parts.contains(where: { $0.hasPrefix(".") }) else { return false }
            var isDir: ObjCBool = false
            return FileManager.default.fileExists(atPath: dir.appendingPathComponent(rel).path, isDirectory: &isDir) && !isDir.boolValue
        }.sorted { $0.utf8.lexicographicallyPrecedes($1.utf8) }
        guard !files.isEmpty else { return nil }
        var text = ""
        for rel in files {
            guard let data = try? Data(contentsOf: dir.appendingPathComponent(rel)) else { return nil }
            text += "\(rel)\n\(hex(SHA256.hash(data: data)))\n"
        }
        return String(hex(SHA256.hash(data: Data(text.utf8))).prefix(8))
    }

    static func hex<S: Sequence>(_ bytes: S) -> String where S.Element == UInt8 { bytes.map { String(format: "%02x", $0) }.joined() }

    /// 大文件分块算，不整个读进内存（弹包一卷有几十 MB）
    static func sha256(file: URL) -> String? {
        guard let h = try? FileHandle(forReadingFrom: file) else { return nil }
        defer { try? h.close() }
        var sha = SHA256()
        while let d = try? h.read(upToCount: 1 << 20), !d.isEmpty { sha.update(data: d) }
        return hex(sha.finalize())
    }

    static func stampedVersion(_ dir: URL) -> String? {
        guard let data = try? Data(contentsOf: dir.appendingPathComponent(stampName)),
              let o = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return nil }
        return o["version"] as? String
    }
    static func writeStamp(_ dir: URL, id: String, version: String) throws {
        try Data(#"{"id":"\#(id)","version":"\#(version)"}"#.utf8).write(to: dir.appendingPathComponent(stampName), options: .atomic)
    }

    /// 装着的是哪个版本。老用户的皮肤没有记号：算一遍，写上，下次不用再算
    static func installedVersion(_ dir: URL) -> String? {
        if let v = stampedVersion(dir) { return v }
        guard let v = version(of: dir) else { return nil }
        try? writeStamp(dir, id: dir.lastPathComponent, version: v)
        return v
    }

    /// id、版本、文件名会拼进地址和路径：只许这些字符
    static func validName(_ s: String) -> Bool {
        s != "." && s != ".." && s.range(of: "^[A-Za-z0-9._-]+$", options: .regularExpression) != nil && !s.contains("\n")
    }

    /// 启动时安装目录里的这个角色文件夹该不该盖到数据目录。基础角色、彩蛋照旧；
    /// 皮肤要带记号、版本和目录一致（本机编译的才有）。Setup 版更新不删旧文件，1.4.3 带的皮肤会一直留在安装目录，不拦就每次启动盖掉新下载的
    static func shouldSync(_ bundled: URL, catalog: [String: Any]?) -> Bool {
        guard let data = try? Data(contentsOf: bundled.appendingPathComponent("character.json")),
              let info = try? JSONSerialization.jsonObject(with: data) as? [String: Any], info["skinOf"] != nil else { return true }
        guard let catalog else { return true }   // 没有皮肤目录：照以前的办法同步
        let want = (catalog["skins"] as? [[String: Any]])?.first { $0["id"] as? String == bundled.lastPathComponent }?["version"] as? String
        return want != nil && want == stampedVersion(bundled)
    }

    /// 解压、核对、换上。folder：数据目录下的哪个文件夹（characters）。出错时原来那份不动
    static func install(zips: [URL], id: String, version: String, folder: String, root: URL) throws {
        let fm = FileManager.default
        guard validName(id), validName(version) else { throw Failure("名字不对") }
        let staged = root.appendingPathComponent("downloads/staged-\(id)")
        try? fm.removeItem(at: staged)
        try fm.createDirectory(at: staged, withIntermediateDirectories: true)
        defer { try? fm.removeItem(at: staged) }
        for zip in zips {
            let p = Process()
            p.executableURL = URL(fileURLWithPath: "/usr/bin/ditto")
            p.arguments = ["-x", "-k", zip.path, staged.path]
            p.standardError = FileHandle.nullDevice
            try p.run(); p.waitUntilExit()
            guard p.terminationStatus == 0 else { throw Failure("解压失败 \(zip.lastPathComponent)") }
        }
        let fresh = staged.appendingPathComponent(id)
        guard let got = Self.version(of: fresh), got == version else { throw Failure("解压出来的内容和要装的版本对不上") }
        try writeStamp(fresh, id: id, version: version)
        // 旧的挪进 downloads/old（不能在 characters/ 里改个名留着，扫描角色时会多出一套），新的换上去；换不上就挪回来。
        // 都在数据目录里，同一块磁盘，挪文件夹是一下子的事
        let target = root.appendingPathComponent(folder).appendingPathComponent(id)
        let old = root.appendingPathComponent("downloads/old").appendingPathComponent(folder).appendingPathComponent(id)
        try fm.createDirectory(at: target.deletingLastPathComponent(), withIntermediateDirectories: true)
        try fm.createDirectory(at: old.deletingLastPathComponent(), withIntermediateDirectories: true)
        let had = fm.fileExists(atPath: target.path)
        if had { try? fm.removeItem(at: old); try fm.moveItem(at: target, to: old) }
        do { try fm.moveItem(at: fresh, to: target) }
        catch { if had { try? fm.moveItem(at: old, to: target) }; throw error }
        try? fm.removeItem(at: old)
    }

    /// 启动时：上次换到一半停了（旧的挪走了、新的还没上去）就把旧的挪回来，再清掉下载的临时文件。
    /// downloads/keep 是校验过的卷，留着下次接着下（PackDownloader）
    static func recover(root: URL) {
        let fm = FileManager.default
        let downloads = root.appendingPathComponent("downloads"), old = downloads.appendingPathComponent("old")
        for folder in (try? fm.contentsOfDirectory(atPath: old.path)) ?? [] {
            for id in (try? fm.contentsOfDirectory(atPath: old.appendingPathComponent(folder).path)) ?? [] {
                let target = root.appendingPathComponent(folder).appendingPathComponent(id)
                if fm.fileExists(atPath: target.path) { continue }
                try? fm.createDirectory(at: target.deletingLastPathComponent(), withIntermediateDirectories: true)
                do { try fm.moveItem(at: old.appendingPathComponent(folder).appendingPathComponent(id), to: target) } catch { return }   // 挪不回来就别清，下次再试
            }
        }
        for name in (try? fm.contentsOfDirectory(atPath: downloads.path)) ?? [] where name != "keep" { try? fm.removeItem(at: downloads.appendingPathComponent(name)) }
        pruneStale(keep: downloads.appendingPathComponent("keep"))
        if (try? fm.contentsOfDirectory(atPath: downloads.path))?.isEmpty == true { try? fm.removeItem(at: downloads) }
    }

    /// 续传卷多久没人动就清掉：7 天（loki 定的）。一个 id 以后再也不请求，几百 MB 的卷不能永远占着
    static let staleAfter: TimeInterval = 7 * 24 * 3600

    /// downloads/keep/<kind>/<id>/ 里最新的文件（没文件就看目录本身）超过 staleAfter 没改过，整个 <id> 删掉；<kind>、keep 空了也删
    private static func pruneStale(keep: URL) {
        let fm = FileManager.default
        func mtime(_ u: URL) -> Date { ((try? fm.attributesOfItem(atPath: u.path))?[.modificationDate] as? Date) ?? .distantPast }
        let cutoff = Date().addingTimeInterval(-staleAfter)
        for kind in (try? fm.contentsOfDirectory(atPath: keep.path)) ?? [] {
            let kindDir = keep.appendingPathComponent(kind)
            for id in (try? fm.contentsOfDirectory(atPath: kindDir.path)) ?? [] {
                let dir = kindDir.appendingPathComponent(id)
                let files = ((try? fm.contentsOfDirectory(atPath: dir.path)) ?? []).map { mtime(dir.appendingPathComponent($0)) }
                if (files.max() ?? mtime(dir)) < cutoff { try? fm.removeItem(at: dir) }
            }
            if (try? fm.contentsOfDirectory(atPath: kindDir.path))?.isEmpty == true { try? fm.removeItem(at: kindDir) }
        }
        if (try? fm.contentsOfDirectory(atPath: keep.path))?.isEmpty == true { try? fm.removeItem(at: keep) }
    }
}
