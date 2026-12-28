using System;
using System.Diagnostics;
using System.Runtime.InteropServices;

namespace CrossPet
{
    /// <summary>
    /// 关机、重启、注销时的收尾（1.4.5 用户反馈：偶尔弹出 CrossPet.exe 0xe0434352，日志里 WebView2 初始化失败 0x80070270「窗口站正在关闭」）。
    /// 系统会先关掉 WebView2 的进程，桌宠以为它崩了又去重开；桌面正在关，这时什么都开不起来。所以在关机时：
    /// 网页没了不再重开、不弹窗；WPF 收到关机询问会自己退出（Application.WmQueryEndSession），设置存好后直接结束进程，
    /// 不走 .NET 的终结器清理（同 RenderRecovery，#28：清理网页控件时会崩）。
    /// </summary>
    static class SessionEnd
    {
        static volatile bool asked;
        /// <summary>系统问过「要关机了，可以吗」</summary>
        public static void Asked(string reason) { asked = true; Store.Log("系统要关机或注销（" + reason + "），收尾退出"); }

        /// <summary>正在关机：问过我们，或系统自己说正在关（网页进程可能比我们先收到通知）</summary>
        public static bool Ending => asked || GetSystemMetrics(0x2000 /* SM_SHUTTINGDOWN */) != 0;

        /// <summary>马上结束自己。调用前先把要存的存好</summary>
        public static void Exit() => TerminateProcess(Process.GetCurrentProcess().Handle, 0);

        [DllImport("user32.dll")] static extern int GetSystemMetrics(int index);
        [DllImport("kernel32.dll", SetLastError = true)] static extern bool TerminateProcess(IntPtr process, uint code);
    }
}
