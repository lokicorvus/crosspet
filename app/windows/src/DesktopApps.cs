using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;

namespace CrossPet
{
    static class DesktopApps
    {
        /// <summary>能用好几家模型的程序，没有会话时默认由谁演</summary>
        public static readonly Dictionary<string, string> HostDefaults = new Dictionary<string, string> { ["zcode"] = "glm", ["qwen"] = "qwen", ["qoder"] = "qwen", ["trae"] = "doubao", ["minimax"] = "minimax" };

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
