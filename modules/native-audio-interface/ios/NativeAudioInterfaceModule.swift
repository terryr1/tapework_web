import ExpoModulesCore
import AVFoundation
import MediaPlayer
import os.log

/// Expo module wrapping Tapework's audio engine. All playback and reel
/// scrubbing runs through TapeSourceEngine: every track of a song is mixed
/// in one render callback with a single shared read head (see
/// TapeSourceEngine.swift). This module loads files, keeps the audio
/// session and AVAudioEngine running, and forwards transport calls.
public class NativeAudioInterfaceModule: Module {
    private let engine = AVAudioEngine()
    private var tape: TapeSourceEngine?
    private let recorder = TapeRecorder()

    // MARK: - Recording session (see RecordSession.swift)

    /// Play-and-record with the chosen mic, for as long as the recorder is open
    private func enterRecordMode(_ inputId: String) throws {
        try RecordSession.enter(inputId)
        ensureEngineRunning()
    }

    private func exitRecordMode() {
        recorder.cancel()
        RecordSession.exit()
        ensureEngineRunning()
    }

    /// A take's files for JS: { raw, clean, duration } (raw empty when the
    /// take is too long to write whole)
    private static func takeFiles(_ result: TapeRecorder.Result) -> [String: Any] {
        var out: [String: Any] = ["raw": result.rawUri, "duration": result.duration]
        if let clean = result.cleanUri { out["clean"] = clean }
        return out
    }

    // MARK: - Setup

    private func setupAudioSession() {
        do {
            let audioSession = AVAudioSession.sharedInstance()
            try audioSession.setCategory(.playback, mode: .default, options: [])
            // ~5ms buffers: scrubbing needs low latency to feel attached to
            // the hand (DJ software targets 10ms or less). iOS may round it.
            try? audioSession.setPreferredIOBufferDuration(0.005)
            try audioSession.setActive(true)
            os_log("Audio session configured for playback")
        } catch {
            os_log("Failed to set audio session category: %@", type: .error, error.localizedDescription)
        }
    }

    private func setupEngine() {
        guard tape == nil else { return }

        var sampleRate = engine.outputNode.outputFormat(forBus: 0).sampleRate
        if sampleRate <= 0 { sampleRate = 48000 }

        let source = TapeSourceEngine(sampleRate: sampleRate)
        engine.attach(source.node)
        engine.connect(source.node, to: engine.mainMixerNode, format: source.format)
        tape = source

        // iOS stops the engine when the audio route or format changes, e.g.
        // the recorder switching recording mode on or off. The source engine
        // keeps its own read head, so restarting is enough to carry on.
        NotificationCenter.default.addObserver(
            forName: .AVAudioEngineConfigurationChange,
            object: engine,
            queue: .main
        ) { [weak self] _ in
            self?.ensureEngineRunning()
        }

        ensureEngineRunning()
    }

    @discardableResult
    private func ensureEngineRunning() -> Bool {
        if !engine.isRunning {
            do {
                engine.prepare()
                try engine.start()
            } catch {
                os_log("Failed to start audio engine: %@", type: .error, error.localizedDescription)
            }
        }
        return engine.isRunning
    }

    // MARK: - Lock screen controls

    private var nowPlayingToken = 0
    private var nowPlayingArtUri: String?
    private var nowPlayingArtwork: MPMediaItemArtwork?

    /// The lock screen, Control Center and AirPods/headphone buttons. Each
    /// one is passed to JavaScript, which runs the same code as the app's
    /// own buttons (so Next on the lock screen picks the next song the same
    /// way the screen you were on would).
    private func setupRemoteCommands() {
        DispatchQueue.main.async {
            let center = MPRemoteCommandCenter.shared()
            let send: (String, Double?) -> MPRemoteCommandHandlerStatus = { [weak self] command, position in
                var body: [String: Any] = ["command": command]
                if let position = position { body["position"] = position }
                self?.sendEvent("onRemoteCommand", body)
                return .success
            }
            center.playCommand.isEnabled = true
            center.playCommand.addTarget { _ in send("play", nil) }
            center.pauseCommand.isEnabled = true
            center.pauseCommand.addTarget { _ in send("pause", nil) }
            center.togglePlayPauseCommand.isEnabled = true
            center.togglePlayPauseCommand.addTarget { _ in send("toggle", nil) }
            center.nextTrackCommand.isEnabled = true
            center.nextTrackCommand.addTarget { _ in send("next", nil) }
            center.previousTrackCommand.isEnabled = true
            center.previousTrackCommand.addTarget { _ in send("previous", nil) }
            center.changePlaybackPositionCommand.isEnabled = true
            center.changePlaybackPositionCommand.addTarget { event in
                guard let e = event as? MPChangePlaybackPositionCommandEvent else { return .commandFailed }
                return send("seek", e.positionTime)
            }
        }
    }

