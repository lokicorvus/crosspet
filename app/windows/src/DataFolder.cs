using System;
using System.Diagnostics;
using System.IO;
using System.Linq;

namespace CrossPet
{
    /// <summary>皮肤和网页缓存放哪：默认在数据目录，用户可以在设置里换到别的盘（卡图的那套在 CardFolder）。
    /// 皮肤：数据目录\characters 钩子脚本、各家 AI 的插件也直接读，路径不能变，所以换了位置后那里留一个目录链接（junction）指过去；
    ///   自己选的位置里是 characters（真的文件）和 downloads（下皮肤的临时文件，要和 characters 在同一个盘才能直接挪进去）。
    /// 网页缓存：WebView2 开着时文件被占着，只能在下次启动、WebView2 起来之前搬（Program.cs）。
    /// 都是先全部复制过去、逐个核对，换上并存好设置后才删旧的；中途哪步不成都继续用旧的。自己选的位置里只碰 CrossPet 建的那个文件夹（带记号）。
    /// 不碰界面，测试 tests/windows/LogicTests/DataFolderTests.cs</summary>
    static class DataFolder
    {
        public const string SkinMarker = ".crosspet-skins", SkinFolderName = "CrossPet 皮肤";
        public const string WebMarker = ".crosspet-webview", WebFolderName = "CrossPet 网页缓存";
        const long Spare = 50L << 20;   // 搬完至少还剩 50 MB

        static string Full(string p) => Path.GetFullPath(p).TrimEnd('\\', '/');
        public static bool Same(string a, string b) => string.Equals(Full(a), Full(b), StringComparison.OrdinalIgnoreCase);

        /// <summary>用户选了 picked：以前放过的文件夹直接用，别的都在里面建一个自己的</summary>
        public static string Target(string picked, string marker, string name) => File.Exists(Path.Combine(picked, marker)) ? picked : Path.Combine(picked, name);

        /// <summary>自己选的文件夹现在不在（硬盘没插上、被删了）</summary>
        public static bool Missing(string root, string data, string marker) => !Same(root, data) && !File.Exists(Path.Combine(root, marker));

        static bool Under(string child, string parent) => (Full(child) + Path.DirectorySeparatorChar).StartsWith(Full(parent) + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase);

        /// <summary>不能放的地方：own（程序、数据目录里，或者现在的位置里）/ occupied（同名文件夹里有别人的东西）/ write</summary>
        public static string Problem(string to, string from, string data, string install, string marker)
        {
            if (Same(to, data) || Same(to, from)) return null;
            if (Under(to, install) || Under(to, data) || Under(to, from)) return "own";
            try { if (Directory.Exists(to) && !File.Exists(Path.Combine(to, marker)) && Directory.EnumerateFileSystemEntries(to).Any()) return "occupied"; }
            catch { return "write"; }
            return null;
        }

        public static long Size(string dir)
        {
            try { return Directory.Exists(dir) ? new DirectoryInfo(dir).GetFiles("*", SearchOption.AllDirectories).Sum(f => f.Length) : 0; } catch { return 0; }
        }

        // ---- 目录链接 ----
        public static bool IsLink(string dir) { try { return (File.GetAttributes(dir) & FileAttributes.ReparsePoint) != 0; } catch { return false; } }

        /// <summary>建目录链接（junction）：不用管理员，也不用开发者模式；.NET Framework 没有现成的接口，借 cmd 的 mklink</summary>
        public static bool MakeLink(string link, string target)
        {
            using (var p = Process.Start(new ProcessStartInfo("cmd.exe", $"/d /c mklink /J \"{link}\" \"{target}\"")
                { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true }))
            {
                p.StandardOutput.ReadToEnd(); p.StandardError.ReadToEnd();
                p.WaitForExit(10000);
            }
            return IsLink(link) && Directory.Exists(link);
        }

        /// <summary>只删链接本身，不碰它指着的文件</summary>
        public static void RemoveLink(string link)
        {
            if (!IsLink(link)) return;
            try { Directory.Delete(link, false); return; } catch { }
            using (var p = Process.Start(new ProcessStartInfo("cmd.exe", $"/d /c rmdir \"{link}\"") { UseShellExecute = false, CreateNoWindow = true }))
                p.WaitForExit(10000);
            if (IsLink(link)) throw new IOException("删不掉目录链接 " + link);
        }

        // ---- 复制、核对 ----
        /// <summary>网页缓存里浏览器自己的缓存不用搬（会重新生成），小本子、卡册这些网页存的东西要搬</summary>
        public static bool BrowserCache(string rel) =>
            rel.Split('\\', '/').Any(p => p == "Cache" || p == "Code Cache" || p == "GPUCache" || p == "ShaderCache" || p == "GrShaderCache" || p == "DawnCache" || p == "DawnWebGPUCache" || p == "Crashpad");

