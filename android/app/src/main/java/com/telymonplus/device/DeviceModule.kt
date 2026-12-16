package com.telymonplus.device

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.os.Build
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager
import java.io.File
import java.io.PrintWriter
import java.io.StringWriter
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** Keeps the last crash on disk so the app can show it the next time it opens. */
object CrashLog {
    private fun file(ctx: Context) = File(ctx.filesDir, "last_crash.txt")

    fun install(ctx: Context) {
        val app = ctx.applicationContext
        val previous = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { thread, error ->
            try {
                val sw = StringWriter()
                error.printStackTrace(PrintWriter(sw))
                val stamp = SimpleDateFormat("dd/MM/yyyy HH:mm:ss", Locale.getDefault()).format(Date())
                val header = "Telymon+ · $stamp · ${Build.MANUFACTURER} ${Build.MODEL} · Android ${Build.VERSION.RELEASE} · hilo ${thread.name}\n"
                file(app).writeText(header + sw.toString().take(12000))
            } catch (_: Throwable) {
            }
            previous?.uncaughtException(thread, error)
        }
    }

    fun read(ctx: Context): String? = file(ctx).takeIf { it.exists() }?.readText()

    fun clear(ctx: Context) {
        file(ctx).delete()
    }
}

class DeviceModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
    override fun getName() = "TelymonDevice"

    private val clipboard get() = ctx.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager

    @ReactMethod
    fun getLastCrash(promise: Promise) = promise.resolve(CrashLog.read(ctx))

    @ReactMethod
    fun clearLastCrash() = CrashLog.clear(ctx)

    @ReactMethod
    fun copyText(text: String) {
        clipboard.setPrimaryClip(ClipData.newPlainText("Telymon+", text))
    }

    /** Plain text of the clipboard (formatting dropped), or "" */
    @ReactMethod
    fun readClipboard(promise: Promise) {
        try {
            val clip = clipboard.primaryClip
            val text = if (clip != null && clip.itemCount > 0) clip.getItemAt(0).coerceToText(ctx)?.toString() else null
            promise.resolve(text ?: "")
        } catch (e: Throwable) {
            promise.resolve("")
        }
    }
}

class DevicePackage : ReactPackage {
    override fun createNativeModules(ctx: ReactApplicationContext): List<NativeModule> = listOf(DeviceModule(ctx))
    override fun createViewManagers(ctx: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}
