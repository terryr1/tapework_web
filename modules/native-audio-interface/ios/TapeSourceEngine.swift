import AVFoundation
import os.log

/// Tapework's "record-style" playback engine.
///
/// Every track is mixed inside one AVAudioSourceNode render callback using a
/// single shared read head, the way DJ software (Mixxx, djay, Serato) plays
/// and scratches a deck:
///
/// - The read head moves at a variable rate: 1.0 is normal playback, 0.3 is
///   slow, negative is backwards, 0 is stopped. Samples between frames are
///   read with cubic interpolation, so any speed sounds clean.
/// - While scrubbing, the hand sets a target position and the read head
///   follows it through a two-stage smoothing filter, so 60Hz touch updates
///   become continuous motion with no steps in pitch.
/// - Grabbing the reel decelerates into the hand; releasing it spins back up
///   to normal speed. Normal playback is the same mechanism at rate 1.0.
/// - All tracks read from the same head, so layers cannot drift apart.
///
/// Threading: the render callback runs on a realtime audio thread. It never
/// blocks: it only *tries* to take the lock, and reuses its last snapshot of
/// the controls when the main thread is holding it.
final class TapeSourceEngine {

    // MARK: - Tracks

    /// One track converted to the engine's sample rate (float, non-interleaved).
    final class Track {
        let buffer: AVAudioPCMBuffer // keeps the sample memory alive
        let left: UnsafePointer<Float>
        let right: UnsafePointer<Float>
        let frames: Int

        init?(buffer: AVAudioPCMBuffer) {
            guard let data = buffer.floatChannelData else { return nil }
            self.buffer = buffer
            self.left = UnsafePointer(data[0])
            // Mono tracks play the same channel on both sides
            self.right = UnsafePointer(buffer.format.channelCount > 1 ? data[1] : data[0])
            self.frames = Int(buffer.frameLength)
        }
    }

    /// Immutable set of tracks for one song. Swapped as a whole on load.
    final class TrackSet {
        let tracks: [Track]
        let frames: Int
        /// Per-track gain the render thread is currently at (render-owned)
        let gains: UnsafeMutablePointer<Float>
        /// Per-track gain to move toward: its volume when enabled, 0 muted (main writes)
        let targetGains: UnsafeMutablePointer<Float>
        /// Per-track volume, 0...1 (main thread only)
        let volumes: UnsafeMutablePointer<Float>
        /// Per-track on/off (main thread only)
        let enabledFlags: UnsafeMutablePointer<Bool>

        init(tracks: [Track], enabled: [Bool]) {
            self.tracks = tracks
            self.frames = tracks.map { $0.frames }.max() ?? 0
            let count = max(tracks.count, 1)
            gains = UnsafeMutablePointer<Float>.allocate(capacity: count)
            targetGains = UnsafeMutablePointer<Float>.allocate(capacity: count)
            volumes = UnsafeMutablePointer<Float>.allocate(capacity: count)
            enabledFlags = UnsafeMutablePointer<Bool>.allocate(capacity: count)
            for i in 0..<count {
                let isOn = i < enabled.count && enabled[i]
                let on: Float = isOn ? 1 : 0
                gains[i] = on
                targetGains[i] = on
                volumes[i] = 1
                enabledFlags[i] = isOn
            }
        }

        deinit {
            gains.deallocate()
            targetGains.deallocate()
            volumes.deallocate()
            enabledFlags.deallocate()
        }
    }

    // MARK: - Controls (main thread writes, under lock)

    enum Mode: Int {
        case paused = 0
        case playing = 1
        case scrubbing = 2
    }

    private struct Controls {
        var mode: Mode = .paused
        var loop = false
        var trackSet: TrackSet?
        // Hand target while scrubbing, in frames, plus its speed (frames/frame)
        var handPosition: Double = 0
        var handRate: Double = 0
        var handSerial = 0
        // Seek requests
        var seekPosition: Double = 0
        var seekSerial = 0
        // Measure each track's 7 bands (only while the app shows them)
        var trackBands = false
    }

    // MARK: - Published state (render thread writes, under lock)

