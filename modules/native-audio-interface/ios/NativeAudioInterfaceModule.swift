import ExpoModulesCore
import AVFoundation

public class NativeAudioInterfaceModule: Module {
  private let engine = AVAudioEngine()
  private var players: [AVAudioPlayerNode] = []

  

    func stopAll() {
        for player in players {
            player.stop()
            engine.detach(player)
        }
        players.removeAll()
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
    Function("playAudioInSync") { (audioUris: [String]) in
      stopAll() // stop previous layers

        players = []

        for uri in audioUris {
            let decodedPath = uri.removingPercentEncoding ?? uri
            let url = URL(fileURLWithPath: decodedPath)
            let file = try! AVAudioFile(forReading: url)

            let player = AVAudioPlayerNode()
            players.append(player)

            // you connect the player to the output node, that node is where the audio is played?
            engine.attach(player)
            engine.connect(player, to: engine.mainMixerNode, format: file.processingFormat)

            // scheduling now — but not playing yet
            player.scheduleFile(file, at: nil, completionHandler: nil)
        }

        // Sync start time for perfect alignment
        let startTime = AVAudioTime(hostTime: mach_absolute_time())

        do {
    try engine.start()
} catch {
    /* Handle the error. */
}

        for player in players {
            player.play(at: startTime)
        }
      return audioUris.count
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
