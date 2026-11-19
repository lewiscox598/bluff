// The capture's connection and its handoff (task P4-16): start and stop, the token first and then dropped,
// no audio before ready, frames chunked as the API reads them, the consent rule, and the App Group container
// holding no audio and left empty when cleared.
import XCTest
@testable import BluffCaptureCore

final class FakeSocket: CaptureSocket {
    var onOpen: (() -> Void)?
    var onText: ((String) -> Void)?
    var onClose: ((Int, String) -> Void)?
    var opened = 0, texts: [String] = [], datas: [Data] = [], closedWith: [Int] = []
    func open() { opened += 1 }
    func send(text: String) { texts.append(text) }
    func send(data: Data) { datas.append(data) }
    func close(code: Int) { closedWith.append(code) }
    func ready(recorded: Bool) { onText?(#"{"type":"ready","consent":{"version":"phone-draft-2026-11-18","recorded":\#(recorded)}}"#) }
}

let mono48 = PCMFormat(sampleRate: 48000, channels: 1, isFloat: true, bitsPerChannel: 32)
func push(_ session: CaptureSession, seconds: Double, rate: Double = 48000) {
    let samples = [Float](repeating: 0.1, count: Int(rate * seconds))
    samples.withUnsafeBytes { session.push([$0], format: PCMFormat(sampleRate: rate, channels: 1, isFloat: true, bitsPerChannel: 32)) }
}

final class SessionTests: XCTestCase {
    func testStartSendsTheTokenFirstThenStreamsFramesOnlyAfterReady() throws {
        let socket = FakeSocket()
        var ends: [CaptureEnd] = []
        let session = CaptureSession(socket: socket, token: "t0k", now: { 1_700_000_000_123 }, onEnd: { ends.append($0) })
        session.start(); session.start()
        XCTAssertEqual(socket.opened, 1, "a second start does nothing")
        socket.onOpen?()
        XCTAssertEqual(socket.texts, [#"{"token":"t0k","type":"auth"}"#])
        push(session, seconds: 0.5)
        XCTAssertTrue(socket.datas.isEmpty, "nothing before ready, and nothing queued")
        socket.ready(recorded: true)
        XCTAssertEqual(session.state, .streaming)
        push(session, seconds: 1)
        XCTAssertEqual(socket.datas.count, 10)
        XCTAssertTrue(socket.datas.allSatisfy { $0.count == 3200 })
        XCTAssertEqual(socket.texts.last, #"{"at":1700000000123,"n":9,"type":"frame"}"#)
        session.stop(); session.stop()
        XCTAssertEqual(socket.closedWith, [1000])
        XCTAssertEqual(ends, [.stopped], "onEnd once")
        push(session, seconds: 1)
        XCTAssertEqual(socket.datas.count, 10, "nothing after stop")
    }

    func testAReadyWithoutRecordedConsentEndsWithoutSendingAudioOrConsent() {
        let socket = FakeSocket()
        var ends: [CaptureEnd] = []
        let session = CaptureSession(socket: socket, token: "t", onEnd: { ends.append($0) })
        session.start(); socket.onOpen?(); socket.ready(recorded: false)
        push(session, seconds: 1)
        XCTAssertEqual(ends, [.consentNeeded])
        XCTAssertTrue(socket.datas.isEmpty)
        XCTAssertFalse(socket.texts.contains { $0.contains("consent") }, "the notice is accepted in the app, never here")
    }

    func testTheAPIClosingEndsIt() {
        let socket = FakeSocket()
        var ends: [CaptureEnd] = []
        let session = CaptureSession(socket: socket, token: "t", onEnd: { ends.append($0) })
        session.start(); socket.onOpen?(); socket.ready(recorded: true)
        socket.onClose?(4401, "token expired")
        XCTAssertEqual(ends, [.closed(4401, "token expired")])
        XCTAssertEqual(ends[0].status, "closed-4401-expired")
        XCTAssertTrue(socket.closedWith.isEmpty, "already closed")
    }

    func testFlagsAndRetractionsArePassedOnAndJunkIgnored() {
        let socket = FakeSocket()
        var flags: [Data] = [], retracted: [Int] = []
        let session = CaptureSession(socket: socket, token: "t", onFlags: { flags.append($0) }, onRetract: { retracted.append($0) })
        session.start(); socket.onOpen?(); socket.ready(recorded: true)
        socket.onText?(#"{"type":"flags","flags":[{"id":3,"fallacy":"Straw man","quote":"q","confidence":90}]}"#)
        socket.onText?(#"{"type":"retract","id":3}"#)
        socket.onText?("not json"); socket.onText?(#"{"type":"flags","flags":"no"}"#)
        XCTAssertEqual(flags.count, 1); XCTAssertEqual(retracted, [3])
    }

    func testARateChangeMidCaptureCarriesOnAndABadRateEnds() {
        let socket = FakeSocket()
        var ends: [CaptureEnd] = []
        let session = CaptureSession(socket: socket, token: "t", onEnd: { ends.append($0) })
        session.start(); socket.onOpen?(); socket.ready(recorded: true)
        push(session, seconds: 1, rate: 48000)
        push(session, seconds: 1, rate: 44100)
        XCTAssertEqual(socket.datas.count, 20)
        push(session, seconds: 1, rate: 8000)
        XCTAssertEqual(ends, [.badAudio])
    }

    // The App Group container: the token once, notes capped, no audio, and nothing left after clear().
    func testTheHandoffHoldsNoAudioAndIsEmptyWhenCleared() throws {
        let root = FileManager.default.temporaryDirectory.appendingPathComponent("bluff-\(UUID().uuidString)")
        let shared = SharedContainer(url: root)
        try shared.putToken("abc")
        XCTAssertEqual(shared.takeToken(), "abc")
        XCTAssertNil(shared.takeToken(), "once only")
        try shared.putToken("old")
        XCTAssertNil(shared.takeToken(now: Date().addingTimeInterval(121)), "a stale token is refused")
        XCTAssertNil(shared.takeToken(), "and deleted")

        for i in 0..<60 { try shared.addNotes(fromFlagsMessage: Data(#"{"type":"flags","flags":[{"id":\#(i),"quote":"q"}]}"#.utf8)) }
        XCTAssertEqual(shared.readNotes().count, 50)
        try shared.removeNote(id: 59)
        XCTAssertEqual(shared.readNotes().count, 49)
        try shared.putStatus(CaptureEnd.stopped.status)
        XCTAssertEqual(shared.readStatus(), "stopped")

        // A whole capture through the session with the container as its sink writes no audio anywhere in it.
        let socket = FakeSocket()
        let session = CaptureSession(socket: socket, token: "t", onFlags: { try? shared.addNotes(fromFlagsMessage: $0) })
        session.start(); socket.onOpen?(); socket.ready(recorded: true)
        push(session, seconds: 5)
        let names = try FileManager.default.contentsOfDirectory(atPath: root.path).sorted()
        XCTAssertEqual(names, ["notes.json", "status.json"])
        let sizes = try names.map { try XCTUnwrap(FileManager.default.attributesOfItem(atPath: root.appendingPathComponent($0).path)[.size] as? Int) }
        XCTAssertLessThan(sizes.reduce(0, +), 8 * 1024, "small notes and a status, not 5 s of audio (160 KB)")
        XCTAssertTrue(Set(names).isSubset(of: SharedContainer.files))

        shared.clear()
        XCTAssertFalse(FileManager.default.fileExists(atPath: root.path))
    }
}
