using System;
using System.IO;
using System.Linq;
using System.Text;
using CrossPet;

/// 卡图换位置（#107）：搬成了旧的才删，哪一步不成都继续用旧的，别人的文件一个不碰
static class CardFolderTests
{
    static string T;
    static string P(params string[] p) => Path.Combine(new[] { T }.Concat(p).ToArray());
    static void Write(string file, string text) { Directory.CreateDirectory(Path.GetDirectoryName(file)); File.WriteAllText(file, text, new UTF8Encoding(false)); }
    static string Fill(string root, string id = "CP-01", string tag = "")
    {
        Write(Path.Combine(root, "cards", id, "cards.json"), "{\"v\":\"" + tag + "\"}");
        Write(Path.Combine(root, "cards", id, "img", "a.webp"), new string('a', 5000));
        Write(Path.Combine(root, "cards", id, "thumb", "a.webp"), "small");
        PackStore.InstalledVersion(Path.Combine(root, "cards", id));
        return root;
    }
    static string Ver(string root, string id = "CP-01") => PackStore.VersionOf(Path.Combine(root, "cards", id));
    static string Move(string from, string to, string data, Func<bool> commit = null) => CardFolder.Move(from, to, data, _ => { }, commit ?? (() => true), out _);

    public static void Run(Action<string, bool> check)
    {
        T = Path.Combine(Path.GetTempPath(), "crosspet-cardfolder-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(T);
        try { All(check); } finally { try { Directory.Delete(T, true); } catch { } }
    }

    static void All(Action<string, bool> check)
    {
        var data = Fill(P("data")); Write(P("data", "cards.json"), "我的收集"); Write(P("data", "characters", "gpt", "idle.webp"), "x");
        var install = P("app"); var v = Ver(data); var disk = P("disk"); Directory.CreateDirectory(disk);

        check("卡图位置：没存过、存坏了就是数据目录", CardFolder.Root(null, data) == data && CardFolder.Root("相对路径", data) == data && CardFolder.Root(5, data) == data);
        var to = CardFolder.Target(disk);
        check("卡图位置：在选的地方建自己的文件夹", to == P("disk", CardFolder.FolderName) && CardFolder.Root(to, data) == to);
        check("卡图位置：不能放进程序、数据目录", CardFolder.Problem(Path.Combine(install, "x"), data, data, install) == "own" && CardFolder.Problem(P("data", "characters", "x"), data, data, install) == "own");
        check("卡图位置：回到数据目录可以", CardFolder.Problem(data, to, data, install) == null);
        Write(P("busy", CardFolder.FolderName, "照片.jpg"), "别人的");
        check("卡图位置：同名文件夹里有别的东西不用", CardFolder.Problem(P("busy", CardFolder.FolderName), data, data, install) == "occupied");

        // 失败的几种：旧的都在，新位置不留东西
        var r = CardFolder.Move(data, to, data, _ => { }, () => true, out var need, _ => 100);
        check("搬卡图：空间不够说差多少，不留下空文件夹", r == "space" && need > 0 && Ver(data) == v && !Directory.Exists(to));
        Write(P("file"), "x");
        check("搬卡图：写不进去", Move(data, P("file", "y"), data) == "write" && Ver(data) == v);
        check("搬卡图：设置没存上，旧的还在", Move(data, P("nosave"), data, () => false) == "save" && Ver(data) == v);
        check("搬卡图：存设置时出错也算没存上", Move(data, P("nosave"), data, () => throw new Exception()) == "save" && Ver(data) == v);

        // 正常搬
        var seen = -1; var up = true; var readyAtCommit = false;
        r = CardFolder.Move(data, to, data, p => { up &= p > seen; seen = p; }, () => { readyAtCommit = Ver(to) == v && Ver(data) == v; return true; }, out _);
        check("搬卡图：全部到位后才存设置，这时旧的还没删", r == "done" && readyAtCommit && Ver(data) == v);
        check("搬卡图：进度只往前走，到 100", up && seen == 100);
        check("搬卡图：版本记号也带过去，不留临时文件", PackStore.StampedVersion(Path.Combine(to, "cards", "CP-01")) == v && !Directory.Exists(Path.Combine(to, "downloads")));
        Write(P("data", "cards", "说明.txt"), "用户放的");
        check("删旧图：新位置不在时先不删", !CardFolder.Clean(data, P("unplugged"), data) && Ver(data) == v);
        check("删旧图：删掉搬走的，用户放的文件、收集存档、角色都留着", CardFolder.Clean(data, to, data) && !Directory.Exists(P("data", "cards", "CP-01"))
            && File.Exists(P("data", "cards", "说明.txt")) && File.ReadAllText(P("data", "cards.json")) == "我的收集" && File.Exists(P("data", "characters", "gpt", "idle.webp")));
        File.Delete(P("data", "cards", "说明.txt"));

        // 盘没插上
        Directory.Move(disk, P("away"));
        check("盘没插上：算找不到，不算没下载；默认位置永远不算找不到", CardFolder.Missing(to, data) && !CardFolder.Missing(data, data));
        Directory.Move(P("away"), disk);
        check("盘插回来：照常用", !CardFolder.Missing(to, data) && Ver(to) == v);
        check("再选同一个地方：认得自己的文件夹，不再套一层", CardFolder.Target(to) == to && Move(to, to, data) == "same");

        // 新位置原来就有旧版的卡图：换成搬来的
        var second = P("second"); Write(Path.Combine(second, CardFolder.Marker), ""); Fill(second, tag: "旧"); Fill(second, "CP-02");
        check("搬卡图：盖掉那里的旧版，别的弹不动", Move(to, second, data) == "done" && Ver(second) == v && Ver(second, "CP-02") != null && !Directory.Exists(Path.Combine(second, "downloads")));
        Write(Path.Combine(to, "我的.txt"), "x");
        check("删旧图：自己选的文件夹里有别的文件就留着文件夹", CardFolder.Clean(to, second, data) && File.Exists(Path.Combine(to, "我的.txt")) && !Directory.Exists(Path.Combine(to, "cards")) && !File.Exists(Path.Combine(to, CardFolder.Marker)));

        // 恢复默认
        check("恢复默认：搬回数据目录，数据目录不留记号", Move(second, data, data) == "done" && Ver(data) == v && !File.Exists(Path.Combine(data, CardFolder.Marker)));
        check("恢复默认：选的文件夹整个收走", CardFolder.Clean(second, data, data) && !Directory.Exists(second));

        // 搬到一半程序没了
        var half = P("half"); Write(Path.Combine(half, CardFolder.Marker), ""); Write(Path.Combine(half, "downloads", "move", "CP-01", "img", "a.webp"), "半张");
        CardFolder.Abort(half, data);
        check("搬到一半退出：下次启动收拾干净，旧的还在", !Directory.Exists(half) && Ver(data) == v);
        check("找不到旧文件夹时恢复默认：直接换回去", Move(P("gone"), P("data2"), P("data2")) == "done");
        check("占多大：只算卡图", CardFolder.Size(data) > 5000 && CardFolder.Size(P("none")) == 0);
    }
}