        static string[] Files(string root, Func<string, bool> skip) =>
            Directory.GetFiles(root, "*", SearchOption.AllDirectories).Where(f => skip == null || !skip(f.Substring(root.Length + 1))).ToArray();

        /// <summary>整个文件夹复制过去，再按相对路径和大小逐个核对；返回复制了多少字节</summary>
        public static long CopyTree(string from, string to, Action<long, long> progress, Func<string, bool> skip = null)
        {
            var root = Full(from);
            var files = Files(root, skip);
            var total = files.Sum(f => new FileInfo(f).Length);
            Directory.CreateDirectory(to);
            foreach (var d in Directory.GetDirectories(root, "*", SearchOption.AllDirectories))
            {
                var rel = d.Substring(root.Length + 1);
                if (skip == null || !skip(rel)) Directory.CreateDirectory(Path.Combine(to, rel));
            }
            long done = 0;
            foreach (var f in files)
            {
                var target = Path.Combine(to, f.Substring(root.Length + 1));
                Directory.CreateDirectory(Path.GetDirectoryName(target));
                File.Copy(f, target, true);
                done += new FileInfo(f).Length;
                progress?.Invoke(done, total);
            }
            foreach (var f in files)
            {
                var target = Path.Combine(to, f.Substring(root.Length + 1));
                if (!File.Exists(target) || new FileInfo(target).Length != new FileInfo(f).Length) throw new IOException("复制后核对不上: " + f);
            }
            return done;
        }

        /// <summary>空间够不够：不够返回还差多少字节。网络盘之类查不到就当够</summary>
        static long Short(string to, long total)
        {
            try { var free = new DriveInfo(Path.GetPathRoot(Full(to))).AvailableFreeSpace; return total > 0 && free < total + Spare ? total + Spare - free : 0; }
            catch { return 0; }
        }

        static void Prepare(string root, string data, string marker)
        {
            if (Same(root, data)) return;
            Directory.CreateDirectory(root);
            var probe = Path.Combine(root, ".crosspet-write-test"); File.WriteAllText(probe, "x"); File.Delete(probe);
            File.WriteAllText(Path.Combine(root, marker), "");
        }

        /// <summary>自己选的位置里 CrossPet 建的东西都收走；里面有别的文件就留着那个文件夹</summary>
        public static void RemoveOwn(string root, string data, string marker)
        {
            if (Same(root, data) || !File.Exists(Path.Combine(root, marker))) return;
            PackStore.TryDelete(Path.Combine(root, "downloads"));
            RemoveEmpty(Path.Combine(root, "characters"));
            try { File.Delete(Path.Combine(root, marker)); } catch { }
            RemoveEmpty(root);
        }
        static void RemoveEmpty(string dir) { try { if (Directory.Exists(dir) && !Directory.EnumerateFileSystemEntries(dir).Any()) Directory.Delete(dir); } catch { } }

        /// <summary>没搬成：新位置只剩记号的话收走</summary>
        static void Discard(string root, string data, string marker)
        {
            if (Same(root, data)) return;
            RemoveEmpty(Path.Combine(root, "characters")); RemoveEmpty(Path.Combine(root, "downloads"));
            try { if (Directory.Exists(root) && Directory.EnumerateFileSystemEntries(root).All(e => Path.GetFileName(e) == marker)) { File.Delete(Path.Combine(root, marker)); Directory.Delete(root); } } catch { }
        }

