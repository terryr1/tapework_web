import ExpoModulesCore
import AVFoundation

public class NativeAudioInterfaceModule: Module {
  private let engine = AVAudioEngine()
  private var players: [AVAudioPlayerNode] = []
private var audioFiles: [AVAudioFile] = []
    private var startTime: AVAudioTime?
    private var startHostTime: UInt64 = 0
    private var isPaused = false
    private var pausedTime: TimeInterval = 0

    func stopAll() {
        for player in players {
            player.stop()
            engine.detach(player)
        }
        players.removeAll()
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

  // Each module class must implement the definition function. The definition consists of components
  // that describes the module's functionality and behavior.
  // See https://docs.expo.dev/modules/module-api for more details about available components.
  public func definition() -> ModuleDefinition {
    // Sets the name of the module that JavaScript code will use to refer to the module. Takes a string as an argument.
    // Can be inferred from module's class name, but it's recommended to set it explicitly for clarity.
    // The module will be accessible from `requireNativeModule('NativeAudioInterface')` in JavaScript.
    Name("NativeAudioInterface")

    // Defines constant property on the module.
    Constant("PI") {
      Double.pi
    }

    // Defines event names that the module can send to JavaScript.
    Events("onChange")

    // Defines a JavaScript synchronous function that runs the native code on the JavaScript thread.
    Function("playAudioInSync") { (audioUris: [String], enabled: [Bool]) in
      self.stopAll()
            
            self.players = []
            self.audioFiles = []
            
            for (index, uri) in audioUris.enumerated() {
                let decodedPath = uri.removingPercentEncoding ?? uri
                let url = URL(fileURLWithPath: decodedPath)
                let file = try! AVAudioFile(forReading: url)
                
                let player = AVAudioPlayerNode()
                if enabled[index] {
        // Enable: fade in volume
        player.volume = 1.0
    } else {
        // Disable: fade out volume
        player.volume = 0.0
    }
                self.players.append(player)
                self.audioFiles.append(file)
                
                self.engine.attach(player)
                self.engine.connect(player, to: self.engine.mainMixerNode, format: file.processingFormat)
                
                player.scheduleFile(file, at: nil, completionHandler: nil)
            }
            
            // Store start time
            self.startHostTime = mach_absolute_time()
            self.startTime = AVAudioTime(hostTime: self.startHostTime)
            self.isPaused = false
            self.pausedTime = 0
            
            do {
                try self.engine.start()
            } catch {
                print("Engine start error: \(error)")
            }
            
            for player in self.players {
                player.play(at: self.startTime)
            }
            
            return audioUris.count
    }

    Function("toggleTrack") { (index: Int, enabled: Bool) in
    guard index >= 0 && index < self.players.count else {
        return;
    }
    
    let player = self.players[index]
    
    if enabled {
        // Enable: fade in volume
        player.volume = 1.0
    } else {
        // Disable: fade out volume
        player.volume = 0.0
    }
}

    // Get current playback time in seconds
        Function("getCurrentTime") { () -> Double in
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
        
        // Get total duration (length of longest clip)
        Function("getDuration") { () -> Double in
            guard let longestFile = self.audioFiles.max(by: { $0.length < $1.length }) else {
                return 0
            }
            return Double(longestFile.length) / longestFile.processingFormat.sampleRate
        }
        
        // Pause playback
        Function("pause") { () in
            guard !self.isPaused else { return }
            
            self.pausedTime = self.getCurrentTimeInternal()
            
            for player in self.players {
                player.pause()
            }
            
            self.isPaused = true
        }
        
        // Resume playback
        Function("resume") { () in
            guard self.isPaused else { return }
            
            for player in self.players {
                player.play()
            }
            
            self.isPaused = false
        }
        
        // Seek to a specific time (in seconds)
        Function("seekTo") { (timeInSeconds: Double) in
            self.stopAll()
            
            // Restart engine
            do {
                try self.engine.start()
            } catch {
                print("Engine start error: \(error)")
            }
            
            // Reschedule all files starting from the seek position
            for (index, file) in self.audioFiles.enumerated() {
                let player = self.players[index]
                
                let sampleRate = file.processingFormat.sampleRate
                let startFrame = AVAudioFramePosition(timeInSeconds * sampleRate)
                
                // Make sure we don't seek past the end
                let frameCount = AVAudioFrameCount(min(file.length - startFrame, file.length))
                
                if startFrame < file.length {
                    player.scheduleSegment(
                        file,
                        startingFrame: startFrame,
                        frameCount: frameCount,
                        at: nil,
                        completionHandler: nil
                    )
                }
            }
            
            // Start playing from new position
            let newStartTime = AVAudioTime(hostTime: mach_absolute_time())
            self.startTime = newStartTime
            self.startHostTime = mach_absolute_time()
            self.pausedTime = timeInSeconds
            
            for player in self.players {
                player.play(at: newStartTime)
            }
            
            self.isPaused = false
        }
        
        // Stop all playback
        Function("stop") { () in
            self.stopAll()
        }
        
        // Check if currently playing
        Function("isPlaying") { () -> Bool in
            guard let firstPlayer = self.players.first else {
                return false
            }
            return firstPlayer.isPlaying && !self.isPaused
        }


    // Defines a JavaScript function that always returns a Promise and whose native code
    // is by default dispatched on the different thread than the JavaScript runtime runs on.
    AsyncFunction("setValueAsync") { (value: String) in
      // Send an event to JavaScript.
      self.sendEvent("onChange", [
        "value": value
      ])
    }
  }
}
