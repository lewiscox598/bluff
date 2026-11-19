// The native audio path (task P4-16): the same 16 kHz PCM16 bytes as mobile/src/pcm.ts (and so the extension),
// every layout a capture hands over read to the right mono samples, and 100 ms frames of 3,200 bytes.
import CoreMedia
import XCTest
@testable import BluffCaptureCore

func fixture(_ name: String) throws -> Data {
    let url = try XCTUnwrap(Bundle.module.url(forResource: name, withExtension: nil, subdirectory: "Fixtures"))
    return try Data(contentsOf: url)
}

func floats(_ data: Data) -> [Float] {
    data.withUnsafeBytes { raw in (0..<data.count / 4).map { Float(bitPattern: UInt32(littleEndian: raw.loadUnaligned(fromByteOffset: $0 * 4, as: UInt32.self))) } }
}

final class AudioPathTests: XCTestCase {
    func testSameBytesAsTheTypeScriptAt48And441kHzWhateverTheBufferSizes() throws {
        for rate in [48000, 44100] {
            let input = floats(try fixture("input-\(rate).f32"))
            let expected = try fixture("frames-\(rate).pcm16")
            XCTAssertEqual(expected.count, 5 * 3200, "half a second is five frames")
            for chunk in [1, 128, 1024, 4096, input.count] {
                var got = Data()
                let d = try Downsampler(inputRate: Double(rate)) { got.append(contentsOf: frameBytes($0)) }
                var i = 0
                while i < input.count { d.push(input[i..<min(i + chunk, input.count)]); i += chunk }
                XCTAssertEqual(got, expected, "\(rate) Hz in chunks of \(chunk)")
            }
        }
    }

    func testFramesAre1600SamplesOf3200LittleEndianBytes() throws {
        var frames: [[Int16]] = []
        let d = try Downsampler(inputRate: 48000) { frames.append($0) }
        d.push([Float](repeating: 0.25, count: 48000))
        XCTAssertEqual(frames.count, 10, "one second is ten 100 ms frames")
        XCTAssertTrue(frames.allSatisfy { $0.count == 1600 })
        XCTAssertEqual(frameBytes([0x0102, -2]), [0x02, 0x01, 0xfe, 0xff])
        XCTAssertEqual(toPCM16(1.5), 32767); XCTAssertEqual(toPCM16(-1.5), -32768); XCTAssertEqual(toPCM16(0), 0)
    }

    func testRefusesRatesItCannotResampleExactly() {
        for rate in [8000.0, 15999, 44100.5, 0, -48000, 1e9] {
            XCTAssertThrowsError(try Downsampler(inputRate: rate) { _ in }, "\(rate)")
        }
    }

    func testReadsEveryLayoutToMono() {
        let reader = SampleReader()
        // Stereo int16, little-endian, interleaved: (0.5, -0.5) and (0.25, 0.25).
        let le: [UInt8] = [0x00, 0x40, 0x00, 0xc0, 0x00, 0x20, 0x00, 0x20]
        le.withUnsafeBytes { XCTAssertEqual(Array(reader.read([$0], format: PCMFormat(sampleRate: 44100, channels: 2, isFloat: false, bitsPerChannel: 16))), [0, 0.25]) }
        // The same, big-endian (ReplayKit's app audio on some devices).
        let be: [UInt8] = [0x40, 0x00, 0xc0, 0x00, 0x20, 0x00, 0x20, 0x00]
        be.withUnsafeBytes { XCTAssertEqual(Array(reader.read([$0], format: PCMFormat(sampleRate: 44100, channels: 2, isFloat: false, bitsPerChannel: 16, isBigEndian: true))), [0, 0.25]) }
        // Float32, one buffer per channel (ScreenCaptureKit's usual layout).
        let left: [Float] = [1, 0.5], right: [Float] = [0, -0.5]
        left.withUnsafeBytes { l in right.withUnsafeBytes { r in
            XCTAssertEqual(Array(reader.read([l, r], format: PCMFormat(sampleRate: 48000, channels: 2, isFloat: true, bitsPerChannel: 32, isNonInterleaved: true))), [0.5, 0])
        } }
        // A shorter buffer after a longer one reads only its own samples.
        let one: [Float] = [0.75]
        one.withUnsafeBytes { XCTAssertEqual(Array(reader.read([$0], format: PCMFormat(sampleRate: 48000, channels: 1, isFloat: true, bitsPerChannel: 32))), [0.75]) }
    }

