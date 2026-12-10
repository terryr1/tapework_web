import AVFoundation
import os.log

/// Records a take from the microphone, in step with the tape's playback.
///
/// It runs its own small AVAudioEngine (input only), so recording never
/// touches the playback engine. Capture starts before the count-in
/// (`prepare`), so the quiet seconds while you wait are kept as a sample of
/// the room's background noise for the noise reduction. The take itself
/// starts at `start`, lined up with what you hear: playback reaches your
/// ears `outputLatency` after it's rendered (a lot later on Bluetooth), and
/// your sound reaches the app `inputLatency` after you make it, so both are
/// taken off the start of the take.
///
/// `stop` writes two files: the take as recorded, and the take with
/// background noise reduced (Denoiser), so the app can switch between them.
final class TapeRecorder {
    struct Result {
        let rawUri: String
        let cleanUri: String?
        let duration: Double
    }

    private var engine: AVAudioEngine?
    private let lock = NSLock()
    private(set) var sampleRate: Double = 48000

    // Captured mono samples (the tap's thread writes, under the lock)
    private var preroll: [Float] = []
    private var take: [Float] = []
    private var recording = false
    private var takeStarted = false
    /// When the take's first sound happens, in host time ticks
    private var startHost: UInt64 = 0
    private var inputLatencyTicks: UInt64 = 0

    /// Room sound kept from before the take (the count-in): the last few seconds
    private let maxPrerollSeconds = 4.0

    private static let ticksPerSecond: Double = {
        var info = mach_timebase_info_data_t()
        mach_timebase_info(&info)
        return 1e9 * Double(info.denom) / Double(info.numer)
    }()

    var isCapturing: Bool { engine != nil }

    /// Seconds recorded in the current take so far
    var takeSeconds: Double {
        lock.lock(); defer { lock.unlock() }
        return Double(take.count) / sampleRate
    }

    /// Starts listening (before the count-in). The session must already be
    /// in play-and-record with the chosen input.
    func prepare() throws {
        cancel()
        let engine = AVAudioEngine()
        let input = engine.inputNode
        let format = input.outputFormat(forBus: 0)
        guard format.sampleRate > 0, format.channelCount > 0 else {
            throw NSError(domain: "TapeRecorder", code: 1, userInfo: [NSLocalizedDescriptionKey: "No microphone input"])
        }
        sampleRate = format.sampleRate
        lock.lock()
        preroll = []
        take = []
        recording = false
        takeStarted = false
        lock.unlock()

        input.installTap(onBus: 0, bufferSize: 1024, format: format) { [weak self] buffer, when in
            self?.receive(buffer, when)
        }
        engine.prepare()
        try engine.start()
        self.engine = engine
    }

    /// The take starts now: call right before the tape starts playing
    func start() {
        let session = AVAudioSession.sharedInstance()
        let heardAfter = session.outputLatency + session.ioBufferDuration
        let now = mach_absolute_time()
        lock.lock()
        startHost = now + UInt64(heardAfter * TapeRecorder.ticksPerSecond)
        inputLatencyTicks = UInt64(max(session.inputLatency, 0) * TapeRecorder.ticksPerSecond)
        take = []
        takeStarted = false
        recording = true
        lock.unlock()
    }

    /// Stops and throws the take away
    func cancel() {
        if let engine = engine {
            engine.inputNode.removeTap(onBus: 0)
            engine.stop()
        }
        engine = nil
        lock.lock()
        recording = false
        lock.unlock()
    }

