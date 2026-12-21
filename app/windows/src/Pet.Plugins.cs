using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;

namespace CrossPet
{
    sealed partial class Pet
    {
        // ---------------- 社区插件（阶段 2 最小薄层：只搬数据，不做判断） ----------------
        string pluginScanSig = "";          // 上次报给网页的整份目录指纹：没变就不打扰
        long pluginEventsOffset;            // events.jsonl 已读到的字节偏移（hello 时归零）
        List<object> pluginSnapshot = new List<object>();   // 运行间快照镜像（StorePluginState 写，Pet.Integrations.SettingsState 读）；主页面是事实源，内存即可
        static string PluginsDir => Path.Combine(Store.Data, "plugins");   // 数据目录常量复用 Store.Data

        /// <summary>全量扫描 plugins/ 目录，指纹有变化（或 force）时把整份清单报给网页 pluginHostScan(list)。</summary>
        /// <param name="force">true 时即使指纹没变也上报（hello/rescan 用）。</param>
        /// <returns>无。副作用：更新 pluginScanSig；顺带复制/更新 _sdk.js 与各插件入口页；失败静默。</returns>
        internal void ScanPlugins(bool force = false)
        {
            try
            {
                Directory.CreateDirectory(PluginsDir);
                // 扫描时顺带复制/更新共享 SDK：安装目录\web\plugin-sdk.js → 数据目录\plugins\_sdk.js
                CopyIfChanged(Path.Combine(Store.Install, "web", "plugin-sdk.js"), Path.Combine(PluginsDir, "_sdk.js"));
                var list = new List<object>();
                var stamps = new Dictionary<string, string>();
                foreach (var dir in Directory.GetDirectories(PluginsDir).OrderBy(d => d, StringComparer.Ordinal))
                {
                    var id = Path.GetFileName(dir);
                    if (id.StartsWith(".")) continue;   // 隐藏目录不算插件
                    // 入口页先补齐再取指纹：避免外壳自己的写入触发下一轮「变更」来回抖
                    CopyIfChanged(Path.Combine(Store.Install, "web", "plugins-entry.html"), Path.Combine(dir, "plugins-entry.html"));
                    var dMtime = new DateTimeOffset(new DirectoryInfo(dir).LastWriteTimeUtc).ToUnixTimeMilliseconds() / 1000.0;
                    var mf = Path.Combine(dir, "plugin.json");
                    var fi = new FileInfo(mf);
                    var mTime = fi.Exists ? new DateTimeOffset(fi.LastWriteTimeUtc).ToUnixTimeMilliseconds() / 1000.0 : 0;
                    var mSize = fi.Exists ? fi.Length : -1;
                    // 指纹 = 目录 mtime + 清单 mtime + 清单大小：发现/变更/消失都会让它变
                    stamps[id] = $"{dMtime}:{mTime}:{mSize}";
                    object manifest = null; string manifestError = null; string version = null;
                    // 清单解析失败也要上报（manifestError 字符串），让设置页能显示错误；合法性判断归网页层
                    if (!fi.Exists) manifestError = "缺少 plugin.json";
                    else
                    {
                        try
                        {
                            var obj = Store.Json.DeserializeObject(File.ReadAllText(mf));
                            if (obj is Dictionary<string, object> md)
                            {
                                manifest = md;
                                if (md.TryGetValue("version", out var v) && v is string vs) version = vs;
                            }
                            else manifestError = "plugin.json 不是 JSON 对象";
                        }
                        catch (Exception e) { manifestError = "plugin.json 解析失败：" + e.Message; }
                    }
                    list.Add(new Dictionary<string, object>
                    {
                        ["id"] = id, ["dir"] = dir, ["manifest"] = manifest,
                        ["manifestError"] = manifestError, ["version"] = version, ["mtime"] = dMtime,
                    });
                }
                var sig = string.Join("|", stamps.OrderBy(kv => kv.Key, StringComparer.Ordinal).Select(kv => kv.Key + "=" + kv.Value));
                if (!force && sig == pluginScanSig) return;   // 没变就不打扰网页（含「消失」：整份 list 里少了它）
                pluginScanSig = sig;
                // 传参照 applyCharState 现有方式：Store.Json.Serialize 的结果直接内嵌（非 ASCII 自动 \uXXXX，安全）
                Js($"pluginHostScan({Store.Json.Serialize(list)})");
            }
            catch { }   // 扫描失败静默：目录被占用/权限问题，下一轮 2s 后再试
        }

