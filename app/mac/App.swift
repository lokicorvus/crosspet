import Carbon
import Cocoa
import ServiceManagement
import WebKit

final class App: NSObject, NSApplicationDelegate, WKNavigationDelegate {
    var panel: NSPanel!
    var web: WKWebView!
    var timer: Timer?
    var pointerTimer: Timer?
    var quotaTimer: Timer?
    var followEventGeneration: UInt64 = 0
    var ready = false {
        didSet { if ready != oldValue { followEventGeneration &+= 1 } }
    }
    var currentId: String? {
        didSet { followEventGeneration &+= 1 }   // 同 id 的手动选择也要让旧事件答复失效。
    }

    let root: URL
    init(root: URL = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        .appendingPathComponent("CrossPet", isDirectory: true)) {
        self.root = root
        super.init()
    }

    var pluginsDir: URL { root.appendingPathComponent("plugins", isDirectory: true) }
    var charactersDir: URL { root.appendingPathComponent("characters") }

    var characterIds: [String] = []           // 可切换的角色（不含彩蛋）
    var skinChoices: [String: [(id: String, name: String)]] = [:]   // 角色 → 可换的衣服（皮肤）
    var skinPacks: [String: Any]?            // 皮肤目录和装着的版本（App+Packs）；没有目录、还没算完是 nil
    var skinRows: [String: Any] = [:]        // 桌宠页面最后一次发来的下载进度，设置页显示
    lazy var packs = PackDownloader(root: root, repo: repoSlug) { [weak self] m in DispatchQueue.main.async { self?.packChanged(m) } }
    lazy var cardPacks = PackDownloader(root: root, repo: repoSlug) { [weak self] m in DispatchQueue.main.async { self?.cardsPackChanged(m) } }   // 卡册的弹包：和皮肤分开下，互不取消
    var baseOutfit: [String: String] = [:]   // 原版衣服叫什么（character.json 的 outfit，比如「女仆装」）
    var displayNames: [String: String] = [:]  // id → 显示名（含用户改的名）
    var appToCharacter: [String: String] = [:]
    var stamps: [String: Date] = [:]
    var pendingSwitch: DispatchWorkItem?
    var latestRelease: (tag: String, url: URL)?
    var manifestJSON = "{}"                    // 最近一次发给桌宠的角色清单，开发者控制台也要用
    var devWindow: NSWindow?
    var devWeb: WKWebView?
    lazy var pluginPanels = PluginPanels(self)
    var settingsWindow: NSWindow?
    var settingsWeb: WKWebView?
    var pendingSettingsTab: String?   // 设置窗口加载完后切到哪个标签页（从「新功能」卡片打开时是 news）
    var defaultNames: [String: String] = [:]   // id → character.json 里的原名（设置页显示占位用）
    var accents: [String: String] = [:]   // id → character.json 的 accent（设置页角色卡底色）
    var pauseRealEvents = false {              // 控制台里测试时，先不让真实 AI 的状态打扰桌宠
        didSet { if pauseRealEvents != oldValue { followEventGeneration &+= 1 } }
    }


    // 更新 用的
    let repoSlug = "lokicorvus/crosspet"
    var lastUpdateCheck = "还没查过"
    var updating = false

    // GPT 额度 用的
    var codexLiveAt = Date.distantPast       // 上次问服务的时间（不管成没成）
    var codexBusyAt: Date?   // Codex 最近一次干活的事件（不是 Stop）；Stop 后清掉。干活时额度查得勤一点
    var codexInFlight = false
    var codexLast: (rateLimits: [String: Any], at: Date)?   // 最后一次问到的额度：问不到时接着显示它，并标上时间
    var codexNote = ""                       // 从没问到过时的原因，设置里那个开关下面显示
    var lastGptQuota = "还没读过"
    var lastAgyNote = "还没查过"   // 最近一次找 Antigravity 服务的结果（反馈「额度不对」用）

