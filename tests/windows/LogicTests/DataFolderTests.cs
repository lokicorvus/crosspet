using System;
using System.IO;
using System.Linq;
using System.Text;
using CrossPet;

/// 皮肤换位置：换好、存好设置才删旧的；哪一步不成都继续用旧的；数据目录\characters 一直能读到立绘
static class DataFolderTests
{
    static string T;
    static string P(params string[] p) => Path.Combine(new[] { T }.Concat(p).ToArray());
    static void Write(string file, string text) { Directory.CreateDirectory(Path.GetDirectoryName(file)); File.WriteAllText(file, text, new UTF8Encoding(false)); }
    static string Read(string file) => File.Exists(file) ? File.ReadAllText(file) : null;

    public static void Run(Action<string, bool> check)
    {
        // macOS 上没有 junction，用符号链接顶替，规则一样测；mklink 本身只有在 Windows 上才测得到
        if (!OperatingSystem.IsWindows()) DataFolder.Linker = (link, target) => Directory.CreateSymbolicLink(link, target);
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

        string Move(string from, string dest, Func<bool> commit = null) => DataFolder.MoveSkins(data, from, dest, install, _ => { }, commit ?? (() => true), out _);
        check("搬皮肤：设置没存上，换回原样", Move(data, to, () => false) == "save" && Read(idle) == "gpt" && !DataFolder.IsLink(P("data", "characters")) && !Directory.Exists(to));
        Write(P("file"), "x");
        check("搬皮肤：写不进去", Move(data, P("file", "y")) == "write" && Read(idle) == "gpt");

        var seen = -1; var up = true; var readyAtCommit = false;
        var r = DataFolder.MoveSkins(data, data, to, install, p => { up &= p >= seen; seen = p; },
            () => { readyAtCommit = Read(Path.Combine(to, "characters", "gpt", "idle.webp")) == "gpt"; return true; }, out _);
        check("搬皮肤：搬成了，数据目录里换成指过去的链接，立绘照样读得到", r == "done" && readyAtCommit && DataFolder.IsLink(P("data", "characters")) && Read(idle) == "gpt");
        check("搬皮肤：真的文件在新位置，带记号，旧的删了", File.Exists(Path.Combine(to, DataFolder.SkinMarker)) && File.Exists(Path.Combine(to, "characters", "my-skin", "idle.webp"))
            && !Directory.Exists(P("data", "characters.old")) && seen == 100 && up);
        Write(P("data", "characters", "new", "idle.webp"), "写进链接");
        check("搬皮肤：之后写进数据目录\\characters 的落在新位置", Read(Path.Combine(to, "characters", "new", "idle.webp")) == "写进链接");
        check("启动检查：新位置好好的不动", DataFolder.Start(data, to, install, _ => { }) && Read(idle) == "gpt" && DataFolder.IsLink(P("data", "characters")));

        var to2 = DataFolder.Target(P("disk2"), DataFolder.SkinMarker, DataFolder.SkinFolderName);
        check("再换一次：从自己选的位置换到另一个，旧位置收走", Move(to, to2) == "done" && Read(idle) == "gpt" && !Directory.Exists(to) && Directory.Exists(Path.Combine(to2, "characters")));
        check("恢复默认：搬回数据目录，链接换成真文件夹", Move(to2, data) == "done" && !DataFolder.IsLink(P("data", "characters")) && Read(idle) == "gpt" && !Directory.Exists(to2));

        // 盘没插上：先用数据目录顶着，插回来接上，那边的一个都不能少（原来会清空，用户自己做的角色就没了）
        var usb = DataFolder.Target(P("usb"), DataFolder.SkinMarker, DataFolder.SkinFolderName);
        string Usb(params string[] p) => Path.Combine(new[] { usb, "characters" }.Concat(p).ToArray());
        string Here(params string[] p) => Path.Combine(new[] { data, "characters" }.Concat(p).ToArray());
        string[] Kept() => Directory.GetDirectories(data, "characters-kept-*");
        void Unplug() => Directory.Move(P("usb"), P("unplugged"));
        void Plug() => Directory.Move(P("unplugged"), P("usb"));
        bool Start(string root) => DataFolder.Start(data, root, install, _ => { });
        Write(P("app", "characters", "gpt", "character.json"), "{}"); Write(Here("gpt", "character.json"), "{}");
        check("准备：搬到移动硬盘", Move(data, usb) == "done" && Read(Usb("my-skin", "idle.webp")) != null);

        Unplug();
        check("盘不在：说一声，不留坏链接", !Start(usb) && !DataFolder.IsLink(Here()));
        Write(Here("gpt", "character.json"), "{}"); Write(Here("gpt", "idle.webp"), "新装的 gpt");   // SyncResources 会放回内置角色
        Write(Here("made-offline", "idle.webp"), "没插盘时做的");
        check("盘还不在：再启动一次，顶着用的还在", !Start(usb) && Read(Here("made-offline", "idle.webp")) == "没插盘时做的");
        Plug();
        check("盘回来了：自动接上，自己做的角色还在", Start(usb) && DataFolder.IsLink(Here()) && Read(Here("my-skin", "idle.webp")) == new string('s', 4000));
        check("盘回来了：没插盘时做的也带过去，内置的不留多余的一份", Read(Usb("made-offline", "idle.webp")) == "没插盘时做的" && Kept().Length == 0 && !Directory.Exists(P("data", "characters.old")));

        // 随程序装的 LICENSE.md 直接放在 characters 下，不是角色：别为它留一份、误报有同名角色（1.4.6 虚拟机实测）
        Write(P("app", "characters", "LICENSE.md"), "新版说明"); Write(Usb("LICENSE.md"), "旧版说明"); Write(Usb("一样的.txt"), "同");
        Unplug(); Start(usb); Write(Here("LICENSE.md"), "新版说明"); Write(Here("一样的.txt"), "同"); Plug();
        check("盘回来了：只剩随程序装的和两边一样的散文件，不多留一份", Start(usb) && Kept().Length == 0 && !Directory.Exists(P("data", "characters.old")));
        Unplug(); Start(usb); Write(Here("LICENSE.md"), "新版说明"); Write(Here("我的笔记.txt"), "自己写的"); Plug();
        var said = "";
        check("盘回来了：自己放的散文件留着，不说成同名角色", DataFolder.Start(data, usb, install, t => said += t) && Kept().Length == 1
            && Read(Path.Combine(Kept()[0], "我的笔记.txt")) == "自己写的" && !File.Exists(Path.Combine(Kept()[0], "LICENSE.md")) && !said.Contains("同名"));
        foreach (var k in Kept()) Directory.Delete(k, true);

        // 两边都有同名、内容不同的自制角色：都不能丢
        Unplug(); Start(usb); Write(Here("my-skin", "idle.webp"), "另一个版本"); Plug();
        check("同名但不一样：用硬盘上的，另一份留在数据目录", Start(usb) && Read(Here("my-skin", "idle.webp")) == new string('s', 4000)
            && Kept().Length == 1 && Read(Path.Combine(Kept()[0], "my-skin", "idle.webp")) == "另一个版本");
        Directory.Delete(Kept()[0], true);

        // 盘不在时点了恢复默认，插回来又重新选那里
        Unplug(); Start(usb); Write(Here("gpt", "idle.webp"), "gpt"); Plug();
        check("重新选回有皮肤的位置：设置没存上，两边都不变", Move(data, usb, () => false) == "save" && !DataFolder.IsLink(Here()) && Read(Here("gpt", "idle.webp")) == "gpt" && Read(Usb("my-skin", "idle.webp")) == new string('s', 4000));
        check("重新选回有皮肤的位置：接上，不清空", Move(data, usb) == "attached" && Read(Here("my-skin", "idle.webp")) == new string('s', 4000) && DataFolder.IsLink(Here()));
        Write(P("other", DataFolder.SkinMarker), ""); Write(P("other", "characters", "别的", "idle.webp"), "x");
        check("两个自选位置都有皮肤：不搬，都不动", Move(usb, P("other")) == "used" && Read(P("other", "characters", "别的", "idle.webp")) == "x" && Read(Here("my-skin", "idle.webp")) != null);

        // 断电：每一步停下来，再启动都不能丢
        Directory.Move(Usb(), P("tmp")); Directory.Move(P("tmp"), Usb());
        DataFolder.RemoveLink(Here());
        check("断电：链接没建好，启动时补上", Start(usb) && DataFolder.IsLink(Here()) && Read(Here("my-skin", "idle.webp")) != null);
        check("恢复默认：都搬回来", Move(usb, data) == "done" && !DataFolder.IsLink(Here()) && Read(Here("my-skin", "idle.webp")) == new string('s', 4000) && Read(Here("made-offline", "idle.webp")) != null && !Directory.Exists(usb));
        Directory.Move(Here(), P("data", "characters.old"));
        check("断电：挪开了还没换上，挪回来", Start(data) && Read(Here("my-skin", "idle.webp")) != null && !Directory.Exists(P("data", "characters.old")));
        Directory.Move(Here(), P("data", "characters.old")); Write(P("half", DataFolder.SkinMarker), ""); Write(P("half", "characters", "gpt", "idle.webp"), "复制的");
        DataFolder.MakeLink(Here(), P("half", "characters"));
        check("断电：链接建好了、设置还没存，换回原来的", Start(data) && !DataFolder.IsLink(Here()) && Read(Here("my-skin", "idle.webp")) != null);
        Directory.Move(Here(), P("data", "characters.old")); DataFolder.MakeLink(Here(), P("half", "characters"));
        check("断电：设置存好了、旧的没删完，旧的里那边没有的不能删", Start(P("half")) && DataFolder.IsLink(Here()) && Kept().Length == 1 && Read(Path.Combine(Kept()[0], "my-skin", "idle.webp")) != null);
        Write(P("half2", DataFolder.SkinMarker), ""); Write(P("half2", "characters", "gpt", "idle.webp"), "另一处");
        check("链接指着别处：改指设置里的位置", Start(P("half2")) && Read(Here("gpt", "idle.webp")) == "另一处" && Read(P("half", "characters", "gpt", "idle.webp")) == "复制的");
    }
}
