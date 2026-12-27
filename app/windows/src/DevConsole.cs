using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Windows;
using System.Windows.Controls;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

namespace CrossPet
{
    /// <summary>设置窗口默认开到内容基本放得下的高度，屏幕矮就缩到放得下。和 macOS 的 fitHeight 一致</summary>
    static class WindowSize
    {
        public static double FitHeight(double h) => Math.Min(h, SystemParameters.WorkArea.Height - 40);
    }

    // WPF 关闭窗口后 WebView2 仍可能持有渲染进程。三个独立页面共用这套打开、关闭逻辑，
    // 只释放自己的控件，主桌宠与其他窗口共用的环境继续用。
    static class WebWindow
    {
        public static void Attach(Window window, WebView2 web, CoreWebView2Environment env,
            string page, Action<string> receive, Action closed, Action loaded = null)
        {
            bool stopped = false;
            window.Closed += (_, __) =>
            {
                stopped = true;
                // 关闭有可能是页面回调引起的，等回调返回后再在界面线程释放。
                window.Dispatcher.BeginInvoke(new Action(() =>
                {
                    try { web.Dispose(); }
                    catch (Exception e) { Store.Log($"释放 {page} 失败: " + e.Message); }
                }));
                closed();
            };
            window.Loaded += async (_, __) =>
            {
                try
                {
                    await web.EnsureCoreWebView2Async(env);
                    if (stopped) return;
                    var core = web.CoreWebView2;
                    Pet.Map(core);
                    core.Settings.AreDefaultContextMenusEnabled = false;
                    core.WebMessageReceived += (_, e) => { if (!stopped) receive(e.WebMessageAsJson); };
                    if (loaded != null) core.NavigationCompleted += (_, ___) => { if (!stopped) loaded(); };
                    core.Navigate(Store.PageUrl(page));
                }
                catch (Exception e)
                {
                    if (stopped) return;   // 初始化没结束就被关掉了
                    Store.Log($"打开 {page} 失败: " + e.Message);
                    window.Close();
                }
            };
        }
    }

    /// <summary>
    /// 开发者控制台（Shift + 右键打开）：加载和 macOS 共用的 app/web/devconsole.html，
    /// 页面通过 chrome.webview.postMessage 发命令，这里转给桌宠页面执行，和 macOS 版 handleDev 一样。
    /// </summary>
    sealed class DevConsole
    {
        readonly Pet pet;
        readonly Window window;
        readonly WebView2 web;
        public event Action Closed;

        public DevConsole(Pet pet, CoreWebView2Environment env)
        {
            this.pet = pet;
            web = new WebView2();
            window = new Window { Title = "CrossPet 开发者控制台", Width = 1060, Height = 760, Content = web, WindowStartupLocation = WindowStartupLocation.CenterScreen };
            WebWindow.Attach(window, web, env, "devconsole.html", Handle, () => Closed?.Invoke(), () =>
            {
                var info = Store.Json.Serialize(new Dictionary<string, object> { ["version"] = Store.Version + " Windows", ["feedbackPath"] = Store.Feedback });
                Js($"setAppInfo({info})");
                Boot();
            });
        }

        public void Show() { window.Show(); window.Activate(); }
        public void Js(string code) { try { web.CoreWebView2?.ExecuteScriptAsync(code); } catch { } }
        public void Boot() => Js($"boot({pet.ManifestJson})");

        async void Handle(string json)
        {
            if (!(Store.Json.DeserializeObject(json) is Dictionary<string, object> msg) || !(msg.TryGetValue("cmd", out var c) && c is string cmd)) return;
            switch (cmd)
            {
                case "pet":     // 在桌宠页面里执行一段代码（控制台自己的本地页面发来的）
                    if (msg.TryGetValue("code", out var code) && code is string s) pet.Js(s);
                    break;
                case "status":  // ExecuteScriptAsync 返回的是 JSON 编码后的结果：JSON.stringify 的字符串再套一层引号
                    var raw = await pet.Eval("JSON.stringify(devStatus())");
                    if (raw != "null") Js($"onPetStatus(JSON.parse({raw}))");
                    break;
                case "pause":
                    pet.Paused = msg.TryGetValue("on", out var on) && on is bool b && b;
                    break;
                case "save":
                    var text = msg.TryGetValue("text", out var t) ? t as string ?? "" : "";
                    File.WriteAllText(Store.Feedback, text);
                    try { Clipboard.SetText(text); } catch { }
                    Js($"onSaved({Pet.Q(Store.Feedback)})");
                    break;
                case "reveal":
                    if (File.Exists(Store.Feedback)) Process.Start("explorer.exe", $"/select,\"{Store.Feedback}\"");
                    break;
                case "reload":
                    pet.Reload();
                    break;
            }
        }
    }

