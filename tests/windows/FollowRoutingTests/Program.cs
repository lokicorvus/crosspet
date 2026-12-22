using System;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using CrossPet;

sealed class Fixture : IDisposable
{
    public readonly string Root = Path.Combine(Path.GetTempPath(), "crosspet-follow-" + Guid.NewGuid().ToString("N"));
    public readonly Pet Pet = new Pet();
    long stamp = DateTime.UtcNow.Ticks;
    public Fixture()
    {
        Directory.CreateDirectory(Root);
        Store.State = Root;
        Store.AppMap = Path.Combine(Root, "apps.json");
        Store.Settings = new System.Collections.Generic.Dictionary<string, object> { ["followApps"] = true, ["followEvents"] = true };
        File.WriteAllText(Store.AppMap, "{\"cursor.exe\":\"cursor\"}");
        Native.Exe = "terminal.exe";
        Native.Title = "";
        Native.Alive = (_, __) => true;
    }
    public void Host(string role)
    {
        var path = Path.Combine(Root, "cursor-host.json");
        File.WriteAllText(path, Store.Json.Serialize(new { character = role }));
        File.SetLastWriteTimeUtc(path, new DateTime(stamp += TimeSpan.TicksPerSecond, DateTimeKind.Utc));
    }
    public void State(string role)
    {
        var path = Path.Combine(Root, role + "-state.json");
        File.WriteAllText(path, Store.Json.Serialize(new { pose = "reading", @event = "PreToolUse", ts = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() / 1000.0 }));
        File.SetLastWriteTimeUtc(path, new DateTime(stamp += TimeSpan.TicksPerSecond, DateTimeKind.Utc));
    }
    public void Dispose() { try { Directory.Delete(Root, true); } catch { } }
}

static class Program
{
    static int passed, failed;
    static void Equal(string expected, string actual)
    {
        if (expected != actual) throw new Exception("expected " + expected + ", actual " + actual);
    }
    static void Count(int expected, int actual)
    {
        if (expected != actual) throw new Exception("expected count " + expected + ", actual " + actual);
    }
    static async Task Complete(Pet pet, int index, bool allowed = true)
    {
        pet.Requests[index].Reply.SetResult(allowed ? "\"ok\"" : "\"blocked\"");
        await Task.Delay(30);
    }
    static async Task Check(string name, Func<Task> body)
    {
        try { await body(); passed++; Console.WriteLine("PASS " + name); }
        catch (Exception error) { failed++; Console.WriteLine("FAIL " + name + ": " + error.Message); }
    }