    /// Stops and writes the take (and its cleaned-up copy) to files
    func stop() -> Result? {
        cancel()
        lock.lock()
        let samples = take
        let room = preroll
        take = []
        preroll = []
        lock.unlock()
        guard !samples.isEmpty else { return nil }

        let id = UUID().uuidString
        let dir = FileManager.default.temporaryDirectory
        let rawURL = dir.appendingPathComponent("take-\(id).m4a")
        let cleanURL = dir.appendingPathComponent("take-\(id)-clean.m4a")
        guard TapeRecorder.write(samples, sampleRate: sampleRate, to: rawURL) else { return nil }

        var cleanUri: String?
        let cleaned = Denoiser.process(samples, room: room, sampleRate: sampleRate)
        if TapeRecorder.write(cleaned, sampleRate: sampleRate, to: cleanURL) {
            cleanUri = cleanURL.absoluteString
        }
        return Result(rawUri: rawURL.absoluteString, cleanUri: cleanUri, duration: Double(samples.count) / sampleRate)
    }

    // MARK: - Capture (the tap's thread)

    private func receive(_ buffer: AVAudioPCMBuffer, _ when: AVAudioTime) {
        guard let data = buffer.floatChannelData else { return }
        let frames = Int(buffer.frameLength)
        let channels = Int(buffer.format.channelCount)
        // Mono: the channels averaged
        var mono = [Float](repeating: 0, count: frames)
        for c in 0..<channels {
            let ch = data[c]
            for i in 0..<frames { mono[i] += ch[i] }
        }
        if channels > 1 {
            let scale = 1 / Float(channels)
            for i in 0..<frames { mono[i] *= scale }
        }

        lock.lock()
        defer { lock.unlock() }
        if !recording {
            preroll.append(contentsOf: mono)
            let maxCount = Int(maxPrerollSeconds * sampleRate)
            if preroll.count > maxCount * 2 {
                preroll.removeFirst(preroll.count - maxCount)
            }
            return
        }

        if takeStarted {
            take.append(contentsOf: mono)
            return
        }

        // The take's first buffer: keep only what was played from the moment
        // the tape was heard (earlier sound is room tone, for the noise sample)
        guard when.isHostTimeValid else {
            takeStarted = true
            take.append(contentsOf: mono)
            return
        }
        let captured = when.hostTime > inputLatencyTicks ? when.hostTime - inputLatencyTicks : when.hostTime
        if captured >= startHost {
            // Started late (no gap expected, but keep the timing if so)
            let gap = Int((Double(captured - startHost) / TapeRecorder.ticksPerSecond) * sampleRate)
            if gap > 0 { take.append(contentsOf: [Float](repeating: 0, count: min(gap, Int(sampleRate)))) }
            take.append(contentsOf: mono)
            takeStarted = true
        } else {
            let skip = Int((Double(startHost - captured) / TapeRecorder.ticksPerSecond) * sampleRate)
            if skip < frames {
                preroll.append(contentsOf: mono[0..<skip])
                take.append(contentsOf: mono[skip...])
                takeStarted = true
            } else {
                preroll.append(contentsOf: mono)
            }
        }
    }

    // MARK: - Files

    /// AAC in an .m4a, like the app's uploads have always been
    private static func write(_ samples: [Float], sampleRate: Double, to url: URL) -> Bool {
        guard let format = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: sampleRate, channels: 1, interleaved: false) else { return false }
        let settings: [String: Any] = [
            AVFormatIDKey: kAudioFormatMPEG4AAC,
            AVSampleRateKey: sampleRate,
            AVNumberOfChannelsKey: 1,
            AVEncoderBitRateKey: 128000,
        ]
        do {
            let file = try AVAudioFile(forWriting: url, settings: settings, commonFormat: .pcmFormatFloat32, interleaved: false)
            let chunk = 4096
            var offset = 0
            while offset < samples.count {
                let n = min(chunk, samples.count - offset)
                guard let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(n)),
                      let dst = buffer.floatChannelData?[0] else { return false }
                buffer.frameLength = AVAudioFrameCount(n)
                samples.withUnsafeBufferPointer { src in
                    dst.update(from: src.baseAddress! + offset, count: n)
                }
                try file.write(from: buffer)
                offset += n
            }
            return true
        } catch {
            os_log("Could not write take: %@", type: .error, error.localizedDescription)
            return false
        }
    }
}
