using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Security.Cryptography;

namespace CrossPet
{
    /// <summary>自动更新：下载的安装包和 GitHub 发布页登记的 SHA-256 对不对得上（#75）。纯逻辑，tests/windows/LogicTests 测</summary>
    static class UpdateHash
    {
        /// <summary>从 GitHub 发布接口的返回里取某个安装包的 SHA-256（digest: "sha256:…"）；没有、格式不对返回 null</summary>
        public static string Expected(Dictionary<string, object> release, string assetName)
        {
            if (release == null || !release.TryGetValue("assets", out var a) || !(a is object[] assets)) return null;
            foreach (var asset in assets.OfType<Dictionary<string, object>>())
            {
                if (!asset.TryGetValue("name", out var n) || n as string != assetName) continue;
                var digest = asset.TryGetValue("digest", out var d) ? d as string : null;
                if (digest == null || !digest.StartsWith("sha256:", StringComparison.OrdinalIgnoreCase)) return null;
                var hex = digest.Substring(7).Trim();
                return hex.Length == 64 && hex.All(Uri.IsHexDigit) ? hex.ToLowerInvariant() : null;
            }
            return null;
        }

        public static bool Matches(Stream file, string expected)
        {
            using (var sha = SHA256.Create())
                return string.Equals(BitConverter.ToString(sha.ComputeHash(file)).Replace("-", ""), expected, StringComparison.OrdinalIgnoreCase);
        }
    }
}
