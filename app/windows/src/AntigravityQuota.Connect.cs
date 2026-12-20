using System;
using System.Collections.Generic;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Threading.Tasks;

namespace CrossPet
{
    // 怎么连 Antigravity 的本机服务（不依赖 Windows，tests/windows/LogicTests 会真的去连一个假服务）。
    // 三端同一套规则：macOS 在 App+Quota.swift 的 askAgy，Linux 在 quota.py 的 ask_service。
    // 这是 Antigravity 内部用的接口，端口和协议说换就换（2.42 起从 HTTPS 换成了 HTTP）。所以不认死一种：
    // 上次通的 → 文件里写的 → 它实际在听的端口，两种协议都试；哪个通就记住哪个，失效了重新找。
    static partial class AntigravityQuota
    {
        /// <summary>Antigravity 的本机服务。端口 null = 文件里没写、或者写的 0（没开）；Token 空 = 进程在，但找不到令牌</summary>
        public sealed class Service
        {
            public int Pid; public string Token; public int? Https, Http; public string Version = "", From = "daemon 文件";
            public string Note => Token.Length == 0 ? "找到服务进程，但 daemon\\hub_*.json 和启动参数里都没有令牌"
                : $"找到服务进程（令牌来自{From}{(Version.Length == 0 ? "" : "，Antigravity " + Version)}）";
        }

        /// <summary>连它的一种办法</summary>
        public sealed class Route
        {
            public readonly string Scheme; public readonly int Port;
            public Route(string scheme, int port) { Scheme = scheme; Port = port; }
            public override string ToString() => $"{Scheme} {Port}";
        }

        public static List<Route> Routes(Route cached, int? https, int? http, IEnumerable<int> listening)
        {
            var all = new List<Route>();
            if (cached != null) all.Add(cached);
            if (https != null) all.Add(new Route("https", https.Value));
            if (http != null) all.Add(new Route("http", http.Value));
            foreach (var p in listening) { all.Add(new Route("https", p)); all.Add(new Route("http", p)); }
            return all.GroupBy(r => r.ToString()).Select(g => g.First()).ToList();
        }

        static readonly HttpClient local = new HttpClient(new HttpClientHandler
        {
            // 只信任本机 127.0.0.1 的自签名证书（它的 HTTPS 是自签名的）
            ServerCertificateCustomValidationCallback = (req, cert, chain, errors) => req.RequestUri.Host == "127.0.0.1",
            UseProxy = false,            // 不走系统代理：有的代理软件连 127.0.0.1 也接管，HTTP 会把令牌交给它
            AllowAutoRedirect = false,   // 不跟着跳转走，令牌不会被带到别处
        }) { Timeout = TimeSpan.FromSeconds(5) };

        /// <summary>返回（额度，通的那种连法，没通的各是什么结果）。结果里不带令牌，反馈「额度不对」时给人看</summary>
        public static async Task<(Dictionary<string, object> quota, Route route, List<string> tried)> Ask(
            Service s, Route cached, Func<int, List<int>> listening, Func<string, object> json)
        {
            var tried = new List<string>();
            if (s.Token.Length == 0) return (null, null, tried);
            var first = Routes(cached, s.Https, s.Http, new int[0]);
            foreach (var r in first)
            {
                var q = await AskRoute(r, s.Token, json, tried).ConfigureAwait(false);
                if (q != null) return (q, r, tried);
            }
            var done = new HashSet<string>(first.Select(r => r.ToString()));
            foreach (var r in Routes(null, null, null, listening(s.Pid)).Where(r => !done.Contains(r.ToString())))
            {
                var q = await AskRoute(r, s.Token, json, tried).ConfigureAwait(false);
                if (q != null) return (q, r, tried);
            }
            return (null, null, tried);
        }

        // 一种连法：先问「额度汇总」（和 Antigravity 的「View Usage」同一份数据，刚对话完就更新），旧版没有这个接口时退回「用户状态」
        // （里面的额度是缓存，会慢几分钟；2026-10-14 实测 View Usage 已经 98%，用户状态里还是 100%）
        static async Task<Dictionary<string, object>> AskRoute(Route r, string token, Func<string, object> json, List<string> tried)
        {
            string why = null;
            foreach (var method in new[] { "RetrieveUserQuotaSummary", "GetUserStatus" })
            {
                HttpStatusCode code; string body;
                try
                {
                    using (var req = new HttpRequestMessage(HttpMethod.Post, $"{r.Scheme}://127.0.0.1:{r.Port}/exa.language_server_pb.LanguageServerService/{method}")
                    {
                        Content = new StringContent("{\"metadata\":{\"ideName\":\"antigravity\",\"extensionName\":\"antigravity\",\"locale\":\"en\"}}", Encoding.UTF8, "application/json"),
                    })
                    {
                        req.Headers.Add("X-Codeium-Csrf-Token", token);
                        using (var res = await local.SendAsync(req).ConfigureAwait(false))
                        {
                            code = res.StatusCode;
                            body = await res.Content.ReadAsStringAsync().ConfigureAwait(false);
                        }
                    }
                }
                catch { why = why ?? "连不上"; break; }   // 连都连不上，换接口也没用
                if (code == HttpStatusCode.OK)
                {
                    try { var q = Parse(json(body)); if (q != null) return q; } catch { }
                    why = why ?? "回复里没有额度";
                }
                else why = why ?? $"HTTP {(int)code}";
            }
            tried.Add($"{r} {why}");
            return null;
        }

        /// <summary>服务开着却一直读不到：满一分钟才说（它刚启动时本来就要等几秒）。定时约 60 秒查一次，留 5 秒余量，免得差一点又等一轮</summary>
        public static bool UnreadDue(DateTime? since, DateTime now) => since != null && (now - since.Value).TotalSeconds >= 55;
    }
}
