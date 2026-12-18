using System;
using System.Collections.Generic;
using System.IO;
using CrossPet;

static class ResourceSyncTests
{
    public static void Run(Action<string, bool> check)
    {
        var root = Path.Combine(Path.GetTempPath(), "crosspet-sync-" + Guid.NewGuid().ToString("N"));
        var src = Path.Combine(root, "install", "pet");
        var dst = Path.Combine(root, "data", "pet");
        void Put(string file, string text)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(file));
            File.WriteAllText(file, text);
        }
        var versions = new Dictionary<string, string>();
        int Sync() => ResourceSync.Character(src, dst, versions);
        string Source(string name) => Path.Combine(src, name);
        string Target(string name) => Path.Combine(dst, name);
        string Get(string name) => File.ReadAllText(Target(name));
        try
        {
            Put(Source("character.json"), "{}");
            Put(Source("idle.webp"), "hi");
            Put(Source("reading.png"), "old");
            Put(Source("raw/skip.webp"), "raw");
            Put(Source("sub/extra"), "extra");

            Put(Path.Combine(root, "data", "custom", "idle.webp"), "custom");
            check("同步：首次复制内置角色，跳过 raw", Sync() == 4 && Get("idle.webp") == "hi" && !Directory.Exists(Target("raw")));
            Put(Target("user/notes.txt"), "notes");
            check("同步：重复启动不复制，图片也不打开读", LockedSync());
            bool LockedSync()
            {
                using (File.Open(Target("idle.webp"), FileMode.Open, FileAccess.Read, FileShare.None))
                    return Sync() == 0;
            }
            File.Delete(Target("idle.webp"));
            check("同步：只补缺图", Sync() == 1 && Get("idle.webp") == "hi");
            Put(Target("idle.webp"), "");
            check("同步：同时间戳但图片被截断", SetSameTimeAndSync("idle.webp") == 1 && Get("idle.webp") == "hi");
            Put(Target("idle.webp"), "no");
            File.SetLastWriteTimeUtc(Target("idle.webp"), DateTime.UtcNow.AddDays(-2));
            check("同步：修复同大小改图", Sync() == 1 && Get("idle.webp") == "hi");
            Put(Target("character.json"), "[]");
            check("同步：修复同大小同时间戳的角色定义", SetSameTimeAndSync("character.json") == 1 && Get("character.json") == "{}");
            int SetSameTimeAndSync(string name)
            {
                File.SetLastWriteTimeUtc(Target(name), File.GetLastWriteTimeUtc(Source(name)));
                return Sync();
            }
            Put(Source("idle.webp"), "v2");
            File.SetLastWriteTimeUtc(Source("idle.webp"), DateTime.UtcNow.AddDays(-1));
            File.Delete(Source("reading.png"));
            check("同步：新包更新图片、移除废弃姿态，保留其他目录", Sync() == 1 && Get("idle.webp") == "v2"
                && !File.Exists(Target("reading.png")) && Get("user/notes.txt") == "notes"
                && File.ReadAllText(Path.Combine(root, "data", "custom", "idle.webp")) == "custom");
            Put(Source("character.json"), "{\"skinOf\":\"gpt\"}");
            Put(Source(PackStore.StampName), "{\"version\":\"outdated\"}");
            versions["pet"] = "new";
            check("同步：旧安装包残留皮肤不覆盖下载版", Sync() == 0 && Get("character.json") == "{}");
            Put(Source(PackStore.StampName), "{\"version\":\"new\"}");
            Put(Source("idle.webp"), "X2");
            File.SetLastWriteTimeUtc(Source("idle.webp"), File.GetLastWriteTimeUtc(Target("idle.webp")));
            check("同步：皮肤版本变更时不信旧图片时间戳", Sync() > 0 && Get("idle.webp") == "X2"
                && PackStore.InstalledVersion(dst) == "new" && Sync() == 0);
        }
        finally { if (Directory.Exists(root)) Directory.Delete(root, true); }
    }
}
