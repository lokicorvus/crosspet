import Cocoa

// 社区插件外壳薄层（阶段 2 最小）：只搬数据，不做判断。
// 契约：下行 pluginHostScan(list) / pluginInjectEvents(lines) / pluginShellReply({reqId,result}) / pluginSetEnabled(id,on)；
// 上行 plugin:hello / plugin:rescan / plugin:storage / plugin:companionEvent / plugin:setEnabled（见 03 草稿 §0.4）。
extension App {

    // MARK: 目录扫描（M16）

    /// 全量扫描 plugins/ 目录，指纹有变化（或 force）时把整份清单报给网页。
    /// 输入：force —— true 时即使指纹没变也上报（hello/rescan 用）。
    /// 输出：无（经 js 桥调网页 pluginHostScan(list)）。
    /// 副作用：更新 pluginScanSig；顺带把 _sdk.js 与各插件入口页复制/更新到位；创建 plugins/ 目录。
    func scanPlugins(force: Bool = false) {
        let fm = FileManager.default
        let dir = root.appendingPathComponent("plugins", isDirectory: true)
        try? fm.createDirectory(at: dir, withIntermediateDirectories: true)   // 没有就建：用户还没装插件时也要能扫
        ensurePluginSDK()   // 扫描时顺带复制/更新共享 SDK（plugins/_sdk.js）
        var list: [[String: Any]] = []
        var stamps: [String: String] = [:]
        for name in ((try? fm.contentsOfDirectory(atPath: dir.path)) ?? []).sorted() {
            if name.hasPrefix(".") { continue }   // 隐藏目录（.git 之类）不算插件
            let pd = dir.appendingPathComponent(name, isDirectory: true)
            var isDir: ObjCBool = false
            guard fm.fileExists(atPath: pd.path, isDirectory: &isDir), isDir.boolValue else { continue }
            // 入口页先补齐再取指纹：避免外壳自己的写入触发下一轮「变更」来回抖
            ensurePluginEntry(pd)
            let dMtime = ((try? fm.attributesOfItem(atPath: pd.path))?[.modificationDate] as? Date)?.timeIntervalSince1970 ?? 0
            let mf = pd.appendingPathComponent("plugin.json")
            let mAttrs = try? fm.attributesOfItem(atPath: mf.path)
            let mMtime = (mAttrs?[.modificationDate] as? Date)?.timeIntervalSince1970 ?? 0
            let mSize = (mAttrs?[.size] as? NSNumber)?.int64 ?? -1
            // 指纹 = 目录 mtime + 清单 mtime + 清单大小：发现/变更/消失都会让它变
            stamps[name] = "\(dMtime):\(mMtime):\(mSize)"
            var item: [String: Any] = ["id": name, "dir": pd.path, "mtime": dMtime,
                                       "manifest": NSNull(), "manifestError": NSNull(), "version": NSNull()]
            // 清单解析失败也要上报（manifestError 字符串），让设置页能显示错误；合法性判断归网页层
            if let data = try? Data(contentsOf: mf) {
                do {
                    if let obj = try JSONSerialization.jsonObject(with: data) as? [String: Any] {
                        item["manifest"] = obj
                        if let v = obj["version"] as? String { item["version"] = v }
                    } else { item["manifestError"] = "plugin.json 不是 JSON 对象" }
                } catch { item["manifestError"] = "plugin.json 解析失败：\(error.localizedDescription)" }
            } else { item["manifestError"] = mAttrs == nil ? "缺少 plugin.json" : "plugin.json 读取失败" }
            list.append(item)
        }
        let sig = stamps.sorted { $0.key < $1.key }.map { "\($0.key)=\($0.value)" }.joined(separator: "|")
        guard force || sig != pluginScanSig else { return }   // 没变就不打扰网页（含「消失」：整份 list 里少了它）
        pluginScanSig = sig
        // 传参照 applyCharState 现有方式：序列化好的 JSON 文本直接内嵌进调用
        guard let data = try? JSONSerialization.data(withJSONObject: list),
              let json = String(data: data, encoding: .utf8) else { return }
        js("pluginHostScan(\(json))")
    }

