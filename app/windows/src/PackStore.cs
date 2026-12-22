using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

namespace CrossPet
{
    sealed class PackPart { public string File, Sha256; public long Size; }
    sealed class PackRequest { public string Kind, Id, Version, Tag; public PackPart[] Parts; }

    /// <summary>
    /// 下载的皮肤包怎么认版本、怎么下、怎么装、装到一半断了怎么恢复。不碰界面；和 macOS 的 PackStore.swift、PackDownloader 规则一样。
    /// 设计 docs/superpowers/specs/2026-12-17-皮肤按需下载-design.md，测试 tests/windows/LogicTests/PackTests.cs
    /// </summary>
    static class PackStore
    {
        public const string StampName = ".crosspet-pack.json";
        static readonly Dictionary<string, string> Folders = new Dictionary<string, string> { ["skin"] = "characters", ["cards"] = "cards" };   // 装到数据目录的哪里，由外壳定，不听网页的

        static string Hex(byte[] b) => BitConverter.ToString(b).Replace("-", "").ToLowerInvariant();
        static string Sha(string file) { using (var sha = SHA256.Create()) using (var f = File.OpenRead(file)) return Hex(sha.ComputeHash(f)); }

        /// <summary>版本 = 文件夹里每个文件的路径和内容算出来的（和 tools/packs.py 的 version_of 一致）。
        /// 按字节排序，不能用本地化排序：idle-2.webp 要排在 idle.webp 前面</summary>
        public static string VersionOf(string dir)
        {
            if (!Directory.Exists(dir)) return null;
            var root = Path.GetFullPath(dir).TrimEnd('\\', '/');
            var files = Directory.GetFiles(root, "*", SearchOption.AllDirectories)
                .Select(f => (rel: f.Substring(root.Length + 1).Replace('\\', '/'), f))
                .Where(x =>
                {
                    var parts = x.rel.Split('/'); var name = parts[parts.Length - 1];
                    return parts[0] != "raw" && name != "Thumbs.db" && name != "desktop.ini" && !parts.Any(p => p.StartsWith("."));
                }).OrderBy(x => x.rel, StringComparer.Ordinal).ToList();
            if (files.Count == 0) return null;
            var text = string.Concat(files.Select(x => x.rel + "\n" + Sha(x.f) + "\n"));
            using (var sha = SHA256.Create()) return Hex(sha.ComputeHash(Encoding.UTF8.GetBytes(text))).Substring(0, 8);
        }

        internal static string StampedVersion(string dir)
        {
            try { var m = Regex.Match(File.ReadAllText(Path.Combine(dir, StampName)), "\"version\"\\s*:\\s*\"([^\"]+)\""); return m.Success ? m.Groups[1].Value : null; }
            catch { return null; }
        }
        static void WriteStamp(string dir, string id, string version) =>
            File.WriteAllText(Path.Combine(dir, StampName), "{\"id\":\"" + id + "\",\"version\":\"" + version + "\"}", new UTF8Encoding(false));

        /// <summary>装着的是哪个版本。老用户的皮肤没有记号：算一遍，写上，下次不用再算</summary>
        public static string InstalledVersion(string dir)
        {
            var v = StampedVersion(dir);
            if (v != null) return v;
            try { v = VersionOf(dir); } catch { return null; }   // 有文件正被占着
            if (v != null) try { WriteStamp(dir, Path.GetFileName(dir), v); } catch { }
            return v;
        }

        /// <summary>id、版本、文件名会拼进地址和路径：只许这些字符</summary>
        public static bool ValidName(string s) => s != null && s != "." && s != ".." && Regex.IsMatch(s, @"\A[A-Za-z0-9._-]+\z");

        /// <summary>启动时安装目录里的这个角色文件夹该不该盖到数据目录。基础角色、彩蛋照旧；皮肤要带记号、版本和目录（versions：皮肤 id → 版本）一致。
        /// Setup 版更新不删旧文件，1.4.3 带的皮肤会一直留在安装目录，不拦就每次启动盖掉新下载的</summary>
        public static bool ShouldSync(string bundled, Dictionary<string, string> versions)
        {
            if (versions == null) return true;   // 没有皮肤目录：照以前的办法同步
            string info;
            try { info = File.ReadAllText(Path.Combine(bundled, "character.json")); } catch { return true; }
            if (!Regex.IsMatch(info, "\"skinOf\"\\s*:")) return true;
            return versions.TryGetValue(Path.GetFileName(bundled), out var want) && want == StampedVersion(bundled);
        }

        /// <summary>挪文件夹。图正被读、杀毒软件扫着时会失败：隔一会儿再试几次</summary>
        internal static void Move(string from, string to)
        {
            for (var i = 0; ; i++)
                try { Directory.Move(from, to); return; }
                catch (Exception e) when (i < 5 && (e is IOException || e is UnauthorizedAccessException)) { Thread.Sleep(200); }
        }
        internal static void TryDelete(string dir) { try { if (Directory.Exists(dir)) Directory.Delete(dir, true); } catch { } }

