using System;
using System.Collections.Generic;
using System.Linq;

namespace CrossPet
{
    static class RunningClient
    {
        /// <summary>在跑的程序（exe 名，小写）算哪个客户端，要和钩子在会话里写的 client 对得上（不然「程序开着就在」时同一个 AI 出两只）。
        /// Claude 桌面（有窗口的 claude.exe）是 claude-desktop，没窗口的是终端里的 Claude Code，不算（返回 null）；
        /// Codex 和 ChatGPT 都是 codex：OpenAI 把 Codex 程序改名成了 ChatGPT（macOS 上包名还是 com.openai.codex、可执行文件叫 ChatGPT），钩子写的 client 是 codex；
        /// 旧的聊天版（ChatGPT Classic）也算 codex，和 Codex 算同一只（1.3.10-test.1：ChatGPT 开着时多出一只不动的 GPT）；
        /// Antigravity 是 antigravity；其余用它在对照表里的名字（多模型宿主是宿主名，其余是角色名，和钩子写的接入名一致）</summary>
        public static string Of(string exe, string mapped, bool hasWindow)
        {
            switch (exe)
            {
                case "claude.exe": return hasWindow ? "claude-desktop" : null;
                case "codex.exe":
                case "chatgpt.exe": return "codex";
                case "antigravity.exe":
                case "antigravity ide.exe":
                case "agy.exe": return "antigravity";   // 新版 Antigravity 改了程序名（#60）
                default: return mapped;
            }
        }

        // 已按程序对照表筛选。与命令行同名的桌面程序至少见过一次窗口才算，
        // 避免查额度临时拉起的 codex app-server 等唤醒桌宠。缩到托盘后同一进程仍算开着。
        public static bool DesktopAgent(string exe, bool hasWindow, bool seenWindow) =>
            hasWindow || seenWindow || (exe != "codex.exe" && exe != "claude.exe" && exe != "agy.exe");

        /// <summary>上次在、这次不在了的客户端（整个程序关掉了，#60）。第一次扫（before 为 null）不算谁关掉了</summary>
        public static List<string> Quit(HashSet<string> before, HashSet<string> now)
        {
            if (before == null) return new List<string>();
            return before.Where(c => !now.Contains(c)).OrderBy(c => c, StringComparer.Ordinal).ToList();
        }
    }
}
