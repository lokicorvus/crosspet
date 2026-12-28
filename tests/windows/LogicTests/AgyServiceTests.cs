using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using CrossPet;

// 真的去连一个假的 Antigravity 服务（tests/fake_antigravity.py）：换端口、换协议都要能自己找到。和 macOS、Linux 测的是同一份
static class AgyServiceTests
{
    public static void Run(Action<string, bool> check, Func<string, object> json)
    {
        string Names(IEnumerable<AntigravityQuota.Route> rs) => string.Join(",", rs.Select(r => r.ToString()));
        check("连法顺序：文件里写的先试", Names(AntigravityQuota.Routes(null, 51880, 51881, new int[0])) == "https 51880,http 51881");
        check("连法顺序：记住的最先，不重复", Names(AntigravityQuota.Routes(new AntigravityQuota.Route("http", 7), null, 7, new int[0])) == "http 7");
        check("连法顺序：在听的端口两种协议都试", Names(AntigravityQuota.Routes(null, null, 8, new[] { 8, 9 })) == "http 8,https 8,https 9,http 9");

        var t = new DateTime(2026, 12, 19, 12, 0, 0);
        Dictionary<string, object> Kept(object at) => new Dictionary<string, object> { ["quota"] = new Dictionary<string, object> { ["text"] = "本周 剩余 5%" }, ["at"] = at };
        var u = new DateTimeOffset(DateTime.SpecifyKind(t, DateTimeKind.Utc)).ToUnixTimeSeconds(); var tu = DateTime.SpecifyKind(t, DateTimeKind.Utc);
        check("上次的额度：7 天内的能用，时间对得上", AntigravityQuota.Saved(Kept(u - 86400), tu)?.at == tu.AddDays(-1) && AntigravityQuota.Saved(Kept((int)(u - 6 * 86400)), tu) != null);
        check("上次的额度：太旧的、将来的、坏的不用", AntigravityQuota.Saved(Kept(u - 8 * 86400), tu) == null && AntigravityQuota.Saved(Kept(u + 3600), tu) == null
            && AntigravityQuota.Saved(null, tu) == null && AntigravityQuota.Saved(Kept("x"), tu) == null && AntigravityQuota.Saved(new Dictionary<string, object> { ["at"] = u }, tu) == null);
        check("读不到：满一分钟才说", !AntigravityQuota.UnreadDue(null, t) && !AntigravityQuota.UnreadDue(t, t.AddSeconds(30)) && AntigravityQuota.UnreadDue(t, t.AddSeconds(60)));

        (Dictionary<string, object> q, AntigravityQuota.Route route, List<string> tried, bool looked, bool leaked) Ask(string mode, AntigravityQuota.Route cached = null)
        {
            var dir = Path.Combine(Path.GetTempPath(), "crosspet-agy-" + Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(dir);
            var script = Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "../../../../../fake_antigravity.py"));
            using (var p = Process.Start(new ProcessStartInfo("python3", $"\"{script}\" {mode} \"{dir}\"") { RedirectStandardInput = true, RedirectStandardOutput = true, UseShellExecute = false }))
                try
                {
                    var info = (Dictionary<string, object>)json(p.StandardOutput.ReadLine());
                    var ports = ((object[])info["ports"]).Cast<int>().ToList();
                    var hub = AntigravityQuota.PickHub(new[] { (json(File.ReadAllText(Path.Combine(dir, "hub_1.json"))), DateTime.Now) }, _ => true);
                    var looked = false;
                    var r = AntigravityQuota.Ask(hub, cached, _ => { looked = true; return ports; }, json).GetAwaiter().GetResult();
                    return (r.quota, r.route, r.tried, looked, File.Exists(Path.Combine(dir, "leaked")));
                }
                finally { p.StandardInput.Close(); p.WaitForExit(); Directory.Delete(dir, true); }
        }
        bool Gemini(Dictionary<string, object> q) => q != null && ((string)q["text"]).StartsWith("Gemini");
        var a = Ask("http");
        check("连接：2.42 只开 HTTP 也问得到，一次就中", Gemini(a.q) && a.route.Scheme == "http" && a.tried.Count == 0 && !a.looked);
        a = Ask("https");
        check("连接：旧版自签名 HTTPS 照旧", Gemini(a.q) && a.route.Scheme == "https" && a.tried.Count == 0);
        a = Ask("moved");
        check("连接：文件里的端口不对，查它实际在听的端口", Gemini(a.q) && a.looked);
        a = Ask("nofields");
        check("连接：文件里没写端口也找得到", Gemini(a.q) && a.looked);
        a = Ask("http", new AntigravityQuota.Route("https", 1));
        check("连接：记住的连法失效了就重新找", Gemini(a.q) && a.tried.Count == 1);
        a = Ask("denied");
        check("连接：都不行时写清楚每种连法的结果", a.q == null && a.tried.Any(x => x.Contains("HTTP 401")) && !string.Join("", a.tried).Contains("tok-fake"));
        a = Ask("redirect");
        check("连接：不跟着跳转走，令牌不会被带到别处", a.q == null && !a.leaked && a.tried.Any(x => x.Contains("HTTP 302")));
    }
}
