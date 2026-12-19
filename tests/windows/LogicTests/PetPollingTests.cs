using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using CrossPet;

static class PetPollingTests
{
    public static void Run(Action<string, bool> check)
    {
        var hidden = new ClientSnapshot();
        hidden.Add("claude.exe", "claude", 42, false, true, true);
        check("缩到托盘的 Claude 不触发退出，保留待命识别，不额外叫出桌宠",
            hidden.Present.Contains("claude-desktop") && hidden.Desktops.Contains(42) && hidden.Running.Count == 0);
        var live = new ClientSnapshot();
        live.Add("claude.exe", "claude", 42, true, true, false);
        live.Add("codex.exe", "gpt", 43, false, true, false);
        live.Add("chatgpt.exe", "gpt", 44, true, false, false);
        check("同名命令行、其他登录会话不唤醒桌宠，别名合并且键按角色和客户端稳定排序",
            live.Desktops.SetEquals(new[] { 42 }) &&
            live.Keys(new List<string> { "gpt", "claude" }).SequenceEqual(new[] {
                "claude@claude-desktop", "claude@codex", "gpt@claude-desktop", "gpt@codex" }));
        check("从多只变为单只只通知真正退出的客户端",
            RunningClient.Quit(live.Present, hidden.Present).SequenceEqual(new[] { "codex" }));

        var dir = Path.Combine(Path.GetTempPath(), "crosspet-poll-" + Guid.NewGuid().ToString("N"));
        var state = Path.Combine(dir, "gpt-state.json");
        var client = Path.Combine(dir, "gpt@codex-state.json");
        try
        {
            check("状态目录还没创建", new StateFiles(dir).Find("gpt-state.json") == null);
            Directory.CreateDirectory(dir);
            File.WriteAllText(state, "{}");
            File.WriteAllText(client, "{}");
            var first = new StateFiles(dir);
            check("单轮共享状态元数据，客户端文件可读",
                first.Find("gpt-state.json")?.Length == 2 && first.ClientFiles().Single().FullName == client);
            File.WriteAllText(state, "123");
            check("下一轮能看到原地写入", new StateFiles(dir).Find("gpt-state.json")?.Length == 3);
            File.WriteAllText(state + ".tmp", "1234");
            File.Move(state + ".tmp", state, true);
            File.Delete(client);
            var next = new StateFiles(dir);
            check("原子替换和删除不留旧缓存",
                next.Find("gpt-state.json")?.Length == 4 && next.Find("gpt@codex-state.json") == null);
            for (int n = 0; n < 260; ++n) File.WriteAllText(Path.Combine(dir, n + ".json"), "{}");
            File.WriteAllText(client, "{}");
            var large = new StateFiles(dir);
            check("自定义目录过大仍读取主状态和客户端文件",
                large.Find("gpt-state.json")?.Length == 4 && large.ClientFiles().Any(f => f.FullName == client));
        }
        finally { if (Directory.Exists(dir)) Directory.Delete(dir, true); }
    }
}