        /// <summary>解压、核对、换上。folder：数据目录下的哪个文件夹（characters）。出错时原来那份不动</summary>
        public static void Install(string[] zips, string id, string version, string folder, string root)
        {
            if (!ValidName(id) || !ValidName(version)) throw new Exception("名字不对");
            var staged = Path.Combine(root, "downloads", "staged-" + id);
            TryDelete(staged); Directory.CreateDirectory(staged);
            try
            {
                foreach (var z in zips) ZipFile.ExtractToDirectory(z, staged);
                var fresh = Path.Combine(staged, id);
                if (VersionOf(fresh) != version) throw new Exception("解压出来的内容和要装的版本对不上");
                WriteStamp(fresh, id, version);
                // 旧的挪进 downloads/old（不能在 characters/ 里改个名留着，扫描角色时会多出一套），新的换上去；换不上就挪回来
                var target = Path.Combine(root, folder, id); var old = Path.Combine(root, "downloads", "old", folder, id);
                Directory.CreateDirectory(Path.GetDirectoryName(target)); Directory.CreateDirectory(Path.GetDirectoryName(old));
                var had = Directory.Exists(target);
                if (had) { if (Directory.Exists(old)) Directory.Delete(old, true); Move(target, old); }
                try { Move(fresh, target); }
                catch { if (had) Move(old, target); throw; }
                TryDelete(old);
            }
            finally { TryDelete(staged); }
        }

        /// <summary>启动时：上次换到一半停了（旧的挪走了、新的还没上去）就把旧的挪回来，再清掉下载的临时文件。
        /// downloads\keep 是校验过的卷，留着下次接着下（DownloadAsync）</summary>
        public static void Recover(string root)
        {
            var downloads = Path.Combine(root, "downloads"); var olds = Path.Combine(downloads, "old");
            if (!Directory.Exists(downloads)) return;
            if (Directory.Exists(olds))
                foreach (var folder in Directory.GetDirectories(olds))
                    foreach (var old in Directory.GetDirectories(folder))
                    {
                        var target = Path.Combine(root, Path.GetFileName(folder), Path.GetFileName(old));
                        if (Directory.Exists(target)) continue;
                        Directory.CreateDirectory(Path.GetDirectoryName(target));
                        try { Move(old, target); } catch { return; }   // 挪不回来就别清，下次再试
                    }
            foreach (var d in Directory.GetDirectories(downloads)) if (Path.GetFileName(d) != "keep") TryDelete(d);
            foreach (var f in Directory.GetFiles(downloads)) try { File.Delete(f); } catch { }
            PruneStale(Path.Combine(downloads, "keep"));
            if (Directory.GetFileSystemEntries(downloads).Length == 0) TryDelete(downloads);
        }

        /// <summary>续传卷多久没人动就清掉：7 天（loki 定的）。一个 id 以后再也不请求，几百 MB 的卷不能永远占着</summary>
        public static readonly TimeSpan StaleAfter = TimeSpan.FromDays(7);

        /// <summary>downloads\keep\&lt;kind&gt;\&lt;id&gt; 里最新的文件（没文件就看目录本身）超过 StaleAfter 没改过，整个 id 删掉；kind、keep 空了也删</summary>
        static void PruneStale(string keep)
        {
            if (!Directory.Exists(keep)) return;
            var cutoff = DateTime.UtcNow - StaleAfter;
            foreach (var kind in Directory.GetDirectories(keep))
            {
                foreach (var id in Directory.GetDirectories(kind))
                {
                    try
                    {
                        var latest = Directory.GetFiles(id).Select(f => File.GetLastWriteTimeUtc(f)).DefaultIfEmpty(Directory.GetLastWriteTimeUtc(id)).Max();
                        if (latest < cutoff) TryDelete(id);
                    }
                    catch { }
                }
                try { if (Directory.GetFileSystemEntries(kind).Length == 0) TryDelete(kind); } catch { }
            }
            try { if (Directory.GetFileSystemEntries(keep).Length == 0) TryDelete(keep); } catch { }
        }

