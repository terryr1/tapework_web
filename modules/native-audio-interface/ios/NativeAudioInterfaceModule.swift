import ExpoModulesCore
import AVFoundation
import os.log

public class NativeAudioInterfaceModule: Module {
    private let engine = AVAudioEngine()
    private var players: [AVAudioPlayerNode] = []
    private var audioFiles: [AVAudioFile] = []
    private var enabledStates: [Bool] = []
    private var isPaused = true
    
    // Single source of truth for playback position
    private var seekOffset: Double = 0  // Where we are in the audio timeline
    private var lastPauseTime: Double = 0  // Snapshot when pausing

    func stopAll() {
        for player in players {
            player.stop()
        }
    }

    private func getCurrentTimeInternal() -> Double {
        // If paused, return the last known position
        if isPaused {
            return lastPauseTime
        }
        
        guard let firstPlayer = self.players.first,
              let nodeTime = firstPlayer.lastRenderTime,
              let playerTime = firstPlayer.playerTime(forNodeTime: nodeTime) else {
            return seekOffset  // Not playing yet, return seek position
        }

        // Current position = where we started + how much we've played
        let playedTime = Double(playerTime.sampleTime) / playerTime.sampleRate
        return seekOffset + playedTime
    }

    public func definition() -> ModuleDefinition {
        Name("NativeAudioInterface")

        Constant("PI") {
            Double.pi
        }

        Events("onChange")

        Function("play") { () in
            os_log("=== PLAY CALLED ===")
            
            // Reset to beginning
            self.seekOffset = 0
            
            for (index, player) in self.players.enumerated() {
                let file = self.audioFiles[index]
                player.stop()
                player.scheduleFile(file, at: nil, completionHandler: nil)
                player.play()
            }
            
            self.isPaused = false
        }

        Function("loadAudioInSync") { (audioUris: [String], enabled: [Bool]) in
            self.stopAll()

            self.players = []
            self.audioFiles = []
            self.enabledStates = enabled
            self.seekOffset = 0
            self.lastPauseTime = 0

            for (index, uri) in audioUris.enumerated() {
                let decodedPath = uri.removingPercentEncoding ?? uri
                let url = URL(fileURLWithPath: decodedPath)

                guard let file = try? AVAudioFile(forReading: url) else {
                    print("Failed to load audio file: \(decodedPath)")
                    continue
                }

                let player = AVAudioPlayerNode()
                player.volume = enabled[index] ? 1.0 : 0.0

                self.players.append(player)
                self.audioFiles.append(file)

                self.engine.attach(player)
                self.engine.connect(player,
                                    to: self.engine.mainMixerNode,
                                    format: file.processingFormat)

                player.scheduleFile(file, at: nil, completionHandler: nil)
            }


            if !self.isPaused {
                for player in self.players {
                    player.play()
                }
            }


            do {
                try self.engine.start()
            } catch {
                print("Engine start error: \(error)")
            }

            return audioUris.count
        }

        Function("toggleTrack") { (index: Int, enabled: Bool) in
            guard index >= 0 && index < self.players.count else {
                return
            }

            let player = self.players[index]
            self.enabledStates[index] = enabled
            player.volume = enabled ? 1.0 : 0.0
        }

        Function("getCurrentTime") { () -> Double in
            return self.getCurrentTimeInternal()
        }

        Function("getDuration") { () -> Double in
            guard let longestFile = self.audioFiles.max(by: { $0.length < $1.length }) else {
                return 0
            }
            return Double(longestFile.length) / longestFile.processingFormat.sampleRate
        }

        Function("pause") { () in
            guard !self.isPaused else { return }

            // Capture current position before pausing
            self.lastPauseTime = self.getCurrentTimeInternal()
            
            for player in self.players {
                player.pause()
            }
            self.isPaused = true
        }

        Function("resume") { () in
            guard self.isPaused else { return }
            
            // When resuming, our seekOffset stays the same
            // (it was set when we paused via lastPauseTime)
            for player in self.players {
                player.play()
            }
            self.isPaused = false
        }

        Function("seekTo") { (timeInSeconds: Double) in
            os_log("=== SEEK TO CALLED ===")

            // Set our new position
            self.seekOffset = timeInSeconds

            for player in self.players {
                player.stop()
            }

            if !self.engine.isRunning {
                do {
                    try self.engine.start()
                } catch {
                    print("Engine start error: \(error)")
                    return
                }
            }

            for (index, file) in self.audioFiles.enumerated() {
                let player = self.players[index]
                let sampleRate = file.processingFormat.sampleRate

                let startFrame = min(
                    AVAudioFramePosition(timeInSeconds * sampleRate),
                    file.length - 1
                )

                let frameCount = AVAudioFrameCount(file.length - startFrame)

                player.scheduleSegment(
                    file,
                    startingFrame: startFrame,
                    frameCount: frameCount,
                    at: nil,
                    completionHandler: nil
                )

                player.volume = self.enabledStates[index] ? 1.0 : 0.0
            }

            if !self.isPaused {
                for player in self.players {
                    player.play()
                }
            }
        }

        Function("stop") { () in
            self.stopAll()
            self.seekOffset = 0
            self.lastPauseTime = 0
            self.isPaused = false
        }

        Function("isPlaying") { () -> Bool in
            guard let firstPlayer = self.players.first else {
                return false
            }
            return firstPlayer.isPlaying && !self.isPaused
        }

        AsyncFunction("setValueAsync") { (value: String) in
            self.sendEvent("onChange", [
                "value": value
            ])
        }
    }
}