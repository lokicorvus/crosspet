using System;
using System.Collections.Generic;
using System.Drawing;
using System.Linq;
using System.Runtime.InteropServices;
using System.Windows.Threading;
using Microsoft.Web.WebView2.WinForms;
using Forms = System.Windows.Forms;

namespace CrossPet
{
    /// <summary>
    /// 放桌宠网页的窗口，网页由系统（DWM）直接合成：普通窗口去掉重定向画布（WS_EX_NOREDIRECTIONBITMAP）+ 普通 WebView2 子窗口，
    /// 透明的地方逐像素透出后面。以前用 WPF 透明窗口 + WebView2CompositionControl（把网页画面截下来贴进 WPF），
    /// 每开一个窗口初始化截图通道时整个界面要停 0.3–0.45 秒（1.3.9-test.11、试验 C 实测），集合时「卡一下出来一只」。
    /// 试验 C（tests/windows/HostSpike，11-03）：这样开一只不卡、一秒一只开 6 只也不卡，透明、点击、拖动都正常。
    /// 鼠标：分层窗口（WS_EX_LAYERED，整体不透明度 255）+ 按鼠标位置切 WS_EX_TRANSPARENT——鼠标在能点的那几块上才接，别处穿到后面的窗口。
    /// 网页直接收鼠标，按 setPointerBridge(true) 把按下拖动、单击、右键交给外壳（见 index.html），外壳照旧处理。
    /// 窗口位置、大小一律是物理像素
    /// </summary>
    sealed class DirectHost : Forms.Form
    {
        public WebView2 Web { get; private set; } = NewWeb();
        static WebView2 NewWeb() => new WebView2 { DefaultBackgroundColor = Color.Transparent, Dock = Forms.DockStyle.Fill };
        Action measure, hover;
        bool cursorNear;
        // 全部 DirectHost 在同一 UI 线程。只在增减窗口或改变显隐时换快照，遍历期间关窗也安全。
        static DirectHost[] watched = Array.Empty<DirectHost>();
        static readonly DispatcherTimer pointerTimer = Clock(30, PollPointer);
        static readonly DispatcherTimer hoverTimer = Clock(80, w => w.hover());
        static readonly DispatcherTimer measureTimer = Clock(250, w => { if (w.cursorNear || w.HitRectCount == 0) w.measure(); });
        List<Rectangle> hitRects = new List<Rectangle>();   // 能点的那几块，窗口内的物理像素
        byte alpha;

        /// <summary>置顶。不用 Form.TopMost：它调 SetWindowPos 时不带 SWP_NOACTIVATE，会抢焦点</summary>
        public bool Topmost
        {
            get => topmost;
            set
            {
                topmost = value;
                if (IsHandleCreated) { if (value) Native.BringToTop(Handle); else Native.DropFromTop(Handle); }
            }
        }
        bool topmost;
        /// <summary>窗口收到的消息先给它看（主桌宠的全局快捷键 WM_HOTKEY）：返回 true = 处理掉了</summary>
        public Func<int, IntPtr, bool> MessageHook { get; set; }

        /// <summary>一直让鼠标穿过（藏着、备着）：不管鼠标在哪都不接</summary>
        bool forcePassThrough;
        public bool ForcePassThrough
        {
            get => forcePassThrough;
            set
            {
                if (forcePassThrough == value) return;
                forcePassThrough = value;
                UpdateWatch();
                // 等下一次定时器再改穿透已经太迟，隐藏后它们根本不会再跑。
                UpdatePassThrough();
            }
        }
        /// <summary>鼠标现在在能点的那几块上（贴边时判断探不探出来）</summary>
        public bool MouseOverHit { get; private set; }

        public DirectHost(bool visible)
        {
            alpha = visible ? (byte)255 : (byte)0;
            Text = "CrossPet";
            FormBorderStyle = Forms.FormBorderStyle.None;
            ShowInTaskbar = false;
            StartPosition = Forms.FormStartPosition.Manual;
            AutoScaleMode = Forms.AutoScaleMode.None;   // 大小由外壳按画布 × 人物大小 × 系统缩放算好，不让 WinForms 再缩
            Bounds = new Rectangle(-10000, -10000, 260, 362);   // 先放屏幕外，拿到窗口句柄后按像素摆到该在的位置
            Controls.Add(Web);
        }

        // 频率和原来一样。鼠标位置、按键状态每轮只取一次，离窗口远时不跨进程量网页。
        public void WatchPointer(Action measure, Action hover)
        {
            this.measure = measure;
            this.hover = hover;
            UpdateWatch();
        }

        void UpdateWatch()
        {
            bool on = measure != null && !ForcePassThrough && !IsDisposed;
            if (on == watched.Contains(this)) return;
            watched = on ? watched.Concat(new[] { this }).ToArray() : watched.Where(w => w != this).ToArray();
            pointerTimer.IsEnabled = hoverTimer.IsEnabled = measureTimer.IsEnabled = watched.Length > 0;
            lag.Reset();
            cursorNear = false;
        }

