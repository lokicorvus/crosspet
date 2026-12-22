using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

namespace CrossPet
{
    static class Native
    {
        public static string Exe = "terminal.exe";
        public static string Title = "";
        public static Func<int, double, bool> Alive = (_, __) => true;
        public static string ForegroundExe() => Exe;
        public static string ForegroundTitle() => Title;
        public static bool ForegroundIsShell() => false;
        public static bool IsProcessAlive(int pid, double expectedStartedAt = 0) => Alive(pid, expectedStartedAt);
    }

    static class Store
    {
        public static string State, AppMap;
        public static JavaScriptSerializer Json = new JavaScriptSerializer();
        public static Dictionary<string, object> Settings;
        public static Dictionary<string, object> ReadJson(string path)
        {
            try { return Json.DeserializeObject(File.ReadAllText(path)) as Dictionary<string, object>; }
            catch { return null; }
        }
        public static bool Flag(string id) => Settings.TryGetValue(id, out var value) && value is bool b && b;
        public static void SaveSettings() { }
        public static void Log(string line) { }
        public static Dictionary<string, object> Skins => null;
    }

    // 换角色记录、事件记录（反馈用）：这里只验路由，不写文件
    static class Ledger
    {
        public static void Append(string path, IDictionary<string, object> line) { }
    }

    sealed class PendingEval
    {
        public readonly TaskCompletionSource<string> Reply = new TaskCompletionSource<string>();
        public string Code;
    }
    sealed class FakeCore
    {
        public readonly List<PendingEval> Pending = new List<PendingEval>();
        public Task<string> ExecuteScriptAsync(string code)
        {
            if (!code.StartsWith("FollowPolicy.eventSkip(")) return Task.FromResult("null");
            var request = new PendingEval { Code = code };
            Pending.Add(request);
            return request.Reply.Task;
        }
        public void Reload() { }
    }
    sealed class FakeWeb { public FakeCore CoreWebView2 = new FakeCore(); }
    sealed class FakeCompanion { public void UpdateDock() { } }
    sealed class FakeDev { public void Js(string code) { } }

    sealed partial class Pet
    {
        bool ready = true, frontIsAI, frontIsShell, dockOut = false, DsQuotaEnabled = false;
        public bool MultiPetsOn = false;
        public int MultiPushes;
        void PushMultiPets() => MultiPushes++;
        public bool Paused = false;
        string current = "gpt";
        string NotebookOwner => "";
        object dock = null;
        FakeWeb web = new FakeWeb();
        FakeDev dev = null;
        DateTime? codexBusyAt, agyBusyAt;
        readonly Dictionary<string, string> stamps = new Dictionary<string, string>();
        readonly Dictionary<string, (string pose, DateTime at)> lastPose = new Dictionary<string, (string, DateTime)>();
        readonly Dictionary<string, FakeCompanion> companions = new Dictionary<string, FakeCompanion>();
        public string ManifestJson = "{}";
        public List<(string id, string name)> Catalog = new List<(string, string)> {
            ("gpt", "GPT"), ("claude", "Claude"), ("deepseek", "DeepSeek"), ("grok", "Custom Grok") };
        List<(string id, string name)> Characters() => Catalog;
        void ApplyLayer() { }
        void UpdateDock() { }
        void ApplyDock() { }
        void LoadCharacters() { }
        void After(int milliseconds, Action action) { }
        enum CodexWhy { TurnEnd }
        void RefreshCodexQuota(CodexWhy why) { }
        enum AgyWhy { TurnEnd }
        int agyTurnEnds;
        void RefreshQuota(AgyWhy why) { }
        void PushForeground() { }
        public string LastFollowExe, LastFollowVia;
        void FollowTo(string id, string why, string exe, string via = null)
        {
            LastFollowExe = exe;
            LastFollowVia = via ?? exe;
            // 模拟 Pet.Companions.FollowToAsk 的关键前台比对：exe 必须是裸进程名，否则多桌宠下会静默失败
            if (Native.ForegroundExe() != exe) return;
            SwitchTo(id, why, LastFollowVia);
        }
        void CompanionsJs(string code) { }
        void PushSettings() { }
        void CloseNotebook() { }
        void KeepTopmost() { }
        void NoteSessions(string id, string json) { }
        void NoteCharState(string id, string json, string pose, DateTime at) { }
        void QuotaJS(string id, string code) { }
        void PollClientStates(StateFiles files) { }
        static string SwitchesFile => "";
        static void NotePet(string id, Dictionary<string, object> state, string result, string detail = "") { }

        public string Selected => current;
        public bool FrontIsAI => frontIsAI;
        public List<PendingEval> Requests => web.CoreWebView2.Pending;
        public void Tick() => Poll();
        public void Activate() => FollowForeground();
        public void Choose(string id) => SwitchTo(id, "manual");
        public void ReadyAgain() => ready = true;
    }
}
