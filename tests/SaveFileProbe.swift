import Foundation
@main struct Probe {
    static func main() throws {
        let fm = FileManager.default, root = URL(fileURLWithPath: CommandLine.arguments[1])
        var bad = 0
        func check(_ name: String, _ ok: Bool) { print(ok ? "PASS" : "FAIL", name); if !ok { bad += 1 } }
        func dir(_ name: String) throws -> SaveFile {
            let u = root.appendingPathComponent(name); try fm.createDirectory(at: u, withIntermediateDirectories: true); return SaveFile(root: u)
        }
        func n(_ f: SaveFile, _ part: String) -> Int? { SaveFile.read(f.file(part))?["n"] as? Int }
        let new: [String: Any] = ["notebook": ["n": 2], "cards": ["n": 2], "friendship": ["n": 2], "names": ["gpt": "小G"], "skins": [:]]

        let a = try dir("a")
        try SaveFile.write(["n": 1], to: a.file("notebook"))
        let packed = a.pack(version: "1.4.6", names: ["gpt": "G"], skins: [:])
        check("打包：有的带上、没有的不带", (packed["notebook"] as? [String: Int]) == ["n": 1] && packed["cards"] == nil && packed["v"] as? Int == 1)
        check("没有待导入的", try a.apply() == nil && a.stamp == nil)
        try a.stage(new, id: "x")
        check("只写了待导入：三份还没动", n(a, "notebook") == 1)
        let done = try a.apply()   // 等于断电后重启接着做
        check("接着做完", (done?["names"] as? [String: String]) == ["gpt": "小G"] && SaveFile.parts.allSatisfy { n(a, $0) == 2 } && a.stamp == "x" && !fm.fileExists(atPath: a.pending.path))
        try SaveFile.write(["n": 3], to: a.file("notebook")); try a.stage(new, id: "x")
        check("做完没删掉的不会再导一遍", try a.apply() == nil && n(a, "notebook") == 3 && !fm.fileExists(atPath: a.pending.path))
        check("缺一部分不收", (try? a.stage(["notebook": [:]], id: "y")) == nil)
        try Data("{".utf8).write(to: a.pending)
        check("待导入的坏了：删掉、不动", try a.apply() == nil && n(a, "notebook") == 3 && !fm.fileExists(atPath: a.pending.path))

        let b = try dir("b")   // friendship.json 是个装着东西的文件夹：写到第三份失败
        try SaveFile.write(["n": 1], to: b.file("notebook"))
        try fm.createDirectory(at: b.file("friendship").appendingPathComponent("x"), withIntermediateDirectories: true)
        try b.stage(new, id: "x")
        var threw = false; do { _ = try b.apply() } catch { threw = true }
        check("写到一半失败：恢复原样", threw && n(b, "notebook") == 1 && !fm.fileExists(atPath: b.file("cards").path) && b.stamp == nil && !fm.fileExists(atPath: b.pending.path))

        let c = try dir("c")
        try fm.createDirectory(at: c.backups, withIntermediateDirectories: true)
        try Data().write(to: c.backups.appendingPathComponent("我的.json"))
        for i in 0..<7 { try c.backup(["n": i], now: Date(timeIntervalSince1970: 1_800_000_000 + Double(i))) }
        let left = try fm.contentsOfDirectory(atPath: c.backups.path).sorted()
        check("备份留最近 5 份，别人的不删", left.count == 6 && left.contains("我的.json") && SaveFile.read(c.backups.appendingPathComponent(left.filter { $0 != "我的.json" }[0]))?["n"] as? Int == 2)
        let d = try dir("d"); try Data().write(to: d.backups)
        check("备份写不成就抛", (try? d.backup([:])) == nil)
        exit(bad == 0 ? 0 : 1)
    }
}
