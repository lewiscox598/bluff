// Captured sound as mono float samples (task P4-16), whatever layout the capture hands over: 16-bit integer or
// 32-bit float, interleaved or one buffer per channel, little- or big-endian (ReplayKit's app audio has been
// big-endian on some devices; ScreenCaptureKit gives float). Channels are averaged, as the extension's
// mixToMono and mobile/src/pcm.ts monoFromBuffer average them. The output buffer is reused, so a long capture
// allocates nothing per buffer once it has seen its largest one.
import CoreMedia

public struct PCMFormat: Equatable {
    public var sampleRate: Double
    public var channels: Int
    public var isFloat: Bool
    public var bitsPerChannel: Int
    public var isBigEndian: Bool
    public var isNonInterleaved: Bool

    public init(sampleRate: Double, channels: Int, isFloat: Bool, bitsPerChannel: Int, isBigEndian: Bool = false, isNonInterleaved: Bool = false) {
        self.sampleRate = sampleRate; self.channels = channels; self.isFloat = isFloat
        self.bitsPerChannel = bitsPerChannel; self.isBigEndian = isBigEndian; self.isNonInterleaved = isNonInterleaved
    }

    // Linear PCM only, float32 or int16: anything else is refused rather than guessed at.
    public init?(_ d: AudioStreamBasicDescription) {
        guard d.mFormatID == kAudioFormatLinearPCM, d.mChannelsPerFrame > 0, d.mSampleRate > 0 else { return nil }
        let flags = d.mFormatFlags
        let isFloat = flags & kAudioFormatFlagIsFloat != 0
        let bits = Int(d.mBitsPerChannel)
        guard (isFloat && bits == 32) || (!isFloat && bits == 16 && flags & kAudioFormatFlagIsSignedInteger != 0) else { return nil }
        self.init(sampleRate: d.mSampleRate, channels: Int(d.mChannelsPerFrame), isFloat: isFloat, bitsPerChannel: bits,
                  isBigEndian: flags & kAudioFormatFlagIsBigEndian != 0, isNonInterleaved: flags & kAudioFormatFlagIsNonInterleaved != 0)
    }
}

public enum SampleReaderError: Error, Equatable { case notPCM, noAudio(OSStatus) }

public final class SampleReader {
    public private(set) var mono: [Float] = []
    public private(set) var count = 0

    public init(reserve: Int = 4096) { mono.reserveCapacity(reserve) }

    // buffers: one interleaved buffer, or one per channel when non-interleaved. Returns the samples read.
    @discardableResult
    public func read(_ buffers: [UnsafeRawBufferPointer], format: PCMFormat) -> ArraySlice<Float> {
        let bytes = format.bitsPerChannel / 8
        let perFrame = format.isNonInterleaved ? bytes : bytes * format.channels
        let frames = (buffers.first?.count ?? 0) / max(perFrame, 1)
        if mono.count < frames { mono.append(contentsOf: repeatElement(0, count: frames - mono.count)) }
        let channels = format.isNonInterleaved ? min(format.channels, buffers.count) : format.channels
        for i in 0..<frames {
            var sum = 0.0
            for c in 0..<channels {
                let (buffer, at) = format.isNonInterleaved ? (buffers[c], i * bytes) : (buffers[0], (i * format.channels + c) * bytes)
                sum += Self.sample(buffer, at, format)
            }
            mono[i] = Float(sum / Double(channels))
        }
        count = frames
        return mono[0..<frames]
    }

    @inline(__always) private static func sample(_ b: UnsafeRawBufferPointer, _ at: Int, _ f: PCMFormat) -> Double {
        if f.isFloat {
            let raw = b.loadUnaligned(fromByteOffset: at, as: UInt32.self)
            return Double(Float(bitPattern: f.isBigEndian ? UInt32(bigEndian: raw) : UInt32(littleEndian: raw)))
        }
        let raw = b.loadUnaligned(fromByteOffset: at, as: UInt16.self)
        return Double(Int16(bitPattern: f.isBigEndian ? UInt16(bigEndian: raw) : UInt16(littleEndian: raw))) / 32768
    }

    // A capture's CMSampleBuffer (ReplayKit or ScreenCaptureKit): its format and its audio, read in place.
    public func read(_ sampleBuffer: CMSampleBuffer) throws -> (PCMFormat, ArraySlice<Float>) {
        guard let description = CMSampleBufferGetFormatDescription(sampleBuffer),
              let asbd = CMAudioFormatDescriptionGetStreamBasicDescription(description)?.pointee,
              let format = PCMFormat(asbd) else { throw SampleReaderError.notPCM }
        var sizeNeeded = 0
        var status = CMSampleBufferGetAudioBufferListWithRetainedBlockBuffer(sampleBuffer, bufferListSizeNeededOut: &sizeNeeded, bufferListOut: nil,
                                                                            bufferListSize: 0, blockBufferAllocator: nil, blockBufferMemoryAllocator: nil, flags: 0, blockBufferOut: nil)
        guard status == noErr else { throw SampleReaderError.noAudio(status) }
        let list = UnsafeMutableRawPointer.allocate(byteCount: sizeNeeded, alignment: MemoryLayout<AudioBufferList>.alignment)
        defer { list.deallocate() }
        let typed = list.bindMemory(to: AudioBufferList.self, capacity: 1)
        var block: CMBlockBuffer?
        status = CMSampleBufferGetAudioBufferListWithRetainedBlockBuffer(sampleBuffer, bufferListSizeNeededOut: nil, bufferListOut: typed, bufferListSize: sizeNeeded,
                                                                        blockBufferAllocator: nil, blockBufferMemoryAllocator: nil,
                                                                        flags: kCMSampleBufferFlag_AudioBufferList_Assure16ByteAlignment, blockBufferOut: &block)
        guard status == noErr else { throw SampleReaderError.noAudio(status) }
        let buffers = UnsafeMutableAudioBufferListPointer(typed).map { UnsafeRawBufferPointer(start: $0.mData, count: Int($0.mDataByteSize)) }
        return withExtendedLifetime(block) { (format, read(buffers, format: format)) }
    }
}
