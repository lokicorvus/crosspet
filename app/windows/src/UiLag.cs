using System;
using System.Collections.Generic;
using System.Linq;

namespace CrossPet
{
    /// <summary>界面线程卡没卡（反馈用）：鼠标检测每 30 毫秒来一次，两次隔得太久就是中间被别的事占住了，这时拖动、右键都会慢。
    /// 只留最近 10 分钟的，最多 50 次</summary>
    sealed class UiLag
    {
        public const int SlowMs = 200;
        const int SleptMs = 60_000;   // 隔了一分钟以上：电脑睡过，不是卡
        long last = -1;
        readonly Queue<(long at, long ms)> slow = new Queue<(long, long)>();

        /// <summary>检测停过（藏起来了）：重新开始算</summary>
        public void Reset() => last = -1;

        public void Beat(long nowMs)
        {
            var gap = last < 0 ? 0 : nowMs - last;
            last = nowMs;
            if (gap < SlowMs || gap >= SleptMs) return;
            slow.Enqueue((nowMs, gap));
            if (slow.Count > 50) slow.Dequeue();
        }

        public string Describe(long nowMs)
        {
            while (slow.Count > 0 && nowMs - slow.Peek().at > 600_000) slow.Dequeue();
            if (slow.Count == 0) return "最近 10 分钟没卡过";
            var end = slow.Last();
            return $"最近 10 分钟卡了 {(slow.Count >= 50 ? "50 次以上" : slow.Count + " 次")}，最久 {slow.Max(x => x.ms)} 毫秒，最近一次 {(nowMs - end.at) / 1000} 秒前（{end.ms} 毫秒）";
        }
    }
}
