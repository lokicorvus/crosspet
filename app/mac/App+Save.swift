import AppKit
import UniformTypeIdentifiers
import WebKit

/// 设置「高级 → 存档」：导出、导入、备份文件夹。检查文件和两边对比在网页（save-file.js），写文件在 SaveFile.swift
extension App {
    var saveFiles: SaveFile { SaveFile(root: root) }

    private func currentSave() -> [String: Any] {
        saveFiles.pack(version: currentVersion, names: defaults.dictionary(forKey: "names") as? [String: String] ?? [:],
                       skins: defaults.dictionary(forKey: "skins") as? [String: String] ?? [:])
    }
    private func saveDone(_ error: String? = nil) {
        settingsWeb?.evaluateJavaScript("saveDone(\(Self.json(["ok": error == nil, "error": error ?? ""])))", completionHandler: nil)
    }

    func exportSave() {
        guard let window = settingsWindow else { return }
        let panel = NSSavePanel()
        panel.allowedContentTypes = [.json]
        panel.nameFieldStringValue = "CrossPet-\(Lang.t("存档"))-\(SaveFile.day(Date())).json"
        panel.beginSheetModal(for: window) { [weak self] response in
            guard let self, response == .OK, let url = panel.url else { return }
            do { try SaveFile.write(self.currentSave(), to: url) } catch {
                appLog("导出存档失败: \(error.localizedDescription)")
                self.saveDone("没能导出，换个位置再试")
            }
        }
    }

    func pickSave() {
        guard let window = settingsWindow else { return }
        let panel = NSOpenPanel()
        panel.allowedContentTypes = [.json]
        panel.canChooseDirectories = false
        panel.allowsMultipleSelection = false
        panel.beginSheetModal(for: window) { [weak self] response in
            guard let self, response == .OK, let url = panel.url else { return }
            let size = (try? url.resourceValues(forKeys: [.fileSizeKey]))?.fileSize ?? 0
            guard size <= SaveFile.maxBytes else { self.saveDone("文件太大了，不像是 CrossPet 的存档"); return }
            let text = (try? Data(contentsOf: url)).flatMap { String(data: $0, encoding: .utf8) }
            let arg: [String: Any] = ["text": text ?? NSNull(), "current": self.currentSave()]
            self.settingsWeb?.evaluateJavaScript("savePicked(\(Self.json(arg)))", completionHandler: nil)
        }
    }

    /// 设置页点了「换成这份」：先备份，再写，再重载桌宠页面（载入完在 restore 之前整份换，见 adoptSaveCode）
    func importSave(_ save: [String: Any]) {
        do { try saveFiles.backup(currentSave()) } catch {
            appLog("导入前备份失败: \(error.localizedDescription)")
            saveDone("没能备份现在的进度，所以没有导入")
            return
        }
        importingSave = true   // 旧页面还在记账：从这里到重载完，它发来的存档都不收
        cardsWindow?.close()
        closeNotebook(animated: false)
        do { try saveFiles.stage(save, id: UUID().uuidString) } catch {
            appLog("导入存档失败: \(error.localizedDescription)")
            importingSave = false
            saveDone("没写进去，已经换回原来的进度")
            return
        }
        guard applyPendingSave() else {
            importingSave = false
            saveDone("没写进去，已经换回原来的进度")
            return
        }
        web.reload()
        saveDone()
        pushSettings()
    }

    /// 启动时也调一次：上次导入到一半断电的接着做完
    @discardableResult
    func applyPendingSave() -> Bool {
        do {
            guard let save = try saveFiles.apply() else { return false }
            defaults.set(save["names"] as? [String: String] ?? [:], forKey: "names")
            defaults.set(save["skins"] as? [String: String] ?? [:], forKey: "skins")
            appLog("导入了存档")
            return true
        } catch {
            appLog("导入存档失败，换回原来的: \(error.localizedDescription)")
            return false
        }
    }

    /// 放在 restore 之前执行的一句；没导入过是空的
    func adoptSaveCode() -> String {
        guard let stamp = saveFiles.stamp else { return "" }
        return "adoptSave({ stamp: \(quote(stamp)), notebook: \(savedNotebookJSON()), cards: \(savedCardsJSON()), friendship: \(savedFriendshipJSON()) }); "
    }

    func openBackups() {
        try? FileManager.default.createDirectory(at: saveFiles.backups, withIntermediateDirectories: true)
        NSWorkspace.shared.open(saveFiles.backups)
    }
}
