using System;
using System.IO;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using CrossPet;

static class Program
{
    static int fails;
    static void Check(string name, bool ok) { Console.WriteLine((ok ? "PASS " : "FAIL ") + name); if (!ok) fails++; }

    // 商店版 AI 写的状态被系统转进它的私有目录：抄回真目录
    /// <summary>插件备份：没有和读不到要分开说，不然网页会拿旧的盖掉它</summary>
    static void PluginStateTests()
    {
        var dir = Path.Combine(Path.GetTempPath(), "crosspet-plugin-state-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(dir);
        try
        {
            var file = Path.Combine(dir, "plugins-state.json");
            Check("插件备份：没有文件不算读失败", PluginState.Read(file, out var failed) == null && !failed);
            Check("插件备份：数据目录还没有也不算读失败", PluginState.Read(Path.Combine(dir, "x", "y.json"), out failed) == null && !failed);
            var text = "{\"v\":1,\"n\":\"台词 🐳 2026-12-22T00:00:00Z /Date(1)/\"}";
            PluginState.Write(file, "old");
            PluginState.Write(file, text);
            Check("插件备份：盖着写、原样读回", PluginState.Read(file, out failed) == text && !failed && !File.Exists(file + ".tmp"));
            using (new FileStream(file, FileMode.Open, FileAccess.ReadWrite, FileShare.None))
                Check("插件备份：被占着时说读不到", PluginState.Read(file, out failed) == null && failed);
            File.WriteAllText(file, "abc");
            Check("插件信任：摘要是小写 SHA-256", PluginState.Hash(file) == "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
            File.WriteAllText(file, text);
            Check("插件备份：放开后又能读", PluginState.Read(file, out failed) == text && !failed);
        }
        finally { Directory.Delete(dir, true); }
    }

    static void PackagedStateTests()
    {
        var local = Path.Combine(Path.GetTempPath(), "crosspet-packaged-" + Guid.NewGuid().ToString("N"));
        var real = Path.Combine(local, "CrossPet", "state");
        var priv = Path.Combine(local, "Packages", "Claude_abc", "LocalCache", "Local", "CrossPet", "state");
        try
        {
            Directory.CreateDirectory(real); Directory.CreateDirectory(Path.Combine(local, "Packages", "Other_x"));
            var log = new List<string>();
            var s = new PackagedState(local, real, log.Add);
            s.Scan();
            Check("商店版状态：没有私有目录时不动", s.Sync() == 0 && log.Count == 0);
            Directory.CreateDirectory(priv);
            var t0 = DateTime.UtcNow.AddMinutes(-5);
            void Put(string dir, string name, string text, int sec) { var f = Path.Combine(dir, name); File.WriteAllText(f, text); File.SetLastWriteTimeUtc(f, t0.AddSeconds(sec)); }
            string Real(string name) { var f = Path.Combine(real, name); return File.Exists(f) ? File.ReadAllText(f) : null; }
            Put(priv, "claude-state.json", "a", 10); Put(priv, "seen-claude-mod", "1", 10); Put(priv, "pet.pid", "9", 10);
            Put(priv, "gpt-state.json", "old", 10); Put(real, "gpt-state.json", "new", 20);
            s.Scan(); s.Scan();
            Check("商店版状态：新文件抄回来，时间不变", s.Sync() == 2 && Real("claude-state.json") == "a" && Real("seen-claude-mod") == "1"
                && Math.Abs((File.GetLastWriteTimeUtc(Path.Combine(real, "claude-state.json")) - t0.AddSeconds(10)).TotalSeconds) < 1);
            Check("商店版状态：真目录更新的不覆盖，pet.pid 不抄", Real("gpt-state.json") == "new" && Real("pet.pid") == null);
            Check("商店版状态：没变就不重抄，日志只记一次", s.Sync() == 0 && log.Count == 1);
            Put(priv, "claude-state.json", "b", 30);
            Check("商店版状态：变了就再抄", s.Sync() == 1 && Real("claude-state.json") == "b");
            Put(priv, "claude-state.json", "c", 40);
            var now = DateTime.UtcNow; s.Tick(now);
            for (int i = 0; i < 100 && Real("claude-state.json") != "c"; i++) System.Threading.Thread.Sleep(20);
            Check("商店版状态：轮询时在后台抄", Real("claude-state.json") == "c");
        }
        finally { try { Directory.Delete(local, true); } catch { } }
    }

    static void UiLagTests()
    {
        var l = new UiLag();
        for (long t = 0; t < 3000; t += 30) l.Beat(t);
        Check("界面卡顿：正常走不算", l.Describe(3000) == "最近 10 分钟没卡过");
        l.Beat(3500); l.Beat(3530); l.Beat(4530);
        Check("界面卡顿：记次数、最久、最近", l.Describe(6530) == "最近 10 分钟卡了 2 次，最久 1000 毫秒，最近一次 2 秒前（1000 毫秒）");
        l.Beat(4530 + 3_600_000);
        Check("界面卡顿：睡眠醒来不算，十分钟前的不留", l.Describe(4530 + 3_600_000) == "最近 10 分钟没卡过");
        l.Reset(); l.Beat(9_000_000);
        Check("界面卡顿：停过再开不算", l.Describe(9_000_000) == "最近 10 分钟没卡过");
        for (int i = 1; i <= 60; i++) l.Beat(9_000_000 + i * 300);
        Check("界面卡顿：最多记 50 次", l.Describe(9_018_000).Contains("50 次以上"));
    }

    static int Main()
    {
        ResourceSyncTests.Run(Check);
        DataFolderTests.Run(Check);
        var apps = new Dictionary<string, object> {
            ["claude.exe"] = "claude", ["cursor.exe"] = "cursor", ["codex.exe"] = "gpt",
            ["ChatGPT.exe"] = "gpt", ["disabled.exe"] = "", ["my-browser.exe"] = "browser",
            ["antigravity ide.exe"] = "gemini", ["zcode.exe"] = "zcode", ["qoder.exe"] = "qoder", ["tongyi.exe"] = "qwen"
        };
        List<string> Apps(string pet, string client) => DesktopApps.Candidates(pet, client, apps);
        Check("Claude 模型在 Cursor 里时打开 Cursor", Apps("claude", "cursor").SequenceEqual(new[] { "cursor.exe" }));
        foreach (var sample in File.ReadAllLines(Path.Combine(AppContext.BaseDirectory, "../../../../../fixtures/system-language.txt")))
        {
            if (sample.Length == 0 || sample[0] == '#') continue;
            var p = sample.Split(' ');
            Check("跟随系统：" + p[0] + " → " + p[1], LangRule.ForSystem(p[0]) == p[1]);
        }
        Check("跟随系统：读不到语言用简体", LangRule.ForSystem("") == "zh-Hans" && LangRule.ForSystem(null) == "zh-Hans");
        Check("独立 Claude 桌面端", Apps("claude", "claude-desktop").SequenceEqual(new[] { "claude.exe" }));
        Check("CLI 或未知客户端不跳到同模型的桌面程序", Apps("claude", "claude-cli").Count == 0 && Apps("claude", "unknown").Count == 0);
        Check("无客户端时认用户对照表", Apps("browser", null).SequenceEqual(new[] { "my-browser.exe" }) && Apps("absent", null).Count == 0);
        Check("GLM 没有自己的桌面程序，开 ZCode", Apps("glm", null).SequenceEqual(new[] { "zcode.exe" }));
        Check("GLM 在别的客户端干活时不误开 ZCode", Apps("glm", "claude-cli").Count == 0 && Apps("glm", "cursor").SequenceEqual(new[] { "cursor.exe" }));
        Check("自己的桌面程序排在默认宿主前面", Apps("qwen", null).SequenceEqual(new[] { "tongyi.exe", "qoder.exe" }));
        Check("程序别名和新版 ChatGPT 优先级", Apps("claude", "antigravity").Single() == "antigravity ide.exe"
            && Apps("gpt", "codex").SequenceEqual(new[] { "chatgpt.exe", "codex.exe" }));
        var browser = Apps("browser", null);
        var bundled = JsonDocument.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "../../../../../../app/windows/apps.json"))).RootElement
            .EnumerateObject().ToDictionary(p => p.Name, p => (object)p.Value.GetString());
        Check("双击 Kimi 打开 Kimi Code 桌面版", DesktopApps.Candidates("kimi", null, bundled).SequenceEqual(new[] { "kimi code.exe" })
            && DesktopApps.Candidates("kimi", "kimi", bundled).SequenceEqual(new[] { "kimi code.exe" }));
        // 国内版 5.13 的窗口属于 WorkBuddy-app.exe，WorkBuddy.exe 只是启动器（2026-12-28 真机）：两个都要认
        Check("WorkBuddy：启动器和真正的窗口都认得，混元闲着时点她能打开它", new[] { "workbuddy.exe", "workbuddy-app.exe" }.All(x => bundled.TryGetValue(x, out var h) && (string)h == "workbuddy"
            && RunningClient.Of(x, "workbuddy", true) == "workbuddy" && DesktopApps.Candidates("hunyuan", null, bundled).Contains(x)));
        PluginStateTests();
        PackagedStateTests();
        UiLagTests();
        Check("传统快捷方式匹配可执行文件", DesktopApps.MatchRank(browser, "Browser", "my-browser.exe", "", "Vendor.Browser") == 0);
        Check("过滤同程序的其他配置快捷方式", DesktopApps.MatchRank(browser, "Profile 2", "my-browser.exe", "--profile=2", "Vendor.Profile2") == int.MaxValue);
        Check("打包应用精确匹配显示名", DesktopApps.MatchRank(Apps("gpt", "codex"), "ChatGPT", null, null, "Vendor!App") == 0
            && DesktopApps.MatchRank(Apps("gpt", "codex"), "ChatGPT Classic", null, null, "Vendor!Classic") == int.MaxValue);
        var aiExes = new HashSet<string>(bundled.Keys, StringComparer.OrdinalIgnoreCase);
        var aiNames = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "ChatGPT Classic", "Ollama", "OpenCode", "OpenCode Desktop" };
        Check("设置中只提供 AI 应用，兼容中文标签、启动器和商店应用",
            DesktopApps.IsAITarget("编程助手", "QODER.EXE", aiExes, aiNames)
            && DesktopApps.IsAITarget("Claude", "claude.exe", aiExes, aiNames)
            && DesktopApps.IsAITarget("ChatGPT Classic", "", aiExes, aiNames)
            && !DesktopApps.IsAITarget("Mail", "mail.exe", aiExes, aiNames)
            && !DesktopApps.IsAITarget("Claude Code URL Handler", "handler.exe", aiExes, aiNames));
        Check("OpenCode 非英文标题、商店版和同名辅助工具",
            DesktopApps.IsAITarget("编程", "OpenCode.exe", aiExes, aiNames)
            && DesktopApps.IsAITarget("OpenCode Desktop", "", aiExes, aiNames)
            && !DesktopApps.IsAITarget("OpenCode Helper", "opencode-helper.exe", aiExes, aiNames));
        Check("手选仅接受本地 exe，不把路径当作命令行",
            DesktopApps.LocalExecutable(@"D:\AI Tools\OpenCode.EXE") && DesktopApps.LocalExecutable(@"C:\工具\Qoder.exe")
            && !DesktopApps.LocalExecutable(@"\\server\share\Qoder.exe") && !DesktopApps.LocalExecutable(@"C:\CrossPet.exe")
            && !DesktopApps.LocalExecutable(@"C:\Qoder.exe --flag") && !DesktopApps.LocalExecutable(@"C:\start.cmd")
            && !DesktopApps.LocalExecutable("opencode.exe") && !DesktopApps.LocalExecutable(null));
        Check("调整设置时临时置顶，退出预览恢复普通层级",
            ZOrderRule.Top("normal", false, false, true) && ZOrderRule.Top("ai", false, false, true)
            && !ZOrderRule.Top("ai", false, false, false));
        Check("自选应用：普通程序记下可执行文件", DesktopApps.Listable("Zed", @"C:\Apps\Zed.exe", "", "Zed.App", out var exe) && exe == "zed.exe");
        Check("自选应用：带参数的快捷方式列出来，但不认窗口", DesktopApps.Listable("Gmail", @"C:\chrome_proxy.exe", "--app-id=x", "Chrome.x", out exe) && exe == "");
        Check("自选应用：商店应用列出来", DesktopApps.Listable("Claude", null, null, "Claude_x!App", out exe) && exe == "claude.exe");
        Check("自选应用：网址、文档、卸载程序、没有 id 的不列", !DesktopApps.Listable("官网", "https://a.b", "", "x", out _) && !DesktopApps.Listable("说明", @"C:\readme.txt", "", "x", out _)
            && !DesktopApps.Listable("Uninstall Zed", @"C:\unins.exe", "", "x", out _) && !DesktopApps.Listable("卸载微信", @"C:\u.exe", "", "x", out _) && !DesktopApps.Listable("Zed", @"C:\z.exe", "", null, out _));
        var root = Path.Combine(Path.GetTempPath(), "crosspet-sprite-test", "characters");
        string file, mime;

        Check("普通立绘", SpritePath.TryResolve(root, "/characters/claude/idle.webp", out file, out mime)
            && file == Path.GetFullPath(Path.Combine(root, "claude", "idle.webp")) && mime == "image/webp");
        Check("png", SpritePath.TryResolve(root, "/characters/gpt/edge_left.png", out file, out mime) && mime == "image/png");
        Check("扩展名大写", SpritePath.TryResolve(root, "/characters/gpt/IDLE.WEBP", out file, out mime) && mime == "image/webp");
        Check("中文角色名（网址编码）", SpritePath.TryResolve(root, "/characters/%E5%8F%AF%E8%90%9D/idle.webp", out file, out mime)
            && file == Path.GetFullPath(Path.Combine(root, "可萝", "idle.webp")));
        Check("文件名里有空格（%20）", SpritePath.TryResolve(root, "/characters/my%20pet/idle%201.webp", out file, out mime));

        Check("角色目录是 ..", !SpritePath.TryResolve(root, "/characters/%2E%2E/settings.webp", out file, out mime));
        Check("文件名里编码的斜杠", !SpritePath.TryResolve(root, "/characters/claude/..%2F..%2Fsettings.webp", out file, out mime));
        Check("文件名里编码的反斜杠", !SpritePath.TryResolve(root, "/characters/claude/..%5C..%5Cx.webp", out file, out mime));
        Check("盘符冒号", !SpritePath.TryResolve(root, "/characters/claude/C%3Ax.webp", out file, out mime));
        Check("character.json 不给", !SpritePath.TryResolve(root, "/characters/gpt/character.json", out file, out mime));
        Check("数据目录里别的文件不给", !SpritePath.TryResolve(root, "/settings.json", out file, out mime));
        Check("多一层目录不给", !SpritePath.TryResolve(root, "/characters/a/b/c.webp", out file, out mime));
        Check("空的文件名", !SpritePath.TryResolve(root, "/characters/claude/", out file, out mime));
        Check("结尾是点", !SpritePath.TryResolve(root, "/characters/claude./idle.webp", out file, out mime));
        Check("控制字符", !SpritePath.TryResolve(root, "/characters/claude/a%00.webp", out file, out mime));
        var plugins = Path.Combine(Path.GetTempPath(), "crosspet-sprite-test", "plugins");
        var script = new Uri("https://crosspet.data" + SpritePath.PluginUrlPath("my plugin") + "?v=123-45");
        Check("插件脚本带版本号", SpritePath.TryResolvePlugin(plugins, script.AbsolutePath, out file, out mime)
            && file == Path.GetFullPath(Path.Combine(plugins, "my plugin", "plugin.js")) && mime == "text/javascript");
        Check("插件目录是 ..", !SpritePath.TryResolvePlugin(plugins, "/plugins/%2E%2E/plugin.js", out file, out mime));
        Check("插件里别的文件不给", !SpritePath.TryResolvePlugin(plugins, "/plugins/a/config.json", out file, out mime));
        Check("插件多一层目录不给", !SpritePath.TryResolvePlugin(plugins, "/plugins/a/b/plugin.js", out file, out mime));
        Check("插件编码的斜杠", !SpritePath.TryResolvePlugin(plugins, "/plugins/..%2F..%2Fx/plugin.js", out file, out mime));
        Check("立绘路径不当插件", !SpritePath.TryResolvePlugin(plugins, "/characters/claude/plugin.js", out file, out mime));
        Check("插件路径不当立绘", !SpritePath.TryResolve(root, "/plugins/a/plugin.js", out file, out mime));
        Check("插件资源", SpritePath.TryResolvePlugin(plugins, "/plugins/demo/assets/icon.png", out file, out mime) && mime == "image/png");
        Check("资源不能越界", !SpritePath.TryResolvePlugin(plugins, "/plugins/demo/assets/..%2Fsecret.png", out file, out mime));
        Check("资源不加载脚本", !SpritePath.TryResolvePlugin(plugins, "/plugins/demo/assets/other.js", out file, out mime));

        // 卡册的卡图：https://crosspet.data/cards/<弹>/(img|thumb)/<名>.webp → 数据目录 cards/ 里的文件
        var dataRoot = Path.Combine(Path.GetTempPath(), "crosspet-card-test");
        Check("卡册大图", CardPath.TryResolve(dataRoot, "/cards/CP-01/img/cba339d96ce8.webp", out file, out mime)
            && mime == "image/webp" && file == Path.GetFullPath(Path.Combine(dataRoot, "cards", "CP-01", "img", "cba339d96ce8.webp")));
        Check("卡册小图", CardPath.TryResolve(dataRoot, "/cards/CP-01/thumb/cba339d96ce8.webp", out file, out mime));
        Check("卡册：弹号是 ..", !CardPath.TryResolve(dataRoot, "/cards/%2E%2E/img/x.webp", out file, out mime));
        Check("卡册：编码的斜杠", !CardPath.TryResolve(dataRoot, "/cards/CP-01/img/..%2F..%2Fx.webp", out file, out mime));
        Check("卡册：cards.json 不给", !CardPath.TryResolve(dataRoot, "/cards/CP-01/cards.json", out file, out mime));
        Check("卡册：不是 webp 不给", !CardPath.TryResolve(dataRoot, "/cards/CP-01/img/a.png", out file, out mime));
        Check("卡册：img、thumb 以外的目录不给", !CardPath.TryResolve(dataRoot, "/cards/CP-01/other/a.webp", out file, out mime));
        Check("卡册：段数不对", !CardPath.TryResolve(dataRoot, "/cards/CP-01/img/a/b.webp", out file, out mime)
            && !CardPath.TryResolve(dataRoot, "/cards/a.webp", out file, out mime));

        // 藏起来时鼠标穿透（WS_EX_TRANSPARENT = 0x20）：只动这一位，别的样式原样保留
        const int layered = 0x80000, noActivate = 0x08000000, toolWindow = 0x80, transparent = 0x20;
        int ex = layered | noActivate | toolWindow;
        Check("藏起来：加上鼠标穿透", ConcealStyle.ClickThrough(ex, true) == (ex | transparent));
        Check("叫回来：去掉鼠标穿透", ConcealStyle.ClickThrough(ex | transparent, false) == ex);
        Check("重复藏不会出错", ConcealStyle.ClickThrough(ConcealStyle.ClickThrough(ex, true), true) == (ex | transparent));
        Check("没藏时叫回来不变", ConcealStyle.ClickThrough(ex, false) == ex);

        // Gemini（Antigravity）额度排版，样本和 macOS 的 tests/antigravity_quota_probe.sh 共用
        string Agy(string name)
        {
            var path = Path.Combine(AppContext.BaseDirectory, "../../../../../fixtures/antigravity", name + ".json");
            var q = AntigravityQuota.Parse(Js(JsonDocument.Parse(File.ReadAllText(path)).RootElement));
            return q == null ? "null" : q["text"] + " | low=" + q["low"];
        }
        string AgyBars(string name)
        {
            var path = Path.Combine(AppContext.BaseDirectory, "../../../../../fixtures/antigravity", name + ".json");
            var q = AntigravityQuota.Parse(Js(JsonDocument.Parse(File.ReadAllText(path)).RootElement));
            return q == null || !q.ContainsKey("bars") ? "null" : JsonSerializer.Serialize(q["bars"], new JsonSerializerOptions { Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping });
        }
        var a1 = Agy("ultra-only-model");
        Check("Gemini：不可用的模型不算进额度（" + a1 + "）", a1.StartsWith("Gemini 剩余 100%") && a1.Contains(" ｜ Claude/GPT 剩余 100% |") && a1.EndsWith("low=False"));
        var a2 = Agy("gemini-used-up");
        Check("Gemini：真用完了还是 0%（" + a2 + "）", a2.StartsWith("Gemini 剩余 0%") && a2.Contains(" ｜ Claude/GPT 剩余 100% |") && a2.EndsWith("low=True"));
        var a3 = Agy("two-pools-with-unavailable");
        Check("Gemini：两个池 + 不可用模型（" + a3 + "）", a3.StartsWith("Gemini 剩余 52%") && a3.Contains(" ｜ Claude/GPT 剩余 99% |") && !a3.Contains(" 0%") && a3.EndsWith("low=False"));

        var s1 = Agy("summary-live");
        Check("Gemini 汇总：两组各一行，98%（" + s1 + "）", s1.StartsWith("Gemini 剩余 100%") && s1.Contains(" ｜ Claude/GPT 剩余 98% · ") && s1.EndsWith("low=False"));
        var s2 = Agy("summary-gemini-used-up");
        Check("Gemini 汇总：比例被省略算 0%（" + s2 + "）", s2.StartsWith("Gemini 剩余 0%") && s2.EndsWith("low=True"));
        var s3 = Agy("summary-two-windows");
        Check("Gemini 汇总：一组两个窗口只留剩余最少的（" + s3 + "）", s3.StartsWith("Gemini 今日 剩余 40%") && !s3.Contains("本周") && s3.Contains(" ｜ Claude/GPT 剩余 98% · "));
        var s4 = Agy("summary-multi-pool");
        Check("Gemini 汇总：独立额度池保留名字，每组一行（" + s4 + "）", s4.StartsWith("Gemini 本周 剩余 99% · ") && s4.Contains(" ｜ Gemini 4 Argon 剩余 46%") && s4.Split('｜').Length == 3 && !s4.Contains("Five Hour"));
        var s5 = Agy("summary-5h-tightest");
        Check("Gemini 汇总：5h 最紧时写成「5小时」（" + s5 + "）", s5.StartsWith("Gemini 5小时 剩余 30%") && !s5.Contains("本周") && s5.Contains(" ｜ Claude/GPT 剩余 100% · "));
        var s6 = Agy("summary-tie-5h-first"); var s7 = Agy("summary-tie-weekly-first");
        Check("Gemini 汇总：两窗口一样紧，显示 5小时 和重置时间，不看接口顺序（" + s6 + "）", s6.StartsWith("Gemini 5小时 剩余 50% · ") && s7.StartsWith("Gemini 5小时 剩余 50% · "));
        var s8 = Agy("summary-weekly-low");
        Check("Gemini 汇总：周额度 ≤10% 不被 5h 盖住（" + s8 + "）", s8.StartsWith("Gemini 本周 剩余 5% · ") && s8.EndsWith("low=True"));
        var s9 = Agy("summary-all-50");
        Check("Gemini 汇总：每一行都带重置时间（" + s9 + "）", s9.Split(new[] { " ｜ " }, StringSplitOptions.None).Length == 3 && s9.Split(new[] { " ｜ " }, StringSplitOptions.None).All(seg => seg.Contains(" 重置")));
        var g1 = AgyBars("summary-multi-pool");
        Check("Gemini bars：每个窗口一项，池名 + 窗口名，同一个池挨着排（" + g1 + "）",
            g1.IndexOf("\"label\":\"Gemini 5小时\"") < g1.IndexOf("\"label\":\"Gemini 本周\"") && g1.IndexOf("\"label\":\"Gemini 本周\"") < g1.IndexOf("\"label\":\"Argon 本周\"")
            && g1.IndexOf("\"label\":\"Argon 本周\"") < g1.IndexOf("\"label\":\"Claude/GPT 5小时\"") && g1.Contains("\"group\":\"Argon\"") && g1.Split(new[] { "\"label\"" }, StringSplitOptions.None).Length == 6 && g1.Contains("\"reset\":17"));
        var g2 = AgyBars("summary-no-reset");
        Check("Gemini bars：没有重置时间就不写 reset（" + g2 + "）", g2 == "[{\"label\":\"Gemini 本周\",\"left\":0.7,\"group\":\"Gemini\"}]");
        Check("Gemini bars：旧接口（用户状态）没有 bars", AgyBars("two-pools-with-unavailable") == "null");
        Check("Gemini 汇总：空的不显示", Agy("summary-empty") == "null");
        var cliText = Agy("cli-usage");
        var cliBars = AgyBars("cli-usage");
        Check("Gemini CLI：command.data.groups 可解析且忽略 1970 重置时间（" + cliText + "）",
            cliText.StartsWith("Gemini 5小时 剩余 70%") && cliText.Contains("Claude/GPT 本周 剩余 50%")
            && !cliBars.Contains("\"reset\":0") && !cliBars.Contains("1970"));
        Check("Gemini CLI：从含日志输出中提取最后一行 JSON",
            AntigravityQuota.ExtractJsonLine("I1207 log\n{\"status\":\"SUCCESS\"}\n") == "{\"status\":\"SUCCESS\"}"
            && AntigravityQuota.ExtractJsonLine("not json") == null);
        Check("Gemini CLI：冷却节流（now / turnEnd / tick）",
            AntigravityQuota.CliDue("now", 0, null)
            && AntigravityQuota.CliDue("turnEnd", 25, null) && !AntigravityQuota.CliDue("turnEnd", 10, null)
            && AntigravityQuota.CliDue("tick", 120, 30) && !AntigravityQuota.CliDue("tick", 60, 30)
            && !AntigravityQuota.CliDue("tick", 200, null) && AntigravityQuota.CliDue("tick", 300, null));
        {   // #95：查额度时 agy 会顺带起一个检查更新的进程，Windows 上闪黑框；只对 CrossPet 起的那次关掉
            var psi = new System.Diagnostics.ProcessStartInfo("agy.exe", "usage --json");
            AntigravityQuota.QuietCli(psi);
            var wsl = AntigravityQuota.WslCliArgs("Ubuntu", "/home/u/.local/bin/agy");
            Check("Gemini CLI：查额度时关掉 agy 的自动更新检查（本机、WSL 都关，#95）",
                psi.EnvironmentVariables["AGY_CLI_DISABLE_AUTO_UPDATE"] == "true"
                && wsl == "-d Ubuntu -e bash -lic \"AGY_CLI_DISABLE_AUTO_UPDATE=true exec '/home/u/.local/bin/agy' usage --json\"");
        }
        object DeserializeJson(string s) => Js(JsonDocument.Parse(s).RootElement);
        var obj1 = AntigravityQuota.ExtractJsonObject("{warning}\n{\"status\":\"SUCCESS\"}\n", DeserializeJson);
        var obj2 = AntigravityQuota.ExtractJsonObject("I1207 init...\n{\n  \"status\": \"SUCCESS\",\n  \"x\": 1\n}\n", DeserializeJson);
        var obj3 = AntigravityQuota.ExtractJsonObject("not json", DeserializeJson);
        Check("Gemini CLI：ExtractJsonObject 容错（首行假大括号 + 末行 JSON / 前置日志 + 多行 JSON / 非法文本）",
            obj1 != null && obj1["status"] as string == "SUCCESS"
            && obj2 != null && obj2["status"] as string == "SUCCESS"
            && obj3 == null);
        var deskExe = Path.Combine("C:", "Antigravity", "agy.exe");
        var deskBinCmd = Path.Combine("C:", "Antigravity", "bin", "agy.cmd");
        var cliExe = Path.Combine("C:", "Users", "u", "AppData", "Local", "agy", "bin", "agy.exe");
        var deskMarkers = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { Path.Combine("C:", "Antigravity", "resources.pak") };
        Check("Gemini CLI：LooksLikeCliPath 拦截同级及 bin/../ 桌面版并放行独立 CLI",
            !AntigravityQuota.LooksLikeCliPath(deskExe, p => deskMarkers.Contains(p))
            && !AntigravityQuota.LooksLikeCliPath(deskBinCmd, p => deskMarkers.Contains(p))
            && AntigravityQuota.LooksLikeCliPath(cliExe, p => deskMarkers.Contains(p)));
        AntigravityQuota.MarkProbeStart(4242);
        var duringProbe = AntigravityQuota.IsProbeProcess(4242, "agy.exe", false)
            && AntigravityQuota.IsProbeProcess(9999, "agy.exe", false)
            && !AntigravityQuota.IsProbeProcess(9999, "agy.exe", true)
            && !AntigravityQuota.IsProbeProcess(9999, "codex.exe", false);
        AntigravityQuota.MarkProbeEnd(4242);
        var afterProbe = AntigravityQuota.IsProbeProcess(4242, "agy.exe", false)
            || AntigravityQuota.IsProbeProcess(9999, "agy.exe", false);
        Check("Gemini CLI：IsProbeProcess 精准识别探针进程且不误伤桌面版", duringProbe && !afterProbe);

        // 网页大小核对（只记日志不修正）：量两次、两次一致且和画布差 2% 以上才算对不上——拖滑块时网页还没排完，量到的是半路的数
        var secondary = ZoomCheck.ScaleForDpi(96, 144);
        Check("副屏 100% 优先于所有者窗口 150%", secondary == 1 && Math.Round(260 * 1.3 * secondary) == 338 && Math.Round(362 * 1.3 * secondary) == 471);
        Check("归位到 150% 主屏，读取失败依次回退", ZoomCheck.ScaleForDpi(144, 96) == 1.5 && ZoomCheck.ScaleForDpi(0, 120) == 1.25 && ZoomCheck.ScaleForDpi(0, 0) == 1);
        var screenChange = new ZoomCheck.MonitorChange();
        Check("普通拖动不改尺寸", !screenChange.ShouldResize(0x0231) && !screenChange.ShouldResize(0x0232));
        Check("跨屏时和松手时各校正一次", !screenChange.ShouldResize(0x0231) && screenChange.ShouldResize(0x02E0) && screenChange.ShouldResize(0x0232) && !screenChange.ShouldResize(0x0232));
        Check("系统缩放变化不影响下次拖动", screenChange.ShouldResize(0x02E0) && !screenChange.ShouldResize(0x0231) && !screenChange.ShouldResize(0x0232));
        Check("网页大小：对得上不记", !ZoomCheck.Off(260, 362, 260, 362, 260, 362));
        Check("网页大小：差 1% 以内不记（取整误差）", !ZoomCheck.Off(260, 362, 258.5, 360, 258.5, 360));
        Check("网页大小：两次都偏小且一致才记", ZoomCheck.Off(260, 362, 208, 289.6, 208, 289.6));
        Check("网页大小：两次量的不一样（还在变）不记", !ZoomCheck.Off(488, 477, 594, 531, 415, 408));
        Check("网页大小：量到的数不对劲（0 或负）不记", !ZoomCheck.Off(260, 362, 0, 0, 0, 0));
        // 系统缩放被算了两遍（反馈：125%、WebView2 155，网页 224×298 应为 280×372）：按偏差把网页缩放调回来；别的偏差不动
        bool Near(double? v, double want) => v.HasValue && Math.Abs(v.Value - want) < 0.005;
        Check("缩放修正：偏差正好是系统缩放 → 修正 0.8", Near(ZoomCheck.Fix(280, 372, 224, 298, 1.25, 1), 0.8));
        Check("缩放修正：150% 时偏差 1/1.5 → 修正 0.667", Near(ZoomCheck.Fix(280, 372, 186.7, 248, 1.5, 1), 0.667));
        Check("缩放修正：对得上不修", ZoomCheck.Fix(280, 372, 280, 372, 1.25, 1) == null);
        Check("缩放修正：宽高偏得不一样（拖滑块半路）不修", ZoomCheck.Fix(488, 477, 594, 531, 1.25, 1) == null);
        Check("缩放修正：100% 时偏小 0.8 不像算两遍，不修", ZoomCheck.Fix(280, 372, 224, 298, 1.0, 1) == null);
        Check("缩放修正：修过以后又好了（偏大回去）→ 撤销成 1", Near(ZoomCheck.Fix(280, 372, 350, 465, 1.25, 0.8), 1));
        Check("缩放修正：量到的数不对劲不修", ZoomCheck.Fix(280, 372, 0, 0, 1.25, 1) == null);
        // 10-29 反馈：系统缩放 100%，网页始终是应有的 2/3——WebView2 把 Windows「文本大小 150%」也算进了缩放
        Check("文本大小：100% 缩放、文本 150%、网页 2/3 → 修正 0.667", Near(ZoomCheck.Fix(260, 362, 174, 242, 1.0, 1, 1.5), 0.667));
        Check("文本大小：人物 160% 时也一样（173×241）", Near(ZoomCheck.Fix(260, 362, 173, 241, 1.0, 1, 1.5), 0.667));
        Check("文本大小：读不到（100%）时照旧不修", ZoomCheck.Fix(260, 362, 174, 242, 1.0, 1) == null);
        Check("文本大小：文本 125% 对不上 2/3 不修", ZoomCheck.Fix(260, 362, 174, 242, 1.0, 1, 1.25) == null);
        Check("文本大小：125% 缩放 × 文本 120% → 修正 1/1.5", Near(ZoomCheck.Fix(300, 300, 200, 200, 1.25, 1, 1.2), 0.667));
        Check("文本大小：修过以后对上了不再改", ZoomCheck.Fix(260, 362, 260, 362, 1.0, 0.667, 1.5) == null);
        // #28：换缩放后网页区域还停在旧缩放的像素上（虚拟显示器 + 混合显卡）：偏差正好是「旧缩放 ÷ 新缩放」
        Check("旧缩放：150%→200% 网页 195×271（应为 260×362）认得出", ZoomCheck.StuckAtOldDpi(260, 362, 195, 271, 1.5, 2.0));
        Check("旧缩放：200%→150% 网页 346×483 认得出", ZoomCheck.StuckAtOldDpi(260, 362, 346, 483, 2.0, 1.5));
        Check("旧缩放：对齐好了不算", !ZoomCheck.StuckAtOldDpi(260, 362, 260, 362, 1.5, 2.0));
        Check("旧缩放：偏差不是这个比例不算", !ZoomCheck.StuckAtOldDpi(260, 362, 208, 289.6, 1.5, 2.0));
        Check("旧缩放：宽高偏得不一样不算", !ZoomCheck.StuckAtOldDpi(260, 362, 195, 300, 1.5, 2.0));
        Check("旧缩放：缩放没变不算", !ZoomCheck.StuckAtOldDpi(260, 362, 260, 362, 1.5, 1.5));
        Check("旧缩放：这两个比例老的「算两遍」修正认不出（1.3.8-beta.1 实测没触发）", ZoomCheck.Fix(260, 362, 195, 271, 2.0, 1) == null && ZoomCheck.Fix(260, 362, 346, 483, 1.5, 1) == null);

        // 主线程必须是 STA：WPF 和 WebView2 都要求。1.3.7-test 里 [STAThread] 被新加的 InstallComplete 隔开、落到了它头上，
        // Main 变成 MTA，WebView2 一初始化就报 RPC_E_CHANGED_MODE（「无法在设置线程模式后对其加以更改」），桌宠打不开
        string FindUp(string rel) { for (var d = new DirectoryInfo(AppContext.BaseDirectory); d != null; d = d.Parent) { var f = Path.Combine(d.FullName, rel); if (File.Exists(f)) return f; } return null; }
        var programCs = FindUp(Path.Combine("app", "windows", "src", "Program.cs"));
        Check("启动：找得到 Program.cs", programCs != null);
        if (programCs != null)
            Check("启动：[STAThread] 紧挨着 static void Main", System.Text.RegularExpressions.Regex.IsMatch(File.ReadAllText(programCs), @"\[STAThread\]\s*static\s+void\s+Main\s*\("));

        // 安装是否完整（#24：一键更新删到一半，characters、integrations 没了，之后每次启动都崩）
        var icRoot = Path.Combine(Path.GetTempPath(), "crosspet-installcheck-" + Guid.NewGuid().ToString("N"));
        string Make(string dir, params string[] parts) { Directory.CreateDirectory(dir); foreach (var x in parts) Directory.CreateDirectory(Path.Combine(dir, x)); return dir; }
        var full = Make(Path.Combine(icRoot, "full"), "characters", "web", "integrations", "tools", "python");
        Check("安装检查：齐全的不缺", InstallCheck.Missing(full).Count == 0);
        var half = Make(Path.Combine(icRoot, "half"), "web", "tools", "python");
        Check("安装检查：删到一半的列出缺了哪些", string.Join(",", InstallCheck.Missing(half)) == "characters,integrations");
        Check("安装检查：目录不存在时全缺", InstallCheck.Missing(Path.Combine(icRoot, "nope")).Count == 5);
        var cache = Path.Combine(icRoot, "CrossPet-update");
        Check("修复包：没有缓存时找不到", InstallCheck.RepairPackage(cache) == null);
        var oldPkg = Make(Path.Combine(cache, "v1.3.3", "CrossPet"), "characters", "web", "integrations", "tools", "python");
        File.WriteAllText(Path.Combine(oldPkg, "install.ps1"), "");
        var badPkg = Make(Path.Combine(cache, "v1.3.6", "CrossPet"), "web");   // 下载 / 解压没完成的
        File.WriteAllText(Path.Combine(badPkg, "install.ps1"), "");
        var newPkg = Make(Path.Combine(cache, "v1.3.4", "CrossPet"), "characters", "web", "integrations", "tools", "python");
        File.WriteAllText(Path.Combine(newPkg, "install.ps1"), "");
        Check("修复包：挑版本最新的完整安装包（不完整的跳过）", InstallCheck.RepairPackage(cache) == newPkg);
        // 用过的安装包：新版启动后清掉
        string Touch(string file) { Directory.CreateDirectory(Path.GetDirectoryName(file)); File.WriteAllText(file, "x"); return file; }
        string Left(string dir) => string.Join(",", Directory.GetFileSystemEntries(dir).Select(Path.GetFileName).OrderBy(x => x, StringComparer.Ordinal));
        string Pack(string root, string ver) { var p = Make(Path.Combine(root, ver, "CrossPet"), InstallCheck.Required); Touch(Path.Combine(p, "install.ps1")); Touch(Path.Combine(root, ver, "CrossPet-Windows.zip")); return p; }
        var zipUpd = Path.Combine(icRoot, "zip-update");
        Check("清理安装包：没有文件夹时不出错", InstallCheck.CleanUpdates(zipUpd, "1.4.6", false, full) == 0);
        Pack(zipUpd, "v1.4.4"); Pack(zipUpd, "v1.4.6-beta.1"); var nowPkg = Pack(zipUpd, "v1.4.6"); Pack(zipUpd, "v1.4.10"); Touch(Path.Combine(zipUpd, "我的文件", "a.txt"));
        Check("清理安装包：正从里面运行时不动", InstallCheck.CleanUpdates(zipUpd, "1.4.6", false, nowPkg) == 0 && Directory.Exists(Path.Combine(zipUpd, "v1.4.4")));
        Check("清理安装包：没有出错", InstallCheck.CleanUpdates(zipUpd, "1.4.6", false, full) == 0);
        Check("清理安装包：旧版删掉，更新的（可能正在下载）和不认识的不动", Left(zipUpd) == "v1.4.10,v1.4.6,我的文件" && Left(Path.Combine(zipUpd, "v1.4.10")) == "CrossPet,CrossPet-Windows.zip");
        Check("清理安装包：压缩包版留着当前版本用来修复，压缩包删掉", Left(Path.Combine(zipUpd, "v1.4.6")) == "CrossPet" && InstallCheck.Missing(nowPkg).Count == 0 && File.Exists(Path.Combine(nowPkg, "install.ps1")));
        Directory.Delete(Path.Combine(nowPkg, "python"));
        InstallCheck.CleanUpdates(zipUpd, "1.4.6", false, full);
        Check("清理安装包：当前版本那份不完整就不留", !Directory.Exists(Path.Combine(zipUpd, "v1.4.6")));
        var setupUpd = Path.Combine(icRoot, "setup-update");
        foreach (var v in new[] { "v1.4.5", "v1.4.6" }) { Touch(Path.Combine(setupUpd, v, "CrossPet-Windows-Setup.exe")); Touch(Path.Combine(setupUpd, v, "setup.log")); }
        InstallCheck.CleanUpdates(setupUpd, "1.4.6", true, full);
        Check("清理安装包：安装版只留当前版本的安装日志", Left(setupUpd) == "v1.4.6" && Left(Path.Combine(setupUpd, "v1.4.6")) == "setup.log");
        Directory.Delete(Path.Combine(setupUpd, "v1.4.6"), true); Touch(Path.Combine(setupUpd, "v1.4.5", "CrossPet-Windows-Setup.exe"));
        InstallCheck.CleanUpdates(setupUpd, "1.4.6", true, full);
        Check("清理安装包：清空后外面的文件夹也删掉", !Directory.Exists(setupUpd));
        // 从哪儿打开的（#28）：解压出来的安装包问要不要安装；还在压缩包里说先解压；开发时的编译目录照常启动
        var pkgDir = Make(Path.Combine(icRoot, "Downloads", "CrossPet"), "characters", "web", "integrations", "tools", "python");
        File.WriteAllText(Path.Combine(pkgDir, "install.ps1"), "");
        Check("打开位置：就在安装目录", InstallCheck.Locate(full, full + "\\") == InstallCheck.Place.Installed);
        Check("打开位置：解压出来的完整安装包", InstallCheck.Locate(pkgDir, full) == InstallCheck.Place.Package);
        Check("打开位置：压缩包里直接双击", InstallCheck.Locate(Path.Combine(icRoot, "Temp1_CrossPet-Windows.zip", "CrossPet"), full) == InstallCheck.Place.InsideZip);
        Check("打开位置：编译目录（没有 install.ps1）照常启动", InstallCheck.Locate(half, full) == InstallCheck.Place.Other);
        // 宁可漏问也不误判：装好的那份路径和算出来的安装目录对不上时（AppData 重定向、目录链接……），只要叫 …\Programs\CrossPet 就算装好了
        var redirected = Make(Path.Combine(icRoot, "OneDrive", "AppData", "Programs", "CrossPet"), "characters", "web", "integrations", "tools", "python");
        File.WriteAllText(Path.Combine(redirected, "install.ps1"), "");
        Check("打开位置：安装目录对不上，但本身是 Programs\\CrossPet → 当作装好了", InstallCheck.Locate(redirected, full) == InstallCheck.Place.Installed);
        Check("打开位置：大小写不同也算", InstallCheck.Locate(Path.Combine(icRoot, "x", "programs", "crosspet"), full) == InstallCheck.Place.Installed);
        try { Directory.Delete(icRoot, true); } catch { }

        // 「跟着 AI」取消置顶时插到谁下面（1.3.7 用户反馈：右键几次 / 换角色后她不见了——前台是桌面时被插到了壁纸下面）
        Check("全屏：任务栏自动隐藏时最大化的普通窗口（有标题栏）不算全屏", ZOrderRule.JustMaximized(true, 0x16CF0000));
        Check("全屏：最大化的无边框程序（只有可拖边框，如 Electron）不算全屏", ZOrderRule.JustMaximized(true, unchecked((int)0x96040000)));
        Check("全屏：浏览器 F11 / 视频全屏（去掉了标题栏和边框）算全屏", !ZOrderRule.JustMaximized(false, unchecked((int)0x96000000)));
        Check("全屏：最大化的无边框弹出窗口（部分游戏、播放器）算全屏", !ZOrderRule.JustMaximized(true, unchecked((int)0x91000000)));
        Check("层级：前台是普通程序，插到它下面", ZOrderRule.TuckBelow("Chrome_WidgetWin_1", false, false));
        Check("层级：前台是桌面（Progman），不插", !ZOrderRule.TuckBelow("Progman", false, false));
        Check("层级：前台是桌面（WorkerW），不插", !ZOrderRule.TuckBelow("WorkerW", false, false));
        Check("层级：前台是任务栏，不插", !ZOrderRule.TuckBelow("Shell_TrayWnd", false, false) && !ZOrderRule.TuckBelow("Shell_SecondaryTrayWnd", false, false));
        Check("层级：前台是 CrossPet 自己（右键菜单、设置窗口），不插", !ZOrderRule.TuckBelow("WindowsForms10.Window.808.app.0.1", true, false));
        Check("层级：取不到类名，不插", !ZOrderRule.TuckBelow("", false, false) && !ZOrderRule.TuckBelow(null, false, false));
        Check("层级：前台程序自己置顶着，不插到它下面（会把她也变成置顶）", !ZOrderRule.TuckBelow("Chrome_WidgetWin_1", false, true));
        // 记录文件（反馈用）：一行一个 JSON，超过 240 行截回 200 行（docs/架构.md「记录」）
        var line = Ledger.Line(new Dictionary<string, object> { ["char"] = "gpt", ["ev"] = "Pre\"Tool\nUse", ["ok"] = true, ["n"] = 3 });
        var parsed = JsonDocument.Parse(line).RootElement;
        Check("记录：一行能被解析、字段齐（含 t）", parsed.GetProperty("char").GetString() == "gpt" && parsed.GetProperty("ev").GetString() == "Pre\"Tool\nUse"
            && parsed.GetProperty("ok").GetBoolean() && parsed.GetProperty("n").GetInt32() == 3 && parsed.GetProperty("t").GetDouble() > 1_700_000_000);
        var ledgerFile = Path.Combine(Path.GetTempPath(), "crosspet-ledger-" + Guid.NewGuid().ToString("N"), "pet.jsonl");
        for (int i = 0; i < 245; i++) Ledger.Append(ledgerFile, new Dictionary<string, object> { ["i"] = i });
        var rows = File.ReadAllLines(ledgerFile).Where(l => l.Trim() != "").ToList();
        Check("记录：245 次后在 200–240 行、最后一行是最后写的", rows.Count >= 200 && rows.Count <= 240 && JsonDocument.Parse(rows.Last()).RootElement.GetProperty("i").GetInt32() == 244);
        Check("记录：读最后 n 行", Ledger.Tail(ledgerFile, 3).Split('\n').Length == 3 && Ledger.Tail(Path.Combine(Path.GetTempPath(), "nope.jsonl"), 3) == "");
        // 「跟着 AI」时要不要置顶（loki 实测：开 Chrome 再按 Win+D，桌面把不置顶的她一起盖住了，一直不出来）
        Check("置顶：始终在最上层", ZOrderRule.Top("always", false, false));
        Check("置顶：普通窗口模式从不置顶", !ZOrderRule.Top("normal", true, true));
        Check("置顶：跟着 AI，AI 在前台或刚干完活", ZOrderRule.Top("ai", true, false));
        Check("置顶：跟着 AI，普通程序在前台时不置顶（不挡你）", !ZOrderRule.Top("ai", false, false));
        Check("置顶：跟着 AI，前台是桌面 / 任务栏时置顶（没在用程序，挡不着谁）", ZOrderRule.Top("ai", false, true));
        // 真实置顶位被清掉了要补（1.4.1 用户反馈：9 只里总有一只切回 AI 后浮不上来）
        Check("补置顶：该置顶、没藏着、真实位没了：补", ZOrderRule.Reraise(true, false, false));
        Check("补置顶：真实位还在：不动", !ZOrderRule.Reraise(true, false, true));
        Check("补置顶：藏着（全屏、快捷键）：不补，藏着就该不置顶", !ZOrderRule.Reraise(true, true, false));
        Check("补置顶：本来就不该置顶（跟着 AI 时前台是普通程序）：不补", !ZOrderRule.Reraise(false, false, false));
        // 反过来：不该置顶却还置顶着，要取消（1.4.1 用户反馈：改成普通窗口还是盖在最上面）
        Check("取消置顶：不该置顶、真实位还在：取消", ZOrderRule.Lower(false, false, true));
        Check("取消置顶：藏着（全屏、快捷键）、真实位还在：取消", ZOrderRule.Lower(true, true, true));
        Check("取消置顶：该置顶：不动", !ZOrderRule.Lower(true, false, true));
        Check("取消置顶：真实位已经没了：不动", !ZOrderRule.Lower(false, false, false) && !ZOrderRule.Lower(false, true, false));
        // 谁要把置顶的她挪下去，要能认出来（1.4.2 用户反馈：额外那只反复掉置顶，补了又掉）
        const uint noZ = 0x4, noMove = 0x13;
        Check("掉置顶：取消置顶、放到最底下：会掉", ZOrderRule.LosesTop(noMove, -2, false) && ZOrderRule.LosesTop(noMove, 1, false));
        Check("掉置顶：插到普通窗口后面：会掉；插到置顶窗口后面：不会", ZOrderRule.LosesTop(noMove, 0x1234, false) && !ZOrderRule.LosesTop(noMove, 0x1234, true));
        Check("掉置顶：置顶、放到同层最前：不会", !ZOrderRule.LosesTop(noMove, -1, false) && !ZOrderRule.LosesTop(noMove, 0, false));
        Check("掉置顶：只挪位置、不动层级：不会", !ZOrderRule.LosesTop(noMove | noZ, -2, false) && !ZOrderRule.LosesTop(noMove | noZ, 0x1234, false));
        // 补回：先照常补；这一下没补上，或者十秒内补了三次，就换办法
        Check("补置顶：补上了、不常掉：到此为止", !ZOrderRule.Escalate(true, 1) && !ZOrderRule.Escalate(true, 2));
        Check("补置顶：没补上：换办法", ZOrderRule.Escalate(false, 1));
        Check("补置顶：补上了又掉，十秒内三次：换办法", ZOrderRule.Escalate(true, 3));
        // 主桌宠贴边：谁干活她才跑出来（1.4.1 用户反馈：GPT、Claude 干活，贴着边的 DeepSeek 也出来）
        Check("贴边：只有一只时谁干活都跑出来", DockRule.Counts("gpt", "deepseek", false, null));
        Check("贴边：多桌宠时别的角色干活不跑出来", !DockRule.Counts("gpt", "deepseek", true, null));
        Check("贴边：多桌宠时自己干活、没有对应角色的模型（由她演）跑出来", DockRule.Counts("deepseek", "deepseek", true, null) && DockRule.Counts("current", "deepseek", true, null));
        Check("贴边：多桌宠时她代演的 AI 干活也跑出来", DockRule.Counts("gpt", "mine", true, "*") && DockRule.Counts("gpt", "mine", true, "gpt")
            && DockRule.Counts("gpt", "mine", true, new object[] { "claude", "gpt" }) && !DockRule.Counts("kimi", "mine", true, new object[] { "claude", "gpt" }));
        var rn = new DateTime(2026, 10, 21, 4, 0, 0, DateTimeKind.Utc);
        var r1 = new RenderRestartState(0, rn).Next(rn);
        Check("渲染恢复：首次失败允许第 1 次重启", r1?.Attempts == 1);
        var r2 = r1.Next(rn.AddSeconds(10));
        Check("渲染恢复：十秒后又失败允许第 2 次，不留冻住实例", r2?.Attempts == 2);
        var r3 = r2?.Next(rn.AddSeconds(20));
        Check("渲染恢复：第三次连续失败仍允许重启", r3?.Attempts == 3);
        Check("渲染恢复：第 4 次失败停止自动重启", r3 != null && r3.Next(rn.AddSeconds(30)) == null);
        var capped = new RenderRestartState(3, rn);
        Check("渲染恢复：十分钟内预算仍耗尽", capped.Next(rn.AddMinutes(10).AddTicks(-1)) == null);
        Check("渲染恢复：十分钟边界允许新一轮", capped.Next(rn.AddMinutes(10))?.Attempts == 1);
        Check("渲染恢复：时钟倒退不绕过预算", capped.Next(rn.AddSeconds(-1)) == null);
        Check("渲染恢复：旧时间戳文件迁移为一次失败", RenderRestartState.Parse("2026-10-21T12:00:00", rn).Next(rn.AddSeconds(5))?.Attempts == 2);
        Check("渲染恢复：新版记录往返保持 UTC 和次数", RenderRestartState.Parse(capped.Serialize(), rn.AddDays(1)).Serialize() == capped.Serialize());
        Check("渲染恢复：损坏记录按一次失败接续", RenderRestartState.Parse("bad", rn).Next(rn)?.Attempts == 2);
        Check("渲染恢复：无历史次数时不继承失败预算", new RenderRestartState(0, rn).Next(rn.AddMinutes(2))?.Attempts == 1);
        // 角色页卡片图：portrait 不算姿态；卡片图只给存在的文件（设置页据此退回待机图 / 色块）
        Check("卡片图：portrait、portrait-card、avatar 不算姿态", !CardImages.IsSprite("portrait") && !CardImages.IsSprite("portrait-card") && !CardImages.IsSprite("avatar") && CardImages.IsSprite("idle") && CardImages.IsSprite("happy-2"));
        var cardRoot = Path.Combine(Path.GetTempPath(), "crosspet-cards-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(Path.Combine(cardRoot, "deepseek"));
        foreach (var f in new[] { "idle.webp", "idle-blink.webp", "portrait.webp", "avatar.png", "happy.webp", "mini.webp" }) File.WriteAllText(Path.Combine(cardRoot, "deepseek", f), "");
        Directory.CreateDirectory(Path.Combine(cardRoot, "mine"));
        File.WriteAllText(Path.Combine(cardRoot, "mine", "default.png"), "");
        var ci = CardImages.Of(cardRoot, "deepseek", "crosspet.data");
        string NoV(object u) => ((string)u).Split('?')[0];
        Check("卡片图：有展示图、头像、待机图和小帮手", ci.Count == 4 && NoV(ci["mini"]) == "https://crosspet.data/characters/deepseek/mini.webp" && NoV(ci["avatar"]) == "https://crosspet.data/characters/deepseek/avatar.png" && NoV(ci["portrait"]) == "https://crosspet.data/characters/deepseek/portrait.webp" && NoV(ci["idle"]) == "https://crosspet.data/characters/deepseek/idle.webp");
        // 换了图地址要跟着变，不然网页一直用内存里的旧图。皮肤包里的文件时间都是 1980 年：时间、大小都一样时靠包的版本分
        var cardDir = Path.Combine(cardRoot, "deepseek"); var cardIdle = Path.Combine(cardDir, "idle.webp");
        string IdleUrl() => (string)CardImages.Of(cardRoot, "deepseek", "crosspet.data")["idle"];
        void Put(string text, string ver) { File.WriteAllText(cardIdle, text); File.SetLastWriteTimeUtc(cardIdle, new DateTime(1980, 1, 1, 0, 0, 0, DateTimeKind.Utc)); File.WriteAllText(Path.Combine(cardDir, ".crosspet-pack.json"), "{\"id\":\"deepseek\",\"version\":\"" + ver + "\"}"); }
        Put("aa", "v1"); var iu1 = IdleUrl(); var iuSame = IdleUrl(); Put("bb", "v2"); var iu2 = IdleUrl(); Put("bbb", "v2"); var iu3 = IdleUrl();
        Check("图的地址：没换图不变，换了包、换了图都变", iu1 == iuSame && iu1 != iu2 && iu2 != iu3);
        Check("图的地址：带着版本照样找得到文件", SpritePath.TryResolve(cardRoot, new Uri(iu3).AbsolutePath, out var iuFile, out _) && Path.GetFileName(iuFile) == "idle.webp");
        Check("卡片图：只有 default 的自定义角色什么都不给", CardImages.Of(cardRoot, "mine", "crosspet.data").Count == 0);
        Check("卡片图：文件夹不存在也不出错", CardImages.Of(cardRoot, "nobody", "crosspet.data").Count == 0);
        Directory.Delete(cardRoot, true);
        Check("缩放：#28 的 200% 下 195×271 是 0.75 倍，不冒充重复 DPI 的 0.5 倍", ZoomCheck.Off(260, 362, 195, 271, 195, 271)
            && ZoomCheck.Fix(260, 362, 195, 271, 2, 1) == null);

        Check("回到右下角：只清集合来的位置和贴边（#111）", string.Join(",", CompanionPlace.GatherSpotKeys(new[]
            { "position", "dock", "origin-kimi@gather", "dock-kimi@gather", "origin-claude@claude-desktop", "dock-gpt@codex", "names" })) == "origin-kimi@gather,dock-kimi@gather");

        // 多桌宠：额外那几只第一次出现放在哪（CompanionPlace.Slots，物理像素、y 向下；规则同 macOS 的 companionSlots，
        // 那边测试 tests/companion_place_probe.sh）。都要整个在可见区里、两两不重叠、不压着主桌宠
        // bodies：只比去掉顶上气泡空白的那部分（屏幕放不下整窗口时允许压着气泡空白）
        // cores：再去掉左右两边的透明边（排不下时左右相邻压着这截，见 CompanionPlace.SideShare）
        string Layout(CompanionPlace.Rect main, int n, CompanionPlace.Size size, CompanionPlace.Rect vis, bool bodies = false, bool cores = false, bool tight = false)
        {
            var s = CompanionPlace.Slots(main, n, size, vis);
            CompanionPlace.Rect B(CompanionPlace.Rect r) => cores ? CompanionPlace.Core(r, tight) : bodies ? CompanionPlace.Body(r) : r;
            if (s.Length != n) return $"只有 {s.Length} 只（要 {n} 只）";
            bool Over(CompanionPlace.Rect a, CompanionPlace.Rect b) => a.X < b.X + b.W - 0.01 && b.X < a.X + a.W - 0.01 && a.Y < b.Y + b.H - 0.01 && b.Y < a.Y + a.H - 0.01;
            for (int i = 0; i < n; i++)
            {
                var r = s[i];
                if (r.X < vis.X - 0.01 || r.Y < vis.Y - 0.01 || r.X + r.W > vis.X + vis.W + 0.01 || r.Y + r.H > vis.Y + vis.H + 0.01) return $"第 {i + 1} 只出了可见区：{r.X} {r.Y}";
                if (Over(B(r), B(main))) return $"第 {i + 1} 只压着主桌宠";
                for (int j = 0; j < i; j++) if (Over(B(r), B(s[j]))) return $"第 {j + 1} 和第 {i + 1} 只重叠";
            }
            return "ok";
        }
        CompanionPlace.Rect R(double x, double y, double w, double h) => new CompanionPlace.Rect(x, y, w, h);
        var pet1 = new CompanionPlace.Size(260, 362);
        // 1920×1080、任务栏 40：主桌宠在默认位置（右边留 40、底下留 100），叫出 12 只
        var vis1080 = R(0, 0, 1920, 1040);
        var mainBR = R(1920 - 260 - 40, 1040 - 362 - 100, 260, 362);
        var l12 = Layout(mainBR, 12, pet1, vis1080);
        Check("多桌宠位置：12 只都在可见区里、两两不重叠（" + l12 + "）", l12 == "ok");
        var first = CompanionPlace.Slots(mainBR, 1, pet1, vis1080);
        Check("多桌宠位置：第一只紧挨在主桌宠左边、底边对齐", first.Length == 1 && first[0].X == 1620 - 260 && first[0].Y == 578);
        var seven = CompanionPlace.Slots(mainBR, 7, pet1, vis1080);
        Check("多桌宠位置：左边排满 6 只后第 7 只往上一排、在主桌宠正上方", seven.Length == 7 && seven[6].X == 1620 && seven[6].Y == 578 - 362);
        var leftEdge = CompanionPlace.Slots(R(40, 578, 260, 362), 1, pet1, vis1080);
        Check("多桌宠位置：主桌宠在最左边时放右边", leftEdge.Length == 1 && leftEdge[0].X == 300 && leftEdge[0].Y == 578);
        // 1280×720 的小屏（任务栏 40）：人物最小（0.6 倍，156×217）时 12 只也都放得下、不重叠
        var vis720 = R(0, 0, 1280, 680);
        var small = new CompanionPlace.Size(156, 217);
        var l720 = Layout(R(1280 - 156 - 40, 680 - 217 - 100, 156, 217), 12, small, vis720);
        Check("多桌宠位置：1280×720 屏幕上 12 只都在可见区里、两两不重叠（" + l720 + "）", l720 == "ok");
        // 副屏在左边（负坐标）、主桌宠贴边缩出屏幕一半：照样都在可见区里
        var lSecond = Layout(R(-1920 - 130, 300, 260, 362), 6, pet1, R(-1920, 0, 1920, 1040));
        Check("多桌宠位置：副屏 + 主桌宠缩出屏幕（" + lSecond + "）", lSecond == "ok");
        // 文字放大后画布比人物宽：主桌宠比额外那只宽 / 窄都不重叠
        var lWide = Layout(R(1500, 600, 348, 341), 8, pet1, vis1080);
        var lNarrow = Layout(mainBR, 8, new CompanionPlace.Size(348, 341), vis1080);
        Check("多桌宠位置：主桌宠和额外那只宽窄不同（" + lWide + " / " + lNarrow + "）", lWide == "ok" && lNarrow == "ok");
        // 笔记本屏幕（可见区高 859，两排整窗口要 862）、主桌宠在右上：整窗口只排得下一排 3 格；
        // 6 只要压着气泡空白排成两排，人物不重叠（以前后 3 只叠在前 3 只上）
        var lLaptop = Layout(R(1164, 38, 310, 431), 6, new CompanionPlace.Size(310, 431), R(0, 38, 1512, 859), bodies: true);
        var lLaptop3 = Layout(R(1164, 38, 310, 431), 3, new CompanionPlace.Size(310, 431), R(0, 38, 1512, 859));
        Check("多桌宠位置：笔记本屏幕上 6 只压着气泡空白排两排（" + lLaptop + " / " + lLaptop3 + "）", lLaptop == "ok" && lLaptop3 == "ok");
        // 主桌宠在屏幕中间（11-02 截图）：和她底边对齐往上、往下都差一点排不下第二排，以前后 3 只错开叠在前 3 只上
        var lMid = string.Join(" / ", new[] { 151, 251, 351 }.Select(y => Layout(R(1164, y, 310, 431), 6, new CompanionPlace.Size(310, 431), R(0, 38, 1512, 859), bodies: true)));
        Check("多桌宠位置：主桌宠在屏幕中间也排得下两排（" + lMid + "）", lMid == "ok / ok / ok");
        // 主桌宠在屏幕正中间（11-03 截图）：左边放两列整窗口差 2 点，以前只排得下 4 格，第 5、6 只错开叠在前面那只上；
        // 现在左右相邻压着两边的透明边排（人物、名牌、额度条不压）
        var lCenter = Layout(R(618, 213, 310, 431), 6, new CompanionPlace.Size(310, 431), R(0, 25, 1512, 871), cores: true);
        Check("多桌宠位置：主桌宠在正中间时 6 只左右压着透明边排（" + lCenter + "）", lCenter == "ok");
        // #59（@xxwl12122）：2560×1600、150%、大小 1.6（单窗 624×869）、9 只，主桌宠停在偏中左：和她对齐排时两边各剩半格，
        // 第 7、8 只叠到前面那只上。现在排不下就贴屏幕边排、左右再压紧两档；主桌宠停在哪都不叠
        var big = new CompanionPlace.Size(624, 869);
        var l59 = new List<string>();
        for (var mx = 0; mx <= 2560 - 624; mx += 40) for (var my = 0; my <= 1600 - 869; my += 40)
        {
            var one = Layout(R(mx, my, 624, 869), 8, big, R(0, 0, 2560, 1600), cores: true);
            if (one != "ok") l59.Add($"({mx},{my}) {one}");
        }
        Check("多桌宠位置：2560×1600 大号 9 只，主桌宠停在哪都不叠（" + (l59.Count == 0 ? "ok" : l59.Count + " 处，比如 " + l59[0]) + "）", l59.Count == 0);
        // #85（@xxwl12122）：同一块屏幕 10 只，以前 96% 的位置第 10 只会叠上去；现在上下再压头顶空白
        int l85 = 0, l85all = 0;
        for (var mx = 0; mx <= 2560 - 624; mx += 20) for (var my = 0; my <= 1600 - 869; my += 20)
        {
            l85all++;
            if (Layout(R(mx, my, 624, 869), 9, big, R(0, 0, 2560, 1600), cores: true, tight: true) != "ok") l85++;
        }
        var l85at = Layout(R(146, 694, 624, 869), 9, big, R(0, 0, 2560, 1600), cores: true, tight: true);
        Check($"多桌宠位置：2560×1600 大号 10 只几乎都不叠（{l85} / {l85all} 处叠，报的那处 {l85at}）", l85at == "ok" && l85 * 33 < l85all);
        // #75：更新包的校验值
        var shaAbc = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
        Dictionary<string, object> Rel(string digest) => new Dictionary<string, object> { ["assets"] = new object[] {
            new Dictionary<string, object> { ["name"] = "other.zip", ["digest"] = "sha256:" + new string('0', 64) },
            new Dictionary<string, object> { ["name"] = "a.zip", ["digest"] = digest } } };
        Check("更新校验：取对应安装包的 sha256，没有或格式不对就是 null", UpdateHash.Expected(Rel("sha256:" + shaAbc.ToUpperInvariant()), "a.zip") == shaAbc
            && UpdateHash.Expected(Rel(null), "a.zip") == null && UpdateHash.Expected(Rel("sha256:abc"), "a.zip") == null
            && UpdateHash.Expected(Rel("md5:" + shaAbc), "a.zip") == null && UpdateHash.Expected(Rel(shaAbc), "b.zip") == null && UpdateHash.Expected(null, "a.zip") == null);
        bool Hash(string text) => UpdateHash.Matches(new System.IO.MemoryStream(System.Text.Encoding.ASCII.GetBytes(text)), shaAbc);
        Check("更新校验：内容对得上才算过", Hash("abc") && !Hash("abd") && !Hash(""));
        // #95：agy 连着问不到就隔久一点，手动刷新不受限，恢复后照旧
        Check("Gemini 额度：agy 连着失败时隔得越来越久", !AntigravityQuota.CliDue("tick", 360, null, 1) && AntigravityQuota.CliDue("tick", 600, null, 1)
            && !AntigravityQuota.CliDue("turnEnd", 900, 30, 2) && !AntigravityQuota.CliDue("tick", 10000, 30, 9) && AntigravityQuota.CliDue("tick", 10800, null, 9)
            && AntigravityQuota.CliDue("now", 0, null, 9) && AntigravityQuota.CliDue("tick", 300, null, 0));
        // 默认大小在 1280×720 上放不下 12 只：躲不开重叠，但每只都夹在可见区里
        var crowded = CompanionPlace.Slots(R(1280 - 260 - 40, 680 - 362 - 100, 260, 362), 12, pet1, vis720);
        Check("多桌宠位置：放不下时 12 只照样都在可见区里", crowded.Length == 12
            && crowded.All(r => r.X >= -0.01 && r.Y >= -0.01 && r.X + r.W <= 1280.01 && r.Y + r.H <= 680.01));
        // 叠放时要错开：不能有两只左上角完全重合（完全盖住就只看得见一只）
        Check("多桌宠位置：放不下时 12 只左上角两两不重合", crowded.Select(r => (r.X, r.Y)).Distinct().Count() == 12);
        // #77：两只贴在同一边、上下离得近，重启后第二只被放回主桌宠那一排，再滑到边上就整只叠住
        var dkVis = R(0, 0, 1920, 1040); var dkMain = R(1582, 469, 338, 471);
        CompanionPlace.Rect Dk(double y, string side, params CompanionPlace.Rect[] o) => CompanionPlace.DockSpot(R(side == "left" ? -20 : 1600, y, 338, 471), o, side, dkVis);
        Check("贴边重新出现：错开着的回到原来的高度", Dk(219, "right", dkMain).Y == 219 && Dk(219, "right", dkMain).X == 1582);
        var dkSame = Dk(469, "right", dkMain);
        Check("贴边重新出现：已经叠住的挪开，身子不重叠、不出屏幕", Math.Abs(dkSame.Y - 469) >= 471 * (1 - CompanionPlace.BubbleShare) - 1 && dkSame.Y >= 0 && dkSame.Bottom <= 1040);
        Check("贴边重新出现：另一边的不算", Dk(469, "left", dkMain).Y == 469 && Dk(469, "left", dkMain).X == 0);
        var dkTwo = Dk(469, "right", dkMain, dkSame);
        Check("贴边重新出现：第三只也不和前两只叠住", Math.Abs(dkTwo.Y - 469) >= 117 && Math.Abs(dkTwo.Y - dkSame.Y) >= 117);
        Check("多桌宠位置：0 只、空尺寸不出错", CompanionPlace.Slots(mainBR, 0, pet1, vis1080).Length == 0
            && CompanionPlace.Slots(mainBR, 3, new CompanionPlace.Size(0, 0), vis1080).Length == 0);
        // 在跑的程序算哪个客户端：要和钩子写的 client 一致。ChatGPT 桌面版里跑的是 Codex，算 codex（不然 ChatGPT 开着时多一只 gpt@gpt）
        foreach (var agentExe in new[] { "codex.exe", "claude.exe", "agy.exe" })
            Check("跟随 AI：" + agentExe + " 忽略无窗口的 CLI，记住缩到托盘的桌面应用",
                !RunningClient.DesktopAgent(agentExe, false, false) && RunningClient.DesktopAgent(agentExe, true, false) && RunningClient.DesktopAgent(agentExe, false, true));
        Check("跟随 AI：普通桌面程序不要求窗口", RunningClient.DesktopAgent("chatgpt.exe", false, false));
        Check("在跑的程序：ChatGPT 桌面版算 codex", RunningClient.Of("chatgpt.exe", "gpt", false) == "codex");
        Check("在跑的程序：Codex 算 codex", RunningClient.Of("codex.exe", "gpt", true) == "codex");
        Check("在跑的程序：有窗口的 Claude 是桌面，没窗口的不算", RunningClient.Of("claude.exe", "claude", true) == "claude-desktop" && RunningClient.Of("claude.exe", "claude", false) == null);
        Check("在跑的程序：Antigravity、其余按对照表", RunningClient.Of("antigravity.exe", "gemini", true) == "antigravity" && RunningClient.Of("workbuddy.exe", "workbuddy", true) == "workbuddy");
        Check("在跑的程序：新版 Antigravity 的程序名也算 antigravity（#60）", RunningClient.Of("antigravity ide.exe", "gemini", true) == "antigravity" && RunningClient.Of("agy.exe", "gemini", true) == "antigravity");
        Check("程序关掉了：上次在、这次不在的才算；第一次扫不算（#60）",
            RunningClient.Quit(null, new HashSet<string> { "codex" }).Count == 0
            && string.Join(",", RunningClient.Quit(new HashSet<string> { "antigravity", "codex", "trae" }, new HashSet<string> { "codex" })) == "antigravity,trae"
            && RunningClient.Quit(new HashSet<string> { "codex" }, new HashSet<string> { "codex", "cursor" }).Count == 0);
        // 让开：鼠标在她身上按一下 Ctrl 让开，松开键也保持，鼠标离开才回来；不在她身上按 Ctrl 不算
        Check("让开：在她身上按 Ctrl → 让开", YieldRule.Next(false, true, true));
        Check("让开：不在她身上按 Ctrl → 不让开", !YieldRule.Next(false, false, true));
        Check("让开：让开后松开 Ctrl、鼠标还在她身上 → 保持", YieldRule.Next(true, true, false));
        Check("让开：鼠标离开她 → 回来", !YieldRule.Next(true, false, false) && !YieldRule.Next(true, false, true));
        Check("让开：只认单按 Ctrl，Ctrl+Shift / Ctrl+Alt 不算", YieldRule.OnlyCtrl(vk => vk == 0x11) && !YieldRule.OnlyCtrl(vk => vk == 0x11 || vk == 0x10)
            && !YieldRule.OnlyCtrl(vk => vk == 0x11 || vk == 0x12) && !YieldRule.OnlyCtrl(vk => false));

        // 收尾子进程（#48）：先关输入请它自己退出，等不到才强杀。用真进程测（Windows 上没有 cat / sleep 就跳过）
        if (File.Exists("/bin/cat") && File.Exists("/bin/sleep"))
        {
            System.Diagnostics.Process Start(string f, string a) => System.Diagnostics.Process.Start(
                new System.Diagnostics.ProcessStartInfo(f, a) { UseShellExecute = false, RedirectStandardInput = true, RedirectStandardOutput = true });

            using (var p = Start("/bin/cat", ""))
            {
                var killed = false;
                var ok = ProcessStop.Stop(p, () => p.StandardInput.Close(), 3000, _ => killed = true);
                Check("收尾：读到输入结束就退出的 → 自己退出、不强杀", ok && !killed && p.HasExited);
            }
            using (var p = Start("/bin/sleep", "30"))
            {
                var killed = false;
                var ok = ProcessStop.Stop(p, () => p.StandardInput.Close(), 300, x => { killed = true; x.Kill(); });
                p.WaitForExit(3000);
                Check("收尾：关了输入还不退的 → 超时后强杀", !ok && killed && p.HasExited);
            }
            using (var p = Start("/bin/cat", ""))
            {
                p.StandardInput.Close(); p.WaitForExit(3000);
                bool closed = false, killed = false;
                var ok = ProcessStop.Stop(p, () => closed = true, 300, _ => killed = true);
                Check("收尾：已经退出的 → 什么都不做", ok && !closed && !killed);
            }
            using (var p = Start("/bin/sleep", "30"))
            {
                var killed = false;
                ProcessStop.Stop(p, () => throw new IOException("管道已断"), 200, x => { killed = true; x.Kill(); });
                p.WaitForExit(3000);
                Check("收尾：关输入出错 → 照样超时强杀", killed && p.HasExited);
            }
        }

        // 小本子补算：和 Mac 共用夹具 tests/fixtures/notebook（规则见 app/mac/NotebookScan.swift），输出要和 expected.json 一模一样
        var nbHome = Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "../../../../../fixtures/notebook/home"));
        var nbGot = JsonSerializer.Serialize(NotebookScan.ScanAll(nbHome, s => Js(JsonDocument.Parse(s).RootElement), new Dictionary<string, string>()));
        var nbWant = File.ReadAllText(Path.Combine(nbHome, "../expected.json"));
        Check("小本子补算：夹具结果和 expected.json 一致（" + nbGot + "）", SameJson(JsonDocument.Parse(nbGot).RootElement, JsonDocument.Parse(nbWant).RootElement));
        Check("小本子补算：文件夹不存在就是空的", JsonSerializer.Serialize(NotebookScan.ScanAll(Path.Combine(nbHome, "nope"), s => Js(JsonDocument.Parse(s).RootElement), new Dictionary<string, string>()))
            == "[{\"source\":\"claude-code\",\"events\":[]},{\"source\":\"codex\",\"events\":[]}]");
        // 小本子放哪（物理像素、y 向下）：她右边、上沿对齐她的上沿，右边放不下放左边，再夹进工作区
        var nbWork = new CompanionPlace.Rect(0, 0, 1920, 1040);
        var nbSize = new CompanionPlace.Size(408, 600);
        var nbRight = NotebookPlace.Place(new CompanionPlace.Rect(800, 300, 260, 362), nbSize, nbWork, 12);
        Check("小本子位置：右边放得下放右边，压着她 12", nbRight.X == 800 + 260 - 12 && nbRight.Y == 300 && nbRight.W == 408 && nbRight.H == 600);
        var nbLeft = NotebookPlace.Place(new CompanionPlace.Rect(1600, 300, 260, 362), nbSize, nbWork, 12);
        Check("小本子位置：右边放不下放左边", nbLeft.X == 1600 - 408 + 12 && nbLeft.Y == 300);
        var nbLow = NotebookPlace.Place(new CompanionPlace.Rect(800, 700, 260, 362), nbSize, nbWork, 12);
        Check("小本子位置：太靠下往上挪，底边贴着工作区", nbLow.Y == 1040 - 600);
        var nbHigh = NotebookPlace.Place(new CompanionPlace.Rect(800, -100, 260, 362), nbSize, nbWork, 12);
        Check("小本子位置：她探出屏幕上边时顶边贴着工作区", nbHigh.Y == 0);
        var nbSecond = NotebookPlace.Place(new CompanionPlace.Rect(2000, 300, 260, 362), nbSize, new CompanionPlace.Rect(1920, 0, 1920, 1040), 12);
        Check("小本子位置：第二块屏幕上照样在她右边", nbSecond.X == 2000 + 260 - 12);
        var nbTiny = NotebookPlace.Place(new CompanionPlace.Rect(100, 100, 260, 362), nbSize, new CompanionPlace.Rect(0, 0, 300, 500), 12);
        Check("小本子位置：屏幕比本子还小时贴左上角", nbTiny.X == 0 && nbTiny.Y == 0);
        // 主桌宠页面交给外壳转的事（companionCall 的 fn）：外壳只认名单里的；页面新加了一种、名单忘了加，额外那只就收不到（送礼那一幕曾经这样）
        Check("转话名单：认 celebrate / chat / answerRoll / miniGift / showPackGift", new[] { "celebrate", "chat", "answerRoll", "miniGift", "showPackGift" }.All(CompanionCallRule.Allows));
        Check("转话名单：别的不认", !CompanionCallRule.Allows("eval") && !CompanionCallRule.Allows(null) && !CompanionCallRule.Allows(""));
        var indexHtml = FindUp(Path.Combine("app", "web", "index.html"));
        Check("转话名单：找得到 index.html", indexHtml != null);
        if (indexHtml != null)
        {
            var fns = System.Text.RegularExpressions.Regex.Matches(File.ReadAllText(indexHtml), @"companionCall:\s*\{[^}]*?fn:\s*'(\w+)'")
                .Cast<System.Text.RegularExpressions.Match>().Select(m => m.Groups[1].Value).Distinct().ToList();
            Check("转话名单：页面里交出去的 fn 都在名单里（" + string.Join("、", fns) + "）", fns.Count >= 5 && fns.All(CompanionCallRule.Allows));
        }

        // Antigravity 2.34 起令牌写在 daemon\hub_<端口>.json（不在启动参数里了），挑法和 macOS 的 tests/antigravity_quota_probe.sh 一样
        {
            object H(string json) => Js(JsonDocument.Parse(json).RootElement);
            Func<int, bool> alive = pid => pid != 999;
            var now = new DateTime(2026, 11, 22, 12, 0, 0);
            var h1 = AntigravityQuota.PickHub(new[] { (H("{\"pid\":10,\"httpsPort\":51880,\"httpPort\":51881,\"lsVersion\":\"2.34.0\",\"csrfToken\":\"tok\"}"), now) }, alive);
            Check("hub：取 pid、https 端口、令牌", h1 != null && h1.Pid == 10 && h1.Token == "tok" && h1.Https == 51880 && h1.Http == 51881 && h1.Version == "2.34.0");
            Check("hub：没有文件 = null（退回查启动参数）", AntigravityQuota.PickHub(new (object, DateTime)[0], alive) == null);
            var h2 = AntigravityQuota.PickHub(new[] {
                (H("{\"pid\":10,\"httpsPort\":1,\"csrfToken\":\"old\"}"), now.AddHours(-1)),
                (H("{\"pid\":999,\"httpsPort\":2,\"csrfToken\":\"dead\"}"), now.AddHours(1)),
                (H("{\"pid\":11,\"httpsPort\":3,\"csrfToken\":\"new\"}"), now),
                (H("{\"pid\":12,\"httpsPort\":4,\"csrfToken\":\"\"}"), now.AddHours(2)),
                ("not json", now.AddHours(3)),
            }, alive);
            Check("hub：进程没了的、令牌空的、坏文件都不认，活着的里取最新", h2 != null && h2.Token == "new" && h2.Https == 3);
            var h3 = AntigravityQuota.PickHub(new[] { (H("{\"pid\":10,\"csrfToken\":\"tok\"}"), now) }, alive);
            Check("hub：没写端口 = null（回头查监听端口）", h3 != null && h3.Https == null && h3.Http == null);
            var h4 = AntigravityQuota.PickHub(new[] { (H("{\"pid\":10,\"httpsPort\":0,\"httpPort\":60808,\"lsVersion\":\"2.42.0\",\"csrfToken\":\"tok\"}"), now) }, alive);
            Check("hub：2.42 起 httpsPort 是 0 = 没开，不当端口", h4 != null && h4.Https == null && h4.Http == 60808);
        }

        AgyServiceTests.Run(Check, text => Js(JsonDocument.Parse(text).RootElement));
        PetPollingTests.Run(Check);
        PackTests.Run(Check);
        CardFolderTests.Run(Check);
        SaveFileTests.Run(Check);

        // DeepSeek Harness Web（dsh web）：零硬编码端口、本机反代 clientUrl、多实例选择、安全校验、标题兜底与 ClientSnapshot.AddWeb
        {
            Dictionary<string, object> D(string json) => (Dictionary<string, object>)Js(JsonDocument.Parse(json).RootElement);
            Func<int, double, bool> alive = (pid, started) => (pid == 101 && (started == 0 || Math.Abs(started - 1800) <= 15))
                || (pid == 202 && (started == 0 || Math.Abs(started - 1900) <= 15));
            const double now = 2000.0;
            Check("WebApps：安全 URL 仅放行无 userinfo 的 http(s) 并剥离 query/hash",
                WebApps.SafeHttpUrl("http://127.0.0.1:8877/ui/?token=abc#x") == "http://127.0.0.1:8877/ui/"
                && WebApps.SafeHttpUrl("https://dsh.example:8443") == "https://dsh.example:8443/"
                && WebApps.SafeHttpUrl("http://u:p@127.0.0.1:8877/") == null
                && WebApps.SafeHttpUrl("file:///C:/Windows/win.ini") == null
                && WebApps.SafeHttpUrl("javascript:alert(1)") == null);
            var focus = D("{\"instances\":{\"101\":{\"url\":\"http://127.0.0.1:3080/\",\"focused\":false,\"startedAt\":1800,\"ts\":1999,\"title\":\"DeepSeek Harness\"},\"202\":{\"url\":\"http://127.0.0.1:7935/\",\"clientUrl\":\"http://127.0.0.1:8877/\",\"focused\":true,\"startedAt\":1900,\"ts\":1990,\"title\":\"DeepSeek Harness\"},\"999\":{\"url\":\"http://127.0.0.1:9999/\",\"focused\":true,\"ts\":2000}}}");
            var picked = WebApps.Pick(focus, null, now, alive);
            Check("WebApps：跳过已退出 PID，优先选新鲜聚焦实例，反代时优先取回环 clientUrl",
                picked.HasValue && picked.Value.Pid == 202 && picked.Value.LaunchUrl == "http://127.0.0.1:8877/");
            var reusedPid = D("{\"surface\":\"web\",\"pid\":101,\"startedAt\":500,\"url\":\"http://127.0.0.1:3080/\",\"ts\":1999}");
            Check("WebApps：startedAt 不匹配（Windows PID 复用）时判定失效",
                !WebApps.Pick(null, reusedPid, now, alive).HasValue);
            var hostOnly = D("{\"surface\":\"web\",\"pid\":101,\"startedAt\":1805,\"url\":\"http://127.0.0.1:54321/?token=secret\",\"title\":\"DeepSeek Harness\",\"ts\":1900}");
            var fromHost = WebApps.Pick(null, hostOnly, now, alive);
            Check("WebApps：仅有 host.json 时也能兜底任意动态端口并脱敏",
                fromHost.HasValue && fromHost.Value.Pid == 101 && !fromHost.Value.IsFreshFocused(now) && fromHost.Value.LaunchUrl == "http://127.0.0.1:54321/");
            Check("WebApps：标题识别支持对话后缀、Edge 多标签计数与零宽空格，同时排除教程视频/文章/GitHub 页面",
                WebApps.MatchesWindowTitle("DeepSeek Harness", "DeepSeek Harness")
                && WebApps.MatchesWindowTitle("DeepSeek Harness - Microsoft Edge", "DeepSeek Harness")
                && WebApps.MatchesWindowTitle("DeepSeek Harness - 个人 - Microsoft Edge", "DeepSeek Harness")
                && WebApps.MatchesWindowTitle("DeepSeek Harness — Mozilla Firefox", "DeepSeek Harness")
                && WebApps.MatchWindowTitleRank("项目代码审计 — DeepSeek Harness 和另外 5 个页面 - Work - Microsoft\u200B Edge", "项目代码审计 — DeepSeek Harness") == 0
                && WebApps.MatchWindowTitleRank("项目代码审计 — DeepSeek Harness and 3 more pages - Work - Microsoft Edge", "DeepSeek Harness") == 1
                && WebApps.MatchWindowTitleRank("新对话 — DeepSeek Harness - Google Chrome", "项目代码审计 — DeepSeek Harness") == 1
                && !WebApps.MatchesWindowTitle("DeepSeek Harness 教程 - bilibili - Microsoft Edge", "DeepSeek Harness")
                && !WebApps.MatchesWindowTitle("某篇文章 - DeepSeek Harness - 知乎 - Microsoft Edge", "DeepSeek Harness")
                && !WebApps.MatchesWindowTitle("GitHub - deepseek-ai/deepseek-harness: DeepSeek Harness", "DeepSeek Harness")
                && !WebApps.MatchesWindowTitle("如何安装 DeepSeek Harness - 知乎", "DeepSeek Harness"));
            Check("WebApps：UIA 标签栏名称匹配自动剥离内存/静音/睡眠状态并区分精确与通用优先级，拒绝教程标签",
                WebApps.MatchTabTitleRank("项目代码审计 — DeepSeek Harness - 内存使用量 - 42.5 MB", "项目代码审计 — DeepSeek Harness") == 0
                && WebApps.MatchTabTitleRank("新对话 — DeepSeek Harness - Memory usage - 64 MB", "项目代码审计 — DeepSeek Harness") == 1
                && WebApps.MatchTabTitleRank("DeepSeek Harness - 声音已静音", "项目代码审计 — DeepSeek Harness") == 1
                && WebApps.MatchTabTitleRank("DeepSeek Harness - メモリ使用量 - 38.2 MB", "DeepSeek Harness") == 0
                && WebApps.MatchTabTitleRank("DeepSeek Harness - 完整教程", "DeepSeek Harness") == int.MaxValue
                && WebApps.MatchTabTitleRank("哔哩哔哩 - 内存使用量 - 37.5 MB", "DeepSeek Harness") == int.MaxValue);
            Check("WebApps：非浏览器进程永不命中；普通网页标题且未聚焦不命中；标题命中或聚焦命中",
                !WebApps.MatchesForeground("notepad.exe", "DeepSeek Harness", picked, now)
                && !WebApps.MatchesForeground("msedge.exe", "GitHub - Microsoft Edge", fromHost, now)
                && !WebApps.MatchesForeground("msedge.exe", "DeepSeek Harness 教程 - bilibili", fromHost, now)
                && WebApps.MatchesForeground("msedge.exe", "DeepSeek Harness - Microsoft Edge", fromHost, now)
                && WebApps.MatchesForeground("chrome.exe", "新标签页", picked, now));
            Check("WebApps：点击唤起归属判断不误伤其他桌面客户端",
                WebApps.ShouldActivateDeepSeekWeb("qwen", "deepseek", "qwen", false)
                && !WebApps.ShouldActivateDeepSeekWeb("claude", "claude-desktop", "claude", true)
                && WebApps.ShouldActivateDeepSeekWeb("deepseek", null, "deepseek", true)
                && WebApps.ShouldActivateDeepSeekWeb("qwen", null, "qwen", false)
                && !WebApps.ShouldActivateDeepSeekWeb("claude", null, "claude", true));
            Check("WebApps：开始菜单快捷方式匹配 npx/dsh web 启动器并拒绝浏览器 PWA 与安装/卸载程序",
                WebApps.MatchLauncherRank("Deepseek-Harness", @"H:\nodejs\npx.cmd", "--verbose @deepseek-ai/dsh web", "Microsoft.AutoGenerated.{123}") == 0
                && WebApps.MatchLauncherRank("DeepSeek Harness", @"C:\Users\u\AppData\Roaming\npm\dsh.cmd", "--profile web --port 8877", "id-2") == 0
                && WebApps.MatchLauncherRank("DeepSeek-Harness", @"H:\scripts\start-dsh.bat", "", "id-3") == 1
                && WebApps.MatchLauncherRank("DeepSeek Harness", @"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", "--app=http://127.0.0.1:3080", "id-4") == int.MaxValue
                && WebApps.MatchLauncherRank("DeepSeek Harness", @"C:\Users\u\AppData\Local\Programs\DeepSeek Harness\DeepSeek Harness.exe", "", "id-8") == int.MaxValue
                && WebApps.MatchLauncherRank("DeepSeek Harness Uninstall", @"H:\dsh\unins000.exe", "", "id-5") == int.MaxValue
                && WebApps.MatchLauncherRank("DeepSeek Harness", @"C:\Windows\System32\cmd.exe", "/c echo hi", "id-6") == int.MaxValue
                && WebApps.MatchLauncherRank("Other App", @"H:\nodejs\npx.cmd", "@deepseek-ai/dsh web", "id-7") == int.MaxValue);
            var snap = new ClientSnapshot();
            snap.AddWeb("deepseek", 0);
            snap.AddWeb("deepseek", 4242);
            Check("ClientSnapshot.AddWeb：存活 Web PID 计入 Present/Running/Desktops 并生成配对键",
                snap.Present.Contains("deepseek") && snap.Running.Contains("deepseek")
                && snap.Desktops.Contains(4242) && snap.Desktops.Count == 1
                && snap.Keys(new List<string> { "deepseek", "claude" }).SequenceEqual(new[] { "claude@deepseek", "deepseek@deepseek" }));
        }

        Console.WriteLine(fails == 0 ? "全部通过" : $"{fails} 项失败");
        return fails == 0 ? 0 : 1;
    }

    // 两段 JSON 一样（对象不看键的顺序，数字按值比）
    static bool SameJson(JsonElement a, JsonElement b)
    {
        if (a.ValueKind != b.ValueKind) return false;
        switch (a.ValueKind)
        {
            case JsonValueKind.Object:
                var pa = a.EnumerateObject().ToDictionary(p => p.Name, p => p.Value);
                var pb = b.EnumerateObject().ToDictionary(p => p.Name, p => p.Value);
                return pa.Count == pb.Count && pa.All(kv => pb.TryGetValue(kv.Key, out var v) && SameJson(kv.Value, v));
            case JsonValueKind.Array:
                var la = a.EnumerateArray().ToList(); var lb = b.EnumerateArray().ToList();
                return la.Count == lb.Count && la.Zip(lb, SameJson).All(x => x);
            case JsonValueKind.Number: return a.GetDecimal() == b.GetDecimal();
            case JsonValueKind.String: return a.GetString() == b.GetString();
            default: return true;
        }
    }

    // 把 JSON 转成和 Windows 上 JavaScriptSerializer 一样的形状：对象 → Dictionary，数组 → object[]，整数 → int，小数 → decimal
    static object Js(JsonElement e) => e.ValueKind switch
    {
        JsonValueKind.Object => e.EnumerateObject().ToDictionary(p => p.Name, p => Js(p.Value)),
        JsonValueKind.Array => e.EnumerateArray().Select(Js).ToArray(),
        JsonValueKind.String => e.GetString(),
        JsonValueKind.Number => e.TryGetInt32(out var i) ? (object)i : e.GetDecimal(),
        JsonValueKind.True => true,
        JsonValueKind.False => false,
        _ => null,
    };
}
