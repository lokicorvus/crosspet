import Foundation

/// 导出 / 导入存档的文件部分（不碰界面，tests/save_file_probe.sh 单独编译测试）。
/// 导入：整份连编号一次写进 import-pending.json，再从它写出三份文件和编号；中途断电，下次启动接着做完。
/// 设计 docs/superpowers/specs/2026-12-25-导出导入存档-design.md；Windows、Linux 同名文件是同一套
struct SaveFile {
    static let maxBytes = 5 * 1024 * 1024
    static let keepBackups = 5
    static let parts = ["notebook", "cards", "friendship"]
    static let backupPrefix = "CrossPet-存档-备份-"

    let root: URL
    var pending: URL { root.appendingPathComponent("import-pending.json") }
    var stampFile: URL { root.appendingPathComponent("save-stamp.json") }
    var backups: URL { root.appendingPathComponent("backups") }
    func file(_ part: String) -> URL { root.appendingPathComponent("\(part).json") }

    static func read(_ url: URL) -> [String: Any]? {
        (try? Data(contentsOf: url)).flatMap { try? JSONSerialization.jsonObject(with: $0) } as? [String: Any]
    }
    static func write(_ object: [String: Any], to url: URL) throws {
        try JSONSerialization.data(withJSONObject: object, options: [.sortedKeys]).write(to: url, options: .atomic)
    }
    static func day(_ now: Date, _ format: String = "yyyy-MM-dd") -> String {
        let f = DateFormatter(); f.locale = Locale(identifier: "en_US_POSIX"); f.dateFormat = format
        return f.string(from: now)
    }

    /// 现在的进度打成一份
    func pack(version: String, names: [String: String], skins: [String: String], now: Date = Date()) -> [String: Any] {
        var save: [String: Any] = ["app": "CrossPet", "kind": "save", "v": 1, "appVersion": version,
                                   "exportedAt": ISO8601DateFormatter().string(from: now), "names": names, "skins": skins]
        for part in Self.parts { if let o = Self.read(file(part)) { save[part] = o } }
        return save
    }

    /// 导入前的备份：写不成就抛，外面不许接着导入。只留最近几份，只删自己建的
    @discardableResult
    func backup(_ save: [String: Any], now: Date = Date()) throws -> URL {
        let fm = FileManager.default
        try fm.createDirectory(at: backups, withIntermediateDirectories: true)
        let url = backups.appendingPathComponent("\(Self.backupPrefix)\(Self.day(now, "yyyy-MM-dd-HHmmss-SSS")).json")
        try Self.write(save, to: url)
        let mine = ((try? fm.contentsOfDirectory(atPath: backups.path)) ?? [])
            .filter { $0.hasPrefix(Self.backupPrefix) && $0.hasSuffix(".json") }.sorted()
        for name in mine.dropLast(Self.keepBackups) { try? fm.removeItem(at: backups.appendingPathComponent(name)) }
        return url
    }

    func stage(_ save: [String: Any], id: String) throws {
        guard Self.parts.allSatisfy({ save[$0] is [String: Any] }) else { throw CocoaError(.fileReadCorruptFile) }
        try Self.write(["id": id, "save": save], to: pending)
    }

    var stamp: String? { Self.read(stampFile)?["id"] as? String }

    /// 把待导入的那份写进去。没有待导入的返回 nil；做成了返回那份（名字、衣服由外面存）；
    /// 写到一半失败：三份文件恢复原样、待导入的删掉，抛出去
    func apply() throws -> [String: Any]? {
        let fm = FileManager.default
        guard fm.fileExists(atPath: pending.path) else { return nil }
        guard let p = Self.read(pending), let id = p["id"] as? String, let save = p["save"] as? [String: Any],
              Self.parts.allSatisfy({ save[$0] is [String: Any] }), stamp != id else {   // 坏的，或者上次做完了只是没删掉
            try? fm.removeItem(at: pending)
            return nil
        }
        let old = Self.parts.map { try? Data(contentsOf: file($0)) }
        do {
            for part in Self.parts { try Self.write(save[part] as! [String: Any], to: file(part)) }
            try Self.write(["id": id], to: stampFile)
        } catch {
            for (part, data) in zip(Self.parts, old) {
                if let data { try? data.write(to: file(part), options: .atomic) } else { try? fm.removeItem(at: file(part)) }
            }
            try? fm.removeItem(at: pending)
            throw error
        }
        try? fm.removeItem(at: pending)
        return save
    }
}
