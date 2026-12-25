import Cocoa
import Foundation
import Security

enum CloudSyncTokenStore {
    static let service = "com.crosspet.cloudsync"
    static let account = "github-gist-token"

    static func read() -> String? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne,
        ]
        var item: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &item)
        guard status == errSecSuccess, let data = item as? Data,
              let text = String(data: data, encoding: .utf8)?.trimmingCharacters(in: .whitespacesAndNewlines),
              !text.isEmpty else { return nil }
        return text
    }

    static func write(_ token: String) {
        let trimmed = token.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let data = trimmed.data(using: .utf8), !data.isEmpty else { return }
        clear()
        let attrs: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecValueData as String: data,
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlock,
        ]
        SecItemAdd(attrs as CFDictionary, nil)
    }

    static func clear() {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
        ]
        SecItemDelete(query as CFDictionary)
    }
}

final class CloudSyncRuntime {
    var state: [String: Any]?
    var running = false
    var dirty = false
    var error: String?
    var message: String?
    var preview: [String: Any]?
    var pendingToken: String?
    var pendingGistId: String?
    var debounceTimer: Timer?
    var periodicTimer: Timer?
}

extension App {
    static let cloudSyncFiles = ["notebook.json", "cards.json", "friendship.json"]
    static let cloudSyncPortableKeys = [
        "names", "skins", "peakSkins", "randomOutfit", "language",
        "quotaStyle", "peakStyle", "aura", "multiPets", "petsRest",
        "mainPet", "soloPet", "showName", "showMinis", "minisFrom",
        "miniSlots", "miniSkip", "eggs", "sitRemind", "sitEvery",
        "waterRemind", "waterEvery", "powerSave", "noSleep",
        "quotaAggregate", "codexResets", "geminiResets",
        "taskSound", "askSound", "cardSounds",
    ]
    var cloudSyncStateFile: URL { root.appendingPathComponent("cloud-sync-state.json") }

