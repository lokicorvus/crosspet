using System;
using System.IO;
using System.Linq;
using System.Text;
using CrossPet;

/// 皮肤、网页缓存换位置：换好、存好设置才删旧的；哪一步不成都继续用旧的；数据目录\characters 一直能读到立绘
static class DataFolderTests
{
    static string T;
    static string P(params string[] p) => Path.Combine(new[] { T }.Concat(p).ToArray());
    static void Write(string file, string text) { Directory.CreateDirectory(Path.GetDirectoryName(file)); File.WriteAllText(file, text, new UTF8Encoding(false)); }
    static string Read(string file) => File.Exists(file) ? File.ReadAllText(file) : null;

    public static void Run(Action<string, bool> check)
    {
        if (!OperatingSystem.IsWindows()) { check("皮肤文件夹：目录链接只在 Windows 上测（跳过）", true); return; }
        T = Path.Combine(Path.GetTempPath(), "crosspet-datafolder-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(T);
        try { All(check); } finally { try { DataFolder.RemoveLink(P("data", "characters")); } catch { } try { Directory.Delete(T, true); } catch { } }
    }

    static void All(Action<string, bool> check)
    {
        var data = P("data"); var install = P("app");
        Write(P("data", "characters", "gpt", "idle.webp"), "gpt"); Write(P("data", "characters", "my-skin", "idle.webp"), new string('s', 4000));
        Write(P("data", "settings.json"), "{}");
        var idle = P("data", "characters", "gpt", "idle.webp");

        var to = DataFolder.Target(P("disk"), DataFolder.SkinMarker, DataFolder.SkinFolderName);
        check("皮肤位置：在选的地方建自己的文件夹", to == P("disk", DataFolder.SkinFolderName));
        check("皮肤位置：不能放进程序、数据目录", DataFolder.Problem(P("app", "x"), data, data, install, DataFolder.SkinMarker) == "own"
            && DataFolder.Problem(P("data", "x"), data, data, install, DataFolder.SkinMarker) == "own");
        Write(P("busy", DataFolder.SkinFolderName, "照片.jpg"), "别人的");
        check("皮肤位置：同名文件夹里有别的东西不用", DataFolder.Problem(P("busy", DataFolder.SkinFolderName), data, data, install, DataFolder.SkinMarker) == "occupied");

        string Move(string from, string dest, Func<bool> commit = null) => DataFolder.MoveSkins(data, from, dest, _ => { }, commit ?? (() => true), out _);
        check("搬皮肤：设置没存上，换回原样", Move(data, to, () => false) == "save" && Read(idle) == "gpt" && !DataFolder.IsLink(P("data", "characters")) && !Directory.Exists(to));
        Write(P("file"), "x");
        check("搬皮肤：写不进去", Move(data, P("file", "y")) == "write" && Read(idle) == "gpt");

        var seen = -1; var up = true; var readyAtCommit = false;
        var r = DataFolder.MoveSkins(data, data, to, p => { up &= p >= seen; seen = p; },
            () => { readyAtCommit = Read(Path.Combine(to, "characters", "gpt", "idle.webp")) == "gpt"; return true; }, out _);
        check("搬皮肤：搬成了，数据目录里换成指过去的链接，立绘照样读得到", r == "done" && readyAtCommit && DataFolder.IsLink(P("data", "characters")) && Read(idle) == "gpt");
        check("搬皮肤：真的文件在新位置，带记号，旧的删了", File.Exists(Path.Combine(to, DataFolder.SkinMarker)) && File.Exists(Path.Combine(to, "characters", "my-skin", "idle.webp"))
            && !Directory.Exists(P("data", "characters.old")) && seen == 100 && up);
        Write(P("data", "characters", "new", "idle.webp"), "写进链接");
        check("搬皮肤：之后写进数据目录\\characters 的落在新位置", Read(Path.Combine(to, "characters", "new", "idle.webp")) == "写进链接");
        check("启动检查：新位置好好的不动", !DataFolder.RepairSkins(data, to, _ => { }));

        var to2 = DataFolder.Target(P("disk2"), DataFolder.SkinMarker, DataFolder.SkinFolderName);
        check("再换一次：从自己选的位置换到另一个，旧位置收走", Move(to, to2) == "done" && Read(idle) == "gpt" && !Directory.Exists(to) && Directory.Exists(Path.Combine(to2, "characters")));
        check("恢复默认：搬回数据目录，链接换成真文件夹", Move(to2, data) == "done" && !DataFolder.IsLink(P("data", "characters")) && Read(idle) == "gpt" && !Directory.Exists(to2));

        // 盘没插上：链接指着的地方不在了
        var to3 = DataFolder.Target(P("usb"), DataFolder.SkinMarker, DataFolder.SkinFolderName);
        Move(data, to3);
        Directory.Delete(P("usb"), true);
        var fell = DataFolder.RepairSkins(data, to3, _ => { });
        check("启动检查：选的位置不在了，回到数据目录（不留坏链接）", fell && !DataFolder.IsLink(P("data", "characters")));

        // 搬到一半断电：characters 挪开了还没换上
        Directory.CreateDirectory(P("data", "characters.old", "gpt")); Write(P("data", "characters.old", "gpt", "idle.webp"), "旧的");
        if (Directory.Exists(P("data", "characters"))) Directory.Delete(P("data", "characters"), true);
        DataFolder.RepairSkins(data, data, _ => { });
        check("启动检查：上次换到一半，把原来的挪回来", Read(idle) == "旧的");

        // 网页缓存：浏览器自己的缓存不搬，网页存的东西搬
        Write(P("data", "webview2", "EBWebView", "Default", "Local Storage", "leveldb", "000003.log"), "小本子");
        Write(P("data", "webview2", "EBWebView", "Default", "Cache", "Cache_Data", "f_000001"), new string('c', 9000));
        var web = DataFolder.Target(P("disk"), DataFolder.WebMarker, DataFolder.WebFolderName);
        check("网页缓存：搬过去", DataFolder.MoveWeb(data, data, web, out _) == "done"
            && Read(Path.Combine(web, "webview2", "EBWebView", "Default", "Local Storage", "leveldb", "000003.log")) == "小本子");
        check("网页缓存：浏览器缓存不搬", !Directory.Exists(Path.Combine(web, "webview2", "EBWebView", "Default", "Cache")));
        check("网页缓存：存好设置之前旧的还在", Read(P("data", "webview2", "EBWebView", "Default", "Local Storage", "leveldb", "000003.log")) == "小本子");
        DataFolder.CleanWeb(data, data);
        check("网页缓存：删旧的只删 webview2，设置留着", !Directory.Exists(P("data", "webview2")) && File.Exists(P("data", "settings.json")));
        check("网页缓存：搬回默认", DataFolder.MoveWeb(data, web, data, out _) == "done" && Read(P("data", "webview2", "EBWebView", "Default", "Local Storage", "leveldb", "000003.log")) == "小本子");
        DataFolder.CleanWeb(data, web);
        check("网页缓存：自己建的文件夹收走", !Directory.Exists(web));
    }
}