    // Gemini 额度 用的
    var agyRoute: (pid: Int32, route: AgyRoute)?   // 上次通的连法
    var agyUnreadSince: Date?   // 服务开着却读不到额度，从什么时候开始的（见 agyUnreadDue）
    var agyTurnEnd: DispatchWorkItem?   // Antigravity 回完一轮后要查的那次额度
    /// 最后一次问到的 Gemini 额度：Antigravity 关了 / 问不到时接着显示它，并标上时间（同 codexLast）。
    /// 只有 Antigravity 开着才问得到，所以存一份，桌宠重启后也能先显示（见 agySaved）
    var agyLast: (quota: [String: Any], at: Date)? = App.agySaved(defaults.dictionary(forKey: "agyQuotaLast")) {
        didSet {
            if let l = agyLast { defaults.set(["quota": l.quota, "at": l.at.timeIntervalSince1970], forKey: "agyQuotaLast") } else { defaults.removeObject(forKey: "agyQuotaLast") }
        }
    }
    var agyDaemonStamp: [Date?] = []        // Antigravity 放服务信息的目录上次改动的时间：变了就是刚打开或刚关掉
    var agyLaunchUntil = Date.distantPast   // 刚打开：到这时候为止，没问到就隔几秒再问
    var agyInFlight = false
    var agyLiveFromCli = false
    var agyCliAt = Date.distantPast
    var agyBusyAt: Date?
    var pageCrashes: [Date] = []   // 主桌宠页面的网页进程最近几次退出的时间（见 webViewWebContentProcessDidTerminate）

    // 手动隐藏和等 AI 时收起共用透明、鼠标穿透和暂停动画的路径，但自动显示不能取消手动隐藏。
    enum PetVisibility { case visible, manual, standby }
    var petVisibility = PetVisibility.visible {
        didSet {
            guard oldValue != petVisibility else { return }
            if oldValue == .standby && petVisibility == .visible { checkFullscreen() }
            applyHiddenState()
            syncCompanionWindows()
        }
    }
    // 开着设置、在玩卡册时，待命中的桌宠也出来，手动隐藏始终优先。不修改原来的待命状态。
    var userHidden: Bool { petVisibility == .manual || (petVisibility == .standby && !usingOwnWindow) }
    var wasUsingOwnWindow = false
    var frontIsSelf = { NSWorkspace.shared.frontmostApplication?.processIdentifier == ProcessInfo.processInfo.processIdentifier }   // 测试里换掉
    var hotKeyRef: EventHotKeyRef?
    var hotKeyHandlerInstalled = false
    var hotkeyFailed = false

    // 菜单栏图标 用的
    var statusItem: NSStatusItem?

    // 显示层级 用的
    var lastPose: [String: (pose: String, at: Date)] = [:]   // 各角色最近一次状态（判断 AI 在不在干活）

    // 贴边 用的
    var offeredApps: [[String: String]] = []   // 最近一次交给设置页的程序列表（App+AppClick）
    var reactTo: [String: Any] = [:]   // 各角色 character.json 里的 reactTo（代演谁）
    var dock: String?            // "left" / "right"
    var dockOut = false          // 跑出来了
    var dockHover = false
    var dockLeaveAt: Date?
    var dockedAt = Date.distantPast   // 刚拖到边上：之前就在进行的工作不算，先缩进去给个反应，AI 有新动作再跑出来
    var screensAsleep = false
    var wasAway = false
    var dockTucked = false   // 现在是缩着的样子（之后换探出来不用先挪窗口）
    var dockCut: [String: Double] = [:]   // 切口位置（网页像素），按 边 + 角色 记
    var dockEnterAt: Date?

