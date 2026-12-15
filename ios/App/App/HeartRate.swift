import Foundation

enum HeartRate {
    // Bluetooth SIG Heart Rate Measurement (2A37). The optional fields are
    // validated for length but never collected. Contact bit 1 is only meaningful
    // when bit 2 says the monitor can detect contact.
    static func decode(_ data: Data) -> Int? {
        let bytes = Array(data)
        guard let flags = bytes.first, flags & 0x06 != 0x04 else { return nil }
        let wide = flags & 1 != 0
        let base = (wide ? 3 : 2) + (flags & 8 != 0 ? 2 : 0)
        let remaining = bytes.count - base
        if flags & 16 != 0 {
            guard remaining >= 2, remaining.isMultiple(of: 2) else { return nil }
        } else if remaining != 0 {
            return nil
        }
        let bpm = Int(bytes[1]) + (wide ? Int(bytes[2]) << 8 : 0)
        return (1...300).contains(bpm) ? bpm : nil
    }

    static func validID(_ id: String) -> Bool {
        (1...100).contains(id.utf8.count) && id.utf8.allSatisfy {
            (48...57).contains($0) || (65...90).contains($0) || (97...122).contains($0) || $0 == 45 || $0 == 95
        }
    }

    struct Window {
        let id: String
        let startMs: Int
        let endMs: Int
        let offsetMs: Int

        init?(id: String, startMs: Int, endMs: Int, offsetMs: Int) {
            guard HeartRate.validID(id), (0...8_640_000_000_000_000).contains(startMs),
                  (0...8_640_000_000_000_000).contains(endMs), endMs == 0 || startMs < endMs,
                  (0...Int(UInt32.max) * 1000).contains(offsetMs) else { return nil }
            self.id = id
            self.startMs = startMs
            self.endMs = endMs
            self.offsetMs = offsetMs
        }

        // This is the active exercise clock. No points during preparation,
        // pauses, lost connections, or after the deadline, even if JS sleeps.
        func second(at now: Int) -> Int? {
            guard startMs <= now, now < endMs else { return nil }
            return (offsetMs + now - startMs) / 1000
        }
    }
}

// Called only on the plugin's serial queue. Append fixed-size points instead
// of rewriting an entire workout once a second. No name, device UUID or raw
// sensor packets go to disk. v1 uses a little-endian UInt32 second, UInt16 BPM.
final class HeartArchive {
    private let root: URL
    private var file: FileHandle?
    private var writing: String?
    private var last = -1

    init(root: URL = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]) {
        self.root = root.appendingPathComponent("RunHeart-v1", isDirectory: true)
    }

    private func url(_ id: String) throws -> URL {
        guard HeartRate.validID(id) else { throw CocoaError(.fileWriteInvalidFileName) }
        // Keep case-sensitive workout IDs distinct even on case-insensitive filesystems.
        return root.appendingPathComponent(id.utf8.map { String(format: "%02x", $0) }.joined() + ".hr")
    }

    func close() {
        try? file?.close()
        file = nil
        writing = nil
        last = -1
    }

    private func open(_ id: String) throws {
        close()
        let path = try url(id)
        let fm = FileManager.default
        try fm.createDirectory(at: root, withIntermediateDirectories: true)
        var folder = root
        var flags = URLResourceValues()
        flags.isExcludedFromBackup = true
        try folder.setResourceValues(flags)
        if !fm.fileExists(atPath: path.path) {
            #if os(iOS)
            try Data().write(to: path, options: [.withoutOverwriting, .completeFileProtectionUntilFirstUserAuthentication])
            #else
            try Data().write(to: path, options: .withoutOverwriting)
            #endif
        }
        let previous = try samples(id)
        let handle = try FileHandle(forWritingTo: path)
        let length = try handle.seekToEnd()
        if length % 6 != 0 {
            // A killed process can leave a partial point. Keep all complete points.
            try handle.truncate(atOffset: length - length % 6)
            _ = try handle.seekToEnd()
        }
        file = handle
        writing = id
        last = previous.last?.first ?? -1
    }

    func append(_ bpm: Int, at now: Int, in window: HeartRate.Window) throws {
        guard let second = window.second(at: now), second <= Int(UInt32.max),
              (1...300).contains(bpm) else { return }
        if writing != window.id { try open(window.id) }
        guard let file, second > last else { return }
        var time = UInt32(second).littleEndian
        var rate = UInt16(bpm).littleEndian
        var bytes = Data(bytes: &time, count: 4)
        bytes.append(Data(bytes: &rate, count: 2))
        try file.write(contentsOf: bytes)
        last = second
    }

    func samples(_ id: String) throws -> [[Int]] {
        let path = try url(id)
        if !FileManager.default.fileExists(atPath: path.path) { return [] }
        let data = try Data(contentsOf: path)
        var result: [[Int]] = []
        data.withUnsafeBytes { (bytes: UnsafeRawBufferPointer) in
            for index in stride(from: 0, to: bytes.count - 5, by: 6) {
                let time = Int(UInt32(littleEndian: bytes.loadUnaligned(fromByteOffset: index, as: UInt32.self)))
                let bpm = Int(UInt16(littleEndian: bytes.loadUnaligned(fromByteOffset: index + 4, as: UInt16.self)))
                if time > (result.last?.first ?? -1), (1...300).contains(bpm) {
                    result.append([time, bpm])
                }
            }
        }
        return result
    }

    func discard(_ id: String) throws {
        if writing == id { close() }
        let path = try url(id)
        if FileManager.default.fileExists(atPath: path.path) {
            try FileManager.default.removeItem(at: path)
        }
    }
}
