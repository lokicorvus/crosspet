using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Threading;
using System.Threading.Tasks;

namespace CrossPet
{
    /// <summary>皮肤按需下载：要不要下、失败怎么说都在网页层（app/web/skin-packs.js），这里照消息做事、报状态。
    /// 和 macOS 的 App+Packs.swift 一一对应；下载、校验、安装在 PackStore.cs</summary>
    sealed partial class Pet
    {
        // 不能用 Pet.Update.cs 的 download：它总共只给 10 分钟。断没断由 PackStore 按多久没收到数据算
        static readonly HttpClient packHttp = new HttpClient { Timeout = Timeout.InfiniteTimeSpan };
        Dictionary<string, object> skinPacks;            // 皮肤目录和装着的版本；没有目录、还没算完是 null
        Dictionary<string, object> skinRows = new Dictionary<string, object>();   // 桌宠页面最后一次发来的下载进度，设置页显示
        // 正在下的、上一个收完尾才开始下一个：皮肤、卡册各一份，新的卡册请求不取消皮肤的，反过来也一样（只在界面线程上碰）
        readonly Dictionary<string, (string id, CancellationTokenSource cancel)> packJobs = new Dictionary<string, (string, CancellationTokenSource)>();
        readonly Dictionary<string, Task> packTasks = new Dictionary<string, Task>();
        int packPage;                                    // 页面载入过几次：上一个页面要的结果不报给新页面

        /// <summary>下载地址开头。环境变量只给测试用，只认本机（和 macOS 的 PackDownloader.base 一样）</summary>
        static string PackBase(string repo)
        {
            var s = Environment.GetEnvironmentVariable("CROSSPET_PACK_BASE");
            if (!string.IsNullOrEmpty(s) && Uri.TryCreate(s, UriKind.Absolute, out var u) && u.Host == "127.0.0.1") return s;
            return $"https://github.com/{repo}/releases/download";
        }

        /// <summary>桌宠页面载入完：告诉它有哪些皮肤、装着哪个版本。老用户的皮肤第一次要算版本（几十 MB），放后台；
        /// 没算完之前不发——发早了会把装着的当成没装</summary>
        void StartSkinPacks()
        {
            var page = ++packPage;
            if (packJobs.TryGetValue("skin", out var skin)) { skin.cancel.Cancel(); packJobs.Remove("skin"); }   // 页面重新载入过：上一个页面的皮肤队列没了
            skinRows = new Dictionary<string, object>();
            var catalog = Store.SkinCatalog();
            if (catalog == null) return;
            var ids = Store.CatalogVersions(catalog).Keys.ToList();
            Task.Run(() =>
            {
                var installed = new Dictionary<string, object>();
                foreach (var id in ids)
                {
                    var dir = Path.Combine(Store.Characters, id);
                    if (File.Exists(Path.Combine(dir, "character.json")) && PackStore.InstalledVersion(dir) is string v) installed[id] = v;
                }
                ui.BeginInvoke(new Action(() =>
                {
                    if (page == packPage) PushSkinPacks(new Dictionary<string, object> { ["catalog"] = catalog, ["installed"] = installed });
                }));
            });
        }

        void PushSkinPacks(Dictionary<string, object> p)
        {
            skinPacks = p;
            Js($"setSkinPacks({Store.Json.Serialize(p)})");
            PushSettings();
        }

        /// <summary>桌宠页面发来的：packGet / packCancel（只收皮肤，卡册的弹包走卡册窗口）/ skinRows（给设置页看的进度）</summary>
        void HandlePackMessage(Dictionary<string, object> m)
        {
            HandlePackRequest(m, "skin");
            if (m.TryGetValue("skinRows", out var r) && r is Dictionary<string, object> rows) { skinRows = rows; PushSettings(); }
        }

        /// <summary>页面发来的 packGet / packCancel：只认 kind 是 only 的（桌宠页面只管皮肤，卡册窗口只管弹包）</summary>
        void HandlePackRequest(Dictionary<string, object> m, string only)
        {
            if (m.TryGetValue("packGet", out var g) && g is Dictionary<string, object> get && get.TryGetValue("kind", out var gk) && gk as string == only) GetPack(get);
            if (m.TryGetValue("packCancel", out var c) && c is Dictionary<string, object> cd && cd.TryGetValue("kind", out var ck) && ck as string == only
                && packJobs.TryGetValue(only, out var job) && cd.TryGetValue("id", out var ci) && ci as string == job.id) job.cancel.Cancel();
        }

