using System;
using System.Collections.Generic;
using System.Linq;

namespace CrossPet
{
    /// <summary>
    /// 识别与唤起本机运行的 Web 版 AI（如 DeepSeek Harness 的 dsh web）。
    /// 全链路零硬编码端口，完全依据状态文件里的动态地址与存活 PID 判断。
    /// </summary>
    static class WebApps
    {
        public const string DefaultDeepSeekTitle = "DeepSeek Harness";
        public const double FocusStaleSeconds = 45.0;
        public const double MaxClockSkewSeconds = 10.0;

        public static readonly string[] DefaultBrowsers =
        {
            "msedge.exe", "chrome.exe", "firefox.exe", "brave.exe",
            "vivaldi.exe", "opera.exe", "arc.exe", "zen.exe",
        };

        public static bool IsBrowser(string exe) =>
            !string.IsNullOrWhiteSpace(exe) && DefaultBrowsers.Any(b => string.Equals(b, exe.Trim(), StringComparison.OrdinalIgnoreCase));

        /// <summary>仅放行绝对 http/https 且不含 userinfo 的 URL，并剥离 query 与 fragment，防止任意协议执行或凭据带出。</summary>
        public static string SafeHttpUrl(string raw)
        {
            if (string.IsNullOrWhiteSpace(raw)) return null;
            if (!Uri.TryCreate(raw.Trim(), UriKind.Absolute, out var uri)) return null;
            if (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps) return null;
            if (!string.IsNullOrEmpty(uri.UserInfo)) return null;
            return uri.GetLeftPart(UriPartial.Path);
        }

        public static bool IsLoopbackUrl(string raw)
        {
            var safe = SafeHttpUrl(raw);
            if (safe == null) return false;
            var host = new Uri(safe).Host.Trim('[', ']').ToLowerInvariant();
            if (host == "localhost" || host.EndsWith(".localhost", StringComparison.Ordinal) || host == "::1" || host == "0:0:0:0:0:0:0:1") return true;
            return host.StartsWith("127.", StringComparison.Ordinal) || host.StartsWith("::ffff:127.", StringComparison.Ordinal);
        }

        public static readonly string[] TitleSeparators =
        {
            " - ", " — ", " – ", " | ", " · ",
        };

        /// <summary>收紧为精确匹配（PWA 独立窗口）或前缀 + 浏览器常见分隔符匹配，避免把教程视频/文章/GitHub 页面误判为 DSH。</summary>
        public static bool MatchesWindowTitle(string windowTitle, string expectedTitle)
        {
            if (string.IsNullOrWhiteSpace(windowTitle)) return false;
            var expected = string.IsNullOrWhiteSpace(expectedTitle) ? DefaultDeepSeekTitle : expectedTitle.Trim();
            var actual = windowTitle.TrimStart();
            if (!actual.StartsWith(expected, StringComparison.OrdinalIgnoreCase)) return false;
            if (actual.Length == expected.Length) return true;
            var rest = actual.Substring(expected.Length);
            return TitleSeparators.Any(sep => rest.StartsWith(sep, StringComparison.Ordinal));
        }

        public struct WebInstance
        {
            public int Pid;
            public double StartedAt;
            public string Profile;
            public string Url;
            public string ClientUrl;
            public string Title;
            public bool Focused;
            public double Ts;

            public bool IsFreshFocused(double nowSec) =>
                Focused && nowSec - Ts >= -MaxClockSkewSeconds && nowSec - Ts <= FocusStaleSeconds;

            public string MatchTitle => string.IsNullOrWhiteSpace(Title) ? DefaultDeepSeekTitle : Title;

            /// <summary>本机反代（例如前端 8877 → 后端 3080）优先打开浏览器实际访问的回环 clientUrl。</summary>
            public string LaunchUrl =>
                (IsLoopbackUrl(ClientUrl) ? SafeHttpUrl(ClientUrl) : null) ?? SafeHttpUrl(Url);
        }

