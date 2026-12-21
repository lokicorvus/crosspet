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
        public static string ForegroundExe() => Exe;
        public static bool ForegroundIsShell() => false;
    }

    static class Store
    {
        public static string State, AppMap;
        public static string Data, Install;
        public const string AppHost = "crosspet.app";
        public static string PageUrl(string page) => $"https://{AppHost}/{page}";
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
        void FollowTo(string id, string why, string via = "") => SwitchTo(id, why, via);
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
        public List<PendingEval> Requests => web.CoreWebView2.Pending;
        public void Tick() => Poll();
        public void Activate() => FollowForeground();
        public void Choose(string id) => SwitchTo(id, "manual");
        public void ReadyAgain() => ready = true;
    }
}
