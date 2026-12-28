using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Text;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Threading;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;
using Microsoft.Win32;
using Forms = System.Windows.Forms;

namespace CrossPet
{
    sealed partial class Pet
    {
        // ---------------- 能点到的区域 ----------------
        string lastHitRects;
        async Task UpdateHitRects()
        {
            if (Host == null || !ready || Host.ForcePassThrough || (Forms.Control.MouseButtons & Forms.MouseButtons.Left) != 0) return;
            var json = await Eval("hitRects()");
            if (!ready || Host.ForcePassThrough || json == lastHitRects || json == "null") return;
            lastHitRects = json;
            if (!(Store.Json.DeserializeObject(Store.Json.Deserialize<string>(json)) is object[] list)) return;
            var zoom = (double)Host.Width / pageW;   // 网页像素 → 窗口里的物理像素（画布可能因为文字大小比 260 宽）
            Host.SetHitRects(list.OfType<object[]>().Where(r => r.Length == 4).Select(r => new System.Drawing.Rectangle(
                (int)Math.Floor(Convert.ToDouble(r[0]) * zoom), (int)Math.Floor(Convert.ToDouble(r[1]) * zoom),
                (int)Math.Ceiling(Convert.ToDouble(r[2]) * zoom), (int)Math.Ceiling(Convert.ToDouble(r[3]) * zoom))));
        }

        // ---------------- 鼠标：单击摸头、拖动换位置、右键菜单（网页交来，见 index.html 的 setPointerBridge） ----------------
        bool HandlePointer(Dictionary<string, object> m)
        {
            if (!(m.TryGetValue("pointer", out var pv) && pv is string pointer)) return false;
            Host.NotePointer(pointer);
            CloseNotebook();   // 在她身上按下（拖、点、右键）：小本子先收起（同 macOS 点面板外面）
            // 拖窗口要进系统的移动循环（松手才返回）、菜单要等弹出：都排到网页控件的回调返回之后
            if (Host.HandleAppClick(pointer, current, m.TryGetValue("onPet", out var onPet) && true.Equals(onPet),
                () => ActivateDesktopApp(current, m.TryGetValue("client", out var client) ? client as string : null, Js))) return true;
            if (pointer == "drag") ui.BeginInvoke(new Action(Drag));
            // 点的位置是网页坐标（CSS 像素）：网页要知道是不是点在「新功能」卡片的按钮上
            else if (pointer == "click") Js($"handleClick('pat', {Num(Convert.ToDouble(m["x"]))}, {Num(Convert.ToDouble(m["y"]))})");
            // 按住 Shift 右键才出现「开发者控制台」（macOS 版是 ⌥）
            else if (pointer == "menu") { var shift = m.TryGetValue("shift", out var sv) && sv is bool b && b; ui.BeginInvoke(new Action(() => ShowMenu(shift))); }
            return true;
        }

        readonly HashSet<string> pendingDesktopApps = new HashSet<string>();
        static DateTime lastDeepSeekWebLaunch = DateTime.MinValue;
        const double DeepSeekWebLaunchCooldownSeconds = 15.0;

