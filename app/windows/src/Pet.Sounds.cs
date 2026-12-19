using System;
using System.IO;
using System.Runtime.InteropServices;

namespace CrossPet
{
    // 用系统的异步 WAV 播放，不依赖 WebView2 的用户手势权限，也不在待机时创建播放器。
    sealed partial class Pet
    {
        [DllImport("winmm.dll", CharSet = CharSet.Unicode)]
        static extern bool PlaySound(string file, IntPtr module, uint flags);
        const uint SndAsync = 1, SndNoDefault = 2, SndFilename = 0x20000;
        static bool CardSounds => !Store.Settings.TryGetValue("cardSounds", out var v) || !(v is bool b) || b;
        bool? lastSoundWasCard;

        void StopSound(bool card)
        {
            if (lastSoundWasCard != card) return;
            lastSoundWasCard = null;
            try { PlaySound(null, IntPtr.Zero, 0); } catch (DllNotFoundException) { }
        }

        void CardSound(string name)
        {
            if (name == "stop") { StopSound(true); return; }
            if (!CardSounds) return;
            switch (name)
            {
                case "pack": case "tear": case "deal": case "flip": case "sparkle":
                case "rise": case "ssr": case "ur": case "lr": PlayCue(name); break;
            }
        }

        void PlayCue(string name)
        {
            // 只传上面的固定名称。SndNoDefault 避免缺少设备或文件时意外播放系统警报声。
            var path = Path.Combine(Store.Install, "web", "sounds", name + ".wav");
            try
            {
                if (File.Exists(path) && PlaySound(path, IntPtr.Zero, SndFilename | SndAsync | SndNoDefault))
                    lastSoundWasCard = name != "done";
            }
            catch (DllNotFoundException) { }
        }
    }
}
