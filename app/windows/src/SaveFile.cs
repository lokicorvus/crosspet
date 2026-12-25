using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;

namespace CrossPet
{
    /// <summary>导出 / 导入存档的文件部分，不碰界面（LogicTests 覆盖）。导入：整份连编号一次写进 import-pending.json，
    /// 再从它写出三份文件和编号；中途断电，下次启动接着做完。和 Mac 的 SaveFile.swift 是同一套，
    /// 设计 docs/superpowers/specs/2026-12-25-导出导入存档-design.md</summary>
    public sealed class SaveFile
    {
        public const int MaxBytes = 5 * 1024 * 1024, KeepBackups = 5;
        public const string BackupPrefix = "CrossPet-存档-备份-";
        public static readonly string[] Parts = { "notebook", "cards", "friendship" };

        readonly string root;
        readonly Func<string, Dictionary<string, object>> read;   // 没有 / 坏了是 null
        readonly Action<string, object> write;                    // 先写临时文件再换上；写不成就抛

        public SaveFile(string root, Func<string, Dictionary<string, object>> read, Action<string, object> write)
        {
            this.root = root; this.read = read; this.write = write;
        }
        public string Pending => Path.Combine(root, "import-pending.json");
        public string StampFile => Path.Combine(root, "save-stamp.json");
        public string Backups => Path.Combine(root, "backups");
        public string FileOf(string part) => Path.Combine(root, part + ".json");
        public string Stamp => Text(read(StampFile), "id");

        static object Get(Dictionary<string, object> d, string key) => d != null && d.TryGetValue(key, out var v) ? v : null;
        static string Text(Dictionary<string, object> d, string key) => Get(d, key) as string;
        static bool Whole(Dictionary<string, object> save) => save != null && Parts.All(p => Get(save, p) is Dictionary<string, object>);

        /// <summary>现在的进度打成一份</summary>
        public Dictionary<string, object> Pack(string version, object names, object skins)
        {
            var save = new Dictionary<string, object>
            {
                ["app"] = "CrossPet", ["kind"] = "save", ["v"] = 1, ["appVersion"] = version,
                ["exportedAt"] = DateTime.UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'"), ["names"] = names, ["skins"] = skins,
            };
            foreach (var part in Parts) if (read(FileOf(part)) is Dictionary<string, object> o) save[part] = o;
            return save;
        }

        /// <summary>导入前的备份：写不成就抛，外面不许接着导入。只留最近几份，只删自己建的</summary>
        public string Backup(Dictionary<string, object> save, DateTime now)
        {
            Directory.CreateDirectory(Backups);
            var file = Path.Combine(Backups, BackupPrefix + now.ToString("yyyy-MM-dd-HHmmss-fff") + ".json");
            write(file, save);
            foreach (var old in Directory.GetFiles(Backups, BackupPrefix + "*.json").OrderByDescending(f => f, StringComparer.Ordinal).Skip(KeepBackups))
                try { File.Delete(old); } catch (Exception e) when (e is IOException || e is UnauthorizedAccessException) { }
            return file;
        }

        public void Stage(Dictionary<string, object> save, string id)
        {
            if (!Whole(save)) throw new InvalidDataException("存档缺了一部分");
            write(Pending, new Dictionary<string, object> { ["id"] = id, ["save"] = save });
        }

        /// <summary>把待导入的那份写进去。没有待导入的返回 null；做成了返回那份（名字、衣服由外面存）；
        /// 写到一半失败：三份文件恢复原样、待导入的删掉，抛出去</summary>
        public Dictionary<string, object> Apply()
        {
            if (!File.Exists(Pending)) return null;
            var p = read(Pending);
            var id = Text(p, "id");
            var save = Get(p, "save") as Dictionary<string, object>;
            if (id == null || !Whole(save) || id == Stamp) { Drop(Pending); return null; }   // 坏的，或者上次做完了只是没删掉
            var old = Parts.Select(part => File.Exists(FileOf(part)) ? File.ReadAllBytes(FileOf(part)) : null).ToArray();
            try
            {
                foreach (var part in Parts) write(FileOf(part), save[part]);
                write(StampFile, new Dictionary<string, object> { ["id"] = id });
            }
            catch
            {
                for (var i = 0; i < Parts.Length; i++)
                    try { if (old[i] != null) File.WriteAllBytes(FileOf(Parts[i]), old[i]); else File.Delete(FileOf(Parts[i])); }
                    catch (Exception e) when (e is IOException || e is UnauthorizedAccessException) { }
                Drop(Pending);
                throw;
            }
            Drop(Pending);
            return save;
        }
        static void Drop(string file) { try { File.Delete(file); } catch (Exception e) when (e is IOException || e is UnauthorizedAccessException) { } }
    }
}
