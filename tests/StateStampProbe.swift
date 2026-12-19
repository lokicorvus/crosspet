// 独立临时目录，不读实际的桌宠状态。swiftc -O app/mac/Globals.swift tests/StateStampProbe.swift -o /tmp/crosspet-stamps && /tmp/crosspet-stamps
import Foundation

@main
enum StateStampProbe {
    static func main() throws {
        let fm = FileManager.default
        let dir = fm.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        try fm.createDirectory(at: dir, withIntermediateDirectories: true)
        defer { try? fm.removeItem(at: dir) }
        let file = dir.appendingPathComponent("自定义角色@codex-state.json")
        precondition(stateModified(at: file.path) == nil)
        // 钩子用临时文件替换，连续两次写入可能在同一秒，内容长度也可能一样。
        let first = Date(timeIntervalSince1970: 1_700_000_000.125)
        for time in [first, first.addingTimeInterval(0.04)] {
            try Data("{}".utf8).write(to: file, options: .atomic)
            try fm.setAttributes([.modificationDate: time], ofItemAtPath: file.path)
            let expected = try fm.attributesOfItem(atPath: file.path)[.modificationDate] as! Date
            let actual = stateModified(at: file.path)!
            precondition(abs(actual.timeIntervalSince(expected)) < 0.000001)
            precondition(abs(actual.timeIntervalSince(time)) < 0.000001)
            precondition(stateModified(at: file.path) == actual)
        }
        try fm.removeItem(at: file)
        precondition(stateModified(at: file.path) == nil)
        print("PASS 缺失、原子替换、同秒更新、未变化和删除")
    }
}
