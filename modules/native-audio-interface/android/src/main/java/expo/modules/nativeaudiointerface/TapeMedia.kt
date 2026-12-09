package expo.modules.nativeaudiointerface

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.support.v4.media.MediaMetadataCompat
import android.support.v4.media.session.MediaSessionCompat
import android.support.v4.media.session.PlaybackStateCompat
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import java.io.File
import java.net.URL
import kotlin.concurrent.thread

/**
 * The Android side of the lock screen controls: a media session (lock
 * screen, notification shade media player, headphone and Bluetooth buttons)
 * plus the media notification and the foreground service that keeps the
 * app playing with the screen off. The iOS equivalent is the
 * MPNowPlayingInfoCenter / MPRemoteCommandCenter code in
 * NativeAudioInterfaceModule.swift.
 *
 * Every button is passed to JavaScript as an "onRemoteCommand" event, which
 * runs the same code as the app's own buttons. Audio focus loss (a call,
 * another app playing) and unplugging headphones arrive as "pause".
 */
object TapeMedia {
    private const val TAG = "TapeMedia"
    const val CHANNEL_ID = "tapework_playback"
    const val NOTIFICATION_ID = 0x7A9E
    const val ACTION_COMMAND = "expo.modules.nativeaudiointerface.COMMAND"
    const val EXTRA_COMMAND = "command"

    /** Set by the module: sends a command to JavaScript */
    @Volatile var onCommand: ((String, Double?) -> Unit)? = null

    private val main = Handler(Looper.getMainLooper())
    private var context: Context? = null
    private var session: MediaSessionCompat? = null
    private var audioManager: AudioManager? = null
    private var focusRequest: AudioFocusRequest? = null
    private var hasFocus = false
    private var resumeOnFocusGain = false
    private var noisyRegistered = false

    // What's showing (main thread only)
    private var title = ""
    private var artist = ""
    private var artUri: String? = null
    private var art: Bitmap? = null
    private var durationMs = 0L
    private var positionMs = 0L
    private var playing = false
    private var active = false
    private var token = 0

    var serviceRunning = false

