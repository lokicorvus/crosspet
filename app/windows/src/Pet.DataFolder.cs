using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Threading.Tasks;

namespace CrossPet
{
    /// <summary>设置 → 通用 → 皮肤放在哪、网页缓存放在哪：选文件夹、搬、报进度。规则和搬的过程在 DataFolder.cs（卡图的在 Pet.CardFolder.cs）。
    /// 设置里存：skinsFolder（皮肤现在的位置，没有就是默认）、webFolder（网页缓存现在的位置）、
    /// webFolderPending（下次启动时要搬到哪）、webFolderError / webFolderNeed（上次没搬成的原因，启动时搬的那次写的）</summary>
    sealed partial class Pet
    {
        int? skinsMoving; string skinsFolderError; long skinsFolderNeed; long? skinsSize;
        string webFolderError; long? webSize;

        /// <summary>启动时（读立绘之前）：皮肤换过位置但那边不在了，回到数据目录</summary>
        void StartSkinFolder()
        {
            try
            {
                if (DataFolder.RepairSkins(Store.Data, Store.SkinsRoot, Store.Log))
                {
                    Store.Settings.Remove("skinsFolder"); Store.SaveSettings(); Store.ApplyCardsRoot();
                    skinsFolderError = "missing";
                }
            }
            catch (Exception e) { Store.Log("检查皮肤文件夹失败: " + e.Message); }
        }

        static string WebPending => Store.Settings.TryGetValue("webFolderPending", out var p) ? p as string : null;

        /// <summary>给设置页的（文字在 web/data-folder.js）</summary>
        Dictionary<string, object> SkinFolderState() => new Dictionary<string, object>
        {
            ["path"] = Store.SkinsRoot, ["custom"] = Store.SkinsRoot != Store.Data, ["size"] = skinsSize,
            ["moving"] = skinsMoving, ["error"] = skinsFolderError, ["need"] = skinsFolderNeed,
        };
        Dictionary<string, object> WebFolderState()
        {
            var error = webFolderError ?? (Store.Settings.TryGetValue("webFolderError", out var e) ? e as string : null);
            var need = Store.Settings.TryGetValue("webFolderNeed", out var n) && (n is int || n is long || n is decimal) ? Convert.ToInt64(n) : 0;
            return new Dictionary<string, object>
            {
                ["path"] = Store.WebRoot, ["custom"] = Store.WebRoot != Store.Data, ["size"] = webSize,
                ["pending"] = WebPending, ["error"] = error, ["need"] = need,
            };
        }

        async void MeasureDataFolders()
        {
            var (s, w) = await Task.Run(() => (DataFolder.Size(Store.Characters), DataFolder.Size(Store.WebView2Dir)));
            if (s == skinsSize && w == webSize) return;
            skinsSize = s; webSize = w; PushSettings();
        }

        /// <summary>设置页的按钮：open / change / reset，Skin 或 Web；restartForWeb：现在重开去搬网页缓存</summary>
        void DataFolderAction(string name)
        {
            switch (name)
            {
                case "openSkinFolder": Open(Store.Characters); return;
                case "openWebFolder": Open(Store.WebView2Dir); return;
                case "restartForWeb": Restart(); return;
                case "cancelWebFolder":
                    Store.Settings.Remove("webFolderPending"); Store.SaveSettings(); PushSettings(); return;
                case "resetSkinFolder": if (skinsMoving == null) MoveSkins(Store.Data); return;
                case "resetWebFolder": AskWeb(Store.Data); return;
            }
            var skin = name == "changeSkinFolder";
            if (!skin && name != "changeWebFolder") return;
            if (skin && skinsMoving != null) return;
            ui.BeginInvoke(new Action(() =>
            {
                var now = skin ? Store.SkinsRoot : Store.WebRoot;
                var picked = settings?.ChooseFolder(now, skin ? "选择皮肤放在哪里" : "选择网页缓存放在哪里");
                if (picked == null) return;
                string to = null, problem;
                try
                {
                    var marker = skin ? DataFolder.SkinMarker : DataFolder.WebMarker;
                    to = DataFolder.Same(picked, Store.Data) ? Store.Data : DataFolder.Target(picked, marker, skin ? DataFolder.SkinFolderName : DataFolder.WebFolderName);
                    problem = DataFolder.Problem(to, now, Store.Data, Store.Install, marker);
                    if (problem == null && skin && packJobs.ContainsKey("skin")) problem = "busy";
                }
                catch (Exception e) { Store.Log("选的文件夹用不了: " + e.Message); problem = "write"; }
                if (skin) { skinsFolderError = problem; skinsFolderNeed = 0; if (problem == null) MoveSkins(to); else PushSettings(); }
                else { webFolderError = problem; if (problem == null) AskWeb(to); else PushSettings(); }
            }));
        }