    /// 把 web/plugin-sdk.js 复制到 plugins/_sdk.js（内容不同才写，避免每轮空写）。
    /// 输入：无。输出：无。副作用：可能写 plugins/_sdk.js；失败静默。
    func ensurePluginSDK() {
        copyIfChanged(root.appendingPathComponent("web/plugin-sdk.js"),
                      root.appendingPathComponent("plugins/_sdk.js"))
    }

    /// 把承载入口页模板复制进插件目录（plugins/<id>/plugins-entry.html，内容不同才写）。
    /// 输入：pd —— 插件目录。输出：无。副作用：可能写入口页；失败静默。
    func ensurePluginEntry(_ pd: URL) {
        copyIfChanged(root.appendingPathComponent("web/plugins-entry.html"),
                      pd.appendingPathComponent("plugins-entry.html"))
    }

    /// 源文件存在且与目标内容不同时才复制（KB 级小文件，每轮读一遍可接受）。
    /// 输入：src/dst —— 源/目标文件。输出：无。副作用：可能原子写 dst；任何失败静默。
    func copyIfChanged(_ src: URL, _ dst: URL) {
        guard let s = try? Data(contentsOf: src) else { return }
        if let d = try? Data(contentsOf: dst), d == s { return }
        try? s.write(to: dst, options: .atomic)
    }

    // MARK: 事件流透传（M15）