    // 点击穿透 用的
    var hitRects: [CGRect] = []
    var hitRectsAt = Date.distantPast
    var yielding = false   // 让开着（见 App+ClickThrough.swift）
    var hiddenForFullscreen = false {
        didSet {   // 透明度 / 鼠标 / 动画都跟着这个标记走
            guard hiddenForFullscreen != oldValue else { return }
            appLog(hiddenForFullscreen ? "全屏中，先藏起来（前台 \(NSWorkspace.shared.frontmostApplication?.bundleIdentifier ?? "-")）" : "退出全屏，出来了")
            applyHiddenState()
            syncCompanionWindows()   // 额外那几只跟着一起收 / 放
        }
    }
    var fullscreenCheckedAt = Date.distantPast
    var fullscreenOverride = false   // 全屏时你点菜单栏图标叫她出来：切换空间 / 前台程序之前不再收起来

    // 设置 用的
    var scaleTimer: Timer?
    var shownScale: CGFloat = 0
    // 文字大小：网页按「人物大小、文字大小」算出的画布（网页 CSS 尺寸），窗口 = 画布 × 人物大小（app/web/text-size.js）
    var pageSize = NSSize(width: 260, height: 362)
    var pageFoot: CGFloat = 62    // 画布底栏高（名牌 + 额度），改文字大小时按它的变化挪窗口，人物不动
    var shownFootPt: CGFloat = 0  // 窗口现在的底栏在屏幕上多高（点）；0 = 还没按画布设过

    // 接入 AI 用的
    var integrated: [String]?
    var pluginStatus = "[]"      // 插件版本（接入工具的只读检查 integrate.py plugins，JSON 数组），桌宠和设置页据此提醒更新

    // 接入被别的工具冲掉时接回去 用的
    var claudeConfigStamp: Date?
    var healTimes: [Date] = []
    var healPending: DispatchWorkItem?
    lazy var pythonReady: Bool = {
        let p = Process()
        p.executableURL = URL(fileURLWithPath: "/usr/bin/xcode-select")
        p.arguments = ["-p"]
        p.standardOutput = FileHandle.nullDevice; p.standardError = FileHandle.nullDevice
        do { try p.run(); p.waitUntilExit(); return p.terminationStatus == 0 } catch { return false }
    }()

    // 多桌宠 用的（App+Companions.swift）：窗口按页面交来的 id 管
    var companions: [String: Companion] = [:]
    var leavingCompanions: [Companion] = []   // 收到 companionLeave、正在说 bye 的（等 gone 或 3 秒后关）
    var gatherLabel = ""                      // 节日当天「集合！」换的名字（页面给，平常是空的）
    var pageGathering = false                 // 主桌宠页面里正集合着（菜单显示「解散」；开关关着时也转发前台 / 在跑的程序）
    var companionExpected = 0
    var companionTarget = 0                   // 这一轮主桌宠页面发来的列表里一共几只额外桌宠：新开的那只按这个数排格子（companionOrigin）
    var eggAllowed = true                     // 有别的桌宠在场时页面发 false：右键「召唤彩蛋」变灰
    var friendshipRows: [Any] = []            // 主桌宠页面最后一次发来的友谊行，设置页显示
    // 卡册（App+Cards.swift）
    let sounds = PetSounds()
    var cardsWindow: NSWindow?
    var cardsWeb: WKWebView?
    var cardsTest = false                     // 卡册窗口开的是测试模式（包和星屑不限，网页另存测试存档）
    var cardsBadge = false                    // 现在能领包：右键菜单写「卡册 ●」
    var cardsPackStates: [String: [String: Any]] = [:]   // 每个弹最后一条下载状态：窗口关着也记着，重新打开时补给页面
    // 小本子（App+Notebook.swift）
    var notebookPanel: NSPanel?
    var notebookWeb: WKWebView?
    var notebookCharacter: String?           // 面板上是谁的小本子
    var notebookOwner: String?               // 谁的右键打开的："main" 或额外那只的 id
    var notebookNear = NSRect.zero           // 打开时她窗口的位置（摆面板用）
    var notebookMonitors: [Any] = []         // 点外面收起的监听
    var notebookClosing = false
    var notebookBackfilling = false
    var importingSave = false   // 正在导入存档：旧页面发来的进度不收（App+Save.swift）
    var clientStateSeen: Set<String> = []     // 读到过按客户端状态（<角色>@<客户端>-state.json）的角色
    var clientStates: [String: (text: String, at: Date)] = [:]   // key → 最后一次按客户端的状态（新开的窗口先演上）
    var charStates: [String: (text: String, at: Date)] = [:]     // 角色 → 最后一次按角色的状态（旧钩子没有按客户端的那份时给额外那只）
    var sessionsText: [String: String] = [:]  // 角色 → 最后一次的会话表（按客户端过滤后给额外那只）
    var quotaCode: [String: (seq: Int, code: String)] = [:]   // 「角色|函数名」→ 最后一次给主桌宠的额度调用和它的先后序号（显示额度的那只照样来一遍）
    var quotaSeq = 0
    var sentRunning: String?

