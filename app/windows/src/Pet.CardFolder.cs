using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading.Tasks;

namespace CrossPet
{
    /// <summary>设置 → 通用 → 卡图放在哪：选文件夹、搬过去、报进度。规则和搬的过程在 CardFolder.cs。
    /// 设置里存三样：cardsFolder（现在的位置，没有就是默认）、cardsFolderOld（搬走了、旧的还没删干净的）、cardsFolderTrying（正在往哪搬，程序中途没了下次好收拾）</summary>
    sealed partial class Pet
    {
        int? cardsMoving;          // 正在搬：百分之几；没在搬是 null
        string cardsFolderError;   // 上次没换成的原因（CardFolder.Problem / Move 的返回值，busy = 正在下卡图）
        long cardsFolderNeed;      // 空间不够时还差多少字节
        long? cardsSize;           // 卡图一共多大；还没算是 null

        static bool CardsMissing => CardFolder.Missing(Store.CardsRoot, Store.Data);

        /// <summary>启动时：收拾上次搬到一半的、删掉已经搬走的旧图。可能要删几百 MB，放后台；下卡图、搬卡图排在它后面</summary>
        void StartCardFolder()
        {
            var now = Store.CardsRoot;
            var trying = Store.Settings.TryGetValue("cardsFolderTrying", out var t) ? t as string : null;
            var olds = CardsOld();
            if (now == Store.Data && trying == null && olds.Count == 0) return;
            packTasks["cards"] = Task.Run(() =>
            {
                try
                {
                    if (trying != null && !CardFolder.Same(trying, now)) CardFolder.Abort(trying, Store.Data);
                    if (now != Store.Data && !CardFolder.Missing(now, Store.Data)) PackStore.Recover(now);
                }
                catch (Exception e) { Store.Log("收拾卡图文件夹失败: " + e.Message); }
                CleanOldCards(olds, now);
                if (trying != null && Directory.Exists(Path.GetPathRoot(trying))) ui.BeginInvoke(new Action(() => { Store.Settings.Remove("cardsFolderTrying"); Store.SaveSettings(); }));
            });
        }

        static List<string> CardsOld() => (Store.Settings.TryGetValue("cardsFolderOld", out var v) && v is IEnumerable<object> l ? l : new object[0]).OfType<string>().Where(Path.IsPathRooted).ToList();

        /// <summary>后台线程：删旧位置的卡图，删干净的从设置里划掉。正被读着、杀毒软件扫着的删不掉，留给下次启动</summary>
        void CleanOldCards(List<string> olds, string now)
        {
            var done = new List<string>();
            foreach (var old in olds)
                try { if (CardFolder.Clean(old, now, Store.Data)) done.Add(old); } catch (Exception e) { Store.Log("删旧卡图失败: " + e.Message); }
            if (done.Count == 0) return;
            ui.BeginInvoke(new Action(() =>
            {
                SetCardsOld(CardsOld().Where(o => !done.Contains(o)));
                Store.SaveSettings();
            }));
        }
        static void SetCardsOld(IEnumerable<string> olds)
        {
            var list = olds.Distinct(StringComparer.OrdinalIgnoreCase).Cast<object>().ToArray();
            if (list.Length == 0) Store.Settings.Remove("cardsFolderOld"); else Store.Settings["cardsFolderOld"] = list;
        }

        /// <summary>给设置页的（文字在 web/card-folder.js）</summary>
        Dictionary<string, object> CardFolderState() => new Dictionary<string, object>
        {
            ["path"] = Store.CardsRoot, ["custom"] = Store.CardsRoot != Store.Data, ["missing"] = CardsMissing,
            ["size"] = cardsSize, ["moving"] = cardsMoving, ["error"] = cardsFolderError, ["need"] = cardsFolderNeed,
        };

        async void MeasureCards()
        {
            var root = Store.CardsRoot;
            var size = await Task.Run(() => CardFolder.Size(root));
            if (root != Store.CardsRoot || size == cardsSize) return;
            cardsSize = size; PushSettings();
        }