        // ---------------- 反馈用：点不到、拖不动时看卡在哪一步 ----------------
        static readonly System.Diagnostics.Stopwatch clock = System.Diagnostics.Stopwatch.StartNew();
        static readonly UiLag lag = new UiLag();
        string lastPointer = "没有", lastDrag = "没有";
        /// <summary>网页交来了一次按下（click / drag / menu）</summary>
        public void NotePointer(string what) => lastPointer = $"{DateTime.Now:HH:mm:ss} {what}";
        public string DescribePointer()
        {
            var ex = IsHandleCreated ? Native.GetWindowLong(Handle, Native.GWL_EXSTYLE) : 0;
            var rects = string.Join(" ", hitRects.Take(6).Select(r => $"{r.X},{r.Y} {r.Width}×{r.Height}"));
            return $"能点的 {hitRects.Count} 块（{rects}）；鼠标在上面 {(MouseOverHit ? "是" : "否")}，穿透 {((ex & WS_EX_TRANSPARENT) != 0 ? "是" : "否")}，让开 {(yielding ? "是" : "否")}，一直穿透 {(forcePassThrough ? "是" : "否")}"
                + $"\n上次收到点击 {lastPointer}；上次拖动 {lastDrag}\n界面{lag.Describe(clock.ElapsedMilliseconds)}";
        }

        static DispatcherTimer Clock(int ms, Action<DirectHost> tick)
        {
            var timer = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(ms) };
            timer.Tick += (_, __) =>
            {
                foreach (var w in watched)
                {
                    if (w.ForcePassThrough || w.IsDisposed) continue;
                    try { tick(w); } catch (Exception e) { Store.Log("鼠标检测失败: " + e.Message); }
                }
            };
            return timer;
        }

