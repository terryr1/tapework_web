package expo.modules.nativeaudiointerface

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTimestamp
import android.media.AudioTrack
import android.os.Build
import android.os.Process
import android.util.Log
import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.withLock
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

/**
 * Tapework's "record-style" playback engine, the Android port of
 * TapeSourceEngine.swift. Keep the two in step: same controls, same render
 * maths, same meters.
 *
 * Every track is mixed in one render loop with a single shared read head, so
 * layers can't drift apart. The read head moves at a variable rate (1 normal,
 * negative backwards, 0 stopped) and samples between frames are read with
 * cubic interpolation. Scrubbing follows the hand through a two-stage
 * smoothing filter; releasing spins back up to normal speed.
 *
 * Threading: one output thread renders blocks and writes them to an
 * AudioTrack. It never waits on the lock: it only tries to take it, and
 * reuses its last copy of the controls when the main thread is holding it.
 * When paused and silent it stops the AudioTrack and sleeps until woken.
 */
class TapeEngine {

    // MARK: Tracks

    /** One track at the engine's sample rate, 16-bit. Mono tracks use the same array for both sides. */
    class Track(val left: ShortArray, val right: ShortArray) {
        val frames = left.size
    }

    /** Immutable set of tracks for one song. Swapped as a whole on load. */
    class TrackSet(val tracks: List<Track>, enabled: BooleanArray) {
        val frames = tracks.maxOfOrNull { it.frames } ?: 0
        private val count = max(tracks.size, 1)
        /** Per-track gain the render thread is currently at (render-owned) */
        val gains = FloatArray(count)
        /** Per-track gain to move toward: its volume when enabled, 0 muted */
        val targetGains = FloatArray(count)
        /** Per-track volume, 0..1 (main thread) */
        val volumes = FloatArray(count) { 1f }
        /** Per-track on/off (main thread) */
        val enabledFlags = BooleanArray(count)

        init {
            for (i in 0 until count) {
                val on = i < enabled.size && enabled[i]
                gains[i] = if (on) 1f else 0f
                targetGains[i] = gains[i]
                enabledFlags[i] = on
            }
        }
    }

    // MARK: Controls (main thread writes, under lock)

    enum class Mode { PAUSED, PLAYING, SCRUBBING }

    private class Controls {
        var mode = Mode.PAUSED
        var loop = false
        var trackSet: TrackSet? = null
        // Hand target while scrubbing, in frames, plus its speed (frames/frame)
        var handPosition = 0.0
        var handRate = 0.0
        var handSerial = 0
        var seekPosition = 0.0
        var seekSerial = 0
        // Measure each track's 7 bands (only while the app shows them)
        var trackBands = false

        fun copyFrom(o: Controls) {
            mode = o.mode; loop = o.loop; trackSet = o.trackSet
            handPosition = o.handPosition; handRate = o.handRate; handSerial = o.handSerial
            seekPosition = o.seekPosition; seekSerial = o.seekSerial; trackBands = o.trackBands
        }
    }

    // MARK: Tuning (same values as iOS)

    private val scrubSmoothingSeconds = 0.012
    private val spinUpSeconds = 0.08
    private val fadeSeconds = 0.005
    private val maxExtrapolationSeconds = 0.1
    private val levelAttackSeconds = 0.01
    private val levelReleaseSeconds = 0.15

    // MARK: Output

    val sampleRate: Int = AudioTrack.getNativeOutputSampleRate(android.media.AudioManager.STREAM_MUSIC).takeIf { it > 0 } ?: 48000
    private val blockFrames = 256
    private val audioTrack: AudioTrack
    private val bufferFrames: Int
    @Volatile private var framesWritten = 0L
    @Volatile private var running = true
    @Volatile private var trackStarted = false

    // MARK: State

    private val lock = ReentrantLock()
    private val wake = lock.newCondition()
    private val controls = Controls()
    private var publishedPosition = 0.0
    private var publishedEnded = false

    // Render-thread-only state
    private val snapshot = Controls()
    private var readHead = 0.0
    private var velocity = 0.0
    private var filter1 = 0.0
    private var filter2 = 0.0
    private var masterGain = 0f
    private var lastMode = Mode.PAUSED
    private var lastHandSerial = 0
    private var lastSeekSerial = 0
    private var framesSinceHandUpdate = 0.0
    private var renderTrackSet: TrackSet? = null

    // MARK: Meters

    companion object {
        const val BAND_COUNT = 7
        const val MAX_METERED_TRACKS = 16
        private val BAND_CENTERS = doubleArrayOf(60.0, 150.0, 400.0, 1000.0, 2500.0, 6000.0, 12000.0)
        private const val BAND_Q = 1.2
        private const val SHORT_SCALE = 1f / 32768f
        private const val TAG = "TapeEngine"
    }