        /// <summary>设置页的「更改…」「恢复默认」「打开」</summary>
        void CardFolderAction(string name)
        {
            if (name == "openCardFolder") { if (!CardsMissing) Open(Store.CardsRoot); return; }
            if (cardsMoving != null) return;
            cardsFolderError = null; cardsFolderNeed = 0;
            if (packJobs.ContainsKey("cards")) { cardsFolderError = "busy"; return; }
            if (name == "resetCardFolder") { MoveCards(Store.Data); return; }
            // 等网页消息的回调返回再开选文件夹的窗口
            ui.BeginInvoke(new Action(() =>
            {
                var picked = settings?.ChooseFolder(Store.CardsRoot);
                if (picked == null || cardsMoving != null) return;
                string to;
                try
                {
                    to = CardFolder.Same(picked, Store.Data) ? Store.Data : CardFolder.Target(picked);
                    cardsFolderError = packJobs.ContainsKey("cards") ? "busy" : CardFolder.Problem(to, Store.CardsRoot, Store.Data, Store.Install);
                }
                catch (Exception e) { Store.Log("选的卡图文件夹用不了: " + e.Message); cardsFolderError = "write"; to = null; }
                if (cardsFolderError == null) MoveCards(to); else PushSettings();
            }));
        }

        async void MoveCards(string to)
        {
            var from = Store.CardsRoot;
            if (CardFolder.Same(from, to)) { PushSettings(); return; }
            var wasMissing = CardsMissing;
            cardsMoving = 0;
            Store.Settings["cardsFolderTrying"] = to; Store.SaveSettings();
            PushSettings();
            Store.Log($"卡图开始从 {from} 搬到 {to}");
            var before = packTasks.TryGetValue("cards", out var t) ? t : Task.CompletedTask;
            long need = 0;
            var run = Task.Run(async () =>
            {
                try { await before.ConfigureAwait(false); } catch { }
                return CardFolder.Move(from, to, Store.Data,
                    pct => ui.BeginInvoke(new Action(() => { if (cardsMoving != null) { cardsMoving = pct; PushSettings(); } })),
                    () => ui.Invoke(() => UseCardFolder(to, wasMissing ? null : from)), out need);
            });
            packTasks["cards"] = run;   // 搬的时候点了下载：排在后面，下到新位置
            string end;
            try { end = await run; } catch (Exception e) { Store.Log("搬卡图出错: " + e); end = "copy"; }
            cardsMoving = null;
            Store.Settings.Remove("cardsFolderTrying"); Store.SaveSettings();
            Store.Log($"搬卡图：{end}");
            if (end == "done")
            {
                cards?.Js($"setCards({Store.Json.Serialize(CardsPayload())})");
                var olds = CardsOld(); var now = Store.CardsRoot; var last = packTasks["cards"];
                packTasks["cards"] = Task.Run(async () => { try { await last.ConfigureAwait(false); } catch { } CleanOldCards(olds, now); });
                MeasureCards();
            }
            else if (end != "same") { cardsFolderError = end; cardsFolderNeed = need; }
            PushSettings();
        }

        /// <summary>新位置都备好了：存设置。存不上就全部还原，继续用旧的</summary>
        bool UseCardFolder(string to, string old)
        {
            var had = Store.Settings.TryGetValue("cardsFolder", out var last); var olds = CardsOld();
            if (CardFolder.Same(to, Store.Data)) Store.Settings.Remove("cardsFolder"); else Store.Settings["cardsFolder"] = to;
            SetCardsOld((old == null ? olds : olds.Concat(new[] { old })).Where(o => !CardFolder.Same(o, to)));
            if (Store.SaveSettings()) { Store.ApplyCardsRoot(); return true; }
            if (had) Store.Settings["cardsFolder"] = last; else Store.Settings.Remove("cardsFolder");
            SetCardsOld(olds);
            return false;
        }
    }
}
