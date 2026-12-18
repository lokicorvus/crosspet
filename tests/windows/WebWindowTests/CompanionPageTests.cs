// 单独的 WebView2 环境和本地空白页。复用实际的关联、导航、鼠标计时与配置保存代码。
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.Web.WebView2.Core;

namespace CrossPet
{
    sealed partial class Pet
    {
        static async Task WaitForPage(CoreWebView2 core)
        {
            var timeout = Stopwatch.StartNew();
            while (core.DocumentTitle != "companion-ready")
            {
                if (timeout.Elapsed.TotalSeconds > 15) throw new TimeoutException("新桌宠没有加载本地页");
                await Task.Delay(50);
            }
        }

        public async Task VerifyCompanions(Func<Task> checkWindows)
        {
            var hosts = new List<DirectHost>();
            DirectHost NewHost()
            {
                var h = new DirectHost(true);
                hosts.Add(h);
                h.Show();
                return h;
            }

            try
            {
                var main = NewHost();
                web = main.Web;
                await web.EnsureCoreWebView2Async(env);
                var core = web.CoreWebView2;
                Map(core);
                core.Navigate(Store.PageUrl("index.html"));
                await WaitForPage(core);
                ready = true;
                await checkWindows();
                var children = new List<Task>();
                await CheckChild(NewHost(), 1, null);
                var first = hosts[1].Web.CoreWebView2;
                for (int i = 2; i <= 9; ++i) children.Add(CheckChild(NewHost(), i, first));
                await Task.WhenAll(children);
                if (opening.Count != 0 || await Eval("typeof window.testChild") != Q("undefined"))
                    throw new Exception("窗口关联未清理或覆盖主页面");
                int count = env.GetProcessInfos().Count(p => p.Kind == CoreWebView2ProcessKind.Renderer);
                Console.WriteLine("PASS 10 independent pages, renderer count " + count);
                for (int i = 1; i < hosts.Count; ++i)
                {
                    var target = hosts[i].Web.CoreWebView2;
                    if (await target.ExecuteScriptAsync("window.testChild") != i.ToString())
                        throw new Exception("页面串台");
                }

                // 已撤销的请求和无关弹窗不得复用别人的页面。
                var cancelled = NewHost();
                await cancelled.Web.EnsureCoreWebView2Async(env);
                await OpenCompanionPage(cancelled.Web.CoreWebView2, () => true, first);
                await first.ExecuteScriptAsync("void window.open('https://crosspet.app/unknown.html','_blank')");
                if (opening.Count != 0 || cancelled.Web.CoreWebView2.DocumentTitle == "companion-ready")
                    throw new Exception("过期窗口仍在加载");
                // 发起页先离开时，其他窗口应仍可用，新窗口也应能独立打开。
                hosts[1].Close();
                hosts[1].Dispose();
                var next = hosts[2].Web.CoreWebView2;
                if (await next.ExecuteScriptAsync("window.testChild") != "2") throw new Exception("发起页面关闭后影响了其他桌宠");
                await CheckChild(NewHost(), 10, next);
                await CheckChild(NewHost(), 99, first);
                if (!separatePages) throw new Exception("关联失败后未回到独立加载");
                Console.WriteLine("PASS cancelled request and independent fallback");

                int polls = 0;
                main.WatchPointer(() => polls++, () => {});
                await Task.Delay(600);
                if (polls == 0) throw new Exception("可见时未测量指针");
                main.ForcePassThrough = true;
                int paused = polls;
                await Task.Delay(600);
                if (polls != paused) throw new Exception("隐藏后仍在检测");
                main.ForcePassThrough = false;
                await Task.Delay(600);
                if (polls <= paused) throw new Exception("恢复后未检测");
                Console.WriteLine("PASS pointer pause and resume");
            }
            finally { foreach (var h in hosts) { h.Close(); h.Dispose(); } }
        }

        async Task CheckChild(DirectHost h, int id, CoreWebView2 opener)
        {
            await h.Web.EnsureCoreWebView2Async(env);
            var core = h.Web.CoreWebView2;
            await OpenCompanionPage(core, () => h.IsDisposed, opener);
            await WaitForPage(core);
            await core.ExecuteScriptAsync("window.opener=null;window.testChild=" + id);
        }
    }
}