    func testFormatDescriptionsOnlyLinearPCMFloat32OrInt16() {
        var d = AudioStreamBasicDescription(mSampleRate: 44100, mFormatID: kAudioFormatLinearPCM,
                                            mFormatFlags: kAudioFormatFlagIsSignedInteger | kAudioFormatFlagIsBigEndian | kAudioFormatFlagIsPacked,
                                            mBytesPerPacket: 4, mFramesPerPacket: 1, mBytesPerFrame: 4, mChannelsPerFrame: 2, mBitsPerChannel: 16, mReserved: 0)
        XCTAssertEqual(PCMFormat(d), PCMFormat(sampleRate: 44100, channels: 2, isFloat: false, bitsPerChannel: 16, isBigEndian: true))
        d.mBitsPerChannel = 24
        XCTAssertNil(PCMFormat(d), "24-bit is refused, not guessed at")
        d.mFormatID = kAudioFormatMPEG4AAC; d.mBitsPerChannel = 16
        XCTAssertNil(PCMFormat(d))
    }

    func testReadsACaptureSampleBufferInPlace() throws {
        let samples: [Int16] = (0..<4410).map { Int16(10000 * sin(Double($0) / 7)) }
        let buffer = try makeSampleBuffer(samples, rate: 44100)
        let reader = SampleReader()
        let (format, mono) = try reader.read(buffer)
        XCTAssertEqual(format.sampleRate, 44100)
        XCTAssertEqual(mono.count, 4410)
        XCTAssertEqual(mono[mono.startIndex + 11], Float(Double(samples[11]) / 32768), accuracy: 1e-7)
    }
}

// A mono int16 CMSampleBuffer, as a capture delivers.
func makeSampleBuffer(_ samples: [Int16], rate: Double) throws -> CMSampleBuffer {
    var asbd = AudioStreamBasicDescription(mSampleRate: rate, mFormatID: kAudioFormatLinearPCM,
                                           mFormatFlags: kAudioFormatFlagIsSignedInteger | kAudioFormatFlagIsPacked,
                                           mBytesPerPacket: 2, mFramesPerPacket: 1, mBytesPerFrame: 2, mChannelsPerFrame: 1, mBitsPerChannel: 16, mReserved: 0)
    var description: CMAudioFormatDescription?
    XCTAssertEqual(CMAudioFormatDescriptionCreate(allocator: nil, asbd: &asbd, layoutSize: 0, layout: nil, magicCookieSize: 0, magicCookie: nil, extensions: nil, formatDescriptionOut: &description), noErr)
    let bytes = samples.count * 2
    var block: CMBlockBuffer?
    XCTAssertEqual(CMBlockBufferCreateWithMemoryBlock(allocator: nil, memoryBlock: nil, blockLength: bytes, blockAllocator: nil, customBlockSource: nil,
                                                      offsetToData: 0, dataLength: bytes, flags: kCMBlockBufferAssureMemoryNowFlag, blockBufferOut: &block), noErr)
    _ = samples.withUnsafeBytes { CMBlockBufferReplaceDataBytes(with: $0.baseAddress!, blockBuffer: block!, offsetIntoDestination: 0, dataLength: bytes) }
    var buffer: CMSampleBuffer?
    XCTAssertEqual(CMAudioSampleBufferCreateReadyWithPacketDescriptions(allocator: nil, dataBuffer: block!, formatDescription: description!, sampleCount: samples.count,
                                                                        presentationTimeStamp: .zero, packetDescriptions: nil, sampleBufferOut: &buffer), noErr)
    return try XCTUnwrap(buffer)
}
