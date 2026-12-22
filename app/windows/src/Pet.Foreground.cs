using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Threading;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;
using Microsoft.Win32;
using Forms = System.Windows.Forms;

namespace CrossPet
{
    sealed partial class Pet
    {
        struct CachedJsonFile
        {
            public string Path;
            public string Stamp;
            public Dictionary<string, object> Data;
        }
        static readonly object webCacheLock = new object();
        static readonly JavaScriptSerializer webJson = new JavaScriptSerializer { MaxJsonLength = 1_000_000 };   // 不和界面线程共用 Store.Json
        static CachedJsonFile appMapCache, dsWebFocusCache, dsWebHostCache;

        /// <summary>固定一个角色演所有 AI（设置「谁来演」）：""= 跟着 AI 换人；几个 AI 各显示一只时不生效，角色不在了当没固定</summary>
        string SoloPet => !MultiPetsOn && Store.Settings.TryGetValue("soloPet", out var v) && v is string s && Characters().Any(c => c.id == s) ? s : "";

        static Dictionary<string, object> ReadCachedJson(string path, ref CachedJsonFile slot)
        {
            if (string.IsNullOrEmpty(path)) return null;
            string stamp = null;
            try
            {
                var fi = new FileInfo(path);
                if (fi.Exists && fi.Length <= 1_000_000) stamp = fi.LastWriteTimeUtc.Ticks + ":" + fi.Length;
            }
            catch { return null; }
            lock (webCacheLock)
            {
                if (string.Equals(slot.Path, path, StringComparison.Ordinal) && slot.Stamp == stamp)
                    return slot.Data;
                Dictionary<string, object> data = null;
                if (stamp != null)
                {
                    try { data = webJson.DeserializeObject(File.ReadAllText(path).TrimStart('\uFEFF')) as Dictionary<string, object>; }
                    catch { return slot.Path == path ? slot.Data : null; }
                }
                slot = new CachedJsonFile { Path = path, Stamp = stamp, Data = data };
                return data;
            }
        }

        long followEventGeneration;
        bool lastWebFrontMatch;
        int lastWebFrontPid;
        static readonly DateTime UnixEpoch = new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc);
        static double UnixNow() => (DateTime.UtcNow - UnixEpoch).TotalSeconds;
        static bool FollowWebApps => !(Store.Settings != null && Store.Settings.TryGetValue("followWebApps", out var v) && v is bool b && !b);

        internal static Dictionary<string, object> CachedAppMap() => ReadCachedJson(Store.AppMap, ref appMapCache);

        static WebApps.WebInstance? ActiveDeepSeekWeb()
        {
            if (string.IsNullOrEmpty(Store.State)) return null;
            var focus = ReadCachedJson(Path.Combine(Store.State, "deepseek-web-focus.json"), ref dsWebFocusCache);
            var host = ReadCachedJson(Path.Combine(Store.State, "deepseek-host.json"), ref dsWebHostCache);
            return WebApps.Pick(focus, host, UnixNow(), Native.IsProcessAlive);
        }

        string ResolveForegroundHost(string exe, out bool viaWeb) => ResolveForegroundHost(exe, out viaWeb, out _);

        string ResolveForegroundHost(string exe, out bool viaWeb, out int webPid)
        {
            viaWeb = false;
            webPid = 0;
            if (string.IsNullOrEmpty(exe)) return null;
            var map = CachedAppMap();
            if (map != null)
            {
                foreach (var kv in map)
                {
                    if (string.Equals(kv.Key, exe, StringComparison.OrdinalIgnoreCase))
                        return kv.Value as string;   // 尊重用户显式映射（含显式留空 ""）
                }
            }
            if (!FollowWebApps || !WebApps.IsBrowser(exe)) return null;
            var active = ActiveDeepSeekWeb();
            if (WebApps.MatchesForeground(exe, Native.ForegroundTitle(), active, UnixNow()))
            {
                viaWeb = true;
                webPid = active.Value.Pid;
                return "deepseek";
            }
            return null;
        }

        bool WebForegroundChanged()
        {
            var exe = Native.ForegroundExe();
            var matched = false;
            var pid = 0;
            if (FollowWebApps && WebApps.IsBrowser(exe))
                ResolveForegroundHost(exe, out matched, out pid);
            // 仅当命中状态翻转或活跃 Web 实例 PID 变化时触发，15 秒心跳续命不会顶掉用户手动切换的角色；状态由 FollowForeground 统一写入
            return matched != lastWebFrontMatch || (matched && pid != lastWebFrontPid);
        }

