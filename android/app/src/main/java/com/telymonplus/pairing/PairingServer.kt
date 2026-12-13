package com.telymonplus.pairing

import fi.iki.elonen.NanoHTTPD
import org.json.JSONObject
import java.net.Inet4Address
import java.net.NetworkInterface
import java.security.SecureRandom

/**
 * Tiny LAN web server used to send a playlist from a phone to the TV.
 *
 * The TV shows a QR with http://<tv-ip>:<port>/<token> (also short enough to type). The phone opens a form,
 * POSTs name + url to /add, and [onPlaylist] decides (blocking) whether it was accepted.
 * Requests without the random token are rejected, so other devices on the Wi-Fi
 * can't push lists without seeing the QR. Independent of React Native so it can be unit-tested.
 */
class PairingServer(
    port: Int,
    val token: String,
    private val page: String,
    private val onPlaylist: (name: String, url: String) -> Result,
) : NanoHTTPD(port) {

    data class Result(val ok: Boolean, val message: String)

    override fun serve(session: IHTTPSession): Response {
        return try {
            when {
                session.method == Method.GET && (session.uri == "/" || PATH_TOKEN.matches(session.uri)) ->
                    servePage(session)
                session.method == Method.POST && session.uri == "/add" -> serveAdd(session)
                session.uri == "/favicon.ico" -> newFixedLengthResponse(Response.Status.NOT_FOUND, MIME_PLAINTEXT, "")
                else -> newFixedLengthResponse(Response.Status.NOT_FOUND, MIME_PLAINTEXT, "Not found")
            }
        } catch (e: Exception) {
            json(Response.Status.INTERNAL_ERROR, false, "Error en la tele: ${e.message}")
        }
    }

    private fun servePage(session: IHTTPSession): Response {
        val given = session.parameters["t"]?.firstOrNull() ?: session.uri.trim('/')
        val valid = given == token
        val html = page.replace("__STATE__", if (valid) "ok" else "expired")
        return newFixedLengthResponse(Response.Status.OK, "text/html; charset=utf-8", html).apply {
            addHeader("Cache-Control", "no-store")
        }
    }

    private fun serveAdd(session: IHTTPSession): Response {
        session.parseBody(HashMap())
        val p = session.parameters
        if (p["t"]?.firstOrNull() != token) {
            return json(Response.Status.FORBIDDEN, false, "Este código QR ha caducado. Vuelve a escanear el de la tele.")
        }
        val url = p["url"]?.firstOrNull()?.trim().orEmpty()
        val name = p["name"]?.firstOrNull()?.trim().orEmpty()
        if (!Regex("^https?://\\S+$", RegexOption.IGNORE_CASE).matches(url)) {
            return json(Response.Status.BAD_REQUEST, false, "Escribe un enlace que empiece por http:// o https://")
        }
        val r = onPlaylist(name.take(80), url.take(4000))
        return json(if (r.ok) Response.Status.OK else Response.Status.BAD_REQUEST, r.ok, r.message)
    }

    private fun json(status: Response.Status, ok: Boolean, message: String): Response =
        newFixedLengthResponse(
            status,
            "application/json; charset=utf-8",
            JSONObject().put("ok", ok).put("message", message).toString(),
        )

    companion object {
        private val PATH_TOKEN = Regex("^/[a-z0-9]{4,16}/?$")

        fun newToken(): String {
            val alphabet = "abcdefghijkmnpqrstuvwxyz23456789"
            val rnd = SecureRandom()
            return (1..6).map { alphabet[rnd.nextInt(alphabet.length)] }.joinToString("")
        }

        /** Best LAN IPv4 of the device (Wi-Fi or Ethernet), or null when offline. */
        fun lanAddress(): String? {
            val candidates = NetworkInterface.getNetworkInterfaces()?.toList().orEmpty()
                .filter { it.isUp && !it.isLoopback && !it.isVirtual }
                .flatMap { nif -> nif.inetAddresses.toList().map { nif.name to it } }
                .filter { (_, a) -> a is Inet4Address && a.isSiteLocalAddress }
            // Prefer Wi-Fi / Ethernet over cellular, VPN, etc.
            val preferred = candidates.firstOrNull { (n, _) -> n.startsWith("wlan") || n.startsWith("eth") }
            return (preferred ?: candidates.firstOrNull())?.second?.hostAddress
        }
    }
}
