import Cocoa

// 音频只从自带目录读。任务结束时用户可能从未点过桌宠，交给系统播，不依赖网页的自动播放权限。
final class PetSounds: NSObject, NSSoundDelegate {
    enum Cue: String {
        case pack, packRise, tear, deal, flip, sparkle, rise, ssr, ur, lr, done, ask

        var setting: String {
            switch self {
            case .done: return "taskSound"
            case .ask: return "askSound"
            default: return "cardSounds"
            }
        }
    }

    private var current: NSSound?
    private var currentCue: Cue?
    var cardSounds: Bool { defaults.object(forKey: "cardSounds") as? Bool ?? true }

    func stop(setting: String) {
        guard currentCue?.setting == setting else { return }
        current?.stop()
        current = nil
        currentCue = nil
    }

    func card(_ name: String, at root: URL, preview: Bool = false) {
        if name == "stop" && !preview { stop(setting: "cardSounds"); return }
        guard let cue = Cue(rawValue: name), cue.setting == "cardSounds" else { return }
        play(cue, at: root, preview: preview)
    }

    func play(_ cue: Cue, at root: URL, preview: Bool = false) {
        if !preview {
            guard cue.setting == "cardSounds" ? cardSounds : defaults.bool(forKey: cue.setting) else { return }
            // 和 Windows 的 PlayCue 一致，避免下一张卡切断提示，等你选择优先。
            if current?.isPlaying == true && (currentCue == .ask || (currentCue == .done && cue.setting == "cardSounds")) { return }
        }
        let url = root.appendingPathComponent("web/sounds/" + cue.rawValue + ".wav")
        guard let sound = NSSound(contentsOf: url, byReference: false) else { return }
        current?.stop()
        current = sound
        currentCue = cue
        sound.delegate = self
        if !sound.play() { current = nil; currentCue = nil }
    }

    func sound(_ sound: NSSound, didFinishPlaying finished: Bool) {
        if current === sound { current = nil; currentCue = nil }
    }
}
