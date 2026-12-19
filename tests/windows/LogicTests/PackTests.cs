using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using CrossPet;

/// 皮肤包：期望值和 tests/pack_store_probe.sh、tests/pack_download_probe.sh（macOS 外壳）一样
static class PackTests
{
    static string T;
    static string P(params string[] p) => Path.Combine(new[] { T }.Concat(p).ToArray());
    static void Write(string file, string text) { Directory.CreateDirectory(Path.GetDirectoryName(file)); File.WriteAllText(file, text, new UTF8Encoding(false)); }
    static void Sample(string d) { Write(Path.Combine(d, "character.json"), "{\"skinOf\":\"gpt\"}\n"); Write(Path.Combine(d, "idle.webp"), "A"); Write(Path.Combine(d, "idle-2.webp"), "B"); Write(Path.Combine(d, ".DS_Store"), "x"); }
    static void Stamp(string d, string v) => Write(Path.Combine(d, ".crosspet-pack.json"), "{\"id\":\"gpt-x\",\"version\":\"" + v + "\"}");
    static string Zip(string name, params string[] files)
    {
        var z = P("web", "packs", name); Directory.CreateDirectory(Path.GetDirectoryName(z));
        using (var a = ZipFile.Open(z, ZipArchiveMode.Create)) foreach (var f in files) a.CreateEntryFromFile(P("src", f), "gpt-x/" + f);
        return z;
    }
    static string Old(string root) { if (Directory.Exists(root)) Directory.Delete(root, true); Write(Path.Combine(root, "characters", "gpt-x", "a"), "old"); return root; }
    static bool Kept(string root) => Directory.GetFiles(Path.Combine(root, "characters", "gpt-x")).Select(Path.GetFileName).SequenceEqual(new[] { "a" });
    static bool Clean(string root) => !Directory.Exists(Path.Combine(root, "downloads")) || Directory.GetFiles(Path.Combine(root, "downloads"), "*", SearchOption.AllDirectories).Length == 0;
    static bool Fails(Action a) { try { a(); return false; } catch { return true; } }

    public static void Run(Action<string, bool> check)
    {
        T = Path.Combine(Path.GetTempPath(), "crosspet-pack-" + Guid.NewGuid().ToString("N"));
        try { Store(check); Download(check).GetAwaiter().GetResult(); } finally { try { Directory.Delete(T, true); } catch { } }
    }

