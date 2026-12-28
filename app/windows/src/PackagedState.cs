using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;

namespace CrossPet
{
    /// <summary>
    /// 商店版 / 打包安装（MSIX）的 AI（Claude 桌面端、ChatGPT / Codex）在 %LOCALAPPDATA%\CrossPet\state 里新建的文件，
    /// 会被 Windows 悄悄转进它自己的私有目录 Packages\包名\LocalCache\Local\CrossPet\state，桌宠在真目录里看不到，就一直没反应（1.4.3 用户反馈）。
    /// 这里把私有目录里比真目录新的状态文件抄过来，后面照旧只读真目录。
    /// </summary>
    sealed class PackagedState
    {
        readonly string packages, state;
        readonly Dictionary<string, string> seen = new Dictionary<string, string>();   // 源文件 → 上次处理过的「时间:大小」
        volatile string[] dirs = new string[0];
        DateTime nextScan = DateTime.MinValue;
        int scanning, syncing;

        readonly Action<string> log;
        public PackagedState(string local, string state, Action<string> log = null) { packages = Path.Combine(local, "Packages"); this.state = state; this.log = log; }

        /// <summary>每次轮询调一次：包目录有几百个，隔 30 秒在后台找一遍；找到的目录每次都看。
        /// 抄也在后台：轮询在界面线程上，和拖动、右键共用，硬盘慢或文件被占住时会卡住她（1.4.5 有商店版 Codex 的用户反馈拖不动）。上一次没抄完就不再开</summary>
        public void Tick(DateTime now)
        {
            if (now >= nextScan && Interlocked.Exchange(ref scanning, 1) == 0)
            {
                nextScan = now.AddSeconds(30);
                Task.Run(() => { try { Scan(); } finally { Interlocked.Exchange(ref scanning, 0); } });
            }
            if (dirs.Length > 0 && Interlocked.Exchange(ref syncing, 1) == 0)
                Task.Run(() => { try { Sync(); } finally { Interlocked.Exchange(ref syncing, 0); } });
        }

        internal void Scan()
        {
            try
            {
                var found = Directory.GetDirectories(packages)
                    .Select(p => Path.Combine(p, "LocalCache", "Local", "CrossPet", "state")).Where(Directory.Exists).ToArray();
                foreach (var d in found.Except(dirs)) log?.Invoke($"商店版 AI 的状态被系统转存了，从这里抄回来：{d}");
                dirs = found;
            }
            catch { }   // 没有 Packages 目录，或没权限：当没有
        }

        /// <summary>只抄状态文件（*.json）和「收到过消息」的记号（seen-*）；pet.pid 是桌宠自己写的，不抄。返回抄了几个</summary>
        internal int Sync()
        {
            var copied = 0;
            foreach (var dir in dirs)
            {
                FileInfo[] files;
                try { files = new DirectoryInfo(dir).GetFiles(); } catch { continue; }
                foreach (var f in files)
                {
                    if (!f.Name.EndsWith(".json", StringComparison.OrdinalIgnoreCase) && !f.Name.StartsWith("seen-", StringComparison.Ordinal)) continue;
                    try
                    {
                        if (f.Length > 1_000_000) continue;
                        var stamp = f.LastWriteTimeUtc.Ticks + ":" + f.Length;
                        if (seen.TryGetValue(f.FullName, out var old) && old == stamp) continue;
                        var to = new FileInfo(Path.Combine(state, f.Name));
                        if (!to.Exists || f.LastWriteTimeUtc > to.LastWriteTimeUtc) { f.CopyTo(to.FullName, true); copied++; }   // 抄过去的修改时间不变
                        seen[f.FullName] = stamp;
                    }
                    catch { }   // 正被 AI 写着：下次再抄
                }
            }
            return copied;
        }
    }
}
