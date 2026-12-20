import Foundation

enum BundledCharacterSync {
    /// 同一 APFS 卷上的 copyItem 通常会克隆文件，克隆与原件共享内容标识，改写后分开。
    /// 不能只看程序版本、大小或修改时间：同版本可能换图，本地文件也可能损坏。
    /// 仅对平铺的角色目录走快路径。换盘、软链接、子目录或缺少标识都照旧整套复制。
    static func canSkipCopy(from source: URL, to target: URL) -> Bool {
        var a = stat(), b = stat()
        guard lstat(source.path, &a) == 0, lstat(target.path, &b) == 0,
              a.st_mode & S_IFMT == S_IFDIR, b.st_mode & S_IFMT == S_IFDIR, a.st_dev == b.st_dev else { return false }

        // 枚举时一并取元数据，不把上千张立绘读进内存。
        let keys: Set<URLResourceKey> = [.isRegularFileKey, .fileContentIdentifierKey, .isReadableKey]
        func contents(_ dir: URL) -> [String: Int64]? {
            guard let files = try? FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: Array(keys)) else { return nil }
            var ids: [String: Int64] = [:]
            for file in files {
                guard let info = try? file.resourceValues(forKeys: keys), info.isRegularFile == true,
                      info.isReadable == true, let id = info.fileContentIdentifier, id != 0 else { return nil }
                ids[file.lastPathComponent] = id
            }
            return ids
        }
        guard let original = contents(source), !original.isEmpty else { return false }
        return contents(target) == original
    }
}
