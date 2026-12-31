using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Text;
using System.Threading.Tasks;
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
        // ---------------- 接入被别的工具冲掉时接回去 ----------------
        // CC Switch 3.x 切换服务商会整个重写 .claude\settings.json，CrossPet 的 mod / 钩子跟着没了。每 3 秒看一眼这个文件，
        // 有改动就等 2 秒（等对方写完）跑一次 integrate.py heal：只补 CrossPet 自己的那一项，在 CrossPet 里撤销过的不管。
        // 启动时也看一次。一小时最多接 6 次，免得和别的工具来回打架。和 macOS 版一样
        DateTime? claudeConfigStamp;
        readonly List<DateTime> healTimes = new List<DateTime>();
        DispatcherTimer healPending;
        static string ClaudeSettings => Path.Combine(Environment.GetEnvironmentVariable("CLAUDE_CONFIG_DIR") is string d && d != "" ? d
            : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".claude"), "settings.json");
        // ---------------- 心跳：各个 AI 最近一次发来消息的时间（和 macOS 版一样） ----------------
        static readonly Dictionary<string, string> SeenKeys = new Dictionary<string, string>
        {
            ["claude-hooks"] = "claude", ["claude-mod"] = "claude-mod", ["codex"] = "gpt", ["deepseek"] = "deepseek", ["gemini"] = "gemini",
            ["antigravity"] = "antigravity", ["workbuddy"] = "workbuddy", ["zcode"] = "zcode", ["hermes"] = "hermes",
            ["qwen"] = "qwen", ["qoder"] = "qoder", ["kimi"] = "kimi", ["cursor"] = "cursor", ["grok"] = "grok", ["opencode"] = "opencode", ["trae"] = "trae", ["ccgui"] = "ccgui", ["minimax"] = "minimax",
        };
        static Dictionary<string, object> LastSeen => Store.Settings.TryGetValue("seen", out var v) && v is Dictionary<string, object> d ? d : new Dictionary<string, object>();
        static double? SeenAt(string key) => LastSeen.TryGetValue(key, out var v) ? Convert.ToDouble(v) : (double?)null;
        void RefreshSeen()
        {
            var seen = new Dictionary<string, object>(LastSeen); var changed = false;
            foreach (var key in SeenKeys.Values.Distinct())
            {
                try
                {
                    var f = Path.Combine(Store.State, "seen-" + key);   // 旧增强版 mod 写成了带引号的字符串（#44）：去掉引号也认
                    if (!File.Exists(f) || !double.TryParse(File.ReadAllText(f).Trim().Trim('"'), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var ts)) continue;
                    if (seen.TryGetValue(key, out var old) && Convert.ToDouble(old) >= ts) continue;
                    seen[key] = ts; changed = true;
                }
                catch { }
            }
            if (changed) { Store.Settings["seen"] = seen; Store.SaveSettings(); PushSettings(); }
        }
        static double Now => (DateTime.UtcNow - new DateTime(1970, 1, 1)).TotalSeconds;
        static string AgoText(double? ts)
        {
            if (ts == null) return "从没收到";
            var d = Now - ts.Value;
            return d >= 86400 ? $"{(int)(d / 86400)} 天前" : d >= 3600 ? $"{(int)(d / 3600)} 小时前" : d >= 60 ? $"{(int)(d / 60)} 分钟前" : "刚刚";
        }

        void WatchClaudeConfig()
        {
            RefreshSeen();
            if (!ready) return;
            WatchAntigravity();
            DateTime stamp;
            try { var fi = new FileInfo(ClaudeSettings); if (!fi.Exists) return; stamp = fi.LastWriteTimeUtc; } catch { return; }
            if (stamp == claudeConfigStamp) return;
            claudeConfigStamp = stamp;
            healPending?.Stop();
            healPending = new DispatcherTimer { Interval = TimeSpan.FromSeconds(2) };
            healPending.Tick += (_, __) => { healPending.Stop(); HealIntegrations(); };
            healPending.Start();
        }
        void HealIntegrations()
        {
            healTimes.RemoveAll(t => (DateTime.UtcNow - t).TotalHours >= 1);
            if (healTimes.Count >= 6 || !File.Exists(Store.Python)) return;
            Task.Run(() =>
            {
                var (output, code) = RunIntegrate("heal");
                if (code != 0) return;
                List<string> healed = null;
                try { healed = (Store.Json.DeserializeObject(output.Trim().Split('\n').Last()) as object[])?.OfType<string>().ToList(); } catch { }
                if (healed == null || healed.Count == 0) return;
                Store.Log("接回被冲掉的接入: " + string.Join(", ", healed));
                ui.Invoke(() => { healTimes.Add(DateTime.UtcNow); Js("configHealed()"); RefreshIntegrated(); });
            });
        }

        public void RefreshIntegrated(Action done = null)
        {
            Task.Run(() =>
            {
                var r = RunIntegrate("installed").output;
                List<string> list = null;
                try { list = (Store.Json.DeserializeObject(r.Trim().Split('\n').Last()) as object[])?.OfType<string>().ToList(); } catch { }
                ui.Invoke(() => { integrated = list ?? new List<string>(); PushSettings(); done?.Invoke(); });
            });
            RefreshPlugins();
        }

        string pluginStatus = "[]";   // 插件版本（接入工具的只读检查 integrate.py plugins，JSON 数组），桌宠和设置页据此提醒更新
        /// <summary>插件版本（只读检查，不改任何配置）：有新版本 / 更新了还没重开时，设置页那一行挂提醒；tellPet：桌宠刚启动，让她闲下来时说一句。
        /// 只提醒、不自动更新——改别家配置一律让用户自己点「更新」。和 macOS 版 refreshPlugins 一致</summary>
        void RefreshPlugins(bool tellPet = false)
        {
            Task.Run(() =>
            {
                var (output, code) = RunIntegrate("plugins");
                var last = (output ?? "").Trim().Split('\n').Last().Trim();
                try { if (code != 0 || !(Store.Json.DeserializeObject(last) is object[])) return; } catch { return; }
                ui.Invoke(() => { pluginStatus = last; if (tellPet) Js($"setPluginUpdates({last})"); PushSettings(); });
            });
        }

        static readonly (string id, string label, string note)[] IntegrationTargets =
        {
            ("claude-hooks", "Claude Code（标准钩子）", "所有版本可用，不显示额度"),
            ("claude-mod", "Claude Code 增强版 mod", "能显示额度；终端里要 2.1.287 以上，桌面 App 2.1.286 以上"),
            ("codex", "Codex", "接入后要在 Codex 里用 /hooks 信任一次"),
            ("deepseek", "DeepSeek Harness", "工作状态 + 余额（桌面版 / Web 版）"),
            ("antigravity", "Antigravity", "桌面版和命令行都有效"),
            ("gemini", "Gemini CLI", null),
            ("workbuddy", "WorkBuddy", "按当前模型换角色，认不出的模型由混元来演"),
            ("zcode", "ZCode（智谱）", "按会话的模型换角色，认不出的模型由 GLM 来演"),
            ("hermes", "Hermes Agent", "按当前模型换角色；新开的会话生效"),
            ("cursor", "Cursor", "按当前模型换角色，认不出的模型由当前角色来演；新开的对话生效"),
            ("ccgui", "CC GUI", "一次接入所有 CLI；按当前模型换角色；完全退出再打开 CC GUI 生效"),
            ("qwen", "Qwen Code（阿里）", "按当前模型换角色，认不出的模型由千问来演；新开的会话生效"),
            ("qoder", "Qoder（阿里）", "桌面版和命令行都有效；按当前模型换角色，认不出的模型由千问来演；新开的对话生效"),
            ("kimi", "Kimi Code（月之暗面）", "按会话的模型换角色，认不出的模型由 Kimi 来演；新开的会话生效。Kimi 客户端没有接口"),
            ("grok", "Grok Build（xAI）", "新开的会话生效；新文件夹第一次用要在 Grok 里 /hooks-trust 信任一次"),
            ("opencode", "OpenCode V2", "按当前模型换角色，没有对应角色的模型由当前角色来演"),
            ("minimax", "MiniMax Code", "按当前模型换角色，默认由 MiniMax 来演；新开的对话生效"),
            ("trae", "TRAE（字节）", "默认由豆包来演；还要在 TRAE 设置 → Hooks 里打开「已配置的 Hooks」，并把「Hooks 命令运行方式」改成不用沙箱（沙箱不让写 %LOCALAPPDATA%\\CrossPet）"),
        };

        // 只把这个角色 id 放进桌宠与钩子共用的文件，和 macOS 一致。
        static string HermesFile => Path.Combine(Store.Data, "hermes-fallback.json");
        string HermesFallback()
        {
            var pref = Store.ReadJson(HermesFile);
            return pref != null && pref.TryGetValue("character", out var v) && v is string id
                && Characters().Any(c => c.id == id) ? id : "";
        }

        public Dictionary<string, object> SettingsState()
        {
            var state = new Dictionary<string, object>
            {
                ["version"] = Store.Version + " Windows", ["platform"] = "windows",
                ["size"] = Scale, ["textSize"] = TextScale, ["textLinked"] = TextLinked, ["showName"] = ShowName, ["showMinis"] = ShowMinis, ["minisFrom"] = MinisFrom, ["miniSlots"] = MiniSlots, ["miniSkip"] = MiniSkip, ["eggs"] = EggsEnabled, ["hideFullscreen"] = HideFullscreen, ["aura"] = AuraMode,
                ["followApps"] = Store.Flag("followApps"), ["followEvents"] = Store.Flag("followEvents"),
                ["gptQuota"] = Store.Flag("gptQuota"), ["agyQuota"] = Store.Flag("agyQuota"), ["agyQuotaMode"] = AgyQuotaMode, ["gptQuotaNote"] = codexNote,
                ["followAgentVisibility"] = FollowAgentVisibility,
                ["hermesFallback"] = HermesFallback(),
                ["login"] = LoginEnabled, ["edgeDock"] = EdgeDockEnabled, ["edgeDockInteract"] = EdgeDockInteract, ["dsQuota"] = DsQuotaEnabled, ["quotaAggregate"] = QuotaAggregate, ["codexResets"] = CodexResets, ["geminiResets"] = GeminiResets, ["randomOutfit"] = RandomOutfit, ["peakStyle"] = PeakStyle, ["quotaStyle"] = QuotaStyle, ["peakSkins"] = PeakSkins, ["appVersion"] = Store.Version, ["whatsNewSeen"] = Store.Settings.TryGetValue("whatsNewSeen", out var wns) && wns is string ws ? ws : Store.Version, ["language"] = Lang.Choice, ["lang"] = Lang.Current, ["powerSave"] = PowerSave, ["clickEffects"] = ClickEffects, ["noSleep"] = NoSleep,
                ["cardSounds"] = CardSounds, ["taskSound"] = Store.Flag("taskSound"), ["askSound"] = Store.Flag("askSound"),
                ["sitRemind"] = Store.Flag("sitRemind"), ["sitEvery"] = BreakEvery("sitEvery", 45), ["waterRemind"] = Store.Flag("waterRemind"), ["waterEvery"] = BreakEvery("waterEvery", 60),
                ["hideHotkey"] = HideHotkey, ["hotkeyFailed"] = hotkeyFailed,
                // 多桌宠（设置页「角色」页）：开关、她们什么时候去休息、固定主桌宠、友谊（主桌宠页面最后一次发来的）
                ["appClick"] = Store.AppClick, ["appTargets"] = VisibleAppTargets(), ["multiPets"] = MultiPetsOn, ["petsRest"] = PetsRest, ["mainPet"] = MainPet, ["soloPet"] = SoloPet, ["friendship"] = friendshipRows ?? new object[0],
                ["hotkeys"] = new[] { new Dictionary<string, object> { ["id"] = "off", ["label"] = "不用快捷键" } }.Concat(HotkeyChoices.Select(h => new Dictionary<string, object> { ["id"] = h.id, ["label"] = h.label })).ToList(), ["aiAutostart"] = AIAutostart, ["character"] = current, ["updating"] = updating,
                ["cardFolder"] = CardFolderState(), ["skinFolder"] = SkinFolderState(),
                ["skinPacks"] = skinPacks, ["skinRows"] = skinRows,   // 还没下载的皮肤和进度（设置页用 skin-packs.js 并进衣服列表）
                ["characters"] = Characters().Select(c =>
                {
                    var info = Store.ReadJson(Path.Combine(Store.Characters, c.id, "character.json"));
                    var d = new Dictionary<string, object>
                    {
                        ["id"] = c.id, ["name"] = c.name,
                        ["defaultName"] = info?["name"] as string ?? c.id,
                        ["accent"] = info?["accent"] as string,
                        ["outfit"] = Store.BaseOutfit.TryGetValue(c.id, out var own) && own != null ? own : "原版",
                        ["images"] = CardImages.Of(Store.Characters, c.id, Store.DataHost),   // 角色页卡片图（原版）
                        ["custom"] = Store.Names.TryGetValue(c.id, out var n) ? n as string ?? "" : "",
                    };
                    if (Store.SkinChoices.TryGetValue(c.id, out var skins) && skins.Count > 0)   // 有别的衣服：原版排第一
                    {
                        var list = new List<object> { new Dictionary<string, object> { ["id"] = "", ["name"] = Store.BaseOutfit.TryGetValue(c.id, out var bo) && bo != null ? bo : "原版", ["images"] = d["images"] } };
                        list.AddRange(skins.Select(k => (object)new Dictionary<string, object> { ["id"] = k.id, ["name"] = k.name, ["images"] = CardImages.Of(Store.Characters, k.id, Store.DataHost) }));
                        d["skins"] = list;
                        d["skin"] = Store.Skins != null && Store.Skins.TryGetValue(c.id, out var cur) ? cur as string ?? "" : "";
                    }
                    return d;
                }).ToList(),
                ["plugins"] = Store.Json.DeserializeObject(pluginStatus),
                ["integrations"] = integrated == null ? null : IntegrationTargets.Select(t => new Dictionary<string, object>
                    { ["id"] = t.id, ["label"] = t.label, ["note"] = t.note, ["installed"] = integrated.Contains(t.id),
                      ["lastSeen"] = SeenAt(SeenKeys.TryGetValue(t.id, out var sk) ? sk : "") is double ts ? (object)(Now - ts) : null }).ToList(),
            };
            // Setup 版的新版本没有 Setup.exe（没法一键更新）时也显示，按钮改成「去下载」，点了打开发布页
            if (latestRelease is var (tag, _) && (CanSelfUpdate || Store.SetupManaged)) { state["update"] = tag; if (!CanSelfUpdate) state["updateManual"] = true; }
            return state;
        }

        public void HandleSettings(Dictionary<string, object> msg)
        {
            var cmd = msg.TryGetValue("cmd", out var c) ? c as string : null;
            switch (cmd)
            {
                case "userPlugins":
                    if (msg.TryGetValue("op", out var op) && op as string == "folder") Open(Store.Plugins);
                    else if (op as string == "guide") Open(Path.Combine(Store.Install, "web", "插件开发.md"));
                    else Js($"userPluginCommand({Store.Json.Serialize(msg)})");
                    return;
                case "get":
                    if (integrated == null) RefreshIntegrated();
                    MeasureCards(); MeasureSkins();
                    break;
                case "set":
                    var key = msg.TryGetValue("key", out var k) ? k as string : null;
                    msg.TryGetValue("value", out var value);
                    var on = value is bool b && b;
                    if (SetCompanionSetting(key, value)) break;   // 多桌宠的三个键（Pet.Companions.cs）
                    switch (key)
                    {
                        case "size":
                            var v = Math.Min(1.6, Math.Max(0.6, Math.Round(Convert.ToDouble(value) * 100) / 100));
                            Store.Settings["size"] = v; Store.ScheduleSettingsSave(); ApplySizes(v);
                            break;
                        case "textSize":   // 单独调文字：同时记为解锁
                            Store.Settings["textSize"] = Math.Min(1.6, Math.Max(0.6, Math.Round(Convert.ToDouble(value) * 100) / 100));
                            Store.Settings["textLinked"] = false; Store.ScheduleSettingsSave(); ApplySizes();
                            break;
                        case "textLinked": Store.Settings["textLinked"] = !(value is bool lb) || lb; Store.SaveSettings(); ApplySizes(); break;
                        case "appClick":
                            if (value is string ac && (ac == "off" || ac == "double" || ac == "single")) { Store.Settings["appClick"] = ac; Store.SaveSettings(); }
                            break;
                        case "cardSounds": case "taskSound": case "askSound":
                            Store.Settings[key] = on;
                            Store.SaveSettings();
                            if (!on) StopSound(key);
                            break;
                        case "showMinis": Store.Settings["showMinis"] = on; Store.SaveSettings(); Js($"setShowMinis({(on ? "true" : "false")})"); break;
                        case "agyQuotaMode":
                            if (value is string am && (am == "week" || am == "cg")) { Store.Settings["agyQuotaMode"] = am; Store.SaveSettings(); Js($"setAgyQuotaMode({Q(am)})"); }
                            break;
                        case "minisFrom":
                            if (value is string mf && (mf == "own" || mf == "all")) { Store.Settings["minisFrom"] = mf; Store.SaveSettings(); Js($"setMinisFrom({Q(mf)})"); }
                            break;
                        case "showName": Store.Settings["showName"] = on; Store.SaveSettings(); Js($"setShowName({(on ? "true" : "false")})"); break;
                        case "hideFullscreen": Store.Settings["hideFullscreen"] = on; Store.SaveSettings(); ApplyLayer(); break;
                        case "hideHotkey": if (value is string hk) { Store.Settings["hideHotkey"] = hk; Store.SaveSettings(); RegisterHideHotKey(); } break;
                        case "quotaAggregate": Store.Settings["quotaAggregate"] = on; Store.SaveSettings(); Js($"setQuotaAggregate({(on ? "true" : "false")})"); break;
                        case "whatsNewSeen": if (value is string seen) { Store.Settings["whatsNewSeen"] = seen; Store.SaveSettings(); } break;   // 打开了「新功能」页：小红点消失
                        case "codexResets": Store.Settings["codexResets"] = on; Store.SaveSettings(); Js($"setCodexResets({(on ? "true" : "false")})"); break;
                        case "geminiResets": Store.Settings["geminiResets"] = on; Store.SaveSettings(); Js($"setGeminiResets({(on ? "true" : "false")})"); break;
                        case "randomOutfit": Store.Settings["randomOutfit"] = on; Store.SaveSettings(); Js($"setRandomOutfit({(on ? "true" : "false")})"); break;
                        case "miniSkip": Store.Settings["miniSkip"] = CleanMiniSkip(value); Store.SaveSettings(); Js($"setMiniSkip({Store.Json.Serialize(MiniSkip)})"); break;
                        case "miniSlots": Store.Settings["miniSlots"] = CleanMiniSlots(value); Store.SaveSettings(); Js($"setMiniSlots({Store.Json.Serialize(MiniSlots)})"); break;
                        case "peakSkins": Store.Settings["peakSkins"] = CleanPeakSkins(value); Store.SaveSettings(); Js($"setPeakSkins({Store.Json.Serialize(PeakSkins)})"); break;
                        case "quotaStyle":
                            if (value is string qs && (qs == "text" || qs == "bars")) { Store.Settings["quotaStyle"] = qs; Store.SaveSettings(); Js($"setQuotaStyle({Q(qs)})"); }
                            break;
                        case "peakStyle":
                            if (value is string ps && (ps == "bar" || ps == "text" || ps == "off")) { Store.Settings["peakStyle"] = ps; Store.SaveSettings(); Js($"setPeakStyle({Q(ps)})"); }
                            break;
                        case "language":
                            if (value is string lg && (lg == "auto" || lg == "zh-Hans" || lg == "zh-Hant" || lg == "en" || lg == "ja")) { Store.Settings["language"] = lg; Store.SaveSettings(); Js($"setLanguage({Q(Lang.Current)})"); CompanionsJs($"setLanguage({Q(Lang.Current)})"); }
                            break;
                        case "powerSave": Store.Settings["powerSave"] = on; Store.SaveSettings(); Js($"setPowerSave({(on ? "true" : "false")})"); break;
                        case "clickEffects": Store.Settings["clickEffects"] = on; Store.SaveSettings(); Js($"setClickEffects({(on ? "true" : "false")})"); break;
                        case "noSleep": Store.Settings["noSleep"] = on; Store.SaveSettings(); Js($"setNeverSleep({(on ? "true" : "false")})"); break;
                        case "sitRemind": case "waterRemind": Store.Settings[key] = on; Store.SaveSettings(); Js(BreakRemindersJs); break;
                        case "sitEvery": case "waterEvery":
                            if (BreakMinutes(value) is int every) { Store.Settings[key] = every; Store.SaveSettings(); Js(BreakRemindersJs); }
                            break;
                        case "eggs": Store.Settings["eggs"] = on; Store.SaveSettings(); Js($"setEggsEnabled({(on ? "true" : "false")})"); break;
                        case "aura":
                            if (value is string m && (m == "auto" || m == "on" || m == "off")) { Store.Settings["auraMode"] = m; Store.SaveSettings(); Js($"setAuraMode({Q(m)})"); }
                            break;
                        case "followApps": case "followEvents": Store.Settings[key] = on; Store.SaveSettings(); break;
                        case "gptQuota":
                            Store.Settings[key] = on; Store.SaveSettings();
                            if (on) RefreshCodexQuota(CodexWhy.Now); else QuotaJS("gpt", "setCodexQuota(null)");
                            break;
                        case "agyQuota":
                            Store.Settings[key] = on; Store.SaveSettings();
                            if (on) _ = RefreshGeminiQuota(AgyWhy.Now); else { agyLast = null; SaveAgyLast(); agyLiveFromCli = false; QuotaJS("gemini", "setQuota('gemini', null)"); }
                            break;
                        case "followAgentVisibility":
                            Store.Settings[key] = on; Store.SaveSettings();
                            ResetAgentPresence();
                            break;
                        case "hermesFallback":
                            if (value is string fallback && (fallback == "" || Characters().Any(c => c.id == fallback)))
                            {
                                try { Store.WriteJson(HermesFile, new { character = fallback }); }
                                catch (Exception e) { Store.Log("保存 Hermes 角色失败：" + e.Message); }
                            }
                            break;
                        case "aiAutostart": SetAIAutostart(on); break;
                        case "dsQuota":
                            Store.Settings["dsQuota"] = on; Store.SaveSettings();
                            stamps.Remove("deepseek-quota");   // 重新打开时马上读一次
                            if (!on) QuotaJS("deepseek", "setQuota('deepseek', null)");
                            break;
                        case "edgeDock": Store.Settings["edgeDock"] = on; Store.SaveSettings(); if (!on) Undock(); break;
                        case "edgeDockInteract": Store.Settings["edgeDockInteract"] = on; Store.SaveSettings(); Js($"setEdgeDockInteract({(on ? "true" : "false")})"); break;
                        case "login": if (on != LoginEnabled) ToggleLogin(); break;
                        case "character": if (value is string id) { PickedByHand(); SwitchTo(id, "manual", "settings"); } break;
                    }
                    CompanionsSettingChanged(key);   // 共用的设置额外那几只跟着
                    break;
                case "skin":   // 换衣服：记下来，重新载入立绘，并换成这个角色
                    if (msg.TryGetValue("id", out var kid) && kid is string skinId && Characters().Any(x => x.id == skinId) && msg.TryGetValue("skin", out var kv) && kv is string skinName)
                    { PickedByHand(); Wear(skinId, skinName); SwitchTo(skinId, "skin", skinName); }
                    break;
                case "skinGet":      // 点了还没下载的皮肤：交给桌宠页面排队
                    if (msg.TryGetValue("skin", out var sg) && sg is string getSkin) Js($"skinCommand({{ get: {Q(getSkin)} }})");
                    break;
                case "skinCancel":
                    if (msg.TryGetValue("skin", out var sc) && sc is string cancelSkin) Js($"skinCommand({{ cancel: {Q(cancelSkin)} }})");
                    break;
                case "listApps": SendInstalledApps(); return;   // 「打开哪个应用」的列表（Pet.Mouse.cs）
                case "pickApp":
                    if (msg.TryGetValue("character", out var who) && who is string pickId)
                        ui.BeginInvoke(new Action(() => PickApp(pickId)));
                    return;
                case "appTarget":
                    if (msg.TryGetValue("character", out var atc) && atc is string atId)
                        SetAppTarget(atId, msg.TryGetValue("app", out var ata) ? ata as Dictionary<string, object> : null);
                    break;
                case "rename":
                    if (msg.TryGetValue("id", out var rid) && rid is string cid && Characters().Any(x => x.id == cid))
                    {
                        var name = (msg.TryGetValue("name", out var nm) ? nm as string ?? "" : "").Trim();
                        if (name == "") Store.Names.Remove(cid); else Store.Names[cid] = name;
                        Store.SaveSettings();
                        LoadCharacters();
                        Js($"setName({Q(cid)}, {Q(Characters().First(x => x.id == cid).name)})");
                        CompanionsJs($"setName({Q(cid)}, {Q(Characters().First(x => x.id == cid).name)})");   // 多桌宠：额外那只是她也改
                        dev?.Boot();
                    }
                    break;
                case "integrate":
                    if (msg.TryGetValue("target", out var t) && t is string target && msg.TryGetValue("action", out var a) && a is string action &&
                        IntegrationTargets.Any(x => x.id == target) && (action == "install" || action == "uninstall"))
                        Integrate(action, target, IntegrationTargets.First(x => x.id == target).label);
                    break;
                case "importSave":   // 对比完点了「换成这份」
                    if (msg.TryGetValue("save", out var sv) && sv is Dictionary<string, object> save) ImportSave(save);
                    break;
                case "feedback":   // 反馈页的 get / collect / send（Pet.Feedback.cs）；和设置状态无关，不用往回推
                    if (msg.TryGetValue("msg", out var fm) && fm is Dictionary<string, object> fmsg) HandleFeedback(fmsg);
                    return;
                case "action":
                    switch (msg.TryGetValue("name", out var an) ? an as string : null)
                    {
                        case "update": if (CanSelfUpdate) _ = SelfUpdate(); else if (latestRelease is var (_, releasePage)) Open(releasePage); break;
                        case "previewCardSound": CardSound(msg.TryGetValue("cue", out var cue) ? cue as string : "ssr", preview: true); break;
                        case "previewTaskSound": PlayCue("done", preview: true); break;
                        case "previewAskSound": PlayCue("ask", preview: true); break;
                        case "checkUpdate": _ = CheckForUpdate(true); break;
                        case "openCharacters": Open(Store.Characters); break;
                        case "openCodexResets": Open("https://codex-resets.com"); break;
                        case "openGeminiResets": Open("https://gemini-resets.com"); break;
                        case "openData": Open(Store.Data); break;
                        case "exportSave": ExportSave(); break;
                        case "importSave": PickSave(); break;
                        case "openBackups": OpenBackups(); break;
                        case "openCardFolder": case "changeCardFolder": case "resetCardFolder": CardFolderAction((string)an); break;
                        case "openSkinFolder": case "changeSkinFolder": case "resetSkinFolder": SkinFolderAction((string)an); break;
                        case "openReleases": Open("https://github.com/lokicorvus/crosspet/releases"); break;
                        case "devConsole": OpenDev(); break;
                    }
                    break;
            }
            PushSettings();
        }

        /// <summary>背景光晕：auto（跟着系统深浅色，深色模式下关）/ on / off</summary>
        static string AuraMode => Store.Settings.TryGetValue("auraMode", out var v) && v is string s && (s == "on" || s == "off") ? s : "auto";

        static void Toggle(string key) { Store.Settings[key] = !Store.Flag(key); Store.SaveSettings(); }
        static void Open(string target) { try { Process.Start(new ProcessStartInfo(target) { UseShellExecute = true }); } catch (Exception e) { Store.Log("打开失败: " + e.Message); } }

        // ---------------- 接入 AI：用随包 Python 跑和 macOS 共用的 tools/integrate.py ----------------
        void Integrate(string action, string target, string label)
        {
            if (!File.Exists(Store.Python)) { MessageBox.Show("没找到随包的 Python，请用完整的安装包重新安装。", "CrossPet AI 接入"); return; }
            Task.Run(() =>
            {
                var (output, code) = RunIntegrate($"{action} {target}");
                Store.Log($"接入 {action} {target} → {code}\n{output}");
                ui.Invoke(() =>
                {
                    // 没找到 AI 的配置目录时脚本正常退出但什么都没改，不能显示成「已更新」
                    var missing = output.Contains("没找到");
                    var title = code != 0 ? "没有完成" : missing ? "没有接入：没找到这个 AI 的配置" : action == "install" ? "已接入" : "已撤销";
                    MessageBox.Show($"{label}：{title}\n\n{output.Trim()}", "CrossPet AI 接入", MessageBoxButton.OK,
                        code != 0 ? MessageBoxImage.Error : missing ? MessageBoxImage.Warning : MessageBoxImage.Information);
                    RefreshIntegrated();
                });
            });
        }

        /// <summary>用随包 Python 跑一次 tools/integrate.py，返回输出和退出码</summary>
        (string output, int code) RunIntegrate(string args)
        {
            var psi = new ProcessStartInfo(Store.Python, $"\"{Path.Combine(Store.Install, "tools", "integrate.py")}\" {args}")
            {
                UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true,
                StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8, WorkingDirectory = Store.Install,
            };
            psi.EnvironmentVariables["PYTHONUTF8"] = "1";
            psi.EnvironmentVariables["PYTHONIOENCODING"] = "utf-8";
            psi.EnvironmentVariables["CROSSPET_DATA_DIR"] = Store.Data;
            psi.EnvironmentVariables["CROSSPET_STATE_DIR"] = Store.State;
            string output; int code;
            try
            {
                using (var p = Process.Start(psi))
                {
                    // 两路输出都放后台读：在这里直接 ReadToEnd 会一直等到进程结束，下面的超时就没用了（#76）。
                    // 上限 90 秒：integrate.py 里装插件那一步自己最多等 60 秒，别抢在它前面
                    var std = p.StandardOutput.ReadToEndAsync();
                    var err = p.StandardError.ReadToEndAsync();
                    var done = p.WaitForExit(90000);
                    if (!done) AntigravityQuota.KillTree(p);
                    // 它开的子进程可能还占着输出：最多再等 2 秒，有多少算多少
                    System.Threading.Tasks.Task.WaitAll(new System.Threading.Tasks.Task[] { std, err }, 2000);
                    output = (std.IsCompleted ? std.Result : "") + (err.IsCompleted ? err.Result : "");
                    if (!done) output += "\n（超时）";
                    code = done ? p.ExitCode : -1;
                }
            }
            catch (Exception e) { output = e.Message; code = -1; }
            return (output, code);
        }
    }
}