    func loadCloudSyncState() -> [String: Any] {
        if let s = cloudSync.state { return s }
        var obj: [String: Any] = [:]
        if let data = try? Data(contentsOf: cloudSyncStateFile),
           let parsed = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] {
            obj = parsed
        }
        if (obj["deviceId"] as? String ?? "").isEmpty {
            obj["deviceId"] = UUID().uuidString.replacingOccurrences(of: "-", with: "").lowercased()
            cloudSync.state = obj
            saveCloudSyncState()
        } else {
            cloudSync.state = obj
        }
        return obj
    }

    func saveCloudSyncState() {
        guard let st = cloudSync.state,
              let data = try? JSONSerialization.data(withJSONObject: st, options: [.sortedKeys]) else { return }
        try? data.write(to: cloudSyncStateFile, options: .atomic)
    }

    var cloudSyncConnected: Bool {
        let st = loadCloudSyncState()
        let gid = (st["gistId"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return CloudSyncTokenStore.read() != nil && !gid.isEmpty
    }

    var cloudSyncSettingsOn: Bool {
        return loadCloudSyncState()["syncSettings"] as? Bool ?? false
    }

    func cloudSyncStatus() -> [String: Any] {
        let st = loadCloudSyncState()
        var out: [String: Any] = [
            "connected": cloudSyncConnected,
            "syncSettings": cloudSyncSettingsOn,
            "syncing": cloudSync.running,
        ]
        if let gid = st["gistId"] as? String { out["gistId"] = gid }
        if let last = st["lastSyncAt"] { out["lastSyncAt"] = last }
        if let err = cloudSync.error { out["error"] = err }
        if let msg = cloudSync.message { out["message"] = msg }
        if let pv = cloudSync.preview { out["preview"] = pv }
        return out
    }

    func initCloudSyncTimers() {
        if cloudSync.periodicTimer == nil {
            cloudSync.periodicTimer = Timer.scheduledTimer(withTimeInterval: 900, repeats: true) { [weak self] _ in
                guard let self, self.cloudSyncConnected else { return }
                self.runCloudSync(previewOnly: false, force: false)
            }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 8) { [weak self] in
            guard let self, self.ready, self.cloudSyncConnected else { return }
            self.runCloudSync(previewOnly: false, force: false)
        }
    }

    func markCloudSyncDirty() {
        guard cloudSyncConnected else { return }
        cloudSync.dirty = true
        cloudSync.debounceTimer?.invalidate()
        cloudSync.debounceTimer = Timer.scheduledTimer(withTimeInterval: 30, repeats: false) { [weak self] _ in
            guard let self, self.cloudSync.dirty, self.cloudSyncConnected else { return }
            self.runCloudSync(previewOnly: false, force: false)
        }
    }

    func handleCloudSyncCommand(_ cmd: String, msg: [String: Any]) {
        switch cmd {
        case "cloudSyncConnect":
            let tok = (msg["token"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            let gid = (msg["gistId"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            if let ss = msg["syncSettings"] as? Bool {
                var st = loadCloudSyncState(); st["syncSettings"] = ss; cloudSync.state = st; saveCloudSyncState()
            }
            guard !tok.isEmpty else { cloudSync.error = "请先输入 GitHub Token"; pushSettings(); return }
            cloudSync.pendingToken = tok
            cloudSync.pendingGistId = gid.isEmpty ? nil : gid
            runCloudSync(previewOnly: true, force: true, overrideToken: tok, overrideGistId: cloudSync.pendingGistId)
        case "cloudSyncConfirm":
            if let ss = msg["syncSettings"] as? Bool {
                var st = loadCloudSyncState(); st["syncSettings"] = ss; cloudSync.state = st; saveCloudSyncState()
            }
            let tok = cloudSync.pendingToken ?? CloudSyncTokenStore.read() ?? ""
            let gid = cloudSync.pendingGistId ?? (loadCloudSyncState()["gistId"] as? String)
            guard !tok.isEmpty else { cloudSync.error = "请先输入 GitHub Token"; pushSettings(); return }
            runCloudSync(previewOnly: false, force: true, overrideToken: tok, overrideGistId: gid, persistConnection: true)
        case "cloudSyncCancelPreview":
            cloudSync.preview = nil; cloudSync.pendingToken = nil; cloudSync.pendingGistId = nil
            cloudSync.error = nil; cloudSync.message = nil
            pushSettings()
        case "cloudSyncNow":
            runCloudSync(previewOnly: false, force: true)
        case "cloudSyncDisconnect":
            CloudSyncTokenStore.clear()
            var st = loadCloudSyncState()
            st.removeValue(forKey: "gistId"); st.removeValue(forKey: "etag")
            st.removeValue(forKey: "lastSyncAt"); st.removeValue(forKey: "cursor")
            cloudSync.state = st; saveCloudSyncState()
            cloudSync.preview = nil; cloudSync.pendingToken = nil; cloudSync.pendingGistId = nil
            cloudSync.error = nil; cloudSync.message = "已断开连接"; cloudSync.dirty = false
            pushSettings()
        case "cloudSyncSet":
            if let ss = msg["syncSettings"] as? Bool {
                var st = loadCloudSyncState(); st["syncSettings"] = ss; cloudSync.state = st; saveCloudSyncState()
                pushSettings()
            }
        default: break
        }
    }

    private func savePreSyncBackup() {
        let fm = FileManager.default
        let backups = root.appendingPathComponent("backups")
        let df = DateFormatter(); df.dateFormat = "yyyyMMdd-HHmmss-SSS"; df.timeZone = TimeZone(secondsFromGMT: 0)
        let dir = backups.appendingPathComponent("pre-sync-\(df.string(from: Date()))")
        for name in Self.cloudSyncFiles {
            let src = root.appendingPathComponent(name)
            guard fm.fileExists(atPath: src.path) else { continue }
            try? fm.createDirectory(at: dir, withIntermediateDirectories: true)
            try? fm.copyItem(at: src, to: dir.appendingPathComponent(name))
        }
        if let items = try? fm.contentsOfDirectory(atPath: backups.path) {
            let sorted = items.filter { $0.hasPrefix("pre-sync-") }.sorted(by: >)
            if sorted.count > 5 {
                for old in sorted.dropFirst(5) { try? fm.removeItem(at: backups.appendingPathComponent(old)) }
            }
        }
    }

    private func gistRequest(method: String, url: URL, token: String, etag: String? = nil, body: [String: Any]? = nil,
                             completion: @escaping (Int, String?, Data?, String?) -> Void) {
        var req = URLRequest(url: url, timeoutInterval: 20)
        req.httpMethod = method
        req.setValue("CrossPet/1.0", forHTTPHeaderField: "User-Agent")
        req.setValue("application/vnd.github+json", forHTTPHeaderField: "Accept")
        req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        if let etag, !etag.isEmpty { req.setValue(etag, forHTTPHeaderField: "If-None-Match") }
        if let body {
            req.setValue("application/json", forHTTPHeaderField: "Content-Type")
            req.httpBody = try? JSONSerialization.data(withJSONObject: body)
        }
        URLSession.shared.dataTask(with: req) { data, resp, err in
            if let err { completion(0, nil, nil, err.localizedDescription); return }
            let http = resp as? HTTPURLResponse
            let code = http?.statusCode ?? 0
            let nextEtag = http?.value(forHTTPHeaderField: "ETag")
            completion(code, nextEtag, data, (200..<300).contains(code) || code == 304 ? nil : "HTTP \(code)")
        }.resume()
    }

    private func readJSONDict(_ url: URL) -> [String: Any]? {
        guard let data = try? Data(contentsOf: url) else { return nil }
        return (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
    }

    private func portableSettingsDict() -> [String: Any] {
        var out: [String: Any] = [:]
        for key in Self.cloudSyncPortableKeys {
            if let v = defaults.object(forKey: key) { out[key] = v }
        }
        return out
    }

    private func evalCloudSyncJSON(_ script: String, completion: @escaping (String?) -> Void) {
        DispatchQueue.main.async { [weak self] in
            guard let self, self.ready else { completion(nil); return }
            self.web.evaluateJavaScript(script) { r, _ in completion(r as? String) }
        }
    }

    func runCloudSync(previewOnly: Bool, force: Bool, overrideToken: String? = nil, overrideGistId: String? = nil,
                      persistConnection: Bool = false, isRetry: Bool = false) {
        if cloudSync.running && !isRetry { return }
        guard let token = overrideToken ?? CloudSyncTokenStore.read(), !token.isEmpty else { return }
        let initialState = loadCloudSyncState()
        let deviceId = initialState["deviceId"] as? String ?? "mac"
        let cursorSnapshot = initialState["cursor"] ?? NSNull()
        let gistId = overrideGistId ?? (initialState["gistId"] as? String)
        let etag = initialState["etag"] as? String
        cloudSync.running = true; cloudSync.error = nil; cloudSync.message = nil
        pushSettings()

        let finish: (String?, String?) -> Void = { [weak self] err, msg in
            DispatchQueue.main.async {
                guard let self else { return }
                self.cloudSync.running = false
                if let err { self.cloudSync.error = err }
                if let msg { self.cloudSync.message = msg }
                self.pushSettings()
            }
        }

        let proceedWithGist: (String?, String?, Bool, [String: Any]?) -> Void = { [weak self] gid, nextEtag, notModified, remote in
            guard let self else { return }
            if notModified && !self.cloudSync.dirty {
                DispatchQueue.main.async {
                    var cur = self.loadCloudSyncState()
                    cur["lastSyncAt"] = Int64(Date().timeIntervalSince1970 * 1000)
                    self.cloudSync.state = cur; self.saveCloudSyncState()
                    finish(nil, "已是最新")
                }
                return
            }
            let localObj: [String: Any] = [
                "notebook": self.readJSONDict(self.notebookFile) ?? NSNull(),
                "cards": self.readJSONDict(self.cardsFile) ?? NSNull(),
                "friendship": self.readJSONDict(self.friendshipFile) ?? NSNull(),
                "settings": self.portableSettingsDict(),
            ]
            let deviceObj: [String: Any] = [
                "id": deviceId,
                "name": Host.current().localizedName ?? "Mac",
                "platform": "mac",
            ]
            let argsObj: [String: Any] = [
                "local": localObj,
                "remote": remote ?? NSNull(),
                "cursor": cursorSnapshot,
                "device": deviceObj,
                "syncSettings": self.cloudSyncSettingsOn,
                "nowMs": Int64(Date().timeIntervalSince1970 * 1000),
            ]
            self.evalCloudSyncJSON("computeCloudSync(\(Self.json(argsObj)))") { resultJSON in
                guard let resultJSON, let data = resultJSON.data(using: .utf8),
                      let res = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else {
                    finish("桌宠页面尚未就绪，请稍后再试", nil); return
                }
                if previewOnly {
                    DispatchQueue.main.async {
                        self.cloudSync.pendingGistId = gid
                        self.cloudSync.preview = res["preview"] as? [String: Any]
                        finish(nil, gid != nil ? "已找到云端存档，请核对合并摘要" : "将创建新的私有 Gist 并上传本地存档")
                    }
                    return
                }
                self.savePreSyncBackup()
                let changedRemote = res["changedRemote"] as? Bool ?? false
                let rawFiles = res["nextRemoteFiles"] as? [String: String] ?? [:]
                var gistFiles: [String: Any] = [:]
                for (k, v) in rawFiles { gistFiles[k] = ["content": v] }

                let applyLocal: (String?, String?) -> Void = { finalId, finalEtag in
                    DispatchQueue.main.async {
                        if persistConnection {
                            CloudSyncTokenStore.write(token)
                            self.cloudSync.pendingToken = nil; self.cloudSync.pendingGistId = nil; self.cloudSync.preview = nil
                        }
                        if let merged = res["mergedLocal"] as? [String: Any] {
                            if let nb = merged["notebook"] as? [String: Any] { self.saveNotebookFile(nb) }
                            if let cd = merged["cards"] as? [String: Any] { self.saveCardsFile(cd) }
                            if let fr = merged["friendship"] as? [String: Any] { self.saveFriendshipFile(fr) }
                            if self.cloudSyncSettingsOn, let ms = merged["settings"] as? [String: Any] {
                                for (k, v) in ms { self.defaults.set(v, forKey: k) }
                            }
                            let prog: [String: Any] = ["notebook": merged["notebook"] ?? [:], "friendship": merged["friendship"] ?? [:]]
                            self.js("applySyncedProgress(\(Self.json(prog)))")
                            if let cd = merged["cards"] {
                                self.cardsWeb?.evaluateJavaScript("applySyncedCards(\(Self.json(cd)))", completionHandler: nil)
                            }
                        }
                        var cur = self.loadCloudSyncState()
                        if let cursor = res["nextCursor"] { cur["cursor"] = cursor }
                        if let finalId, !finalId.isEmpty { cur["gistId"] = finalId }
                        if let finalEtag, !finalEtag.isEmpty { cur["etag"] = finalEtag }
                        cur["lastSyncAt"] = Int64(Date().timeIntervalSince1970 * 1000)
                        self.cloudSync.state = cur; self.saveCloudSyncState()
                        self.cloudSync.dirty = false
                        finish(nil, "同步完成")
                    }
                }

                if gid == nil || gid!.isEmpty {
                    let body: [String: Any] = ["public": false, "description": "CrossPet Cloud Sync", "files": gistFiles]
                    self.gistRequest(method: "POST", url: URL(string: "https://api.github.com/gists")!, token: token, body: body) { code, et, data, err in
                        guard err == nil, (200..<300).contains(code) else { finish("创建 Gist 失败：\(err ?? "HTTP \(code)")", nil); return }
                        let created = data.flatMap { (try? JSONSerialization.jsonObject(with: $0)) as? [String: Any] }
                        applyLocal(created?["id"] as? String, et)
                    }
                } else if changedRemote {
                    let body: [String: Any] = ["files": gistFiles]
                    let url = URL(string: "https://api.github.com/gists/\(gid!.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? gid!)")!
                    self.gistRequest(method: "PATCH", url: url, token: token, body: body) { code, et, _, err in
                        if (code == 409 || code == 412) && !isRetry {
                            self.runCloudSync(previewOnly: false, force: true, overrideToken: token, overrideGistId: gid, persistConnection: persistConnection, isRetry: true)
                            return
                        }
                        guard err == nil, (200..<300).contains(code) else { finish("上传 Gist 失败：\(err ?? "HTTP \(code)")", nil); return }
                        applyLocal(gid, et)
                    }
                } else {
                    applyLocal(gid, nextEtag)
                }
            }
        }

        let fetchById: (String) -> Void = { gid in
            let url = URL(string: "https://api.github.com/gists/\(gid.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? gid)")!
            self.gistRequest(method: "GET", url: url, token: token, etag: (force || previewOnly) ? nil : etag) { code, nextEtag, data, err in
                if code == 304 { proceedWithGist(gid, nextEtag ?? etag, true, nil); return }
                guard err == nil, let data, let gistObj = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else {
                    finish("读取 Gist 失败：\(err ?? "HTTP \(code)")", nil); return
                }
                let files = gistObj["files"] as? [String: [String: Any]] ?? [:]
                let truncated = files.compactMap { (name, info) -> (String, URL)? in
                    guard name.hasPrefix("crosspet-"), info["truncated"] as? Bool == true,
                          let raw = info["raw_url"] as? String, let u = URL(string: raw) else { return nil }
                    return (name, u)
                }
                var overrides: [String: String] = [:]
                let group = DispatchGroup()
                let lock = NSLock()
                for (name, rawUrl) in truncated {
                    group.enter()
                    self.gistRequest(method: "GET", url: rawUrl, token: token) { rc, _, rdata, _ in
                        if (200..<300).contains(rc), let rdata, let text = String(data: rdata, encoding: .utf8) {
                            lock.lock(); overrides[name] = text; lock.unlock()
                        }
                        group.leave()
                    }
                }
                group.notify(queue: .main) {
                    self.evalCloudSyncJSON("JSON.stringify(CloudSync.parseRemoteGist(\(Self.json(gistObj)), \(Self.json(overrides))))") { parsedJSON in
                        let parsed = parsedJSON?.data(using: .utf8).flatMap { (try? JSONSerialization.jsonObject(with: $0)) as? [String: Any] }
                        proceedWithGist(gid, nextEtag, false, parsed)
                    }
                }
            }
        }

        if let gid = gistId, !gid.isEmpty {
            fetchById(gid)
        } else {
            gistRequest(method: "GET", url: URL(string: "https://api.github.com/gists?per_page=100")!, token: token) { code, _, data, err in
                guard err == nil, let data, let list = (try? JSONSerialization.jsonObject(with: data)) as? [[String: Any]] else {
                    finish("读取 Gist 列表失败：\(err ?? "HTTP \(code)")", nil); return
                }
                self.evalCloudSyncJSON("JSON.stringify(CloudSync.findSyncGist(\(Self.json(list))))") { foundJSON in
                    let found = foundJSON?.data(using: .utf8).flatMap { (try? JSONSerialization.jsonObject(with: $0)) as? [String: Any] }
                    if let fid = found?["id"] as? String, !fid.isEmpty { fetchById(fid) }
                    else { proceedWithGist(nil, nil, false, nil) }
                }
            }
        }
    }
}
