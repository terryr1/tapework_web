package expo.modules.nativeaudiointerface

import android.media.AudioFormat
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.util.Log
import java.nio.ByteOrder
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Decodes an audio file (m4a/AAC, mp3, wav...) to 16-bit PCM at the engine's
 * sample rate, once at load time, so the render loop never decodes or
 * converts. 16-bit halves the memory of float: 9 one-minute layers fit in
 * about 50 MB.
 */
object AudioDecoder {
    private const val TAG = "TapeAudioDecoder"
    private const val TIMEOUT_US = 10_000L

    /** Growable array of interleaved samples */
    private class Samples {
        var data = ShortArray(1 shl 16)
        var size = 0
        fun ensure(extra: Int) {
            if (size + extra <= data.size) return
            var n = data.size
            while (n < size + extra) n *= 2
            data = data.copyOf(n)
        }
    }

    fun decode(path: String, targetRate: Int): TapeEngine.Track? {
        val extractor = MediaExtractor()
        var codec: MediaCodec? = null
        try {
            extractor.setDataSource(path)
            var trackIndex = -1
            var format: MediaFormat? = null
            for (i in 0 until extractor.trackCount) {
                val f = extractor.getTrackFormat(i)
                if (f.getString(MediaFormat.KEY_MIME)?.startsWith("audio/") == true) {
                    trackIndex = i; format = f; break
                }
            }
            if (trackIndex < 0 || format == null) {
                Log.e(TAG, "No audio track in $path")
                return null
            }
            extractor.selectTrack(trackIndex)
            val mime = format.getString(MediaFormat.KEY_MIME)!!
            var rate = format.getInteger(MediaFormat.KEY_SAMPLE_RATE)
            var channels = format.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
            var encoding = AudioFormat.ENCODING_PCM_16BIT

            codec = MediaCodec.createDecoderByType(mime)
            codec.configure(format, null, null, 0)
            codec.start()

            val samples = Samples()
            val info = MediaCodec.BufferInfo()
            var inputDone = false
            var outputDone = false
            while (!outputDone) {
                if (!inputDone) {
                    val inIndex = codec.dequeueInputBuffer(TIMEOUT_US)
                    if (inIndex >= 0) {
                        val buf = codec.getInputBuffer(inIndex)!!
                        val size = extractor.readSampleData(buf, 0)
                        if (size < 0) {
                            codec.queueInputBuffer(inIndex, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                            inputDone = true
                        } else {
                            codec.queueInputBuffer(inIndex, 0, size, extractor.sampleTime, 0)
                            extractor.advance()
                        }
                    }
                }
                val outIndex = codec.dequeueOutputBuffer(info, TIMEOUT_US)
                when {
                    outIndex == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> {
                        val f = codec.outputFormat
                        rate = f.getInteger(MediaFormat.KEY_SAMPLE_RATE)
                        channels = f.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
                        if (f.containsKey(MediaFormat.KEY_PCM_ENCODING)) {
                            encoding = f.getInteger(MediaFormat.KEY_PCM_ENCODING)
                        }
                    }
                    outIndex >= 0 -> {
                        if (info.size > 0) {
                            val buf = codec.getOutputBuffer(outIndex)!!
                            buf.position(info.offset)
                            buf.limit(info.offset + info.size)
                            buf.order(ByteOrder.nativeOrder())
                            if (encoding == AudioFormat.ENCODING_PCM_FLOAT) {
                                val fb = buf.asFloatBuffer()
                                val n = fb.remaining()
                                samples.ensure(n)
                                for (k in 0 until n) {
                                    val v = (fb.get() * 32767f).roundToInt()
                                    samples.data[samples.size++] = v.coerceIn(-32768, 32767).toShort()
                                }
                            } else {
                                val sb = buf.asShortBuffer()
                                val n = sb.remaining()
                                samples.ensure(n)
                                sb.get(samples.data, samples.size, n)
                                samples.size += n
                            }
                        }
                        codec.releaseOutputBuffer(outIndex, false)
                        if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) outputDone = true
                    }
                }
            }

            channels = max(channels, 1)
            val frames = samples.size / channels
            val left = ShortArray(frames)
            val right: ShortArray
            if (channels == 1) {
                System.arraycopy(samples.data, 0, left, 0, frames)
                right = left
            } else {
                right = ShortArray(frames)
                for (f in 0 until frames) {
                    left[f] = samples.data[f * channels]
                    right[f] = samples.data[f * channels + 1]
                }
            }
            if (rate == targetRate) return TapeEngine.Track(left, right)
            val l = resample(left, rate, targetRate)
            val r = if (right === left) l else resample(right, rate, targetRate)
            return TapeEngine.Track(l, r)
        } catch (e: Exception) {
            Log.e(TAG, "Could not decode $path", e)
            return null
        } finally {
            try { codec?.stop() } catch (_: Exception) {}
            try { codec?.release() } catch (_: Exception) {}
            extractor.release()
        }
    }

    /** Cubic (Catmull-Rom) resampling, the same interpolation the engine plays with */
    private fun resample(input: ShortArray, fromRate: Int, toRate: Int): ShortArray {
        val count = input.size
        if (count == 0) return input
        val outCount = (count.toLong() * toRate / fromRate).toInt()
        val out = ShortArray(outCount)
        val step = fromRate.toDouble() / toRate
        fun at(k: Int): Float = if (k in 0 until count) input[k].toFloat() else 0f
        for (o in 0 until outCount) {
            val pos = o * step
            val base = floor(pos)
            val i = base.toInt()
            val t = (pos - base).toFloat()
            val y0 = at(i - 1); val y1 = at(i); val y2 = at(i + 1); val y3 = at(i + 2)
            val c1 = 0.5f * (y2 - y0)
            val c2 = y0 - 2.5f * y1 + 2 * y2 - 0.5f * y3
            val c3 = 0.5f * (y3 - y0) + 1.5f * (y1 - y2)
            val v = ((c3 * t + c2) * t + c1) * t + y1
            out[o] = min(max(v, -32768f), 32767f).roundToInt().toShort()
        }
        return out
    }
}
