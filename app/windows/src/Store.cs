using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Web.Script.Serialization;
using System.Windows.Threading;

namespace CrossPet
{
    /// <summary>目录、设置、日志、内置资源同步、角色清单。和 macOS 版 / docs/windows.md 的约定一致。</summary>
    static class Store
    {
        public static readonly string Install = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\', '/');
        public static readonly string Data = Env("CROSSPET_DATA_DIR") ??
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "CrossPet");
        public static readonly string State = Env("CROSSPET_STATE_DIR") ?? Path.Combine(Data, "state");
        public static readonly string Codex = Env("CODEX_HOME") ??
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".codex");
        /// <summary>卡册卡图的根目录（下面是 cards\&lt;弹&gt;\）：默认跟着程序走，放在安装目录，不占 C 盘的用户目录。</summary>
        public static readonly string CardsRoot = Env("CROSSPET_CARDS_DIR") ?? Install;
        public static string Characters => Path.Combine(Data, "characters");
        public static string Plugins => Path.Combine(Data, "plugins");

        /// <summary>1.4.4 把卡图下载在数据目录\cards；现在放安装目录。新位置还没有、旧位置有，就搬过去。
        /// 同盘直接改名；跨盘先复制到 cards.migrating，齐了再改名、删旧的。哪步失败都留着旧的，下次启动再试</summary>
        public static void MigrateCards()
        {
            var from = Path.Combine(Data, "cards");
            var to = Path.Combine(CardsRoot, "cards");
            try
            {
                if (!Directory.Exists(from) || Directory.Exists(to)) return;
                if (string.Equals(Path.GetFullPath(from).TrimEnd('\\'), Path.GetFullPath(to).TrimEnd('\\'), StringComparison.OrdinalIgnoreCase)) return;
                Directory.CreateDirectory(CardsRoot);
                if (string.Equals(Path.GetPathRoot(Path.GetFullPath(from)), Path.GetPathRoot(Path.GetFullPath(to)), StringComparison.OrdinalIgnoreCase))
                {
                    Directory.Move(from, to);
                }
                else
                {
                    var tmp = to + ".migrating";
                    if (Directory.Exists(tmp)) Directory.Delete(tmp, true);   // 上次复制到一半
                    CopyTree(from, tmp);
                    Directory.Move(tmp, to);
                    try { Directory.Delete(from, true); } catch (Exception e) { Log("卡图已搬到安装目录，旧的没删掉: " + e.Message); }
                }
                Log($"卡图已从 {from} 搬到 {to}");
            }
            catch (Exception e) { Log("搬卡图失败，下次启动再试: " + e.Message); }
        }

        static void CopyTree(string from, string to)
        {
            Directory.CreateDirectory(to);
            foreach (var f in Directory.GetFiles(from)) File.Copy(f, Path.Combine(to, Path.GetFileName(f)), true);
            foreach (var d in Directory.GetDirectories(from)) CopyTree(d, Path.Combine(to, Path.GetFileName(d)));
        }
        public static string Feedback => Path.Combine(Data, "dev-feedback.md");
        public static string AppMap => Path.Combine(Data, "windows-apps.json");
        public static string Python => Path.Combine(Install, "python", "python.exe");
        public static string Version => ReadText(Path.Combine(Install, "VERSION"))?.Trim() ?? "0";

        /// <summary>是不是用 Setup 安装器装的这一份：安装器把 CrossPet.exe 的位置记在这个文件里。Setup 版不走 ZIP 的一键更新</summary>
        public static bool SetupManaged => string.Equals(
            ReadText(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "CrossPet", "windows-install-path.txt"))?.Trim(),
            Path.Combine(Install, "CrossPet.exe"), StringComparison.OrdinalIgnoreCase);

        // 网页从两个虚拟域名读文件：程序自带的网页 https://crosspet.app/（安装目录\web，文件夹映射）
        // 和角色立绘 https://crosspet.data/characters/…（数据目录，用户可以改；程序自己读文件交出去，见 SpriteResources）
        public const string AppHost = "crosspet.app", DataHost = "crosspet.data";
        public static string PageUrl(string page) => $"https://{AppHost}/{page}";

        public static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };

        static string Env(string name) { var v = Environment.GetEnvironmentVariable(name); return string.IsNullOrWhiteSpace(v) ? null : v; }
        public static string ReadText(string path) { try { return File.ReadAllText(path); } catch { return null; } }

        public static Dictionary<string, object> ReadJson(string path)
        {
            var text = ReadText(path);
            if (text == null) return null;
            try { return Json.DeserializeObject(text.TrimStart('﻿')) as Dictionary<string, object>; } catch { return null; }
        }

        public static void WriteJson(string path, object data)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(path));
            var tmp = path + ".tmp";
            File.WriteAllText(tmp, Json.Serialize(data));
            if (File.Exists(path)) File.Replace(tmp, path, null); else File.Move(tmp, path);
        }

        public static void Log(string text)
        {
            try
            {
                Directory.CreateDirectory(Data);
                var file = Path.Combine(Data, "windows.log");
                if (File.Exists(file) && new FileInfo(file).Length > 1_000_000) File.Delete(file);
                File.AppendAllText(file, DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss ") + text + "\r\n");
            }
            catch { }
        }

        // ---- 设置 ----
        public static Dictionary<string, object> Settings = new Dictionary<string, object>();
        static string SettingsFile => Path.Combine(Data, "settings.json");
        public static void LoadSettings()
        {
            Settings = ReadJson(SettingsFile) ?? new Dictionary<string, object>();
            if (!Settings.ContainsKey("followApps")) Settings["followApps"] = true;
            if (!Settings.ContainsKey("followEvents")) Settings["followEvents"] = true;
            if (!(Settings.TryGetValue("names", out var n) && n is Dictionary<string, object>)) Settings["names"] = new Dictionary<string, object>();
        }
        // 滑块和窗口位置要马上生效，但 0.2 秒缩放动画会逐帧改位置。主、副窗口共用一只 UI 计时器，
        // 等最后一次变动落盘；中途改了其他设置，立即保存的那次已经包含最新位置。
        static DispatcherTimer pendingSave;
        public static void ScheduleSettingsSave()
        {
            if (pendingSave == null)
            {
                pendingSave = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(250) };
                pendingSave.Tick += (_, __) => FlushSettings();
            }
            pendingSave.Stop();
            pendingSave.Start();
        }
        public static void FlushSettings()
        {
            if (pendingSave?.IsEnabled == true) SaveSettings();
        }
        public static void SaveSettings()
        {
            pendingSave?.Stop();
            try { WriteJson(SettingsFile, Settings); } catch (Exception e) { Log("保存设置失败: " + e.Message); }
        }
        public static bool Flag(string key) => Settings.TryGetValue(key, out var v) && v is bool b && b;
        /// <summary>点她打开对应应用：double 双击（默认，单击摸头）/ single 单击 / off 关</summary>
        public static string AppClick => Settings.TryGetValue("appClick", out var v) && v is string s && (s == "single" || s == "off") ? s : "double";
        public static Dictionary<string, object> Names => (Dictionary<string, object>)Settings["names"];

        /// <summary>随程序走的皮肤目录：有哪些皮肤、哪个版本、下载哪个文件。没有是 null</summary>
        public static Dictionary<string, object> SkinCatalog() => ReadJson(Path.Combine(Install, "web", "skins", "catalog.json"));
        public static Dictionary<string, string> CatalogVersions(Dictionary<string, object> catalog) =>
            (catalog.TryGetValue("skins", out var v) && v is object[] list ? list : new object[0]).OfType<Dictionary<string, object>>()
                .Where(s => s.TryGetValue("id", out var i) && i is string && s.TryGetValue("version", out var n) && n is string)
                .ToDictionary(s => (string)s["id"], s => (string)s["version"]);

        /// <summary>
        /// 内置角色仅同步变化的资源，用户自己加的角色文件夹不动；
        /// 钩子脚本复制到数据目录；前台程序 → 角色的对照表第一次才放，之后用户改了就留着。
        /// </summary>
        public static void SyncResources()
        {
            Directory.CreateDirectory(Characters);
            // 插件目录不可用时仍要能启动桌宠和打开设置。
            try { Directory.CreateDirectory(Plugins); }
            catch (Exception e) when (e is IOException || e is UnauthorizedAccessException) { Log("无法创建本地插件目录"); }
            Directory.CreateDirectory(State);
            Directory.CreateDirectory(Path.Combine(Data, "events"));   // 钩子 / 插件的事件记录（反馈用）；Claude Code 的 mod 只能写文件、不能建文件夹
            var src = Path.Combine(Install, "characters");
            var catalog = SkinCatalog(); var versions = catalog == null ? null : CatalogVersions(catalog);
            foreach (var dir in Directory.GetDirectories(src))
            {
                var dst = Path.Combine(Characters, Path.GetFileName(dir));
                try { ResourceSync.Character(dir, dst, versions); }
                catch (Exception e) { Log("同步角色失败 " + dir + ": " + e.Message); }
            }
            // 下面这些复制失败（文件被别的程序占着）只记一笔：旧的那份还能用，不能因为一个说明文件把桌宠拦在启动前
            // （更新失败回退后重开旧版本，characters\LICENSE.md 还被占着，整个启动就失败了）
            foreach (var md in Directory.GetFiles(src, "*.md"))
                try { ResourceSync.Text(md, Path.Combine(Characters, Path.GetFileName(md))); } catch (Exception e) { Log("同步说明文件失败 " + md + ": " + e.Message); }
            // 1.3.4 测试版 1 把网页同步到了 数据目录\web（后来不这么做了）：删掉这份用不上的拷贝
            try { var web = Path.Combine(Data, "web"); if (Directory.Exists(web)) Directory.Delete(web, true); } catch { }
            var hook = Path.Combine(Install, "integrations", "crosspet-hook.py");
            if (File.Exists(hook))
                try { ResourceSync.Text(hook, Path.Combine(Data, "crosspet-hook.py")); } catch (Exception e) { Log("同步钩子脚本失败: " + e.Message); }
            // 只更新已经接入过的 Cursor 桥，不给没装 Cursor 的用户新建这份文件
            var bridge = Path.Combine(Install, "integrations", "cursor", "crosspet-cursor-bridge.py");
            var bridgeCopy = Path.Combine(Data, "crosspet-cursor-bridge.py");
            if (File.Exists(bridge) && File.Exists(bridgeCopy))
                try { ResourceSync.Text(bridge, bridgeCopy); } catch (Exception e) { Log("更新 Cursor 桥接脚本失败: " + e.Message); }
            if (!File.Exists(AppMap)) File.Copy(Path.Combine(Install, "apps.json"), AppMap);
            else
            {
                // 新版本加的程序补进用户的对照表；用户改过、删成空值的不动
                var mine = ReadJson(AppMap);
                var bundled = ReadJson(Path.Combine(Install, "apps.json"));
                if (mine != null && bundled != null)
                {
                    var added = bundled.Keys.Where(k => !mine.Keys.Any(m => string.Equals(m, k, StringComparison.OrdinalIgnoreCase))).ToList();
                    foreach (var k in added) mine[k] = bundled[k];
                    if (added.Count > 0) try { WriteJson(AppMap, mine); } catch (Exception e) { Log("更新程序对照表失败: " + e.Message); }
                }
            }
        }

        /// <summary>扫描 characters/&lt;id&gt;/：character.json + 立绘；和 macOS 版 loadCharacters 一样的规则</summary>
        // 皮肤（另一套衣服）：character.json 里写 "skinOf": "<角色>"，不单独算角色；选了它，那个角色就用这套立绘，台词、动作逻辑照旧
        public static Dictionary<string, List<(string id, string name)>> SkinChoices = new Dictionary<string, List<(string, string)>>();
        public static Dictionary<string, string> BaseOutfit = new Dictionary<string, string>();   // 原版衣服叫什么（outfit，比如「女仆装」）
        public static Dictionary<string, object> Skins => Settings.TryGetValue("skins", out var v) && v is Dictionary<string, object> d ? d : null;

        // 立绘：<文件名去掉 -2、-3> 是姿态名，idle-blink 是眨眼帧（照着 idle 本身画的）
        static (Dictionary<string, List<string>> poses, string blink, string blinkBase) Sprites(string dir)
        {
            string id = Path.GetFileName(dir), pack = PackStore.StampedVersion(dir);
            var poses = new Dictionary<string, List<string>>();
            string blink = null, blinkBase = null;
            foreach (var f in Directory.GetFiles(dir).Where(f => f.EndsWith(".webp", StringComparison.OrdinalIgnoreCase) || f.EndsWith(".png", StringComparison.OrdinalIgnoreCase))
                                                      .OrderBy(f => Path.GetFileName(f), StringComparer.Ordinal))
            {
                var stem = Path.GetFileNameWithoutExtension(f);
                if (!CardImages.IsSprite(stem)) continue;   // 展示立绘只给设置页的卡片用
                var url = CardImages.Url(DataHost, id, f, pack);
                if (stem == "idle-blink") { blink = url; continue; }
                if (stem == "idle") blinkBase = url;
                var pose = stem.Split('-')[0];
                if (!poses.ContainsKey(pose)) poses[pose] = new List<string>();
                poses[pose].Add(url);
            }
            return (poses, blink, blinkBase);
        }

        public static Dictionary<string, object> Manifest()
        {
            var chars = new Dictionary<string, object>();
            var dirs = Directory.GetDirectories(Characters).OrderBy(d => d, StringComparer.Ordinal).ToList();
            SkinChoices = new Dictionary<string, List<(string, string)>>();
            var skinSprites = new Dictionary<string, (Dictionary<string, List<string>>, string, string)>();
            var skinInfo = new Dictionary<string, Dictionary<string, object>>();
            foreach (var dir in dirs)
            {
                var info = ReadJson(Path.Combine(dir, "character.json"));
                if (info == null || !(info.TryGetValue("skinOf", out var so) && so is string skinOf)) continue;
                var sp = Sprites(dir);
                if (!sp.poses.ContainsKey("idle")) continue;
                var sid = Path.GetFileName(dir);
                if (!SkinChoices.ContainsKey(skinOf)) SkinChoices[skinOf] = new List<(string, string)>();
                SkinChoices[skinOf].Add((sid, info.TryGetValue("skinName", out var sn) && sn is string n ? n : sid));
                skinSprites[sid] = sp;
                skinInfo[sid] = info;
            }
            foreach (var dir in dirs)
            {
                var info = ReadJson(Path.Combine(dir, "character.json"));
                if (info == null || info.ContainsKey("skinOf")) continue;
                var id = Path.GetFileName(dir);
                var (poses, blink, blinkBase) = Sprites(dir);
                if (Skins != null && Skins.TryGetValue(id, out var chosen) && chosen is string skin && skinSprites.TryGetValue(skin, out var alt)
                    && SkinChoices.TryGetValue(id, out var list) && list.Any(x => x.id == skin))
                {
                    (poses, blink, blinkBase) = alt;
                    info["skin"] = skin;   // 网页据此挑彩蛋（有的彩蛋只在穿某件衣服时出现）
                    // 皮肤可以有自己的台词 / 登场招呼：写了的覆盖原版，没写的照旧
                    if (skinInfo[skin].TryGetValue("lines", out var ol) && ol is Dictionary<string, object> own)
                    {
                        var lines = info.TryGetValue("lines", out var bl) && bl is Dictionary<string, object> b0 ? b0 : new Dictionary<string, object>();
                        foreach (var kv2 in own) lines[kv2.Key] = kv2.Value;
                        info["lines"] = lines;
                    }
                    if (skinInfo[skin].TryGetValue("greeting", out var g)) info["greeting"] = g;
                }
                var egg = info.TryGetValue("egg", out var e) && e is bool b && b;
                if (egg ? !poses.ContainsKey("pop") : !(poses.ContainsKey("idle") || poses.ContainsKey("default"))) continue;
                if (!egg) BaseOutfit[id] = info.TryGetValue("outfit", out var o) ? o as string : null;
                if (!egg && Names.TryGetValue(id, out var custom) && custom is string s && s.Trim() != "") info["name"] = s.Trim();
                if (!egg) info["skinIds"] = SkinChoices.TryGetValue(id, out var owned) ? owned.Select(x => x.id).ToArray() : new string[0];   // 装好的皮肤：随机换衣服从这里挑
                info["poses"] = poses; info["blink"] = blink; info["blinkBase"] = blinkBase;
                chars[id] = info;
            }
            return new Dictionary<string, object> { ["characters"] = chars };
        }

        static string PluginStateFile => Path.Combine(Data, "plugins-state.json");
        public static void SavePluginState(string text) { try { PluginState.Write(PluginStateFile, text); } catch (Exception e) { Log("保存插件备份失败: " + e.Message); } }
        /// <summary>交给 restorePlugins 的参数：原文、null（没有这个文件）或 false（有但读不到）</summary>
        public static string PluginStateArg()
        {
            var text = PluginState.Read(PluginStateFile, out var failed);
            if (failed) Log("插件备份暂时读不到");
            return failed ? "false" : text == null ? "null" : Json.Serialize(text);
        }

        public static List<object> PluginList()
        {
            var list = new List<object>();
            string[] folders;
            try
            {
                if (!Directory.Exists(Plugins) || (File.GetAttributes(Plugins) & FileAttributes.ReparsePoint) != 0) return list;
                folders = Directory.GetDirectories(Plugins);
            }
            catch (Exception e) when (e is IOException || e is UnauthorizedAccessException) { return list; }
            foreach (var dir in folders.OrderBy(d => d, StringComparer.Ordinal))
            {
                try
                {
                    var id = Path.GetFileName(dir);
                    if (id.StartsWith(".") || !SpritePath.TryResolvePlugin(Plugins, SpritePath.PluginUrlPath(id), out var path, out _)) continue;
                    var file = new FileInfo(path);
                    if (!file.Exists || (file.Attributes & FileAttributes.ReparsePoint) != 0) continue;
                    // 信任认的是代码内容（plugin-host.js 的 trusted），不看时间和大小：换了内容也能做成一样的
                    var hash = PluginState.Hash(path);
                    var src = $"https://{DataHost}{SpritePath.PluginUrlPath(id)}?v={hash.Substring(0, 16)}";
                    list.Add(new { id, src, hash });
                }
                catch (Exception e) when (e is IOException || e is UnauthorizedAccessException) { continue; }
            }
            return list;
        }
    }
}
