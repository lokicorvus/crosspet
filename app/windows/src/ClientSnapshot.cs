using System;
using System.Collections.Generic;
using System.Linq;

namespace CrossPet
{
    // 一次枚举，三种用途不能混用：退出判断认整个进程；多桌宠排除无窗口的 Claude；
    // 托盘待命只看当前登录会话，且保留曾有窗口、现在缩到托盘的桌面进程。
    sealed class ClientSnapshot
    {
        public readonly HashSet<string> Present = new HashSet<string>();
        public readonly HashSet<string> Running = new HashSet<string>();
        public readonly HashSet<int> Desktops = new HashSet<int>();

        public void Add(string exe, string mapped, int pid, bool hasWindow, bool sameSession, bool seenWindow)
        {
            if (RunningClient.Of(exe, mapped, true) is string client) Present.Add(client);
            if (RunningClient.Of(exe, mapped, hasWindow) is string running) Running.Add(running);
            if (sameSession && RunningClient.DesktopAgent(exe, hasWindow, seenWindow)) Desktops.Add(pid);
        }

        // 本机 Web AI（例如 dsh web）：后端进程存活时计入在跑、退出与待命检测。
        public void AddWeb(string client, int pid)
        {
            if (string.IsNullOrWhiteSpace(client) || pid <= 0) return;
            Present.Add(client);
            Running.Add(client);
            Desktops.Add(pid);
        }

        // 同一个客户端可能用不同家的模型，每个客户端要和所有角色配一遍。
        public List<string> Keys(List<string> ids) =>
            Running.SelectMany(cl => ids.Select(id => id + "@" + cl)).OrderBy(k => k, StringComparer.Ordinal).ToList();
    }
}
