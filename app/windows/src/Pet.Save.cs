using System;
using System.Collections.Generic;
using System.IO;

namespace CrossPet
{
    /// <summary>设置「高级 → 存档」：导出、导入、备份文件夹。检查文件和两边对比在网页（save-file.js），写文件在 SaveFile.cs</summary>
    sealed partial class Pet
    {
        static readonly SaveFile SaveFiles = new SaveFile(Store.Data, Store.ReadJson, Store.WriteJson);
        /// <summary>正在导入存档：旧页面还在记账，从开始写到重载完，它发来的进度都不收</summary>
        static bool importingSave;

        static Dictionary<string, object> CurrentSave() => SaveFiles.Pack(Store.Version, Store.Names, Store.Skins ?? new Dictionary<string, object>());
        void SaveDone(string error = null) =>
            settings?.Run($"saveDone({Store.Json.Serialize(new Dictionary<string, object> { ["ok"] = error == null, ["error"] = error ?? "" })})");

        // 选文件的窗口要等网页消息的回调返回再开（和选卡图文件夹一样）
        void ExportSave() => ui.BeginInvoke(new Action(() =>
        {
            var file = settings?.ChooseSaveTarget($"CrossPet-{Lang.T("存档")}-{DateTime.Now:yyyy-MM-dd}.json");
            if (file == null) return;
            try { Store.WriteJson(file, CurrentSave()); }
            catch (Exception e) { Store.Log("导出存档失败: " + e.Message); SaveDone("没能导出，换个位置再试"); }
        }));

        void PickSave() => ui.BeginInvoke(new Action(() =>
        {
            var file = settings?.ChooseSave();
            if (file == null) return;
            string text = null;
            try
            {
                if (new FileInfo(file).Length > SaveFile.MaxBytes) { SaveDone("文件太大了，不像是 CrossPet 的存档"); return; }
                text = File.ReadAllText(file);
            }
            catch (Exception e) { Store.Log("读存档失败: " + e.Message); }
            settings?.Run($"savePicked({Store.Json.Serialize(new Dictionary<string, object> { ["text"] = text, ["current"] = CurrentSave() })})");
        }));

        /// <summary>设置页点了「换成这份」：先备份，再写，再重载桌宠页面（载入完在 restore 之前整份换，见 AdoptSaveCode）</summary>
        void ImportSave(Dictionary<string, object> save)
        {
            try { SaveFiles.Backup(CurrentSave(), DateTime.Now); }
            catch (Exception e) { Store.Log("导入前备份失败: " + e.Message); SaveDone("没能备份现在的进度，所以没有导入"); return; }
            importingSave = true;
            cards?.Close();
            CloseNotebook(false);
            var done = false;
            try { SaveFiles.Stage(save, Guid.NewGuid().ToString("N")); done = ApplyPendingSave(); }
            catch (Exception e) { Store.Log("导入存档失败: " + e.Message); }
            if (!done) { importingSave = false; SaveDone("没写进去，已经换回原来的进度"); return; }
            Reload();
            SaveDone();
        }

        /// <summary>启动时也调一次：上次导入到一半断电的接着做完</summary>
        static bool ApplyPendingSave()
        {
            try
            {
                var save = SaveFiles.Apply();
                if (save == null) return false;
                foreach (var key in new[] { "names", "skins" })
                    Store.Settings[key] = save.TryGetValue(key, out var v) && v is Dictionary<string, object> d ? d : new Dictionary<string, object>();
                Store.SaveSettings();
                Store.Log("导入了存档");
                return true;
            }
            catch (Exception e) { Store.Log("导入存档失败，换回原来的: " + e.Message); return false; }
        }

        /// <summary>放在 restore 之前执行的一句；没导入过是空的</summary>
        static string AdoptSaveCode() => SaveFiles.Stamp is string stamp
            ? $"adoptSave({{ stamp: {Q(stamp)}, notebook: {SavedNotebookJson()}, cards: {SavedCardsJson()}, friendship: {SavedFriendshipJson()} }}); " : "";

        static void OpenBackups()
        {
            try { Directory.CreateDirectory(SaveFiles.Backups); } catch (Exception e) { Store.Log("建备份文件夹失败: " + e.Message); return; }
            Open(SaveFiles.Backups);
        }
    }
}
