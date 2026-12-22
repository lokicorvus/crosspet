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
        // ---------------- 菜单 ----------------
        void FillMenu(Forms.ContextMenuStrip menu, bool developer, string surface = "main")
        {
            menu.Items.Clear();
            Forms.ToolStripMenuItem Item(string text, Action click, bool? check = null)
            {
                var i = new Forms.ToolStripMenuItem(text);
                if (check.HasValue) i.Checked = check.Value;
                i.Click += (_, __) => { try { click(); } catch (Exception e) { Store.Log("菜单出错: " + e); } };
                return i;
            }
            void Sep() => menu.Items.Add(new Forms.ToolStripSeparator());

            if (latestRelease is var (tag, url))
            {
                if (CanSelfUpdate) menu.Items.Add(Item(updating ? $"⬆️ 正在更新到 {tag}…" : $"⬆️ 更新到 {tag}", () => _ = SelfUpdate()));
                else menu.Items.Add(Item($"⬆️ 有新版本 {tag}，点这里下载", () => Open(url)));
                Sep();
            }
            menu.Items.Add(Item("摸摸头", () => Js("handleClick('pat')")));
            menu.Items.Add(Item("戳一下", () => Js("handleClick('poke')")));
            menu.Items.Add(Item("我们的小本子", OpenOwnNotebook));
            menu.Items.Add(Item(cardsBadge ? "卡册 ●" : "卡册", () => OpenCards(false)));
            _ = RefreshCardsBadge();
            var eggItem = Item("召唤彩蛋", () => Js("playEgg(true)"));
            eggItem.Enabled = eggAllowed;   // 有别的桌宠在场时不演彩蛋（页面发 eggAllowed:false）
            menu.Items.Add(eggItem);
            // 多桌宠：集合不受开关限制，一直在；正集合着（包括叫了一只出来）时多一项「解散」，「集合！」把还没来的都叫来
            menu.Items.Add(Item("集合！", GatherCompanions));
            if (pageGathering) menu.Items.Add(Item("解散", DismissCompanions));
            // 叫她出来：只叫一个角色来陪着（不用两个 AI 同时干活）。主桌宠演着的不列，已经站着的打勾、点不了（送走用她的「让她先回去」）
            var others = Characters().Where(c => c.id != current).ToList();
            if (others.Count > 0)
            {
                var standing = new HashSet<string>(companions.Values.Select(c => c.Character));
                var call = new Forms.ToolStripMenuItem("叫她出来");
                foreach (var (id, name) in others)
                {
                    var cid = id;
                    var item = Item(name, () => CallCompanion(cid));
                    if (standing.Contains(id)) { item.Checked = true; item.Enabled = false; }
                    call.DropDownItems.Add(item);
                }
                menu.Items.Add(call);
            }
            if ((CodexResets && current == "gpt") || (GeminiResets && current == "gemini")) menu.Items.Add(Item("会重置吗？", () => Js("askReset()")));
            Sep();
            // 右键直接换（用户要回来的）：一项一套，有别的衣服（皮肤）的角色展开成几项：「DeepSeek · 女仆装」「DeepSeek · Claude 卫衣」。
            // 最下面「看图选…」打开角色窗口（卡片墙）
            if (Characters().Count > 1)
            {
                var switchTo = new Forms.ToolStripMenuItem("换角色");
                foreach (var (id, name) in Characters())
                {
                    var cid = id;
                    if (Store.SkinChoices.TryGetValue(id, out var skins) && skins.Count > 0)
                    {
                        var worn = Store.Skins != null && Store.Skins.TryGetValue(id, out var w) ? w as string ?? "" : "";
                        var baseName = Store.BaseOutfit.TryGetValue(id, out var bo) && bo != null ? bo : "原版";
                        switchTo.DropDownItems.Add(Item($"{name} · {baseName}", () => { PickedByHand(); Wear(cid, ""); SwitchTo(cid, "skin", ""); }, cid == current && worn == ""));
                        foreach (var (sid, sname) in skins) { var k = sid; switchTo.DropDownItems.Add(Item($"{name} · {sname}", () => { PickedByHand(); Wear(cid, k); SwitchTo(cid, "skin", k); }, cid == current && worn == k)); }
                    }
                    else switchTo.DropDownItems.Add(Item(name, () => { PickedByHand(); SwitchTo(cid, "manual", "menu"); }, cid == current));
                }
                switchTo.DropDownItems.Add(new Forms.ToolStripSeparator());
                switchTo.DropDownItems.Add(Item("看图选…", OpenCharacterWindow));
                menu.Items.Add(switchTo);
                Sep();
            }
            var pluginUmbrella = BuildPluginMenu(surface, surface == "tray" ? null : current, code => Js(code));
            if (pluginUmbrella != null) { menu.Items.Add(pluginUmbrella); Sep(); }
            var layer = new Forms.ToolStripMenuItem("显示层级");
            foreach (var (mode, title) in new[] { ("always", "始终在最上层"), ("ai", "跟着 AI（用 AI 时才浮在最上层）"), ("normal", "普通窗口（不置顶）") })
            {
                var m = mode;
                layer.DropDownItems.Add(Item(title, () => { Store.Settings["layer"] = m; Store.SaveSettings(); ApplyLayer(); }, LayerMode == m));
            }
            menu.Items.Add(layer);
            menu.Items.Add(Item("设置…", () => OpenSettings()));
            menu.Items.Add(Item("反馈问题…", OpenFeedback));
            if (developer)
            {
                menu.Items.Add(Item("开发者控制台…", OpenDev));
                menu.Items.Add(Item("卡册（测试模式）", () => OpenCards(true)));   // 包和星屑不限、另存测试存档
                menu.Items.Add(Item("测试渲染失败并重启…", () =>
                {
                    if (MessageBox.Show("这会主动触发渲染失败的恢复流程，桌宠及设置窗口会关闭，然后尝试自动重开。是否继续？",
                        "CrossPet 开发测试", MessageBoxButton.YesNo, MessageBoxImage.Warning) == MessageBoxResult.Yes)
                        Program.InjectRenderFailure();
                }));
            }
            menu.Items.Add(Item("回到右下角", Recenter));
            // 藏着时（只能从托盘打开菜单）写成「取消隐藏」、点了叫她回来。以前一直是「暂时隐藏」、点了还是藏着，
            // 只有快捷键、「回到右下角」、双击托盘能叫回来，看不出来（1.4.0 用户反馈：暂时隐藏之后不出来了）
            var hiddenNow = concealed;   // 按打开菜单这一刻算：点托盘会让全屏程序退到后面，点下去时她可能已经自己出来了
            var hideTitle = hiddenNow ? "取消隐藏" : "暂时隐藏";
            menu.Items.Add(Item(HotkeyLabel != null ? $"{hideTitle}（{HotkeyLabel}）" : hideTitle, () => SetUserHidden(!hiddenNow)));
            Sep();
            menu.Items.Add(Item("退出 CrossPet", UserQuit));
            Lang.Menu(menu.Items);
        }
        // ---- 插件菜单契约 v1.1 §10：快照 → 原生菜单树（伞/根/灰显/递归/点击回路） ----
        // surface: main/companion/tray；clickCharacter: 点击事件带的角色（tray 传 null）；js: 发往主页面
        internal Forms.ToolStripMenuItem BuildPluginMenu(string surface, string clickCharacter, Action<string> js)
        {
            string Pick(object label)
            {
                if (label is string s) return s;
                if (label is Dictionary<string, object> m)
                {
                    if (m.TryGetValue(Lang.Current, out var v) && v is string t) return t;
                    if (m.TryGetValue("zh-Hans", out var z) && z is string z2) return z2;
                    foreach (var x in m.Values) if (x is string t2) return t2;
                }
                return "";
            }
            string Trunc(string s)
            {
                var si = new System.Globalization.StringInfo(s);
                return si.LengthInTextElements > 10 ? si.SubstringByTextElements(0, 9) + "…" : s;
            }
            bool InScope(Dictionary<string, object> it)
            {
                if (!it.TryGetValue("scope", out var sc) || sc == null) return surface != "tray";
                return sc is System.Collections.IEnumerable en && en.Cast<object>().Contains(surface);
            }
            var rows = pluginSnapshot.OfType<Dictionary<string, object>>().ToList();
            var withMenu = rows.Where(r => r.TryGetValue("menu", out var m)
                && m is System.Collections.IEnumerable en0
                && en0.Cast<object>().OfType<Dictionary<string, object>>().Any(InScope)).ToList();
            if (withMenu.Count == 0) return null;   // MENU-04：伞条件
            var umbrella = new Forms.ToolStripMenuItem("插件");
            foreach (var r in withMenu.OrderBy(r => Pick(r.TryGetValue("name", out var n) ? n : r["id"])))
            {
                var items = ((System.Collections.IEnumerable)r["menu"]).Cast<object>().OfType<Dictionary<string, object>>().Where(InScope).ToList();
                var rootEnabled = (r.TryGetValue("state", out var st) ? st as string : "") == "enabled";
                var root = new Forms.ToolStripMenuItem(Trunc(Pick(r.TryGetValue("name", out var n2) ? n2 : r["id"]))) { Enabled = rootEnabled };
                var rootId = r["id"] as string;
                Forms.ToolStripItem Node(Dictionary<string, object> it, List<object> path)
                {
                    if (it.TryGetValue("separator", out var sv) && sv is bool sb && sb) return new Forms.ToolStripSeparator();
                    var id = it["id"] as string;
                    var myPath = new List<object>(path) { id };
                    var node = new Forms.ToolStripMenuItem(Pick(it.TryGetValue("label", out var lb) ? lb : id));
                    if (it.TryGetValue("checked", out var cv) && cv is bool cb) node.Checked = cb;
                    node.Enabled = rootEnabled && !(it.TryGetValue("disabled", out var dv) && dv is bool db && db);
                    var kids = items.Where(x => (x.TryGetValue("parent", out var pp) ? pp as string : null) == id)
                        .OrderBy(x => x.TryGetValue("order", out var ov) && ov is double od ? od : 0).ThenBy(x => Pick(x.TryGetValue("label", out var l2) ? l2 : x["id"])).ToList();
                    if (kids.Count == 0)
                    {
                        var payload = Store.Json.Serialize(new Dictionary<string, object>
                        {
                            ["name"] = "ui.menuClick",
                            ["data"] = new Dictionary<string, object> { ["menuId"] = id, ["path"] = myPath, ["character"] = clickCharacter, ["surface"] = surface },
                        });
                        node.Click += (_, __) => { try { js($"PluginRuntime.dispatch({payload})"); } catch (Exception e) { Store.Log("菜单出错: " + e); } };
                    }
                    else foreach (var k in kids) node.DropDownItems.Add(Node(k, myPath));
                    return node;
                }
                foreach (var it in items.Where(x => !x.TryGetValue("parent", out var pp) || pp == null)
                    .OrderBy(x => x.TryGetValue("order", out var ov) && ov is double od ? od : 0).ThenBy(x => Pick(x.TryGetValue("label", out var l2) ? l2 : x["id"])))
                    root.DropDownItems.Add(Node(it, new List<object> { rootId }));
                umbrella.DropDownItems.Add(root);
            }
            return umbrella;
        }
    }
}
