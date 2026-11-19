// The iPhone capture's resampler (task P4-16): mobile/src/pcm.ts (itself extension/pcm-worklet.js) ported line
// for line, so the API receives the same 16 kHz mono PCM16 frames of 1,600 samples (100 ms, 3,200 bytes) from
// the phone's captured sound as from a tab. Weights and history are kept as Float, and each output is summed
// as Double, exactly as the TypeScript does with Float32Array and JavaScript numbers; DownsamplerTests compares
// the bytes with frames src/pcm.ts made (scripts/capture-fixture.ts). All memory is allocated up front.
import Foundation

public let outputRate = 16000
public let frameSamples = 1600

private let cutoffHz = 7250.0
private let transitionHz = 1500.0
private let blackmanWidth = 5.5

private func greatestCommonDivisor(_ a: Int, _ b: Int) -> Int { b == 0 ? a : greatestCommonDivisor(b, a % b) }

// JavaScript's Math.round, which rounds halves up.
@inline(__always) func jsRound(_ x: Double) -> Double { (x + 0.5).rounded(.down) }

@inline(__always) public func toPCM16(_ sample: Double) -> Int16 {
    let clamped = max(-1, min(1, sample))
    return Int16(jsRound(clamped < 0 ? clamped * 32768 : clamped * 32767))
}

public enum DownsamplerError: Error, Equatable { case badRate(Double) }

public final class Downsampler {
    public let up: Int
    public let down: Int
    public let tapCount: Int
    private var bank: [Float]
    private var history: [Float]
    private var writeIndex = 0
    private var offset = 0
    private var frame: [Int16]
    private var frameFill = 0
    private let onFrame: ([Int16]) -> Void

    // onFrame receives each finished frame; the array is the caller's to keep.
    public init(inputRate: Double, frameSamples: Int = frameSamples, onFrame: @escaping ([Int16]) -> Void) throws {
        guard inputRate.rounded() == inputRate, inputRate >= Double(outputRate), inputRate <= 384_000 else { throw DownsamplerError.badRate(inputRate) }
        let rate = Int(inputRate)
        let divisor = greatestCommonDivisor(rate, outputRate)
        up = outputRate / divisor
        down = rate / divisor
        tapCount = Int((blackmanWidth * Double(rate) / transitionHz).rounded(.up)) | 1
        self.onFrame = onFrame
        frame = [Int16](repeating: 0, count: frameSamples)
        history = [Float](repeating: 0, count: tapCount)
        bank = [Float](repeating: 0, count: up * tapCount)
        let centre = Double(tapCount - 1) / 2
        let cutoff = cutoffHz / Double(rate)
        for phase in 0..<up {
            var sum = 0.0
            for tap in 0..<tapCount {
                let distance = centre - Double(tap) + Double(phase) / Double(up)
                let position = distance / (centre + 1)
                let sinc = distance == 0 ? 1 : sin(2 * Double.pi * cutoff * distance) / (2 * Double.pi * cutoff * distance)
                let window = abs(position) >= 1 ? 0 : 0.42 + 0.5 * cos(Double.pi * position) + 0.08 * cos(2 * Double.pi * position)
                let weight = sinc * window
                bank[phase * tapCount + tap] = Float(weight)
                sum += weight
            }
            for tap in 0..<tapCount { bank[phase * tapCount + tap] = Float(Double(bank[phase * tapCount + tap]) / sum) }
        }
    }

    public func push<C: Collection>(_ samples: C) where C.Element == Float {
        for sample in samples {
            history[writeIndex] = sample
            while offset < up {
                emit(offset)
                offset += down
            }
            offset -= up
            writeIndex = (writeIndex + 1) % tapCount
        }
    }

    private func emit(_ offset: Int) {
        let start = (up - 1 - offset) * tapCount
        var value = 0.0
        var read = writeIndex
        history.withUnsafeBufferPointer { h in
            bank.withUnsafeBufferPointer { b in
                for tap in 0..<tapCount {
                    value += Double(h[read]) * Double(b[start + tap])
                    read = read == 0 ? tapCount - 1 : read - 1
                }
            }
        }
        frame[frameFill] = toPCM16(value)
        frameFill += 1
        if frameFill == frame.count {
            onFrame(frame)
            frameFill = 0
        }
    }
}

// A frame as the API reads it: 16-bit little-endian, whatever the phone's own byte order.
public func frameBytes(_ frame: [Int16]) -> [UInt8] {
    var out = [UInt8](repeating: 0, count: frame.count * 2)
    for (i, s) in frame.enumerated() {
        let u = UInt16(bitPattern: s.littleEndian)
        out[i * 2] = UInt8(u & 0xff)
        out[i * 2 + 1] = UInt8(u >> 8)
    }
    return out
}
