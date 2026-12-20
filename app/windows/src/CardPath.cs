using System;
using System.IO;

namespace CrossPet
{
    /// <summary>卡册的卡图 https://crosspet.data/cards/&lt;弹&gt;/(img|thumb)/&lt;名&gt;.webp → 数据目录 cards/ 里的文件。
    /// 只认这一种形状、只给 .webp：cards.json（存档以外的卡单）由外壳读好交给页面，不让网页直接读。
    /// 和立绘一样由 SpriteResources 自己读文件答复（原因见那里）。不依赖 WebView2，tests/windows/LogicTests 在 macOS 上也能测</summary>
    static class CardPath
    {
        public static bool TryResolve(string dataRoot, string absolutePath, out string file, out string mime)
        {
            file = mime = null;
            var parts = (absolutePath ?? "").Split('/');
            if (parts.Length != 5 || parts[0] != "" || parts[1] != "cards") return false;
            var set = Uri.UnescapeDataString(parts[2]);
            var dir = parts[3];
            var name = Uri.UnescapeDataString(parts[4]);
            if (dir != "img" && dir != "thumb") return false;
            if (!SpritePath.SafeSegment(set) || !SpritePath.SafeSegment(name)) return false;
            if (Path.GetExtension(name).ToLowerInvariant() != ".webp") return false;
            var root = Path.GetFullPath(Path.Combine(dataRoot, "cards")).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
            var full = Path.GetFullPath(Path.Combine(root, set, dir, name));
            if (!full.StartsWith(root, StringComparison.OrdinalIgnoreCase)) return false;
            file = full;
            mime = "image/webp";
            return true;
        }
    }
}