        /// <summary>源文件存在且与目标内容不同时才复制（KB 级小文件）。失败静默。</summary>
        /// <param name="src">源文件路径。</param><param name="dst">目标文件路径。</param>
        /// <returns>无。副作用：可能写 dst。</returns>
        static void CopyIfChanged(string src, string dst)
        {
            try
            {
                if (!File.Exists(src)) return;
                var bytes = File.ReadAllBytes(src);
                if (File.Exists(dst) && File.ReadAllBytes(dst).SequenceEqual(bytes)) return;
                File.WriteAllBytes(dst, bytes);
            }
            catch { }   // 被占用等：下一轮再补（照 SyncResources 的容错思路，但轮询里静默）
        }

        /// <summary>增量读 state\events.jsonl，把新增完整行解析成 JSON 数组交给网页 pluginInjectEvents(lines)。</summary>
        /// <returns>无。副作用：推进 pluginEventsOffset；文件变小（滚动截断）时归零从头读；
        /// 首行解析失败（截断后又追加回涨、seek 落在半行中间）也归零重读，只重试一次防死循环；读失败静默、偏移不动。</returns>
        internal void PollPluginEvents()
        {
            var path = Path.Combine(Store.State, "events.jsonl");
            try
            {
                var fi = new FileInfo(path);
                if (!fi.Exists) return;                                   // 钩子侧还没落地：无感，向后兼容
                if (fi.Length < pluginEventsOffset) pluginEventsOffset = 0;   // 被滚动截断：从头读
                if (fi.Length == pluginEventsOffset) return;              // 没有新增
                var retried = false;                                      // 半行兜底只重试一次，防死循环
                while (true)
                {
                    var lines = new List<object>();
                    // FileShare.ReadWrite：钩子正在追加也不抢锁（照现有 Poll「可能正被另一边写一半，下次再读」的容错写法）
                    using (var fs = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
                    {
                        fs.Seek(pluginEventsOffset, SeekOrigin.Begin);
                        var buf = new byte[256 * 1024];   // 耗时预算：单轮 ≤256KB（毫秒级），不拖慢 0.3s 轮询
                        var n = fs.Read(buf, 0, buf.Length);
                        if (n <= 0) return;
                        var last = Array.LastIndexOf(buf, (byte)'\n', n - 1);
                        if (last < 0) return;             // 还没有完整行（写了一半）：下轮再来
                        var text = Encoding.UTF8.GetString(buf, 0, last + 1);   // 只消费到最后一个换行符
                        // 半行兜底（P09）：轮询间隔内「滚动截断→又追加回涨超过旧偏移」时 seek 会落在半行中间，
                        // 表现为首行 JSON 解析失败——此时归零从头重读一次，而不是只跳过该行白丢事件
                        var first = text.Split('\n')[0].Trim();
                        var firstBad = false;
                        if (first.Length > 0)
                        {
                            try { Store.Json.DeserializeObject(first); }
                            catch { firstBad = true; }    // 首行解析失败：疑似半行
                        }
                        if (firstBad && pluginEventsOffset > 0 && !retried)
                        {
                            retried = true;               // 只重试一次：重读后首行仍坏就当普通坏行跳过
                            pluginEventsOffset = 0;       // 归零：从头重读
                            continue;                     // using 释放句柄后重开重读
                        }
                        pluginEventsOffset += last + 1;   // 确认不是半行后才推进偏移
                        foreach (var line in text.Split('\n'))
                        {
                            var t = line.Trim();
                            if (t.Length == 0) continue;
                            try { if (Store.Json.DeserializeObject(t) is Dictionary<string, object> o) lines.Add(o); }
                            catch { }   // 坏行静默跳过
                        }
                    }
                    if (lines.Count > 0) Js($"pluginInjectEvents({Store.Json.Serialize(lines)})");
                    return;                               // 本轮消费完毕
                }
            }
            catch { }   // 文件被占用等：静默跳过，偏移不动，下一轮再读
        }

        /// <summary>处理 plugin:* 上行消息（hello/rescan/storage/companionEvent/setEnabled；setEnabled 来自设置页，见 §2.1 插入段 C）。</summary>
        /// <param name="m">消息字典。</param>
        /// <param name="source">WebMessageReceived 的 a.Source（发送文档的 URL），用于来源校验。</param>
        /// <returns>true 表示是插件消息且已消费（含来源不合法被静默丢弃的情况）。</returns>
        internal bool HandlePluginMessage(Dictionary<string, object> m, string source)
        {
            if (!(m.TryGetValue("type", out var tv) && tv is string type && type.StartsWith("plugin:", StringComparison.Ordinal))) return false;
            // 来源校验（规范 P2-1）：WebView2 的 iframe 里也有 chrome.webview，沙箱插件页不能冒充主页面。
            // 主页面、companion、设置页都导航在 https://crosspet.app/（Store.PageUrl）；插件 iframe 在 crosspet.data，挡掉。
            if (!source.StartsWith($"https://{Store.AppHost}/", StringComparison.OrdinalIgnoreCase)) return true;
            switch (type)
            {
                case "plugin:hello":
                    pluginEventsOffset = 0;      // 网页（重）就绪：事件流从头补一遍
                    ScanPlugins(force: true);    // 启动全扫
                    break;
                case "plugin:rescan":
                    ScanPlugins(force: true);
                    break;
                case "plugin:storage":
                    PluginStorage(m);
                    break;
                case "plugin:companionEvent":
                    ForwardCompanionEvent(m.TryGetValue("cpe", out var c) ? c : null);
                    break;
                case "plugin:setEnabled":        // 设置页开关：转给主 webview（P03）
                    ForwardSetEnabled(m.TryGetValue("id", out var sid) ? sid : null,
                                      m.TryGetValue("on", out var son) ? son : null);
                    break;
                case "plugin:state":
                    StorePluginState(m.TryGetValue("list", out var pl) ? pl : null);
                    break;
                // 未知 plugin:* 子类型：静默忽略（向前兼容）
            }
            return true;
        }

        /// <summary>把旁边桌宠页面产生的事件转给主 webview（U7 最小转发）。</summary>
        /// <param name="cpe">单个事件对象；非字典静默丢弃。</param>
        /// <returns>无。副作用：经 Js 调主页面 pluginInjectEvents([cpe])。</returns>
        internal void ForwardCompanionEvent(object cpe)
        {
            if (!(cpe is Dictionary<string, object>)) return;
            Js($"pluginInjectEvents({Store.Json.Serialize(new List<object> { cpe })})");
        }

        /// <summary>把设置页的启用/禁用开关转给主 webview（P03：设置页是独立窗口，够不到主页面 window 上的 pluginSetEnabled）。</summary>
        /// <param name="id">插件目录名（按规范 §3.1 白名单校验）。</param>
        /// <param name="on">目标状态（必须布尔）。</param>
        /// <returns>无。副作用：经 Js 调主页面 pluginSetEnabled(id,on)；非法载荷静默丢弃。</returns>
        internal void ForwardSetEnabled(object id, object on)
        {
            if (!(id is string s && PluginIdOk(s) && on is bool b)) return;   // id 白名单校验（复用 storage 同款正则）；on 必须布尔
            // 传参照现有 Js 桥写法：字符串经 Store.Json.Serialize 转义成带引号的 JSON 字面量，布尔直接内嵌 true/false
            Js($"pluginSetEnabled({Store.Json.Serialize(s)},{(b ? "true" : "false")})");
        }

        /// <summary>运行间快照镜像（P1-5）：存内存 + 推设置页 + 薄转发控制台。</summary>
        /// <param name="list">plugin:state 消息里的快照数组；非数组静默丢弃（Json.DeserializeObject 的数组是 List&lt;object&gt;）。</param>
        /// <returns>无。副作用：更新 pluginSnapshot；PushSettings 内部有窗口守卫（Pet.Settings.cs:192 → settings?.Push()）；dev?.Js 控制台没开时空转。</returns>
        void StorePluginState(object list)
        {
            var rows = list as List<object> ?? (list as object[])?.ToList();   // JavaScriptSerializer 的数组是 object[]
            if (rows == null) return;   // 非数组静默丢弃
            pluginSnapshot = rows;
            PushSettings();                              // 设置页开着才真正推（Pet.Settings.cs:192 → settings?.Push()）
            dev?.Js($"pluginDevPush({Store.Json.Serialize(new Dictionary<string, object> { ["type"] = "plugin:state", ["list"] = rows })})");
        }

        /// <summary>插件 id 合法性（只做路径安全校验）：规范 §3.1 的 [a-z0-9][a-z0-9-]{1,63}，天然排除路径穿越。</summary>
        static bool PluginIdOk(string id) => Regex.IsMatch(id, "^[a-z0-9][a-z0-9-]{1,63}$");

        /// <summary>storage 代办：读写 plugins\&lt;id&gt;\data.json（整文件 JSON，1MB 上限），经 pluginShellReply 回执。</summary>
        /// <param name="m">{reqId, op, plugin, key, value} 消息字典。</param>
        /// <returns>无。副作用：set/delete 原子写；写失败/超配额回 {ok:false,error}（契约）。</returns>
        void PluginStorage(Dictionary<string, object> m)
        {
            var reqId = m.TryGetValue("reqId", out var r) ? r : null;   // reqId 原样回传
            void Reply(Dictionary<string, object> result) =>
                Js($"pluginShellReply({Store.Json.Serialize(new Dictionary<string, object> { ["reqId"] = reqId, ["result"] = result })})");
            if (!(m.TryGetValue("op", out var ov) && ov is string op && (op == "get" || op == "set" || op == "delete" || op == "keys"))
                || !(m.TryGetValue("plugin", out var pv) && pv is string id && PluginIdOk(id)))
            { Reply(new Dictionary<string, object> { ["ok"] = false, ["error"] = "非法 op 或插件 id" }); return; }
            var file = Path.Combine(PluginsDir, id, "data.json");
            var store = new Dictionary<string, object>();
            if (File.Exists(file))
            {
                try { store = Store.Json.DeserializeObject(File.ReadAllText(file)) as Dictionary<string, object>; }
                catch { store = null; }
                // 损坏的整文件不静默重建（免得一笔 set 抹掉用户数据）：回错误
                if (store == null) { Reply(new Dictionary<string, object> { ["ok"] = false, ["error"] = "data.json 无法解析" }); return; }
            }
            var key = m.TryGetValue("key", out var kv) ? kv as string : null;
            if ((op == "get" || op == "set" || op == "delete") && key == null)
            { Reply(new Dictionary<string, object> { ["ok"] = false, ["error"] = "缺少 key" }); return; }
            switch (op)
            {
                case "get":
                    Reply(new Dictionary<string, object> { ["ok"] = true, ["value"] = store.TryGetValue(key, out var v) ? v : null });
                    return;
                case "keys":
                    Reply(new Dictionary<string, object> { ["ok"] = true, ["value"] = store.Keys.OrderBy(k => k, StringComparer.Ordinal).ToList() });
                    return;
                case "delete":
                    store.Remove(key);
                    break;
                case "set":
                    if (!m.TryGetValue("value", out var value))
                    { Reply(new Dictionary<string, object> { ["ok"] = false, ["error"] = "缺少 value" }); return; }
                    store[key] = value;   // value 可以是任意 JSON 值（含 null）
                    break;
            }
            // 写回：照 Store.WriteJson 的 tmp+Replace 原子写法；被占用抛 IOException → 回错误（契约：写失败回错误）
            try
            {
                var json = Store.Json.Serialize(store);
                if (Encoding.UTF8.GetByteCount(json) > 1_000_000)
                { Reply(new Dictionary<string, object> { ["ok"] = false, ["error"] = "超出 1MB 存储配额" }); return; }
                Directory.CreateDirectory(Path.GetDirectoryName(file));
                var tmp = file + ".tmp";
                File.WriteAllText(tmp, json);
                if (File.Exists(file)) File.Replace(tmp, file, null); else File.Move(tmp, file);
                Reply(new Dictionary<string, object> { ["ok"] = true });
            }
            catch (Exception e)
            { Reply(new Dictionary<string, object> { ["ok"] = false, ["error"] = "写入失败：" + e.Message }); }
        }
    }

