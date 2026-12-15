import UIKit
import CoreBluetooth
import Capacitor

@objc(RashFitHeartPlugin)
public final class RashFitHeartPlugin: CAPPlugin, CAPBridgedPlugin, CBCentralManagerDelegate, CBPeripheralDelegate {
    public let identifier = "RashFitHeartPlugin"
    public let jsName = "RashFitHeart"
    public let pluginMethods: [CAPPluginMethod] = [
        "scan", "connect", "disconnect", "status", "window", "history", "discard"
    ].map { CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise) }

    // All BLE callbacks, clock changes, reads and writes share one queue.
    private let queue = DispatchQueue(label: "com.rashi.rashfit.heart")
    private let archive = HeartArchive()
    private let service = CBUUID(string: "180D")
    private let measurement = CBUUID(string: "2A37")
    // WHOOP may already be connected to its own app. Use the vendor services
    // only for discovery. Read exclusively from standard Heart Rate Broadcast.
    private var searchServices: [CBUUID] {
        [service, CBUUID(string: "61080001-8D6D-82B8-614A-1C8CB0F8DCC6"),
         CBUUID(string: "FD4B0001-CCE1-4033-93CE-002D5875F58A")]
    }
    private let enableBroadcast = "Enable Heart Rate Broadcast in WHOOP, then scan again."
    private var central: CBCentralManager?
    private var devices: [String: CBPeripheral] = [:]
    private var names: [String: String] = [:]
    private var selected: CBPeripheral?
    private var recording: HeartRate.Window?
    private var state = "idle"
    private var message: String?
    private var reading: (bpm: Int, at: Int)?
    private var deadline = 0
    private var timeout = 0
    private var watchdog: DispatchSourceTimer?
    private var now: Int { Int(Date().timeIntervalSince1970 * 1000) }

    private func snapshot() -> [String: Any] {
        let list = names.keys.sorted().map { ["id": $0, "name": names[$0] ?? "Heart rate monitor"] }
        var result: [String: Any] = ["state": state, "devices": list]
        if let selected {
            result["name"] = names[selected.identifier.uuidString]
        }
        if let reading, (0..<8000).contains(now - reading.at) {
            result["bpm"] = reading.bpm
            result["at"] = reading.at
        }
        if let message { result["error"] = message }
        return result
    }

    private func emit() {
        let value = snapshot()
        DispatchQueue.main.async { [weak self] in
            // A suspended WKWebView must not accumulate a queue of BPM events.
            if UIApplication.shared.applicationState == .active {
                self?.notifyListeners("state", data: value)
            }
        }
    }

    private func watch() {
        guard watchdog == nil else { return }
        let timer = DispatchSource.makeTimerSource(queue: queue)
        timer.schedule(deadline: .now() + 1, repeating: 1)
        timer.setEventHandler { [weak self] in self?.checkTimeouts() }
        watchdog = timer
        timer.resume()
    }

    private func checkTimeouts() {
        let stamp = now
        if deadline > 0 && stamp >= deadline {
            stop()
        } else if timeout > 0 && stamp >= timeout {
            if state == "scanning" {
                central?.stopScan()
                timeout = 0
                watchdog?.cancel()
                watchdog = nil
                state = "ready"
                emit()
            } else {
                stop("error", "Heart rate monitor timed out. Check your device and scan again.")
            }
        } else if let reading, !(0..<8000).contains(stamp - reading.at) {
            self.reading = nil
            message = "Waiting for a new reading. Check the sensor fit."
            emit()
        }
    }

    private func stop(_ next: String = "idle", _ reason: String? = nil) {
        watchdog?.cancel()
        watchdog = nil
        timeout = 0
        deadline = 0
        if central?.isScanning == true { central?.stopScan() }
        if let peripheral = selected {
            selected = nil
            peripheral.delegate = nil
            if central?.state == .poweredOn { central?.cancelPeripheralConnection(peripheral) }
        }
        devices.removeAll()
        names.removeAll()
        reading = nil
        archive.close()
        state = next
        message = reason
        emit()
    }

    @objc func status(_ call: CAPPluginCall) {
        queue.async {
            self.checkTimeouts()
            call.resolve(self.snapshot())
        }
    }

    @objc func scan(_ call: CAPPluginCall) {
        queue.async {
            self.stop()
            self.state = "scanning"
            self.timeout = self.now + 12_000
            self.watch()
            self.emit()
            if let central = self.central {
                self.centralManagerDidUpdateState(central)
            } else {
                // Creating the manager is the first action that can prompt for permission.
                self.central = CBCentralManager(delegate: self, queue: self.queue,
                    options: [CBCentralManagerOptionShowPowerAlertKey: false])
            }
            call.resolve()
        }
    }

    @objc func connect(_ call: CAPPluginCall) {
        queue.async {
            guard let key = call.getString("id"), let peripheral = self.devices[key],
                  self.selected == nil, let manager = self.central, manager.state == .poweredOn else {
                return call.reject("Choose a monitor from a new scan.")
            }
            manager.stopScan()
            self.selected = peripheral
            self.devices = [key: peripheral]
            self.names = [key: self.names[key] ?? "Heart rate monitor"]
            self.state = "connecting"
            self.timeout = self.now + 15_000
            self.deadline = self.recording.flatMap { $0.endMs > 0 ? $0.endMs : nil } ?? self.now + 120_000
            self.watch()
            self.emit()
            manager.connect(peripheral, options: nil)
            call.resolve()
        }
    }

    @objc func disconnect(_ call: CAPPluginCall) {
        queue.async {
            self.stop()
            call.resolve()
        }
    }

    @objc func window(_ call: CAPPluginCall) {
        queue.async {
            guard let id = call.getString("id"), HeartRate.validID(id),
                  let end = call.getInt("endMs") else { return call.reject("Invalid interval.") }
            if end == -1 {
                if self.recording?.id == id {
                    self.recording = nil
                    self.stop()
                }
            } else {
                guard let next = HeartRate.Window(id: id, startMs: call.getInt("startMs", 0),
                                                  endMs: end, offsetMs: call.getInt("offsetMs", 0)) else {
                    return call.reject("Invalid heart rate recording window.")
                }
                if self.recording?.id != id || end == 0 { self.archive.close() }
                self.recording = next
                if end > 0 && end <= self.now {
                    self.stop()
                } else if self.selected != nil {
                    self.deadline = end == 0 ? self.now + 120_000 : end
                }
            }
            call.resolve()
        }
    }

    @objc func history(_ call: CAPPluginCall) {
        queue.async {
            guard let id = call.getString("id") else { return call.reject("Missing run ID.") }
            do {
                let samples = try self.archive.samples(id)
                call.resolve(["samples": samples])
            } catch { call.reject("Could not read heart rate history.") }
        }
    }

    @objc func discard(_ call: CAPPluginCall) {
        queue.async {
            guard let id = call.getString("id") else { return call.reject("Missing run ID.") }
            if self.recording?.id == id {
                self.recording = nil
                self.stop()
            }
            do {
                try self.archive.discard(id)
                call.resolve()
            } catch { call.reject("Could not remove this heart rate record.") }
        }
    }

    public func centralManagerDidUpdateState(_ central: CBCentralManager) {
        switch central.state {
        case .poweredOn:
            guard state == "scanning" else { return }
            timeout = now + 12_000
            for peripheral in central.retrieveConnectedPeripherals(withServices: searchServices) {
                offer(peripheral, label: peripheral.name)
            }
            central.scanForPeripherals(withServices: searchServices, options: nil)
        case .unauthorized:
            stop("denied", "Allow Bluetooth for RashFit in iPhone Settings.")
        case .poweredOff:
            stop("off", "Turn on Bluetooth and scan again.")
        case .unsupported:
            stop("unsupported", "Bluetooth heart rate monitors are unavailable.")
        case .resetting:
            stop("error", "Bluetooth restarted. Scan again.")
        default:
            break
        }
    }

    private func offer(_ peripheral: CBPeripheral, label: String?) {
        let key = peripheral.identifier.uuidString
        devices[key] = peripheral
        let title = (label ?? peripheral.name ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        names[key] = title.isEmpty ? "Heart rate monitor" : String(title.prefix(64))
        emit()
    }

    public func centralManager(_ central: CBCentralManager, didDiscover peripheral: CBPeripheral,
                               advertisementData: [String: Any], rssi RSSI: NSNumber) {
        guard state == "scanning" else { return }
        offer(peripheral, label: advertisementData[CBAdvertisementDataLocalNameKey] as? String)
    }

    public func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
        guard selected === peripheral else { return }
        peripheral.delegate = self
        peripheral.discoverServices([service])
    }

    public func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?) {
        if selected === peripheral { stop("error", "Could not connect. Check Heart Rate Broadcast and try again.") }
    }

    public func centralManager(_ central: CBCentralManager, didDisconnectPeripheral peripheral: CBPeripheral, error: Error?) {
        guard selected === peripheral else { return }
        guard central.state == .poweredOn, now < deadline, state == "connected" else {
            stop("error", "Monitor disconnected. Scan to reconnect.")
            return
        }
        reading = nil
        message = nil
        state = "reconnecting"
        timeout = now + 30_000
        emit()
        central.connect(peripheral, options: nil)
    }

    public func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
        guard selected === peripheral else { return }
        guard error == nil, let found = peripheral.services?.first(where: { $0.uuid == service }) else {
            stop("error", enableBroadcast)
            return
        }
        peripheral.discoverCharacteristics([measurement], for: found)
    }

    public func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
        guard selected === peripheral else { return }
        guard error == nil, let value = service.characteristics?.first(where: { $0.uuid == measurement }),
              value.properties.contains(.notify) else {
            stop("error", enableBroadcast)
            return
        }
        peripheral.setNotifyValue(true, for: value)
    }

    public func peripheral(_ peripheral: CBPeripheral, didUpdateNotificationStateFor characteristic: CBCharacteristic,
                           error: Error?) {
        guard selected === peripheral, characteristic.uuid == measurement else { return }
        guard characteristic.isNotifying, error == nil else {
            stop("error", enableBroadcast)
            return
        }
        timeout = 0
        state = "connected"
        emit()
    }

    public func peripheral(_ peripheral: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic, error: Error?) {
        guard selected === peripheral, characteristic.uuid == measurement else { return }
        let stamp = now
        // Native deadline checks also cover delayed timers after a screen lock.
        guard stamp < deadline else { stop(); return }
        guard error == nil, let bytes = characteristic.value, let bpm = HeartRate.decode(bytes) else {
            reading = nil
            message = "No usable reading. Check the sensor fit and Heart Rate Broadcast."
            emit()
            return
        }
        if let recording {
            do { try archive.append(bpm, at: stamp, in: recording) }
            catch {
                stop("error", "Could not save heart rate. Check free space and reconnect.")
                return
            }
        }
        message = nil
        reading = (bpm, stamp)
        emit()
    }

    deinit {
        watchdog?.cancel()
    }
}