    /// Downloads (or reads) the album art for the lock screen. `token`
    /// drops art for a song that was replaced while it loaded.
    private func loadArtwork(_ uri: String, token: Int) {
        guard !uri.isEmpty else { return }
        let url: URL?
        if uri.hasPrefix("http") || uri.hasPrefix("file:") {
            url = URL(string: uri)
        } else {
            url = URL(fileURLWithPath: uri)
        }
        guard let url = url else { return }
        URLSession.shared.dataTask(with: url) { [weak self] data, _, _ in
            guard let self = self, let data = data, let image = UIImage(data: data) else { return }
            let artwork = MPMediaItemArtwork(boundsSize: image.size) { _ in image }
            DispatchQueue.main.async {
                guard token == self.nowPlayingToken else { return }
                self.nowPlayingArtUri = uri
                self.nowPlayingArtwork = artwork
                guard var info = MPNowPlayingInfoCenter.default().nowPlayingInfo else { return }
                info[MPMediaItemPropertyArtwork] = artwork
                MPNowPlayingInfoCenter.default().nowPlayingInfo = info
            }
        }.resume()
    }

    private func loadBuffer(from uri: String) -> AVAudioPCMBuffer? {
        let path = uri.removingPercentEncoding ?? uri
        let url = URL(fileURLWithPath: path)

        guard let file = try? AVAudioFile(forReading: url) else {
            os_log("Could not open audio file: %@", type: .error, path)
            return nil
        }

        guard let buffer = AVAudioPCMBuffer(
            pcmFormat: file.processingFormat,
            frameCapacity: AVAudioFrameCount(file.length)
        ) else { return nil }

        do {
            try file.read(into: buffer)
        } catch {
            os_log("Could not read audio file: %@", type: .error, error.localizedDescription)
            return nil
        }
        return buffer
    }

    // MARK: - Expo definition

