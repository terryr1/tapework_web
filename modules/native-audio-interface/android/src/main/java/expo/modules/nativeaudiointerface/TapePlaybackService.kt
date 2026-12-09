package expo.modules.nativeaudiointerface

import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.ServiceCompat

/**
 * Foreground service shown as the media notification while music plays, so
 * Android keeps the app (and its audio) running with the screen off. When
 * paused it leaves the foreground: the notification stays, and can be swiped
 * away. Started and updated by TapeMedia.
 */
class TapePlaybackService : Service() {
    companion object {
        @Volatile var instance: TapePlaybackService? = null
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        instance = this
        TapeMedia.serviceRunning = true
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK else 0
        ServiceCompat.startForeground(this, TapeMedia.NOTIFICATION_ID, TapeMedia.buildNotification(this), type)
        return START_NOT_STICKY
    }

    /** Paused: stop being foreground but keep the notification */
    fun goBackground() {
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_DETACH)
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        // App swiped away from recents: stop the music with it
        TapeMedia.send("pause")
        TapeMedia.clearNowPlaying()
        stopSelf()
    }

    override fun onDestroy() {
        instance = null
        TapeMedia.serviceRunning = false
        super.onDestroy()
    }
}
