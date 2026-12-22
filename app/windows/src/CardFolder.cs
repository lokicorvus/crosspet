using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;

namespace CrossPet
{
    /// <summary>卡册的卡图放哪：默认在数据目录，用户可以在设置里换到别的盘（#107）。
    /// 换的时候先全部复制过去、逐张核对，设置存好了才删旧的；中途哪步不成都继续用旧的。
    /// 自己选的位置里只碰 CrossPet 建的那个文件夹（带 Marker 记号）。抽到哪些卡的存档（cards.json）不在这里，一直在数据目录。
    /// 不碰界面，测试 tests/windows/LogicTests/CardFolderTests.cs</summary>
    static class CardFolder
    {
        public const string Marker = ".crosspet-cards", FolderName = "CrossPet 卡图";
        const long Spare = 50L << 20;   // 搬完至少还剩 50 MB

        static string Full(string p) => Path.GetFullPath(p).TrimEnd('\\', '/');
        public static bool Same(string a, string b) => string.Equals(Full(a), Full(b), StringComparison.OrdinalIgnoreCase);
        static bool Under(string child, string parent) => (Full(child) + Path.DirectorySeparatorChar).StartsWith(Full(parent) + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase);
        static string Cards(string root) => Path.Combine(root, "cards");
        static string Staging(string root) => Path.Combine(root, "downloads", "move");
        static string[] Sets(string root) => Directory.Exists(Cards(root)) ? Directory.GetDirectories(Cards(root)).Select(Path.GetFileName).ToArray() : new string[0];

        /// <summary>设置里存的位置；没存、不是完整路径就是默认的数据目录</summary>
        public static string Root(object saved, string data)
        {
            try { return saved is string s && Path.IsPathRooted(s) && !Same(s, data) ? Full(s) : data; } catch { return data; }
        }

        /// <summary>自己选的文件夹现在不在（硬盘没插上、被删了）：不能当成「还没下载」去重下几百 MB</summary>
        public static bool Missing(string root, string data) => !Same(root, data) && !File.Exists(Path.Combine(root, Marker));

        /// <summary>用户选了 picked：以前放过卡图的文件夹直接用，别的都在里面建一个自己的</summary>
        public static string Target(string picked) => File.Exists(Path.Combine(picked, Marker)) ? picked : Path.Combine(picked, FolderName);

        /// <summary>不能放的地方。own：程序或数据目录里（更新、卸载会动到），或者现在的卡图文件夹里；occupied：同名文件夹里有别人的东西</summary>
        public static string Problem(string to, string from, string data, string install)
        {
            if (Same(to, data) || Same(to, from)) return null;
            if (Under(to, install) || Under(to, data) || Under(to, from)) return "own";
            try { if (Directory.Exists(to) && !File.Exists(Path.Combine(to, Marker)) && Directory.EnumerateFileSystemEntries(to).Any()) return "occupied"; }
            catch { return "write"; }
            return null;
        }

        /// <summary>卡图一共多大（字节）</summary>
        public static long Size(string root)
        {
            try { return Directory.Exists(Cards(root)) ? new DirectoryInfo(Cards(root)).GetFiles("*", SearchOption.AllDirectories).Sum(f => f.Length) : 0; } catch { return 0; }
        }

