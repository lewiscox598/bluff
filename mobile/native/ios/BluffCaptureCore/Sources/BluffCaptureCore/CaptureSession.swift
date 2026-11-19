// One capture's listening connection (task P4-16), as mobile/src/connection.ts runs one: the token first; audio
// only once the API answers {type:'ready'} with the phone notice already recorded (the notice is accepted in the
// app, never here); each 100 ms frame as 3,200 bytes, then {type:'frame', n, at}; flags and retractions passed
// on. Audio before ready is dropped, not queued, so nothing builds up. The socket is a protocol, so the tests
// run it with a stand-in; URLSessionCaptureSocket is the real one. No transcript, token or quote is logged.
import Foundation

public protocol CaptureSocket: AnyObject {
    var onOpen: (() -> Void)? { get set }
    var onText: ((String) -> Void)? { get set }
    var onClose: ((Int, String) -> Void)? { get set }
    func open()
    func send(text: String)
    func send(data: Data)
    func close(code: Int)
}

public enum CaptureEnd: Equatable {
    case stopped                 // the person stopped it
    case consentNeeded           // the notice is not recorded: accept it in the app first
    case closed(Int, String)     // the API closed it (codes as proxy/api.js REFUSALS)
    case badAudio                // the capture's audio could not be read
}

public final class CaptureSession {
    public enum State: Equatable { case idle, connecting, streaming, ended(CaptureEnd) }

    public private(set) var state: State = .idle
    public private(set) var framesSent = 0
    private let socket: CaptureSocket
    private var token: String?
    private let now: () -> Double
    private let reader = SampleReader()
    private var downsampler: Downsampler?
    private var rate = 0.0
    private let onFlags: (Data) -> Void
    private let onRetract: (Int) -> Void
    private let onEnd: (CaptureEnd) -> Void

    // onFlags gets the API's flags message as it came (JSON), for the app's cards; onEnd is called once.
    public init(socket: CaptureSocket, token: String, now: @escaping () -> Double = { Date().timeIntervalSince1970 * 1000 },
                onFlags: @escaping (Data) -> Void = { _ in }, onRetract: @escaping (Int) -> Void = { _ in },
                onEnd: @escaping (CaptureEnd) -> Void = { _ in }) {
        self.socket = socket; self.token = token; self.now = now
        self.onFlags = onFlags; self.onRetract = onRetract; self.onEnd = onEnd
    }

    public func start() {
        guard state == .idle else { return }
        state = .connecting
        socket.onOpen = { [weak self] in
            guard let self, let token = self.token else { return }
            self.token = nil // held only until it is sent
            self.socket.send(text: Self.json(["type": "auth", "token": token]))
        }
        socket.onText = { [weak self] in self?.received($0) }
        socket.onClose = { [weak self] code, reason in self?.end(code == 1000 ? .stopped : .closed(code, reason), close: false) }
        socket.open()
    }

    public func stop() { end(.stopped, close: true) }

    // Raw samples (the tests, or any capture that has them as bytes).
    public func push(_ buffers: [UnsafeRawBufferPointer], format: PCMFormat) {
        guard state == .streaming || state == .connecting else { return }
        let samples = reader.read(buffers, format: format)
        resample(samples, rate: format.sampleRate)
    }

    private func resample(_ samples: ArraySlice<Float>, rate newRate: Double) {
        if downsampler == nil || newRate != rate {
            rate = newRate
            downsampler = try? Downsampler(inputRate: newRate.rounded()) { [weak self] frame in self?.sendFrame(frame) }
            if downsampler == nil { end(.badAudio, close: true); return }
        }
        downsampler?.push(samples)
    }

    private func sendFrame(_ frame: [Int16]) {
        guard state == .streaming else { return }
        socket.send(data: Data(frameBytes(frame)))
        socket.send(text: Self.json(["type": "frame", "n": framesSent, "at": Int(now())]))
        framesSent += 1
    }

    private func received(_ text: String) {
        guard let data = text.data(using: .utf8),
              let message = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let type = message["type"] as? String else { return }
        switch type {
        case "ready":
            let consent = message["consent"] as? [String: Any]
            if consent?["recorded"] as? Bool == true { if state == .connecting { state = .streaming } }
            else { end(.consentNeeded, close: true) }
        case "flags":
            if message["flags"] is [Any] { onFlags(data) }
        case "retract":
            if let id = message["id"] as? Int { onRetract(id) }
        default: break
        }
    }

    private func end(_ reason: CaptureEnd, close: Bool) {
        if case .ended = state { return }
        state = .ended(reason)
        token = nil
        downsampler = nil
        if close { socket.close(code: 1000) }
        onEnd(reason)
    }

    static func json(_ object: [String: Any]) -> String {
        let data = (try? JSONSerialization.data(withJSONObject: object, options: [.sortedKeys])) ?? Data("{}".utf8)
        return String(decoding: data, as: UTF8.self)
    }
}

#if canImport(CoreMedia)
import CoreMedia
extension CaptureSession {
    // A capture's audio sample buffer, read in place.
    public func push(_ sampleBuffer: CMSampleBuffer) {
        guard state == .streaming || state == .connecting else { return }
        guard let (format, samples) = try? reader.read(sampleBuffer) else { end(.badAudio, close: true); return }
        resample(samples, rate: format.sampleRate)
    }
}
#endif

// The real socket: URLSession's WebSocket to the API (wss only).
public final class URLSessionCaptureSocket: NSObject, CaptureSocket, URLSessionWebSocketDelegate {
    public var onOpen: (() -> Void)?
    public var onText: ((String) -> Void)?
    public var onClose: ((Int, String) -> Void)?
    private let url: URL
    private var task: URLSessionWebSocketTask?
    private var session: URLSession?

    public init?(url: URL) {
        guard url.scheme == "wss" else { return nil }
        self.url = url
    }

    public func open() {
        let session = URLSession(configuration: .ephemeral, delegate: self, delegateQueue: nil)
        self.session = session
        task = session.webSocketTask(with: url)
        task?.resume()
        receive()
    }

    private func receive() {
        task?.receive { [weak self] result in
            guard let self else { return }
            if case .success(.string(let text)) = result { self.onText?(text) }
            if case .success = result { self.receive() }
        }
    }

    public func send(text: String) { task?.send(.string(text)) { _ in } }
    public func send(data: Data) { task?.send(.data(data)) { _ in } }
    public func close(code: Int) {
        task?.cancel(with: URLSessionWebSocketTask.CloseCode(rawValue: code) ?? .normalClosure, reason: nil)
        session?.finishTasksAndInvalidate()
    }

    public func urlSession(_ s: URLSession, webSocketTask: URLSessionWebSocketTask, didOpenWithProtocol p: String?) { onOpen?() }
    public func urlSession(_ s: URLSession, webSocketTask: URLSessionWebSocketTask, didCloseWith code: URLSessionWebSocketTask.CloseCode, reason: Data?) {
        onClose?(code.rawValue, reason.map { String(decoding: $0, as: UTF8.self) } ?? "")
    }
    public func urlSession(_ s: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        if error != nil { onClose?(1006, "") }
    }
}
