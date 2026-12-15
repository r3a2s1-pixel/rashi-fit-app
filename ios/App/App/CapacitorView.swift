import SwiftUI
import Capacitor
import WebKit

private final class WorkoutViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        bridge?.registerPluginInstance(RashFitDevicePlugin())
        bridge?.registerPluginInstance(RashFitHeartPlugin())
        webView?.scrollView.keyboardDismissMode = .interactive
        webView?.isOpaque = false
    }
}

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        WorkoutViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}
