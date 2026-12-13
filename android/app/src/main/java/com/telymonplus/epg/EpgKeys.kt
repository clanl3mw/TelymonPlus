package com.telymonplus.epg

import java.text.Normalizer

/**
 * Keys used to match playlist channels with XMLTV channels.
 * "i:" keys are exact ids (case-insensitive), "n:" keys are loose names
 * ("ES: La 1 HD" and "La 1" give the same key).
 */
object EpgKeys {
    private val MARKS = Regex("\\p{M}+")
    private val BRACKETS = Regex("\\([^)]*\\)|\\[[^]]*]")
    private val COUNTRY_PREFIX = Regex("^\\W*[a-z]{2,3}\\s*[:|]\\s*")
    private val QUALITY =
        Regex("\\b(uhd|fhd|hd|sd|4k|8k|hevc|h265|h264|2160p?|1080p?|720p?|50fps|60fps)\\b")
    private val NOT_ALNUM = Regex("[^a-z0-9+]")

    fun id(raw: String?): String? {
        val t = raw?.trim()?.lowercase()
        return if (t.isNullOrEmpty()) null else "i:$t"
    }

    fun name(raw: String?): String? {
        if (raw.isNullOrBlank()) return null
        var t = Normalizer.normalize(raw, Normalizer.Form.NFD).replace(MARKS, "").lowercase()
        t = t.replace(BRACKETS, " ")
        t = t.replace(COUNTRY_PREFIX, "")
        t = t.replace(QUALITY, " ")
        t = t.replace(NOT_ALNUM, "")
        return if (t.isEmpty()) null else "n:$t"
    }

    /** Keys of a playlist channel, best match first. */
    fun forChannel(tvgId: String?, tvgName: String?, name: String?): List<String> =
        listOfNotNull(id(tvgId), name(tvgId), name(tvgName), name(name)).distinct()

    /** Keys under which an XMLTV channel can be found. */
    fun forEpgChannel(id: String, displayNames: List<String>): List<String> =
        (listOfNotNull(id(id), name(id)) + displayNames.mapNotNull { name(it) }).distinct()
}