    private struct Published {
        var position: Double = 0
        var ended = false
    }

    // MARK: - Tuning

    /// Each of the two scrub smoothing stages. Together ≈ 25ms of lag: smooth
    /// enough to hide uneven touch events, tight enough to feel connected.
    private let scrubSmoothingSeconds = 0.012
    /// How long the reel takes to spin back up to normal speed on release
    private let spinUpSeconds = 0.08
    /// Fade for pause/resume and mute toggles, so neither clicks
    private let fadeSeconds = 0.005
    /// Keep extrapolating the hand's motion this long between touch updates
    private let maxExtrapolationSeconds = 0.1

    // MARK: - State

    let format: AVAudioFormat
    private(set) var node: AVAudioSourceNode!
    var sampleRate: Double { format.sampleRate }

    private let lock: UnsafeMutablePointer<os_unfair_lock>
    private var controls = Controls()
    private var published = Published()
    /// Previous song's tracks, kept alive so the render thread never frees
    /// them (freeing memory isn't realtime-safe)
    private var retiredTrackSet: TrackSet?

    // Render-thread-only state
    private var snapshot = Controls()
    private var readHead: Double = 0
    private var velocity: Double = 0
    private var filter1: Double = 0
    private var filter2: Double = 0
    private var masterGain: Float = 0
    private var lastMode: Mode = .paused
    private var lastHandSerial = 0
    private var lastSeekSerial = 0
    private var framesSinceHandUpdate: Double = 0
    private var renderTrackSet: TrackSet?

    // MARK: - Level meter (for the tab bar's wave)
    //
    // Seven band-pass filters, bass to treble, run over what's being played,
    // each followed by an envelope (how loud that band is right now). Costs
    // a few multiplies per sample. Everything is allocated once here, so the
    // render thread never allocates, and it only publishes under trylock.

    static let bandCount = 7
    private static let bandCenters: [Double] = [60, 150, 400, 1000, 2500, 6000, 12000]
    private static let bandQ = 1.2
    /// Envelope rise and fall: quick to catch beats, slower to settle
    private let levelAttackSeconds = 0.01
    private let levelReleaseSeconds = 0.15

    // Per band: filter coefficients (b0, b2, a1, a2; b1 is 0) and state
    private let bandCoeffs = UnsafeMutablePointer<Float>.allocate(capacity: TapeSourceEngine.bandCount * 4)
    private let bandState = UnsafeMutablePointer<Float>.allocate(capacity: TapeSourceEngine.bandCount * 2)
    private let bandEnvelope = UnsafeMutablePointer<Float>.allocate(capacity: TapeSourceEngine.bandCount)
    /// Latest envelopes for the main thread (written under the lock)
    private let publishedLevels = UnsafeMutablePointer<Float>.allocate(capacity: TapeSourceEngine.bandCount)

    private func setUpLevelMeter() {
        let n = TapeSourceEngine.bandCount
        for b in 0..<n {
            // RBJ cookbook band-pass, 0 dB peak gain
            let center = min(TapeSourceEngine.bandCenters[b], sampleRate * 0.45)
            let w0 = 2 * Double.pi * center / sampleRate
            let alpha = sin(w0) / (2 * TapeSourceEngine.bandQ)
            let a0 = 1 + alpha
            bandCoeffs[b * 4 + 0] = Float(alpha / a0)          // b0
            bandCoeffs[b * 4 + 1] = Float(-alpha / a0)         // b2
            bandCoeffs[b * 4 + 2] = Float(-2 * cos(w0) / a0)   // a1
            bandCoeffs[b * 4 + 3] = Float((1 - alpha) / a0)    // a2
            bandState[b * 2] = 0
            bandState[b * 2 + 1] = 0
            bandEnvelope[b] = 0
            publishedLevels[b] = 0
        }
    }

