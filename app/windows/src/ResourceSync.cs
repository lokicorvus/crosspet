using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;

namespace CrossPet
{
    // 每次只枚举一遍目录。File.Copy 保留源的修改时间，因此未更新的立绘不必打开，更不用删掉重写。
    static class ResourceSync
    {
        public static int Character(string src, string dst, Dictionary<string, string> versions)
        {
            if (!File.Exists(Path.Combine(src, "character.json")) || !PackStore.ShouldSync(src, versions)) return 0;
            return SyncDir(new DirectoryInfo(src), new DirectoryInfo(dst), false);
        }

        static bool Sprite(FileInfo f) => f.Extension.Equals(".webp", StringComparison.OrdinalIgnoreCase)
            || f.Extension.Equals(".png", StringComparison.OrdinalIgnoreCase);

        static int SyncDir(DirectoryInfo src, DirectoryInfo dst, bool force)
        {
            // .NET Framework 会缓存 Exists=false，此时 Attributes 仍可能是 -1，不能当作链接。
            if (!dst.Exists) { dst.Create(); dst.Refresh(); }
            if ((dst.Attributes & FileAttributes.ReparsePoint) != 0 || (src.Attributes & FileAttributes.ReparsePoint) != 0)
                throw new IOException("不同步链接目录：" + dst.FullName);
            var existing = dst.GetFiles().ToDictionary(f => f.Name, StringComparer.OrdinalIgnoreCase);
            var files = src.GetFiles();
            var stamp = files.FirstOrDefault(f => f.Name == PackStore.StampName);
            if (stamp != null && (!existing.TryGetValue(stamp.Name, out var oldStamp) || !SameText(stamp, oldStamp)))
                force = true;
            int changed = 0;
            foreach (var source in files)
            {
                if (source == stamp) continue;
                var path = Path.Combine(dst.FullName, source.Name);
                if (existing.TryGetValue(source.Name, out var target))
                {
                    existing.Remove(source.Name);
                    if (!force && (Sprite(source)
                        ? source.Length == target.Length && source.LastWriteTimeUtc == target.LastWriteTimeUtc
                        : SameText(source, target))) continue;
                }
                Replace(source.FullName, path);
                changed++;
            }
            foreach (var dir in src.GetDirectories())
                if (!dir.Name.Equals("raw", StringComparison.OrdinalIgnoreCase))
                    changed += SyncDir(dir, new DirectoryInfo(Path.Combine(dst.FullName, dir.Name)), force);
            // 多留一张旧立绘，扫描时仍会当作随机动作使用。仅清除内置角色中不再出包的立绘，不递归删除用户目录。
            foreach (var obsolete in existing.Values.Where(Sprite)) obsolete.Delete();
            // 版本号最后发布，拷贝中断时下次仍会发现这套皮肤没同步完。
            if (stamp != null && force) { Replace(stamp.FullName, Path.Combine(dst.FullName, stamp.Name)); changed++; }
            return changed;
        }

        // 元数据、接入脚本都很小，同大小同时间戳也核对内容。
        static bool SameText(FileInfo src, FileInfo dst) => src.Length == dst.Length
            && File.ReadAllBytes(src.FullName).SequenceEqual(File.ReadAllBytes(dst.FullName));

        public static void Text(string src, string dst)
        {
            if (!File.Exists(dst) || !SameText(new FileInfo(src), new FileInfo(dst))) Replace(src, dst);
        }

        static void Replace(string src, string dst)
        {
            // 别直接覆盖正在被读取的脚本或图片。被占用时旧文件仍完整，下次启动再试。
            var temp = dst + "." + Guid.NewGuid().ToString("N") + ".tmp";
            try
            {
                File.Copy(src, temp);
                if (File.Exists(dst)) File.Replace(temp, dst, null); else File.Move(temp, dst);
            }
            finally { if (File.Exists(temp)) File.Delete(temp); }
        }
    }
}
