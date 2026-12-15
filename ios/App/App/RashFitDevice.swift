import UIKit
import Capacitor

@objc(RashFitDevicePlugin)
public final class RashFitDevicePlugin: CAPPlugin, CAPBridgedPlugin, UIDocumentPickerDelegate {
    public let identifier = "RashFitDevicePlugin"
    public let jsName = "RashFitDevice"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "keepAwake", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "exportBackup", returnType: CAPPluginReturnPromise)
    ]

    private var pendingExport: CAPPluginCall?
    private var temporaryDirectory: URL?

    @objc func keepAwake(_ call: CAPPluginCall) {
        let enabled = call.getBool("enabled") ?? false
        DispatchQueue.main.async {
            let app = UIApplication.shared
            app.isIdleTimerDisabled = enabled && app.applicationState == .active
            call.resolve()
        }
    }

    // No blanket filesystem permission or user-supplied destination path.
    @objc func exportBackup(_ call: CAPPluginCall) {
        guard let json = call.getString("json") else {
            call.reject("No backup data")
            return
        }
        DispatchQueue.main.async {
            guard self.pendingExport == nil, let presenter = self.bridge?.viewController,
                  presenter.presentedViewController == nil else {
                call.reject("The file picker is busy")
                return
            }
            let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
            let file = folder.appendingPathComponent("RashFit-history.json")
            self.pendingExport = call
            self.temporaryDirectory = folder
            do {
                try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
                try Data(json.utf8).write(to: file, options: [.atomic, .completeFileProtection])
                let picker = UIDocumentPickerViewController(forExporting: [file], asCopy: true)
                picker.delegate = self
                picker.modalPresentationStyle = .fullScreen
                presenter.present(picker, animated: true)
            } catch {
                self.finishExport(saved: false)
            }
        }
    }

    public func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        finishExport(saved: !urls.isEmpty)
    }

    public func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        finishExport(saved: false)
    }

    private func finishExport(saved: Bool) {
        if let folder = temporaryDirectory { try? FileManager.default.removeItem(at: folder) }
        temporaryDirectory = nil
        let call = pendingExport
        pendingExport = nil
        if saved { call?.resolve() } else { call?.reject("Backup not saved") }
    }
}
