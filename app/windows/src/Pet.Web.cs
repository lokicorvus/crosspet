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
        // ---------------- 和网页打交道 ----------------
        public void Js(string code)
        {
            try { web?.CoreWebView2?.ExecuteScriptAsync(code); } catch (Exception e) { Store.Log("JS 出错: " + e.Message); }
        }
        public async Task<string> Eval(string code)
        {
            try { return web?.CoreWebView2 == null ? "null" : await web.CoreWebView2.ExecuteScriptAsync(code); }
            catch { return "null"; }
        }
        public void Reload() { ++followEventGeneration; ready = false; web?.CoreWebView2?.Reload(); }
        public static string Q(string s) => Store.Json.Serialize(s);

        /// <summary>换衣服（皮肤）：记下来，重新载入立绘；正在显示的就是她的话马上换上</summary>
        internal void Wear(string id, string skin)
        {
            if (!(Store.Settings.TryGetValue("skins", out var sv) && sv is Dictionary<string, object> sd)) Store.Settings["skins"] = sd = new Dictionary<string, object>();
            if ((sd.TryGetValue(id, out var cur) ? cur as string ?? "" : "") == skin) return;
            if (skin == "") sd.Remove(id); else sd[id] = skin;
            Store.SaveSettings();
            LoadCharacters();
            Js($"init({ManifestJson}); refreshLook({Q(id)})");
            CompanionsJs($"refreshLook({Q(id)})");   // 多桌宠：额外那只是这个角色也换上（清单在 LoadCharacters 里给过了）
            PushSettings();   // 设置页开着（角色页的衣服卡）时高亮跟着变：按时段自动换衣服也走这里
        }

        /// <summary>why：为什么换（front 跟随前台 / event 跟随事件 / manual 菜单或设置 / skin 换衣服），记进换角色记录（反馈「角色换得不对」用）</summary>
        void SwitchTo(string id, string why, string via = "")
        {
            ++followEventGeneration;  // 同一个角色也算新的手动选择，不能让旧的异步跟随请求盖回来。
            if (!Characters().Any(c => c.id == id)) return;
            var skin = Store.Skins != null && Store.Skins.TryGetValue(id, out var w) ? w as string ?? "" : "";
            Ledger.Append(SwitchesFile, new Dictionary<string, object> { ["from"] = current ?? "", ["to"] = id, ["skin"] = skin, ["why"] = why, ["via"] = via });
            if (id != current) Store.Log($"换角色 {current} → {id}（{why}{(via == "" ? "" : " " + via)}）");
            if (id != current && NotebookOwner == "main") CloseNotebook();   // 她换成别人了：她的小本子收起
            current = id;
            if (dock != null && !dockOut) After(800, ApplyDock);   // 换了角色，切口位置跟着变
            // 固定了一个角色时自己换人：改成固定新选的这只
            var solo = SoloPet != "" && SoloPet != id && (why == "manual" || why == "skin");
            if (solo) Store.Settings["soloPet"] = id;
            Store.Settings["character"] = id; Store.SaveSettings();
            if (solo) PushMultiPets();
            Js($"setCharacter({Q(id)})");
            PushSettings();
        }

        /// <summary>商店版 AI 写的状态会被 Windows 转走，先抄回来。自己指定了状态目录（CROSSPET_STATE_DIR）就不管</summary>
        readonly PackagedState packagedState = Environment.GetEnvironmentVariable("CROSSPET_STATE_DIR") == null
            ? new PackagedState(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), Store.State, Store.Log) : null;

        /// <summary>读 AI 写来的状态 / 额度文件（state 目录），有变化就交给网页。和 macOS 版 pollStates 一样</summary>
        void Poll()
        {
            if (!ready) return;
            packagedState?.Tick(DateTime.UtcNow);
            // 前台换成 / 离开桌面：Win+D「显示桌面」不一定发前台切换事件，这里兜一下（见 ZOrderRule.Top）
            var shell = Native.ForegroundIsShell();
            if (shell != frontIsShell) { frontIsShell = shell; ApplyLayer(); }
            KeepTopmost();   // 真实置顶位被清掉了的补回来（1.4.1 用户反馈：总有一只浮不上来）
            // 多模型宿主（DeepSeek Harness、WorkBuddy、ZCode，以及接了别家接口的 Claude Code、Codex）里换了模型：
            // 它正在前台的话马上换成那个模型的角色
            var files = new StateFiles(Store.State);
            if (HostRoutesChanged(files)) FollowForeground("host");
            var latestActive = (id: (string)null, ts: 0.0);
            // current：多模型宿主（WorkBuddy）里没有对应角色的模型，由当前角色来演；它只有状态，没有额度
            foreach (var id in Characters().Select(c => c.id).Concat(new[] { "current" }))
                foreach (var kind in new[] { "state", "quota", "sessions" })   // sessions：好几个对话同时干活时各自的状态
                {
                    if (id == "current" && kind == "quota") continue;
                    if (id == "deepseek" && kind == "quota" && !DsQuotaEnabled) continue;
                    var key = id + "-" + kind;
                    FileInfo fi;
                    try { fi = files.Find(key + ".json"); if (fi == null || fi.Length > 1_000_000) continue; } catch { continue; }
                    var stamp = fi.LastWriteTimeUtc.Ticks + ":" + fi.Length;
                    if (stamps.TryGetValue(key, out var old) && old == stamp) continue;
                    if (kind == "state" && (DateTime.UtcNow - fi.LastWriteTimeUtc).TotalMinutes > 10) { stamps[key] = stamp; NotePet(id, null, "skipped", "stale"); continue; }  // 只认 10 分钟内的
                    var value = Store.ReadJson(fi.FullName);
                    if (value == null) continue;   // 可能正被另一边写一半，下次再读
                    stamps[key] = stamp;
                    var json = Store.Json.Serialize(value);
                    if (kind == "sessions")
                    {
                        if (!Paused) Js($"setSessions({Q(id)}, {json})");
                        NoteSessions(id, json);   // 多桌宠：额外那只拿她客户端的那份
                        continue;
                    }
                    dev?.Js($"logEvent({Q(id)}, {Q(kind)}, {json}, {(Paused ? "true" : "false")})");
                    if (Paused) { if (kind == "state") NotePet(id, value, "skipped", "paused"); continue; }
                    if (kind == "state")
                    {
                        NotePet(id, value, "played");   // 交给网页了；网页自己的判断（不是当前角色、正在演彩蛋……）在 diagnoseDisplay 里
                        // 在终端里用 AI 时没有对应的前台程序：跟着最新一条工作事件换角色
                        var pose = value.TryGetValue("pose", out var p) ? p as string : null;
                        var ts = value.TryGetValue("ts", out var t) ? Convert.ToDouble(t) : 0;
                        lastPose[id] = (pose ?? "", DateTime.UtcNow);
                        if (id != "current" && pose != "idle" && pose != "sleeping" && DateTimeOffset.UtcNow.ToUnixTimeSeconds() - ts < 30 && ts > latestActive.ts) latestActive = (id, ts);
                        Js($"applyCharState({Q(id)}, {json})");
                        if (id != "current") NoteCharState(id, json, pose, fi.LastWriteTimeUtc);   // 多桌宠：旧钩子没有按客户端的状态时给额外那只
                        // Codex 回完一轮：额度记录刚写进会话，马上读一次（不然要等每分钟一次的定时刷新）
                        if (id == "gpt")
                        {
                            if (value.TryGetValue("event", out var ev) && ev as string == "Stop") { codexBusyAt = null; After(1500, () => RefreshCodexQuota(CodexWhy.TurnEnd)); }
                            else codexBusyAt = DateTime.UtcNow;   // 在干活：定时查额度改成 1 分钟一次（CodexTickDue）
                        }
                        else if (id == "gemini" && IsAntigravityEvent(value))
                        {
                            // Antigravity 回完一轮：也马上查一次。子代理会连着结束好几个，只查最后一次
                            if (value.TryGetValue("event", out var ev) && ev as string == "Stop")
                            {
                                agyBusyAt = null;
                                var n = ++agyTurnEnds;
                                After(1500, () => { if (n == agyTurnEnds) RefreshQuota(AgyWhy.TurnEnd); });
                            }
                            else agyBusyAt = DateTime.UtcNow;
                        }
                    }
                    else QuotaJS(id, $"setQuota({Q(id)}, {json})");   // 额外那只是这个角色、显示额度：也拿一份
                }
            if (latestActive.id != null) _ = FollowEvent(latestActive.id);
            PollClientStates(files);   // 多桌宠：按客户端的状态（开关关着、没在集合时直接返回，不读 @ 文件）
            ApplyLayer();
            UpdateDock();
            foreach (var c in companions.Values) c.UpdateDock();
            // 社区插件：事件流增量透传（薄 IO）。耗时预算：正常每轮几行（<1ms）；单轮 ≤256KB（几 ms），
            // 读不完下轮 0.3s 后接着读；FileShare.ReadWrite 打开，钩子正在写也不抢锁，失败静默下轮再试。
            PollPluginEvents();
        }

        static bool IsAntigravityEvent(Dictionary<string, object> value)
        {
            if (value.TryGetValue("client", out var clObj) && clObj is string cl && !string.IsNullOrEmpty(cl))
                return cl == "antigravity";
            if (value.TryGetValue("host", out var hObj) && hObj is string h && !string.IsNullOrEmpty(h) && h != "gemini")
                return false;
            var ev = value.TryGetValue("event", out var evObj) ? evObj as string : null;
            return ev == "Stop" || ev == "PreInvocation" || ev == "PostToolUse";
        }
    }
}
