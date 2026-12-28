using System;
using System.Collections.Generic;
using System.Linq;
using System.IO;
using System.Text.RegularExpressions;
using System.Windows;
using Microsoft.Web.WebView2.Wpf;
using Forms = System.Windows.Forms;

namespace CrossPet
{
    sealed partial class Pet
    {
        // 使用自己的消息通道，窗口只接收内置页面的声明式视图，不加载插件脚本。
        sealed class PluginPanel
        {
            public Window Window;
            public WebView2 Web;
            public bool Ready;
            public string Model;

            public void Paint()
            {
                if (Ready) Web.CoreWebView2?.ExecuteScriptAsync($"renderPanel({Model})");
            }
        }

        readonly Dictionary<string, PluginPanel> pluginWindows = new Dictionary<string, PluginPanel>();
        readonly List<(string key, string label, string group)> pluginMenu = new List<(string, string, string)>();

        void ResetPluginPanels()
        {
            pluginMenu.Clear();
            foreach (var panel in pluginWindows.Values.ToArray()) panel.Window.Close();
        }

        void PluginMessage(object msg) => Js($"pluginUIMessage({Store.Json.Serialize(msg)})");

        void AppendPluginMenu(Forms.ContextMenuStrip menu)
        {
            if (pluginMenu.Count == 0) return;
            var group = new Forms.ToolStripMenuItem("插件");
            var submenus = new Dictionary<string, Forms.ToolStripMenuItem>();
            foreach (var entry in pluginMenu)
            {
                var item = new Forms.ToolStripMenuItem(entry.label.Replace("&", "&&"));
                item.Click += (_, __) =>
                {
                    if (pluginMenu.Contains(entry)) PluginMessage(new { op = "menu", key = entry.key });
                };
                if (string.IsNullOrEmpty(entry.group)) { group.DropDownItems.Add(item); continue; }
                if (!submenus.TryGetValue(entry.group, out var sub))
                {
                    sub = new Forms.ToolStripMenuItem(entry.group.Replace("&", "&&"));
                    submenus[entry.group] = sub;
                    group.DropDownItems.Add(sub);
                }
                sub.DropDownItems.Add(item);
            }
            menu.Items.Add(group);
        }

        static void PanelImages(Dictionary<string, object> model)
        {
            if (!model.TryGetValue("blocks", out var value) || !(value is object[] blocks)) return;
            int count = 0;
            foreach (var b in blocks.OfType<Dictionary<string, object>>())
            {
                if (!b.TryGetValue("type", out var t) || !Equals(t, "image")) continue;
                b.Remove("data");
                if (++count > 8 || !b.TryGetValue("file", out var path) || !(path is string file)
                    || !Regex.IsMatch(file, @"\A(?:plugins/[a-zA-Z0-9_-]{1,64}/assets/[a-zA-Z0-9_-]{1,80}\.(?:png|jpg|jpeg|webp)|characters/[a-zA-Z0-9_-]{1,80}/avatar\.webp)\z")) continue;
                try
                {
                    string current = Store.Data;
                    foreach (string part in file.Split('/'))
                    {
                        current = Path.Combine(current, part);
                        if ((File.GetAttributes(current) & FileAttributes.ReparsePoint) != 0)
                            throw new IOException("link");
                    }
                    var length = new FileInfo(current).Length;
                    if (length < 1 || length > 262144) continue;
                    var bytes = File.ReadAllBytes(current);
                    if (bytes.Length == length) b["data"] = Convert.ToBase64String(bytes);
                }
                catch (IOException) { }
                catch (UnauthorizedAccessException) { }
            }
        }

        void HandlePluginUI(Dictionary<string, object> msg)
        {
            if (!msg.TryGetValue("op", out var action) || !(action is string op)) return;
            if (op == "menu")
            {
                pluginMenu.Clear();
                if (msg.TryGetValue("entries", out var entries) && entries is object[] list)
                    foreach (var item in list.OfType<Dictionary<string, object>>())
                        if (item.TryGetValue("key", out var k) && k is string key &&
                            item.TryGetValue("label", out var l) && l is string label)
                            pluginMenu.Add((key, label, item.TryGetValue("group", out var g) && g is string gs ? gs : ""));
                return;
            }
            if (!msg.TryGetValue("token", out var id) || !(id is string token) || token.Length == 0) return;
            pluginWindows.TryGetValue(token, out var panel);
            if (op == "close") { panel?.Window.Close(); return; }
            if (op == "focus")
            {
                if (panel == null) return;
                if (panel.Window.WindowState == WindowState.Minimized) panel.Window.WindowState = WindowState.Normal;
                panel.Window.Activate();
                return;
            }
            if ((op != "open" && op != "update") || !msg.TryGetValue("view", out var model) ||
                !(model is Dictionary<string, object>)) return;
            PanelImages((Dictionary<string, object>)model);
            var data = Store.Json.Serialize(model);
            if (panel != null) { panel.Model = data; panel.Paint(); return; }
            if (op != "open" || !msg.TryGetValue("title", out var title) || !(title is string caption)) return;

            var view = new WebView2();
            var window = new Window {
                Title = caption, Width = 460, Height = WindowSize.FitHeight(590),
                MinWidth = 340, MinHeight = 280, Content = view, WindowStartupLocation = WindowStartupLocation.CenterScreen
            };
            panel = new PluginPanel { Window = window, Web = view, Model = data };
            pluginWindows.Add(token, panel);
            bool Current() => pluginWindows.TryGetValue(token, out var same) && same == panel;
            WebWindow.Attach(window, view, env, "plugin-panel.html", json =>
            {
                if (!Current()) return;
                try
                {
                    if (Store.Json.DeserializeObject(json) is Dictionary<string, object> body)
                        PluginMessage(new { op = "action", token, body });
                }
                catch { Store.Log("插件面板操作格式错误"); }
            }, () =>
            {
                if (!Current()) return;
                pluginWindows.Remove(token);
                PluginMessage(new { op = "closed", token });
            }, () =>
            {
                if (!Current()) return;
                panel.Ready = true;
                panel.Paint();
            });
            window.Show();
            window.Activate();
        }
    }
}