        static DispatcherTimer Clock(int ms, Action tick)
        {
            var timer = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(ms) };
            timer.Tick += (_, __) => tick();
            return timer;
        }

        static void PollPointer()
        {
            lag.Beat(clock.ElapsedMilliseconds);
            if (!GetCursorPos(out var point)) return;
            bool left = (Forms.Control.MouseButtons & Forms.MouseButtons.Left) != 0;
            bool ctrl = YieldRule.OnlyCtrl(vk => (GetAsyncKeyState(vk) & 0x8000) != 0);
            foreach (var w in watched)
            {
                try { w.UpdatePassThrough(point, left, ctrl); }
                catch (Exception e) { Store.Log("穿透检测失败: " + e.Message); }
            }
        }

        protected override bool ShowWithoutActivation => true;
        protected override Forms.CreateParams CreateParams
        {
            get
            {
                var cp = base.CreateParams;
                cp.ExStyle |= WS_EX_NOREDIRECTIONBITMAP | WS_EX_LAYERED | WS_EX_TRANSPARENT | Native.WS_EX_TOOLWINDOW | Native.WS_EX_NOACTIVATE;
                if (topmost) cp.ExStyle |= WS_EX_TOPMOST;
                return cp;
            }
        }
        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            SetLayeredWindowAttributes(Handle, 0, alpha, LWA_ALPHA);
        }
        protected override void OnPaintBackground(Forms.PaintEventArgs e) { }   // 没有重定向画布，画了也看不见
        // .NET Framework 某些高 DPI 配置不会派发 Form.DpiChanged。用原生消息作为唯一通知来源。
        readonly ZoomCheck.MonitorChange monitorChange = new ZoomCheck.MonitorChange();
        public event Action MonitorScaleChanged;
        protected override void WndProc(ref Forms.Message m)
        {
            if (m.Msg == 0x46 /* WM_WINDOWPOSCHANGING */ && m.LParam != IntPtr.Zero) GuardTopmost(m.LParam);
            if (MessageHook != null && MessageHook(m.Msg, m.WParam)) { m.Result = IntPtr.Zero; return; }
            base.WndProc(ref m);
            if (MonitorScaleChanged != null && monitorChange.ShouldResize(m.Msg)) MonitorScaleChanged();
        }

        // ---------------- 守住置顶（主桌宠、额外的都用这一套） ----------------
        bool resyncing;
        readonly Queue<DateTime> repairs = new Queue<DateTime>();
        string lastPush = "没拦到过";

        /// <summary>有人要把她挪出置顶层，而她现在就该置顶、也没藏着：只拦下换层级这一项，挪位置、改大小照常。
        /// 我们自己取消置顶都是先改 topmost 或 ForcePassThrough 再动手，不会被拦</summary>
        void GuardTopmost(IntPtr windowPos)
        {
            if (!topmost || ForcePassThrough || resyncing || !IsHandleCreated) return;
            var after = Marshal.ReadIntPtr(windowPos, IntPtr.Size);   // WINDOWPOS：hwnd、hwndInsertAfter、x、y、cx、cy、flags
            var flagsAt = IntPtr.Size * 2 + 16;
            var flags = Marshal.ReadInt32(windowPos, flagsAt);
            var code = unchecked((int)after.ToInt64());
            if ((flags & (int)Native.SWP_NOZORDER) != 0 || !Native.IsTopmost(Handle)) return;
            if (!ZOrderRule.LosesTop((uint)flags, code, code > 1 && Native.IsTopmost(after))) return;
            Marshal.WriteInt32(windowPos, flagsAt, flags | (int)Native.SWP_NOZORDER);
            var who = Native.FromOutside ? "别的程序" : "本程序线程：" + string.Join(" ← ", new System.Diagnostics.StackTrace(1, false).GetFrames()
                .Select(f => f.GetMethod()).Where(x => x != null).Take(10).Select(x => x.DeclaringType?.Name + "." + x.Name));
            lastPush = $"{DateTime.Now:HH:mm:ss} {(code == -2 ? "取消置顶" : code == 1 ? "放到最底下" : "插到普通窗口后面")}（{who}）";
        }

        /// <summary>置顶位被清掉了，补回来并当场核对。以前只调一次就当补好了，系统没照做、或者马上又掉，都不知道（1.4.2 用户反馈）。
        /// 还不行：先取消再置顶，让系统重排；并且和 WinForms 给「不进任务栏」的窗口配的那个隐藏所有者脱开
        /// （所有者和名下窗口的层级会互相牵连；她本来就是工具窗口，没有所有者也不进任务栏）。返回写进记录的结果</summary>
        public string RestoreTopmost()
        {
            var h = Handle;
            var now = DateTime.UtcNow;
            while (repairs.Count > 0 && (now - repairs.Peek()).TotalSeconds > 10) repairs.Dequeue();
            repairs.Enqueue(now);
            var called = Native.BringToTop(h);
            var error = called ? 0 : Marshal.GetLastWin32Error();
            var first = Native.IsTopmost(h);
            var result = first ? "补上了" : $"没补上（{(called ? "系统说成功" : "错误 " + error)}）";
            if (ZOrderRule.Escalate(first, repairs.Count))
            {
                if (Native.OwnerOf(h) != IntPtr.Zero) { Native.SetWindowLong(h, Native.GWL_HWNDPARENT, 0); result += "，脱开所有者"; }
                resyncing = true;
                try
                {
                    if (!Native.IsTopmost(h))
                        Native.SetWindowPos(h, Native.HWND_NOTOPMOST, 0, 0, 0, 0, Native.SWP_NOMOVE | Native.SWP_NOSIZE | Native.SWP_NOACTIVATE | Native.SWP_NOOWNERZORDER);
                    Native.BringToTop(h, Native.SWP_NOOWNERZORDER);
                }
                finally { resyncing = false; }
                result += Native.IsTopmost(h) ? "，重排后置顶了" : "，重排后还是没置顶";
            }
            return $"{result}；10 秒内第 {repairs.Count} 次；上次拦下：{lastPush}";
        }

        /// <summary>浏览器进程挂了（网页控件废了）：换一个新的网页控件，返回旧的（调用方 Dispose）</summary>
        public WebView2 ReplaceWeb()
        {
            var old = Web;
            Web = NewWeb();
            Controls.Remove(old);
            Controls.Add(Web);
            return old;
        }

        /// <summary>整个窗口的不透明度：藏起来、备着时 0（和以前 WPF 窗口的 Opacity 一样用来「隐身」）</summary>
        public byte Alpha => alpha;
        public void SetVisible(bool on)
        {
            alpha = on ? (byte)255 : (byte)0;
            if (IsHandleCreated) SetLayeredWindowAttributes(Handle, 0, alpha, LWA_ALPHA);
        }

        public void SetHitRects(IEnumerable<Rectangle> rects) { hitRects = rects.ToList(); UpdatePassThrough(); }
        public void ClearHitRects() { hitRects = new List<Rectangle>(); MouseOverHit = false; }
        public int HitRectCount => hitRects.Count;

        readonly System.Diagnostics.Stopwatch clickInterval = new System.Diagnostics.Stopwatch();
        Rectangle doubleClickArea;
        string clickedCharacter;

        public bool HandleAppClick(string pointer, string character, bool onPet, Action activate)
        {
            var mode = Store.AppClick;
            if (mode == "off" || pointer != "click" || !onPet || string.IsNullOrWhiteSpace(character) || !GetCursorPos(out var point))
            {
                clickInterval.Reset();
                return false;
            }
            if (clickInterval.IsRunning && clickInterval.ElapsedMilliseconds <= Forms.SystemInformation.DoubleClickTime
                && clickedCharacter == character && doubleClickArea.Contains(point))
            {
                clickInterval.Reset();
                if (mode == "double") activate();
                return true;
            }
            var size = Forms.SystemInformation.DoubleClickSize;
            doubleClickArea = new Rectangle(point.X - size.Width / 2, point.Y - size.Height / 2, size.Width, size.Height);
            clickedCharacter = character;
            clickInterval.Restart();
            if (mode == "double") return false;
            activate();
            return true;
        }

        /// <summary>按住左键时不改（拖动中，或在别的窗口上按着拖过来）</summary>
        void UpdatePassThrough()
        {
            if (!IsHandleCreated || IsDisposed) return;
            GetCursorPos(out var p);
            UpdatePassThrough(p, (Forms.Control.MouseButtons & Forms.MouseButtons.Left) != 0,
                YieldRule.OnlyCtrl(vk => (GetAsyncKeyState(vk) & 0x8000) != 0));
        }

        void UpdatePassThrough(Point p, bool left, bool ctrl)
        {
            if (!IsHandleCreated || IsDisposed || !Native.GetWindowRect(Handle, out var wr)) return;
            var local = new Point(p.X - wr.Left, p.Y - wr.Top);
            // 接近时先量一次，给鼠标高速移入和贴边探头留出空间。
            bool near = !ForcePassThrough && p.X >= wr.Left - 96 && p.X <= wr.Right + 96
                && p.Y >= wr.Top - 96 && p.Y <= wr.Bottom + 96;
            bool entering = near && !cursorNear;
            cursorNear = near;
            if (entering && !left) measure?.Invoke();
            // A pat animation may move the sprite between the two clicks.
            var awaitingSecondClick = clickInterval.IsRunning && clickInterval.ElapsedMilliseconds <= Forms.SystemInformation.DoubleClickTime
                && doubleClickArea.Contains(p);
            var over = !ForcePassThrough && (awaitingSecondClick || hitRects.Any(r => r.Contains(local)));
            MouseOverHit = over;
            if (!ForcePassThrough && left) return;
            SetYield(YieldRule.Next(yielding, over, ctrl));
            if (yielding) over = false;   // 让开着：鼠标穿过她
            var ex = Native.GetWindowLong(Handle, Native.GWL_EXSTYLE);
            var want = over ? ex & ~WS_EX_TRANSPARENT : ex | WS_EX_TRANSPARENT;
            if (want != ex) Native.SetWindowLong(Handle, Native.GWL_EXSTYLE, want);
        }

        /// <summary>让开着（见 YieldRule）：网页变透明（setYield），窗口让鼠标穿过</summary>
        bool yielding;
        void SetYield(bool on)
        {
            if (on == yielding) return;
            yielding = on;
            try { Web?.CoreWebView2?.ExecuteScriptAsync($"setYield({(on ? "true" : "false")})"); } catch { }
        }

        /// <summary>开始拖窗口（网页报了 pointer: 'drag'）：交给系统的移动循环，松手才返回。拖动中 LocationChanged 照常来</summary>
        public void DragMove()
        {
            var from = Location; var since = clock.ElapsedMilliseconds;
            var held = (Forms.Control.MouseButtons & Forms.MouseButtons.Left) != 0;   // 轮到这里时已经松手：太慢了，拖不起来
            ReleaseCapture();
            SendMessage(Handle, 0xA1 /* WM_NCLBUTTONDOWN */, (IntPtr)2 /* HTCAPTION */, IntPtr.Zero);
            lastDrag = $"{DateTime.Now:HH:mm:ss} 挪了 {Location.X - from.X},{Location.Y - from.Y}，{clock.ElapsedMilliseconds - since} 毫秒{(held ? "" : "，开始时已经松手")}";
        }

        /// <summary>窗口所在屏幕的系统缩放（1 = 100%）</summary>
        public double DpiScale
        {
            get
            {
                if (!IsHandleCreated) return 1;
                return Native.MonitorScale(Handle);
            }
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing) { measure = hover = null; UpdateWatch(); }
            base.Dispose(disposing);
        }

        const int WS_EX_TOPMOST = 0x8, WS_EX_TRANSPARENT = 0x20, WS_EX_LAYERED = 0x80000, WS_EX_NOREDIRECTIONBITMAP = 0x00200000;
        const uint LWA_ALPHA = 2;
        [DllImport("user32.dll")] static extern bool SetLayeredWindowAttributes(IntPtr h, uint key, byte alpha, uint flags);
        [DllImport("user32.dll")] static extern bool GetCursorPos(out Point p);
        [DllImport("user32.dll")] static extern short GetAsyncKeyState(int vKey);
        [DllImport("user32.dll")] static extern bool ReleaseCapture();
        [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr h, int msg, IntPtr w, IntPtr l);
    }
}
