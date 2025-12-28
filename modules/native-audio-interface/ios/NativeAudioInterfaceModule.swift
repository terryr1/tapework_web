import ExpoModulesCore
import AVFoundation
import os.log

public class NativeAudioInterfaceModule: Module {
    private let engine = AVAudioEngine()

    private var players: [AVAudioPlayerNode] = []
    private var audioBuffers: [AVAudioPCMBuffer] = []
    private var enabledStates: [Bool] = []

    private var isPaused = true
    private var loop = false
    private var activePlayerCount = 0

    // Single source of truth for timeline position (seconds)
    private var seekOffset: Double = 0
    private var lastPauseTime: Double = 0

    // MARK: - Helpers

    private func stopAll() {
        for player in players {
            player.stop()
        }
    }

    private func currentPlayedTime() -> Double {
        guard
            let first = players.first,
            let nodeTime = first.lastRenderTime,
            let playerTime = first.playerTime(forNodeTime: nodeTime)
        else {
            return 0
        }

        return Double(playerTime.sampleTime) / playerTime.sampleRate
    }

    private func getCurrentTimeInternal() -> Double {
        if isPaused {
            return lastPauseTime
        }
        return seekOffset + currentPlayedTime()
    }

    // MARK: - Buffer utilities

    private func sliceBuffer(
        _ buffer: AVAudioPCMBuffer,
        startFrame: AVAudioFramePosition
    ) -> AVAudioPCMBuffer? {

        let totalFrames = AVAudioFramePosition(buffer.frameLength)
        guard startFrame < totalFrames else { return nil }

        let framesToCopy = AVAudioFrameCount(totalFrames - startFrame)

        guard let newBuffer = AVAudioPCMBuffer(
            pcmFormat: buffer.format,
            frameCapacity: framesToCopy
        ) else { return nil }

        newBuffer.frameLength = framesToCopy

        let channels = Int(buffer.format.channelCount)

        for ch in 0..<channels {
            let src = buffer.floatChannelData![ch] + Int(startFrame)
            let dst = newBuffer.floatChannelData![ch]
            dst.update(from: src, count: Int(framesToCopy))
        }

        return newBuffer
    }

    private func playInternal() {
        os_log("=== PLAY ===")
            seekOffset = 0
            scheduleBuffers(from: 0)
            for player in players {
                player.play()
            }
            isPaused = false
    }

    private func scheduleBuffers(from time: Double) {
        stopAll()

        for (index, player) in players.enumerated() {
            let buffer = audioBuffers[index]
            let sampleRate = buffer.format.sampleRate

            let startFrame = AVAudioFramePosition(time * sampleRate)

            let playBuffer =
                (startFrame > 0)
                ? sliceBuffer(buffer, startFrame: startFrame)
                : buffer

            guard let bufferToPlay = playBuffer else { continue }

            let options: AVAudioPlayerNodeBufferOptions =
                loop ? [.loops] : [.loops]

            player.scheduleBuffer(bufferToPlay, at: nil, options: []) {
                self.activePlayerCount -= 1
            
                // When all players finish
                if self.activePlayerCount == 0 {
                    DispatchQueue.main.async {
                    
                        // If looping, restart all
                        if self.loop {
                            self.playInternal()
                        }
                    }
                }
            }

            self.activePlayerCount += 1;
            player.volume = enabledStates[index] ? 1.0 : 0.0
        }
    }

    // MARK: - Expo definition

    public func definition() -> ModuleDefinition {
        Name("NativeAudioInterface")

        // MARK: - Controls

        Function("play") {
            self.playInternal()
        }

        Function("pause") {
            guard !isPaused else { return }
            lastPauseTime = getCurrentTimeInternal()
            for player in players { player.pause() }
            isPaused = true
        }

        Function("resume") {
            guard isPaused else { return }
            for player in players { player.play() }
            isPaused = false
        }

        Function("stop") {
            stopAll()
            seekOffset = 0
            lastPauseTime = 0
            isPaused = true
        }

        Function("seekTo") { (time: Double) in
            seekOffset = time
            lastPauseTime = time
            scheduleBuffers(from: time)
            if !isPaused {
                for player in players { player.play() }
            }
        }

        Function("setLoop") { (value: Bool) in
            loop = value
        }

        // MARK: - Queries

        Function("getCurrentTime") {
            getCurrentTimeInternal()
        }

        Function("getDuration") {
            guard let longest = audioBuffers.max(by: { $0.frameLength < $1.frameLength }) else {
                return 0.0
            }
            return Double(longest.frameLength) / longest.format.sampleRate
        }

        Function("isPlaying") {
            guard let first = players.first else { return false }
            return first.isPlaying && !isPaused
        }

        // MARK: - Setup

        Function("loadAudioInSync") { (uris: [String], enabled: [Bool]) in
            stopAll()

            players.removeAll()
            audioBuffers.removeAll()
            enabledStates = enabled
            seekOffset = 0
            lastPauseTime = 0
            isPaused = true

            for (index, uri) in uris.enumerated() {
                let path = uri.removingPercentEncoding ?? uri
                let url = URL(fileURLWithPath: path)

                guard let file = try? AVAudioFile(forReading: url) else { continue }

                let frameCount = AVAudioFrameCount(file.length)
                guard let buffer = AVAudioPCMBuffer(
                    pcmFormat: file.processingFormat,
                    frameCapacity: frameCount
                ) else { continue }

                try? file.read(into: buffer)

                let player = AVAudioPlayerNode()
                player.volume = enabled[index] ? 1.0 : 0.0

                engine.attach(player)
                engine.connect(player, to: engine.mainMixerNode, format: buffer.format)

                players.append(player)
                audioBuffers.append(buffer)
            }

            if !engine.isRunning {
                try? engine.start()
            }

            return players.count
        }

        Function("toggleTrack") { (index: Int, enabled: Bool) in 
            guard 
                index >= 0 && index < self.players.count 
            else { return } 
            let player = self.players[index] 
            self.enabledStates[index] = enabled 
            player.volume = enabled ? 1.0 : 0.0 
        }
    }
}
