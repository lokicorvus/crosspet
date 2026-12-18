// Windows 桌面运行 dotnet run --project tests/windows/WebWindowTests。
// 真实 WebView2 和三个实际窗口，使用空白本地页面，不启动正式桌宠、不读取接入或角色存档。
using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

namespace CrossPet
{
    static class WebWindowTests
    {
        [STAThread]
        static int Main()
        {
            var root = Path.Combine(Path.GetTempPath(), "CrossPet-test-" + Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(root);
            Environment.SetEnvironmentVariable("CROSSPET_DATA_DIR", root);
            Environment.SetEnvironmentVariable("CROSSPET_STATE_DIR", Path.Combine(root, "state"));
            var app = new Application { ShutdownMode = ShutdownMode.OnExplicitShutdown };
            app.Startup += async (_, __) =>
            {
                try
                {
                    await Verify(root);
                    app.Shutdown(0);
                }
                catch (Exception ex) { Console.Error.WriteLine(ex); app.Shutdown(1); }
            };
            int result = app.Run();
            // 退出后浏览器进程需要片刻才能放开用户数据目录。
            for (int i = 0; i < 30 && Directory.Exists(root); i++)
            {
                try { Directory.Delete(root, true); }
                catch (IOException) { System.Threading.Thread.Sleep(150); }
                catch (UnauthorizedAccessException) { System.Threading.Thread.Sleep(150); }
            }
            return result;
        }

        static async Task Verify(string root)
        {
            var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(root, "webview2"));
            var pet = new Pet(env);
            foreach (var page in new[] { "settings", "cards", "devconsole" })
            {
                foreach (bool immediate in new[] { false, true, false })
                {
                    if (page == "settings") new SettingsWindow(pet, env).Show();
                    if (page == "cards") new CardsWindow(pet, env, true).Show();
                    if (page == "devconsole") new DevConsole(pet, env).Show();
                    var w = Application.Current.Windows.Cast<Window>().Single(x => x.Content is WebView2);
                    var web = (WebView2)w.Content;
                    if (!immediate)
                    {
                        var timer = Stopwatch.StartNew();
                        while (web.CoreWebView2?.DocumentTitle != page)
                        {
                            if (timer.Elapsed.TotalSeconds > 20) throw new TimeoutException("加载失败 " + page);
                            await Task.Delay(50);
                        }
                    }
                    w.Close();
                    await Task.Delay(500);
                    // 持有控件的引用，确保不能靠偶然发生的 GC 过关。
                    try
                    {
                        if (web.CoreWebView2 != null) throw new Exception("关闭后仍持有页面 " + page);
                    }
                    catch (ObjectDisposedException) { }
                    Console.WriteLine("PASS {0} {1}", page, immediate ? "early" : "loaded");
                }
            }
        }
    }
}
