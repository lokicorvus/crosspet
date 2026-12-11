using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Windows;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

namespace CrossPet
{
    /// <summary>卡册窗口：载入 web/cards.html（领包、开包、图鉴）。判断全在网页，这里只开窗口、交弹包、存备份。
    /// 和 macOS 的 App+Cards.swift 一致；消息约定见 cards.html</summary>
    sealed class CardsWindow
    {
        readonly Window window;
        readonly WebView2 web;
        public event Action Closed;

        public CardsWindow(Pet pet, CoreWebView2Environment env, bool test)
        {
            web = new WebView2();
            window = new Window { Title = Lang.T("CrossPet 卡册") + (test ? " · " + Lang.T("测试模式") : ""), Width = 960, Height = WindowSize.FitHeight(700), MinWidth = 720, MinHeight = 520, Content = web, WindowStartupLocation = WindowStartupLocation.CenterScreen };
            window.Closed += (_, __) => Closed?.Invoke();
            window.Loaded += async (_, __) =>
            {
                await web.EnsureCoreWebView2Async(env);
                Pet.Map(web.CoreWebView2);   // 卡图、立绘都走 https://crosspet.data/（SpriteResources → CardPath / SpritePath）
                web.CoreWebView2.Settings.AreDefaultContextMenusEnabled = false;
                web.CoreWebView2.WebMessageReceived += (_, e) =>
                {
                    if (Store.Json.DeserializeObject(e.WebMessageAsJson) is Dictionary<string, object> msg)
                        try { pet.HandleCards(msg, Run); } catch (Exception ex) { Store.Log("卡册出错: " + ex); }
                };
                web.CoreWebView2.Navigate(Store.PageUrl("cards.html"));
            };
        }

        public void Show() { window.Show(); window.Activate(); }
        public void Close() => window.Close();
        void Run(string code) { try { web.CoreWebView2?.ExecuteScriptAsync(code); } catch { } }
    }

    sealed partial class Pet
    {
        CardsWindow cards;
        bool cardsBadge;   // 现在能领包：右键菜单写「卡册 ●」

        // ---------------- 备份（数据目录里的 cards.json，规则同 notebook.json）----------------
        static string CardsFile => Path.Combine(Store.Data, "cards.json");
        static void SaveCardsFile(Dictionary<string, object> store)
        {
            try { Store.WriteJson(CardsFile, store); } catch (Exception e) { Store.Log("保存卡册备份失败: " + e.Message); }
        }
        /// <summary>交给 restoreCards 的参数：文件里的 JSON 对象，没有 / 坏了就是 null</summary>
        static string SavedCardsJson() => Store.ReadJson(CardsFile) is Dictionary<string, object> d ? Store.Json.Serialize(d) : "null";

        /// <summary>装好的弹包：cards\&lt;弹&gt;\cards.json，读得了、是 JSON 对象才算；按弹号排（最新的在后）</summary>
        static List<object> CardSets()
        {
            var dir = Path.Combine(Store.Data, "cards");
            if (!Directory.Exists(dir)) return new List<object>();
            return Directory.GetDirectories(dir).Select(Path.GetFileName).OrderBy(n => n, StringComparer.Ordinal)
                .Select(n => (name: n, data: Store.ReadJson(Path.Combine(dir, n, "cards.json"))))
                .Where(x => x.data != null)
                .Select(x => (object)new Dictionary<string, object> { ["id"] = x.name, ["base"] = $"https://{Store.DataHost}/cards/{Uri.EscapeDataString(x.name)}/", ["data"] = x.data })
                .ToList();
        }

        bool cardsTest;   // 卡册窗口开的是测试模式（包和星屑不限，网页另存测试存档）

        void OpenCards(bool test)
        {
            if (cards != null && cardsTest != test) { cards.Close(); cards = null; }   // 开着的是另一种模式：关掉重开
            cardsTest = test;
            if (cards == null)
            {
                cards = new CardsWindow(this, env, test);
                cards.Closed += () => { cards = null; _ = RefreshCardsBadge(); };   // 关窗口时可能刚领过包：菜单上的点跟着更新
            }
            cards.Show();
        }

        /// <summary>cards.html 发来的：cardsReady → 先给备份、再给弹包；cardsStore → 写备份</summary>
        internal void HandleCards(Dictionary<string, object> m, Action<string> run)
        {
            if (m.TryGetValue("cardsReady", out var r) && r is bool ready && ready)
            {
                var payload = new Dictionary<string, object>
                {
                    ["sets"] = CardSets(), ["spriteBase"] = $"https://{Store.DataHost}/", ["lang"] = Lang.Current, ["test"] = cardsTest,
                    ["names"] = Characters().ToDictionary(c => c.id, c => (object)c.name),
                };
                if (current != null)
                {
                    var info = Store.ReadJson(Path.Combine(Store.Characters, current, "character.json"));
                    if (info != null && info.TryGetValue("accent", out var a) && a is string accent) payload["accent"] = accent;
                    var skin = Store.Skins != null && Store.Skins.TryGetValue(current, out var s) ? s as string ?? "" : "";
                    var images = CardImages.Of(Store.Characters, skin == "" ? current : skin, Store.DataHost);
                    if (!images.ContainsKey("idle")) images = CardImages.Of(Store.Characters, current, Store.DataHost);
                    if (images.TryGetValue("idle", out var idle)) payload["hero"] = idle;
                }
                run($"restoreCards({SavedCardsJson()}); setCards({Store.Json.Serialize(payload)})");
            }
            if (!cardsTest && m.TryGetValue("cardsStore", out var cs) && cs is Dictionary<string, object> store) SaveCardsFile(store);   // 测试模式不写真存档
        }

        /// <summary>菜单是每次右键现建的：先用上一次的结果，同时问一次桌宠页面，下次右键就是新的</summary>
        async System.Threading.Tasks.Task RefreshCardsBadge()
        {
            var r = await Eval("typeof cardsBadge === 'function' && cardsBadge()");
            cardsBadge = r == "true";
        }
    }
}
