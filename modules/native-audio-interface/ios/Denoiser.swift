import Accelerate
import Foundation

/// Background noise reduction for a recorded take: a spectral noise gate,
/// the same family as Audacity's Noise Reduction and BandLab's Denoise. It
/// works best on steady noise: fans, fridges, a fish tank pump, hum, hiss.
///
/// 1. Learn the noise: how loud the background is in each frequency band,
///    from the room sound before the take (the count-in) or, if that's too
///    short, from the take's quietest moments.
/// 2. Gate: in each short slice of the take, bands that rise clearly above
///    the noise (you playing or singing) pass; bands at the noise's level are
///    turned down, not cut to silence, which sounds more natural.
/// 3. The keep/turn-down decisions are smoothed across neighbouring bands
///    and slices, so it doesn't warble ("musical noise").
///
/// Tuning (same names as the Python noisereduce library, which works the same way)
enum Denoiser {
    private static let fftSize = 2048
    private static let hop = 512 // 75% overlap
    /// How far above the noise's average a band must be to count as sound
    private static let thresholdStd: Float = 1.5
    /// Turned-down bands keep this much: about -18 dB
    private static let floorGain: Float = 0.125
    /// Smoothing of the decisions: +/- bands and +/- slices
    private static let smoothBins = 2
    private static let smoothFrames = 3
    /// Too little room sound for a reliable noise sample: use the take's
    /// quietest slices instead (this share of them)
    private static let minNoiseFrames = 8
    private static let quietShare = 0.1