    /// One output sample through the band filters (render thread only)
    @inline(__always)
    private func meter(_ x: Float, attackK: Float, releaseK: Float) {
        for b in 0..<TapeSourceEngine.bandCount {
            let c = bandCoeffs + b * 4
            let s = bandState + b * 2
            // Transposed direct form II
            let y = c[0] * x + s[0]
            s[0] = -c[2] * y + s[1]
            s[1] = c[1] * x - c[3] * y
            let magnitude = abs(y)
            let env = bandEnvelope[b]
            bandEnvelope[b] = env + (magnitude - env) * (magnitude > env ? attackK : releaseK)
        }
    }

    /// Silence (paused, nothing loaded): let the levels fall back to zero
    /// without running the filters
    private func decayLevels(frameCount: Int) {
        let factor = Float(exp(-Double(frameCount) / (levelReleaseSeconds * sampleRate)))
        for b in 0..<TapeSourceEngine.bandCount {
            bandEnvelope[b] *= factor
        }
        for t in 0..<TapeSourceEngine.maxMeteredTracks {
            trackEnvelope[t] *= factor
        }
        for i in 0..<(TapeSourceEngine.maxMeteredTracks * TapeSourceEngine.bandCount) {
            trackBandEnvelope[i] *= factor
        }
    }

    /// How loud each band is right now, bass first (0 = silent)
    var levels: [Double] {
        withLock { (0..<TapeSourceEngine.bandCount).map { Double(publishedLevels[$0]) } }
    }

    // MARK: - Per-layer meter (for the wave on each album-art tile)
    //
    // One envelope per track, measured before the tracks are mixed, so each
    // tile can follow its own layer. A muted track falls to 0. Costs two
    // multiply-adds per sample per track; allocated once, like the bands.

    static let maxMeteredTracks = 16
    private let trackEnvelope = UnsafeMutablePointer<Float>.allocate(capacity: TapeSourceEngine.maxMeteredTracks)
    private let publishedTrackLevels = UnsafeMutablePointer<Float>.allocate(capacity: TapeSourceEngine.maxMeteredTracks)
    private var publishedTrackCount = 0

    /// How loud each loaded track is right now, in load order (0 = silent)
    var trackLevels: [Double] {
        withLock { (0..<publishedTrackCount).map { Double(publishedTrackLevels[$0]) } }
    }

    // MARK: - Per-track bands (for each album-art tile's own bars)
    //
    // The same 7 band-pass filters as the mix meter, run on each track by
    // itself before mixing, so each tile's bars follow only its own layer.
    // About 7 filters per track per sample; only while the app has turned
    // it on (setTrackBandsEnabled), so it costs nothing in the background.

    private let trackBandState = UnsafeMutablePointer<Float>.allocate(capacity: TapeSourceEngine.maxMeteredTracks * TapeSourceEngine.bandCount * 2)
    private let trackBandEnvelope = UnsafeMutablePointer<Float>.allocate(capacity: TapeSourceEngine.maxMeteredTracks * TapeSourceEngine.bandCount)
    private let publishedTrackBands = UnsafeMutablePointer<Float>.allocate(capacity: TapeSourceEngine.maxMeteredTracks * TapeSourceEngine.bandCount)

    /// Turn the per-track band meter on or off (main thread)
    func setTrackBandsEnabled(_ enabled: Bool) {
        withLock { controls.trackBands = enabled }
    }

    /// Each loaded track's 7 bands, track after track, bass first (0 = silent)
    var trackBands: [Double] {
        withLock {
            guard controls.trackBands else { return [] }
            let n = publishedTrackCount * TapeSourceEngine.bandCount
            return (0..<n).map { Double(publishedTrackBands[$0]) }
        }
    }

    /// One track's sample through its own band filters (render thread only)
    @inline(__always)
    private func meterTrack(_ t: Int, _ x: Float, attackK: Float, releaseK: Float) {
        let n = TapeSourceEngine.bandCount
        for b in 0..<n {
            let c = bandCoeffs + b * 4
            let s = trackBandState + (t * n + b) * 2
            let y = c[0] * x + s[0]
            s[0] = -c[2] * y + s[1]
            s[1] = c[1] * x - c[3] * y
            let magnitude = abs(y)
            let e = trackBandEnvelope + t * n + b
            e.pointee += (magnitude - e.pointee) * (magnitude > e.pointee ? attackK : releaseK)
        }
    }