        static string Str(Dictionary<string, object> d, string key) =>
            d != null && d.TryGetValue(key, out var v) ? v as string : null;

        static bool Bool(Dictionary<string, object> d, string key) =>
            d != null && d.TryGetValue(key, out var v) && v is bool b && b;

        static double Num(Dictionary<string, object> d, string key)
        {
            if (d == null || !d.TryGetValue(key, out var v) || v == null) return 0;
            try { return Convert.ToDouble(v, System.Globalization.CultureInfo.InvariantCulture); }
            catch { return 0; }
        }

        static int Int(Dictionary<string, object> d, string key)
        {
            var n = Num(d, key);
            return n > 0 && n <= int.MaxValue ? (int)Math.Truncate(n) : 0;
        }

        static WebInstance ParseEntry(int pid, Dictionary<string, object> d, bool allowFocused) => new WebInstance
        {
            Pid = pid,
            StartedAt = Num(d, "startedAt"),
            Profile = Str(d, "profile") ?? "web",
            Url = SafeHttpUrl(Str(d, "url")),
            ClientUrl = SafeHttpUrl(Str(d, "clientUrl")),
            Title = Str(d, "title") ?? DefaultDeepSeekTitle,
            Focused = allowFocused && Bool(d, "focused"),
            Ts = Num(d, "ts"),
        };

        /// <summary>从焦点快照与宿主路由文件中选出最优先的存活 Web 实例（新鲜聚焦优先，其次按时间戳最新）。</summary>
        public static WebInstance? Pick(Dictionary<string, object> focusJson, Dictionary<string, object> hostJson, double nowSec, Func<int, double, bool> isAlive)
        {
            var byPid = new Dictionary<int, WebInstance>();
            if (focusJson != null)
            {
                if (focusJson.TryGetValue("instances", out var rawMap) && rawMap is Dictionary<string, object> map)
                {
                    foreach (var kv in map)
                    {
                        if (!int.TryParse(kv.Key, out var pid) || pid <= 0) continue;
                        if (!(kv.Value is Dictionary<string, object> item)) continue;
                        var inst = ParseEntry(pid, item, true);
                        if (isAlive(pid, inst.StartedAt)) byPid[pid] = inst;
                    }
                }
                else
                {
                    var pid = Int(focusJson, "pid");
                    if (pid > 0)
                    {
                        var inst = ParseEntry(pid, focusJson, true);
                        if (isAlive(pid, inst.StartedAt)) byPid[pid] = inst;
                    }
                }
            }
            if (HasWebRecord(hostJson))
            {
                var pid = Int(hostJson, "pid");
                if (pid > 0 && !byPid.ContainsKey(pid))
                {
                    var inst = ParseEntry(pid, hostJson, false);
                    if (isAlive(pid, inst.StartedAt)) byPid[pid] = inst;
                }
            }
            if (byPid.Count == 0) return null;
            return byPid.Values
                .OrderByDescending(i => i.IsFreshFocused(nowSec))
                .ThenByDescending(i => i.Ts)
                .First();
        }

        public static bool HasWebRecord(Dictionary<string, object> hostJson) =>
            string.Equals(Str(hostJson, "surface"), "web", StringComparison.OrdinalIgnoreCase);

        /// <summary>双重校验：仅当前台是浏览器，且存在新鲜焦点心跳或窗口标题精确/前缀命中时，判定前台为 DeepSeek Harness Web。</summary>
        public static bool MatchesForeground(string exe, string windowTitle, WebInstance? active, double nowSec)
        {
            if (!IsBrowser(exe) || !active.HasValue) return false;
            if (active.Value.IsFreshFocused(nowSec)) return true;
            return MatchesWindowTitle(windowTitle, active.Value.MatchTitle);
        }

        public static readonly string[] LauncherExes =
        {
            "dsh.cmd", "dsh.exe", "dsh", "npx.cmd", "npx", "node.exe",
            "npm.cmd", "pnpm.cmd", "cmd.exe", "powershell.exe", "pwsh.exe", "wt.exe",
        };

