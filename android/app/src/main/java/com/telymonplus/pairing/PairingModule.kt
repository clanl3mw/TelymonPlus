package com.telymonplus.pairing

import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

/**
 * JS bridge for [PairingServer]: start/stop it and answer each phone request.
 * Each request emits "TelymonPairingRequest" {id, name, url} and waits until JS calls respond().
 */
class PairingModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {

    private class Pending(val latch: CountDownLatch = CountDownLatch(1)) {
        @Volatile var result: PairingServer.Result? = null
    }

    private var server: PairingServer? = null
    private val pending = ConcurrentHashMap<Int, Pending>()
    private val ids = AtomicInteger(0)

    override fun getName() = "TelymonPairing"

    private val page: String by lazy {
        ctx.assets.open("pairing.html").bufferedReader(Charsets.UTF_8).use { it.readText() }
    }

    @ReactMethod
    fun start(promise: Promise) {
        try {
            val ip = PairingServer.lanAddress()
                ?: return promise.reject("NO_NETWORK", "La tele no está conectada a ninguna red WiFi o cable")
            val current = server
            val s = if (current != null && current.isAlive) current else startOnFreePort()
            val map = Arguments.createMap()
            map.putString("ip", ip)
            map.putInt("port", s.listeningPort)
            map.putString("token", s.token)
            map.putString("url", "http://$ip:${s.listeningPort}/${s.token}")
            promise.resolve(map)
        } catch (e: Exception) {
            promise.reject("START_FAILED", e.message, e)
        }
    }

    private fun startOnFreePort(): PairingServer {
        val token = PairingServer.newToken()
        var last: Exception? = null
        // A fixed, short port is easier to type; fall back to any free port
        for (port in listOf(8642, 8643, 8644, 0)) {
            try {
                val s = PairingServer(port, token, page, ::handle)
                s.start(10_000, true)
                server = s
                return s
            } catch (e: Exception) {
                last = e
            }
        }
        throw last ?: IllegalStateException("No free port")
    }

    /** Runs on a NanoHTTPD worker thread. */
    private fun handle(name: String, url: String): PairingServer.Result {
        val id = ids.incrementAndGet()
        val p = Pending()
        pending[id] = p
        try {
            val payload = Arguments.createMap()
            payload.putInt("id", id)
            payload.putString("name", name)
            payload.putString("url", url)
            ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                .emit("TelymonPairingRequest", payload)
            // Downloading a big list on the TV can take a while
            if (!p.latch.await(70, TimeUnit.SECONDS)) {
                return PairingServer.Result(false, "La tele no respondió a tiempo. Inténtalo de nuevo.")
            }
            return p.result ?: PairingServer.Result(false, "La tele no pudo añadir la lista")
        } finally {
            pending.remove(id)
        }
    }

    @ReactMethod
    fun respond(id: Int, ok: Boolean, message: String) {
        pending[id]?.let {
            it.result = PairingServer.Result(ok, message)
            it.latch.countDown()
        }
    }

    @ReactMethod
    fun stop() {
        val s = server ?: return
        server = null
        // Let in-flight answers reach the phone before closing the socket
        Thread {
            val until = System.currentTimeMillis() + 3000
            while (pending.isNotEmpty() && System.currentTimeMillis() < until) Thread.sleep(50)
            s.stop()
        }.start()
    }

    // Required by NativeEventEmitter
    @ReactMethod fun addListener(eventName: String) {}
    @ReactMethod fun removeListeners(count: Double) {}

    override fun invalidate() {
        server?.stop()
        server = null
        pending.values.forEach { it.latch.countDown() }
        super.invalidate()
    }
}