    static func process(_ signal: [Float], room: [Float], sampleRate: Double) -> [Float] {
        let n = fftSize
        let bins = n / 2 + 1
        guard signal.count > n else { return signal }

        let log2n = vDSP_Length(log2(Float(n)))
        guard let setup = vDSP_create_fftsetup(log2n, FFTRadix(kFFTRadix2)) else { return signal }
        defer { vDSP_destroy_fftsetup(setup) }

        // Periodic Hann window, used for analysis and resynthesis
        var window = [Float](repeating: 0, count: n)
        for i in 0..<n { window[i] = 0.5 - 0.5 * cos(2 * .pi * Float(i) / Float(n)) }

        var realp = [Float](repeating: 0, count: n / 2)
        var imagp = [Float](repeating: 0, count: n / 2)
        var frame = [Float](repeating: 0, count: n)
        var dB = [Float](repeating: 0, count: bins)

        // One slice of `x` starting at `start`, windowed and transformed into
        // realp/imagp (vDSP's packed layout: DC in realp[0], Nyquist in imagp[0])
        func analyze(_ x: [Float], _ start: Int) {
            for i in 0..<n {
                let j = start + i
                frame[i] = (j >= 0 && j < x.count ? x[j] : 0) * window[i]
            }
            realp.withUnsafeMutableBufferPointer { rp in
                imagp.withUnsafeMutableBufferPointer { ip in
                    var split = DSPSplitComplex(realp: rp.baseAddress!, imagp: ip.baseAddress!)
                    frame.withUnsafeBufferPointer { fp in
                        fp.baseAddress!.withMemoryRebound(to: DSPComplex.self, capacity: n / 2) {
                            vDSP_ctoz($0, 2, &split, 1, vDSP_Length(n / 2))
                        }
                    }
                    vDSP_fft_zrip(setup, &split, 1, log2n, FFTDirection(FFT_FORWARD))
                }
            }
        }

        // The slice's loudness per band, in dB
        func magnitudesDB() {
            dB[0] = 20 * log10(abs(realp[0]) + 1e-9)
            dB[bins - 1] = 20 * log10(abs(imagp[0]) + 1e-9)
            for k in 1..<(n / 2) {
                let m = sqrt(realp[k] * realp[k] + imagp[k] * imagp[k])
                dB[k] = 20 * log10(m + 1e-9)
            }
        }

        // --- 1. The noise's level per band ---
        var noiseStarts: [Int] = []
        if room.count >= n + hop * (minNoiseFrames - 1) {
            noiseStarts = Array(stride(from: 0, through: room.count - n, by: hop))
        }
        let noiseSource = noiseStarts.isEmpty ? signal : room
        if noiseStarts.isEmpty {
            // The take's quietest slices
            let starts = Array(stride(from: 0, through: signal.count - n, by: hop))
            let energies: [(Int, Float)] = starts.map { s in
                var e: Float = 0
                signal.withUnsafeBufferPointer { vDSP_svesq($0.baseAddress! + s, 1, &e, vDSP_Length(n)) }
                return (s, e)
            }
            let count = max(minNoiseFrames, Int(Double(starts.count) * quietShare))
            noiseStarts = energies.sorted { $0.1 < $1.1 }.prefix(count).map { $0.0 }
        }
        var mean = [Float](repeating: 0, count: bins)
        var meanSq = [Float](repeating: 0, count: bins)
        for s in noiseStarts {
            analyze(noiseSource, s)
            magnitudesDB()
            for k in 0..<bins {
                mean[k] += dB[k]
                meanSq[k] += dB[k] * dB[k]
            }
        }
        let count = Float(noiseStarts.count)
        var threshold = [Float](repeating: 0, count: bins)
        for k in 0..<bins {
            let m = mean[k] / count
            let variance = max(meanSq[k] / count - m * m, 0)
            threshold[k] = m + thresholdStd * sqrt(variance)
        }

        // --- 2. Which bands are sound, slice by slice ---
        let starts = Array(stride(from: -n + hop, to: signal.count, by: hop))
        let frames = starts.count
        var mask = [UInt8](repeating: 0, count: frames * bins)
        for (f, s) in starts.enumerated() {
            analyze(signal, s)
            magnitudesDB()
            let row = f * bins
            for k in 0..<bins where dB[k] > threshold[k] { mask[row + k] = 1 }
        }

        // Smoothing is a box average, done in two passes: across neighbouring
        // bands first (here), then across neighbouring slices (below)
        var bandSum = [UInt8](repeating: 0, count: frames * bins)
        for f in 0..<frames {
            let row = f * bins
            for k in 0..<bins {
                var sum: UInt8 = 0
                for kk in max(k - smoothBins, 0)...min(k + smoothBins, bins - 1) { sum += mask[row + kk] }
                bandSum[row + k] = sum
            }
        }

        // --- 3. Smoothed gains, applied, and the slices put back together ---
        var output = [Float](repeating: 0, count: signal.count + 2 * n)
        var gain = [Float](repeating: 0, count: bins)
        let windowCount = Float((2 * smoothBins + 1) * (2 * smoothFrames + 1))
        // Hann analysis x Hann resynthesis at 75% overlap sums to 1.5;
        // vDSP's forward/inverse round trip scales by 2n
        let scale = 1 / (Float(2 * n) * 1.5)

        for (f, s) in starts.enumerated() {
            for k in 0..<bins { gain[k] = 0 }
            for ff in max(f - smoothFrames, 0)...min(f + smoothFrames, frames - 1) {
                let row = ff * bins
                for k in 0..<bins { gain[k] += Float(bandSum[row + k]) }
            }
            for k in 0..<bins {
                let keep = gain[k] / windowCount
                gain[k] = floorGain + (1 - floorGain) * keep
            }

            analyze(signal, s)
            realp[0] *= gain[0]
            imagp[0] *= gain[bins - 1]
            for k in 1..<(n / 2) {
                realp[k] *= gain[k]
                imagp[k] *= gain[k]
            }
            realp.withUnsafeMutableBufferPointer { rp in
                imagp.withUnsafeMutableBufferPointer { ip in
                    var split = DSPSplitComplex(realp: rp.baseAddress!, imagp: ip.baseAddress!)
                    vDSP_fft_zrip(setup, &split, 1, log2n, FFTDirection(FFT_INVERSE))
                    frame.withUnsafeMutableBufferPointer { fp in
                        fp.baseAddress!.withMemoryRebound(to: DSPComplex.self, capacity: n / 2) {
                            vDSP_ztoc(&split, 1, $0, 2, vDSP_Length(n / 2))
                        }
                    }
                }
            }
            // Overlap-add (output is offset by n so negative starts fit)
            let base = s + n
            for i in 0..<n {
                output[base + i] += frame[i] * window[i] * scale
            }
        }

        return Array(output[n..<(n + signal.count)])
    }
}