    fun init(ctx: Context) = main.post {
        if (context != null) return@post
        val app = ctx.applicationContext
        context = app
        audioManager = app.getSystemService(Context.AUDIO_SERVICE) as AudioManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = app.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            val channel = NotificationChannel(CHANNEL_ID, "Playback", NotificationManager.IMPORTANCE_LOW).apply {
                description = "What's playing, with play and pause"
                setShowBadge(false)
            }
            nm.createNotificationChannel(channel)
        }
        session = MediaSessionCompat(app, "Tapework").apply {
            setCallback(object : MediaSessionCompat.Callback() {
                override fun onPlay() = send("play")
                override fun onPause() = send("pause")
                override fun onStop() = send("pause")
                override fun onSkipToNext() = send("next")
                override fun onSkipToPrevious() = send("previous")
                override fun onSeekTo(pos: Long) = send("seek", pos / 1000.0)
            })
            launchIntent(app)?.let { setSessionActivity(it) }
        }
    }

    fun send(command: String, position: Double? = null) {
        onCommand?.invoke(command, position)
    }

    // MARK: Now playing

    fun setNowPlaying(title: String, artist: String, artworkUri: String, duration: Double, elapsed: Double, isPlaying: Boolean) = main.post {
        token += 1
        this.title = title
        this.artist = artist
        durationMs = (maxOf(duration, 0.0) * 1000).toLong()
        positionMs = (maxOf(elapsed, 0.0) * 1000).toLong()
        playing = isPlaying
        active = true
        // Keep the previous art if it's the same picture
        if (artworkUri != artUri || art == null) {
            art = null
            artUri = artworkUri
            loadArt(artworkUri, token)
        }
        refresh(metadata = true)
    }

    fun updateNowPlaying(elapsed: Double, isPlaying: Boolean) = main.post {
        if (!active) return@post
        positionMs = (maxOf(elapsed, 0.0) * 1000).toLong()
        playing = isPlaying
        refresh(metadata = false)
    }

    fun clearNowPlaying() = main.post {
        token += 1
        active = false
        playing = false
        art = null
        artUri = null
        session?.isActive = false
        setNoisyReceiver(false)
        abandonFocus()
        val ctx = context ?: return@post
        ctx.stopService(Intent(ctx, TapePlaybackService::class.java))
        (ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).cancel(NOTIFICATION_ID)
    }

    private fun loadArt(uri: String, forToken: Int) {
        if (uri.isEmpty()) return
        thread(name = "TapeMediaArt") {
            val bitmap = try {
                when {
                    uri.startsWith("http") -> URL(uri).openStream().use { BitmapFactory.decodeStream(it) }
                    uri.startsWith("file:") -> BitmapFactory.decodeFile(android.net.Uri.parse(uri).path)
                    else -> BitmapFactory.decodeFile(File(uri).path)
                }
            } catch (e: Exception) {
                Log.w(TAG, "Could not load artwork", e)
                null
            } ?: return@thread
            main.post {
                if (forToken != token) return@post
                art = bitmap
                refresh(metadata = true)
            }
        }
    }

    private fun refresh(metadata: Boolean) {
        val s = session ?: return
        val ctx = context ?: return
        if (metadata) {
            s.setMetadata(
                MediaMetadataCompat.Builder()
                    .putString(MediaMetadataCompat.METADATA_KEY_TITLE, title)
                    .putString(MediaMetadataCompat.METADATA_KEY_ARTIST, artist)
                    .putLong(MediaMetadataCompat.METADATA_KEY_DURATION, durationMs)
                    .apply { art?.let { putBitmap(MediaMetadataCompat.METADATA_KEY_ALBUM_ART, it) } }
                    .build()
            )
        }
        s.setPlaybackState(
            PlaybackStateCompat.Builder()
                .setActions(
                    PlaybackStateCompat.ACTION_PLAY or PlaybackStateCompat.ACTION_PAUSE or
                        PlaybackStateCompat.ACTION_PLAY_PAUSE or PlaybackStateCompat.ACTION_SKIP_TO_NEXT or
                        PlaybackStateCompat.ACTION_SKIP_TO_PREVIOUS or PlaybackStateCompat.ACTION_SEEK_TO or
                        PlaybackStateCompat.ACTION_STOP
                )
                .setState(
                    if (playing) PlaybackStateCompat.STATE_PLAYING else PlaybackStateCompat.STATE_PAUSED,
                    positionMs,
                    if (playing) 1f else 0f
                )
                .build()
        )
        s.isActive = true

        if (playing) {
            requestFocus()
            setNoisyReceiver(true)
            // Keeps the app alive (and the music going) with the screen off
            try {
                ContextCompat.startForegroundService(ctx, Intent(ctx, TapePlaybackService::class.java))
            } catch (e: Exception) {
                // Android can refuse from the background; the notification still updates
                Log.w(TAG, "Could not start playback service", e)
                notifyNow(ctx)
            }
        } else {
            setNoisyReceiver(false)
            if (serviceRunning) {
                TapePlaybackService.instance?.goBackground()
            }
            notifyNow(ctx)
        }
    }

    private fun notifyNow(ctx: Context) {
        try {
            (ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager)
                .notify(NOTIFICATION_ID, buildNotification(ctx))
        } catch (e: Exception) {
            // Notifications turned off for the app
            Log.w(TAG, "Could not show notification", e)
        }
    }

    // MARK: Notification

    private fun launchIntent(ctx: Context): PendingIntent? {
        val intent = ctx.packageManager.getLaunchIntentForPackage(ctx.packageName) ?: return null
        intent.flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_NEW_TASK
        return PendingIntent.getActivity(ctx, 0, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }

    private fun commandIntent(ctx: Context, command: String, code: Int): PendingIntent {
        val intent = Intent(ctx, TapeMediaActionReceiver::class.java)
            .setAction(ACTION_COMMAND)
            .putExtra(EXTRA_COMMAND, command)
        return PendingIntent.getBroadcast(ctx, code, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }

    fun buildNotification(ctx: Context): Notification {
        val builder = NotificationCompat.Builder(ctx, CHANNEL_ID)
            .setSmallIcon(R.drawable.tapework_notification)
            .setContentTitle(title)
            .setContentText(artist)
            .setLargeIcon(art)
            .setContentIntent(launchIntent(ctx))
            .setDeleteIntent(commandIntent(ctx, "pause", 4))
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .setOngoing(playing)
            .addAction(android.R.drawable.ic_media_previous, "Previous", commandIntent(ctx, "previous", 1))
            .addAction(
                if (playing) android.R.drawable.ic_media_pause else android.R.drawable.ic_media_play,
                if (playing) "Pause" else "Play",
                commandIntent(ctx, if (playing) "pause" else "play", 2)
            )
            .addAction(android.R.drawable.ic_media_next, "Next", commandIntent(ctx, "next", 3))
        session?.let {
            builder.setStyle(
                androidx.media.app.NotificationCompat.MediaStyle()
                    .setMediaSession(it.sessionToken)
                    .setShowActionsInCompactView(0, 1, 2)
            )
        }
        return builder.build()
    }

    // MARK: Audio focus and headphones

    private val focusListener = AudioManager.OnAudioFocusChangeListener { change ->
        when (change) {
            AudioManager.AUDIOFOCUS_LOSS -> {
                hasFocus = false
                resumeOnFocusGain = false
                if (playing) send("pause")
            }
            AudioManager.AUDIOFOCUS_LOSS_TRANSIENT -> {
                // A call or a voice prompt: pause, and carry on after it
                resumeOnFocusGain = playing
                if (playing) send("pause")
            }
            AudioManager.AUDIOFOCUS_GAIN -> {
                hasFocus = true
                if (resumeOnFocusGain) send("play")
                resumeOnFocusGain = false
            }
            // Ducking under a notification sound is done by Android itself
        }
    }

    private fun requestFocus() {
        if (hasFocus) return
        val am = audioManager ?: return
        val result = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val request = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                .setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                        .build()
                )
                .setOnAudioFocusChangeListener(focusListener, main)
                .build()
            focusRequest = request
            am.requestAudioFocus(request)
        } else {
            @Suppress("DEPRECATION")
            am.requestAudioFocus(focusListener, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN)
        }
        hasFocus = result == AudioManager.AUDIOFOCUS_REQUEST_GRANTED
    }

    private fun abandonFocus() {
        val am = audioManager ?: return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            focusRequest?.let { am.abandonAudioFocusRequest(it) }
        } else {
            @Suppress("DEPRECATION")
            am.abandonAudioFocus(focusListener)
        }
        hasFocus = false
        resumeOnFocusGain = false
    }

    private val noisyReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            // Headphones unplugged or Bluetooth disconnected: don't blast the speaker
            if (intent?.action == AudioManager.ACTION_AUDIO_BECOMING_NOISY) send("pause")
        }
    }

    private fun setNoisyReceiver(on: Boolean) {
        val ctx = context ?: return
        if (on == noisyRegistered) return
        if (on) {
            ContextCompat.registerReceiver(
                ctx, noisyReceiver, IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY),
                ContextCompat.RECEIVER_NOT_EXPORTED
            )
        } else {
            try { ctx.unregisterReceiver(noisyReceiver) } catch (_: Exception) {}
        }
        noisyRegistered = on
    }
}

/** The notification's buttons */
class TapeMediaActionReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context?, intent: Intent?) {
        val command = intent?.getStringExtra(TapeMedia.EXTRA_COMMAND) ?: return
        TapeMedia.send(command)
    }
}
