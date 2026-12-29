import Cocoa

/// 显示语言。代码里只写简体，繁体在显示时按 web/zh-hant.js 转（规则和 app/web/lang.js 一致：从左往右，先找最长的词，再逐字）。
/// 网页里的字由 lang.js 管，这里只管菜单、弹窗、窗口标题
enum Lang {
    /// 设置里选的：auto（跟随系统）/ zh-Hans / zh-Hant / en / ja
    static var choice: String {
        let v = defaults.string(forKey: "language") ?? "auto"
        return ["zh-Hans", "zh-Hant", "en", "ja"].contains(v) ? v : "auto"
    }
    /// 实际用的
    static var current: String {
        if choice != "auto" { return choice }
        return forSystem(Locale.preferredLanguages.first ?? "")
    }
    /// 跟随系统：中文用对应的简体 / 繁体（粤语没写简体的算繁体），日文用日文，别的语言都用英文，读不到就用简体。三个外壳同一套规则
    static func forSystem(_ tag: String) -> String {
        let s = tag.lowercased().replacingOccurrences(of: "_", with: "-")
        if s.isEmpty || s.hasPrefix("yue-hans") { return "zh-Hans" }
        if ["zh-hant", "zh-tw", "zh-hk", "zh-mo", "yue"].contains(where: { s.hasPrefix($0) }) { return "zh-Hant" }
        if s == "ja" || s.hasPrefix("ja-") { return "ja" }
        return s == "zh" || s.hasPrefix("zh-") ? "zh-Hans" : "en"
    }

    private static let table: (chars: [Character: Character], words: [String: String], longest: Int) = {
        let file = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("CrossPet/web/zh-hant.js")
        guard let text = try? String(contentsOf: file, encoding: .utf8) else { return ([:], [:], 1) }
        let lines = text.split(separator: "\n")   // 第一行是 JS 赋值，第二行是 JSON
        guard lines.count > 1, let o = (try? JSONSerialization.jsonObject(with: Data(lines[1].utf8))) as? [String: Any],
              let c = o["c"] as? String, let p = o["p"] as? [String: String] else { return ([:], [:], 1) }
        let pairs = Array(c)
        var chars: [Character: Character] = [:]
        for i in stride(from: 0, to: pairs.count - 1, by: 2) { chars[pairs[i]] = pairs[i + 1] }
        return (chars, p, p.keys.map(\.count).max() ?? 1)
    }()

    static func t(_ s: String) -> String { current == "zh-Hant" ? convert(s) : current == "en" ? english(s) : current == "ja" ? japanese(s) : s }

    private typealias Dict = (exact: [String: String], forms: [(re: NSRegularExpression, idx: [String], out: String)])
    /// 英文：web/en.js，规则和 lang.js 的 english() 一致
    private static let en = load(["en.js"])
    /// 日文：web/ja.js 盖在英文上面，日文还没翻的先显示英文
    private static let ja = load(["en.js", "ja.js"])
    private static func load(_ files: [String]) -> Dict {
        let web = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("CrossPet/web")
        var table: [String: String] = [:]
        for f in files {
            guard let text = try? String(contentsOf: web.appendingPathComponent(f), encoding: .utf8), let nl = text.firstIndex(of: "\n"),   // 第一行是 JS 赋值，后面是 JSON
                  let t = (try? JSONSerialization.jsonObject(with: Data(text[nl...].utf8))) as? [String: String] else { continue }
            table.merge(t) { $1 }
        }
        guard let slot = try? NSRegularExpression(pattern: "\\{(\\d)(#?)\\}") else { return ([:], []) }
        var exact: [String: String] = [:], forms: [(key: String, size: Int, re: NSRegularExpression, idx: [String], out: String)] = []
        for (k, v) in table {
            let ns = k as NSString, slots = slot.matches(in: k, range: NSRange(location: 0, length: ns.length))
            if slots.isEmpty { exact[k] = v; continue }
            var pattern = "^", at = 0, idx: [String] = [], size = 0
            for m in slots {
                let lit = ns.substring(with: NSRange(location: at, length: m.range.location - at))
                pattern += NSRegularExpression.escapedPattern(for: lit) + (m.range(at: 2).length > 0 ? "([0-9.,:/]+)" : "(.+?)")
                size += lit.utf16.count; idx.append(ns.substring(with: m.range(at: 1))); at = NSMaxRange(m.range)
            }
            let tail = ns.substring(from: at); size += tail.utf16.count
            if let re = try? NSRegularExpression(pattern: pattern + NSRegularExpression.escapedPattern(for: tail) + "\\z", options: [.dotMatchesLineSeparators]) { forms.append((k, size, re, idx, v)) }
        }
        forms.sort { $0.size != $1.size ? $0.size > $1.size : $0.key < $1.key }
        return (exact, forms.map { ($0.re, $0.idx, $0.out) })
    }

    static func english(_ s: String) -> String { lookup(s, en, "; ") }
    static func japanese(_ s: String) -> String { lookup(s, ja, "；") }
    private static func lookup(_ s: String, _ dict: Dict, _ semi: String) -> String {
        guard s.range(of: "[㐀-鿿]", options: .regularExpression) != nil else { return s }
        let core = s.trimmingCharacters(in: .whitespacesAndNewlines)
        if let hit = dict.exact[core] { return hit }
        let ns = core as NSString
        for f in dict.forms {
            guard let m = f.re.firstMatch(in: core, range: NSRange(location: 0, length: ns.length)) else { continue }
            var got: [String: String] = [:]
            for (i, n) in f.idx.enumerated() { got[n] = lookup(ns.substring(with: m.range(at: i + 1)).trimmingCharacters(in: .whitespaces), dict, semi) }
            return got.reduce(f.out) { $0.replacingOccurrences(of: "{\($1.key)}", with: $1.value) }
        }
        for (sep, join) in [("\n", "\n"), ("；", semi), (" · ", " · ")] where s.contains(sep) {
            let cut = s.components(separatedBy: sep), done = cut.map { lookup($0, dict, semi) }
            if done != cut { return done.joined(separator: join) }
        }
        return s
    }

    static func convert(_ s: String) -> String {
        let src = Array(s)
        var out = "", i = 0
        while i < src.count {
            var n = min(table.longest, src.count - i), hit: String?
            while n > 1 {
                hit = table.words[String(src[i..<(i + n)])]
                if hit != nil { break }
                n -= 1
            }
            if let hit { out += hit; i += n } else { out.append(table.chars[src[i]] ?? src[i]); i += 1 }
        }
        return out
    }
}

extension NSMenu {
    /// 整个菜单（连子菜单）换成现在的语言
    func inLanguage() -> NSMenu {
        for item in items { item.title = Lang.t(item.title); _ = item.submenu?.inLanguage() }
        return self
    }
}

extension NSAlert {
    func runInLanguage() -> NSApplication.ModalResponse {
        messageText = Lang.t(messageText)
        informativeText = Lang.t(informativeText)
        for b in buttons { b.title = Lang.t(b.title) }
        return runModal()
    }
}
