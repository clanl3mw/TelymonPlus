package com.telymonplus.epg

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.kxml2.io.KXmlParser
import java.io.ByteArrayOutputStream
import java.util.zip.GZIPOutputStream

class XmltvParserTest {
    // 2026-12-13 12:00:00 UTC
    private val noon = 1797163200L

    private val xml = """<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE tv SYSTEM "xmltv.dtd">
<tv generator-info-name="test">
  <channel id="La1.es">
    <display-name lang="es">La 1</display-name>
    <display-name>TVE La 1 HD</display-name>
    <icon src="http://x/la1.png"/>
  </channel>
  <channel id="Antena3.es"><display-name>Antena 3</display-name></channel>
  <channel id="NotInList.es"><display-name>Otro canal</display-name></channel>
  <programme start="20261213120000 +0100" stop="20261213130000 +0100" channel="La1.es">
    <title lang="es">Telediario</title>
    <title lang="en">News</title>
    <desc lang="es">Noticias &amp; más</desc>
    <category>Noticias</category>
  </programme>
  <programme start="20261213130000 +0100" stop="20261213143000 +0100" channel="La1.es">
    <title>España directo</title>
  </programme>
  <programme start="20261201120000 +0100" stop="20261201130000 +0100" channel="La1.es">
    <title>Muy antiguo</title>
  </programme>
  <programme start="20261213110000" stop="20261213120000" channel="Antena3.es">
    <title>Sin zona horaria</title>
  </programme>
  <programme start="20261213110000 +0000" stop="20261213120000 +0000" channel="NotInList.es">
    <title>No me interesa</title>
  </programme>
</tv>"""

    private fun parse(bytes: ByteArray, wanted: Set<String>?) =
        XmltvParser.parse(bytes.inputStream(), KXmlParser(), wanted, noon - 6 * 3600, noon + 48 * 3600, noon)

    private val wanted = (EpgKeys.forChannel("La1.es", null, "La 1") +
        EpgKeys.forChannel(null, null, "ES: Antena 3 FHD")).toSet()

    @Test
    fun keepsOnlyWantedChannelsAndWindow() {
        val d = parse(xml.toByteArray(), wanted)
        assertEquals(setOf("La1.es", "Antena3.es"), d.programmes.keys)
        val la1 = d.programmes["La1.es"]!!
        assertEquals(listOf("Telediario", "España directo"), la1.map { it.title })
        assertEquals("Noticias & más", la1[0].desc)
        assertEquals("Noticias", la1[0].category)
    }

    @Test
    fun parsesTimezones() {
        assertEquals(noon - 3600, XmltvParser.parseTime("20261213120000 +0100"))
        assertEquals(noon, XmltvParser.parseTime("20261213120000"))
        assertEquals(noon, XmltvParser.parseTime("20261213100000 -0200"))
        assertEquals(noon + 2 * 3600, XmltvParser.parseTime("20261213120000 -0200"))
        assertEquals(noon, XmltvParser.parseTime("202612131200 +00:00"))
        assertNull(XmltvParser.parseTime("mañana"))
    }

    @Test
    fun matchesByIdAndByLooseName() {
        val d = parse(xml.toByteArray(), wanted)
        // tvg-id with other case
        assertEquals("La1.es", d.resolve("la1.ES", null, "Cualquiera"))
        // no tvg-id: name with country prefix and quality is still found
        assertEquals("Antena3.es", d.resolve(null, null, "ES: Antena 3 FHD"))
        assertEquals("La1.es", d.resolve(null, "TVE La 1", null))
        assertNull(d.resolve("nada", null, "Canal desconocido"))
    }

    @Test
    fun readsGzipByContent() {
        val out = ByteArrayOutputStream()
        GZIPOutputStream(out).use { it.write(xml.toByteArray()) }
        val d = parse(out.toByteArray(), wanted)
        assertEquals(2, d.programmes["La1.es"]!!.size)
    }

    @Test
    fun withoutFilterKeepsEverythingInWindow() {
        val d = parse(xml.toByteArray(), null)
        assertEquals(3, d.programmes.size)
    }

    @Test
    fun fixesOverlapsAndSurvivesJsonRoundTrip() {
        val overlapping = """<tv><channel id="a"><display-name>A</display-name></channel>
<programme start="20261213120000" stop="20261213140000" channel="a"><title>Uno</title></programme>
<programme start="20261213130000" stop="20261213150000" channel="a"><title>Dos</title></programme>
<programme start="20261213130000" stop="20261213150000" channel="a"><title>Dos repetido</title></programme>
</tv>"""
        val d = parse(overlapping.toByteArray(), null)
        val list = d.programmes["a"]!!
        assertEquals(listOf("Uno", "Dos"), list.map { it.title })
        assertEquals(list[1].start, list[0].stop)

        val back = EpgData.fromJson(d.toJson())
        assertEquals(d.fetchedAt, back.fetchedAt)
        assertEquals(list.map { it.title }, back.programmes["a"]!!.map { it.title })
        assertNotNull(back.resolve(null, null, "A"))
    }

    @Test
    fun relaxedAboutHtmlEntities() {
        val messy = """<tv><channel id="b"><display-name>B</display-name></channel>
<programme start="20261213120000" stop="20261213130000" channel="b"><title>Cine&nbsp;clásico</title></programme></tv>"""
        val d = parse(messy.toByteArray(), null)
        assertTrue(d.programmes["b"]!![0].title.startsWith("Cine"))
    }
}