    /// 增量读 <状态目录>/events.jsonl，把新增的完整行解析成 JSON 数组交给网页。
    /// 输入：无（读 pluginEventsOffset）。输出：无（经 js 桥调 pluginInjectEvents(lines)）。
    /// 副作用：推进 pluginEventsOffset；文件被滚动截断（变小）时偏移归零从头读；
    /// 首行解析失败（截断后又追加回涨、seek 落在半行中间）也归零重读，只重试一次防死循环；读失败静默、偏移不动。
    func pollPluginEvents() {
        let url = stateDir.appendingPathComponent("events.jsonl")
        guard let attrs = try? FileManager.default.attributesOfItem(atPath: url.path),
              let size = (attrs[.size] as? NSNumber)?.uint64Value else { return }   // 文件还没出现（钩子侧未落地）：无感
        if size < pluginEventsOffset { pluginEventsOffset = 0 }   // 被滚动截断：从头读
        if size == pluginEventsOffset { return }                  // 没有新增
        var retried = false                                       // 半行兜底只重试一次，防死循环
        while true {
            guard let fh = try? FileHandle(forReadingFrom: url) else { return }
            defer { try? fh.close() }                             // 每次循环结束都关句柄（含重读那次）
            do {
                try fh.seek(toOffset: pluginEventsOffset)
                // 耗时预算：单轮最多 256KB（毫秒级），读不完的下一轮 0.3s 后接着读
                let chunk = fh.readData(ofLength: 256 * 1024)
                guard let nl = chunk.lastIndex(of: 0x0A) else { return }   // 还没有完整行（写了一半）：下轮再来
                let complete = chunk[chunk.startIndex...nl]                // 只消费到最后一个换行符
                guard let text = String(data: complete, encoding: .utf8) else { return }
                // 半行兜底（P09）：轮询间隔内「滚动截断→又追加回涨超过旧偏移」时 seek 会落在半行中间，
                // 表现为首行 JSON 解析失败——此时归零从头重读一次，而不是只跳过该行白丢事件
                let first = text.split(separator: "\n").first.map { $0.trimmingCharacters(in: .whitespaces) } ?? ""
                if !first.isEmpty,
                   (try? JSONSerialization.jsonObject(with: Data(first.utf8))) == nil,
                   pluginEventsOffset > 0, !retried {
                    retried = true              // 只重试一次：重读后首行仍坏就当普通坏行跳过
                    pluginEventsOffset = 0      // 归零：从头重读
                    continue
                }
                pluginEventsOffset += UInt64(complete.count)   // 确认不是半行后才推进偏移
                var lines: [[String: Any]] = []
                for line in text.split(separator: "\n") {
                    // 坏行静默跳过（外壳不做判断，也不因一行坏掉整批）
                    if let d = line.data(using: .utf8),
                       let o = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any] { lines.append(o) }
                }
                if !lines.isEmpty, let data = try? JSONSerialization.data(withJSONObject: lines),
                   let json = String(data: data, encoding: .utf8) {
                    js("pluginInjectEvents(\(json))")
                }
                return                          // 本轮消费完毕
            } catch { return }   // 读失败静默：偏移不动，下一轮再试
        }
    }

    // MARK: 上行消息（hello / rescan / storage / companionEvent / setEnabled）

    /// 处理主页面（及设置页，见 §1.4 插入段 2）发来的 plugin:* 消息。
    /// 输入：d —— toShell/post 消息字典。输出：true 表示是插件消息且已消费（调用方据此提前返回）。
    /// 副作用：hello 重置事件偏移并强制全扫；rescan 强制全扫；storage 读写 data.json 并回执；
    /// setEnabled 校验后转主 webview 执行 pluginSetEnabled（P03）。
    func handlePluginMessage(_ d: [String: Any]) -> Bool {
        guard let type = d["type"] as? String, type.hasPrefix("plugin:") else { return false }
        switch type {
        case "plugin:hello":
            pluginEventsOffset = 0      // 网页（重）就绪：事件流从头补一遍
            scanPlugins(force: true)    // 启动全扫：即使指纹没变也要给新页面一份完整清单
        case "plugin:rescan":
            scanPlugins(force: true)
        case "plugin:storage":
            pluginStorage(d)
        case "plugin:companionEvent":
            forwardCompanionEvent(d["cpe"])   // 主页面自己发的也照转（行为三端一致）
        case "plugin:setEnabled":
            forwardSetEnabled(d["id"], d["on"])   // 设置页开关：转给主 webview（P03）
        case "plugin:state":
            storePluginState(d["list"])
        default:
            break   // 未知 plugin:* 子类型：静默忽略（向前兼容）
        }
        return true
    }

    /// 运行间快照镜像（P1-5）：存内存 + 推设置页 + 薄转发控制台。
    /// 输入：list —— plugin:state 消息里的快照数组（非数组静默丢弃）。输出：无。
    /// 副作用：更新 pluginSnapshot；设置页开着则 pushSettings；控制台开着则 devJS 调 pluginDevPush。
    func storePluginState(_ list: Any?) {
        guard let rows = list as? [Any] else { return }   // 非数组静默丢弃
        pluginSnapshot = rows
        if settingsWeb != nil { pushSettings() }          // 设置页开着：extensions 随设置态带出（pushSettings 见 App+Integrations.swift:166）
        if devWeb != nil,
            let data = try? JSONSerialization.data(withJSONObject: ["type": "plugin:state", "list": rows]),
            let json = String(data: data, encoding: .utf8) {
             devJS("pluginDevPush(\(json))")               // 控制台开着：薄转发（devJS 见 App+DevConsole.swift:11）
        }
    }

    /// 把旁边桌宠页面产生的事件转给主 webview（U7 最小转发）。
    /// 输入：cpe —— 单个事件对象（Any，来自消息字典）。输出：无（经 js 桥调 pluginInjectEvents([cpe])）。
    /// 副作用：无持久副作用；非字典载荷静默丢弃。
    func forwardCompanionEvent(_ cpe: Any?) {
        guard let cpe = cpe as? [String: Any],
              let data = try? JSONSerialization.data(withJSONObject: [cpe]),
              let json = String(data: data, encoding: .utf8) else { return }
        js("pluginInjectEvents(\(json))")
    }

    /// 把设置页的启用/禁用开关转给主 webview（P03：设置页是独立窗口，够不到主页面 window 上的 pluginSetEnabled）。
    /// 输入：id —— 插件目录名（按规范 §3.1 白名单校验）；on —— 目标状态（必须布尔）。输出：无。
    /// 副作用：经 js 桥调主页面 pluginSetEnabled(id,on)；非法载荷静默丢弃。
    func forwardSetEnabled(_ id: Any?, _ on: Any?) {
        guard let id = id as? String, Self.pluginIdOK(id),   // id 白名单校验（复用 storage 同款正则，防注入/穿越）
              let on = on as? Bool else { return }           // on 必须布尔，其余类型静默丢弃
        // 传参照现有 js 桥写法：字符串走 quote 转义（App+DevConsole.swift:69），布尔直接内嵌 true/false
        js("pluginSetEnabled(\(quote(id)),\(on))")
    }

    // MARK: storage 代办（运行时必需：沙箱 iframe 没有 localStorage）

    /// 插件 id 合法性（只做路径安全校验，不做业务判断）：规范 §3.1 的 [a-z0-9][a-z0-9-]{1,63}。
    /// 输入：s —— 目录名。输出：是否可安全拼进路径（天然排除 ../ 等穿越）。
    static func pluginIdOK(_ s: String) -> Bool {
        s.range(of: "^[a-z0-9][a-z0-9-]{1,63}$", options: .regularExpression) != nil
    }

    /// 读写 plugins/<id>/data.json（整文件 JSON，1MB 上限），结果经 pluginShellReply 回执。
    /// 输入：d —— {reqId, op, plugin, key, value} 消息字典。输出：无（经 js 桥回执）。
    /// 副作用：set/delete 原子写 data.json；写失败/超配额回 {ok:false,error}。
    func pluginStorage(_ d: [String: Any]) {
        let reqId = d["reqId"] ?? NSNull()   // reqId 原样回传（字符串或数字都照收）
        func reply(_ result: [String: Any]) {
            let payload: [String: Any] = ["reqId": reqId, "result": result]
            guard let data = try? JSONSerialization.data(withJSONObject: payload),
                  let json = String(data: data, encoding: .utf8) else { return }
            js("pluginShellReply(\(json))")
        }
        guard let op = d["op"] as? String, ["get", "set", "delete", "keys"].contains(op),
              let id = d["plugin"] as? String, Self.pluginIdOK(id) else {
            reply(["ok": false, "error": "非法 op 或插件 id"]); return
        }
        let file = root.appendingPathComponent("plugins/\(id)/data.json")
        var store: [String: Any] = [:]
        if let data = try? Data(contentsOf: file) {
            // 损坏的整文件不静默重建（免得一笔 set 抹掉用户数据）：回错误，让用户/运行时处置
            guard let obj = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else {
                reply(["ok": false, "error": "data.json 无法解析"]); return
            }
            store = obj
        }
        let key = d["key"] as? String
        switch op {
        case "get":
            guard let key else { reply(["ok": false, "error": "缺少 key"]); return }
            reply(["ok": true, "value": store[key] ?? NSNull()])
        case "keys":
            reply(["ok": true, "value": store.keys.sorted()])
        case "delete":
            guard let key else { reply(["ok": false, "error": "缺少 key"]); return }
            store.removeValue(forKey: key)
            writePluginStore(store, to: file, reply: reply)
        case "set":
            guard let key, let value = d["value"] else { reply(["ok": false, "error": "缺少 key 或 value"]); return }
            store[key] = value   // value 可以是任意 JSON 值（含 null → NSNull）
            writePluginStore(store, to: file, reply: reply)
        default:
            break
        }
    }

    /// 整文件原子写回 data.json，先查 1MB 配额。
    /// 输入：store —— 全量键值；file —— 目标路径；reply —— 回执闭包。输出：无。
    /// 副作用：建目录 + 原子写；失败经 reply 回错误（契约：写失败回错误）。
    func writePluginStore(_ store: [String: Any], to file: URL, reply: ([String: Any]) -> Void) {
        guard let data = try? JSONSerialization.data(withJSONObject: store) else {
            reply(["ok": false, "error": "序列化失败"]); return
        }
        if data.count > 1_000_000 { reply(["ok": false, "error": "超出 1MB 存储配额"]); return }
        do {
            try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
            try data.write(to: file, options: .atomic)   // 原子写：写一半不会留下坏文件
            reply(["ok": true])
        } catch { reply(["ok": false, "error": "写入失败：\(error.localizedDescription)"]) }
    }
}