    // Per band: b0, b2, a1, a2 (b1 is 0) and two state values
    private val bandCoeffs = FloatArray(BAND_COUNT * 4)
    private val bandState = FloatArray(BAND_COUNT * 2)
    private val bandEnvelope = FloatArray(BAND_COUNT)
    private val publishedLevels = FloatArray(BAND_COUNT)

    private val trackEnvelope = FloatArray(MAX_METERED_TRACKS)
    private val publishedTrackLevels = FloatArray(MAX_METERED_TRACKS)
    private var publishedTrackCount = 0

    private val trackBandState = FloatArray(MAX_METERED_TRACKS * BAND_COUNT * 2)
    private val trackBandEnvelope = FloatArray(MAX_METERED_TRACKS * BAND_COUNT)
    private val publishedTrackBands = FloatArray(MAX_METERED_TRACKS * BAND_COUNT)

    private val outputThread: Thread

    init {
        for (b in 0 until BAND_COUNT) {
            // RBJ cookbook band-pass, 0 dB peak gain
            val center = min(BAND_CENTERS[b], sampleRate * 0.45)
            val w0 = 2 * PI * center / sampleRate
            val alpha = sin(w0) / (2 * BAND_Q)
            val a0 = 1 + alpha
            bandCoeffs[b * 4] = (alpha / a0).toFloat()
            bandCoeffs[b * 4 + 1] = (-alpha / a0).toFloat()
            bandCoeffs[b * 4 + 2] = (-2 * cos(w0) / a0).toFloat()
            bandCoeffs[b * 4 + 3] = ((1 - alpha) / a0).toFloat()
        }

        val minBytes = AudioTrack.getMinBufferSize(sampleRate, AudioFormat.CHANNEL_OUT_STEREO, AudioFormat.ENCODING_PCM_FLOAT)
        // Two minimum buffers: low enough for scrubbing to feel attached,
        // with room for the odd garbage-collection pause
        val bytes = max(minBytes * 2, blockFrames * 8 * 4)
        val builder = AudioTrack.Builder()
            .setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                    .build()
            )
            .setAudioFormat(
                AudioFormat.Builder()
                    .setEncoding(AudioFormat.ENCODING_PCM_FLOAT)
                    .setSampleRate(sampleRate)
                    .setChannelMask(AudioFormat.CHANNEL_OUT_STEREO)
                    .build()
            )
            .setBufferSizeInBytes(bytes)
            .setTransferMode(AudioTrack.MODE_STREAM)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            builder.setPerformanceMode(AudioTrack.PERFORMANCE_MODE_LOW_LATENCY)
        }
        audioTrack = builder.build()
        bufferFrames = audioTrack.bufferSizeInFrames

        outputThread = Thread({ runOutput() }, "TapeEngineOutput").apply { start() }
    }

    fun release() {
        running = false
        lock.withLock { wake.signalAll() }
        outputThread.join(500)
        audioTrack.release()
    }

    /** Wakes the output thread if it went to sleep while paused */
    private fun wakeOutput() {
        wake.signalAll()
    }

    private fun runOutput() {
        Process.setThreadPriority(Process.THREAD_PRIORITY_URGENT_AUDIO)
        val buffer = FloatArray(blockFrames * 2)
        // About half a second of silence before the AudioTrack is stopped
        val idleBlocks = sampleRate / 2 / blockFrames
        var silentBlocks = 0
        while (running) {
            if (!trackStarted) {
                try { audioTrack.play(); trackStarted = true } catch (e: Exception) {
                    Log.e(TAG, "AudioTrack play failed", e)
                    Thread.sleep(100)
                    continue
                }
            }
            val silent = render(buffer, blockFrames)
            silentBlocks = if (silent) silentBlocks + 1 else 0
            if (silentBlocks > idleBlocks) {
                // Paused and quiet: stop the output and sleep until something plays
                try { audioTrack.pause(); audioTrack.flush() } catch (_: Exception) {}
                trackStarted = false
                framesWritten = 0
                lock.withLock {
                    java.util.Arrays.fill(publishedLevels, 0f)
                    java.util.Arrays.fill(publishedTrackLevels, 0f)
                    java.util.Arrays.fill(publishedTrackBands, 0f)
                    while (running && controls.mode == Mode.PAUSED) wake.await()
                }
                silentBlocks = 0
                continue
            }
            val written = audioTrack.write(buffer, 0, buffer.size, AudioTrack.WRITE_BLOCKING)
            if (written > 0) framesWritten += written / 2
        }
    }

    // MARK: Loading

    fun load(tracks: List<Track>, enabled: BooleanArray) {
        val set = TrackSet(tracks, enabled)
        lock.withLock {
            controls.trackSet = set
            controls.mode = Mode.PAUSED
            controls.seekPosition = 0.0
            controls.seekSerial += 1
            publishedPosition = 0.0
            publishedEnded = false
        }
    }

    fun silentTrack(): Track {
        val s = ShortArray(1)
        return Track(s, s)
    }

    // MARK: Transport

    fun play() = lock.withLock {
        controls.seekPosition = 0.0
        controls.seekSerial += 1
        controls.mode = Mode.PLAYING
        publishedEnded = false
        wakeOutput()
    }

    fun pause() = lock.withLock {
        if (controls.mode != Mode.PAUSED) controls.mode = Mode.PAUSED
    }

    fun resume() = lock.withLock {
        controls.mode = Mode.PLAYING
        publishedEnded = false
        wakeOutput()
    }

    fun stop() = lock.withLock {
        controls.mode = Mode.PAUSED
        controls.seekPosition = 0.0
        controls.seekSerial += 1
        publishedPosition = 0.0
    }

    fun seek(seconds: Double) = lock.withLock {
        controls.seekPosition = max(seconds, 0.0) * sampleRate
        controls.seekSerial += 1
        publishedPosition = controls.seekPosition
        publishedEnded = false
    }

    fun setLoop(loop: Boolean) = lock.withLock { controls.loop = loop }

    fun setTrackEnabled(index: Int, enabled: Boolean) = lock.withLock {
        val set = controls.trackSet ?: return@withLock
        if (index < 0 || index >= set.tracks.size) return@withLock
        set.enabledFlags[index] = enabled
        set.targetGains[index] = if (enabled) set.volumes[index] else 0f
    }

    /** One track's volume, 0..1 (capped at full volume). Keeps its on/off state. */
    fun setTrackVolume(index: Int, volume: Double) = lock.withLock {
        val set = controls.trackSet ?: return@withLock
        if (index < 0 || index >= set.tracks.size) return@withLock
        val v = min(max(volume, 0.0), 1.0).toFloat()
        set.volumes[index] = v
        if (set.enabledFlags[index]) set.targetGains[index] = v
    }

    fun setTrackBandsEnabled(enabled: Boolean) = lock.withLock { controls.trackBands = enabled }

    // MARK: Queries

    val currentTime: Double get() = lock.withLock { publishedPosition / sampleRate }
    val duration: Double get() = lock.withLock { (controls.trackSet?.frames ?: 0).toDouble() / sampleRate }
    val isPlaying: Boolean get() = lock.withLock { controls.mode == Mode.PLAYING && !publishedEnded }
    val hasTracks: Boolean get() = lock.withLock { controls.trackSet?.tracks?.isNotEmpty() == true }

    val levels: List<Double> get() = lock.withLock { publishedLevels.map { it.toDouble() } }

    val trackLevels: List<Double> get() = lock.withLock {
        (0 until publishedTrackCount).map { publishedTrackLevels[it].toDouble() }
    }

    val trackBands: List<Double> get() = lock.withLock {
        if (!controls.trackBands) return@withLock emptyList()
        (0 until publishedTrackCount * BAND_COUNT).map { publishedTrackBands[it].toDouble() }
    }

    /** Seconds from rendering a sample to it leaving the speaker */
    val outputLatency: Double
        get() {
            val ts = AudioTimestamp()
            if (trackStarted && audioTrack.getTimestamp(ts)) {
                val pending = framesWritten - ts.framePosition
                val sinceStamp = (System.nanoTime() - ts.nanoTime) / 1e9
                return max(pending.toDouble() / sampleRate - sinceStamp, 0.0)
            }
            return bufferFrames.toDouble() / sampleRate
        }

    // MARK: Scrubbing

    private var wasPlayingBeforeScrub = false

    fun beginScrub() = lock.withLock {
        wasPlayingBeforeScrub = controls.mode == Mode.PLAYING && !publishedEnded
        controls.handPosition = publishedPosition
        controls.handRate = 0.0
        controls.handSerial += 1
        controls.mode = Mode.SCRUBBING
        publishedEnded = false
        wakeOutput()
    }

    fun scrub(seconds: Double, rate: Double) = lock.withLock {
        if (controls.mode != Mode.SCRUBBING) return@withLock
        controls.handPosition = max(seconds, 0.0) * sampleRate
        controls.handRate = rate
        controls.handSerial += 1
    }

    fun endScrub(seconds: Double) = lock.withLock {
        if (controls.mode != Mode.SCRUBBING) return@withLock
        if (wasPlayingBeforeScrub) {
            controls.mode = Mode.PLAYING
        } else {
            controls.mode = Mode.PAUSED
            controls.seekPosition = max(seconds, 0.0) * sampleRate
            controls.seekSerial += 1
        }
    }

    // MARK: Render (output thread)

    /** Cubic Hermite (Catmull-Rom) interpolation between frames */
    private fun sample(data: ShortArray, count: Int, position: Double): Float {
        val base = floor(position)
        val i = base.toInt()
        val t = (position - base).toFloat()
        val y0 = if (i - 1 in 0 until count) data[i - 1] * SHORT_SCALE else 0f
        val y1 = if (i in 0 until count) data[i] * SHORT_SCALE else 0f
        val y2 = if (i + 1 in 0 until count) data[i + 1] * SHORT_SCALE else 0f
        val y3 = if (i + 2 in 0 until count) data[i + 2] * SHORT_SCALE else 0f
        val c1 = 0.5f * (y2 - y0)
        val c2 = y0 - 2.5f * y1 + 2 * y2 - 0.5f * y3
        val c3 = 0.5f * (y3 - y0) + 1.5f * (y1 - y2)
        return ((c3 * t + c2) * t + c1) * t + y1
    }

    private fun meter(x: Float, attackK: Float, releaseK: Float) {
        for (b in 0 until BAND_COUNT) {
            val c = b * 4
            val s = b * 2
            val y = bandCoeffs[c] * x + bandState[s]
            bandState[s] = -bandCoeffs[c + 2] * y + bandState[s + 1]
            bandState[s + 1] = bandCoeffs[c + 1] * x - bandCoeffs[c + 3] * y
            val magnitude = abs(y)
            val env = bandEnvelope[b]
            bandEnvelope[b] = env + (magnitude - env) * (if (magnitude > env) attackK else releaseK)
        }
    }

    private fun meterTrack(t: Int, x: Float, attackK: Float, releaseK: Float) {
        for (b in 0 until BAND_COUNT) {
            val c = b * 4
            val s = (t * BAND_COUNT + b) * 2
            val y = bandCoeffs[c] * x + trackBandState[s]
            trackBandState[s] = -bandCoeffs[c + 2] * y + trackBandState[s + 1]
            trackBandState[s + 1] = bandCoeffs[c + 1] * x - bandCoeffs[c + 3] * y
            val magnitude = abs(y)
            val e = t * BAND_COUNT + b
            val env = trackBandEnvelope[e]
            trackBandEnvelope[e] = env + (magnitude - env) * (if (magnitude > env) attackK else releaseK)
        }
    }

    private fun releaseTrackBands(t: Int, releaseK: Float) {
        for (b in 0 until BAND_COUNT) {
            val e = t * BAND_COUNT + b
            trackBandEnvelope[e] -= trackBandEnvelope[e] * releaseK
        }
    }

    private fun decayLevels(frameCount: Int) {
        val factor = exp(-frameCount / (levelReleaseSeconds * sampleRate)).toFloat()
        for (b in 0 until BAND_COUNT) bandEnvelope[b] *= factor
        for (t in 0 until MAX_METERED_TRACKS) trackEnvelope[t] *= factor
        for (i in trackBandEnvelope.indices) trackBandEnvelope[i] *= factor
    }

    /** Fills `out` (interleaved stereo). Returns true when it rendered silence. */
    private fun render(out: FloatArray, frameCount: Int): Boolean {
        if (lock.tryLock()) {
            try { snapshot.copyFrom(controls) } finally { lock.unlock() }
        }
        val c = snapshot
        val sr = sampleRate.toDouble()
        val scrubK = 1 - exp(-1 / (scrubSmoothingSeconds * sr))
        val spinK = 1 - exp(-1 / (spinUpSeconds * sr))
        val fadeK = (1 - exp(-1 / (fadeSeconds * sr))).toFloat()
        val maxExtrapolation = maxExtrapolationSeconds * sr
        val attackK = (1 - exp(-1 / (levelAttackSeconds * sr))).toFloat()
        val releaseK = (1 - exp(-1 / (levelReleaseSeconds * sr))).toFloat()

        // New song: start fresh at the top
        if (c.trackSet !== renderTrackSet) {
            renderTrackSet = c.trackSet
            readHead = 0.0; velocity = 0.0; filter1 = 0.0; filter2 = 0.0
            masterGain = 0f
            java.util.Arrays.fill(trackEnvelope, 0f)
            java.util.Arrays.fill(trackBandEnvelope, 0f)
            java.util.Arrays.fill(trackBandState, 0f)
        }

        val set = renderTrackSet
        if (set == null || set.frames <= 0 || set.tracks.isEmpty()) {
            java.util.Arrays.fill(out, 0f)
            decayLevels(frameCount)
            publish(false)
            return true
        }

        if (c.seekSerial != lastSeekSerial) {
            lastSeekSerial = c.seekSerial
            readHead = c.seekPosition
            filter1 = readHead
            filter2 = readHead
        }

        if (c.mode != lastMode) {
            when (c.mode) {
                Mode.SCRUBBING -> {
                    filter1 = readHead; filter2 = readHead; framesSinceHandUpdate = 0.0
                }
                Mode.PLAYING -> if (lastMode == Mode.PAUSED) velocity = 1.0
                Mode.PAUSED -> {}
            }
            lastMode = c.mode
        }

        if (c.handSerial != lastHandSerial) {
            lastHandSerial = c.handSerial
            framesSinceHandUpdate = 0.0
        }

        if (c.mode == Mode.PAUSED && masterGain < 0.0001f) {
            masterGain = 0f
            velocity = 0.0
            java.util.Arrays.fill(out, 0f)
            decayLevels(frameCount)
            publish(false)
            return true
        }

        val total = set.frames.toDouble()
        val trackCount = set.tracks.size
        val metered = min(trackCount, MAX_METERED_TRACKS)
        var ended = false

        for (i in 0 until frameCount) {
            var masterTarget = 1f
            when (c.mode) {
                Mode.SCRUBBING -> {
                    val extrapolation = min(framesSinceHandUpdate, maxExtrapolation)
                    val target = c.handPosition + c.handRate * extrapolation
                    framesSinceHandUpdate += 1
                    filter1 += (target - filter1) * scrubK
                    filter2 += (filter1 - filter2) * scrubK
                    val next = min(max(filter2, 0.0), total)
                    velocity = next - readHead
                    readHead = next
                }
                Mode.PLAYING -> {
                    velocity += (1 - velocity) * spinK
                    readHead += velocity
                    if (readHead >= total) {
                        if (c.loop) {
                            readHead -= total
                        } else {
                            readHead = total
                            ended = true
                            masterTarget = 0f
                        }
                    }
                    if (readHead < 0) readHead = 0.0
                }
                Mode.PAUSED -> {
                    masterTarget = 0f
                    readHead = min(max(readHead + velocity, 0.0), total)
                }
            }

            masterGain += (masterTarget - masterGain) * fadeK

            var left = 0f
            var right = 0f
            for (t in 0 until trackCount) {
                val gain = set.gains[t] + (set.targetGains[t] - set.gains[t]) * fadeK
                set.gains[t] = gain
                if (gain < 0.0001f) {
                    if (t < metered) {
                        trackEnvelope[t] -= trackEnvelope[t] * releaseK
                        if (c.trackBands) releaseTrackBands(t, releaseK)
                    }
                    continue
                }
                val track = set.tracks[t]
                val l = sample(track.left, track.frames, readHead) * gain
                val r = if (track.right === track.left) l else sample(track.right, track.frames, readHead) * gain
                left += l
                right += r
                if (t < metered) {
                    val mono = (l + r) * 0.5f * masterGain
                    val magnitude = abs(mono)
                    val env = trackEnvelope[t]
                    trackEnvelope[t] = env + (magnitude - env) * (if (magnitude > env) attackK else releaseK)
                    if (c.trackBands) meterTrack(t, mono, attackK, releaseK)
                }
            }

            out[i * 2] = left * masterGain
            out[i * 2 + 1] = right * masterGain
            meter((left + right) * 0.5f * masterGain, attackK, releaseK)
        }

        publish(ended)
        return false
    }

    /** Shares the playhead and meters with the main thread, skipping if it's busy */
    private fun publish(ended: Boolean) {
        if (!lock.tryLock()) return
        try {
            publishedPosition = readHead
            System.arraycopy(bandEnvelope, 0, publishedLevels, 0, BAND_COUNT)
            val tracks = min(renderTrackSet?.tracks?.size ?: 0, MAX_METERED_TRACKS)
            System.arraycopy(trackEnvelope, 0, publishedTrackLevels, 0, tracks)
            System.arraycopy(trackBandEnvelope, 0, publishedTrackBands, 0, tracks * BAND_COUNT)
            publishedTrackCount = tracks
            if (ended && controls.mode == Mode.PLAYING) {
                publishedEnded = true
                controls.mode = Mode.PAUSED
            }
        } finally {
            lock.unlock()
        }
    }
}