        /// <summary>网页缓存只能在重开时搬：记下来，设置页提示「重开 CrossPet 后生效」</summary>
        void AskWeb(string to)
        {
            webFolderError = null;
            Store.Settings.Remove("webFolderError"); Store.Settings.Remove("webFolderNeed");
            if (DataFolder.Same(to, Store.WebRoot)) Store.Settings.Remove("webFolderPending"); else Store.Settings["webFolderPending"] = to;
            Store.SaveSettings();
            PushSettings();
        }

        void Restart()
        {
            try
            {
                Store.FlushSettings();
                var me = Process.GetCurrentProcess();
                // 新进程先等这个进程退干净再抢「只开一个」的锁（借渲染恢复的接班参数，retry = 照常打开）
                Process.Start(new ProcessStartInfo(Path.Combine(Store.Install, "CrossPet.exe"), $"--render-restart {me.Id} {me.StartTime.ToUniversalTime().Ticks} retry")
                    { UseShellExecute = false, WorkingDirectory = Store.Install });
                Quit();
            }
            catch (Exception e) { Store.Log("重开失败: " + e.Message); }
        }

        async void MoveSkins(string to)
        {
            var from = Store.SkinsRoot;
            if (DataFolder.Same(from, to)) { PushSettings(); return; }
            if (packJobs.ContainsKey("skin")) { skinsFolderError = "busy"; PushSettings(); return; }
            skinsMoving = 0; skinsFolderError = null; skinsFolderNeed = 0;
            PushSettings();
            Store.Log($"皮肤开始从 {from} 搬到 {to}");
            var before = packTasks.TryGetValue("skin", out var t) ? t : Task.CompletedTask;
            long need = 0;
            var run = Task.Run(async () =>
            {
                try { await before.ConfigureAwait(false); } catch { }
                return DataFolder.MoveSkins(Store.Data, from, to,
                    pct => ui.BeginInvoke(new Action(() => { if (skinsMoving != null) { skinsMoving = pct; PushSettings(); } })),
                    () => ui.Invoke(() => UseSkinFolder(to)), out need, Store.Log);
            });
            packTasks["skin"] = run;   // 搬的时候点了下载皮肤：排在后面，下到新位置
            string end;
            try { end = await run; } catch (Exception e) { Store.Log("搬皮肤出错: " + e); end = "copy"; }
            skinsMoving = null;
            Store.Log($"搬皮肤：{end}");
            if (end == "done") MeasureDataFolders();
            else if (end != "same") { skinsFolderError = end; skinsFolderNeed = need; }
            PushSettings();
        }

        bool UseSkinFolder(string to)
        {
            var had = Store.Settings.TryGetValue("skinsFolder", out var last);
            if (DataFolder.Same(to, Store.Data)) Store.Settings.Remove("skinsFolder"); else Store.Settings["skinsFolder"] = to;
            if (Store.SaveSettings()) { Store.ApplyCardsRoot(); return true; }
            if (had) Store.Settings["skinsFolder"] = last; else Store.Settings.Remove("skinsFolder");
            return false;
        }
    }
}
