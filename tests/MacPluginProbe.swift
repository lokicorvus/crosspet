// 在临时数据目录里加载真实页面。只转发插件消息，避免启动 AI 接入、补算或更新。
import Cocoa
import WebKit

@main
@MainActor
final class MacPluginProbe: NSObject, WKScriptMessageHandler {
    var app: App!
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let d = message.body as? [String: Any] else { return }
        if message.name == "pet" && (d["scanPlugins"] != nil || d["userPluginView"] != nil || d["pluginUI"] != nil || d["pluginStore"] != nil || d["pluginRestore"] != nil) { app.handlePet(d) }
        if message.name == "settings" && d["cmd"] as? String == "userPlugins" { app.handleSettings(d) }
    }
    static func main() throws {
        _ = NSApplication.shared.setActivationPolicy(.prohibited)
        try MacPluginProbe().run()
    }
    func run() throws {
        let fm = FileManager.default
        let root = fm.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        let web = root.appendingPathComponent("web")
        let demo = root.appendingPathComponent("plugins/demo/plugin.js")
        try fm.createDirectory(at: demo.deletingLastPathComponent(), withIntermediateDirectories: true)
        defer { try? fm.removeItem(at: root) }
        try fm.copyItem(at: URL(fileURLWithPath: fm.currentDirectoryPath).appendingPathComponent("app/web"), to: web)
        app = App(root: root)
        let store = WKWebsiteDataStore.nonPersistent()
        func page(_ name: String, _ file: String) -> WKWebView {
            let config = WKWebViewConfiguration()
            config.websiteDataStore = store
            config.userContentController.add(self, name: name)
            let v = WKWebView(frame: NSRect(x:0,y:0,width:660,height:740), configuration:config)
            v.loadFileURL(web.appendingPathComponent(file), allowingReadAccessTo:root)
            return v
        }
        let pet = page("pet", "index.html"), settings = page("settings", "settings.html")
        let dev = page("dev", "devconsole.html")
        app.web = pet
        app.settingsWeb = settings
        func eval(_ view: WKWebView, _ js: String) -> String {
            var result: String?
            view.evaluateJavaScript("String((()=>{\(js)})())") { value,error in
                result = value as? String ?? error?.localizedDescription ?? "?"
            }
            let until = Date().addingTimeInterval(3)
            while result == nil && Date() < until { RunLoop.main.run(until: Date().addingTimeInterval(0.02)) }
            return result ?? "timeout"
        }
        func check(_ view: WKWebView, _ js: String) {
            let until = Date().addingTimeInterval(8)
            var last = ""
            repeat {
                last = eval(view, "return " + js)
                if last == "true" { print("PASS",js); return }
                RunLoop.main.run(until: Date().addingTimeInterval(0.1))
            } while Date() < until
            print("FAIL",js,last,eval(view,"return document.body.innerText.slice(-300)"))
            exit(1)
        }
        func write(_ n: Int) throws {
            let source = """
            CrossPet.register({apiVersion:1,activate(ctx){
              ctx.add('ui.settings',{id:'check',type:'boolean',default:false,label:'Option'})
              ctx.add('assets.image',{id:'face',path:'assets/test.webp'})
              ctx.add('assets.image',{id:'broken',path:'assets/broken.png'})
              ctx.add('commands.item',{id:'tick',run:e=>window.tick=e.target.petId})
              ctx.add('ui.badge',{id:'badge',text:'2',progress:0.5,command:'tick'})
              let count=0
              ctx.add('ui.panel',{id:'todo',title:'Fixture',menuLabel:'Fixture',
                render:()=>({blocks:[{type:'image',id:'face',asset:'face',alt:'avatar'},
                  {type:'image',id:'broken',asset:'broken',alt:'fallback'},
                  {type:'progress',id:'fraction',value:0.5},{type:'input',id:'new',button:'Add'},{type:'text',id:'total',text:String(count)}]}),
                onAction(e){if(e.action==='new'){count++;window.panelCount=count}}
              })
              ctx.on('task.activity',()=>ctx.request('panel.refresh',{id:'todo'}))
              ctx.on('pet.pat',()=>window.hits+=\(n))
              ctx.on('task.finished',event=>{
                ctx.request('storage.set',{key:'labOnly',value:event.result})
                ctx.request('reminder.enqueue',{text:'Ready',expiresIn:30000})
              })
              ctx.on('config.changed',()=>window.updated=ctx.read('config.values').check)
              window.starts++
              return ()=>window.stops++
            }})
            """
            try Data(source.utf8).write(to: demo, options:.atomic)
        }
        let assets = demo.deletingLastPathComponent().appendingPathComponent("assets")
        try fm.createDirectory(at:assets, withIntermediateDirectories:true)
        try fm.copyItem(at:URL(fileURLWithPath:fm.currentDirectoryPath).appendingPathComponent("characters/gpt/avatar.webp"),to:assets.appendingPathComponent("test.webp"))
        try Data("not-an-image".utf8).write(to:assets.appendingPathComponent("broken.png"))
        try write(1)
        check(pet,"typeof createPluginHost==='function' && typeof init==='function'")
        check(settings,"typeof showTab==='function'")
        _ = eval(pet,"window.starts=0;window.stops=0;window.hits=0;init({characters:{gpt:{name:'GPT',poses:{idle:[''],pat:['']}}}});setEggsEnabled(false)")
        check(pet,"charId==='gpt'")
        _ = eval(settings,"showTab('general')")
        check(settings,"!!document.querySelector('#userPluginList button')")
        check(pet,"starts===0")
        _ = eval(settings,"document.querySelector('#userPluginList button').click()")
        check(pet,"starts===1")
        check(pet,"!!document.querySelector('#pluginBadge > div') && !document.querySelector('#pluginBadge').classList.contains('hidden')")
        _ = eval(pet,"const b=toCanvas(document.querySelector('#pluginBadge > div').getBoundingClientRect()); appClick(b.left+4,b.top+4)")
        check(pet,"window.tick==='main' && hits===0")
        check(settings,"!!document.querySelector('#userPluginList input')")
        _ = eval(settings,"document.querySelector('#userPluginList input').click()")
        check(pet,"window.updated===true")
        _ = eval(pet,"handleClick('pat')")
        check(pet,"hits===1")
        // 只用控制台已有的 boot / 状态入口，验证嵌入页与正式页不共用存储。
        check(dev,"typeof boot==='function'")
        let debug = eval(pet,"return JSON.stringify(devStatus())")
        _ = eval(dev,"boot({characters:{gpt:{name:'GPT',lines:{},poses:{idle:[''],pat:[''],happy:['']}}}});onPetStatus(\(debug));document.querySelector('[data-tab=plugins]').click()")
        check(dev,"!$('labStart').disabled")
        _ = eval(dev,"$('labStart').click()")
        check(dev,"$('labNote').textContent.includes('active')")
        _ = eval(dev,"document.querySelector('[data-lab=success]').click()")
        check(dev,"$('labOutput').textContent.includes('labOnly')")
        _ = eval(dev,"document.querySelector('[data-ms=\"5000\"]').click()")
        check(dev,"$('labOutput').textContent.includes('Ready')")
        _ = eval(dev,"for (const op of ['join','leave','join','oldPeer']) document.querySelector('[data-lab='+op+']').click()")
        check(dev,"$('labOutput').textContent.includes('stale')")
        check(pet,"!localStorage.getItem('crosspet-plugin:demo').includes('labOnly')")
        _ = eval(dev,"$('labStop').click()")
        check(dev,"!$('labPet').childElementCount")
        func openPanel() throws -> WKWebView {
            let menu = NSMenu()
            app.pluginPanels.appendMenu(to:menu)
            guard let commands = menu.items.first?.submenu, commands.items.count == 1 else { throw NSError(domain:"Missing plugin menu",code:1) }
            commands.performActionForItem(at:0)
            let until=Date().addingTimeInterval(4)
            while app.pluginPanels.windows.isEmpty && Date()<until { RunLoop.main.run(until:Date().addingTimeInterval(0.03)) }
            guard let panel=app.pluginPanels.windows.values.first else { throw NSError(domain:"Missing panel",code:2) }
            panel.window.setFrameOrigin(NSPoint(x:-15000,y:-15000))
            check(panel.view,"document.querySelector('[data-block=face] img')?.naturalWidth>0 && document.querySelector('[data-block=broken] img')?.hidden && document.querySelector('progress')?.value===0.5")
            check(panel.view, "!!document.querySelector('[data-field=new]')")
            return panel.view
        }
        let first = try openPanel()
        let again = try openPanel()
        precondition(first === again && app.pluginPanels.windows.count==1)
        _ = eval(first,"const input=document.querySelector('[data-field=new]');input.value='test';input.dispatchEvent(new Event('input')); document.querySelector('button').click()")
        check(pet,"window.panelCount===1")
        check(first,"document.querySelector('[data-block=total]').textContent==='1' && !document.querySelector('input').value")
        app.pluginPanels.windows.values.first!.window.close()
        check(pet,"!pluginManager.panels.state(pluginManager.core.get('demo'),{id:'todo'}).open")
        let reopened=try openPanel()
        check(reopened,"document.querySelector('[data-block=total]').textContent==='1'")
        try write(2)   // 代码变了：先停下，设置里重新信任才运行
        check(pet,"starts===1 && stops===1")
        check(settings,"document.querySelector('#userPluginList button').textContent==='信任并启用'")
        _ = eval(settings,"document.querySelector('#userPluginList button').click()")
        check(pet,"starts===2 && stops===1")
        precondition(app.pluginPanels.windows.isEmpty)
        _ = try openPanel()
        _ = eval(pet,"handleClick('pat')")
        check(pet,"hits===3")
        _ = eval(settings,"document.querySelector('#userPluginList button').click()")
        check(pet,"stops===2 && mods===null")
        // 更新后还在：换掉整套网页、清空网页存储（换一个空的存储），只靠数据目录找回启用状态和数据
        _ = eval(settings,"document.querySelector('#userPluginList button').click()")
        check(pet,"starts===3")
        _ = eval(pet,"pluginManager.core.request(pluginManager.core.get('demo'),'storage.set',{key:'keep',value:'2026-12-22T00:00:00Z'})")
        let saveBy = Date().addingTimeInterval(4)
        while !app.restorePluginsCode().contains("keep") && Date() < saveBy { RunLoop.main.run(until: Date().addingTimeInterval(0.05)) }
        try fm.removeItem(at: web)
        try fm.copyItem(at: URL(fileURLWithPath: fm.currentDirectoryPath).appendingPathComponent("app/web"), to: web)
        let cleanConfig = WKWebViewConfiguration()
        cleanConfig.websiteDataStore = .nonPersistent()
        cleanConfig.userContentController.add(self, name: "pet")
        let updated = WKWebView(frame: NSRect(x:0,y:0,width:660,height:740), configuration: cleanConfig)
        updated.loadFileURL(web.appendingPathComponent("index.html"), allowingReadAccessTo: root)
        check(updated,"typeof restorePlugins==='function' && typeof init==='function'")
        check(updated,"localStorage.length===0 || !localStorage.getItem('crosspet-enabled-plugins-v1')")
        app.web = updated
        _ = eval(updated,"window.starts=0;window.stops=0;window.hits=0;\(app.restorePluginsCode());init({characters:{gpt:{name:'GPT',poses:{idle:[''],pat:['']}}}})")
        check(updated,"starts===1")
        check(updated,"pluginManager.core.get('demo').data.values.keep==='2026-12-22T00:00:00Z'")
        let gone = root.appendingPathComponent("gone.js")
        try fm.moveItem(at: demo, to: gone)
        check(updated,"stops===1")
        try fm.moveItem(at: gone, to: demo)
        check(updated,"starts===2")
        app.web = pet
        _ = eval(settings,"document.querySelector('#userPluginList button').click()")
        check(pet,"mods===null")
        let empty = NSMenu()
        app.pluginPanels.appendMenu(to:empty)
        precondition(empty.items.isEmpty && app.pluginPanels.windows.isEmpty)
        _ = eval(pet,"handleClick('pat')")
        check(pet,"hits===3")
    }
}
