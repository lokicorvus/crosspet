using System;
using System.IO;

namespace CrossPet
{
    /// <summary>立绘请求 https://crosspet.data/characters/&lt;角色&gt;/&lt;图&gt; → 角色目录里的文件。
    /// 只认这一种形状、只给 .webp / .png，别的（设置、character.json、目录跳转）一律不给。
    /// 不依赖 WebView2，tests/windows/LogicTests 在 macOS 上也能测</summary>
    static class SpritePath
    {
        public static bool TryResolve(string charactersRoot, string absolutePath, out string file, out string mime)
        {
            file = mime = null;
            var parts = (absolutePath ?? "").Split('/');
            if (parts.Length != 4 || parts[0] != "" || parts[1] != "characters") return false;
            var character = Uri.UnescapeDataString(parts[2]);
            var name = Uri.UnescapeDataString(parts[3]);
            if (!SafeSegment(character) || !SafeSegment(name)) return false;
            var ext = Path.GetExtension(name).ToLowerInvariant();
            if (ext != ".webp" && ext != ".png") return false;
            var root = Path.GetFullPath(charactersRoot).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
            var full = Path.GetFullPath(Path.Combine(root, character, name));
            if (!full.StartsWith(root, StringComparison.OrdinalIgnoreCase)) return false;
            file = full;
            mime = ext == ".webp" ? "image/webp" : "image/png";
            return true;
        }

        /// <summary>用户插件 https://crosspet.data/plugins/&lt;id&gt;/plugin.js → 插件目录里的 plugin.js，入口和 assets 下单层资源</summary>
        public static bool TryResolvePlugin(string pluginsRoot, string absolutePath, out string file, out string mime)
        {
            file = mime = null;
            var parts = (absolutePath ?? "").Split('/');
            bool asset = parts.Length == 5 && parts[3] == "assets";
            if (!asset && (parts.Length != 4 || parts[3] != "plugin.js")) return false;
            if (parts[0] != "" || parts[1] != "plugins") return false;
            var id = Uri.UnescapeDataString(parts[2]);
            if (!SafeSegment(id)) return false;
            var root = Path.GetFullPath(pluginsRoot).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
            var folder = Path.Combine(root, id);
            bool Link(string dir) => Directory.Exists(dir) && (File.GetAttributes(dir) & FileAttributes.ReparsePoint) != 0;
            if (id.StartsWith(".") || Link(root) || Link(folder)) return false;
            string name = "plugin.js", type = "text/javascript";
            if (asset)
            {
                folder = Path.Combine(folder, "assets");
                name = Uri.UnescapeDataString(parts[4]);
                if (!SafeSegment(name) || Link(folder)) return false;
                switch (Path.GetExtension(name).ToLowerInvariant())
                {
                    case ".png": type = "image/png"; break;
                    case ".webp": type = "image/webp"; break;
                    case ".jpg": type = "image/jpeg"; break;
                    case ".wav": type = "audio/wav"; break;
                    case ".mp3": type = "audio/mpeg"; break;
                    case ".woff2": type = "font/woff2"; break;
                    default: return false;
                }
            }
            var full = Path.GetFullPath(Path.Combine(folder, name));
            if (File.Exists(full) && (File.GetAttributes(full) & FileAttributes.ReparsePoint) != 0) return false;
            if (!full.StartsWith(root, StringComparison.OrdinalIgnoreCase)) return false;
            file = full;
            mime = type;
            return true;
        }

        public static string PluginUrlPath(string id) => $"/plugins/{Uri.EscapeDataString(id)}/plugin.js";

        // 一段目录名 / 文件名：解码后不能是空、. 、..，不能带路径分隔符、盘符冒号、Windows 不认的字符，结尾不能是点或空格
        // （Windows 会悄悄去掉结尾的点和空格，换成另一个文件）。这些按 Windows 的规矩写死，在 macOS 上测也一样
        const string Bad = "/\\:*?\"<>|";
        internal static bool SafeSegment(string s)
        {
            if (string.IsNullOrWhiteSpace(s) || s == "." || s == ".." || s.EndsWith(".") || s.EndsWith(" ")) return false;
            foreach (var c in s) if (c < 32 || Bad.IndexOf(c) >= 0) return false;
            return s.IndexOfAny(Path.GetInvalidFileNameChars()) < 0;
        }
    }
}