        /// <summary>把皮肤从 fromRoot 搬到 toRoot（都是放 characters 的那一层，默认是数据目录）。
        /// 返回 done / same，或者失败原因：write / space（need 是还差多少字节）/ copy / save。
        /// commit：换好了，存设置；返回 false 就换回去。旧的这里就删（删不掉的留着，不影响用）</summary>
        public static string MoveSkins(string data, string fromRoot, string toRoot, Action<int> report, Func<bool> commit, out long need, Action<string> log = null)
        {
            need = 0;
            if (Same(fromRoot, toRoot)) return "same";
            var link = Path.Combine(data, "characters");
            var toDefault = Same(toRoot, data);
            var fromReal = Same(fromRoot, data) ? link : Path.Combine(fromRoot, "characters");
            var toReal = toDefault ? link : Path.Combine(toRoot, "characters");
            var staging = (toDefault ? Path.Combine(data, "characters") : toReal) + ".moving";
            var aside = link + ".old";
            try { Prepare(toRoot, data, SkinMarker); }
            catch { Discard(toRoot, data, SkinMarker); return "write"; }
            try
            {
                if (!Directory.Exists(fromReal)) throw new IOException("找不到现在的皮肤文件夹 " + fromReal);
                need = Short(toRoot, Size(fromReal));
                if (need > 0) { Discard(toRoot, data, SkinMarker); return "space"; }
                PackStore.TryDelete(staging);
                CopyTree(fromReal, staging, (done, total) => report(total > 0 ? (int)(done * 95 / total) : 95));
            }
            catch (Exception e) { log?.Invoke("复制皮肤失败: " + e.Message); PackStore.TryDelete(staging); Discard(toRoot, data, SkinMarker); return "copy"; }

            // 换上：数据目录\characters 原来是真文件夹就先改名挪开，原来是链接就删掉链接
            var wasLink = IsLink(link);
            void Undo()
            {
                try
                {
                    if (IsLink(link)) RemoveLink(link);
                    else if (toDefault && wasLink && Directory.Exists(link)) PackStore.TryDelete(link);   // 刚挪进来的那份
                    if (wasLink) { if (!IsLink(link)) MakeLink(link, fromReal); }
                    else if (Directory.Exists(aside) && !Directory.Exists(link)) PackStore.Move(aside, link);
                    if (!toDefault) PackStore.TryDelete(toReal);
                }
                catch (Exception e) { log?.Invoke("换回原来的皮肤文件夹失败: " + e.Message); }
                PackStore.TryDelete(staging);
                Discard(toRoot, data, SkinMarker);
            }
            try
            {
                if (wasLink) RemoveLink(link); else { PackStore.TryDelete(aside); PackStore.Move(link, aside); }
                if (toDefault) PackStore.Move(staging, link);
                else
                {
                    PackStore.TryDelete(toReal);
                    PackStore.Move(staging, toReal);
                    if (!MakeLink(link, toReal)) throw new IOException("建不了目录链接");
                }
            }
            catch (Exception e) { log?.Invoke("换皮肤文件夹失败: " + e.Message); Undo(); return "copy"; }
            bool saved;
            try { saved = commit(); } catch { saved = false; }
            if (!saved) { Undo(); return "save"; }

            if (wasLink) { PackStore.TryDelete(fromReal); RemoveOwn(fromRoot, data, SkinMarker); }
            else PackStore.TryDelete(aside);
            report(100);
            return "done";
        }

        /// <summary>启动时：设置里说皮肤在别处，可那边不在了（盘没插上）或者链接坏了，就回到数据目录（内置角色马上会重新放进去，
        /// 下载的皮肤要重下）。返回 true = 回退了，调用的人把设置改回默认。皮肤搬到一半断电留下的 characters.old 也在这里挪回来</summary>
        public static bool RepairSkins(string data, string root, Action<string> log)
        {
            var link = Path.Combine(data, "characters"); var aside = link + ".old";
            if (!Directory.Exists(link) && !IsLink(link) && Directory.Exists(aside)) { try { PackStore.Move(aside, link); log("皮肤文件夹：上次没换完，挪回原来的"); } catch { } }
            if (Same(root, data))
            {
                if (IsLink(link) && !Directory.Exists(link)) { try { RemoveLink(link); } catch { } log("皮肤文件夹：数据目录里是个坏掉的链接，删了"); }
                return false;
            }
            if (IsLink(link) && Directory.Exists(link) && Directory.Exists(Path.Combine(root, "characters"))) return false;
            log($"皮肤文件夹 {root} 不在了或者链接坏了，回到数据目录");
            try { RemoveLink(link); } catch { }
            return true;
        }

        /// <summary>搬网页缓存（WebView2 还没起来时调）。返回 done / same / write / space / copy。旧的由调用的人存好设置后用 CleanWeb 删</summary>
        public static string MoveWeb(string data, string fromRoot, string toRoot, out long need, Action<string> log = null)
        {
            need = 0;
            if (Same(fromRoot, toRoot)) return "same";
            var from = Path.Combine(fromRoot, "webview2"); var to = Path.Combine(toRoot, "webview2"); var staging = to + ".moving";
            try { Prepare(toRoot, data, WebMarker); }
            catch { Discard(toRoot, data, WebMarker); return "write"; }
            try
            {
                if (Directory.Exists(from))
                {
                    need = Short(toRoot, Files(Full(from), BrowserCache).Sum(f => new FileInfo(f).Length));
                    if (need > 0) { Discard(toRoot, data, WebMarker); return "space"; }
                    PackStore.TryDelete(staging);
                    CopyTree(from, staging, null, BrowserCache);
                    PackStore.TryDelete(to);
                    PackStore.Move(staging, to);
                }
            }
            catch (Exception e) { log?.Invoke("复制网页缓存失败: " + e.Message); PackStore.TryDelete(staging); Discard(toRoot, data, WebMarker); return "copy"; }
            return "done";
        }

        public static void CleanWeb(string data, string oldRoot)
        {
            PackStore.TryDelete(Path.Combine(oldRoot, "webview2"));
            RemoveOwn(oldRoot, data, WebMarker);
        }
    }
}
