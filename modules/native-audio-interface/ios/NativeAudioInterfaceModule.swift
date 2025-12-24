import ExpoModulesCore
import AVFoundation
import os.log

public class NativeAudioInterfaceModule: Module {
    private let engine = AVAudioEngine()
    private var players: [AVAudioPlayerNode] = []
    private var audioFiles: [AVAudioFile] = []
    private var enabledStates: [Bool] = []
    private var startTime: AVAudioTime?
    private var startHostTime: UInt64 = 0
    private var isPaused = false
    private var pausedTime: TimeInterval = 0

    func stopAll() {
        for player in players {
            player.stop()
        }
    }

    private func getCurrentTimeInternal() -> Double {
        guard let startTime = self.startTime,
              let firstPlayer = self.players.first,
              let nodeTime = firstPlayer.lastRenderTime,
              let playerTime = firstPlayer.playerTime(forNodeTime: nodeTime) else {
            return self.pausedTime
        }
        
        if self.isPaused {
            return self.pausedTime
        }
        
        let sampleRate = playerTime.sampleRate
        let sampleTime = playerTime.sampleTime
        return Double(sampleTime) / sampleRate
    }

    public func definition() -> ModuleDefinition {
        Name("NativeAudioInterface")

        Constant("PI") {
            Double.pi
        }

        Events("onChange")

        Function("play") { () in
        os_log("=== PLAY CALLED ===")
    os_log("Players count: \(self.players.count)")
    os_log("Audio files count: \(self.audioFiles.count)")
    os_log("Engine running: \(self.engine.isRunning)")

            for (index, player) in self.players.enumerated() {
                let file = self.audioFiles[index]
                os_log("Player \(index): stopping and rescheduling")
                player.stop()
                player.scheduleFile(file, at: nil, completionHandler: nil)
                                os_log("Player \(index): scheduled, now playing")

                player.play()
                os_log("Player \(index): isPlaying = \(player.isPlaying)")
            }
        }

        Function("loadAudioInSync") { (audioUris: [String], enabled: [Bool]) in
            self.stopAll()
            
            self.players = []
            self.audioFiles = []
            self.enabledStates = enabled
            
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
                self.engine.connect(player, to: self.engine.mainMixerNode, format: file.processingFormat)
                
                player.scheduleFile(file, at: nil, completionHandler: nil)
            }
            
            self.startHostTime = mach_absolute_time()
            self.startTime = AVAudioTime(hostTime: self.startHostTime)
            self.isPaused = false
            self.pausedTime = 0
            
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
            
            // Smooth volume transition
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
            
            self.pausedTime = self.getCurrentTimeInternal()
            
            for player in self.players {
                player.pause()
            }
            
            self.isPaused = true
        }
        
        Function("resume") { () in
            guard self.isPaused else { return }
            
            for player in self.players {
                player.play()
            }
            
            self.isPaused = false
        }
        
        Function("seekTo") { (timeInSeconds: Double) in
            // Stop players but keep them attached
            for player in self.players {
                player.stop()
            }
            
            // Make sure engine is running
            if !self.engine.isRunning {
                do {
                    try self.engine.start()
                } catch {
                    print("Engine start error: \(error)")
                    return
                }
            }
            
            // Reschedule all files from the new position
            for (index, file) in self.audioFiles.enumerated() {
                let player = self.players[index]
                
                let sampleRate = file.processingFormat.sampleRate
                let startFrame = AVAudioFramePosition(timeInSeconds * sampleRate)
                
                // Clamp to file length
                guard startFrame < file.length else { continue }
                
                let frameCount = AVAudioFrameCount(file.length - startFrame)
                
                player.scheduleSegment(
                    file,
                    startingFrame: startFrame,
                    frameCount: frameCount,
                    at: nil,
                    completionHandler: nil
                )
                
                // Restore volume state
                player.volume = self.enabledStates[index] ? 1.0 : 0.0
            }
            
            // Update timing
            self.startHostTime = mach_absolute_time()
            self.startTime = AVAudioTime(hostTime: self.startHostTime)
            self.pausedTime = timeInSeconds
            self.isPaused = false
            
            // Start all players
            for player in self.players {
                player.play()
            }
        }
        
        Function("stop") { () in
            self.stopAll()
            self.isPaused = false
            self.pausedTime = 0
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