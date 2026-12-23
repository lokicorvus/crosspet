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
        // ---------------- 快捷键隐藏 ----------------
        // 全局快捷键（默认 Ctrl+Alt+P）：按一下藏起来，再按一下出来；双击托盘图标也能叫出来。藏着时 AI 干活也不出来，重开恢复显示
        [System.Runtime.InteropServices.DllImport("user32.dll")] static extern bool RegisterHotKey(IntPtr hWnd, int id, uint mods, uint vk);
        [System.Runtime.InteropServices.DllImport("user32.dll")] static extern bool UnregisterHotKey(IntPtr hWnd, int id);
        const int HotKeyId = 0x4350;
        static readonly (string id, string label, uint vk)[] HotkeyChoices = { ("p", "Ctrl+Alt+P", 0x50), ("h", "Ctrl+Alt+H", 0x48) };
        static string HideHotkey => Store.Settings.TryGetValue("hideHotkey", out var v) && v is string s ? s : "p";
        static string HotkeyLabel => HotkeyChoices.FirstOrDefault(h => h.id == HideHotkey).label;
        bool userHidden, hotkeyFailed;
        void RegisterHideHotKey()
        {
            if (hwnd == IntPtr.Zero) return;
            UnregisterHotKey(hwnd, HotKeyId);
            hotkeyFailed = false;
            var choice = HotkeyChoices.FirstOrDefault(h => h.id == HideHotkey);
            if (choice.id == null) return;
            hotkeyFailed = !RegisterHotKey(hwnd, HotKeyId, 0x0001 | 0x0002 | 0x4000, choice.vk);   // Alt | Ctrl | 不连发
            if (hotkeyFailed) Store.Log($"快捷键 {choice.label} 注册失败（被别的程序占用了）");
        }
        bool HotKeyHook(int msg, IntPtr wParam)
        {
            if (msg != 0x0312 || wParam.ToInt32() != HotKeyId) return false;   // WM_HOTKEY
            ToggleHidden();
            return true;
        }
        /// <summary>快捷键、菜单「暂时隐藏 / 取消隐藏」：只要她现在藏着（不管是你藏的还是因为全屏自动藏的）就叫出来，不然藏起来。
        /// 以前只看是不是你藏的：截图、全屏时她已经自动藏着，这时按快捷键想叫她，反而记成「你要藏」，
        /// 退出全屏也不出来（1.4.1 用户反馈：Ctrl+Alt+P 有概率叫不出来）</summary>
        void ToggleHidden() => SetUserHidden(!concealed);
        void SetUserHidden(bool hidden)
        {
            userHidden = hidden;
            if (hidden) CloseNotebook();
            // 手动叫出来后，页面直到下一次 AI 状态切换才会再发待命指令。
            if (!hidden) { agentStandby = false; fullscreenOverride = true; hiddenForFullscreen = false; }
            SetConcealed(hidden);
            if (!hidden) { RefreshCodexQuota(CodexWhy.Tick); RefreshQuota(AgyWhy.Tick); }   // 藏着时没查：叫回来补一次（自带间隔，不会多问）
        }

        public void Recenter()
        {
            Undock();
            Store.Settings.Remove("position");
            foreach (var key in CompanionPlace.GatherSpotKeys(Store.Settings.Keys)) Store.Settings.Remove(key);
            Store.SaveSettings();
            RestorePosition();
            // 第一次移动让窗口进入主屏，再按主屏缩放计算尺寸、距右下角的偏移。
            ResizeHost(shownScale > 0 ? shownScale : Scale);
            RestorePosition();
            shownFootPx = pageFoot * Host.Width / pageW;
            lastHitRects = null;
            dockCut.Clear();
            if (userHidden || agentStandby) SetUserHidden(false);   // 快捷键或待命藏起来的：一起恢复（包括动画）
            fullscreenOverride = true; hiddenForFullscreen = false;   // 你主动叫她：全屏时也出来，前台窗口换了再按规则藏
            SetConcealed(false);
        }
        bool fullscreenOverride;
    }
}
