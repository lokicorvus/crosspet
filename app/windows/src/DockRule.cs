using System.Collections;
using System.Linq;

namespace CrossPet
{
    /// <summary>主桌宠贴边时，哪些状态算「她的活」（算的才让她跑出来）。和 macOS 版 App.dockCounts 一致</summary>
    static class DockRule
    {
        /// <summary>只有一只时谁干活都跑出来；多桌宠时别的 AI 有自己那只，她只看自己的、没有对应角色的模型（current，由她演）、
        /// 她代演的（character.json 的 reactTo，见 web/stand-in.js）。
        /// 1.4.1 用户反馈：GPT、Claude 干活，贴着边的 DeepSeek 也跑出来站着</summary>
        public static bool Counts(string id, string current, bool multi, object reactTo)
        {
            if (!multi || id == current || id == "current") return true;
            if (reactTo is string s) return s == "*" || s == id;
            return reactTo is IEnumerable list && list.OfType<string>().Contains(id);
        }

        /// <summary>贴边互动 / 关系升级临时探出是否在有效期内</summary>
        public static bool HoldActive(bool enabled, System.DateTime holdUntil, System.DateTime now) => enabled && now < holdUntil;
        public static int ClampHoldMs(int ms) => System.Math.Max(1000, System.Math.Min(120000, ms));
    }
}
