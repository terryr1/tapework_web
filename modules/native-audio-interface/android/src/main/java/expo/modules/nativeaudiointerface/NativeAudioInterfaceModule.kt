package expo.modules.nativeaudiointerface

import android.net.Uri
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.Callable
import java.util.concurrent.Executors

/**
 * Expo module wrapping Tapework's audio engine on Android. The same
 * functions as NativeAudioInterfaceModule.swift, so the app's JavaScript runs
 * unchanged: playback and reel scrubbing go through TapeEngine (one shared
 * read head for every layer), lock screen and notification controls through
 * TapeMedia.
 */
class NativeAudioInterfaceModule : Module() {
    private var engine: TapeEngine? = null

    override fun definition() = ModuleDefinition {
        Name("NativeAudioInterface")

        // Lock screen / notification / headphone buttons: "play", "pause",
        // "toggle", "next", "previous", or "seek" with a `position` in seconds
        Events("onRemoteCommand")

        OnCreate {
            engine = TapeEngine()
            appContext.reactContext?.let { TapeMedia.init(it) }
            TapeMedia.onCommand = { command, position ->
                val body = mutableMapOf<String, Any>("command" to command)
                if (position != null) body["position"] = position
                sendEvent("onRemoteCommand", body)
            }
        }

        OnDestroy {
            TapeMedia.onCommand = null
            TapeMedia.clearNowPlaying()
            engine?.release()
            engine = null
        }

        // MARK: Lock screen and notification

        Function("setNowPlaying") { title: String, artist: String, artworkUri: String, duration: Double, elapsed: Double, isPlaying: Boolean ->
            TapeMedia.setNowPlaying(title, artist, artworkUri, duration, elapsed, isPlaying)
        }

        Function("updateNowPlaying") { elapsed: Double, isPlaying: Boolean ->
            TapeMedia.updateNowPlaying(elapsed, isPlaying)
        }

        Function("clearNowPlaying") {
            TapeMedia.clearNowPlaying()
        }

        // MARK: Loading

        /** Loads every track of a song, replacing the previous one. Leaves
         * playback paused at 0:00. Returns the number of tracks loaded. */
        AsyncFunction("loadAudioInSync") { uris: List<String>, enabled: List<Boolean> ->
            val e = engine ?: return@AsyncFunction 0
            // Decode a few layers at once, off the JS thread
            val pool = Executors.newFixedThreadPool(minOf(maxOf(uris.size, 1), 4))
            val decoded = try {
                pool.invokeAll(uris.map { uri -> Callable { AudioDecoder.decode(filePath(uri), e.sampleRate) } })
                    .map { it.get() }
            } finally {
                pool.shutdown()
            }
            val loaded = decoded.count { it != null }
            // A track that fails to load becomes silent, so indices still match the app's
            val tracks = decoded.map { it ?: e.silentTrack() }
            val flags = BooleanArray(uris.size) { if (it < enabled.size) enabled[it] else true }
            e.load(tracks, flags)
            loaded
        }

        Function("toggleTrack") { index: Int, enabled: Boolean ->
            engine?.setTrackEnabled(index, enabled)
        }

        Function("setTrackVolume") { index: Int, volume: Double ->
            engine?.setTrackVolume(index, volume)
        }

        // MARK: Transport

        Function("play") { engine?.play() }
        Function("pause") { engine?.pause() }
        Function("resume") { engine?.resume() }
        Function("stop") { engine?.stop() }
        Function("seekTo") { time: Double -> engine?.seek(time) }
        Function("setLoop") { value: Boolean -> engine?.setLoop(value) }

        // MARK: Reel scrubbing

        Function("beginScrub") {
            engine?.takeIf { it.hasTracks }?.beginScrub()
            Unit
        }

        Function("scrubTo") { time: Double, rate: Double -> engine?.scrub(time, rate) }

        Function("endScrub") { time: Double -> engine?.endScrub(time) }

        // MARK: Queries

        Function("getCurrentTime") { engine?.currentTime ?: 0.0 }
        Function("getDuration") { engine?.duration ?: 0.0 }
        Function("isPlaying") { engine?.isPlaying ?: false }

        Function("getLevels") { engine?.levels ?: List(TapeEngine.BAND_COUNT) { 0.0 } }
        Function("getTrackLevels") { engine?.trackLevels ?: emptyList<Double>() }
        Function("setTrackBandsEnabled") { enabled: Boolean -> engine?.setTrackBandsEnabled(enabled) }
        Function("getTrackBands") { engine?.trackBands ?: emptyList<Double>() }
        Function("getOutputLatency") { engine?.outputLatency ?: 0.0 }
    }

    /** The app passes file URL paths (percent-encoded) or file:// URLs */
    private fun filePath(uri: String): String {
        if (uri.startsWith("file:")) return Uri.parse(uri).path ?: uri
        return Uri.decode(uri)
    }
}