        public static readonly string[] LauncherScriptExts =
        {
            ".bat", ".cmd", ".ps1", ".exe",
        };

        static string NormalizeName(string s)
        {
            if (string.IsNullOrWhiteSpace(s)) return "";
            var chars = new char[s.Length];
            var n = 0;
            foreach (var ch in s) if (char.IsLetterOrDigit(ch)) chars[n++] = char.ToLowerInvariant(ch);
            return new string(chars, 0, n);
        }

        static bool HasToken(string text, string token) =>
            !string.IsNullOrEmpty(text)
            && System.Text.RegularExpressions.Regex.IsMatch(text, @"(?<![a-zA-Z0-9_-])" + System.Text.RegularExpressions.Regex.Escape(token) + @"(?![a-zA-Z0-9_-])",
                System.Text.RegularExpressions.RegexOptions.IgnoreCase);

        static bool LooksLikeSetupOrUninstall(string s) =>
            !string.IsNullOrWhiteSpace(s)
            && System.Text.RegularExpressions.Regex.IsMatch(s, @"(?<![a-zA-Z])(unins\d*|uninstall|setup|installer|updater)(?![a-zA-Z])",
                System.Text.RegularExpressions.RegexOptions.IgnoreCase);

        /// <summary>
        /// 匹配开始菜单 / shell:AppsFolder 中用于启动 dsh web 的快捷方式（例如 npx.cmd --verbose @deepseek-ai/dsh web、
        /// dsh.cmd web 或自定义批处理）。不匹配浏览器 PWA（后端未跑时只开网页会报错）以及安装/卸载程序。
        /// </summary>
        public static int MatchLauncherRank(string label, string target, string arguments, string appId)
        {
            if (string.IsNullOrWhiteSpace(appId) || string.IsNullOrWhiteSpace(target)) return int.MaxValue;
            if (target.IndexOfAny(System.IO.Path.GetInvalidPathChars()) >= 0) return int.MaxValue;
            if (LooksLikeSetupOrUninstall(label) || LooksLikeSetupOrUninstall(target) || LooksLikeSetupOrUninstall(arguments))
                return int.MaxValue;
            var fileName = System.IO.Path.GetFileName(target).ToLowerInvariant();
            if (IsBrowser(fileName)) return int.MaxValue;
            var normLabel = NormalizeName(label);
            if (!normLabel.StartsWith("deepseekharness", StringComparison.Ordinal)) return int.MaxValue;
            var args = arguments ?? "";
            if (LauncherExes.Contains(fileName))
            {
                var mentionsDsh = fileName.StartsWith("dsh", StringComparison.Ordinal)
                    || args.IndexOf("@deepseek-ai/dsh", StringComparison.OrdinalIgnoreCase) >= 0
                    || HasToken(args, "dsh");
                if (mentionsDsh && HasToken(args, "web")) return 0;
                return int.MaxValue;
            }
            var ext = System.IO.Path.GetExtension(fileName);
            if (LauncherScriptExts.Contains(ext) && (normLabel == "deepseekharness" || normLabel == "deepseekharnessweb"))
                return 1;
            return int.MaxValue;
        }

        /// <summary>点击桌宠时是否应尝试切回或打开 DeepSeek Harness Web。</summary>
        public static bool ShouldActivateDeepSeekWeb(string character, string client, string hostCharacter, bool hasDesktopCandidates)
        {
            if (string.Equals(client, "deepseek", StringComparison.OrdinalIgnoreCase)) return true;
            if (!string.IsNullOrEmpty(client)) return false;
            if (string.Equals(character, "deepseek", StringComparison.OrdinalIgnoreCase)) return true;
            return !hasDesktopCandidates && !string.IsNullOrEmpty(hostCharacter)
                && string.Equals(character, hostCharacter, StringComparison.OrdinalIgnoreCase);
        }
    }
}