    /// <summary>插件资源路径解析：https://crosspet.data/plugins/… → 数据目录\plugins 下的文件。
    /// 照 SpritePath 的风格：不依赖 WebView2，tests/windows/LogicTests 在 macOS 上也能测。
    /// 安全规矩照抄 SpritePath.SafeSegment；另拒 data.json（存储只走外壳代办，防跨插件直接读）。</summary>
    static class PluginPath
    {
        /// <summary>把 /plugins/&lt;段&gt;/… 解析成插件目录内的真实文件与 MIME。</summary>
        /// <param name="pluginsRoot">插件根目录（数据目录\plugins）。</param>
        /// <param name="absolutePath">请求 URL 的 AbsolutePath。</param>
        /// <param name="file">解析出的文件全路径。</param><param name="mime">对应 MIME。</param>
        /// <returns>是否放行；形状不对、段不合法、越界、data.json、未知扩展名一律 false。</returns>
        public static bool TryResolve(string pluginsRoot, string absolutePath, out string file, out string mime)
        {
            file = mime = null;
            var parts = (absolutePath ?? "").Split('/');
            if (parts.Length < 3 || parts[0] != "" || parts[1] != "plugins") return false;   // 只认 /plugins/… 形状
            var segs = parts.Skip(2).Select(Uri.UnescapeDataString).ToArray();
            if (segs.Length > 8 || segs.Any(s => !SafeSegment(s))) return false;   // 每段都按 Windows 文件名规矩查（防穿越）
            var name = segs[segs.Length - 1];
            if (name.Equals("data.json", StringComparison.OrdinalIgnoreCase)) return false;   // 存储只走代办：防跨插件读别人的数据
            mime = MimeFor(name);
            if (mime == null) return false;   // 白名单外的扩展名不给
            var root = Path.GetFullPath(pluginsRoot).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
            var full = Path.GetFullPath(Path.Combine(root, Path.Combine(segs)));
            if (!full.StartsWith(root, StringComparison.OrdinalIgnoreCase)) return false;   // 兜底：必须仍在插件根内
            file = full;
            return true;
        }

