using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using System.Windows;
using Forms = System.Windows.Forms;

namespace CrossPet
{
    /// <summary>显示语言。代码里只写简体，繁体在显示时按 web\zh-hant.js 转（规则和 app/web/lang.js 一致：从左往右，先找最长的词，再逐字）。
    /// 网页里的字由 lang.js 管，这里只管菜单、弹窗、窗口标题</summary>
    static class Lang
    {
        /// <summary>设置里选的：auto（跟随系统）/ zh-Hans / zh-Hant / en / ja</summary>
        public static string Choice => Store.Settings != null && Store.Settings.TryGetValue("language", out var v) && v is string s && (s == "zh-Hans" || s == "zh-Hant" || s == "en" || s == "ja") ? s : "auto";

        /// <summary>实际用的</summary>
        public static string Current
        {
            get
            {
                if (Choice != "auto") return Choice;
                return LangRule.ForSystem(CultureInfo.CurrentUICulture.Name);
            }
        }

        static Dictionary<char, char> chars;
        static Dictionary<string, object> words;
        static int longest = 1;

        static void Load()
        {
            if (chars != null) return;
            chars = new Dictionary<char, char>(); words = new Dictionary<string, object>();
            try
            {
                var json = File.ReadAllLines(Path.Combine(Store.Install, "web", "zh-hant.js"), Encoding.UTF8)[1];   // 第一行是 JS 赋值，第二行是 JSON
                var o = (Dictionary<string, object>)Store.Json.DeserializeObject(json);
                var c = (string)o["c"];
                for (var i = 0; i + 1 < c.Length; i += 2) chars[c[i]] = c[i + 1];
                words = (Dictionary<string, object>)o["p"];
                longest = words.Keys.Max(k => k.Length);
            }
            catch (Exception e) { Store.Log("读繁体转换表失败: " + e.Message); }
        }

        public static string T(string s)
        {
            if (string.IsNullOrEmpty(s)) return s;
            if (Current == "en") return English(s);
            if (Current == "ja") return Japanese(s);
            if (Current != "zh-Hant") return s;
            Load();
            var sb = new StringBuilder(s.Length);
            for (var i = 0; i < s.Length;)
            {
                object hit = null;
                var n = Math.Min(longest, s.Length - i);
                for (; n > 1; n--) if (words.TryGetValue(s.Substring(i, n), out hit)) break;
                if (n > 1) { sb.Append((string)hit); i += n; }
                else { sb.Append(chars.TryGetValue(s[i], out var t) ? t : s[i]); i++; }
            }
            return sb.ToString();
        }

        /// <summary>一种语言的词典：整句 + 句式</summary>
        sealed class Dict
        {
            public readonly Dictionary<string, string> Exact = new Dictionary<string, string>();
            public readonly List<(Regex re, List<string> idx, string outp)> Forms = new List<(Regex, List<string>, string)>();
        }
        static Dict en, ja;

        /// <summary>后面的文件盖住前面的</summary>
        static Dict LoadDict(params string[] files)
        {
            var d = new Dict();
            try
            {
                var table = new Dictionary<string, object>();
                foreach (var f in files)
                {
                    var text = File.ReadAllText(Path.Combine(Store.Install, "web", f), Encoding.UTF8);
                    foreach (var kv in (Dictionary<string, object>)Store.Json.DeserializeObject(text.Substring(text.IndexOf('\n') + 1))) table[kv.Key] = kv.Value;   // 第一行是 JS 赋值，后面是 JSON
                }
                var slot = new Regex(@"\{(\d)(#?)\}");
                foreach (var k in table.Keys.OrderByDescending(x => slot.Replace(x, "").Length).ThenBy(x => x, StringComparer.Ordinal))
                {
                    var slots = slot.Matches(k);
                    if (slots.Count == 0) { d.Exact[k] = (string)table[k]; continue; }
                    var pattern = new StringBuilder("^"); var idx = new List<string>(); var at = 0;
                    foreach (Match m in slots)
                    {
                        pattern.Append(Regex.Escape(k.Substring(at, m.Index - at))).Append(m.Groups[2].Length > 0 ? "([0-9.,:/]+)" : "(.+?)");
                        idx.Add(m.Groups[1].Value); at = m.Index + m.Length;
                    }
                    d.Forms.Add((new Regex(pattern + Regex.Escape(k.Substring(at)) + @"\z", RegexOptions.Singleline), idx, (string)table[k]));
                }
            }
            catch (Exception e) { Store.Log("读词典失败（" + string.Join("、", files) + "）: " + e.Message); }
            return d;
        }

        /// <summary>英文：web\en.js，规则和 lang.js 的 english() 一致；查不到的照旧显示简体</summary>
        public static string English(string s) => Lookup(s, en ?? (en = LoadDict("en.js")), "; ");

        /// <summary>日文：web\ja.js 盖在英文上面，日文还没翻的先显示英文</summary>
        public static string Japanese(string s) => Lookup(s, ja ?? (ja = LoadDict("en.js", "ja.js")), "；");

        static string Lookup(string s, Dict dict, string semi)
        {
            if (!s.Any(c => c >= '\u3400' && c <= '\u9fff')) return s;
            var core = s.Trim();
            if (dict.Exact.TryGetValue(core, out var hit)) return hit;
            foreach (var f in dict.Forms)
            {
                var m = f.re.Match(core);
                if (!m.Success) continue;
                var r = f.outp;
                for (var i = 0; i < f.idx.Count; i++) r = r.Replace("{" + f.idx[i] + "}", Lookup(m.Groups[i + 1].Value.Trim(), dict, semi));
                return r;
            }
            foreach (var (sep, join) in new[] { ("\n", "\n"), ("；", semi), (" · ", " · ") })
            {
                if (!s.Contains(sep)) continue;
                var cut = s.Split(new[] { sep }, StringSplitOptions.None);
                var done = cut.Select(x => Lookup(x, dict, semi)).ToArray();
                if (!done.SequenceEqual(cut)) return string.Join(join, done);
            }
            return s;
        }

        /// <summary>整个菜单（连子菜单）换成现在的语言</summary>
        public static void Menu(Forms.ToolStripItemCollection items)
        {
            foreach (Forms.ToolStripItem i in items)
            {
                i.Text = T(i.Text);
                if (i is Forms.ToolStripMenuItem m) Menu(m.DropDownItems);
            }
        }
    }

    /// <summary>盖住 System.Windows.MessageBox：弹窗的字按语言转，各处照常写 MessageBox.Show</summary>
    static class MessageBox
    {
        public static MessageBoxResult Show(string text, string caption = "CrossPet", MessageBoxButton button = MessageBoxButton.OK, MessageBoxImage icon = MessageBoxImage.None) =>
            System.Windows.MessageBox.Show(Lang.T(text), Lang.T(caption), button, icon);
    }
}
