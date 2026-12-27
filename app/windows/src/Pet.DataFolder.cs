using System;
using System.Collections.Generic;
using System.IO;
using System.Threading.Tasks;

namespace CrossPet
{
    /// <summary>设置 → 通用 → 皮肤放在哪：选文件夹、搬、报进度。规则和搬的过程在 DataFolder.cs（卡图的在 Pet.CardFolder.cs）。
    /// 设置里存 skinsFolder（用户选的位置，没有就是默认）。那边不在时设置留着，Store.SkinsRoot 先用数据目录</summary>
    sealed partial class Pet
    {
        int? skinsMoving; string skinsFolderError; long skinsFolderNeed; long? skinsSize;

        /// <summary>启动时（读立绘之前）：皮肤换过位置的，确认那边还在、接上；不在就先用数据目录</summary>
        void StartSkinFolder()
        {
            try { DataFolder.Start(Store.Data, Store.SkinsChosen, Store.Install, Store.Log); }
            catch (Exception e) { Store.Log("检查皮肤文件夹失败: " + e.Message); }
            Store.ApplyCardsRoot();   // 链接接上了没有，决定现在用哪边
        }

        static bool SkinsAway => Store.SkinsChosen != Store.Data && Store.SkinsRoot == Store.Data;

        /// <summary>给设置页的（文字在 web/data-folder.js）</summary>
        Dictionary<string, object> SkinFolderState() => new Dictionary<string, object>
        {
            ["path"] = Store.SkinsChosen, ["custom"] = Store.SkinsChosen != Store.Data, ["away"] = SkinsAway, ["size"] = skinsSize,
            ["moving"] = skinsMoving, ["error"] = skinsFolderError, ["need"] = skinsFolderNeed,
        };

        async void MeasureSkins()
        {
            var root = Store.SkinsRoot;
            var size = await Task.Run(() => DataFolder.Size(Path.Combine(root, "characters")));
            if (root != Store.SkinsRoot || size == skinsSize) return;
            skinsSize = size; PushSettings();
        }

        /// <summary>设置页的「更改…」「恢复默认」「打开」</summary>
        void SkinFolderAction(string name)
        {
            if (name == "openSkinFolder") { Open(Store.Characters); return; }
            if (skinsMoving != null) return;
            skinsFolderError = null; skinsFolderNeed = 0;
            if (packJobs.ContainsKey("skin")) { skinsFolderError = "busy"; PushSettings(); return; }
            if (name == "resetSkinFolder") { MoveSkins(Store.Data); return; }
            // 等网页消息的回调返回再开选文件夹的窗口
            ui.BeginInvoke(new Action(() =>
            {
                var picked = settings?.ChooseFolder(Store.SkinsChosen, "选择皮肤放在哪里");
                if (picked == null || skinsMoving != null) return;
                string to = null;
                try
                {
                    to = DataFolder.Same(picked, Store.Data) ? Store.Data : DataFolder.Target(picked, DataFolder.SkinMarker, DataFolder.SkinFolderName);
                    skinsFolderError = packJobs.ContainsKey("skin") ? "busy" : DataFolder.Problem(to, Store.SkinsRoot, Store.Data, Store.Install, DataFolder.SkinMarker);
                }
                catch (Exception e) { Store.Log("选的皮肤文件夹用不了: " + e.Message); skinsFolderError = "write"; }
                if (skinsFolderError == null) MoveSkins(to); else PushSettings();
            }));
        }

        async void MoveSkins(string to)
        {
            var from = Store.SkinsRoot;
            if (DataFolder.Same(from, to))
            {
                // 选的盘不在，点了「恢复默认」：现在用的就是数据目录，只要忘掉那个位置
                if (SkinsAway && !UseSkinFolder(to)) skinsFolderError = "save";
                PushSettings(); return;
            }
            skinsMoving = 0;
            PushSettings();
            Store.Log($"皮肤开始从 {from} 搬到 {to}");
            var before = packTasks.TryGetValue("skin", out var t) ? t : Task.CompletedTask;
            long need = 0;
            var run = Task.Run(async () =>
            {
                try { await before.ConfigureAwait(false); } catch { }
                var r = DataFolder.MoveSkins(Store.Data, from, to, Store.Install,
                    pct => ui.BeginInvoke(new Action(() => { if (skinsMoving != null && skinsMoving != pct) { skinsMoving = pct; PushSettings(); } })),
                    () => ui.Invoke(() => UseSkinFolder(to)), out need, Store.Log);
                if (r == "attached") try { Store.SyncResources(); } catch (Exception e) { Store.Log("同步角色失败: " + e.Message); }   // 那边的内置角色可能是旧版的
                return r;
            });
            packTasks["skin"] = run;   // 搬的时候点了下载皮肤：排在后面，下到新位置
            string end;
            try { end = await run; } catch (Exception e) { Store.Log("搬皮肤出错: " + e); end = "copy"; }
            skinsMoving = null;
            Store.Log($"搬皮肤：{end}");
            if (end == "attached")
            {
                // 那边可能多几套皮肤、几个角色：重新认一遍
                LoadCharacters();
                Js($"init({ManifestJson})");
                StartSkinPacks();
            }
            if (end == "done" || end == "attached") MeasureSkins();
            else if (end != "same") { skinsFolderError = end; skinsFolderNeed = need; }
            PushSettings();
        }

        /// <summary>新位置备好了：存设置。存不上就还原，继续用旧的</summary>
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