        /// <summary>把卡图从 from 搬到 to。返回 done / same，或者失败原因：write（写不进去）/ space（need 是还差多少字节）/ copy（复制或核对没成）/ save（设置没存上）。
        /// commit：新位置都备好了，存设置；返回 false 就当没搬。旧的由调用的人用 Clean 删（删不掉的下次启动再删）</summary>
        public static string Move(string from, string to, string data, Action<int> report, Func<bool> commit, out long need, Func<string, long> freeSpace = null)
        {
            need = 0;
            if (Same(from, to)) return "same";
            var sets = Missing(from, data) ? new string[0] : Sets(from);
            try
            {
                Directory.CreateDirectory(to);
                var probe = Path.Combine(to, ".crosspet-write-test"); File.WriteAllText(probe, "x"); File.Delete(probe);
                if (!Same(to, data)) File.WriteAllText(Path.Combine(to, Marker), "");
            }
            catch { Abort(to, data); return "write"; }

            try
            {
                var files = sets.SelectMany(id => Directory.GetFiles(Path.Combine(Cards(from), id), "*", SearchOption.AllDirectories)).ToArray();
                var total = files.Sum(f => new FileInfo(f).Length);
                long free = long.MaxValue;
                try { free = freeSpace != null ? freeSpace(to) : new DriveInfo(Path.GetPathRoot(Full(to))).AvailableFreeSpace; } catch { }   // 网络盘之类查不到就不查
                if (total > 0 && free < total + Spare) { need = total + Spare - free; Abort(to, data); return "space"; }

                PackStore.TryDelete(Staging(to));
                long copied = 0; var shown = -1;
                foreach (var f in files)
                {
                    var target = Path.Combine(Staging(to), Full(f).Substring(Full(Cards(from)).Length + 1));
                    Directory.CreateDirectory(Path.GetDirectoryName(target));
                    File.Copy(f, target, true);
                    copied += new FileInfo(f).Length;
                    var pct = total > 0 ? (int)(copied * 95 / total) : 95;   // 最后 5% 是核对
                    if (pct != shown) report(shown = pct);
                }
                // 按内容核对：和下载装好时用的是同一种算法，少一张、坏一张都对不上
                foreach (var id in sets)
                    if (PackStore.VersionOf(Path.Combine(Cards(from), id)) != PackStore.VersionOf(Path.Combine(Staging(to), id))) { Abort(to, data); return "copy"; }
                // 新位置原来就有的那一弹先挪进 downloads\old，换不上就挪回来；挪到一半断电，PackStore.Recover 会挪回来
                foreach (var id in sets)
                {
                    var target = Path.Combine(Cards(to), id); var old = Path.Combine(to, "downloads", "old", "cards", id);
                    Directory.CreateDirectory(Cards(to)); Directory.CreateDirectory(Path.GetDirectoryName(old));
                    var had = Directory.Exists(target);
                    if (had) { PackStore.TryDelete(old); PackStore.Move(target, old); }
                    try { PackStore.Move(Path.Combine(Staging(to), id), target); }
                    catch { if (had) PackStore.Move(old, target); throw; }
                    PackStore.TryDelete(old);
                }
            }
            catch { Abort(to, data); return "copy"; }
            bool saved;
            try { saved = commit(); } catch { saved = false; }
            if (!saved) return "save";
            Tidy(to, data);
            report(100);
            return "done";
        }

        /// <summary>没搬成（或者搬到一半程序没了，下次启动时调）：删掉复制到一半的，自己建的空文件夹也收走。原来就有的卡图不动</summary>
        public static void Abort(string to, string data)
        {
            PackStore.TryDelete(Staging(to));
            Tidy(to, data);
            if (!Same(to, data) && Sets(to).Length == 0) RemoveOwn(to);
        }

        /// <summary>搬走以后删旧的。只删新位置已经有的那几弹；新位置不在（盘没插上）就先不删。返回 true：删干净了，不用再来</summary>
        public static bool Clean(string old, string now, string data)
        {
            if (Same(old, now)) return true;
            if (Missing(now, data)) return false;
            if (!Same(old, data) && !File.Exists(Path.Combine(old, Marker))) return !Directory.Exists(old) || Sets(old).Length == 0;
            var left = false;
            foreach (var id in Sets(old))
            {
                var dir = Path.Combine(Cards(old), id);
                if (PackStore.InstalledVersion(Path.Combine(Cards(now), id)) != null) PackStore.TryDelete(dir);
                left |= Directory.Exists(dir);
            }
            if (left) return false;
            if (Same(old, data)) RemoveEmpty(Cards(old)); else RemoveOwn(old);
            return true;
        }

        /// <summary>自己选的位置里 CrossPet 建的东西都收走；里面有别的文件就留着那个文件夹</summary>
        static void RemoveOwn(string root)
        {
            PackStore.TryDelete(Path.Combine(root, "downloads"));
            RemoveEmpty(Cards(root));
            try { File.Delete(Path.Combine(root, Marker)); } catch { }
            RemoveEmpty(root);
        }
        static void Tidy(string root, string data)
        {
            RemoveEmpty(Staging(root));
            RemoveEmpty(Path.Combine(root, "downloads", "old", "cards")); RemoveEmpty(Path.Combine(root, "downloads", "old")); RemoveEmpty(Path.Combine(root, "downloads"));
        }
        static void RemoveEmpty(string dir) { try { if (Directory.Exists(dir) && !Directory.EnumerateFileSystemEntries(dir).Any()) Directory.Delete(dir); } catch { } }
    }
}
