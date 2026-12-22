using System;
using System.IO;
using System.Security.Cryptography;

namespace CrossPet
{
    /// <summary>
    /// 插件启用名单和数据的备份（数据目录里的 plugins-state.json，在 plugins 文件夹外面）。
    /// 原样存取，不过 JavaScriptSerializer（它会改掉日期样子的字符串）；内容和对齐规则归网页（plugin-store.js）
    /// </summary>
    static class PluginState
    {
        /// <summary>没有这个文件返回 null；有但读不到（被别的程序占着）failed 为真，网页就不会拿自己那份旧的盖掉它</summary>
        public static string Read(string path, out bool failed)
        {
            failed = false;
            try { return File.ReadAllText(path); }
            catch (Exception e) when (e is FileNotFoundException || e is DirectoryNotFoundException) { return null; }
            catch (Exception) { failed = true; return null; }
        }

        /// <summary>代码内容的 SHA-256，小写十六进制。编辑器正开着写也能读</summary>
        public static string Hash(string path)
        {
            using (var file = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
            using (var sha = SHA256.Create())
                return BitConverter.ToString(sha.ComputeHash(file)).Replace("-", "").ToLowerInvariant();
        }

        public static void Write(string path, string text)
        {
            var tmp = path + ".tmp";
            File.WriteAllText(tmp, text);
            if (File.Exists(path)) File.Replace(tmp, path, null); else File.Move(tmp, path);
        }
    }
}