    static async Task<int> Main()
    {
        await Check("first Cursor host record immediately replaces fallback", () => {
            using (var f = new Fixture()) {
                Native.Exe = "cursor.exe"; f.Pet.Activate(); Equal("gpt", f.Pet.Selected);
                f.Host("grok"); f.Pet.Tick(); Equal("grok", f.Pet.Selected);
            } return Task.CompletedTask;
        });
        await Check("unchanged host route does not repeatedly reselect", () => {
            using (var f = new Fixture()) {
                Native.Exe = "cursor.exe"; f.Host("grok"); f.Pet.Tick();
                f.Pet.Choose("claude"); f.Pet.Tick(); Equal("claude", f.Pet.Selected);
            } return Task.CompletedTask;
        });
        await Check("changed Cursor route follows its new model", () => {
            using (var f = new Fixture()) {
                Native.Exe = "cursor.exe"; f.Host("grok"); f.Pet.Tick();
                f.Host("deepseek"); f.Pet.Tick(); Equal("deepseek", f.Pet.Selected);
            } return Task.CompletedTask;
        });
        await Check("B then C evaluations only apply newest event when B returns first", async () => {
            using (var f = new Fixture()) {
                f.State("claude"); f.Pet.Tick(); f.State("deepseek"); f.Pet.Tick(); Count(2, f.Pet.Requests.Count);
                await Complete(f.Pet, 0); Equal("gpt", f.Pet.Selected);
                await Complete(f.Pet, 1); Equal("deepseek", f.Pet.Selected);
            }
        });
        await Check("B then C evaluations only apply newest event when C returns first", async () => {
            using (var f = new Fixture()) {
                f.State("claude"); f.Pet.Tick(); f.State("deepseek"); f.Pet.Tick();
                await Complete(f.Pet, 1); await Complete(f.Pet, 0); Equal("deepseek", f.Pet.Selected);
            }
        });
        await Check("new event for current A cancels pending B", async () => {
            using (var f = new Fixture()) {
                f.State("claude"); f.Pet.Tick(); f.State("gpt"); f.Pet.Tick();
                Count(1, f.Pet.Requests.Count); await Complete(f.Pet, 0); Equal("gpt", f.Pet.Selected);
            }
        });
        await Check("manual A to B to A rejects stale request", async () => {
            using (var f = new Fixture()) {
                f.State("claude"); f.Pet.Tick(); f.Pet.Choose("deepseek"); f.Pet.Choose("gpt");
                await Complete(f.Pet, 0); Equal("gpt", f.Pet.Selected);
            }
        });
        await Check("manual choice of current A rejects stale request", async () => {
            using (var f = new Fixture()) {
                f.State("claude"); f.Pet.Tick(); f.Pet.Choose("gpt");
                await Complete(f.Pet, 0); Equal("gpt", f.Pet.Selected);
            }
        });
        await Check("same executable host route changed before callback is rechecked", async () => {
            using (var f = new Fixture()) {
                f.Pet.Catalog.RemoveAll(c => c.id == "gpt"); f.Pet.Choose("claude"); Native.Exe = "cursor.exe";
                f.State("deepseek"); f.Pet.Tick(); Count(1, f.Pet.Requests.Count);
                f.Host("grok"); await Complete(f.Pet, 0); Equal("claude", f.Pet.Selected);
            }
        });
        await Check("foreground executable change cancels request", async () => {
            using (var f = new Fixture()) {
                f.State("claude"); f.Pet.Tick(); Native.Exe = "cursor.exe";
                await Complete(f.Pet, 0); Equal("gpt", f.Pet.Selected);
            }
        });
        await Check("following setting change cancels request", async () => {
            using (var f = new Fixture()) {
                f.State("claude"); f.Pet.Tick(); Store.Settings["followEvents"] = false;
                await Complete(f.Pet, 0); Equal("gpt", f.Pet.Selected);
            }
        });
        await Check("unrelated background host route does not cancel pending terminal event", async () => {
            using (var f = new Fixture()) {
                f.State("claude"); f.Pet.Tick();
                File.WriteAllText(Path.Combine(f.Root,"workbuddy-host.json"),"{\"character\":\"deepseek\"}");
                f.Pet.Tick(); Count(1, f.Pet.Requests.Count);
                await Complete(f.Pet, 0); Equal("claude", f.Pet.Selected);
            }
        });
        await Check("reload and ready again cancel old page callback", async () => {
            using (var f = new Fixture()) {
                f.State("claude"); f.Pet.Tick(); f.Pet.Reload(); f.Pet.ReadyAgain();
                await Complete(f.Pet, 0); Equal("gpt", f.Pet.Selected);
            }
        });
        await Check("fixed character ignores foreground and events; manual switch re-fixes", async () => {
            using (var f = new Fixture()) {
                Store.Settings["soloPet"] = "gpt";
                f.Host("grok"); Native.Exe = "cursor.exe"; f.Pet.Activate(); Equal("gpt", f.Pet.Selected);
                f.State("claude"); f.Pet.Tick(); Count(0, f.Pet.Requests.Count); Equal("gpt", f.Pet.Selected);
                f.Pet.Choose("claude"); Equal("claude", f.Pet.Selected); Equal("claude", (string)Store.Settings["soloPet"]); Count(1, f.Pet.MultiPushes);
                f.Pet.MultiPetsOn = true; f.Pet.Choose("gpt"); Equal("claude", (string)Store.Settings["soloPet"]);   // 几个 AI 各显示一只时不生效，也不改它
                await Task.CompletedTask;
            }
        });
        await Check("fixing a character cancels a pending event switch", async () => {
            using (var f = new Fixture()) {
                f.State("claude"); f.Pet.Tick(); Store.Settings["soloPet"] = "gpt";
                await Complete(f.Pet, 0); Equal("gpt", f.Pet.Selected);
            }
        });
        await Check("browser switching to DeepSeek Harness web tab follows its routed model and sets frontIsAI", () => {
            using (var f = new Fixture()) {
                var now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
                File.WriteAllText(Path.Combine(f.Root, "deepseek-host.json"),
                    Store.Json.Serialize(new { character = "deepseek", surface = "web", pid = 4242, url = "http://127.0.0.1:8877/", title = "DeepSeek Harness", ts = now }));
                Native.Exe = "msedge.exe";
                Native.Title = "GitHub - Microsoft Edge";
                f.Pet.Activate();
                Equal("gpt", f.Pet.Selected);
                if (f.Pet.FrontIsAI) throw new Exception("ordinary web tab should not be frontIsAI");
                // 同窗口切到 DeepSeek Harness 标签页（不换 hwnd，仅靠 Poll）
                Native.Title = "DeepSeek Harness - Microsoft Edge";
                f.Pet.Tick();
                Equal("deepseek", f.Pet.Selected);
                if (!f.Pet.FrontIsAI) throw new Exception("DeepSeek web tab should be frontIsAI");
                // 切回普通标签页后清除 frontIsAI
                Native.Title = "Bilibili - Microsoft Edge";
                f.Pet.Tick();
                if (f.Pet.FrontIsAI) throw new Exception("leaving DeepSeek web tab should clear frontIsAI");
            } return Task.CompletedTask;
        });
        await Check("soloPet keeps fixed character on DeepSeek Harness web tab while preserving frontIsAI", () => {
            using (var f = new Fixture()) {
                var now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
                Store.Settings["soloPet"] = "gpt";
                File.WriteAllText(Path.Combine(f.Root, "deepseek-host.json"),
                    Store.Json.Serialize(new { character = "deepseek", surface = "web", pid = 4242, url = "http://127.0.0.1:3080/", title = "DeepSeek Harness", ts = now }));
                Native.Exe = "msedge.exe";
                Native.Title = "DeepSeek Harness - Microsoft Edge";
                f.Pet.Tick();
                Equal("gpt", f.Pet.Selected);
                if (!f.Pet.FrontIsAI) throw new Exception("DeepSeek web tab should still mark frontIsAI when soloPet is set");
            } return Task.CompletedTask;
        });
        await Check("deepseek-web-focus.json update switches role even without title match and ignores dead pid", () => {
            using (var f = new Fixture()) {
                var now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
                File.WriteAllText(Path.Combine(f.Root, "deepseek-host.json"),
                    Store.Json.Serialize(new { character = "claude", surface = "web", pid = 5151, url = "http://127.0.0.1:3080/", ts = now }));
                File.WriteAllText(Path.Combine(f.Root, "deepseek-web-focus.json"),
                    Store.Json.Serialize(new { focused = true, pid = 5151, url = "http://127.0.0.1:3080/", clientUrl = "http://127.0.0.1:8877/", title = "DeepSeek Harness", ts = now }));
                Native.Exe = "chrome.exe";
                Native.Title = "自定义标题";
                f.Pet.Tick();
                Equal("claude", f.Pet.Selected);
                if (!f.Pet.FrontIsAI) throw new Exception("focused probe should mark frontIsAI");
                // 进程退出后失效
                Native.Alive = (_, __) => false;
                f.Pet.Tick();
                if (f.Pet.FrontIsAI) throw new Exception("dead pid should clear frontIsAI");
            } return Task.CompletedTask;
        });
        await Check("FollowTo receives raw browser exe (not '(web)' label) so multi-pet verification succeeds", () => {
            using (var f = new Fixture()) {
                var now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
                File.WriteAllText(Path.Combine(f.Root, "deepseek-host.json"),
                    Store.Json.Serialize(new { character = "deepseek", surface = "web", pid = 4242, startedAt = now - 5, url = "http://127.0.0.1:3080/", ts = now }));
                Native.Exe = "msedge.exe";
                Native.Title = "DeepSeek Harness - Microsoft Edge";
                f.Pet.Activate();
                Equal("deepseek", f.Pet.Selected);
                Equal("msedge.exe", f.Pet.LastFollowExe);
                Equal("msedge.exe (web)", f.Pet.LastFollowVia);
            } return Task.CompletedTask;
        });
        await Check("15s focus heartbeat does not override manual character selection while PID and match stay unchanged", () => {
            using (var f = new Fixture()) {
                var now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
                var focusPath = Path.Combine(f.Root, "deepseek-web-focus.json");
                File.WriteAllText(Path.Combine(f.Root, "deepseek-host.json"),
                    Store.Json.Serialize(new { character = "deepseek", surface = "web", pid = 5151, startedAt = now - 10, url = "http://127.0.0.1:3080/", ts = now }));
                File.WriteAllText(focusPath,
                    Store.Json.Serialize(new { focused = true, pid = 5151, startedAt = now - 10, url = "http://127.0.0.1:3080/", title = "DeepSeek Harness", ts = now }));
                Native.Exe = "msedge.exe";
                Native.Title = "DeepSeek Harness - Microsoft Edge";
                f.Pet.Tick();
                Equal("deepseek", f.Pet.Selected);
                f.Pet.Choose("claude");
                // 模拟 15 秒心跳刷新 ts 和 mtime
                File.WriteAllText(focusPath,
                    Store.Json.Serialize(new { focused = true, pid = 5151, startedAt = now - 10, url = "http://127.0.0.1:3080/", title = "DeepSeek Harness", ts = now + 15 }));
                File.SetLastWriteTimeUtc(focusPath, DateTime.UtcNow.AddSeconds(2));
                f.Pet.Tick();
                Equal("claude", f.Pet.Selected);
                // 切换到另一 PID 的 DSH Web 实例时应重新触发跟随
                File.WriteAllText(focusPath,
                    Store.Json.Serialize(new { focused = true, pid = 6262, startedAt = now - 5, url = "http://127.0.0.1:8877/", title = "DeepSeek Harness", ts = now + 16 }));
                File.SetLastWriteTimeUtc(focusPath, DateTime.UtcNow.AddSeconds(4));
                f.Pet.Tick();
                Equal("deepseek", f.Pet.Selected);
            } return Task.CompletedTask;
        });
        await Check("tutorial video title does not trigger web match and reused PID is ignored", () => {
            using (var f = new Fixture()) {
                var now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
                File.WriteAllText(Path.Combine(f.Root, "deepseek-host.json"),
                    Store.Json.Serialize(new { character = "deepseek", surface = "web", pid = 4242, startedAt = now - 10, url = "http://127.0.0.1:3080/", ts = now }));
                Native.Exe = "msedge.exe";
                Native.Title = "DeepSeek Harness 教程 - bilibili - Microsoft Edge";
                f.Pet.Activate();
                Equal("gpt", f.Pet.Selected);
                if (f.Pet.FrontIsAI) throw new Exception("tutorial video should not be treated as AI");
                Native.Title = "DeepSeek Harness - Microsoft Edge";
                Native.Alive = (pid, started) => pid == 4242 && Math.Abs(started - (now - 500)) <= 15;
                f.Pet.Tick();
                Equal("gpt", f.Pet.Selected);
                if (f.Pet.FrontIsAI) throw new Exception("reused PID with mismatched startedAt must be ignored");
            } return Task.CompletedTask;
        });
        await Check("explicit empty mapping for browser in apps.json disables web follow for that browser", () => {
            using (var f = new Fixture()) {
                var now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
                File.WriteAllText(Store.AppMap, "{\"msedge.exe\":\"\"}");
                File.WriteAllText(Path.Combine(f.Root, "deepseek-host.json"),
                    Store.Json.Serialize(new { character = "deepseek", surface = "web", pid = 4242, url = "http://127.0.0.1:8877/", ts = now }));
                Native.Exe = "msedge.exe";
                Native.Title = "DeepSeek Harness - Microsoft Edge";
                f.Pet.Activate();
                Equal("gpt", f.Pet.Selected);
                if (f.Pet.FrontIsAI) throw new Exception("explicit empty app map entry must win");
            } return Task.CompletedTask;
        });
        await Check("Edge multi-tab conversation window title with zero-width space matches DeepSeek web", () => {
            using (var f = new Fixture()) {
                var now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
                File.WriteAllText(Path.Combine(f.Root, "deepseek-host.json"),
                    Store.Json.Serialize(new { character = "deepseek", surface = "web", pid = 4242, url = "http://127.0.0.1:3080/", title = "项目代码审计 — DeepSeek Harness", ts = now }));
                Native.Exe = "msedge.exe";
                Native.Title = "项目代码审计 — DeepSeek Harness 和另外 5 个页面 - Profile 1 - Microsoft\u200B Edge";
                f.Pet.Activate();
                Equal("deepseek", f.Pet.Selected);
                if (!f.Pet.FrontIsAI) throw new Exception("Edge multi-tab conversation title should be recognized");
            } return Task.CompletedTask;
        });
        Console.WriteLine("RESULT passed=" + passed + " failed=" + failed);
        return failed == 0 ? 0 : 1;
    }
}