    /// A muted track's bands fall toward zero (render thread only)
    @inline(__always)
    private func releaseTrackBands(_ t: Int, releaseK: Float) {
        let n = TapeSourceEngine.bandCount
        for b in 0..<n {
            let e = trackBandEnvelope + t * n + b
            e.pointee -= e.pointee * releaseK
        }
    }

    private func clearTrackBands() {
        let n = TapeSourceEngine.maxMeteredTracks * TapeSourceEngine.bandCount
        for i in 0..<n {
            trackBandEnvelope[i] = 0
            trackBandState[i * 2] = 0
            trackBandState[i * 2 + 1] = 0
        }
    }

    init(sampleRate: Double) {
        format = AVAudioFormat(standardFormatWithSampleRate: sampleRate, channels: 2)!
        lock = UnsafeMutablePointer<os_unfair_lock>.allocate(capacity: 1)
        lock.initialize(to: os_unfair_lock())

        setUpLevelMeter()
        trackEnvelope.initialize(repeating: 0, count: TapeSourceEngine.maxMeteredTracks)
        publishedTrackLevels.initialize(repeating: 0, count: TapeSourceEngine.maxMeteredTracks)
        let trackBandCount = TapeSourceEngine.maxMeteredTracks * TapeSourceEngine.bandCount
        trackBandState.initialize(repeating: 0, count: trackBandCount * 2)
        trackBandEnvelope.initialize(repeating: 0, count: trackBandCount)
        publishedTrackBands.initialize(repeating: 0, count: trackBandCount)

        node = AVAudioSourceNode(format: format) { [unowned self] isSilence, _, frameCount, bufferList in
            self.render(isSilence: isSilence, frameCount: Int(frameCount), bufferList: bufferList)
        }
    }

    deinit {
        lock.deinitialize(count: 1)
        lock.deallocate()
        bandCoeffs.deallocate()
        bandState.deallocate()
        bandEnvelope.deallocate()
        publishedLevels.deallocate()
        trackEnvelope.deallocate()
        publishedTrackLevels.deallocate()
        trackBandState.deallocate()
        trackBandEnvelope.deallocate()
        publishedTrackBands.deallocate()
    }

    private func withLock<T>(_ body: () -> T) -> T {
        os_unfair_lock_lock(lock)
        defer { os_unfair_lock_unlock(lock) }
        return body()
    }

    // MARK: - Loading

    /// Converts each buffer to the engine's sample rate once, at load time,
    /// so the render callback never converts formats.
    func load(buffers: [AVAudioPCMBuffer], enabled: [Bool]) {
        // A track that fails to convert becomes silent rather than being
        // dropped, so track indices keep matching the app's
        let tracks = buffers.compactMap { buffer -> Track? in
            Track(buffer: convert(buffer) ?? silentBuffer())
        }
        let set = TrackSet(tracks: tracks, enabled: enabled)

        withLock {
            retiredTrackSet = controls.trackSet
            controls.trackSet = set
            controls.mode = .paused
            controls.seekPosition = 0
            controls.seekSerial += 1
            published.position = 0
            published.ended = false
        }
    }

