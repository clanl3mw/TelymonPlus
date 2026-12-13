package com.telymonplus.pairing

import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

class PairingServerTest {
    private lateinit var server: PairingServer
    private val received = mutableListOf<Pair<String, String>>()
    private var answer = PairingServer.Result(true, "Mi IPTV: 120 canales")
    private val base get() = "http://127.0.0.1:${server.listeningPort}"

    @Before
    fun setUp() {
        server = PairingServer(0, "tok123", "<p>__STATE__</p>") { name, url ->
            received += name to url
            answer
        }
        server.start(5000, false)
    }

    @After
    fun tearDown() = server.stop()

    private fun get(path: String): Pair<Int, String> {
        val c = URL(base + path).openConnection() as HttpURLConnection
        val code = c.responseCode
        val body = (if (code < 400) c.inputStream else c.errorStream).bufferedReader().readText()
        return code to body
    }

    private fun post(vararg fields: Pair<String, String>): Pair<Int, JSONObject> {
        val c = URL("$base/add").openConnection() as HttpURLConnection
        c.requestMethod = "POST"
        c.doOutput = true
        c.setRequestProperty("Content-Type", "application/x-www-form-urlencoded;charset=UTF-8")
        val body = fields.joinToString("&") { (k, v) -> "$k=" + URLEncoder.encode(v, "UTF-8") }
        c.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
        val code = c.responseCode
        val text = (if (code < 400) c.inputStream else c.errorStream).bufferedReader(Charsets.UTF_8).readText()
        return code to JSONObject(text)
    }

    @Test
    fun pageWithValidTokenIsActive() {
        val (code, body) = get("/?t=tok123")
        assertEquals(200, code)
        assertEquals("<p>ok</p>", body)
        // Short form for typing it by hand: http://ip:port/<token>
        assertEquals("<p>ok</p>", get("/tok123").second)
        assertEquals("<p>ok</p>", get("/tok123/").second)
    }

    @Test
    fun pageWithWrongTokenIsExpired() {
        assertEquals("<p>expired</p>", get("/?t=nope").second)
        assertEquals("<p>expired</p>", get("/").second)
        assertEquals("<p>expired</p>", get("/zzzzzz").second)
        assertEquals(404, get("/a/b/c").first)
    }

    @Test
    fun postWithoutTokenIsRejected() {
        val (code, json) = post("t" to "bad", "name" to "x", "url" to "http://a/b.m3u")
        assertEquals(403, code)
        assertFalse(json.getBoolean("ok"))
        assertTrue(received.isEmpty())
    }

    @Test
    fun validPostReachesTheTvWithAccents() {
        val (code, json) = post("t" to "tok123", "name" to "  Películas España ", "url" to " http://srv.com/get.php?u=a&p=b&type=m3u_plus ")
        assertEquals(200, code)
        assertTrue(json.getBoolean("ok"))
        assertEquals("Mi IPTV: 120 canales", json.getString("message"))
        assertEquals(listOf("Películas España" to "http://srv.com/get.php?u=a&p=b&type=m3u_plus"), received)
    }

    @Test
    fun invalidUrlIsRejectedBeforeReachingTheTv() {
        val (code, json) = post("t" to "tok123", "name" to "x", "url" to "ftp://nope")
        assertEquals(400, code)
        assertFalse(json.getBoolean("ok"))
        assertTrue(received.isEmpty())
    }

    @Test
    fun tvErrorIsReturnedToThePhone() {
        answer = PairingServer.Result(false, "El servidor respondió 404")
        val (code, json) = post("t" to "tok123", "url" to "http://a/b.m3u")
        assertEquals(400, code)
        assertEquals("El servidor respondió 404", json.getString("message"))
    }

    @Test
    fun tokensAreRandomAndUnambiguous() {
        val tokens = (1..200).map { PairingServer.newToken() }.toSet()
        assertTrue(tokens.size >= 199)
        assertTrue(tokens.all { it.length == 6 && it.none { ch -> ch in "0o1l" } })
    }
}
