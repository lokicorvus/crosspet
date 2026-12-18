using System;
using System.Linq;

namespace CrossPet
{
    /// <summary>版本号比较（macOS 的 isNewer 规则一样）。单独一个文件，测试能在 macOS 上跑</summary>
    static class VersionRule
    {
        /// <summary>卡册的弹包索引叫什么：测试版（版本带 - 后缀）看 cards-index-test.json，正式版看 cards-index.json。macOS 的 cardsIndexName 同样规则</summary>
        public static string CardsIndexName(string version) => (version ?? "").Contains("-") ? "cards-index-test.json" : "cards-index.json";

        public static bool Newer(string tag, string cur)
        {
            (int[] core, string[] pre) P(string v)
            {
                var parts = v.Trim().TrimStart('v', 'V').Split(new[] { '-' }, 2);
                return (parts[0].Split('.').Select(x => int.TryParse(x, out var n) ? n : 0).ToArray(),
                        parts.Length > 1 ? parts[1].Split('.') : new string[0]);
            }
            var a = P(tag); var b = P(cur);
            for (int i = 0; i < Math.Max(3, Math.Max(a.core.Length, b.core.Length)); i++)
            {
                var x = i < a.core.Length ? a.core[i] : 0; var y = i < b.core.Length ? b.core[i] : 0;
                if (x != y) return x > y;
            }
            if (a.pre.Length == 0 || b.pre.Length == 0) return a.pre.Length == 0 && b.pre.Length > 0;   // 正式版 > 同号测试版
            for (int i = 0; i < Math.Max(a.pre.Length, b.pre.Length); i++)
            {
                if (i >= a.pre.Length) return false;
                if (i >= b.pre.Length) return true;
                string x = a.pre[i], y = b.pre[i];
                if (x == y) continue;
                bool xn = int.TryParse(x, out var nx), yn = int.TryParse(y, out var ny);
                if (xn && yn) return nx > ny;
                if (xn) return false;   // 数字段比文字段小（semver 规则）
                if (yn) return true;
                return string.CompareOrdinal(x, y) > 0;
            }
            return false;
        }
    }
}
