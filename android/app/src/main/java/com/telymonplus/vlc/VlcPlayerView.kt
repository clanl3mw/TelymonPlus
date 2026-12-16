package com.telymonplus.vlc

import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.widget.FrameLayout
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactContext
import com.facebook.react.bridge.WritableMap
import com.facebook.react.uimanager.UIManagerHelper
import com.facebook.react.uimanager.events.Event
import org.videolan.libvlc.LibVLC
import org.videolan.libvlc.Media
import org.videolan.libvlc.MediaPlayer
import org.videolan.libvlc.util.VLCVideoLayout

/**
 * Fallback player built on libVLC: decodes in software whatever the device's own
 * decoders refuse (MPEG-2 video, MP2/AC3 audio, odd satellite transport streams...).
 */
class VlcPlayerView(private val reactContext: ReactContext) : FrameLayout(reactContext) {

    private val layout = VLCVideoLayout(reactContext)
    private val main = Handler(Looper.getMainLooper())
    private var libVlc: LibVLC? = null
    private var player: MediaPlayer? = null
    private var attached = false
    private var loaded = false

    var url: String? = null
    var headers: Map<String, String> = emptyMap()
    var hardware = true
    var paused = false
        set(value) {
            field = value
            player?.let { if (value) it.pause() else if (!it.isPlaying) it.play() }
        }
    var fit = "contain"
        set(value) {
            field = value
            player?.videoScale = scaleOf(value)
        }

    /** Prop changes that need a new media are applied once, after the batch of props. */
    private var dirty = false

    init {
        keepScreenOn = true
        addView(layout, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
    }

    fun markDirty() {
        dirty = true
    }

    fun commit() {
        if (!dirty) return
        dirty = false
        if (attached) start()
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        attached = true
        start()
    }

    override fun onDetachedFromWindow() {
        attached = false
        release()
        super.onDetachedFromWindow()
    }

    // React Native lays out its own views only: children that VLC adds later
    // (its SurfaceView) need an explicit measure + layout pass.
    private val relayout = Runnable {
        measure(
            MeasureSpec.makeMeasureSpec(width, MeasureSpec.EXACTLY),
            MeasureSpec.makeMeasureSpec(height, MeasureSpec.EXACTLY),
        )
        layout(left, top, right, bottom)
    }

    override fun requestLayout() {
        super.requestLayout()
        post(relayout)
    }

    private fun scaleOf(f: String) = when (f) {
        "cover" -> MediaPlayer.ScaleType.SURFACE_FIT_SCREEN
        "stretch" -> MediaPlayer.ScaleType.SURFACE_FILL
        else -> MediaPlayer.ScaleType.SURFACE_BEST_FIT
    }

    private fun start() {
        release()
        val u = url ?: return
        loaded = false
        val vlc = LibVLC(
            reactContext,
            arrayListOf(
                "--network-caching=2000",
                "--live-caching=2000",
                "--http-reconnect",
                "--deinterlace=-1",
                "--deinterlace-mode=blend",
                "--audio-time-stretch",
                "--no-sub-autodetect-file",
                "--no-stats",
            ),
        )
        val mp = MediaPlayer(vlc)
        val media = Media(vlc, Uri.parse(u))
        media.setHWDecoderEnabled(hardware, false)
        headers.forEach { (k, v) ->
            when (k.lowercase()) {
                "user-agent" -> media.addOption(":http-user-agent=$v")
                "referer", "referrer" -> media.addOption(":http-referrer=$v")
            }
        }
        mp.media = media
        media.release()
        mp.attachViews(layout, null, false, false)
        mp.videoScale = scaleOf(fit)
        mp.setEventListener { e -> main.post { onPlayerEvent(e) } }
        libVlc = vlc
        player = mp
        emit("topVlcBuffering", Arguments.createMap().apply { putBoolean("isBuffering", true) })
        if (!paused) mp.play()
    }

    private fun onPlayerEvent(e: MediaPlayer.Event) {
        val mp = player ?: return
        when (e.type) {
            MediaPlayer.Event.Buffering -> if (loaded) {
                emit("topVlcBuffering", Arguments.createMap().apply { putBoolean("isBuffering", e.buffering < 100f) })
            }
            MediaPlayer.Event.Vout -> if (e.voutCount > 0 && !loaded) {
                loaded = true
                val track = mp.currentVideoTrack
                emit("topVlcLoad", Arguments.createMap().apply {
                    putInt("width", track?.width ?: 0)
                    putInt("height", track?.height ?: 0)
                })
                emit("topVlcBuffering", Arguments.createMap().apply { putBoolean("isBuffering", false) })
            }
            MediaPlayer.Event.Playing -> if (loaded) {
                emit("topVlcBuffering", Arguments.createMap().apply { putBoolean("isBuffering", false) })
            }
            MediaPlayer.Event.EncounteredError ->
                emit("topVlcError", Arguments.createMap().apply { putString("message", "VLC: error al abrir o decodificar") })
            // A live channel never ends: the connection was cut
            MediaPlayer.Event.EndReached ->
                emit("topVlcError", Arguments.createMap().apply {
                    putString("message", if (loaded) "VLC: la emisión se ha cortado" else "VLC: el servidor no envió vídeo")
                })
        }
    }

    private fun release() {
        main.removeCallbacksAndMessages(null)
        player?.let {
            it.setEventListener(null)
            it.stop()
            it.detachViews()
            it.release()
        }
        player = null
        libVlc?.release()
        libVlc = null
    }

    private fun emit(name: String, data: WritableMap) {
        val surfaceId = UIManagerHelper.getSurfaceId(this)
        UIManagerHelper.getEventDispatcherForReactTag(reactContext, id)
            ?.dispatchEvent(VlcEvent(surfaceId, id, name, data))
    }

    private class VlcEvent(surfaceId: Int, viewId: Int, private val name: String, private val data: WritableMap) :
        Event<VlcEvent>(surfaceId, viewId) {
        override fun getEventName() = name
        override fun getEventData() = data
        override fun canCoalesce() = false
    }
}
