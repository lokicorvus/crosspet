// swiftc -O app/mac/BundledCharacterSync.swift tests/BundledCharacterSyncProbe.swift -o /tmp/crosspet-sync && /tmp/crosspet-sync
import Foundation

@main
enum BundledCharacterSyncProbe {
    static func main() throws {
        let fm = FileManager.default
        let root = fm.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        let source = root.appendingPathComponent("source"), target = root.appendingPathComponent("target")
        try fm.createDirectory(at: source, withIntermediateDirectories: true)
        defer { try? fm.removeItem(at: root) }
        let pose = source.appendingPathComponent("idle.webp"), copy = target.appendingPathComponent("idle.webp")
        try Data("1234".utf8).write(to: pose)
        try Data("{}".utf8).write(to: source.appendingPathComponent("character.json"))
        func skip() -> Bool { BundledCharacterSync.canSkipCopy(from: source, to: target) }
        func reset() throws {
            if fm.fileExists(atPath: target.path) { try fm.removeItem(at: target) }
            try fm.copyItem(at: source, to: target)
        }

        precondition(!skip())
        try reset()
        // 没有克隆标识（例如外接盘）时，只能继续走原路径。
        let ids = try [pose, copy].map { try $0.resourceValues(forKeys: [.fileContentIdentifierKey]).fileContentIdentifier }
        let cloned = ids[0] != nil && ids[0] == ids[1]
        precondition(skip() == cloned)
        let date = try fm.attributesOfItem(atPath: pose.path)[.modificationDate]!
        try Data("4321".utf8).write(to: copy)
        try fm.setAttributes([.modificationDate: date], ofItemAtPath: copy.path)
        precondition(!skip(), "本地同大小、同修改时间的坏图必须修复")
        try reset()
        try Data("3456".utf8).write(to: pose)
        precondition(!skip(), "同版本更新包换图")
        try reset()
        try Data().write(to: target.appendingPathComponent(".crosspet-pack.json"))
        precondition(!skip(), "目录内容不同")
        try reset()
        try fm.removeItem(at: copy)
        precondition(!skip(), "立绘缺失")
        try fm.createSymbolicLink(at: copy, withDestinationURL: pose)
        precondition(!skip(), "文件软链接")
        try fm.removeItem(at: target)
        try fm.createSymbolicLink(at: target, withDestinationURL: source)
        precondition(!skip(), "目录软链接")
        print("PASS 角色目录同步（本机克隆快路径：\(cloned)）")
    }
}
