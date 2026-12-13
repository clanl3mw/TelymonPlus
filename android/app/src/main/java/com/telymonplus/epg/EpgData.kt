package com.telymonplus.epg

import org.json.JSONArray
import org.json.JSONObject

/** Times are epoch seconds. */
class Programme(
    val start: Long,
    val stop: Long,
    val title: String,
    val desc: String?,
    val category: String?,
)

/**
 * The guide of one playlist, already reduced to its channels and a time window.
 * [aliases] maps every key of [EpgKeys] to an XMLTV channel id.
 */
class EpgData(
    val fetchedAt: Long,
    val aliases: Map<String, String>,
    val programmes: Map<String, List<Programme>>,
) {
    val programmeCount: Int get() = programmes.values.sumOf { it.size }

    /** XMLTV channel id for a playlist channel, or null when the guide does not have it. */
    fun resolve(tvgId: String?, tvgName: String?, name: String?): String? {
        for (key in EpgKeys.forChannel(tvgId, tvgName, name)) {
            val id = aliases[key] ?: continue
            if (programmes.containsKey(id)) return id
        }
        return null
    }

    fun programmesFor(tvgId: String?, tvgName: String?, name: String?): List<Programme>? =
        resolve(tvgId, tvgName, name)?.let { programmes[it] }

    fun toJson(): String {
        val ch = JSONObject()
        for ((id, list) in programmes) {
            val arr = JSONArray()
            for (p in list) {
                arr.put(
                    JSONArray()
                        .put(p.start)
                        .put(p.stop)
                        .put(p.title)
                        .put(p.desc ?: JSONObject.NULL)
                        .put(p.category ?: JSONObject.NULL),
                )
            }
            ch.put(id, arr)
        }
        return JSONObject()
            .put("v", 1)
            .put("fetchedAt", fetchedAt)
            .put("aliases", JSONObject(aliases as Map<*, *>))
            .put("ch", ch)
            .toString()
    }

    companion object {
        fun fromJson(text: String): EpgData {
            val o = JSONObject(text)
            val aliases = HashMap<String, String>()
            val a = o.getJSONObject("aliases")
            for (k in a.keys()) aliases[k] = a.getString(k)
            val programmes = HashMap<String, List<Programme>>()
            val ch = o.getJSONObject("ch")
            for (id in ch.keys()) {
                val arr = ch.getJSONArray(id)
                programmes[id] = List(arr.length()) { i ->
                    val p = arr.getJSONArray(i)
                    Programme(
                        p.getLong(0),
                        p.getLong(1),
                        p.getString(2),
                        if (p.isNull(3)) null else p.getString(3),
                        if (p.isNull(4)) null else p.getString(4),
                    )
                }
            }
            return EpgData(o.getLong("fetchedAt"), aliases, programmes)
        }
    }
}
