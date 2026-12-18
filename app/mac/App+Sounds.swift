import Cocoa

// 音频只从自带目录读。任务结束时用户可能从未点过桌宠，交给系统播，不依赖网页的自动播放权限。
final class PetSounds: NSObject, NSSoundDelegate {
    enum Cue: String {
        case pack, tear, deal, flip, sparkle, rise, ssr, ur, lr, done
    }

    private var current: NSSound?
    private var currentCue: Cue?
    var cardSounds: Bool { defaults.object(forKey: "cardSounds") as? Bool ?? true }

    func stop(cards: Bool) {
        guard let cue = currentCue, (cue != .done) == cards else { return }
        current?.stop()
        current = nil
        currentCue = nil
    }

    func card(_ name: String, at root: URL) {
        if name == "stop" { stop(cards: true); return }
        guard cardSounds, let cue = Cue(rawValue: name), cue != .done else { return }
        play(cue, at: root)
    }

    func play(_ cue: Cue, at root: URL) {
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
