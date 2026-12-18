using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.Web.WebView2.Core;

namespace CrossPet
{
    sealed partial class Pet
    {
        // 主桌宠保持独立。额外的桌宠通过已就绪的同伴打开同源页面，运行时可复用渲染进程。
        // 这样解散时整组能一起回收。每只仍有独立的 DirectHost、页面和消息通道。
        readonly Dictionary<string, Action<CoreWebView2NewWindowRequestedEventArgs>> opening = new Dictionary<string, Action<CoreWebView2NewWindowRequestedEventArgs>>();

        bool separatePages;  // 运行时不支持关联或共享进程异常时，本次启动回到独立加载

        internal void UseSeparatePages() => separatePages = true;
        internal CoreWebView2 CompanionOpener() => separatePages ? null :
            companions.Values.Select(c => c.OpenPage).FirstOrDefault(c => c != null);

        void BindCompanion(CoreWebView2NewWindowRequestedEventArgs args)
        {
            if (string.IsNullOrEmpty(args.Uri) || !opening.TryGetValue(args.Uri, out var bind)) return;
            opening.Remove(args.Uri);
            bind(args);
        }

        internal async Task OpenCompanionPage(CoreWebView2 target, Func<bool> closed, CoreWebView2 opener)
        {
            var page = Store.PageUrl("index.html");
            if (opener == null || separatePages || !ready)
            {
                Map(target, BindCompanion);
                target.Navigate(page);
                return;
            }
            var uri = page + "?companion=" + Guid.NewGuid().ToString("N");
            bool linked = false;
            Exception mapError = null;
            opening.Add(uri, args =>
            {
                if (closed()) return;
                try
                {
                    args.NewWindow = target;
                    linked = true;
                    Map(target, BindCompanion);   // 绑定后注册 WebResourceRequested，否则新页面的立绘请求不会到这里
                }
                catch (Exception e)
                {
                    // 已交给运行时的控件不能当新控件再用。交回初始化方关窗，避免留下未配置的空白页。
                    if (linked) mapError = e;
                    else Store.Log("关联桌宠页面失败: " + e.Message);
                }
            });
            try
            {
                var request = opener.ExecuteScriptAsync($"void window.open({Q(uri)}, '_blank')");
                await Task.WhenAny(request, Task.Delay(2000));
                if (request.IsCompleted) await request;
            }
            catch (Exception e) { Store.Log("打开同伴页面失败: " + e.Message); }
            finally { opening.Remove(uri); }
            if (closed()) return;
            if (mapError != null)
            {
                separatePages = true;
                throw new InvalidOperationException("无法配置关联的桌宠页", mapError);
            }
            if (linked) return;
            separatePages = true;
            Store.Log("改用独立桌宠页面");
            Map(target, BindCompanion);
            target.Navigate(page);
        }
    }
}
