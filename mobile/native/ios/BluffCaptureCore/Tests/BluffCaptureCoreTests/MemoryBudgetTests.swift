// The memory budget (task P4-16). A capture extension on iOS is killed at about 50 MB, and a capture in the
// app shares the app's memory, so the core must stay small and must not grow with time: a long run of 48 kHz
// stereo (three minutes in the test, as debug builds are slow) through the whole path (sample buffers in, frames out to a socket that keeps nothing) must add under
// 4 MB to the process's footprint, and the resampler's own buffers stay under 256 KB (106 KB at 44.1 kHz).
import CoreMedia
import Darwin
import XCTest
@testable import BluffCaptureCore

func physicalFootprint() -> Int {
    var info = task_vm_info_data_t()
    var count = mach_msg_type_number_t(MemoryLayout<task_vm_info_data_t>.size / MemoryLayout<natural_t>.size)
    let result = withUnsafeMutablePointer(to: &info) { $0.withMemoryRebound(to: integer_t.self, capacity: Int(count)) { task_info(mach_task_self_, task_flavor_t(TASK_VM_INFO), $0, &count) } }
    return result == KERN_SUCCESS ? Int(info.phys_footprint) : -1
}

final class CountingSocket: CaptureSocket {
    var onOpen: (() -> Void)?, onText: ((String) -> Void)?, onClose: ((Int, String) -> Void)?
    var bytes = 0
    func open() {}
    func send(text: String) {}
    func send(data: Data) { bytes += data.count }
    func close(code: Int) {}
}

final class MemoryBudgetTests: XCTestCase {
    func testALongCaptureAddsUnder4MB() throws {
        let socket = CountingSocket()
        let session = CaptureSession(socket: socket, token: "t")
        session.start(); socket.onOpen?()
        socket.onText?(#"{"type":"ready","consent":{"recorded":true}}"#)
        let samples: [Int16] = (0..<1024 * 2).map { Int16(8000 * sin(Double($0) / 9)) } // stereo pairs
        let buffer = try makeStereoBuffer(samples, rate: 48000)
        // Warm up, so the one-off buffers are counted in the baseline.
        for _ in 0..<200 { session.push(buffer) }
        let before = physicalFootprint()
        XCTAssertGreaterThan(before, 0)
        let buffers = 3 * 60 * 48000 / 1024
        for _ in 0..<buffers { autoreleasepool { session.push(buffer) } }
        let grown = physicalFootprint() - before
        XCTAssertEqual(socket.bytes / 3200, (buffers + 200) * 1024 / 3 / 1600, accuracy: 1, "every frame was sent")
        XCTAssertLessThan(grown, 4 * 1024 * 1024, "grew \(grown / 1024) KB over three minutes")
        print("memory budget: footprint \(before / 1024 / 1024) MB, grew \(grown / 1024) KB over three minutes of capture")
    }

    func testTheResamplersBuffersAreSmall() throws {
        for rate in [44100.0, 48000] {
            let d = try Downsampler(inputRate: rate) { _ in }
            let bytes = d.up * d.tapCount * 4 + d.tapCount * 4 + frameSamples * 2
            XCTAssertLessThan(bytes, 256 * 1024, "\(rate) Hz: \(bytes) bytes")
        }
    }
}

func makeStereoBuffer(_ interleaved: [Int16], rate: Double) throws -> CMSampleBuffer {
    var asbd = AudioStreamBasicDescription(mSampleRate: rate, mFormatID: kAudioFormatLinearPCM,
                                           mFormatFlags: kAudioFormatFlagIsSignedInteger | kAudioFormatFlagIsPacked,
                                           mBytesPerPacket: 4, mFramesPerPacket: 1, mBytesPerFrame: 4, mChannelsPerFrame: 2, mBitsPerChannel: 16, mReserved: 0)
    var description: CMAudioFormatDescription?
    CMAudioFormatDescriptionCreate(allocator: nil, asbd: &asbd, layoutSize: 0, layout: nil, magicCookieSize: 0, magicCookie: nil, extensions: nil, formatDescriptionOut: &description)
    let bytes = interleaved.count * 2
    var block: CMBlockBuffer?
    CMBlockBufferCreateWithMemoryBlock(allocator: nil, memoryBlock: nil, blockLength: bytes, blockAllocator: nil, customBlockSource: nil,
                                       offsetToData: 0, dataLength: bytes, flags: kCMBlockBufferAssureMemoryNowFlag, blockBufferOut: &block)
    _ = interleaved.withUnsafeBytes { CMBlockBufferReplaceDataBytes(with: $0.baseAddress!, blockBuffer: block!, offsetIntoDestination: 0, dataLength: bytes) }
    var buffer: CMSampleBuffer?
    CMAudioSampleBufferCreateReadyWithPacketDescriptions(allocator: nil, dataBuffer: block!, formatDescription: description!, sampleCount: interleaved.count / 2,
                                                         presentationTimeStamp: .zero, packetDescriptions: nil, sampleBufferOut: &buffer)
    return try XCTUnwrap(buffer)
}
