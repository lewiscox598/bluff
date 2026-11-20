// NOT YET COMPILED (task P4-15): it needs the Android SDK, which waits for Lewis's yes to Google's licence.
// Written from the Android documentation for AudioPlaybackCaptureConfiguration, MediaProjection and foreground
// service type mediaProjection; expect fixes at the first ./gradlew assembleDebug. The tested part is
// capture-core (CaptureSession, Downsampler), which this only feeds.
//
// The flow:
// - The app asks MediaProjectionManager.createScreenCaptureIntent() and the person accepts the system's dialog,
//   every session (Android 14 and later allow each consent's projection to be used once).
// - The app starts this service with the result, and the service goes to the foreground with type
//   mediaProjection and its notification before getMediaProjection(), as Android requires.
// - An AudioRecord built with AudioPlaybackCaptureConfiguration (media, game and unknown usages) reads 16-bit
//   PCM at 48 kHz mono into a fixed buffer, and CaptureSession resamples and streams it. Nothing goes to disk.
// - It stops on the notification's Stop, the app's Stop, the projection ending (the screen locking on
//   Android 15 QPR1 and later, or the person ending it) or the API closing the connection.
// Apps can refuse playback capture (android:allowAudioPlaybackCapture="false" or an allowed-capture policy).
// YouTube may: then this hears nothing from it, and the device checklist records that.
package com.lewiscox.bluff.capture

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioPlaybackCaptureConfiguration
import android.media.AudioRecord
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.IBinder
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import okio.ByteString
import okio.ByteString.Companion.toByteString

class PlaybackCaptureService : Service() {
    companion object {
        const val EXTRA_RESULT_CODE = "resultCode"
        const val EXTRA_RESULT_DATA = "resultData"
        const val EXTRA_TOKEN = "token" // the access token for this start only; never logged or stored
        const val ACTION_STOP = "com.lewiscox.bluff.capture.STOP"
        const val API_URL = "wss://bluff-api-3e5ed6.azurewebsites.net" // as mobile/src/auth-config.ts
        private const val CHANNEL = "bluff-capture"
        private const val NOTIFICATION_ID = 7101
        private const val RATE = 48_000
        var onStatus: ((String) -> Unit)? = null
        var onFlags: ((String) -> Unit)? = null
    }

    private var projection: MediaProjection? = null
    private var record: AudioRecord? = null
    private var reader: Thread? = null
    private var session: CaptureSession? = null
    @Volatile private var running = false

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) { stopCapture("stopped"); return START_NOT_STICKY }
        val code = intent?.getIntExtra(EXTRA_RESULT_CODE, 0) ?: 0
        val data: Intent? = if (Build.VERSION.SDK_INT >= 33) intent?.getParcelableExtra(EXTRA_RESULT_DATA, Intent::class.java) else @Suppress("DEPRECATION") intent?.getParcelableExtra(EXTRA_RESULT_DATA)
        val token = intent?.getStringExtra(EXTRA_TOKEN)
        if (data == null || token.isNullOrEmpty()) { stopSelf(); return START_NOT_STICKY }

        startForeground(NOTIFICATION_ID, notification(), ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION)
        val manager = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
        val projection = manager.getMediaProjection(code, data) ?: run { stopCapture("bad-audio"); return START_NOT_STICKY }
        this.projection = projection
        projection.registerCallback(object : MediaProjection.Callback() {
            override fun onStop() = stopCapture("stopped")
        }, null)

        val socket = OkHttpCaptureSocket(API_URL)
        session = CaptureSession(socket, token, { System.currentTimeMillis() }, object : CaptureSession.Events {
            override fun flags(message: String) { onFlags?.invoke(message) }
            override fun ended(status: String) { onStatus?.invoke(status); if (status != "stopped") stopCapture(status) }
        })
        session?.start()
        startRecord(projection)
        onStatus?.invoke("listening")
        return START_NOT_STICKY
    }

    private fun startRecord(projection: MediaProjection) {
        val config = AudioPlaybackCaptureConfiguration.Builder(projection)
            .addMatchingUsage(AudioAttributes.USAGE_MEDIA)
            .addMatchingUsage(AudioAttributes.USAGE_GAME)
            .addMatchingUsage(AudioAttributes.USAGE_UNKNOWN)
            .build()
        val format = AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_16BIT).setSampleRate(RATE).setChannelMask(AudioFormat.CHANNEL_IN_MONO).build()
        val size = maxOf(AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT), RATE / 10 * 2)
        // RECORD_AUDIO is the app's existing microphone permission, already granted before capture is offered.
        @Suppress("MissingPermission")
        val record = AudioRecord.Builder().setAudioFormat(format).setBufferSizeInBytes(size * 2).setAudioPlaybackCaptureConfig(config).build()
        this.record = record
        running = true
        record.startRecording()
        reader = Thread {
            val buffer = ByteArray(size) // the only audio buffer: reused, in memory
            while (running) {
                val n = record.read(buffer, 0, buffer.size)
                if (n > 0) session?.pushPcm16(buffer, n, 1, RATE)
                else if (n < 0) { stopCapture("bad-audio"); break }
            }
        }.apply { name = "bluff-capture"; start() }
    }

    private fun stopCapture(status: String) {
        if (!running && projection == null) return
        running = false
        reader = null
        record?.run { try { stop() } catch (_: IllegalStateException) {}; release() }
        record = null
        session?.stop()
        session = null
        projection?.stop()
        projection = null
        onStatus?.invoke(status)
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    override fun onDestroy() { stopCapture("stopped"); super.onDestroy() }

    private fun notification(): Notification {
        val manager = getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(NotificationChannel(CHANNEL, "Listening", NotificationManager.IMPORTANCE_LOW))
        val stop = PendingIntent.getService(this, 0, Intent(this, PlaybackCaptureService::class.java).setAction(ACTION_STOP), PendingIntent.FLAG_IMMUTABLE)
        return Notification.Builder(this, CHANNEL)
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setContentTitle("Bluff is listening to your phone's sound")
            .setContentText("Notes appear in Bluff. Tap Stop to end.")
            .setOngoing(true)
            .addAction(Notification.Action.Builder(null, "Stop", stop).build())
            .build()
    }
}

// OkHttp's WebSocket (already in every React Native app) as CaptureSession's socket. wss only.
class OkHttpCaptureSocket(private val url: String) : CaptureSession.Socket {
    private var socket: WebSocket? = null
    private val client = OkHttpClient()

    override fun open(listener: CaptureSession.Listener) {
        require(url.startsWith("wss://"))
        socket = client.newWebSocket(Request.Builder().url(url).build(), object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) = listener.opened()
            override fun onMessage(webSocket: WebSocket, text: String) = listener.text(text)
            override fun onMessage(webSocket: WebSocket, bytes: ByteString) {}
            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) = listener.closed(code, reason)
            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) = listener.closed(1006, "")
        })
    }

    override fun sendText(text: String) { socket?.send(text) }
    override fun sendBytes(bytes: ByteArray) { socket?.send(bytes.toByteString()) }
    override fun close(code: Int) { socket?.close(code, null); client.dispatcher.executorService.shutdown() }
}