        /// <summary>下载、校验、装好。返回 done / cancelled，或者失败原因：network / checksum / space / install。report：状态、百分比。
        /// space 时先调 short_（还差多少字节）。
        /// idleMs：多久没收到数据算断了；不限总时长（慢网下几百 MB 的弹包要下很久）。
        /// 下着的卷在 downloads\&lt;kind&gt;\&lt;文件&gt;.part（皮肤、卡册可以同时下，各在各的文件夹），校验过的挪到 downloads\keep\&lt;kind&gt;\&lt;id&gt;\&lt;文件&gt;：
        /// 断了、取消了都留着，下次大小和 sha256 对得上就不再下，几百 MB 的弹包从断的那卷接着下；装好才删</summary>
        public static async Task<string> DownloadAsync(HttpClient http, string baseUrl, PackRequest r, string root, Action<string, int> report, CancellationToken cancel, int idleMs = 30000, Action<long> short_ = null)
        {
            if (r.Kind == null || !Folders.TryGetValue(r.Kind, out var folder) || !ValidName(r.Id) || !ValidName(r.Version) || !ValidName(r.Tag)
                || r.Parts == null || r.Parts.Length == 0 || r.Parts.Any(p => !ValidName(p.File) || p.Size <= 0 || p.Sha256 == null)) return "install";
            var total = r.Parts.Sum(p => (double)p.Size);
            var dir = Path.Combine(root, "downloads", r.Kind); var keep = Path.Combine(root, "downloads", "keep", r.Kind, r.Id);
            var files = r.Parts.Select(p => Path.Combine(dir, p.File + ".part")).ToArray();
            var kept = r.Parts.Select(p => Path.Combine(keep, p.File)).ToArray();
            var have = new bool[r.Parts.Length];
            try
            {
                // 上次留下的卷：大小、sha256 都对才算，不对的删掉重下；这次不要的（换了版本）也删
                if (Directory.Exists(keep))
                    foreach (var f in Directory.GetFiles(keep)) if (!kept.Contains(f)) File.Delete(f);
                for (var i = 0; i < kept.Length; i++)
                    if (File.Exists(kept[i]))
                    {
                        if (new FileInfo(kept[i]).Length == r.Parts[i].Size && Sha(kept[i]) == r.Parts[i].Sha256.ToLowerInvariant()) have[i] = true;
                        else File.Delete(kept[i]);
                    }
            }
            catch { return "install"; }
            // 压缩包、解压出来的、换的时候旧的那份同时在：留 2.5 倍。keep 里已有的不用再下。网络盘之类查不到空间的就不查
            var need = total - r.Parts.Where((p, i) => have[i]).Sum(p => (double)p.Size);
            try
            {
                var free = new DriveInfo(Path.GetPathRoot(Path.GetFullPath(root))).AvailableFreeSpace;
                if (free < need * 2.5) { short_?.Invoke((long)Math.Ceiling(need * 2.5 - free)); return "space"; }
            }
            catch { }
            try
            {
                Directory.CreateDirectory(dir); Directory.CreateDirectory(keep);
                double before = 0; var shown = -1;
                void Progress(double bytes) { var pct = (int)Math.Min(100, bytes / total * 100); if (pct != shown) { shown = pct; report("downloading", pct); } }
                for (var i = 0; i < r.Parts.Length; i++)
                {
                    var p = r.Parts[i];
                    Progress(before);
                    if (have[i]) { before += p.Size; continue; }
                    try
                    {
                        using (var wait = CancellationTokenSource.CreateLinkedTokenSource(cancel))
                        {
                            wait.CancelAfter(idleMs);
                            using (var res = await http.GetAsync($"{baseUrl}/{r.Tag}/{p.File}", HttpCompletionOption.ResponseHeadersRead, wait.Token).ConfigureAwait(false))
                            {
                                if (res.StatusCode != HttpStatusCode.OK) return "network";
                                wait.CancelAfter(Timeout.Infinite);
                                using (var from = await res.Content.ReadAsStreamAsync().ConfigureAwait(false))
                                using (var to = File.Create(files[i]))
                                {
                                    var buf = new byte[81920]; long got = 0;
                                    while (true)
                                    {
                                        // .NET Framework 的网络流不理会取消：自己和计时器赛跑，输了就把连接关掉
                                        var read = from.ReadAsync(buf, 0, buf.Length);
                                        using (var timer = CancellationTokenSource.CreateLinkedTokenSource(cancel))
                                        {
                                            if (await Task.WhenAny(read, Task.Delay(idleMs, timer.Token)).ConfigureAwait(false) != read)
                                            {
                                                _ = read.ContinueWith(t => t.Exception, TaskContinuationOptions.OnlyOnFaulted);
                                                return cancel.IsCancellationRequested ? "cancelled" : "network";
                                            }
                                            timer.Cancel();
                                        }
                                        var n = await read.ConfigureAwait(false);
                                        if (n == 0) break;
                                        got += n;
                                        if (got > p.Size) return "checksum";
                                        to.Write(buf, 0, n);
                                        Progress(before + got);
                                    }
                                }
                            }
                        }
                    }
                    catch (Exception e) when (e is HttpRequestException || e is OperationCanceledException || e is WebException || (e is IOException && !File.Exists(files[i])) || e.InnerException is WebException || e.InnerException is System.Net.Sockets.SocketException)
                    { return cancel.IsCancellationRequested ? "cancelled" : "network"; }
                    if (new FileInfo(files[i]).Length != p.Size || Sha(files[i]) != p.Sha256.ToLowerInvariant()) return "checksum";
                    if (File.Exists(kept[i])) File.Delete(kept[i]);
                    File.Move(files[i], kept[i]);
                    before += p.Size;
                }
                if (cancel.IsCancellationRequested) return "cancelled";
                report("installing", 100);
                Install(kept, r.Id, r.Version, folder, root);
                TryDelete(keep);
                return "done";
            }
            catch { return "install"; }
            finally { foreach (var f in files) try { File.Delete(f); } catch { } }
        }
    }
}