    public func definition() -> ModuleDefinition {
        Name("NativeAudioInterface")

        // Lock screen / Control Center buttons: "play", "pause", "toggle",
        // "next", "previous", or "seek" with a `position` in seconds
        Events("onRemoteCommand")

        OnCreate {
            self.setupAudioSession()
            self.setupEngine()
            self.setupRemoteCommands()
        }

        // MARK: Lock screen and Control Center

        /// What the lock screen, Control Center and the notification
        /// dropdown show: title, artist, artwork (a URL or file path),
        /// length and position. Call when the song changes.
        Function("setNowPlaying") { (title: String, artist: String, artworkUri: String, duration: Double, elapsed: Double, isPlaying: Bool) in
            DispatchQueue.main.async {
                self.nowPlayingToken += 1
                let token = self.nowPlayingToken
                var info: [String: Any] = [
                    MPMediaItemPropertyTitle: title,
                    MPMediaItemPropertyArtist: artist,
                    MPMediaItemPropertyPlaybackDuration: max(duration, 0),
                    MPNowPlayingInfoPropertyElapsedPlaybackTime: max(elapsed, 0),
                    MPNowPlayingInfoPropertyPlaybackRate: isPlaying ? 1.0 : 0.0,
                ]
                // Keep the previous art until the new one loads, if it's the same
                if artworkUri == self.nowPlayingArtUri, let art = self.nowPlayingArtwork {
                    info[MPMediaItemPropertyArtwork] = art
                }
                MPNowPlayingInfoCenter.default().nowPlayingInfo = info
                MPNowPlayingInfoCenter.default().playbackState = isPlaying ? .playing : .paused
                if artworkUri != self.nowPlayingArtUri || self.nowPlayingArtwork == nil {
                    self.loadArtwork(artworkUri, token: token)
                }
            }
        }

        /// Playing/paused and the position, so the lock screen's progress bar
        /// stays right (iOS moves it along by itself while the rate is 1)
        Function("updateNowPlaying") { (elapsed: Double, isPlaying: Bool) in
            DispatchQueue.main.async {
                guard var info = MPNowPlayingInfoCenter.default().nowPlayingInfo else { return }
                info[MPNowPlayingInfoPropertyElapsedPlaybackTime] = max(elapsed, 0)
                info[MPNowPlayingInfoPropertyPlaybackRate] = isPlaying ? 1.0 : 0.0
                MPNowPlayingInfoCenter.default().nowPlayingInfo = info
                MPNowPlayingInfoCenter.default().playbackState = isPlaying ? .playing : .paused
            }
        }

        /// Nothing playing (e.g. signed out): remove it from the lock screen
        Function("clearNowPlaying") {
            DispatchQueue.main.async {
                self.nowPlayingToken += 1
                self.nowPlayingArtUri = nil
                self.nowPlayingArtwork = nil
                MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
                MPNowPlayingInfoCenter.default().playbackState = .stopped
            }
        }

        // MARK: Recording

        /// The recorder opened (or its mic changed): play-and-record with that
        /// mic until exitRecordMode. Playback keeps going through it.
        AsyncFunction("enterRecordMode") { (inputId: String) in
            try self.enterRecordMode(inputId)
        }.runOnQueue(.main)

        /// The recorder closed: back to playback only
        AsyncFunction("exitRecordMode") {
            self.exitRecordMode()
        }.runOnQueue(.main)

        /// The mics to choose from: [{ id, name, kind, active }]. Only
        /// complete while in record mode.
        AsyncFunction("getInputs") { () -> [[String: Any]] in
            RecordSession.listInputs()
        }.runOnQueue(.main)

        /// Start listening, before the count-in (the quiet while you wait is
        /// kept as a sample of the room's background noise)
        AsyncFunction("prepareRecording") {
            try self.recorder.prepare()
        }.runOnQueue(.main)

        /// The take starts now. Call right before the tape starts playing:
        /// the take is lined up with what you hear.
        Function("startRecording") {
            self.recorder.start()
        }

        /// Seconds recorded so far in this take
        Function("getRecordingTime") { () -> Double in
            self.recorder.takeSeconds
        }

        /// Stop and save the take: { raw, clean, duration }. `clean` is the
        /// take with background noise reduced (null if that failed). A take
        /// longer than `maxSeconds` comes back with only its duration (raw
        /// empty): pick the part to keep with trimRecording.
        AsyncFunction("stopRecording") { (maxSeconds: Double?) -> [String: Any]? in
            guard let result = self.recorder.stop(maxSeconds: maxSeconds ?? .infinity) else { return nil }
            return NativeAudioInterfaceModule.takeFiles(result)
        }

        /// The part of the last take from `start` to `end` seconds, as
        /// { raw, clean, duration } like stopRecording. `keepPosition`
        /// (recording over layers): the part stays in its place, silent
        /// before `start`, so it still lines up with the layers.
        AsyncFunction("trimRecording") { (start: Double, end: Double, keepPosition: Bool?) -> [String: Any]? in
            guard let result = self.recorder.trim(start: start, end: end, keepPosition: keepPosition ?? false) else { return nil }
            return NativeAudioInterfaceModule.takeFiles(result)
        }

        /// Stop without keeping anything (leaving mid-take)
        Function("cancelRecording") {
            self.recorder.cancel()
        }

        // MARK: Loading

        /// Loads every track of a song, replacing the previous one. Leaves
        /// playback paused at 0:00. Returns the number of tracks loaded.
        // Async: decoding runs on a background queue, so the JS thread (and
        // the app) never waits on it, and every layer decodes at the same
        // time instead of one after another.
        AsyncFunction("loadAudioInSync") { (uris: [String], enabled: [Bool]) -> Int in
            guard let tape = self.tape else { return 0 }

            // A track that fails to load becomes a silent placeholder, so
            // track indices still match the app's (mute toggles use them)
            var decoded = [AVAudioPCMBuffer?](repeating: nil, count: uris.count)
            decoded.withUnsafeMutableBufferPointer { buffer in
                let slots = buffer
                DispatchQueue.concurrentPerform(iterations: uris.count) { index in
                    // Each iteration writes only its own slot
                    slots[index] = self.loadBuffer(from: uris[index])
                }
            }
            let loaded = decoded.compactMap { $0 }.count
            let buffers: [AVAudioPCMBuffer] = decoded.map { $0 ?? tape.silentBuffer() }
            let trackEnabled = uris.indices.map { $0 < enabled.count ? enabled[$0] : true }

            tape.load(buffers: buffers, enabled: trackEnabled)
            self.ensureEngineRunning()
            return loaded
        }

        Function("toggleTrack") { (index: Int, enabled: Bool) in
            self.tape?.setTrackEnabled(index, enabled)
        }

        /// A track's volume, 0...1 (no boost above full volume)
        Function("setTrackVolume") { (index: Int, volume: Double) in
            self.tape?.setTrackVolume(index, volume)
        }

        // MARK: Transport

        /// Plays from the start of the song
        Function("play") {
            guard self.ensureEngineRunning() else { return }
            self.tape?.play()
        }

        Function("pause") {
            self.tape?.pause()
        }

        /// Continues from the current position
        Function("resume") {
            guard self.ensureEngineRunning() else { return }
            self.tape?.resume()
        }

        Function("stop") {
            self.tape?.stop()
        }

        Function("seekTo") { (time: Double) in
            self.tape?.seek(to: time)
        }

        Function("setLoop") { (value: Bool) in
            self.tape?.setLoop(value)
        }

        // MARK: Reel scrubbing

        Function("beginScrub") {
            guard let tape = self.tape, tape.hasTracks, self.ensureEngineRunning() else { return }
            tape.beginScrub()
        }

        /// `rate` is the hand's signed speed: 1.0 = normal forward,
        /// -1.0 = normal backward, 0 = held still.
        Function("scrubTo") { (time: Double, rate: Double) in
            self.tape?.scrub(to: time, rate: rate)
        }

        Function("endScrub") { (time: Double) in
            self.tape?.endScrub(at: time)
        }

        // MARK: Queries

        Function("getCurrentTime") { () -> Double in
            self.tape?.currentTime ?? 0
        }

        Function("getDuration") { () -> Double in
            self.tape?.duration ?? 0
        }

        Function("isPlaying") { () -> Bool in
            self.tape?.isPlaying ?? false
        }

        /// How loud 7 frequency bands of the playing audio are right now,
        /// bass first. Raw envelope values (0 = silent); the app scales them.
        Function("getLevels") { () -> [Double] in
            self.tape?.levels ?? Array(repeating: 0, count: TapeSourceEngine.bandCount)
        }

        /// How loud each loaded track (layer) is right now, in the order
        /// they were loaded. Raw envelope values (0 = silent or muted).
        Function("getTrackLevels") { () -> [Double] in
            self.tape?.trackLevels ?? []
        }

        /// Turn each track's own 7-band meter on (while the album-art bars
        /// are on screen) or off. Off by default, so it costs nothing when
        /// nobody's looking.
        Function("setTrackBandsEnabled") { (enabled: Bool) in
            self.tape?.setTrackBandsEnabled(enabled)
        }

        /// Each loaded track's 7 bands, track after track, bass first (raw
        /// envelope values, 0 = silent or muted). Empty while turned off.
        Function("getTrackBands") { () -> [Double] in
            self.tape?.trackBands ?? []
        }

        /// Seconds between the engine rendering audio (when getLevels
        /// measures it) and it reaching your ears: the output route's latency
        /// (large on Bluetooth) plus one I/O buffer. The app delays the wave
        /// by this much so it moves with what you hear.
        Function("getOutputLatency") { () -> Double in
            let session = AVAudioSession.sharedInstance()
            return session.outputLatency + session.ioBufferDuration
        }
    }
}