    /// One frame of silence in the engine's format, used as a placeholder
    /// for a track that couldn't be loaded
    func silentBuffer() -> AVAudioPCMBuffer {
        let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 1)!
        buffer.frameLength = 1
        if let data = buffer.floatChannelData {
            for ch in 0..<Int(format.channelCount) { data[ch][0] = 0 }
        }
        return buffer
    }

    private func convert(_ buffer: AVAudioPCMBuffer) -> AVAudioPCMBuffer? {
        let inFormat = buffer.format
        if inFormat.sampleRate == sampleRate,
           inFormat.commonFormat == .pcmFormatFloat32,
           !inFormat.isInterleaved {
            return buffer
        }

        guard
            let outFormat = AVAudioFormat(
                commonFormat: .pcmFormatFloat32,
                sampleRate: sampleRate,
                channels: inFormat.channelCount,
                interleaved: false),
            let converter = AVAudioConverter(from: inFormat, to: outFormat)
        else { return nil }

        let capacity = AVAudioFrameCount(
            Double(buffer.frameLength) * sampleRate / inFormat.sampleRate) + 1024
        guard let out = AVAudioPCMBuffer(pcmFormat: outFormat, frameCapacity: capacity) else { return nil }

        var supplied = false
        var error: NSError?
        let status = converter.convert(to: out, error: &error) { _, inputStatus in
            if supplied {
                inputStatus.pointee = .endOfStream
                return nil
            }
            supplied = true
            inputStatus.pointee = .haveData
            return buffer
        }

        if status == .error {
            os_log("Track conversion failed: %@", type: .error, error?.localizedDescription ?? "unknown")
            return nil
        }
        return out
    }

    // MARK: - Transport

    func play() {
        withLock {
            controls.seekPosition = 0
            controls.seekSerial += 1
            controls.mode = .playing
            published.ended = false
        }
    }

    func pause() {
        withLock {
            if controls.mode != .paused { controls.mode = .paused }
        }
    }

    func resume() {
        withLock {
            controls.mode = .playing
            published.ended = false
        }
    }

    func stop() {
        withLock {
            controls.mode = .paused
            controls.seekPosition = 0
            controls.seekSerial += 1
            published.position = 0
        }
    }

    func seek(to seconds: Double) {
        withLock {
            controls.seekPosition = max(seconds, 0) * sampleRate
            controls.seekSerial += 1
            published.position = controls.seekPosition
            published.ended = false
        }
    }

    func setLoop(_ loop: Bool) {
        withLock { controls.loop = loop }
    }

    func setTrackEnabled(_ index: Int, _ enabled: Bool) {
        withLock {
            guard let set = controls.trackSet, index >= 0, index < set.tracks.count else { return }
            set.enabledFlags[index] = enabled
            // A single float write the render thread reads each sample
            set.targetGains[index] = enabled ? set.volumes[index] : 0
        }
    }

    /// One track's volume, 0...1 (capped at full volume). Keeps its on/off
    /// state; the change fades in over a few ms so it doesn't click.
    func setTrackVolume(_ index: Int, _ volume: Double) {
        withLock {
            guard let set = controls.trackSet, index >= 0, index < set.tracks.count else { return }
            let v = Float(min(max(volume, 0), 1))
            set.volumes[index] = v
            if set.enabledFlags[index] { set.targetGains[index] = v }
        }
    }

    // MARK: - Queries

    var currentTime: Double {
        withLock { published.position / sampleRate }
    }

    var duration: Double {
        withLock { Double(controls.trackSet?.frames ?? 0) / sampleRate }
    }

    var isPlaying: Bool {
        withLock { controls.mode == .playing && !published.ended }
    }

    var mode: Mode {
        withLock { controls.mode }
    }

    var hasTracks: Bool {
        withLock { !(controls.trackSet?.tracks.isEmpty ?? true) }
    }

    // MARK: - Scrubbing

    private var wasPlayingBeforeScrub = false

    func beginScrub() {
        withLock {
            wasPlayingBeforeScrub = controls.mode == .playing && !published.ended
            controls.handPosition = published.position
            controls.handRate = 0
            controls.handSerial += 1
            controls.mode = .scrubbing
            published.ended = false
        }
    }

    /// `rate` is the hand's signed speed: 1.0 = normal forward, -1.0 = normal
    /// backward, 0 = held still.
    func scrub(to seconds: Double, rate: Double) {
        withLock {
            guard controls.mode == .scrubbing else { return }
            controls.handPosition = max(seconds, 0) * sampleRate
            controls.handRate = rate
            controls.handSerial += 1
        }
    }

    func endScrub(at seconds: Double) {
        withLock {
            guard controls.mode == .scrubbing else { return }
            if wasPlayingBeforeScrub {
                // Keep the current motion and spin up from it, like a record
                controls.mode = .playing
            } else {
                controls.mode = .paused
                controls.seekPosition = max(seconds, 0) * sampleRate
                controls.seekSerial += 1
            }
        }
    }

    // MARK: - Render (realtime audio thread)

    @inline(__always)
    private static func sample(_ data: UnsafePointer<Float>, _ count: Int, _ position: Double) -> Float {
        // Cubic Hermite (Catmull-Rom) interpolation between frames
        let base = position.rounded(.down)
        let i = Int(base)
        let t = Float(position - base)

        @inline(__always) func at(_ k: Int) -> Float {
            (k >= 0 && k < count) ? data[k] : 0
        }

        let y0 = at(i - 1), y1 = at(i), y2 = at(i + 1), y3 = at(i + 2)
        let c1 = 0.5 * (y2 - y0)
        let c2 = y0 - 2.5 * y1 + 2 * y2 - 0.5 * y3
        let c3 = 0.5 * (y3 - y0) + 1.5 * (y1 - y2)
        return ((c3 * t + c2) * t + c1) * t + y1
    }

    private func render(
        isSilence: UnsafeMutablePointer<ObjCBool>,
        frameCount: Int,
        bufferList: UnsafeMutablePointer<AudioBufferList>
    ) -> OSStatus {
        let buffers = UnsafeMutableAudioBufferListPointer(bufferList)
        guard buffers.count >= 2,
              let outLeft = buffers[0].mData?.assumingMemoryBound(to: Float.self),
              let outRight = buffers[1].mData?.assumingMemoryBound(to: Float.self)
        else { return noErr }

        // Copy the controls without ever blocking the audio thread
        if os_unfair_lock_trylock(lock) {
            snapshot = controls
            os_unfair_lock_unlock(lock)
        }

        let c = snapshot
        let sr = sampleRate
        let scrubK = 1 - exp(-1 / (scrubSmoothingSeconds * sr))
        let spinK = 1 - exp(-1 / (spinUpSeconds * sr))
        let fadeK = Float(1 - exp(-1 / (fadeSeconds * sr)))
        let maxExtrapolation = maxExtrapolationSeconds * sr
        let levelAttackK = Float(1 - exp(-1 / (levelAttackSeconds * sr)))
        let levelReleaseK = Float(1 - exp(-1 / (levelReleaseSeconds * sr)))

        // New song: start fresh at the top
        if c.trackSet !== renderTrackSet {
            renderTrackSet = c.trackSet
            readHead = 0
            velocity = 0
            filter1 = 0
            filter2 = 0
            masterGain = 0
            for t in 0..<TapeSourceEngine.maxMeteredTracks { trackEnvelope[t] = 0 }
            clearTrackBands()
        }

        guard let set = renderTrackSet, set.frames > 0, !set.tracks.isEmpty else {
            for i in 0..<frameCount { outLeft[i] = 0; outRight[i] = 0 }
            isSilence.pointee = true
            decayLevels(frameCount: frameCount)
            publish(ended: false)
            return noErr
        }

        // Seek requests
        if c.seekSerial != lastSeekSerial {
            lastSeekSerial = c.seekSerial
            readHead = c.seekPosition
            filter1 = readHead
            filter2 = readHead
        }

        // Mode transitions
        if c.mode != lastMode {
            switch c.mode {
            case .scrubbing:
                // Grab: the filters start where the head is, so it eases into the hand
                filter1 = readHead
                filter2 = readHead
                framesSinceHandUpdate = 0
            case .playing:
                // Play/resume starts at full speed; a release keeps its motion
                // and spins up from there
                if lastMode == .paused { velocity = 1 }
            case .paused:
                break
            }
            lastMode = c.mode
        }

        if c.handSerial != lastHandSerial {
            lastHandSerial = c.handSerial
            framesSinceHandUpdate = 0
        }

        // Nothing to do once fully faded out while paused
        if c.mode == .paused && masterGain < 0.0001 {
            masterGain = 0
            velocity = 0
            for i in 0..<frameCount { outLeft[i] = 0; outRight[i] = 0 }
            isSilence.pointee = true
            decayLevels(frameCount: frameCount)
            publish(ended: false)
            return noErr
        }

        let total = Double(set.frames)
        let trackCount = set.tracks.count
        let meteredTracks = min(trackCount, TapeSourceEngine.maxMeteredTracks)
        var ended = false

        for i in 0..<frameCount {
            var masterTarget: Float = 1

            switch c.mode {
            case .scrubbing:
                // Extrapolate the hand along its last speed between touch updates
                let extrapolation = min(framesSinceHandUpdate, maxExtrapolation)
                let target = c.handPosition + c.handRate * extrapolation
                framesSinceHandUpdate += 1

                filter1 += (target - filter1) * scrubK
                filter2 += (filter1 - filter2) * scrubK

                let next = min(max(filter2, 0), total)
                velocity = next - readHead
                readHead = next

            case .playing:
                velocity += (1 - velocity) * spinK
                readHead += velocity
                if readHead >= total {
                    if c.loop {
                        readHead -= total
                    } else {
                        readHead = total
                        ended = true
                        masterTarget = 0
                    }
                }
                if readHead < 0 { readHead = 0 }

            case .paused:
                // Keep moving through the short fade-out so it doesn't click
                masterTarget = 0
                readHead = min(max(readHead + velocity, 0), total)
            }

            masterGain += (masterTarget - masterGain) * fadeK

            var left: Float = 0
            var right: Float = 0
            for t in 0..<trackCount {
                let gain = set.gains[t] + (set.targetGains[t] - set.gains[t]) * fadeK
                set.gains[t] = gain
                if gain < 0.0001 {
                    // Muted: its tile's bars settle flat
                    if t < meteredTracks {
                        trackEnvelope[t] -= trackEnvelope[t] * levelReleaseK
                        if c.trackBands { releaseTrackBands(t, releaseK: levelReleaseK) }
                    }
                    continue
                }
                let track = set.tracks[t]
                let l = TapeSourceEngine.sample(track.left, track.frames, readHead) * gain
                let r = TapeSourceEngine.sample(track.right, track.frames, readHead) * gain
                left += l
                right += r
                if t < meteredTracks {
                    // This layer alone, as loud as you hear it
                    let mono = (l + r) * 0.5 * masterGain
                    let magnitude = abs(mono)
                    let env = trackEnvelope[t]
                    trackEnvelope[t] = env + (magnitude - env) * (magnitude > env ? levelAttackK : levelReleaseK)
                    // Its own 7 bands, while the app shows them
                    if c.trackBands { meterTrack(t, mono, attackK: levelAttackK, releaseK: levelReleaseK) }
                }
            }

            outLeft[i] = left * masterGain
            outRight[i] = right * masterGain
            meter((left + right) * 0.5 * masterGain, attackK: levelAttackK, releaseK: levelReleaseK)
        }

        isSilence.pointee = false
        publish(ended: ended)
        return noErr
    }

    /// Shares the playhead with the main thread, skipping if it's busy
    private func publish(ended: Bool) {
        guard os_unfair_lock_trylock(lock) else { return }
        published.position = readHead
        for b in 0..<TapeSourceEngine.bandCount {
            publishedLevels[b] = bandEnvelope[b]
        }
        let tracks = min(renderTrackSet?.tracks.count ?? 0, TapeSourceEngine.maxMeteredTracks)
        for t in 0..<tracks {
            publishedTrackLevels[t] = trackEnvelope[t]
        }
        for i in 0..<(tracks * TapeSourceEngine.bandCount) {
            publishedTrackBands[i] = trackBandEnvelope[i]
        }
        publishedTrackCount = tracks
        var justEnded = false
        if ended && controls.mode == .playing {
            published.ended = true
            controls.mode = .paused
            justEnded = true
        }
        os_unfair_lock_unlock(lock)
        // Once per song end (not every buffer): tell the main thread, e.g.
        // so the lock screen shows paused even if the app's JavaScript is
        // asleep in the background
        if justEnded, let onEnded = onEnded {
            DispatchQueue.main.async(execute: onEnded)
        }
    }

    /// Called on the main thread when a song plays to its end on its own.
    /// Set once, before playback starts.
    var onEnded: (() -> Void)?
}
