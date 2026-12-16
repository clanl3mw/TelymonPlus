package com.telymonplus

import android.app.Application
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost
import com.facebook.react.modules.network.OkHttpClientFactory
import com.facebook.react.modules.network.OkHttpClientProvider
import com.telymonplus.epg.EpgPackage
import com.telymonplus.pairing.PairingPackage
import com.telymonplus.vlc.VlcPackage
import com.telymonplus.device.CrashLog
import com.telymonplus.device.DevicePackage

class MainApplication : Application(), ReactApplication {

  override val reactHost: ReactHost by lazy {
    getDefaultReactHost(
      context = applicationContext,
      packageList =
        PackageList(this).packages.apply {
          // Phone -> TV playlist pairing (QR + local web server)
          add(PairingPackage())
          // TV guide (XMLTV)
          add(EpgPackage())
          // Fallback player (libVLC) for streams the device decoders refuse
          add(VlcPackage())
          // Last crash report + clipboard
          add(DevicePackage())
        },
    )
  }

  override fun onCreate() {
    super.onCreate()
    // Save any crash so the app can show it next time
    CrashLog.install(this)
    // No HTTP disk cache: on some devices (Xiaomi TV Box S, Android 14) OkHttp
    // crashes in Cache.Entry.writeTo when it stores an https response, and an
    // IPTV playlist should always be fetched fresh anyway.
    // Direct connection, ignoring any system proxy: a stale proxy on a TV box
    // breaks Java apps while VLC (which ignores it) keeps working.
    OkHttpClientProvider.setOkHttpClientFactory(
      OkHttpClientFactory {
        OkHttpClientProvider.createClientBuilder().proxy(java.net.Proxy.NO_PROXY).build()
      }
    )
    loadReactNative(this)
  }
}
