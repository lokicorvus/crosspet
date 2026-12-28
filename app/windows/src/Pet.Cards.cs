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
        public bool Showing => window.IsVisible && window.WindowState != WindowState.Minimized;
        public event Action ShowingChanged;

        public CardsWindow(Pet pet, CoreWebView2Environment env, bool test)
        {
            // 卡册一直是深色：网页还没画出来时的底和 cards.html 的底色一样（#15131a），打开不闪白
            web = new WebView2 { DefaultBackgroundColor = System.Drawing.Color.FromArgb(0x15, 0x13, 0x1a) };
            window = new Window { Title = Lang.T("CrossPet 卡册") + (test ? " · " + Lang.T("测试模式") : ""), Width = 960, Height = WindowSize.FitHeight(700), MinWidth = 720, MinHeight = 520, Background = new System.Windows.Media.SolidColorBrush(System.Windows.Media.Color.FromRgb(0x15, 0x13, 0x1a)), Content = web, WindowStartupLocation = WindowStartupLocation.CenterScreen };
            window.StateChanged += (_, __) => ShowingChanged?.Invoke();
            window.Activated += (_, __) => ShowingChanged?.Invoke();   // 前台钩子不报自己的窗口，切回卡册要自己说
            // 选图片的窗口关掉后，键盘焦点停在外层窗口，网页收不到 Esc：交回给网页（会落在它原来的焦点上）
            window.Activated += (_, __) => window.Dispatcher.BeginInvoke(System.Windows.Threading.DispatcherPriority.Input, new Action(FocusWeb));
            // 焦点没交回去时 Esc 只到得了这里：转给网页（网页自己收到了就不会重复处理，见 cards.html 的 shellEscape）
            window.AddHandler(System.Windows.Input.Keyboard.KeyDownEvent, new System.Windows.Input.KeyEventHandler((_, e) =>
            {
                if (e.Key == System.Windows.Input.Key.Escape && !e.IsRepeat) Run("shellEscape()");
            }), true);
            WebWindow.Attach(window, web, env, "cards.html", json =>
            {
                if (Store.Json.DeserializeObject(json) is Dictionary<string, object> msg)
                    try { pet.HandleCards(msg, Run); } catch (Exception ex) { Store.Log("卡册出错: " + ex); }
            }, () => Closed?.Invoke());
        }

        public void Show() { window.Show(); window.Activate(); }
        public void FocusWeb()
        {
            if (!window.IsActive || web.CoreWebView2 == null) return;
            System.Windows.Input.Keyboard.ClearFocus();
            web.Focus();
        }
        public void Close() => window.Close();
        public void Js(string code) => Run(code);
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
            if (importingSave) return;
            try { Store.WriteJson(CardsFile, store); } catch (Exception e) { Store.Log("保存卡册备份失败: " + e.Message); }
        }
        /// <summary>交给 restoreCards 的参数：文件里的 JSON 对象，没有 / 坏了就是 null</summary>
        static string SavedCardsJson() => Store.ReadJson(CardsFile) is Dictionary<string, object> d ? Store.Json.Serialize(d) : "null";

        /// <summary>装好的弹包：cards\&lt;弹&gt;\cards.json，读得了、是 JSON 对象才算；按弹号排（最新的在后）</summary>
        static List<object> CardSets()
        {
            var dir = Path.Combine(Store.CardsRoot, "cards");
            if (!Directory.Exists(dir)) return new List<object>();
            return Directory.GetDirectories(dir).Select(Path.GetFileName).OrderBy(n => n, StringComparer.Ordinal)
                .Select(n => (name: n, data: Store.ReadJson(Path.Combine(dir, n, "cards.json"))))
                .Where(x => x.data != null)
                .Select(x => (object)new Dictionary<string, object> { ["id"] = x.name, ["base"] = $"https://{Store.DataHost}/cards/{Uri.EscapeDataString(x.name)}/", ["data"] = x.data })
                .ToList();
        }

        /// <summary>装着的弹包各是哪个版本：读 cards\&lt;弹&gt;\.crosspet-pack.json，没有记号的（以前手放进去的）算一次、写上</summary>
        static Dictionary<string, object> CardsInstalled(List<object> sets)
        {
            var installed = new Dictionary<string, object>();
            foreach (var set in sets.OfType<Dictionary<string, object>>())
                if (PackStore.InstalledVersion(Path.Combine(Store.CardsRoot, "cards", (string)set["id"])) is string v) installed[(string)set["id"]] = v;
            return installed;
        }

        bool cardsTest;   // 卡册窗口开的是测试模式（包和星屑不限，网页另存测试存档）
        readonly Dictionary<string, Dictionary<string, object>> cardsPackStates = new Dictionary<string, Dictionary<string, object>>();   // 每个弹最后一条下载状态：窗口关着也记着，重新打开时补给页面

        internal void OpenCards(bool test)
        {
            if (cards != null && cardsTest != test) { cards.Close(); cards = null; }   // 开着的是另一种模式：关掉重开
            cardsTest = test;
            if (cards == null)
            {
                cards = new CardsWindow(this, env, test);
                cards.ShowingChanged += ApplyLayer;
                cards.Closed += () => { StopSound("cardSounds"); cards = null; ApplyLayer(); _ = RefreshCardsBadge(); };   // 关窗口时可能刚领过包：菜单上的点跟着更新
            }
            cards.Show();
            ApplyLayer();
        }

        /// <summary>交给 setCards 的：装好的弹、各自的版本、程序版本（页面拿它挑能下的弹）、看图的地址和当前角色</summary>
        Dictionary<string, object> CardsPayload()
        {
            var sets = CardSets();
            var payload = new Dictionary<string, object>
            {
                ["sets"] = sets, ["installed"] = CardsInstalled(sets), ["app"] = Store.Version, ["folderMissing"] = CardsMissing,
                ["spriteBase"] = $"https://{Store.DataHost}/", ["lang"] = Lang.Current, ["test"] = cardsTest,
                ["names"] = Characters().ToDictionary(c => c.id, c => (object)c.name),
            };
            if (!cardsTest && Environment.GetEnvironmentVariable("CROSSPET_COMMUNITY_LOCAL") is string local)
                payload["communityLocal"] = local;
            if (current != null)
            {
                var info = Store.ReadJson(Path.Combine(Store.Characters, current, "character.json"));
                if (info != null && info.TryGetValue("accent", out var a) && a is string accent) payload["accent"] = accent;
            }
            return payload;
        }

        /// <summary>cards.html 发来的：cardsReady → 先给备份、再给弹包，再补上窗口关着时的下载状态；cardsStore → 写备份；
        /// cardsIndex → 取弹包索引；packGet / packCancel → 只收卡册的（kind 是 cards）</summary>
        internal void HandleCards(Dictionary<string, object> m, Action<string> run)
        {
            if (m.TryGetValue("cardSound", out var sound) && sound is string cue) { CardSound(cue); return; }
            if (m.TryGetValue("cardsReady", out var r) && r is bool ready && ready)
            {
                var states = cardsPackStates.Keys.OrderBy(k => k, StringComparer.Ordinal).Select(k => $"; packState({Store.Json.Serialize(cardsPackStates[k])})");
                run(AdoptSaveCode() + $"restoreCards({SavedCardsJson()}); setCards({Store.Json.Serialize(CardsPayload())})" + string.Concat(states));
            }
            if (!cardsTest && m.TryGetValue("cardsStore", out var cs) && cs is Dictionary<string, object> store) SaveCardsFile(store);   // 测试模式不写真存档
            if (m.TryGetValue("cardsIndex", out var ci) && ci is bool index && index) FetchCardsIndex();
            if (m.TryGetValue("cardsFocus", out var fo) && fo is true) After(100, () => cards?.FocusWeb());   // 等选图片的窗口收完尾
            if (m.TryGetValue("cardFolder", out var cf) && cf is true) OpenSettings("general");
            HandlePackRequest(m, "cards");
        }

        /// <summary>取弹包索引交给页面：setCardsIndex(&lt;JSON 对象&gt;)，取不到、不是 JSON 对象就是 null。15 秒超时</summary>
        async void FetchCardsIndex()
        {
            var name = VersionRule.CardsIndexName(Store.Version);
            var json = "null";
            try
            {
                using (var cancel = new System.Threading.CancellationTokenSource(TimeSpan.FromSeconds(15)))
                using (var res = await packHttp.GetAsync($"{PackBase(Repo)}/packs/{name}", cancel.Token))
                {
                    if (res.IsSuccessStatusCode && Store.Json.DeserializeObject(await res.Content.ReadAsStringAsync()) is Dictionary<string, object> d) json = Store.Json.Serialize(d);
                }
            }
            catch { }
            if (json == "null") Store.Log($"弹包索引 {name} 取不到");
            cards?.Js($"setCardsIndex({json})");
        }

        /// <summary>弹包的下载状态（界面线程）：记下每个弹最后一条；窗口开着就转给页面。
        /// 装好了先把新的弹交给页面（setCards），再报 done——页面收到 done 时这个弹已经在了</summary>
        void CardsPackChanged(Dictionary<string, object> m)
        {
            var id = (string)m["id"]; var state = (string)m["state"];
            if (state != "downloading") Store.Log($"弹包 {id}：{state} {(m.TryGetValue("error", out var e) ? e : "")}");
            cardsPackStates[id] = m;
            if (state == "done") MeasureCards();   // 设置页显示占多大
            if (cards == null) return;   // 窗口关着：下载照样继续，打开时再补
            if (state == "done") cards.Js($"setCards({Store.Json.Serialize(CardsPayload())})");
            cards.Js($"packState({Store.Json.Serialize(m)})");
        }

        /// <summary>菜单是每次右键现建的：先用上一次的结果，同时问一次桌宠页面，下次右键就是新的</summary>
        async System.Threading.Tasks.Task RefreshCardsBadge()
        {
            var r = await Eval("typeof cardsBadge === 'function' && cardsBadge()");
            cardsBadge = r == "true";
        }
    }
}
