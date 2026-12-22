// 单独的 WebView2 环境和本地空白页。复用实际的关联、导航、鼠标计时与配置保存代码。
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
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

        // 真实 WebView2 和虚拟域名，测试进程的 Store.Data 已指向临时目录。
        static async Task VerifyPluginLoad(CoreWebView2 core)
        {
            async Task WaitFor(string predicate)
            {
                var timeout = Stopwatch.StartNew();
                while (await core.ExecuteScriptAsync(predicate) != "true")
                {
                    if (timeout.Elapsed.TotalSeconds > 10) throw new TimeoutException("插件未就绪：" + predicate);
                    await Task.Delay(50);
                }
            }

            await core.ExecuteScriptAsync("const script=document.createElement('script'); script.src='plugins.js'; document.body.append(script); void 0");
            await WaitFor("!!window.CrossPetPlugins");
            await core.ExecuteScriptAsync("window.stops=0;window.runtime=CrossPetPlugins.create({});window.CrossPet=runtime.api");
            var folder = Path.Combine(Store.Plugins, "demo");
            Directory.CreateDirectory(folder);
            var path = Path.Combine(folder, "plugin.js");
            var stamp = DateTime.UtcNow;
            for (int i = 1; i <= 2; i++)
            {
                File.WriteAllText(path, "CrossPet.register({apiVersion:1,activate(){window.revision=" + i + ";return ()=>window.stops++}})");
                File.SetLastWriteTimeUtc(path, stamp.AddSeconds(i * 3));
                await core.ExecuteScriptAsync("runtime.sync(" + Store.Json.Serialize(Store.PluginList()) + ")");
                await WaitFor($"window.revision==={i} && window.stops==={i-1}");
            }
            File.Delete(path);
            await core.ExecuteScriptAsync("runtime.sync(" + Store.Json.Serialize(Store.PluginList()) + ")");
            await WaitFor("window.stops===2 && runtime.diagnose().loaded.length===0");
            Console.WriteLine("PASS WebView2 local plugins: load, equal-size rewrite and unload");
        }

        async Task VerifyPluginPanel(CoreWebView2 main)
        {
            await main.ExecuteScriptAsync("window.pluginUIMessage = m => window.lastPanelMessage = m");
            var json = Store.Json.Serialize(new { op="open", token="test", title="Test",
                view=new { revision=1, lang="en", blocks=new[] { new { type="button", id="add", label="Add" } } } });
            var message = (Dictionary<string, object>)Store.Json.DeserializeObject(json);
            HandlePluginUI(message);
            HandlePluginUI(new Dictionary<string, object> { ["op"]="focus", ["token"]="test" });
            if (pluginWindows.Count != 1) throw new Exception("重复创建插件面板");
            var panel = pluginWindows["test"];
            var wait = Stopwatch.StartNew();
            while (!panel.Ready || await panel.Web.CoreWebView2.ExecuteScriptAsync("!!document.querySelector('[data-action=add]')") != "true")
            {
                if (wait.Elapsed.TotalSeconds > 15) throw new Exception("面板没有加载");
                await Task.Delay(50);
            }
            await panel.Web.CoreWebView2.ExecuteScriptAsync("document.querySelector('[data-action=add]').click()");
            while (await main.ExecuteScriptAsync("window.lastPanelMessage?.body?.action==='add'") != "true")
            {
                if (wait.Elapsed.TotalSeconds > 20) throw new Exception("面板回调未送达");
                await Task.Delay(50);
            }
            ResetPluginPanels();
            if (pluginWindows.Count != 0) throw new Exception("面板没有关闭");
            Console.WriteLine("PASS declarative panel: open, reuse, action and close");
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
                if (!CardSounds || Store.Flag("taskSound") || Store.Flag("askSound")) throw new Exception("声音默认值");
                Store.Settings["cardSounds"] = false;
                CardSound("ssr");
                if (lastSoundSetting != null) throw new Exception("静音时不应播放");
                Store.Settings.Remove("cardSounds");
                CardSound("../file");
                CardSound("done");
                CardSound("ask", preview: true);
                if (lastSoundSetting != null) throw new Exception("卡册发来了未知音效");
                Console.WriteLine("PASS disabled and unknown card sounds");
                var main = NewHost();
                web = main.Web;
                await web.EnsureCoreWebView2Async(env);
                var core = web.CoreWebView2;
                Map(core);
                core.Navigate(Store.PageUrl("index.html"));
                await WaitForPage(core);
                ready = true;
                await VerifyPluginLoad(core);
                await VerifyPluginPanel(core);
                await checkWindows();

                // 用实际的设置窗口验证预览开关。主桌宠只载入本地空白页。
                Host = main;
                hwnd = main.Handle;
                Store.Settings["layer"] = "normal";
                Store.Settings["hideFullscreen"] = false;
                OpenSettings();
                if (!PreviewingSettings || !Host.Topmost) throw new Exception("设置打开后桌宠未浮起");
                var dialog = System.Windows.Application.Current.Windows.Cast<System.Windows.Window>().Single(w => w.IsVisible);
                dialog.WindowState = System.Windows.WindowState.Minimized;
                if (PreviewingSettings || Host.Topmost) throw new Exception("最小化后未恢复");
                dialog.WindowState = System.Windows.WindowState.Normal;
                if (!Host.Topmost) throw new Exception("还原后没有预览");
                SetAgentStandby(true);
                if (concealed) throw new Exception("待命挡住了设置预览");
                dialog.Close();
                if (!concealed || settings != null) throw new Exception("关闭后未恢复待命");
                SetAgentStandby(false);
                SetUserHidden(true);
                OpenSettings();
                if (!concealed) throw new Exception("预览取消了手动隐藏");
                System.Windows.Application.Current.Windows.Cast<System.Windows.Window>().Single(w => w.IsVisible).Close();
                SetUserHidden(false);
                ApplyLayer();
                if (Host.Topmost || LayerMode != "normal") throw new Exception("预览改写了原层级");
                Store.Settings.Remove("layer");
                Store.Settings.Remove("hideFullscreen");
                await Task.Delay(420);
                Console.WriteLine("PASS settings preview, minimize, standby and manual hide");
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
