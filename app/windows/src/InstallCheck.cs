using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;

namespace CrossPet
{
    /// <summary>安装目录是否完整（不依赖界面，tests/windows/LogicTests 测）。
    /// #24：一键更新时安装脚本先删旧目录再复制，钩子正占着 python\python.exe 删不掉，删到一半就停了——
    /// characters、integrations 没了，之后每次启动都崩，用户只看到「打不开」。1.3.7 起安装脚本不再原地删（见 install.ps1），
    /// 这里是兜底：启动前看一眼，缺了就提示，有下载好的安装包就用它修</summary>
    static class InstallCheck
    {
        public static readonly string[] Required = { "characters", "web", "integrations", "tools", "python" };

        /// <summary>安装目录里缺了哪些必需的文件夹（按 Required 的顺序）</summary>
        public static List<string> Missing(string installDir) =>
            Required.Where(d => !Directory.Exists(Path.Combine(installDir, d))).ToList();

        /// <summary>一键更新下载过的安装包（%TEMP%\CrossPet-update\&lt;版本&gt;\CrossPet）里，版本最新、本身完整、带 install.ps1 的那个；没有返回 null</summary>
        public static string RepairPackage(string updateRoot)
        {
            if (!Directory.Exists(updateRoot)) return null;
            return Directory.GetDirectories(updateRoot)
                .Select(v => (ver: Path.GetFileName(v), pkg: Path.Combine(v, "CrossPet")))
                .Where(x => File.Exists(Path.Combine(x.pkg, "install.ps1")) && Missing(x.pkg).Count == 0)
                .OrderByDescending(x => VersionKey(x.ver))
                .Select(x => x.pkg)
                .FirstOrDefault();
        }

        /// <summary>清掉一键更新用过的安装包：以前每更新一版就在临时文件夹里多留一份（安装版约 91 MB，压缩包版还有解压出来的整套文件）。
        /// 只动不比 current 新的版本：更新的可能正在下载。当前版本里，安装版留安装日志；压缩包版留解压出来的那份，RepairPackage 要用。
        /// 返回几项没删掉（被占用之类，下次启动再试）</summary>
        public static int CleanUpdates(string updateRoot, string current, bool setup, string installDir)
        {
            if (!Directory.Exists(updateRoot)) return 0;
            // 有人直接从解压出来的那份运行，删了就把自己删了
            var root = Path.GetFullPath(updateRoot).TrimEnd('\\', '/') + Path.DirectorySeparatorChar;
            if (Path.GetFullPath(installDir).StartsWith(root, StringComparison.OrdinalIgnoreCase)) return 0;
            var failed = 0;
            void Delete(string path)
            {
                try { if (Directory.Exists(path)) Directory.Delete(path, true); else File.Delete(path); }
                catch { failed++; }
            }
            foreach (var dir in Directory.GetDirectories(updateRoot))
            {
                var ver = Path.GetFileName(dir);
                if (!Regex.IsMatch(ver, @"^[vV]?\d+(\.\d+)+(-[\w.-]+)?$") || VersionRule.Newer(ver, current)) continue;
                if (VersionRule.Newer(current, ver)) { Delete(dir); continue; }
                var package = Path.Combine(dir, "CrossPet");
                var keep = setup ? "setup.log"
                    : File.Exists(Path.Combine(package, "install.ps1")) && Missing(package).Count == 0 ? "CrossPet" : null;
                foreach (var item in Directory.GetFileSystemEntries(dir))
                    if (!string.Equals(Path.GetFileName(item), keep, StringComparison.OrdinalIgnoreCase)) Delete(item);
                if (!Directory.EnumerateFileSystemEntries(dir).Any()) Delete(dir);
            }
            if (!Directory.EnumerateFileSystemEntries(updateRoot).Any()) Delete(updateRoot);
            return failed;
        }

        public enum Place { Installed, Package, InsideZip, Other }

        /// <summary>CrossPet.exe 是从哪儿打开的（#28：直接运行解压出来的 exe，容易以为装好了，接入 AI 时钩子却记着下载文件夹的路径）。
        /// Installed：就在安装目录；Package：解压出来的完整安装包（有 install.ps1、文件夹齐全），可以一键安装；
        /// InsideZip：在资源管理器里直接双击压缩包里的 exe，Windows 只把它取到临时文件夹（路径里有「xxx.zip」这一层），要先解压；
        /// Other：别的（开发时从编译目录跑），照常启动</summary>
        public static Place Locate(string exeDir, string installDir)
        {
            string Full(string d) { try { return Path.GetFullPath(d).TrimEnd('\\', '/'); } catch { return d.TrimEnd('\\', '/'); } }
            if (string.Equals(Full(exeDir), Full(installDir), StringComparison.OrdinalIgnoreCase)) return Place.Installed;
            // 宁可漏问，也不能把装好的当成安装包（那样每次打开都问要不要安装，点取消就退出，等于打不开）：
            // AppData 被重定向、目录链接、短文件名都可能让上面对不上，所以只要本身就叫 …\Programs\CrossPet 也算装好了
            var segs = Full(exeDir).Split(new[] { '\\', '/' }, StringSplitOptions.RemoveEmptyEntries);
            if (segs.Length >= 2 && string.Equals(segs[segs.Length - 1], "CrossPet", StringComparison.OrdinalIgnoreCase)
                && string.Equals(segs[segs.Length - 2], "Programs", StringComparison.OrdinalIgnoreCase)) return Place.Installed;
            // 先认压缩包：有的解压方式会把整包取到临时文件夹，看着齐全，可关掉压缩包窗口就被清掉，不能从那儿装
            if (exeDir.Split('\\', '/').Any(seg => seg.EndsWith(".zip", StringComparison.OrdinalIgnoreCase))) return Place.InsideZip;
            if (File.Exists(Path.Combine(exeDir, "install.ps1")) && Missing(exeDir).Count == 0) return Place.Package;
            return Place.Other;
        }

        // v1.3.10 → 「0001.0003.0010」：按数字比，不按字母比（1.3.10 比 1.3.9 新）
        static string VersionKey(string tag) =>
            string.Join(".", tag.TrimStart('v', 'V').Split('-')[0].Split('.').Select(n => (int.TryParse(n, out var i) ? i : 0).ToString("D4")));
    }
}
