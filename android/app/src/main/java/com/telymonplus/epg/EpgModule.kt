package com.telymonplus.epg

import android.util.Xml
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.WritableArray
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.SocketTimeoutException
import java.net.URL
import java.net.UnknownHostException
import java.util.concurrent.Executors

/**
 * JS bridge for the TV guide. Downloads and parses the XMLTV off the JS thread,
 * keeps the active playlist's guide in memory and a copy on disk.
 */
class EpgModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {

    override fun getName() = "TelymonEpg"

    private val worker = Executors.newSingleThreadExecutor()

    @Volatile private var currentId: String? = null
    @Volatile private var current: EpgData? = null

    private fun file(playlistId: String): File {
        val dir = File(ctx.filesDir, "epg")
        dir.mkdirs()
        return File(dir, playlistId.replace(Regex("[^A-Za-z0-9_-]"), "_") + ".json")
    }

    private fun summary(d: EpgData, stale: Boolean) = Arguments.createMap().apply {
        putDouble("fetchedAt", d.fetchedAt * 1000.0)
        putInt("channels", d.programmes.size)
        putInt("programmes", d.programmeCount)
        putBoolean("stale", stale)
    }

    /**
     * Makes [playlistId]'s guide the active one. Uses the copy on disk unless [force];
     * a copy older than [maxAgeMs] is still used but reported as stale so JS can refresh it.
     * [channels] holds [tvgId, tvgName, name] per playlist channel, to keep only those.
     */
    @ReactMethod
    fun load(playlistId: String, url: String, channels: ReadableArray, force: Boolean, maxAgeMs: Double, promise: Promise) {
        val refs = readRefs(channels)
        worker.execute {
            try {
                val now = System.currentTimeMillis() / 1000
                val f = file(playlistId)
                if (!force) {
                    val mem = if (currentId == playlistId) current else null
                    val cached = mem ?: if (f.exists()) runCatching { EpgData.fromJson(f.readText()) }.getOrNull() else null
                    if (cached != null) {
                        currentId = playlistId
                        current = cached
                        promise.resolve(summary(cached, (now - cached.fetchedAt) * 1000 > maxAgeMs))
                        return@execute
                    }
                }
                val wanted = HashSet<String>()
                for (r in refs) wanted += EpgKeys.forChannel(r[0], r[1], r[2])
                val data = download(url) { stream ->
                    XmltvParser.parse(stream, Xml.newPullParser(), wanted, now - 6 * 3600, now + 48 * 3600, now)
                }
                if (data.programmes.isEmpty()) {
                    promise.reject(
                        "EPG_EMPTY",
                        "La guía no tiene programas para los canales de esta lista",
                    )
                    return@execute
                }
                runCatching { f.writeText(data.toJson()) }
                currentId = playlistId
                current = data
                promise.resolve(summary(data, false))
            } catch (e: EpgError) {
                promise.reject("EPG_ERROR", e.message)
            } catch (e: Exception) {
                promise.reject("EPG_ERROR", friendly(e), e)
            }
        }
    }

    private class EpgError(message: String) : Exception(message)

    private fun friendly(e: Exception): String = when (e) {
        is UnknownHostException -> "No se pudo conectar con el servidor de la guía"
        is SocketTimeoutException -> "La guía tardó demasiado en descargarse"
        is IOException -> "No se pudo descargar la guía (${e.message ?: "error de red"})"
        is org.xmlpull.v1.XmlPullParserException -> "El enlace no contiene una guía XMLTV válida"
        else -> e.message ?: "No se pudo cargar la guía"
    }

    private fun <T> download(start: String, read: (java.io.InputStream) -> T): T {
        var url = URL(start.trim())
        // HttpURLConnection does not follow http <-> https redirects by itself
        repeat(6) {
            val c = url.openConnection() as HttpURLConnection
            c.connectTimeout = 20_000
            c.readTimeout = 60_000
            c.instanceFollowRedirects = false
            c.setRequestProperty("User-Agent", "TelymonPlus/1.2")
            c.setRequestProperty("Accept", "*/*")
            try {
                val code = c.responseCode
                if (code in 300..399) {
                    val loc = c.getHeaderField("Location") ?: throw EpgError("El servidor de la guía respondió $code")
                    url = URL(url, loc)
                    return@repeat
                }
                if (code !in 200..299) throw EpgError("El servidor de la guía respondió $code")
                return c.inputStream.use(read)
            } finally {
                c.disconnect()
            }
        }
        throw EpgError("Demasiadas redirecciones al descargar la guía")
    }

    private fun readRefs(arr: ReadableArray): List<Array<String?>> =
        List(arr.size()) { i ->
            val r = arr.getArray(i)
            Array(3) { j -> if (r == null || j >= r.size() || r.isNull(j)) null else r.getString(j) }
        }

    /**
     * Programmes per channel ([tvgId, tvgName, name] each), in the same order:
     * an array of [startMs, stopMs, title, desc, category], or null when the guide lacks it.
     */
    @ReactMethod
    fun programmes(channels: ReadableArray, promise: Promise) {
        val data = current
        val out: WritableArray = Arguments.createArray()
        val refs = readRefs(channels)
        for (r in refs) {
            val list = data?.programmesFor(r[0], r[1], r[2])
            if (list == null) {
                out.pushNull()
                continue
            }
            val arr = Arguments.createArray()
            for (p in list) {
                val row = Arguments.createArray()
                row.pushDouble(p.start * 1000.0)
                row.pushDouble(p.stop * 1000.0)
                row.pushString(p.title)
                if (p.desc != null) row.pushString(p.desc) else row.pushNull()
                if (p.category != null) row.pushString(p.category) else row.pushNull()
                arr.pushArray(row)
            }
            out.pushArray(arr)
        }
        promise.resolve(out)
    }

    /** Forgets a playlist's guide (playlist removed or guide link changed). */
    @ReactMethod
    fun clear(playlistId: String) {
        worker.execute {
            if (currentId == playlistId) {
                currentId = null
                current = null
            }
            file(playlistId).delete()
        }
    }

    override fun invalidate() {
        worker.shutdownNow()
        super.invalidate()
    }
}