    static void Store(Action<string, bool> check)
    {
        var s = P("s"); Sample(s);
        check("皮肤包：版本算法三端一致", PackStore.VersionOf(s) == "63ff95b4");
        check("皮肤包：没有记号的算一遍并写上", PackStore.InstalledVersion(s) == "63ff95b4" && File.Exists(Path.Combine(s, ".crosspet-pack.json")));
        Stamp(s, "abcd1234");
        check("皮肤包：有记号读记号", PackStore.InstalledVersion(s) == "abcd1234");
        check("皮肤包：名字只许安全字符", PackStore.ValidName("gpt-x") && !new[] { "..", ".", "a/b", "a\\b", "", null, "a\n" }.Any(PackStore.ValidName));

        var cat = new Dictionary<string, string> { ["gpt-x"] = "63ff95b4" };
        Write(P("b", "gpt", "character.json"), "{\"name\":\"GPT\"}"); var b = P("b", "gpt-x"); Sample(b);
        check("启动同步：基础角色照旧", PackStore.ShouldSync(P("b", "gpt"), cat));
        check("启动同步：安装目录残留的旧皮肤（没有记号）不同步", !PackStore.ShouldSync(b, cat));
        check("启动同步：没有皮肤目录时照旧", PackStore.ShouldSync(b, null));
        Stamp(b, "63ff95b4"); check("启动同步：本机编译带的同步", PackStore.ShouldSync(b, cat));
        Stamp(b, "00000000"); check("启动同步：版本不同的不同步", !PackStore.ShouldSync(b, cat));

        Sample(P("src")); var zip = Zip("one.zip", "character.json", "idle.webp", "idle-2.webp");
        Zip("two-1.zip", "character.json"); Zip("two-2.zip", "idle.webp", "idle-2.webp");
        var r = Old(P("root"));
        PackStore.Install(new[] { zip }, "gpt-x", "63ff95b4", "characters", r);
        check("安装：换上新的、旧文件没有残留、记号对、临时文件清掉", Directory.GetFiles(Path.Combine(r, "characters", "gpt-x")).Select(Path.GetFileName).OrderBy(x => x, StringComparer.Ordinal)
            .SequenceEqual(new[] { ".crosspet-pack.json", "character.json", "idle-2.webp", "idle.webp" }) && PackStore.InstalledVersion(Path.Combine(r, "characters", "gpt-x")) == "63ff95b4" && Clean(r));
        Directory.Delete(r, true); PackStore.Install(new[] { zip }, "gpt-x", "63ff95b4", "characters", r);
        check("安装：本来没有的也能装", File.Exists(Path.Combine(r, "characters", "gpt-x", "idle.webp")));
        var broken = P("broken.zip"); File.WriteAllBytes(broken, File.ReadAllBytes(zip).Take(100).ToArray());
        Old(r); check("安装：坏的压缩包报错，旧的不动", Fails(() => PackStore.Install(new[] { broken }, "gpt-x", "63ff95b4", "characters", r)) && Kept(r) && Clean(r));
        Old(r); check("安装：版本对不上报错，旧的不动", Fails(() => PackStore.Install(new[] { zip }, "gpt-x", "11111111", "characters", r)) && Kept(r) && Clean(r));

        Directory.Delete(r, true); Write(Path.Combine(r, "downloads", "old", "characters", "gpt-x", "a"), "old");
        PackStore.Recover(r);
        check("恢复：换到一半停了，旧的挪回来", Kept(r));
        Write(Path.Combine(r, "downloads", "old", "characters", "gpt-x", "a"), "older");
        PackStore.Recover(r);
        check("恢复：已经换好的留新的，临时文件清空", File.ReadAllText(Path.Combine(r, "characters", "gpt-x", "a")) == "old" && !Directory.Exists(Path.Combine(r, "downloads")));
        Write(Path.Combine(r, "downloads", "keep", "cards", "CP-T", "a.zip"), "z"); Write(Path.Combine(r, "downloads", "x.part"), "p"); Write(Path.Combine(r, "downloads", "skin", "y.zip.part"), "p");
        PackStore.Recover(r);
        check("恢复：校验过的卷（keep）留着，别的临时文件清掉", File.Exists(Path.Combine(r, "downloads", "keep", "cards", "CP-T", "a.zip"))
            && Directory.GetFileSystemEntries(Path.Combine(r, "downloads")).Select(Path.GetFileName).SequenceEqual(new[] { "keep" }));
        // 续传卷 7 天没人动就清掉，不到 7 天的留着；清空了 keep 和 downloads 一起删
        Directory.Delete(r, true);
        void Aged(string kind, string id, int days) { var f = Path.Combine(r, "downloads", "keep", kind, id, "a.zip"); Write(f, "z"); File.SetLastWriteTimeUtc(f, DateTime.UtcNow.AddDays(-days)); Directory.SetLastWriteTimeUtc(Path.GetDirectoryName(f), DateTime.UtcNow.AddDays(-days)); }
        Aged("cards", "OLD", 8); Aged("cards", "NEW", 1);
        PackStore.Recover(r);
        check("恢复：8 天前的续传卷整个删掉，1 天前的留着", !Directory.Exists(Path.Combine(r, "downloads", "keep", "cards", "OLD")) && File.Exists(Path.Combine(r, "downloads", "keep", "cards", "NEW", "a.zip")));
        Directory.Delete(r, true); Aged("cards", "OLD", 8); Aged("skin", "S", 30);
        PackStore.Recover(r);
        check("恢复：只剩旧的，keep 和 downloads 都删空", !Directory.Exists(Path.Combine(r, "downloads")));

        check("版本比较：皮肤包的发布页 packs 不算新版本", !VersionRule.Newer("packs", "1.4.3") && !VersionRule.Newer("packs", "1.5.0-beta.1") && VersionRule.Newer("v1.5.0", "1.4.3"));
        check("弹包索引：正式版用 cards-index.json", VersionRule.CardsIndexName("1.5.0") == "cards-index.json");
        check("弹包索引：测试版（带 - 后缀）用 cards-index-test.json", VersionRule.CardsIndexName("1.5.0-beta.2") == "cards-index-test.json");
    }

