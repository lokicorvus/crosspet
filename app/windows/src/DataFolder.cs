using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;

namespace CrossPet
{
    /// <summary>皮肤放哪：默认在数据目录，用户可以在设置里换到别的盘（#125；卡图的那套在 CardFolder）。
    /// 数据目录\characters 钩子脚本、各家 AI 的插件也直接读，路径不能变，所以换了位置后那里留一个目录链接（junction）指过去；
    /// 自己选的位置里是 characters（真的文件）和 downloads（下皮肤的临时文件，要和 characters 在同一个盘才能直接挪进去）。
    /// 先全部复制过去、逐个核对，换上并存好设置后才删旧的；中途哪步不成都继续用旧的。
    /// 选的盘没插上：设置留着，数据目录里先用真文件夹顶着，盘回来了再接上（Start、Attach）。那边原有的角色一律不删、不盖。
    /// 自己选的位置里只碰 CrossPet 建的那个文件夹（带记号）。不碰界面，测试 tests/windows/LogicTests/DataFolderTests.cs</summary>
    static class DataFolder
    {
        public const string SkinMarker = ".crosspet-skins", SkinFolderName = "CrossPet 皮肤";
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
        internal static Action<string, string> Linker = null;   // 只给测试用：macOS 上没有 junction，换成符号链接
        public static bool IsLink(string dir) { try { return (File.GetAttributes(dir) & FileAttributes.ReparsePoint) != 0; } catch { return false; } }

        /// <summary>建目录链接（junction）：不用管理员，也不用开发者模式；.NET Framework 没有现成的接口，借 cmd 的 mklink</summary>
        public static bool MakeLink(string link, string target)
        {
            if (Linker != null) { Linker(link, target); return IsLink(link) && Directory.Exists(link); }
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
            if (Linker != null) { File.Delete(link); return; }   // macOS：指向的地方没了的符号链接要当文件删
            using (var p = Process.Start(new ProcessStartInfo("cmd.exe", $"/d /c rmdir \"{link}\"") { UseShellExecute = false, CreateNoWindow = true }))
                p.WaitForExit(10000);
            if (IsLink(link)) throw new IOException("删不掉目录链接 " + link);
        }

