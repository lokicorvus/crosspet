import Carbon
import Cocoa
import ServiceManagement
import WebKit

extension App {
    // MARK: 菜单

    func showMenu(_ event: NSEvent, in view: NSView) {
        NSMenu.popUpContextMenu(buildMenu(), with: event, for: view)
    }

    func buildMenu() -> NSMenu {
        let menu = NSMenu()
        if let r = latestRelease {
            if canSelfUpdate {
                add(menu, updating ? "⬆️ 正在更新到 \(r.tag)…" : "⬆️ 更新到 \(r.tag)", #selector(selfUpdate))
            } else {
                add(menu, "⬆️ 有新版本 \(r.tag)，点这里下载", #selector(openRelease))
            }
            menu.addItem(.separator())
        }
        add(menu, "摸摸头", #selector(pat))
        add(menu, "戳一下", #selector(poke))
        add(menu, "我们的小本子", #selector(openOwnNotebook))
        add(menu, cardsBadge ? "卡册 ●" : "卡册", #selector(openCards))
        refreshCardsBadge()
        let eggItem = add(menu, "召唤彩蛋", #selector(egg))
        if !eggAllowed { eggItem.action = nil }   // 有别的桌宠在场时不演彩蛋（页面发 eggAllowed:false）：没有动作的菜单项自动变灰
        // 集合不受开关限制，一直在；正集合着（包括叫了一只出来）时多一项「解散」，「集合！」把还没来的都叫来
        add(menu, "集合！", #selector(gatherCompanions))
        if pageGathering { add(menu, "解散", #selector(dismissCompanions)) }
        // 叫她出来：只叫一个角色来陪着（不用两个 AI 同时干活）。主桌宠演着的不列，已经站着的打勾、点不了（送走用她的「让她先回去」）
        let others = characterIds.filter { $0 != currentId }
        if !others.isEmpty {
            let standing = Set(companions.values.map { $0.character })
            let callItem = NSMenuItem(title: "叫她出来", action: nil, keyEquivalent: "")
            let sub = NSMenu()
            sub.autoenablesItems = false
            for id in others {
                let item = NSMenuItem(title: displayNames[id] ?? id, action: #selector(callCompanion(_:)), keyEquivalent: "")
                item.target = self
                item.representedObject = id
                if standing.contains(id) { item.state = .on; item.isEnabled = false }
                sub.addItem(item)
            }
            callItem.submenu = sub
            menu.addItem(callItem)
        }
        if (codexResets && currentId == "gpt") || (geminiResets && currentId == "gemini") { add(menu, "会重置吗？", #selector(askReset)) }
        if characterIds.count > 1 {
            menu.addItem(.separator())
            // 右键直接换：有别的衣服（皮肤）的角色收进二级子菜单，没皮肤的角色直接点换
            // 最下面「看图选…」打开角色窗口（卡片墙）
            let switchItem = NSMenuItem(title: "换角色", action: nil, keyEquivalent: "")
            let sub = NSMenu()
            let worn = defaults.dictionary(forKey: "skins") as? [String: String] ?? [:]
            for id in characterIds {
                let name = displayNames[id] ?? id
                if let skins = skinChoices[id], !skins.isEmpty {
                    let charItem = NSMenuItem(title: name, action: nil, keyEquivalent: "")
                    charItem.state = id == currentId ? .on : .off
                    let outfitMenu = NSMenu()
                    let outfits: [(skin: String, title: String)] = [("", baseOutfit[id] ?? "原版")] + skins.map { ($0.id, $0.name) }
                    for o in outfits {
                        let item = NSMenuItem(title: o.title, action: #selector(switchCharacter(_:)), keyEquivalent: "")
                        item.representedObject = "\(id)|\(o.skin)"
                        item.target = self
                        item.state = id == currentId && (worn[id] ?? "") == o.skin ? .on : .off
                        outfitMenu.addItem(item)
                    }
                    charItem.submenu = outfitMenu
                    sub.addItem(charItem)
                } else {
                    let item = NSMenuItem(title: name, action: #selector(switchCharacter(_:)), keyEquivalent: "")
                    item.representedObject = "\(id)|"
                    item.target = self
                    item.state = id == currentId ? .on : .off
                    sub.addItem(item)
                }
            }
            sub.addItem(.separator())
            let randomItem = NSMenuItem(title: "随机换衣服", action: nil, keyEquivalent: "")
            randomItem.state = randomOutfit ? .on : .off
            let randomMenu = NSMenu()
            let toggleItem = NSMenuItem(title: "开启随机换衣服", action: #selector(toggleRandomOutfit), keyEquivalent: "")
            toggleItem.target = self
            toggleItem.state = randomOutfit ? .on : .off
            randomMenu.addItem(toggleItem)
            randomMenu.addItem(.separator())
            let switchModeItem = NSMenuItem(title: "启动与切换时随机", action: #selector(setRandomOutfitSwitchMode), keyEquivalent: "")
            switchModeItem.target = self
            switchModeItem.state = (randomOutfit && randomOutfitMode == "switch") ? .on : .off
            randomMenu.addItem(switchModeItem)
            let intervalModeItem = NSMenuItem(title: "定时随机（\(randomOutfitMinutes) 分钟）…", action: #selector(setRandomOutfitIntervalMode), keyEquivalent: "")
            intervalModeItem.target = self
            intervalModeItem.state = (randomOutfit && randomOutfitMode == "interval") ? .on : .off
            randomMenu.addItem(intervalModeItem)
            randomItem.submenu = randomMenu
            sub.addItem(randomItem)
            sub.addItem(.separator())
            add(sub, "看图选…", #selector(openCharacterPage))
            switchItem.submenu = sub
            menu.addItem(switchItem)
        }
        menu.addItem(.separator())
        let layerItem = NSMenuItem(title: "显示层级", action: nil, keyEquivalent: "")
        let layerMenu = NSMenu()
        for (mode, title) in [("always", "始终在最上层"), ("ai", "跟着 AI（用 AI 时才浮在最上层）"), ("normal", "普通窗口（不置顶）")] {
            let item = NSMenuItem(title: title, action: #selector(setLayer(_:)), keyEquivalent: "")
            item.target = self
            item.representedObject = mode
            item.state = layerMode == mode ? .on : .off
            layerMenu.addItem(item)
        }
        layerItem.submenu = layerMenu
        menu.addItem(layerItem)
        add(menu, "设置…", #selector(openSettings))
        add(menu, "反馈问题…", #selector(openFeedback))
        // 按住 Shift 右键才出现（和 Windows 一样）：给自己换立绘、加角色、测卡册的人用。
        // 不用 ⌥：鼠标在桌宠身上按 ⌥ 是「让开」（她变透明、点击穿过去），右键点不到她。从菜单栏图标右键时 ⌥ 也认
        let flags = NSEvent.modifierFlags
        if flags.contains(.shift) || flags.contains(.option) {
            add(menu, "开发者控制台…", #selector(openDevConsole))
            add(menu, "卡册（测试模式）", #selector(openCardsTest))   // 包和星屑不限、另存测试存档
        }
        add(menu, "回到右下角", #selector(resetPosition))
        // 藏着时（只能从菜单栏图标打开菜单）写成「取消隐藏」，不然看不出来怎么叫她回来（1.4.x 用户反馈：暂时隐藏之后不出来了）
        let hideTitle = userHidden || hiddenForFullscreen ? "取消隐藏" : "暂时隐藏"
        add(menu, hotkeyLabel.map { "\(hideTitle)（\($0)）" } ?? hideTitle, #selector(toggleHidden))
        menu.addItem(.separator())
        add(menu, "退出 CrossPet", #selector(quit))
        return menu.inLanguage()
    }

    @objc func toggleRandomOutfit() {
        let next = !randomOutfit
        defaults.set(next, forKey: "randomOutfit")
        js(randomOutfitJS)
        pushSettings()
    }

    @objc func setRandomOutfitSwitchMode() {
        defaults.set(true, forKey: "randomOutfit")
        defaults.set("switch", forKey: "randomOutfitMode")
        js(randomOutfitJS)
        pushSettings()
    }

    @objc func setRandomOutfitIntervalMode() {
        defaults.set(true, forKey: "randomOutfit")
        defaults.set("interval", forKey: "randomOutfitMode")
        js(randomOutfitJS)
        pushSettings()
        openSettingsAt(tab: "character", focusKey: "randomOutfitMinutes")
    }

}

extension App {
    /// 没有 Dock 图标的程序不显示菜单栏，但 ⌘C / ⌘V / ⌘Z 这些快捷键是靠主菜单派给输入框的：没有主菜单，反馈框里就不能复制粘贴。
    /// 这份菜单用户看不到，所以不用翻译
    static func editingMainMenu() -> NSMenu {
        let edit = NSMenu(title: "编辑")
        let items: [(String, String, String, NSEvent.ModifierFlags)] = [
            ("撤销", "undo:", "z", .command), ("重做", "redo:", "z", [.command, .shift]),
            ("剪切", "cut:", "x", .command), ("拷贝", "copy:", "c", .command), ("粘贴", "paste:", "v", .command),
            ("全选", "selectAll:", "a", .command),
        ]
        for (title, action, key, flags) in items {
            edit.addItem(withTitle: title, action: Selector((action)), keyEquivalent: key).keyEquivalentModifierMask = flags
        }
        let main = NSMenu()
        main.addItem(NSMenuItem())   // 第一项系统当成程序菜单
        let item = NSMenuItem(title: edit.title, action: nil, keyEquivalent: "")
        item.submenu = edit
        main.addItem(item)
        return main
    }
}
