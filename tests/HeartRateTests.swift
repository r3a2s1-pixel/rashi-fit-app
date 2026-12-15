import Foundation

// Compile with HeartRate.swift as a standalone macOS test. No radio, user
// records, entitlements or iOS simulator required.
@main
struct HeartRateTests {
    static func main() throws {
        precondition(HeartRate.decode(Data([0, 91])) == 91)
        precondition(HeartRate.decode(Data([1, 4, 1])) == 260)
        precondition(HeartRate.decode(Data([6, 141])) == 141)
        precondition(HeartRate.decode(Data([30, 95, 9, 0, 10, 2, 11, 2])) == 95)
        let invalid: [[UInt8]] = [
            [], [0], [0, 0], [1, 60], [4, 121], [1, 45, 1], [8, 130, 0],
            [16, 90], [16, 90, 8], [16, 90, 8, 0, 12]
        ]
        for packet in invalid { precondition(HeartRate.decode(Data(packet)) == nil) }
        for id in ["", ".", "../x", "a/b", "a b", String(repeating: "a", count: 101)] {
            precondition(!HeartRate.validID(id))
        }
        let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        let store = HeartArchive(root: root)
        defer {
            store.close()
            try? FileManager.default.removeItem(at: root)
        }

        let first = HeartRate.Window(id: "Test-1", startMs: 5000, endMs: 15000, offsetMs: 0)!
        let paused = HeartRate.Window(id: first.id, startMs: 0, endMs: 0, offsetMs: 0)!
        let next = HeartRate.Window(id: first.id, startMs: 25000, endMs: 30000, offsetMs: 3500)!
        precondition(HeartRate.Window(id: "../x", startMs: 0, endMs: 1000, offsetMs: 0) == nil)
        precondition(HeartRate.Window(id: "a", startMs: 50, endMs: 20, offsetMs: 0) == nil)
        precondition(HeartRate.Window(id: "a", startMs: 50, endMs: 120, offsetMs: -1) == nil)
        try store.append(99, at: 4999, in: first)
        try store.append(100, at: 5000, in: first)
        try store.append(101, at: 5500, in: first)
        try store.append(111, at: 8400, in: first)
        try store.append(120, at: 9400, in: paused)
        store.close()
        try store.append(126, at: 25000, in: next)
        try store.append(127, at: 25500, in: next)
        try store.append(131, at: 29999, in: next)
        try store.append(135, at: 30000, in: next)
        let expected = [[0, 100], [3, 111], [4, 127], [8, 131]]
        let live = try store.samples(first.id)
        precondition(live == expected)
        let other = HeartRate.Window(id: "test-1", startMs: 100, endMs: 500, offsetMs: 0)!
        try store.append(160, at: 100, in: other)
        try store.discard(first.id)
        let deleted = try store.samples(first.id)
        let untouched = try store.samples(other.id)
        precondition(deleted.isEmpty && untouched == [[0, 160]])
        print("Passed Bluetooth measurement, timer window, persistence and deletion tests.")
    }
}