        // ---- 复制、核对 ----
        /// <summary>整个文件夹复制过去，再按相对路径和大小逐个核对；返回复制了多少字节</summary>
        public static long CopyTree(string from, string to, Action<long, long> progress)
        {
            var root = Full(from);
            var files = Directory.GetFiles(root, "*", SearchOption.AllDirectories);
            var total = files.Sum(f => new FileInfo(f).Length);
            Directory.CreateDirectory(to);
            foreach (var d in Directory.GetDirectories(root, "*", SearchOption.AllDirectories))
                Directory.CreateDirectory(Path.Combine(to, d.Substring(root.Length + 1)));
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
        /// 返回 done / same / attached（那边本来就有皮肤，接上了，见 Attach），或者失败原因：write / space（need 是还差多少字节）/ copy / save / used（那边有皮肤，但现在的也在自己选的位置，两份不好并）。
        /// commit：换好了，存设置；返回 false 就换回去。旧的这里就删（删不掉的留着，不影响用）</summary>
        public static string MoveSkins(string data, string fromRoot, string toRoot, string install, Action<int> report, Func<bool> commit, out long need, Action<string> log = null)
        {
            need = 0;
            if (Same(fromRoot, toRoot)) return "same";
            var link = Path.Combine(data, "characters");
            var toDefault = Same(toRoot, data);
            var fromReal = Same(fromRoot, data) ? link : Path.Combine(fromRoot, "characters");
            var toReal = toDefault ? link : Path.Combine(toRoot, "characters");
            var staging = (toDefault ? Path.Combine(data, "characters") : toReal) + ".moving";
            var aside = link + ".old";
            var wasLink = IsLink(link);
            if (Same(fromRoot, data) && wasLink) { log?.Invoke("数据目录里的 characters 已经是链接，设置里却没有位置，不搬"); return "copy"; }
            if (!toDefault && HasAny(toReal)) return Same(fromRoot, data) ? Attach(data, toRoot, install, commit, out need, log) : "used";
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
            var placed = false;   // 新位置的 characters 是不是这次放上去的：不是就不能删
            void Undo()
            {
                try
                {
                    if (IsLink(link)) RemoveLink(link);
                    else if (toDefault && wasLink && Directory.Exists(link)) PackStore.TryDelete(link);   // 刚挪进来的那份
                    if (wasLink) { if (!IsLink(link)) MakeLink(link, fromReal); }
                    else if (Directory.Exists(aside) && !Directory.Exists(link)) PackStore.Move(aside, link);
                    if (placed) PackStore.TryDelete(toReal);
                }
                catch (Exception e) { log?.Invoke("换回原来的皮肤文件夹失败: " + e.Message); }
                PackStore.TryDelete(staging);
                Discard(toRoot, data, SkinMarker);
            }
            try
            {
                if (wasLink) RemoveLink(link); else { Settle(aside, link, install, log); PackStore.Move(link, aside); }
                if (toDefault) PackStore.Move(staging, link);
                else
                {
                    RemoveEmpty(toReal);
                    PackStore.Move(staging, toReal); placed = true;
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

        static bool HasAny(string dir) => Directory.Exists(dir) && Directory.EnumerateFileSystemEntries(dir).Any();

        /// <summary>那边本来就有皮肤（盘插回来了、重装后选回原来的位置）：那边的全留着，只把这边有、那边没有的角色复制过去，再换成链接。
        /// 返回 attached / space / copy / save；没成就还用数据目录里的</summary>
        public static string Attach(string data, string root, string install, Func<bool> commit, out long need, Action<string> log = null)
        {
            need = 0;
            var link = Path.Combine(data, "characters"); var aside = link + ".old"; var real = Path.Combine(root, "characters");
            var added = new List<string>();
            void Undo()
            {
                try
                {
                    if (IsLink(link)) RemoveLink(link);
                    if (!Directory.Exists(link) && Directory.Exists(aside)) PackStore.Move(aside, link);
                    foreach (var d in added) PackStore.TryDelete(d);
                }
                catch (Exception e) { log?.Invoke("换回数据目录的皮肤失败: " + e.Message); }
            }
            try
            {
                Prepare(root, data, SkinMarker);
                var missing = Directory.Exists(link) ? Directory.GetDirectories(link).Where(d => !Directory.Exists(Path.Combine(real, Path.GetFileName(d)))).ToArray() : new string[0];
                if (missing.Length > 0 && (need = Short(root, missing.Sum(Size))) > 0) return "space";
                foreach (var d in missing)
                {
                    // 先放 downloads 再挪进去：断在一半不会留下缺图的角色，downloads 启动时会清（PackStore.Recover）
                    var temp = Path.Combine(root, "downloads", "attach", Path.GetFileName(d)); var target = Path.Combine(real, Path.GetFileName(d));
                    PackStore.TryDelete(temp); CopyTree(d, temp, null);
                    PackStore.Move(temp, target); added.Add(target);
                }
                PackStore.TryDelete(Path.Combine(root, "downloads", "attach"));
                if (Directory.Exists(link))
                {
                    Settle(aside, link, install, log);
                    PackStore.Move(link, aside);
                }
                if (!MakeLink(link, real)) throw new IOException("建不了目录链接");
            }
            catch (Exception e) { log?.Invoke("接上皮肤文件夹失败: " + e.Message); Undo(); return "copy"; }
            bool saved;
            try { saved = commit(); } catch { saved = false; }
            if (!saved) { Undo(); return "save"; }
            Settle(aside, real, install, log);
            return "attached";
        }

        /// <summary>收拾换下来的那份：内置角色、下载的皮肤（能重来的），和 real 里一模一样的，删掉；
        /// 剩下的是用户自己的、和那边同名但内容不同，不能替他选，改名留在数据目录</summary>
        static void Settle(string aside, string real, string install, Action<string> log)
        {
            if (!Directory.Exists(aside)) return;
            foreach (var d in Directory.GetDirectories(aside))
            {
                var name = Path.GetFileName(d); var there = Path.Combine(real, name);
                if (!Directory.Exists(there)) continue;
                if (File.Exists(Path.Combine(install, "characters", name, "character.json")) || PackStore.StampedVersion(d) != null || SameTree(d, there)) PackStore.TryDelete(d);
            }
            // 直接放在 characters 下的文件（随程序装的 LICENSE.md 等）不是角色：安装包里有的、和那边一样的也删
            foreach (var f in Directory.GetFiles(aside))
            {
                var name = Path.GetFileName(f);
                if (name == "Thumbs.db" || name == "desktop.ini" || File.Exists(Path.Combine(install, "characters", name)) || SameFile(f, Path.Combine(real, name)))
                    try { File.Delete(f); } catch { }
            }
            RemoveEmpty(aside);
            if (!Directory.Exists(aside)) return;
            var clash = Directory.GetDirectories(aside).Length > 0;
            var kept = Path.Combine(Path.GetDirectoryName(aside), "characters-kept-" + DateTime.Now.ToString("yyyyMMdd-HHmmss-fff"));
            PackStore.Move(aside, kept);
            log?.Invoke((clash ? "有同名但不一样的角色，没有覆盖，数据目录那份留在 " : "数据目录的 characters 里有另外放的文件，留在 ") + kept);
        }

        static bool SameTree(string a, string b)
        {
            try
            {
                var root = Full(a);
                return Directory.GetFiles(root, "*", SearchOption.AllDirectories).All(f => SameFile(f, Path.Combine(b, f.Substring(root.Length + 1))));
            }
            catch { return false; }
        }

        static bool SameFile(string a, string b)
        {
            try { return File.Exists(b) && new FileInfo(b).Length == new FileInfo(a).Length && File.ReadAllBytes(b).SequenceEqual(File.ReadAllBytes(a)); }
            catch { return false; }
        }

        static bool PointsTo(string link, string real)
        {
            var name = ".crosspet-link-" + Guid.NewGuid().ToString("N");
            try { File.WriteAllText(Path.Combine(real, name), ""); return File.Exists(Path.Combine(link, name)); }
            catch { return Directory.Exists(link); }   // 写不进去，看不出来：能读就当是
            finally { try { File.Delete(Path.Combine(real, name)); } catch { } }
        }

        /// <summary>启动时，读立绘之前。root 是设置里存的位置。返回 false = 那边现在不在，先用数据目录里的真文件夹（设置不要动，下次启动再接）。
        /// 上次换到一半断电的也在这里收拾：设置还没存上就换回原来的，存上了就接着用新的</summary>
        public static bool Start(string data, string root, string install, Action<string> log)
        {
            var link = Path.Combine(data, "characters"); var aside = link + ".old"; var real = Path.Combine(root, "characters");
            void PutBack() { if (!IsLink(link) && !Directory.Exists(link) && Directory.Exists(aside)) { PackStore.Move(aside, link); log("皮肤文件夹：上次没换完，挪回原来的"); } }
            if (Same(root, data))
            {
                if (IsLink(link) && (Directory.Exists(aside) || !Directory.Exists(link))) RemoveLink(link);
                PutBack();
                return true;
            }
            if (Missing(root, data, SkinMarker) || !Directory.Exists(real))
            {
                log($"皮肤文件夹 {root} 不在（硬盘没插上？），这次先用数据目录");
                if (IsLink(link)) RemoveLink(link);
                PutBack();
                return false;
            }
            if (IsLink(link) && !PointsTo(link, real)) RemoveLink(link);
            if (IsLink(link)) { Settle(aside, real, install, log); return true; }
            PutBack();
            var end = Attach(data, root, install, () => true, out _, log);
            log("皮肤文件夹回来了，重新接上：" + end);
            return end == "attached";
        }
    }
}
