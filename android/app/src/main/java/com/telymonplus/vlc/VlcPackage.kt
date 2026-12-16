package com.telymonplus.vlc

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.common.MapBuilder
import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.ViewManager
import com.facebook.react.uimanager.annotations.ReactProp

class VlcPlayerManager : SimpleViewManager<VlcPlayerView>() {
    override fun getName() = "TPVlcPlayer"

    override fun createViewInstance(ctx: ThemedReactContext) = VlcPlayerView(ctx)

    @ReactProp(name = "url")
    fun setUrl(view: VlcPlayerView, url: String?) {
        if (view.url != url) {
            view.url = url
            view.markDirty()
        }
    }

    @ReactProp(name = "headers")
    fun setHeaders(view: VlcPlayerView, headers: ReadableMap?) {
        val map = headers?.toHashMap()?.mapValues { it.value.toString() } ?: emptyMap()
        if (view.headers != map) {
            view.headers = map
            view.markDirty()
        }
    }

    @ReactProp(name = "hardware", defaultBoolean = true)
    fun setHardware(view: VlcPlayerView, hardware: Boolean) {
        if (view.hardware != hardware) {
            view.hardware = hardware
            view.markDirty()
        }
    }

    @ReactProp(name = "paused")
    fun setPaused(view: VlcPlayerView, paused: Boolean) {
        view.paused = paused
    }

    @ReactProp(name = "fit")
    fun setFit(view: VlcPlayerView, fit: String?) {
        view.fit = fit ?: "contain"
    }

    override fun onAfterUpdateTransaction(view: VlcPlayerView) {
        super.onAfterUpdateTransaction(view)
        view.commit()
    }

    override fun getExportedCustomDirectEventTypeConstants(): Map<String, Any> =
        MapBuilder.of(
            "topVlcLoad", MapBuilder.of("registrationName", "onVlcLoad"),
            "topVlcBuffering", MapBuilder.of("registrationName", "onVlcBuffering"),
            "topVlcError", MapBuilder.of("registrationName", "onVlcError"),
        )
}

class VlcPackage : ReactPackage {
    override fun createNativeModules(ctx: ReactApplicationContext): List<NativeModule> = emptyList()
    override fun createViewManagers(ctx: ReactApplicationContext): List<ViewManager<*, *>> = listOf(VlcPlayerManager())
}