    static async Task Download(Action<string, bool> check)
    {
        var l = new TcpListener(IPAddress.Loopback, 0); l.Start(); var port = ((IPEndPoint)l.LocalEndpoint).Port; l.Stop();
        var requests = 0; var hold = new TaskCompletionSource<bool>(); var asked = new System.Collections.Concurrent.ConcurrentQueue<string>();
        var srv = new HttpListener(); srv.Prefixes.Add($"http://127.0.0.1:{port}/"); srv.Start();
        _ = Task.Run(async () =>
        {
            while (true)
            {
                HttpListenerContext c; try { c = await srv.GetContextAsync(); } catch { return; }
                _ = Task.Run(async () =>
                {
                    Interlocked.Increment(ref requests);
                    var name = c.Request.Url.AbsolutePath; var stall = name.EndsWith("stall.zip") || name.Contains("/stall/"); asked.Enqueue(name);
                    var file = P("web", "packs", stall ? "one.zip" : Path.GetFileName(name));
                    try
                    {
                        if (!File.Exists(file)) { c.Response.StatusCode = 404; c.Response.Close(); return; }
                        var data = File.ReadAllBytes(file); c.Response.ContentLength64 = data.Length;
                        await c.Response.OutputStream.WriteAsync(data, 0, stall ? 20 : data.Length); await c.Response.OutputStream.FlushAsync();
                        if (stall) await hold.Task;
                        c.Response.Close();
                    }
                    catch { }
                });
            }
        });
        var http = new HttpClient { Timeout = Timeout.InfiniteTimeSpan };
        PackPart Part(string f, string sha = null, long size = 0)
        {
            var p = P("web", "packs", f); var data = File.Exists(p) ? File.ReadAllBytes(p) : new byte[9];
            return new PackPart { File = f, Size = size > 0 ? size : data.Length, Sha256 = sha ?? BitConverter.ToString(SHA256.Create().ComputeHash(data)).Replace("-", "").ToLowerInvariant() };
        }
        var root = P("dl");
        async Task<string> Get(PackPart[] parts, string kind = "skin", string host = null, CancellationToken cancel = default, int idle = 5000, bool fresh = true, Action<long> onShort = null)
        {
            if (fresh) Old(root); var said = new List<string>();
            var end = await PackStore.DownloadAsync(http, host ?? $"http://127.0.0.1:{port}", new PackRequest { Kind = kind, Id = "gpt-x", Version = "63ff95b4", Tag = "packs", Parts = parts }, root,
                (state, pct) => { if (said.LastOrDefault() != state) said.Add(state); }, cancel, idle, onShort);
            return string.Join(" ", said.Append(end));
        }
        check("下载：正常", await Get(new[] { Part("one.zip") }) == "downloading installing done" && File.ReadAllText(Path.Combine(root, "characters", "gpt-x", "idle.webp")) == "A" && Clean(root));
        check("下载：两卷", await Get(new[] { Part("two-1.zip"), Part("two-2.zip") }) == "downloading installing done" && File.Exists(Path.Combine(root, "characters", "gpt-x", "idle-2.webp")));
        check("下载：校验不对，旧的不动", await Get(new[] { Part("one.zip", "00ff") }) == "downloading checksum" && Kept(root) && Clean(root));
        check("下载：404", await Get(new[] { Part("none.zip") }) == "downloading network" && Kept(root) && Clean(root));
        check("下载：连不上", await Get(new[] { Part("one.zip") }, host: "http://127.0.0.1:1") == "downloading network" && Kept(root));
        long need = 0;
        check("下载：空间不够", await Get(new[] { Part("one.zip", "ff", 900000000000000000) }, onShort: n => need = n) == "space" && Kept(root));
        check("下载：空间不够，报还差多少（要 2.5 倍，减去现有的）", need > 2_000_000_000_000_000_000L && need <= 2_250_000_000_000_000_000L);
        check("下载：发一半停住，到时间算断了", await Get(new[] { Part("stall.zip", "ff", File.ReadAllBytes(P("web", "packs", "one.zip")).Length) }, idle: 400) == "downloading network" && Kept(root) && Clean(root));
        using (var cts = new CancellationTokenSource(300))
            check("下载：取消", await Get(new[] { Part("stall.zip", "ff", 500) }, cancel: cts.Token) == "downloading cancelled" && Kept(root) && Clean(root));
        var before = requests;
        check("下载：名字、种类不对，不发请求", await Get(new[] { Part("../one.zip") }) == "install" && await Get(new[] { Part("one.zip") }, kind: "web") == "install" && requests == before && Kept(root));

        // 接着下：第二卷坏了 → 第一卷校验过，留在 keep；修好再下，第一卷不再请求，装好后 keep 清掉
        var keep = Path.Combine(root, "downloads", "keep", "skin", "gpt-x"); var two2 = P("web", "packs", "two-2.zip");
        var two = new[] { Part("two-1.zip"), Part("two-2.zip") }; var good = File.ReadAllBytes(two2); File.WriteAllText(two2, "bad");
        check("下载：第二卷坏了，第一卷留着", await Get(two) == "downloading checksum" && Kept(root)
            && Directory.Exists(keep) && Directory.GetFiles(keep).Select(Path.GetFileName).SequenceEqual(new[] { "two-1.zip" }));
        File.WriteAllBytes(two2, good); while (asked.TryDequeue(out _)) { }
        check("下载：接着下，第一卷不再请求、装好后 keep 清掉", await Get(two, fresh: false) == "downloading installing done"
            && asked.Count(a => a.EndsWith("two-1.zip")) == 0 && asked.Count(a => a.EndsWith("two-2.zip")) == 1
            && File.ReadAllText(Path.Combine(root, "characters", "gpt-x", "idle.webp")) == "A" && !Directory.Exists(keep) && Clean(root));
        Old(root); Write(Path.Combine(keep, "one.zip"), "bad"); while (asked.TryDequeue(out _)) { }
        check("下载：keep 里的卷不对，删掉重下", await Get(new[] { Part("one.zip") }, fresh: false) == "downloading installing done" && asked.Count(a => a.EndsWith("one.zip")) == 1 && Clean(root));

        // 皮肤和卡册分开：卡册下到一半，同名的皮肤卷照样下完，不碰卡册的 .part
        Old(root);
        using (var cts = new CancellationTokenSource())
        {
            var cards = PackStore.DownloadAsync(http, $"http://127.0.0.1:{port}", new PackRequest { Kind = "cards", Id = "CP-T", Version = "63ff95b4", Tag = "stall", Parts = new[] { Part("one.zip") } }, root, (_, __) => { }, cts.Token, 5000);
            var cardsPart = Path.Combine(root, "downloads", "cards", "one.zip.part");
            for (var i = 0; i < 50 && !File.Exists(cardsPart); i++) await Task.Delay(50);
            var skin = await PackStore.DownloadAsync(http, $"http://127.0.0.1:{port}", new PackRequest { Kind = "skin", Id = "gpt-x", Version = "63ff95b4", Tag = "packs", Parts = new[] { Part("one.zip") } }, root, (_, __) => { }, default, 5000);
            check("下载：卡册下着时皮肤照样下完，卡册的 .part 还在", skin == "done" && !cards.IsCompleted && File.Exists(cardsPart));
            cts.Cancel();
            check("下载：卡册取消，清掉自己的 .part", await cards == "cancelled" && !File.Exists(cardsPart));
        }
        hold.TrySetResult(true); srv.Stop();
    }
}