    /// <summary>
    /// 设置窗口（右键「设置…」）：加载和 macOS 共用的 app/web/settings.html，
    /// 页面通过 chrome.webview.postMessage 发 {cmd, ...}，Pet.HandleSettings 改完设置后用 Push 把最新状态推回页面
    /// </summary>
    sealed class SettingsWindow
    {
        readonly Pet pet;
        readonly Window window;
        readonly WebView2 web;
        public event Action Closed;

        public bool Previewing => window.IsVisible && window.WindowState != WindowState.Minimized;
        public event Action PreviewChanged;

        // WebView2 消息回调返回之后再显示模态窗口，避免重入。
        public string ChooseExecutable()
        {
            var dialog = new Microsoft.Win32.OpenFileDialog
            {
                Title = Lang.T("选择桌面应用"), Filter = "Windows (*.exe)|*.exe",
                CheckFileExists = true, Multiselect = false, RestoreDirectory = true
            };
            return window.IsVisible && dialog.ShowDialog(window) == true ? dialog.FileName : null;
        }

        /// <summary>存档：选一个 .json / 选导出到哪；取消了是 null</summary>
        public string ChooseSave()
        {
            var dialog = new Microsoft.Win32.OpenFileDialog { Title = Lang.T("导入…"), Filter = "JSON (*.json)|*.json", CheckFileExists = true, RestoreDirectory = true };
            return window.IsVisible && dialog.ShowDialog(window) == true ? dialog.FileName : null;
        }
        public string ChooseSaveTarget(string name)
        {
            var dialog = new Microsoft.Win32.SaveFileDialog { Title = Lang.T("导出…"), Filter = "JSON (*.json)|*.json", FileName = name, DefaultExt = ".json", RestoreDirectory = true };
            return window.IsVisible && dialog.ShowDialog(window) == true ? dialog.FileName : null;
        }

        /// <summary>选一个文件夹；取消了是 null</summary>
        public string ChooseFolder(string at, string title = "选择卡图放在哪里")
        {
            if (!window.IsVisible) return null;
            using (var dialog = new System.Windows.Forms.FolderBrowserDialog { Description = Lang.T(title), ShowNewFolderButton = true, SelectedPath = System.IO.Directory.Exists(at) ? at : "" })
                return dialog.ShowDialog(new Owner { Handle = new System.Windows.Interop.WindowInteropHelper(window).Handle }) == System.Windows.Forms.DialogResult.OK ? dialog.SelectedPath : null;
        }
        sealed class Owner : System.Windows.Forms.IWin32Window { public IntPtr Handle { get; set; } }

        public SettingsWindow(Pet pet, CoreWebView2Environment env)
        {
            this.pet = pet;
            web = new WebView2();
            window = new Window { Title = Lang.T("CrossPet 设置"), Width = 560, Height = WindowSize.FitHeight(780), MinWidth = 420, Content = web, WindowStartupLocation = WindowStartupLocation.CenterScreen };
            window.StateChanged += (_, __) => PreviewChanged?.Invoke();
            WebWindow.Attach(window, web, env, "settings.html", json =>
            {
                if (Store.Json.DeserializeObject(json) is Dictionary<string, object> msg)
                    try { pet.HandleSettings(msg); } catch (Exception ex) { Store.Log("设置出错: " + ex); }
            }, () => Closed?.Invoke(), () =>
            {
                loaded = true;
                if (pendingTab != null) { var t = pendingTab; pendingTab = null; ShowTab(t); }
            });
        }

        bool loaded; string pendingTab;
        /// <summary>切到某个标签页（「新功能」卡片的「去看看」）；页面还没加载完就等加载完再切</summary>
        public void ShowTab(string tab)
        {
            if (!loaded || web.CoreWebView2 == null) { pendingTab = tab; return; }
            try { web.CoreWebView2.ExecuteScriptAsync($"showTab({Store.Json.Serialize(tab)})"); } catch { }
        }

        public void Show()
        {
            if (window.WindowState == WindowState.Minimized) window.WindowState = WindowState.Normal;
            window.Show();
            window.Activate();
        }
        /// <summary>在页面里执行一段代码（反馈页的 setFacts / onSent）</summary>
        public void Run(string code) { try { web.CoreWebView2?.ExecuteScriptAsync(code); } catch { } }
        public void Push()
        {
            try { window.Title = Lang.T("CrossPet 设置"); web.CoreWebView2?.ExecuteScriptAsync($"setState({Store.Json.Serialize(pet.SettingsState())})"); } catch { }
        }
    }
}