        internal async void ActivateDesktopApp(string character, string client, Action<string> notify)
        {
            var key = character + "@" + client;
            if (!pendingDesktopApps.Add(key)) return;
            try
            {
                // 给她选过应用（设置「打开哪个应用」）：一律开那个，删了也不改开别的
                var chosen = AppTarget(character);
                if (chosen != null)
                {
                    if (chosen.TryGetValue("path", out var file))
                    {
                        var path = file as string;
                        if (!DesktopApps.LocalExecutable(path) || !File.Exists(path))
                        {
                            notify("say('没找到对应的桌面应用')");
                            return;
                        }
                        var exact = Native.FindDesktopWindow(null, path);
                        if (exact != IntPtr.Zero)
                        {
                            if (!Native.FocusDesktopWindow(exact)) notify("say('找到了窗口，但没能切到前台')");
                        }
                        else Process.Start(new ProcessStartInfo(path) { UseShellExecute = false, WorkingDirectory = Path.GetDirectoryName(path) });
                        return;
                    }
                    var chosenExes = new List<string> { chosen.TryGetValue("exe", out var ce) ? ce as string ?? "" : "" }.Where(x => x != "").ToList();
                    var chosenWindow = chosenExes.Count > 0 ? Native.FindDesktopWindow(chosenExes) : IntPtr.Zero;
                    string chosenAppId = null;
                    if (chosenWindow == IntPtr.Zero)
                    {
                        var chosenId = chosen["id"] as string;
                        chosenAppId = await Task.Run(() => InstalledApps().Any(x => (string)x["id"] == chosenId) ? chosenId : null);
                        if (chosenExes.Count > 0) chosenWindow = Native.FindDesktopWindow(chosenExes);
                    }
                    if (chosenWindow != IntPtr.Zero)
                    {
                        if (!Native.FocusDesktopWindow(chosenWindow)) notify("say('找到了窗口，但没能切到前台')");
                    }
                    else if (chosenAppId != null)
                    {
                        Process.Start(new ProcessStartInfo(@"shell:AppsFolder\" + chosenAppId) { UseShellExecute = true });
                    }
                    else notify("say('没找到对应的桌面应用')");
                    return;
                }
                var candidates = DesktopApps.Candidates(character, client, CachedAppMap());
                var window = candidates.Count > 0 ? Native.FindDesktopWindow(candidates) : IntPtr.Zero;
                if (window != IntPtr.Zero)
                {
                    if (!Native.FocusDesktopWindow(window)) notify("say('找到了窗口，但没能切到前台')");
                    return;
                }
                async Task<bool> TryActivateDeepSeekWebAsync()
                {
                    var webInst = ActiveDeepSeekWeb();
                    if (!webInst.HasValue) return false;
                    var matchTitle = webInst.Value.MatchTitle;
                    // 1. 快速路径：已是某浏览器窗口当前激活标签页（含 PWA 与 Edge 多标签标题），直接置前
                    var browserWin = Native.FindBrowserWindowByTitle(WebApps.DefaultBrowsers, matchTitle);
                    if (browserWin != IntPtr.Zero)
                    {
                        if (!Native.FocusDesktopWindow(browserWin)) notify("say('找到了窗口，但没能切到前台')");
                        return true;
                    }
                    // 2. 后台标签页路径：通过 UIA 定位并切换到已有 DeepSeek Harness 标签页，不新建空白对话页
                    var tabWin = await Task.Run(() => Native.ActivateBrowserTabByTitle(WebApps.DefaultBrowsers, matchTitle));
                    if (tabWin != IntPtr.Zero)
                    {
                        if (!Native.FocusDesktopWindow(tabWin)) notify("say('找到了窗口，但没能切到前台')");
                        return true;
                    }
                    // 3. 兜底：浏览器里没有已打开的页面时，才打开 Web URL
                    var targetUrl = webInst.Value.LaunchUrl;
                    if (!string.IsNullOrEmpty(targetUrl))
                    {
                        Process.Start(new ProcessStartInfo(targetUrl) { UseShellExecute = true });
                        notify("say('网页打开了。要是让你认证，就用 dsh web 窗口里那条网址打开')");   // 那条网址带令牌，我们不存
                        return true;
                    }
                    return false;
                }
                var dsHostChar = HostCharacter("deepseek");
                var wantDsWeb = WebApps.ShouldActivateDeepSeekWeb(character, client, dsHostChar, candidates.Count > 0);
                if (wantDsWeb && await TryActivateDeepSeekWebAsync()) return;
                var allowDsWebFallback = wantDsWeb || (string.IsNullOrEmpty(client)
                    && string.Equals(character, dsHostChar, StringComparison.OrdinalIgnoreCase));
                string appId = null;
                string dsWebLauncherId = null;
                if (candidates.Count > 0 || allowDsWebFallback)
                {
                    var found = await Task.Run(() => FindInstalledApps(candidates, allowDsWebFallback));
                    appId = found.desktopAppId;
                    dsWebLauncherId = found.dsWebLauncherId;
                    if (candidates.Count > 0)
                    {
                        window = Native.FindDesktopWindow(candidates);
                        if (window != IntPtr.Zero)
                        {
                            if (!Native.FocusDesktopWindow(window)) notify("say('找到了窗口，但没能切到前台')");
                            return;
                        }
                    }
                    if (appId != null)
                    {
                        Process.Start(new ProcessStartInfo(@"shell:AppsFolder\" + appId) { UseShellExecute = true });
                        return;
                    }
                }
                if (allowDsWebFallback)
                {
                    // 扫描期间若 dsh web 刚完成启动，直接复用而不重复拉起（防止端口 EADDRINUSE）
                    if (await TryActivateDeepSeekWebAsync()) return;
                    if (dsWebLauncherId != null)
                    {
                        if ((DateTime.UtcNow - lastDeepSeekWebLaunch).TotalSeconds < DeepSeekWebLaunchCooldownSeconds)
                        {
                            notify("say('DeepSeek Harness Web 正在启动中，稍等一下…')");
                            return;
                        }
                        lastDeepSeekWebLaunch = DateTime.UtcNow;
                        Process.Start(new ProcessStartInfo(@"shell:AppsFolder\" + dsWebLauncherId) { UseShellExecute = true });
                        notify("say('正在启动 DeepSeek Harness Web…')");
                        return;
                    }
                    if (WebApps.HasWebRecord(Store.ReadJson(Path.Combine(Store.State, "deepseek-host.json"))))
                    {
                        notify("say('DeepSeek Harness Web 没在运行，先启动 dsh web')");
                        return;
                    }
                }
                notify("say('没找到对应的桌面应用')");
            }
            catch (Exception e)
            {
                Store.Log($"Double-click {character}: {e.Message}");
                notify("say('桌面应用没能打开')");
            }
            finally { pendingDesktopApps.Remove(key); }
        }

        // ---------------- 打开哪个应用（设置页，每个角色各记各的） ----------------

        /// <summary>{ 角色 id: { id: AppUserModelID, name, exe } }，没选过的不在里面</summary>
        static Dictionary<string, object> AppTargets => Store.Settings.TryGetValue("appTargets", out var v) && v is Dictionary<string, object> d ? d : new Dictionary<string, object>();
        static Dictionary<string, object> AppTarget(string character) =>
            character != null && AppTargets.TryGetValue(character, out var v) && v is Dictionary<string, object> d && d.TryGetValue("id", out var id) && id is string s && s != "" ? d : null;
        List<Dictionary<string, object>> offeredApps = new List<Dictionary<string, object>>();   // 最近一次交给设置页的程序列表

        /// <summary>这台电脑上装的程序（开始菜单里的，含商店应用），按名字排</summary>
        static List<Dictionary<string, object>> InstalledApps(bool aiOnly = false)
        {
            // 已经保存的旧绑定仍可以按原 id 启动，只有设置候选列表需要过滤。
            var mapped = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            if (aiOnly)
            {
                var map = Store.ReadJson(Store.AppMap) ?? Store.ReadJson(Path.Combine(Store.Install, "apps.json"));
                if (map != null) foreach (var kv in map)
                    if (kv.Value is string role && !string.IsNullOrWhiteSpace(role)) mapped.Add(kv.Key);
                var text = Store.ReadText(Path.Combine(Store.Install, "web", "ai-apps.txt")) ?? "";
                names.UnionWith(text.Split(new[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries));
            }
            var list = new List<Dictionary<string, object>>();
            var seen = new HashSet<string>();
            dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("Shell.Application", true));
            foreach (dynamic item in shell.NameSpace("shell:AppsFolder").Items())
            {
                try
                {
                    string id = item.ExtendedProperty("System.AppUserModel.ID") as string, name = (string)item.Name;
                    if (!DesktopApps.Listable(name, item.ExtendedProperty("System.Link.TargetParsingPath") as string,
                        item.ExtendedProperty("System.Link.Arguments") as string, id, out string exe)) continue;
                    if (aiOnly && !DesktopApps.IsAITarget(name, exe, mapped, names)) continue;
                    if (!seen.Add(id)) continue;
                    list.Add(new Dictionary<string, object> { ["id"] = id, ["name"] = name, ["exe"] = exe });
                }
                catch (System.Runtime.InteropServices.COMException) { }
            }
            return list.OrderBy(x => (string)x["name"], StringComparer.CurrentCultureIgnoreCase).ToList();
        }

        /// <summary>设置页要程序列表：后台扫，扫完交回去</summary>
        async void SendInstalledApps()
        {
            try
            {
                var apps = await Task.Run(() => InstalledApps(aiOnly: true));
                offeredApps = apps;
                settings?.Run($"setApps({Store.Json.Serialize(apps)}, true)");
            }
            catch (Exception e)
            {
                Store.Log("列出装了的程序失败: " + e.Message);
                offeredApps.Clear();
                settings?.Run("setApps([], true)");
            }
        }

        // 手动选择后只把名称、标识交给网页。网页无法指定程序路径或参数。
        static Dictionary<string, object> VisibleAppTargets() => AppTargets.ToDictionary(pair => pair.Key, pair =>
            pair.Value is Dictionary<string, object> target && target.ContainsKey("path")
                ? (object)target.Where(x => x.Key != "path").ToDictionary(x => x.Key, x => x.Value) : pair.Value);

        void PickApp(string character)
        {
            if (settings == null || !Characters().Any(c => c.id == character)) return;
            try
            {
                string path = settings.ChooseExecutable();
                if (path == null) return;
                if (!DesktopApps.LocalExecutable(path) || !File.Exists(path)) { settings?.Run("appPickFailed()"); return; }
                var all = new Dictionary<string, object>(AppTargets);
                all[character] = new Dictionary<string, object>
                {
                    ["id"] = "local:" + Guid.NewGuid().ToString("N"), ["name"] = Path.GetFileNameWithoutExtension(path),
                    ["path"] = path, ["manual"] = true
                };
                Store.Settings["appTargets"] = all;
                Store.SaveSettings();
                PushSettings();
            }
            catch (Exception e) { Store.Log("选择桌面应用失败: " + e.Message); settings?.Run("appPickFailed()"); }
        }

        /// <summary>设置页选了（app 为空 = 改回自动）。只认刚才列出去的程序</summary>
        void SetAppTarget(string character, Dictionary<string, object> app)
        {
            if (!Characters().Any(c => c.id == character)) return;
            var all = new Dictionary<string, object>(AppTargets);
            if (app == null) all.Remove(character);
            else
            {
                var id = app.TryGetValue("id", out var v) ? v as string : null;
                var hit = offeredApps.FirstOrDefault(x => (string)x["id"] == id);
                if (hit == null) return;
                all[character] = hit;
            }
            Store.Settings["appTargets"] = all; Store.SaveSettings();
        }

        static (string desktopAppId, string dsWebLauncherId) FindInstalledApps(List<string> candidates, bool includeDeepSeekWebLauncher)
        {
            dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("Shell.Application", true));
            dynamic folder = shell.NameSpace("shell:AppsFolder");
            string desktopMatch = null;
            int bestDesktop = int.MaxValue;
            string webMatch = null;
            int bestWeb = int.MaxValue;
            foreach (dynamic item in folder.Items())
            {
                try
                {
                    string id = item.ExtendedProperty("System.AppUserModel.ID") as string;
                    string label = (string)item.Name;
                    string target = item.ExtendedProperty("System.Link.TargetParsingPath") as string;
                    string args = item.ExtendedProperty("System.Link.Arguments") as string;
                    if (candidates != null && candidates.Count > 0)
                    {
                        int rank = DesktopApps.MatchRank(candidates, label, target, args, id);
                        if (rank < bestDesktop) { desktopMatch = id; bestDesktop = rank; }
                    }
                    if (includeDeepSeekWebLauncher)
                    {
                        int wrank = WebApps.MatchLauncherRank(label, target, args, id);
                        if (wrank < bestWeb) { webMatch = id; bestWeb = wrank; }
                    }
                    if ((candidates == null || candidates.Count == 0 || bestDesktop == 0) && (!includeDeepSeekWebLauncher || bestWeb == 0))
                        break;
                }
                catch (System.Runtime.InteropServices.COMException) { } // 扫描期间某个快捷方式可能刚被卸载。
            }
            return (desktopMatch, webMatch);
        }

        void Drag()
        {
            Undock();
            // 甩：拖动时横向来回反转方向（记住这个方向上的最远点，往回超过 18（按 100% 缩放算）算一次反转），0.9 秒内两次以上就算在甩（惹她生气）
            var turn = 18 * Host.DpiScale;
            bool shook = false; double swingX = Host.Left, swingDir = 0; var swings = new List<DateTime>(); var lastShake = DateTime.MinValue;
            EventHandler onMove = (_, __) =>
            {
                double x = Host.Left;
                if (swingDir == 0) { if (Math.Abs(x - swingX) > turn) { swingDir = x > swingX ? 1 : -1; swingX = x; } }
                else if ((x - swingX) * swingDir > 0) swingX = x;
                else if ((swingX - x) * swingDir > turn)
                {
                    swingDir = -swingDir; swingX = x;
                    swings.Add(DateTime.UtcNow);
                    swings.RemoveAll(t => (DateTime.UtcNow - t).TotalSeconds > 0.9);
                    if (swings.Count >= 2 && (DateTime.UtcNow - lastShake).TotalSeconds > 0.3) { shook = true; lastShake = DateTime.UtcNow; Js("shaken()"); }
                }
            };
            Host.LocationChanged += onMove;
            try { Host.DragMove(); } catch { }
            Host.LocationChanged -= onMove;
            SavePosition();
            if (!shook) CheckDock();   // 甩她的时候松手不贴边
        }

        void ShowMenu(bool shift)
        {
            openMenu?.Close();
            var menu = new Forms.ContextMenuStrip();
            FillMenu(menu, shift);
            // 菜单靠「程序失去焦点」来关，可桌宠窗口从不拿焦点（WS_EX_NOACTIVATE），点别的程序它收不到，菜单一直挂着。
            // 开着时自己看：鼠标在菜单（含展开的子菜单）外面按下就关
            var watch = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(50) };
            watch.Tick += (_, ___) =>
            {
                if (Forms.Control.MouseButtons != Forms.MouseButtons.None && !MenuCovers(menu, Forms.Cursor.Position)) menu.Close();
            };
            menu.Opened += (_, ___) => watch.Start();
            menu.Closed += (_, ___) =>
            {
                watch.Stop();
                if (openMenu == menu) openMenu = null;
                ui.BeginInvoke(new Action(menu.Dispose));
            };
            openMenu = menu;
            menu.Show(Forms.Cursor.Position);
        }

        /// <summary>开着的右键菜单：藏起来（全屏、快捷键）时一起关掉，不然桌宠藏了、菜单还单独挂在屏幕上</summary>
        Forms.ContextMenuStrip openMenu;

        static bool MenuCovers(Forms.ToolStripDropDown d, System.Drawing.Point p) =>
            d.Visible && (d.Bounds.Contains(p) || d.Items.OfType<Forms.ToolStripDropDownItem>().Any(i => i.HasDropDownItems && MenuCovers(i.DropDown, p)));
    }
}
