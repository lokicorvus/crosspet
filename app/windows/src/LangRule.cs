using System;
using System.Linq;

namespace CrossPet
{
    /// <summary>跟随系统：中文用对应的简体 / 繁体（粤语没写简体的算繁体），日文用日文，别的语言都用英文，读不到就用简体。三个外壳同一套规则</summary>
    static class LangRule
    {
        public static string ForSystem(string tag)
        {
            var s = (tag ?? "").ToLowerInvariant().Replace('_', '-');
            bool Is(string p) => s.StartsWith(p, StringComparison.Ordinal);
            if (s == "" || Is("yue-hans")) return "zh-Hans";
            if (new[] { "zh-hant", "zh-tw", "zh-hk", "zh-mo", "yue" }.Any(Is)) return "zh-Hant";
            if (s == "ja" || Is("ja-")) return "ja";
            return s == "zh" || Is("zh-") ? "zh-Hans" : "en";
        }
    }
}
