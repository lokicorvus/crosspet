using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;

namespace CrossPet
{
    static class DesktopApps
    {
        /// <summary>能用好几家模型的程序，没有会话时默认由谁演</summary>
        public static readonly Dictionary<string, string> HostDefaults = new Dictionary<string, string> { ["workbuddy"] = "hunyuan", ["zcode"] = "glm", ["qwen"] = "qwen", ["qoder"] = "qwen", ["trae"] = "doubao", ["minimax"] = "minimax" };

        // 有客户端归属时按客户端找；没有归属（例如手动集合）才用角色的桌面程序，
        // 后面再接默认由她演的宿主（GLM 自己没有桌面程序，开 ZCode）。
        public static List<string> Candidates(string character, string client, Dictionary<string, object> map)
        {
            var matches = new List<string>(); var hosts = new List<string>();
            if (map == null || string.IsNullOrEmpty(character) || client == "claude-cli") return matches;
            foreach (var entry in map)
            {
                if (!(entry.Value is string host) || string.IsNullOrWhiteSpace(host)) continue;
                var exe = entry.Key.ToLowerInvariant();
                if (!exe.EndsWith(".exe", StringComparison.Ordinal) || exe.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0) continue;
                if (string.IsNullOrEmpty(client) ? host == character : RunningClient.Of(exe, host, true) == client)
                    matches.Add(exe);
                else if (string.IsNullOrEmpty(client) && HostDefaults.TryGetValue(host, out var d) && d == character)
                    hosts.Add(exe);
            }
            // Codex 和新版 ChatGPT 共用客户端标识，优先选新版桌面窗口。
            return matches.OrderByDescending(exe => exe == "chatgpt.exe").Concat(hosts).Distinct().ToList();
        }

        // 普通快捷方式按 AI 进程表认，商店应用和用启动器的客户端还可以按完整显示名认。
        // 刻意不做子串匹配，避免列出卸载器、浏览器配置与同名辅助工具。
        internal static bool IsAITarget(string name, string exe, ISet<string> mapped, ISet<string> names) =>
            (!string.IsNullOrEmpty(exe) && (mapped.Contains(exe) || names.Contains(Path.GetFileNameWithoutExtension(exe))))
            || names.Contains(name.Trim());

        // 路径只来自系统文件选择器。只接受本机绝对路径的 exe，拒绝网址、脚本、参数和网络共享。
        internal static bool LocalExecutable(string path) =>
            !string.IsNullOrWhiteSpace(path) && path.Length > 3 && char.IsLetter(path[0])
            && path[1] == ':' && path[2] == '\\' && path.IndexOf(':', 2) < 0
            && path.IndexOfAny(new[] { '"', '\r', '\n', '\0' }) < 0
            && path.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)
            && !path.EndsWith(@"\CrossPet.exe", StringComparison.OrdinalIgnoreCase);

        /// <summary>设置「打开哪个应用」里列不列这一项：程序和商店应用才列，网址、说明文档、卸载程序不列。
        /// exe：用来找已经开着的窗口；带参数的快捷方式（浏览器里的网页应用、Update.exe 启动器）认不准是哪个窗口，留空，每次交给系统打开</summary>
        internal static bool Listable(string label, string target, string arguments, string appId, out string exe)
        {
            exe = "";
            if (string.IsNullOrWhiteSpace(appId) || string.IsNullOrWhiteSpace(label)) return false;
            if (label.IndexOf("uninstall", StringComparison.OrdinalIgnoreCase) >= 0 || label.Contains("卸载") || label.Contains("解除安裝")) return false;
            if (string.IsNullOrEmpty(target))
            {
                if (!appId.Contains("!")) return false;
                exe = label.ToLowerInvariant() + ".exe";   // 打包应用没有 exe 路径，按显示名猜（和 MatchRank 一样）；猜错了就是找不到窗口，照样能打开
                return true;
            }
            if (!target.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) || target.IndexOfAny(Path.GetInvalidPathChars()) >= 0) return false;
            if (string.IsNullOrEmpty(arguments)) exe = target.Substring(target.LastIndexOfAny(new[] { '\\', '/' }) + 1).ToLowerInvariant();
            return true;
        }

        internal static int MatchRank(List<string> candidates, string label, string target, string arguments, string appId)
        {
            if (string.IsNullOrWhiteSpace(appId)) return int.MaxValue;
            int rank;
            if (string.IsNullOrEmpty(target))
            {
                // 打包应用的快捷方式通常没有 exe 路径。
                rank = candidates.IndexOf((label ?? "").ToLowerInvariant() + ".exe");
            }
            else
            {
                if (target.IndexOfAny(Path.GetInvalidPathChars()) >= 0) return int.MaxValue;
                var exe = Path.GetFileName(target).ToLowerInvariant();
                rank = candidates.IndexOf(exe);
                // 同一 exe 的配置文件、网页应用等快捷方式也会出现在列表里。
                if (!string.IsNullOrEmpty(arguments)
                    && !string.Equals(appId, Path.GetFileNameWithoutExtension(exe), StringComparison.OrdinalIgnoreCase))
                    return int.MaxValue;
            }
            return rank < 0 ? int.MaxValue : rank;
        }
    }
}
