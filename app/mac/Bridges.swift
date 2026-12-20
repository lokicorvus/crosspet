import Carbon
import Cocoa
import ServiceManagement
import WebKit

/// 问 Antigravity 本机服务用：只信任 127.0.0.1 的自签名证书（它的 HTTPS 是自签名的）；不跟着跳转走，令牌不会被带到别处
final class LocalhostTrust: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest) async -> URLRequest? { nil }

    func urlSession(_ session: URLSession, didReceive challenge: URLAuthenticationChallenge) async
        -> (URLSession.AuthChallengeDisposition, URLCredential?) {
        if challenge.protectionSpace.host == "127.0.0.1", let trust = challenge.protectionSpace.serverTrust {
            return (.useCredential, URLCredential(trust: trust))
        }
        return (.performDefaultHandling, nil)
    }
}

/// 控制台页面 → App 的消息通道（单独一个对象，避免 WKUserContentController 强引用 App 造成循环）
final class DevBridge: NSObject, WKScriptMessageHandler {
    enum Kind { case dev, settings, pet, companion, notebook, cards }
    weak var app: App?
    weak var companion: Companion?   // kind 是 companion 时：消息是哪只额外桌宠的页面发来的
    let kind: Kind
    init(app: App, kind: Kind) { self.app = app; self.kind = kind }
    func userContentController(_ c: WKUserContentController, didReceive message: WKScriptMessage) {
        switch kind {
        case .dev: app?.handleDev(message.body)
        case .settings: app?.handleSettings(message.body)
                case .pet:
            // 来源校验：插件沙箱 iframe 也够得到这个通道，只认主文档（规范 P2-1）
            guard message.frameInfo.isMainFrame else { return }
            app?.handlePet(message.body)
        case .companion:
            guard message.frameInfo.isMainFrame else { return }   // 同上：companion 里的插件 iframe 不算数
            companion?.handleMessage(message.body)
        case .notebook: app?.handleNotebook(message.body)
        case .cards: app?.handleCards(message.body)
        }
    }
}
