using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

namespace CrossPet
{
    /// <summary>用到的几个 Windows 系统调用：窗口样式、置顶、按像素摆位置、监听前台窗口切换。</summary>
    static class Native
    {
        public const int GWL_EXSTYLE = -20;
        public const int WS_EX_NOACTIVATE = 0x08000000, WS_EX_TOOLWINDOW = 0x00000080;
        public static readonly IntPtr HWND_TOPMOST = new IntPtr(-1), HWND_NOTOPMOST = new IntPtr(-2);
        public const uint SWP_NOSIZE = 0x1, SWP_NOMOVE = 0x2, SWP_NOZORDER = 0x4, SWP_NOACTIVATE = 0x10;
        const uint EVENT_SYSTEM_FOREGROUND = 0x0003, WINEVENT_OUTOFCONTEXT = 0, WINEVENT_SKIPOWNPROCESS = 0x2;
        const uint PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;

        [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }

        [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr hWnd, int index);
        [DllImport("user32.dll")] public static extern int SetWindowLong(IntPtr hWnd, int index, int value);
        [DllImport("user32.dll", SetLastError = true)] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr after, int x, int y, int cx, int cy, uint flags);
        [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);
        [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
        [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
        [DllImport("kernel32.dll")] static extern bool GetExitCodeProcess(IntPtr process, out uint exitCode);
        [DllImport("kernel32.dll", SetLastError = true)] static extern bool GetProcessTimes(IntPtr process, out long creation, out long exit, out long kernel, out long user);
        [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr process, int flags, StringBuilder name, ref int size);

        delegate void WinEventProc(IntPtr hook, uint ev, IntPtr hwnd, int idObject, int idChild, uint thread, uint time);
        [DllImport("user32.dll")] static extern IntPtr SetWinEventHook(uint min, uint max, IntPtr module, WinEventProc proc, uint pid, uint thread, uint flags);
        [DllImport("user32.dll")] static extern bool UnhookWinEvent(IntPtr hook);

        /// <summary>不抢焦点、不出现在 Alt+Tab 里</summary>
        public static void MakeToolWindow(IntPtr hwnd) =>
            SetWindowLong(hwnd, GWL_EXSTYLE, GetWindowLong(hwnd, GWL_EXSTYLE) | WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW);

        /// <summary>窗口现在真的置顶着没有（WS_EX_TOPMOST），不看程序自己记的</summary>
        public static bool IsTopmost(IntPtr hwnd) => (GetWindowLong(hwnd, GWL_EXSTYLE) & 0x00000008) != 0;
        /// <summary>重新放到最顶层（不抢焦点、不挪位置）</summary>
        public static bool BringToTop(IntPtr hwnd, uint extraFlags = 0) =>
            SetWindowPos(hwnd, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | extraFlags);

        public const int GWL_HWNDPARENT = -8;
        public const uint SWP_NOOWNERZORDER = 0x200;
        [DllImport("user32.dll")] static extern uint InSendMessageEx(IntPtr reserved);
        /// <summary>正在处理的这条窗口消息是不是别的线程 / 程序发来的</summary>
        public static bool FromOutside => InSendMessageEx(IntPtr.Zero) != 0;
        public static IntPtr OwnerOf(IntPtr hwnd) => GetWindow(hwnd, 4);   // GW_OWNER

        /// <summary>排查掉置顶用：她的所有者窗口、挂在她名下的窗口（输入法之类），只记类名、置顶没有、是不是本程序的，不读标题</summary>
        public static string DescribeOwners(IntPtr hwnd)
        {
            string One(IntPtr h)
            {
                var cls = new StringBuilder(64); GetClassName(h, cls, 64);
                GetWindowThreadProcessId(h, out var pid);
                return $"{cls}{(IsTopmost(h) ? "·置顶" : "")}{(IsWindowVisible(h) ? "·可见" : "")}{(pid == MyPid ? "" : "·别的程序")}";
            }
            var owned = new System.Collections.Generic.List<string>();
            EnumWindows((h, _) => { if (OwnerOf(h) == hwnd) owned.Add(One(h)); return owned.Count < 8; }, IntPtr.Zero);
            var owner = OwnerOf(hwnd);
            return $"所有者 {(owner == IntPtr.Zero ? "无" : One(owner))}；名下 {(owned.Count == 0 ? "无" : string.Join("、", owned))}";
        }

        [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr hWnd, uint cmd);
        [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
        [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hWnd);
        [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr hWnd);
        [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr hwnd, int attr, out int value, int size);

        /// <summary>桌宠中间那块有没有被它上面的窗口挡住（顺着 Z 序往上看可见、没最小化、没被系统藏起来的窗口）</summary>
        public static bool Covered(IntPtr hwnd)
        {
            if (!GetWindowRect(hwnd, out var me)) return false;
            int w = me.Right - me.Left, h = me.Bottom - me.Top;
            int left = me.Left + w / 4, right = me.Right - w / 4, top = me.Top + h / 5, bottom = me.Bottom - h / 5;
            for (var other = GetWindow(hwnd, 3); other != IntPtr.Zero; other = GetWindow(other, 3))  // GW_HWNDPREV：Z 序里在它上面的
            {
                if (!IsWindowVisible(other) || IsIconic(other)) continue;
                if (DwmGetWindowAttribute(other, 14, out var cloaked, 4) == 0 && cloaked != 0) continue;  // DWMWA_CLOAKED（别的桌面、挂起的应用）
                if (!GetWindowRect(other, out var r) || r.Right - r.Left <= 0 || r.Bottom - r.Top <= 0) continue;
                if (r.Left < right && r.Right > left && r.Top < bottom && r.Bottom > top) return true;
            }
            return false;
        }

        static readonly uint MyPid = (uint)System.Diagnostics.Process.GetCurrentProcess().Id;
        /// <summary>取消置顶（变成普通窗口，会被别的窗口挡住）</summary>
        /// 取消置顶后系统会把它放在所有普通窗口最前面，还是压在你正在用的窗口上，要等那个窗口再激活一次才盖过来：
        /// 所以再把它挪到当前前台窗口的后面（就像你刚点了一下那个窗口）
        public static void DropFromTop(IntPtr hwnd)
        {
            SetWindowPos(hwnd, HWND_NOTOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
            var front = GetForegroundWindow();
            if (front == IntPtr.Zero || front == hwnd) return;
            var root = GetAncestor(front, 2); if (root != IntPtr.Zero) front = root;   // GA_ROOT
            var cls = new StringBuilder(64); GetClassName(front, cls, 64);
            GetWindowThreadProcessId(front, out var pid);
            if (ZOrderRule.TuckBelow(cls.ToString(), pid == MyPid, IsTopmost(front)))   // 桌面、任务栏、自己的菜单下面不插（见 ZOrderRule）
                SetWindowPos(hwnd, front, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
        }

        // 桌宠所在的那块屏幕上，是不是有全屏程序（全屏视频 / 游戏 / 演示）。
        // 以前只用系统的「勿扰」状态（SHQueryUserNotificationState）：它是整台电脑的，另一块屏幕全屏、
        // 或者某些程序让它一直挂着，副屏上的桌宠也被藏起来、怎么都不出来。现在要求前台窗口真的铺满桌宠这块屏幕
        [DllImport("shell32.dll")] static extern int SHQueryUserNotificationState(out int state);
        [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr hwnd, uint flags);
        [DllImport("shcore.dll")] static extern int GetDpiForMonitor(IntPtr monitor, int type, out uint dpiX, out uint dpiY);
        [DllImport("user32.dll")] static extern uint GetDpiForWindow(IntPtr hwnd);
        // WinForms 隐藏所有者可能令刚显示的窗口报告主屏 DPI。先按实际所在屏取有效 DPI。
        internal static double MonitorScale(IntPtr hwnd)
        {
            try
            {
                var screen = MonitorFromWindow(hwnd, 2); // MONITOR_DEFAULTTONEAREST
                if (screen != IntPtr.Zero && GetDpiForMonitor(screen, 0, out var dpi, out _) == 0 && dpi > 0)
                    return ZoomCheck.ScaleForDpi(dpi, 0);
            }
            catch (DllNotFoundException) { }
            catch (EntryPointNotFoundException) { }
            try { return ZoomCheck.ScaleForDpi(0, GetDpiForWindow(hwnd)); }
            catch (EntryPointNotFoundException) { return 1; }
        }
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool GetMonitorInfo(IntPtr monitor, ref MONITORINFO info);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr hwnd, StringBuilder name, int max);
        [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr hwnd, uint flags);
        public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
        [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc proc, IntPtr lParam);
        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        struct MONITORINFO { public int cbSize; public RECT rcMonitor, rcWork; public int dwFlags; }
        public static bool InFullscreen(IntPtr pet)
        {
            try
            {
                var front = GetForegroundWindow();
                if (front == IntPtr.Zero || front == pet) return false;
                front = GetAncestor(front, 2) is var root && root != IntPtr.Zero ? root : front;   // GA_ROOT
                var cls = new StringBuilder(64); GetClassName(front, cls, 64);
                var c = cls.ToString();
                if (ZOrderRule.IsShell(c)) return false;   // 桌面、任务栏
                var mon = MonitorFromWindow(pet, 2);   // MONITOR_DEFAULTTONEAREST
                if (mon != MonitorFromWindow(front, 2)) return false;   // 全屏的是另一块屏幕
                var info = new MONITORINFO { cbSize = Marshal.SizeOf(typeof(MONITORINFO)) };
                if (!GetMonitorInfo(mon, ref info) || !GetWindowRect(front, out var r)) return false;
                var m = info.rcMonitor;
                var covers = r.Left <= m.Left && r.Top <= m.Top && r.Right >= m.Right && r.Bottom >= m.Bottom;   // 盖住整块屏幕（连任务栏）
                if (covers) return !ZOrderRule.JustMaximized(IsZoomed(front), GetWindowLong(front, -16));   // GWL_STYLE；任务栏自动隐藏时最大化窗口也盖满屏幕
                // D3D 独占全屏 / 演示模式：系统状态说了算，但也得是这块屏幕上的前台窗口
                return SHQueryUserNotificationState(out var s) == 0 && (s == 3 || s == 4) && r.Right - r.Left >= m.Right - m.Left - 2;
            }
            catch { return false; }
        }

        public static void MoveTo(IntPtr hwnd, int x, int y) =>
            SetWindowPos(hwnd, IntPtr.Zero, x, y, 0, 0, SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE);

        /// <summary>前台是不是桌面或任务栏（Win+D、点了桌面空白处）</summary>
        public static bool ForegroundIsShell()
        {
            var front = GetForegroundWindow();
            if (front == IntPtr.Zero) return false;
            var root = GetAncestor(front, 2); if (root != IntPtr.Zero) front = root;   // GA_ROOT
            var cls = new StringBuilder(64); GetClassName(front, cls, 64);
            return ZOrderRule.IsShell(cls.ToString());
        }

        /// <summary>前台窗口所属程序的文件名（小写，如 codex.exe）；取不到返回空串。只看程序名，不读窗口标题和内容</summary>
        public static string ForegroundExe() => WindowExe(GetForegroundWindow());

        static readonly uint OwnPid = (uint)System.Diagnostics.Process.GetCurrentProcess().Id;
        /// <summary>前台是不是 CrossPet 自己的窗口（设置、卡册、右键菜单）</summary>
        public static bool ForegroundIsOurs()
        {
            GetWindowThreadProcessId(GetForegroundWindow(), out var pid);
            return pid == OwnPid;
        }

        static string WindowExe(IntPtr hwnd, bool fullPath = false)
        {
            if (hwnd == IntPtr.Zero) return "";
            GetWindowThreadProcessId(hwnd, out var pid);
            if (pid == 0) return "";
            var h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
            if (h == IntPtr.Zero) return "";
            try
            {
                var sb = new StringBuilder(1024); int size = sb.Capacity;
                if (!QueryFullProcessImageName(h, 0, sb, ref size)) return "";
                return fullPath ? sb.ToString() : Path.GetFileName(sb.ToString()).ToLowerInvariant();
            }
            finally { CloseHandle(h); }
        }

        [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hwnd);
        [DllImport("user32.dll")] static extern bool ShowWindowAsync(IntPtr hwnd, int command);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowTextLength(IntPtr hwnd);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr hwnd, StringBuilder text, int max);

        /// <summary>仅在识别已接入的 Web AI 浏览器窗口时读取标题，绝不落盘或外发。</summary>
        public static string ForegroundTitle() => WindowTitle(GetForegroundWindow());

        static string WindowTitle(IntPtr hwnd)
        {
            if (hwnd == IntPtr.Zero) return "";
            var len = GetWindowTextLength(hwnd);
            if (len <= 0) return "";
            var sb = new StringBuilder(Math.Min(len + 1, 512));
            return GetWindowText(hwnd, sb, sb.Capacity) > 0 ? sb.ToString() : "";
        }

        static readonly DateTime NativeUnixEpoch = new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc);
        const double ProcessStartToleranceSeconds = 15.0;

        /// <summary>判断 PID 对应进程是否仍存活；提供 expectedStartedAt（Unix 秒）时同时校验创建时间，防止 Windows PID 复用误判。</summary>
        public static bool IsProcessAlive(int pid, double expectedStartedAt = 0)
        {
            if (pid <= 0) return false;
            var h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, (uint)pid);
            if (h == IntPtr.Zero) return Marshal.GetLastWin32Error() == 5;   // ERROR_ACCESS_DENIED：进程存在但无权查询
            try
            {
                if (!GetExitCodeProcess(h, out var code) || code != 259) return false;   // STILL_ACTIVE
                if (expectedStartedAt > 0 && GetProcessTimes(h, out var createdFt, out _, out _, out _))
                {
                    var createdSec = (DateTime.FromFileTimeUtc(createdFt) - NativeUnixEpoch).TotalSeconds;
                    if (Math.Abs(createdSec - expectedStartedAt) > ProcessStartToleranceSeconds) return false;
                }
                return true;
            }
            finally { CloseHandle(h); }
        }

        internal static bool FocusDesktopWindow(IntPtr target)
        {
            if (IsIconic(target)) ShowWindowAsync(target, 9); // SW_RESTORE
            return SetForegroundWindow(target);
        }

        static System.Collections.Generic.List<IntPtr> EnumBrowserWindows(System.Collections.Generic.IEnumerable<string> browsers)
        {
            var set = new System.Collections.Generic.HashSet<string>(browsers, StringComparer.OrdinalIgnoreCase);
            var list = new System.Collections.Generic.List<IntPtr>();
            EnumWindows((hwnd, _) =>
            {
                if (!IsWindowVisible(hwnd) || (GetWindowLong(hwnd, GWL_EXSTYLE) & WS_EX_TOOLWINDOW) != 0) return true;
                if (DwmGetWindowAttribute(hwnd, 14, out var cloaked, 4) == 0 && cloaked != 0) return true;
                if (!set.Contains(WindowExe(hwnd))) return true;
                list.Add(hwnd);
                return true;
            }, IntPtr.Zero);
            return list;
        }

        internal static IntPtr FindBrowserWindowByTitle(System.Collections.Generic.IEnumerable<string> browsers, string expectedTitle)
        {
            IntPtr bestHwnd = IntPtr.Zero;
            int bestRank = int.MaxValue;
            foreach (var hwnd in EnumBrowserWindows(browsers))
            {
                int rank = WebApps.MatchWindowTitleRank(WindowTitle(hwnd), expectedTitle);
                if (rank < bestRank)
                {
                    bestRank = rank;
                    bestHwnd = hwnd;
                    if (bestRank == 0) break;
                }
            }
            return bestHwnd;
        }

        static bool TrySelectTabElement(System.Windows.Automation.AutomationElement tab)
        {
            try
            {
                if (tab.TryGetCurrentPattern(System.Windows.Automation.SelectionItemPattern.Pattern, out var selObj))
                {
                    var sel = (System.Windows.Automation.SelectionItemPattern)selObj;
                    if (!sel.Current.IsSelected) sel.Select();
                    return true;
                }
            }
            catch { }
            try
            {
                if (tab.TryGetCurrentPattern(System.Windows.Automation.InvokePattern.Pattern, out var invObj))
                {
                    ((System.Windows.Automation.InvokePattern)invObj).Invoke();
                    return true;
                }
            }
            catch { }
            return false;
        }

        /// <summary>在一个浏览器窗口的标签栏里找最像的标签页；tabs = 一共读到几个标签</summary>
        static (System.Windows.Automation.AutomationElement tab, int rank, int tabs) FindTab(IntPtr hwnd, string expectedTitle, long budgetMs)
        {
            const int MaxDepth = 14, MaxVisited = 1000;
            var sw = System.Diagnostics.Stopwatch.StartNew();
            System.Windows.Automation.AutomationElement best = null;
            int bestRank = int.MaxValue, tabs = 0, visited = 0;
            System.Windows.Automation.AutomationElement root;
            try { root = System.Windows.Automation.AutomationElement.FromHandle(hwnd); }
            catch { root = null; }
            if (root == null) return (null, bestRank, 0);
            var walker = System.Windows.Automation.TreeWalker.ControlViewWalker;
            var q = new System.Collections.Generic.Queue<(System.Windows.Automation.AutomationElement el, int depth)>();
            q.Enqueue((root, 0));
            while (q.Count > 0 && visited < MaxVisited && sw.ElapsedMilliseconds < budgetMs)
            {
                var (el, depth) = q.Dequeue();
                visited++;
                System.Windows.Automation.ControlType ct;
                try { ct = el.Current.ControlType; }
                catch { continue; }
                // 严禁深入网页 DOM（Document），仅遍历浏览器壳层与标签栏（兼容顶部与垂直标签栏）
                if (ct == System.Windows.Automation.ControlType.Document) continue;
                if (ct == System.Windows.Automation.ControlType.TabItem)
                {
                    string name;
                    try { name = el.Current.Name; }
                    catch { continue; }
                    tabs++;
                    int rank = WebApps.MatchTabTitleRank(name, expectedTitle);
                    if (rank < bestRank) { bestRank = rank; best = el; }
                    if (bestRank == 0) break;
                    continue;
                }
                if (depth >= MaxDepth) continue;
                System.Windows.Automation.AutomationElement child = null;
                try { child = walker.GetFirstChild(el); }
                catch { }
                while (child != null && visited + q.Count < MaxVisited)
                {
                    q.Enqueue((child, depth + 1));
                    try { child = walker.GetNextSibling(child); }
                    catch { child = null; }
                }
            }
            return (best, bestRank, tabs);
        }

        /// <summary>
        /// 通过 Windows UI Automation 扫描浏览器标签栏（剪枝 Document 跳过网页 DOM），
        /// 找到已打开的 DeepSeek Harness 后台标签页并直接切换选中，返回所在浏览器窗口句柄。
        /// 应在后台线程（Task.Run）调用，避免阻塞界面线程。
        /// </summary>
        internal static IntPtr ActivateBrowserTabByTitle(System.Collections.Generic.IEnumerable<string> browsers, string expectedTitle)
        {
            var windows = EnumBrowserWindows(browsers);
            if (windows.Count == 0) return IntPtr.Zero;

            IntPtr bestHwnd = IntPtr.Zero;
            System.Windows.Automation.AutomationElement bestTab = null;
            int bestRank = int.MaxValue;
            var sw = System.Diagnostics.Stopwatch.StartNew();
            const long BudgetMs = 800;
            var folded = new System.Collections.Generic.List<IntPtr>();   // 最小化着、一个标签都读不到的窗口

            foreach (var hwnd in windows)
            {
                if (sw.ElapsedMilliseconds >= BudgetMs) break;
                var (tab, rank, tabs) = FindTab(hwnd, expectedTitle, BudgetMs - sw.ElapsedMilliseconds);
                if (tabs == 0 && IsIconic(hwnd)) folded.Add(hwnd);
                if (rank < bestRank) { bestRank = rank; bestHwnd = hwnd; bestTab = tab; }
                if (bestRank == 0) break;
            }

            // Edge 最小化时不交出标签栏，读不到就会又开一个页面。还原了再找，没有就收回去
            if (bestTab == null)
                foreach (var hwnd in folded)
                {
                    ShowWindowAsync(hwnd, 9);   // SW_RESTORE
                    int seen = 0;
                    for (int i = 0; i < 10 && bestTab == null; i++)
                    {
                        System.Threading.Thread.Sleep(100);
                        var (tab, rank, tabs) = FindTab(hwnd, expectedTitle, 400);
                        if (tab != null) { bestRank = rank; bestHwnd = hwnd; bestTab = tab; }
                        else if (tabs > 0 && ++seen >= 2) break;   // 标签栏出来了，里面确实没有
                    }
                    if (bestTab != null) break;
                    ShowWindowAsync(hwnd, 7);   // SW_SHOWMINNOACTIVE
                }

            if (bestTab == null || bestHwnd == IntPtr.Zero) return IntPtr.Zero;
            if (TrySelectTabElement(bestTab)) return bestHwnd;
            // 浏览器最小化时部分版本需先还原窗口再切换标签页
            if (IsIconic(bestHwnd))
            {
                ShowWindowAsync(bestHwnd, 9);   // SW_RESTORE
                System.Threading.Thread.Sleep(80);
                if (TrySelectTabElement(bestTab)) return bestHwnd;
            }
            return IntPtr.Zero;
        }

        internal static IntPtr FindDesktopWindow(System.Collections.Generic.List<string> executables, string exactPath = null)
        {
            // EnumWindows visits the most recently foregrounded ordinary window first.
            // Electron also creates hidden helper windows with the same executable name.
            IntPtr target = IntPtr.Zero;
            int best = int.MaxValue;
            EnumWindows((hwnd, _) =>
            {
                if (!IsWindowVisible(hwnd) || (GetWindowLong(hwnd, GWL_EXSTYLE) & WS_EX_TOOLWINDOW) != 0
                    || GetWindowTextLength(hwnd) == 0) return true;
                if (DwmGetWindowAttribute(hwnd, 14, out var cloaked, 4) == 0 && cloaked != 0) return true;
                int rank = exactPath == null ? executables.IndexOf(WindowExe(hwnd))
                    : string.Equals(WindowExe(hwnd, true), exactPath, StringComparison.OrdinalIgnoreCase) ? 0 : -1;
                if (rank < 0 || rank >= best) return true;
                best = rank;
                target = hwnd;
                return rank != 0;
            }, IntPtr.Zero);
            return target;
        }

        /// <summary>前台窗口一变就回调（系统事件推送，不用轮询）。返回值要一直留着，否则回调会被回收</summary>
        public sealed class ForegroundWatcher : IDisposable
        {
            readonly WinEventProc proc;
            readonly IntPtr hook;
            public ForegroundWatcher(Action changed)
            {
                proc = (h, e, w, o, c, t, time) => changed();
                hook = SetWinEventHook(EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_FOREGROUND, IntPtr.Zero, proc, 0, 0,
                    WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS);
            }
            public void Dispose() { if (hook != IntPtr.Zero) UnhookWinEvent(hook); }
        }
    }
}
