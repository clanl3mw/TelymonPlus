package com.telymonplus.epg

import org.xmlpull.v1.XmlPullParser
import java.io.BufferedInputStream
import java.io.InputStream
import java.util.Calendar
import java.util.TimeZone
import java.util.zip.GZIPInputStream

/**
 * Streaming XMLTV reader. Guides are often tens of MB, so it never builds a DOM:
 * it keeps only the channels the playlist has ([wanted] keys) and the programmes
 * that overlap [from]..[to] (epoch seconds).
 */
object XmltvParser {
    private const val MAX_DESC = 280
    private val TIME = Regex("^(\\d{4})(\\d{2})(\\d{2})(\\d{2})(\\d{2})(\\d{2})?\\s*([+-]\\d{2}:?\\d{2}|Z|UTC|GMT)?")

    /** Accepts plain or gzip-compressed XML (detected by its magic bytes, not by the url). */
    fun unwrap(input: InputStream): InputStream {
        val buffered = BufferedInputStream(input, 64 * 1024)
        buffered.mark(2)
        val b0 = buffered.read()
        val b1 = buffered.read()
        buffered.reset()
        return if (b0 == 0x1f && b1 == 0x8b) BufferedInputStream(GZIPInputStream(buffered, 64 * 1024), 64 * 1024)
        else buffered
    }

    /** "20261213203000 +0100" -> epoch seconds. Without offset the time is UTC. */
    fun parseTime(raw: String?): Long? {
        val m = TIME.find(raw?.trim() ?: return null) ?: return null
        val g = m.groupValues
        val cal = Calendar.getInstance(TimeZone.getTimeZone("UTC"))
        cal.clear()
        cal.set(g[1].toInt(), g[2].toInt() - 1, g[3].toInt(), g[4].toInt(), g[5].toInt(), g[6].ifEmpty { "0" }.toInt())
        var seconds = cal.timeInMillis / 1000
        val tz = g[7]
        if (tz.length >= 5 && (tz[0] == '+' || tz[0] == '-')) {
            val digits = tz.substring(1).replace(":", "")
            val offset = digits.substring(0, 2).toInt() * 3600 + digits.substring(2, 4).toInt() * 60
            seconds += if (tz[0] == '+') -offset else offset
        }
        return seconds
    }

    fun parse(
        input: InputStream,
        xpp: XmlPullParser,
        wanted: Set<String>?,
        from: Long,
        to: Long,
        fetchedAt: Long,
    ): EpgData {
        try {
            xpp.setFeature("http://xmlpull.org/v1/doc/features.html#relaxed", true)
        } catch (_: Exception) {
            // Not every parser supports it; strict parsing is fine for well-formed guides
        }
        xpp.setInput(unwrap(input), null)

        val aliases = HashMap<String, String>()
        val kept = HashSet<String>()
        val rejected = HashSet<String>()
        val programmes = HashMap<String, MutableList<Programme>>()

        fun keep(id: String, displayNames: List<String>): Boolean {
            if (id in kept) return true
            if (id in rejected) return false
            val keys = EpgKeys.forEpgChannel(id, displayNames)
            if (wanted != null && keys.none { it in wanted }) {
                rejected += id
                return false
            }
            kept += id
            for (k in keys) aliases.putIfAbsent(k, id)
            return true
        }

        var event = xpp.eventType
        while (event != XmlPullParser.END_DOCUMENT) {
            if (event == XmlPullParser.START_TAG) {
                when (xpp.name) {
                    "channel" -> {
                        val id = xpp.getAttributeValue(null, "id")?.trim()
                        val names = ArrayList<String>()
                        val depth = xpp.depth
                        while (true) {
                            val e = xpp.next()
                            if (e == XmlPullParser.END_DOCUMENT) break
                            if (e == XmlPullParser.END_TAG && xpp.depth == depth) break
                            if (e == XmlPullParser.START_TAG && xpp.name == "display-name") {
                                names += xpp.nextText().trim()
                            }
                        }
                        if (!id.isNullOrEmpty()) {
                            // A channel declared twice may add more names
                            if (id in rejected) rejected -= id
                            if (id in kept) {
                                for (k in EpgKeys.forEpgChannel(id, names)) aliases.putIfAbsent(k, id)
                            } else {
                                keep(id, names)
                            }
                        }
                    }
                    "programme" -> {
                        val channel = xpp.getAttributeValue(null, "channel")?.trim()
                        val start = parseTime(xpp.getAttributeValue(null, "start"))
                        val stop = parseTime(xpp.getAttributeValue(null, "stop"))
                        val useful = !channel.isNullOrEmpty() && start != null &&
                            (stop == null || stop > from) && start < to && keep(channel, emptyList())
                        var title: String? = null
                        var desc: String? = null
                        var category: String? = null
                        val depth = xpp.depth
                        while (true) {
                            val e = xpp.next()
                            if (e == XmlPullParser.END_DOCUMENT) break
                            if (e == XmlPullParser.END_TAG && xpp.depth == depth) break
                            if (useful && e == XmlPullParser.START_TAG) {
                                when (xpp.name) {
                                    "title" -> if (title == null) title = xpp.nextText().trim()
                                    "desc" -> if (desc == null) desc = xpp.nextText().trim()
                                    "category" -> if (category == null) category = xpp.nextText().trim()
                                }
                            }
                        }
                        if (useful) {
                            programmes.getOrPut(channel!!) { ArrayList() } += Programme(
                                start!!,
                                stop ?: (start + 3600),
                                title?.ifEmpty { null } ?: "Sin título",
                                desc?.ifEmpty { null }?.let { if (it.length > MAX_DESC) it.take(MAX_DESC - 1).trimEnd() + "…" else it },
                                category?.ifEmpty { null },
                            )
                        }
                    }
                }
            }
            event = xpp.next()
        }

        // Sorted, without overlaps (some guides repeat or overlap entries)
        val clean = HashMap<String, List<Programme>>(programmes.size)
        for ((id, list) in programmes) {
            list.sortBy { it.start }
            val out = ArrayList<Programme>(list.size)
            for (p in list) {
                val last = out.lastOrNull()
                if (last != null && p.start < last.stop) {
                    if (p.start == last.start) continue
                    out[out.size - 1] = Programme(last.start, p.start, last.title, last.desc, last.category)
                }
                if (p.stop > p.start) out += p
            }
            clean[id] = out
        }
        aliases.values.retainAll(clean.keys)
        return EpgData(fetchedAt, aliases, clean)
    }
}