    // 反馈问题 用的
    let launchedAt = Date()
    var diagText = ""   // 接入工具的诊断（integrate.py diagnose），反馈页打开时跑一次

    // MARK: 启动

    func applicationDidFinishLaunching(_ note: Notification) {
        PackStore.recover(root: root)   // 上次换皮肤换到一半停了：先把旧的挪回来
        syncBundledResources()
        markLaunched()
        try? FileManager.default.createDirectory(at: eventsDir, withIntermediateDirectories: true)   // 钩子 / 插件的事件记录写在这里（见 App+Log）
        try? FileManager.default.createDirectory(at: pluginsDir, withIntermediateDirectories: true)   // 用户插件（docs/插件.md）：建好空文件夹方便放，不往里同步东西
        appLog("启动 \(currentVersion)，macOS \(ProcessInfo.processInfo.operatingSystemVersionString)")

        let size = NSSize(width: Self.baseSize.width * petScale, height: Self.baseSize.height * petScale)
        var origin = NSPoint.zero
        if let saved = defaults.array(forKey: "origin") as? [Double], saved.count == 2 {
            origin = NSPoint(x: saved[0], y: saved[1])
        } else if let screen = NSScreen.main?.visibleFrame {
            origin = NSPoint(x: screen.maxX - size.width - 40, y: screen.minY + 100)
        }
        panel = PetPanel(contentRect: NSRect(origin: origin, size: size),
                        styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        panel.isOpaque = false
        panel.backgroundColor = .clear
        panel.hasShadow = false
        panel.level = layerMode == "normal" ? .normal : .floating
        panel.hidesOnDeactivate = false
        applyFullscreenBehavior()

        let container = NSView(frame: NSRect(origin: .zero, size: size))
        let petConfig = WKWebViewConfiguration()
        petConfig.userContentController.add(DevBridge(app: self, kind: .pet), name: "pet")   // 桌宠页面 → App（「新功能」卡片的「去看看」）
        web = WKWebView(frame: container.bounds, configuration: petConfig)
        web.setValue(false, forKey: "drawsBackground")
        web.autoresizingMask = [.width, .height]
        web.navigationDelegate = self
        web.pageZoom = petScale
        applyPendingSave()   // 上次导入存档到一半断电的：接着做完
        web.loadFileURL(root.appendingPathComponent("web/index.html"), allowingReadAccessTo: root)
        container.addSubview(web)

        let drag = DragView(frame: container.bounds)
        drag.autoresizingMask = [.width, .height]
        // 点的位置换成网页坐标（CSS 像素：除掉人物大小的缩放，y 轴翻过来）
        drag.onClick = { [weak self, weak drag] p, count in
            guard let self, let drag else { return }
            let z = max(self.web.pageZoom, 0.01)
            self.petClicked(count: count, x: p.x / z, y: (drag.bounds.height - p.y) / z) { self.js($0) }
        }
        drag.onMenu = { [weak self] e in self?.showMenu(e, in: drag) }
        drag.onDragStart = { [weak self] in self?.closeNotebook(); self?.undock() }   // 拖她：小本子收起
        drag.onDragEnd = { [weak self] in self?.checkDock() }
        drag.onShake = { [weak self] in self?.js("shaken()") }
        drag.topRoom = { [weak self] in self.map { s in (s.hitRects.map(\.minY).min() ?? 0) * s.web.pageZoom } ?? 0 }   // 可点区域是画布坐标（左上角起），× 人物大小 = 窗口里的点
        container.addSubview(drag)

        panel.contentView = container
        // 网页首次收到运行状态后会明确回复是否待命，先收起，避免没有 AI 时闪一下。
        if followAgentVisibility { petVisibility = .standby }
        panel.orderFrontRegardless()
        setupStatusItem()
        registerHotKey()

        NSWorkspace.shared.notificationCenter.addObserver(
            self, selector: #selector(appActivated(_:)),
            name: NSWorkspace.didActivateApplicationNotification, object: nil)
        NSWorkspace.shared.notificationCenter.addObserver(
            self, selector: #selector(appTerminated(_:)),
            name: NSWorkspace.didTerminateApplicationNotification, object: nil)
        NSWorkspace.shared.notificationCenter.addObserver(
            self, selector: #selector(spaceChanged(_:)),
            name: NSWorkspace.activeSpaceDidChangeNotification, object: nil)
        // 看不见时停动画：窗口被完全挡住、屏幕休眠、锁屏（锁屏时会话失活）
        NotificationCenter.default.addObserver(forName: NSWindow.didChangeOcclusionStateNotification, object: panel, queue: .main) { [weak self] _ in self?.updatePageHidden() }
        let ws = NSWorkspace.shared.notificationCenter
        ws.addObserver(forName: NSWorkspace.didLaunchApplicationNotification, object: nil, queue: .main) { [weak self] note in
            guard let self, self.followAgentVisibility,
                  let app = note.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication,
                  let bundle = app.bundleIdentifier, self.clientOf(bundle) != nil else { return }
            self.pushAgentPresence()
        }
        for (name, asleep) in [(NSWorkspace.screensDidSleepNotification, true), (NSWorkspace.screensDidWakeNotification, false),
                               (NSWorkspace.sessionDidResignActiveNotification, true), (NSWorkspace.sessionDidBecomeActiveNotification, false)] {
            ws.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in self?.screensAsleep = asleep; self?.updatePageHidden() }
        }
        timer = Timer.scheduledTimer(withTimeInterval: 0.3, repeats: true) { [weak self] _ in self?.pollStates() }
        updatePointerPolling()
        // 多桌宠：每 5 秒告诉主桌宠页面哪些有窗口的 AI 程序在跑（开关打开或正集合时才做）
        Timer.scheduledTimer(withTimeInterval: 5, repeats: true) { [weak self] _ in self?.pushRunning() }
        quotaTimer = Timer.scheduledTimer(withTimeInterval: 60, repeats: true) { [weak self] _ in self?.refreshCodexQuota(.tick); self?.refreshAntigravityQuota(.tick) }
        Timer.scheduledTimer(withTimeInterval: 3, repeats: true) { [weak self] _ in self?.watchClaudeConfig() }
        // 检查更新：启动后 20 秒、之后每 3 小时，电脑从睡眠中醒来时也查一次（很多人的电脑一直不关机，只是合盖）
        Timer.scheduledTimer(withTimeInterval: 3 * 3600, repeats: true) { [weak self] _ in self?.checkForUpdate(manual: false) }
        NSWorkspace.shared.notificationCenter.addObserver(forName: NSWorkspace.didWakeNotification, object: nil, queue: .main) { [weak self] _ in
            DispatchQueue.main.asyncAfter(deadline: .now() + 30) { self?.checkForUpdate(manual: false) }   // 等网络连上
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 20) { [weak self] in self?.checkForUpdate(manual: false) }
    }

    // MARK: 工具

    func js(_ code: String) { web.evaluateJavaScript(code, completionHandler: nil) }

}