        // 一段目录名/文件名的安全规矩：照抄 SpritePath.SafeSegment（空/. /.. /分隔符/盘符冒号/控制字符/结尾点或空格 都不行）
        const string Bad = "/\\:*?\"<>|";
        static bool SafeSegment(string s)
        {
            if (string.IsNullOrWhiteSpace(s) || s == "." || s == ".." || s.EndsWith(".") || s.EndsWith(" ")) return false;
            foreach (var c in s) if (c < 32 || Bad.IndexOf(c) >= 0) return false;
            return s.IndexOfAny(Path.GetInvalidFileNameChars()) < 0;
        }

        /// <summary>扩展名 → MIME 白名单（ESM 必须是 text/javascript，否则模块加载被拒）。</summary>
        static string MimeFor(string name)
        {
            switch (Path.GetExtension(name).ToLowerInvariant())
            {
                case ".html": return "text/html; charset=utf-8";
                case ".js": case ".mjs": return "text/javascript; charset=utf-8";
                case ".json": return "application/json; charset=utf-8";
                case ".css": return "text/css; charset=utf-8";
                case ".webp": return "image/webp";
                case ".png": return "image/png";
                case ".jpg": case ".jpeg": return "image/jpeg";
                case ".gif": return "image/gif";
                case ".svg": return "image/svg+xml";
                case ".ico": return "image/x-icon";
                case ".woff2": return "font/woff2";
                case ".mp3": return "audio/mpeg";
                case ".ogg": return "audio/ogg";
                case ".wav": return "audio/wav";
                case ".txt": case ".md": return "text/plain; charset=utf-8";
                default: return null;
            }
        }
    }
}