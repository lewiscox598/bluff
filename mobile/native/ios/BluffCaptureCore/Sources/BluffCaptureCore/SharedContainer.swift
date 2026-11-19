// The App Group handoff (task P4-16) between the app and a capture that runs in another process. It holds three
// small files and never audio: the access token for one start (taken once, then deleted; refused if older than
// two minutes), the latest notes for the app's cards (at most 50), and the capture's status. clear() removes
// all of them, and every file is written with complete file protection, so none is readable while the phone is
// locked. Audio stays in memory: the resampler's buffers only.
import Foundation

public struct SharedContainer {
    public static let files = ["handoff.token", "notes.json", "status.json"]
    public static let tokenLifetime: TimeInterval = 120
    public static let maxNotes = 50
    public let url: URL

    public init(url: URL) { self.url = url }

    public static func appGroup(_ id: String) -> SharedContainer? {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: id).map { SharedContainer(url: $0.appendingPathComponent("Bluff", isDirectory: true)) }
    }

    private func file(_ name: String) -> URL { url.appendingPathComponent(name) }

    private func write(_ data: Data, _ name: String) throws {
        try FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
        #if os(iOS)
        try data.write(to: file(name), options: [.atomic, .completeFileProtection])
        #else
        try data.write(to: file(name), options: [.atomic])
        #endif
    }

    public func putToken(_ token: String) throws { try write(Data(token.utf8), "handoff.token") }

    // The token, once: the file is deleted whether or not it is still fresh.
    public func takeToken(now: Date = Date()) -> String? {
        let path = file("handoff.token")
        defer { try? FileManager.default.removeItem(at: path) }
        guard let attributes = try? FileManager.default.attributesOfItem(atPath: path.path),
              let written = attributes[.modificationDate] as? Date,
              now.timeIntervalSince(written) <= Self.tokenLifetime, now.timeIntervalSince(written) >= -5,
              let data = try? Data(contentsOf: path) else { return nil }
        let token = String(decoding: data, as: UTF8.self)
        return token.isEmpty ? nil : token
    }

    // Adds one flags message's flags to the notes, keeping the newest maxNotes.
    public func addNotes(fromFlagsMessage message: Data) throws {
        guard let object = try JSONSerialization.jsonObject(with: message) as? [String: Any], let flags = object["flags"] as? [Any] else { return }
        let all = (readNotes() + flags).suffix(Self.maxNotes)
        try write(try JSONSerialization.data(withJSONObject: Array(all)), "notes.json")
    }

    public func removeNote(id: Int) throws {
        let kept = readNotes().filter { (($0 as? [String: Any])?["id"] as? Int) != id }
        try write(try JSONSerialization.data(withJSONObject: kept), "notes.json")
    }

    public func readNotes() -> [Any] {
        guard let data = try? Data(contentsOf: file("notes.json")) else { return [] }
        return (try? JSONSerialization.jsonObject(with: data) as? [Any]) ?? []
    }

    public func putStatus(_ status: String) throws { try write(try JSONSerialization.data(withJSONObject: ["status": status]), "status.json") }

    public func readStatus() -> String? {
        guard let data = try? Data(contentsOf: file("status.json")),
              let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return nil }
        return object["status"] as? String
    }

    // Everything Bluff put in the container, gone.
    public func clear() { try? FileManager.default.removeItem(at: url) }
}

extension CaptureEnd {
    // The status the app reads, matched to mobile/src/connection.ts endMessage codes.
    public var status: String {
        switch self {
        case .stopped: return "stopped"
        case .consentNeeded: return "consent-needed"
        case .badAudio: return "bad-audio"
        case .closed(let code, let reason): return reason == "token expired" ? "closed-\(code)-expired" : "closed-\(code)"
        }
    }
}
