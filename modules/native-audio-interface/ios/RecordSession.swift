import AVFoundation

/// The audio session while the recorder is open, and its microphones.
///
/// Inputs are offered as ids:
///   "auto"            a plugged-in mic (wired or USB) if there is one, else the iPhone's
///   "builtin:<id>"    one of the iPhone's own mics (bottom, front, back)
///   "port:<uid>"      a wired headset, USB or other plugged-in input
///   "bluetooth"       the Bluetooth headset's mic (AirPods): phone-call quality
///
/// Only "bluetooth" lets iOS use a Bluetooth mic. Otherwise Bluetooth
/// headphones stay in full-quality playback (A2DP) while the iPhone (or a
/// plugged-in) mic records; allowing Bluetooth mics switches them to the
/// phone-call profile, for input and output.
enum RecordSession {
    private static let pluggedInTypes: [AVAudioSession.Port] = [.headsetMic, .usbAudio, .lineIn, .carAudio]
    private static let bluetoothInputTypes: [AVAudioSession.Port] = [.bluetoothHFP, .bluetoothLE]
    private static let bluetoothOutputTypes: [AVAudioSession.Port] = [.bluetoothA2DP, .bluetoothHFP, .bluetoothLE]

    static func options(for inputId: String) -> AVAudioSession.CategoryOptions {
        // To the speaker, not the earpiece, when nothing's plugged in
        var options: AVAudioSession.CategoryOptions = [.defaultToSpeaker, .allowBluetoothA2DP]
        if inputId == "bluetooth" { options.insert(.allowBluetooth) }
        return options
    }

    /// Play-and-record with the chosen mic
    static func enter(_ inputId: String) throws {
        let session = AVAudioSession.sharedInstance()
        try session.setCategory(.playAndRecord, mode: .default, options: options(for: inputId))
        try session.setActive(true)
        applyInput(inputId)
    }

    /// Back to playback only
    static func exit() {
        let session = AVAudioSession.sharedInstance()
        try? session.setCategory(.playback, mode: .default, options: [])
        try? session.setActive(true)
    }

    static func applyInput(_ inputId: String) {
        let session = AVAudioSession.sharedInstance()
        let inputs = session.availableInputs ?? []
        let builtIn = inputs.first { $0.portType == .builtInMic }
        let pluggedIn = inputs.first { pluggedInTypes.contains($0.portType) }

        func useBuiltIn(dataSourceId: NSNumber?) {
            guard let port = builtIn else { return }
            try? session.setPreferredInput(port)
            guard let sources = port.dataSources, !sources.isEmpty else { return }
            let source = sources.first { $0.dataSourceID == dataSourceId }
                ?? sources.first { $0.orientation == .bottom }
                ?? sources[0]
            // The front and back mics can listen mostly in one direction
            // (cardioid), which picks up less of the room
            if let patterns = source.supportedPolarPatterns {
                let directional = source.orientation != .bottom && patterns.contains(.cardioid)
                let pattern: AVAudioSession.PolarPattern = directional ? .cardioid : .omnidirectional
                if patterns.contains(pattern) { try? source.setPreferredPolarPattern(pattern) }
            }
            try? port.setPreferredDataSource(source)
        }

        if inputId == "bluetooth" {
            if let port = inputs.first(where: { bluetoothInputTypes.contains($0.portType) }) {
                try? session.setPreferredInput(port)
            }
        } else if inputId.hasPrefix("port:") {
            let uid = String(inputId.dropFirst(5))
            if let port = inputs.first(where: { $0.uid == uid }) {
                try? session.setPreferredInput(port)
            } else {
                useBuiltIn(dataSourceId: nil)
            }
        } else if inputId.hasPrefix("builtin:") {
            let id = Int(String(inputId.dropFirst(8))) ?? -1
            useBuiltIn(dataSourceId: NSNumber(value: id))
        } else if let port = pluggedIn {
            try? session.setPreferredInput(port)
        } else {
            useBuiltIn(dataSourceId: nil)
        }
    }

    /// The mics to choose from: [{ id, name, kind, active }]
    static func listInputs() -> [[String: Any]] {
        let session = AVAudioSession.sharedInstance()
        let inputs = session.availableInputs ?? []
        let current = session.currentRoute.inputs.first
        var list: [[String: Any]] = []

        if let port = inputs.first(where: { $0.portType == .builtInMic }) {
            let sources = port.dataSources ?? []
            if sources.isEmpty {
                list.append(["id": "builtin:-1", "name": "iPhone mic", "kind": "builtin", "active": current?.portType == .builtInMic])
            }
            for source in sources {
                let place: String
                switch source.orientation {
                case .some(.bottom): place = "bottom"
                case .some(.front): place = "front"
                case .some(.back): place = "back"
                default: place = source.dataSourceName.lowercased()
                }
                let active = current?.portType == .builtInMic && port.selectedDataSource?.dataSourceID == source.dataSourceID
                list.append([
                    "id": "builtin:\(source.dataSourceID.intValue)",
                    "name": "iPhone mic (\(place))",
                    "kind": "builtin",
                    "active": active,
                ])
            }
        }
        for port in inputs where pluggedInTypes.contains(port.portType) {
            list.append(["id": "port:\(port.uid)", "name": port.portName, "kind": "plugged", "active": current?.uid == port.uid])
        }
        // A Bluetooth headset is only listed as an input while Bluetooth mics
        // are allowed, so offer it whenever one is connected for playback
        if let bt = inputs.first(where: { bluetoothInputTypes.contains($0.portType) }) {
            list.append(["id": "bluetooth", "name": bt.portName, "kind": "bluetooth", "active": current?.uid == bt.uid])
        } else if let bt = session.currentRoute.outputs.first(where: { bluetoothOutputTypes.contains($0.portType) }) {
            list.append(["id": "bluetooth", "name": bt.portName, "kind": "bluetooth", "active": false])
        }
        return list
    }
}