        /// <summary>why：记进换角色记录的原因（front 切了前台 / host 前台程序换了模型 / web 切了浏览器标签 / startup 刚启动），和 macOS 一致</summary>
        void FollowForeground(string why = "front")
        {
            var exe = Native.ForegroundExe();
            var match = ResolveForegroundHost(exe, out var viaWeb, out var webPid);
            lastWebFrontMatch = viaWeb;
            lastWebFrontPid = viaWeb ? webPid : 0;
            frontIsAI = !string.IsNullOrWhiteSpace(match);
            frontIsShell = Native.ForegroundIsShell();
            ApplyLayer();
            PushForeground();   // 多桌宠：前台是不是 AI 软件 / 终端（开关关着、没在集合时不发）
            if (!ready || Paused || !Store.Flag("followApps") || SoloPet != "" || exe == "") return;
            if (string.IsNullOrWhiteSpace(match)) return;   // 对照表里没有，或者值留空：这个程序不跟随
            match = HostCharacter(match);
            // 多桌宠开着时先问 FollowPolicy.foregroundTarget：exe 必须传真实进程名供异步复核，日志标注单独通过 via 传入
            if (match != current) FollowTo(match, why, exe, viaWeb ? exe + " (web)" : exe);
        }

        async Task FollowEvent(string id)
        {
            // 即使新事件属于当前角色，也必须退休还在等网页答复的旧选择。
            var generation = ++followEventGeneration;
            if (!ready || Paused || !Store.Flag("followEvents") || SoloPet != "" || id == current) return;
            var exe = Native.ForegroundExe();
            var front = ForegroundCharacter(exe);
            var currentAt = current;
            var apps = Store.Flag("followApps");
            var events = Store.Flag("followEvents");
            // 当前角色最近的姿态：她还在干活（20 秒内）就不让别的 AI 抢，判断在 follow-policy.js
            var mine = currentAt != null && lastPose.TryGetValue(currentAt, out var lp) ? lp : ((string pose, DateTime at)?)null;
            var input = Store.Json.Serialize(new { eventId = id, foregroundId = front, followApps = apps, followEvents = events, characters = Characters().Select(c => c.id).ToArray(), multiPets = MultiPetsOn,
                                                   currentPose = mine?.pose, currentAge = mine.HasValue ? (DateTime.UtcNow - mine.Value.at).TotalSeconds : (double?)null });
            var verdict = await Eval($"FollowPolicy.eventSkip({input}) || 'ok'");
            // 网页答复前可能切了窗口、手动换人或关了跟随；旧请求不能覆盖新选择。
            if (generation != followEventGeneration || SoloPet != "" || !ready || Paused || current != currentAt || Native.ForegroundExe() != exe
                || Store.Flag("followApps") != apps || Store.Flag("followEvents") != events || ForegroundCharacter(exe) != front) { NotePet(id, null, "skipped", "answer-stale"); return; }
            if (verdict != Q("ok")) { NotePet(id, null, "skipped", verdict.Trim('"')); return; }
            if (id != current) SwitchTo(id, "event");
        }

        string ForegroundCharacter(string exe)
        {
            var host = ResolveForegroundHost(exe, out _);
            return string.IsNullOrWhiteSpace(host) ? null : HostCharacter(host);
        }

        // 首次写路由也算变化：Cursor 前台时桥的第一条角色记录不能等切窗口才生效。
        // 注意：deepseek-web-focus.json 每 15 秒刷新心跳，不能放进这里（否则会反复覆盖手动切换的角色），由 WebForegroundChanged 单独处理。
        bool HostRoutesChanged(StateFiles files)
        {
            var changed = false;
            foreach (var host in new[] { "deepseek", "workbuddy", "zcode", "claude", "gpt", "qwen", "qoder", "kimi", "cursor", "opencode", "trae", "ccgui", "minimax" })
            {
                try
                {
                    var key = host + "-host";
                    var fi = files.Find(key + ".json");
                    if (fi == null) { if (stamps.Remove(key)) changed = true; continue; }
                    var stamp = fi.LastWriteTimeUtc.Ticks + ":" + fi.Length;
                    if (stamps.TryGetValue(key, out var old) && old == stamp) continue;
                    stamps[key] = stamp;
                    changed = true;
                }
                catch { }
            }
            return changed;
        }

        /// <summary>
        /// 一个程序里能用好几家模型（比如 DeepSeek Harness）：它的接入插件把当前角色写在 &lt;角色&gt;-host.json，
        /// 切到这个程序时换成那个角色。一天内写的才算，角色不存在就还用对照表里的
        /// </summary>
        string HostCharacter(string id)
        {
            var file = Path.Combine(Store.State, id + "-host.json");
            try
            {
                // 还不知道它在用哪个模型（刚装好、还没对话过）：先按它默认的模型换，比如 ZCode 默认是 GLM
                if (!File.Exists(file) || (DateTime.UtcNow - File.GetLastWriteTimeUtc(file)).TotalHours > 24)
                    return DesktopApps.HostDefaults.TryGetValue(id, out var d) && Characters().Any(x => x.id == d) ? d : id;
            }
            catch { return id; }
            var host = Store.ReadJson(file);
            var c = host != null && host.TryGetValue("character", out var v) ? v as string : null;
            return c != null && Characters().Any(x => x.id == c) ? c : id;   // 认不出的模型（写的 null）：不换人
        }
    }
}