        async void GetPack(Dictionary<string, object> m)
        {
            string S(Dictionary<string, object> d, string k) => d.TryGetValue(k, out var v) ? v as string : null;
            var req = new PackRequest
            {
                Kind = S(m, "kind"), Id = S(m, "id"), Version = S(m, "version"), Tag = S(m, "tag"),
                Parts = (m.TryGetValue("parts", out var ps) && ps is object[] list ? list : new object[0]).OfType<Dictionary<string, object>>()
                    .Select(p => new PackPart { File = S(p, "file"), Sha256 = S(p, "sha256"), Size = p.TryGetValue("size", out var z) && (z is int || z is long || z is decimal) ? Convert.ToInt64(z) : 0 }).ToArray(),
            };
            if (req.Kind == null || req.Id == null) return;
            var kind = req.Kind;
            if (packJobs.TryGetValue(kind, out var last)) last.cancel.Cancel();   // 同一种类一次只下一个
            var job = (req.Id, new CancellationTokenSource());
            packJobs[kind] = job;
            var page = packPage;
            long need = 0;   // 空间不够：还差多少字节
            void Say(string state, int? pct, string error)
            {
                if (kind == "skin" && page != packPage) return;   // 桌宠页面重新载入过：皮肤的结果不报给新页面
                var s = new Dictionary<string, object> { ["kind"] = req.Kind, ["id"] = req.Id, ["version"] = req.Version, ["state"] = state };
                if (pct != null) s["pct"] = pct;
                if (error != null) s["error"] = error;
                if (error == "space" && need > 0) s["need"] = need;
                PackChanged(s);
            }
            var before = packTasks.TryGetValue(kind, out var t) ? t : Task.CompletedTask;
            var run = Task.Run(async () =>
            {
                try { await before.ConfigureAwait(false); } catch { }
                if (kind == "cards" && CardsMissing) return "folder";   // 自己选的文件夹不在（盘没插上）：别去重下几百 MB
                return await PackStore.DownloadAsync(packHttp, PackBase(Repo), req, req.Kind == "cards" ? Store.CardsRoot : Store.SkinsRoot,
                    (state, pct) => ui.BeginInvoke(new Action(() => Say(state, state == "downloading" ? pct : (int?)null, null))), job.Item2.Token, short_: n => need = n).ConfigureAwait(false);
            });
            packTasks[kind] = run;
            string end;
            try { end = await run; } catch (Exception e) { Store.Log($"{(req.Kind == "cards" ? "弹包" : "皮肤包")} {req.Id} 出错: {e.Message}"); end = "install"; }
            if (packJobs.TryGetValue(kind, out var now) && now.cancel == job.Item2) packJobs.Remove(kind);
            if (kind == "cards" && cardsFolderError == "busy" && !packJobs.ContainsKey(kind)) { cardsFolderError = null; PushSettings(); }   // 下完了，「下完再换」不用再挂着
            // 排在刚才那些进度后面报，顺序才对
            _ = ui.BeginInvoke(new Action(() =>
            {
                try { if (end == "done" || end == "cancelled") Say(end, null, null); else Say("failed", null, end); }
                catch (Exception e) { Store.Log((kind == "cards" ? "弹包" : "皮肤包") + "装好后出错: " + e); }
            }));
        }

        /// <summary>下载状态：卡册的弹包交给卡册窗口（Pet.Cards.cs）；皮肤装好的先载入立绘、更新清单，再告诉桌宠页面——页面收到 done 马上会要求换上，那时这套得已经能选</summary>
        void PackChanged(Dictionary<string, object> m)
        {
            if ((string)m["kind"] == "cards") { CardsPackChanged(m); return; }
            var id = (string)m["id"]; var state = (string)m["state"];
            if (state != "downloading") Store.Log($"皮肤包 {id}：{state} {(m.TryGetValue("error", out var e) ? e : "")}");
            if (state == "done" && (string)m["kind"] == "skin")
            {
                LoadCharacters();
                Js($"init({ManifestJson})");
                foreach (var c in (Store.Skins ?? new Dictionary<string, object>()).Where(x => x.Value as string == id).Select(x => x.Key).ToList())
                { Js($"refreshLook({Q(c)})"); CompanionsJs($"refreshLook({Q(c)})"); }
                if (skinPacks != null)
                {
                    var installed = new Dictionary<string, object>((Dictionary<string, object>)skinPacks["installed"]) { [id] = m["version"] };
                    PushSkinPacks(new Dictionary<string, object> { ["catalog"] = skinPacks["catalog"], ["installed"] = installed });
                }
            }
            Js($"packState({Store.Json.Serialize(m)})");
        }

        /// <summary>用户自己换了衣服或角色：正在下的那套下完只装好，不抢着换上</summary>
        internal void PickedByHand() => Js("skinCommand({ manual: true })");
    }
}
