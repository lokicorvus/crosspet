using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;

namespace CrossPet
{
    /// <summary>设置「角色」页卡片墙用的图：角色文件夹里专门画的展示立绘 portrait（衣服卡）、探头头像 avatar（角色卡），和待机图 idle。
    /// portrait-card 是 portrait 按卡片大小缩好的小图（Windows 上大图缩太狠会糊）。portrait、portrait-card、avatar 不是姿态，扫立绘时要排除（不然桌宠会多出一个叫 portrait 的动作）。
    /// 只给存在的文件，页面按「展示图 → 待机图 → 色块」退。和 macOS 版 cardImages 一致；不依赖 Windows，LogicTests 在 macOS 上测</summary>
    static class CardImages
    {
        public static bool IsSprite(string stem) => stem != "portrait" && stem != "portrait-card" && stem != "avatar";

        /// <summary>图的地址带上版本：皮肤更新、自己换了图以后地址跟着变，网页不会接着用内存里的旧图。
        /// 只看修改时间不够：皮肤包里的文件时间都写死成 1980 年，所以再带上包的版本（pack）。和 macOS 版 App.imageURL 一致</summary>
        public static string Url(string host, string id, string file, string pack)
        {
            long at = 0, size = 0;
            try { var f = new FileInfo(file); at = f.LastWriteTimeUtc.Ticks; size = f.Length; } catch { }
            return $"https://{host}/characters/{Uri.EscapeDataString(id)}/{Uri.EscapeDataString(Path.GetFileName(file))}?v={Uri.EscapeDataString(pack ?? "")}-{at}-{size}";
        }

        public static Dictionary<string, object> Of(string charactersRoot, string id, string host)
        {
            var d = new Dictionary<string, object>();
            var dir = Path.Combine(charactersRoot, id);
            if (!Directory.Exists(dir)) return d;
            var pack = PackStore.StampedVersion(dir);
            foreach (var stem in new[] { "portrait", "portrait-card", "avatar", "idle", "mini" })
            {
                var file = new[] { ".webp", ".png" }.Select(ext => stem + ext).FirstOrDefault(f => File.Exists(Path.Combine(dir, f)));
                if (file != null) d[stem] = Url(host, id, Path.Combine(dir, file), pack);
            }
            return d;
        }
    }
}
