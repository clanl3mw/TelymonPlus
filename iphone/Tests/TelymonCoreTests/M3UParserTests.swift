import XCTest
@testable import TelymonCore

final class M3UParserTests: XCTestCase {
    let sample = """
    #EXTM3U url-tvg="http://epg.example/guide.xml.gz,http://otra/epg.xml"
    #EXTINF:-1 tvg-id="La1.es" tvg-name="La 1 HD" tvg-logo="http://l/1.png" group-title="Nacionales",La 1, en directo
    http://srv/1.m3u8
    #EXTINF:-1 group-title="Deportes",Canal Dos
    #EXTVLCOPT:http-user-agent=MiAgente/1.0
    http://srv/2.ts|Referer=http%3A%2F%2Fweb.example%2F
    #EXTGRP:Cine
    #EXTINF:-1,Película
    http://srv/3.mp4
    #EXTINF:-1,Sin categoría
    http://srv/4.m3u8
    #EXTINF:-1,Roto
    esto no es un enlace
    #EXTINF:-1,Repetido
    http://srv/1.m3u8
    """

    func testParsesChannelsGroupsAndHeaders() {
        let p = M3UParser.parse(sample, playlistId: "p1")
        XCTAssertEqual(p.channels.map(\.name), ["La 1, en directo", "Canal Dos", "Película", "Sin categoría", "Repetido"])
        XCTAssertEqual(p.groups, ["Nacionales", "Deportes", "Cine", M3UParser.ungrouped])
        XCTAssertEqual(p.epgUrl, "http://epg.example/guide.xml.gz")

        let la1 = p.channels[0]
        XCTAssertEqual(la1.tvgId, "La1.es")
        XCTAssertEqual(la1.tvgName, "La 1 HD")
        XCTAssertEqual(la1.logo, "http://l/1.png")

        let dos = p.channels[1]
        XCTAssertEqual(dos.url, "http://srv/2.ts")
        XCTAssertEqual(dos.headers["User-Agent"], "MiAgente/1.0")
        XCTAssertEqual(dos.headers["Referer"], "http://web.example/")
        XCTAssertEqual(p.channels[2].group, "Cine")
    }

    func testIdsMatchTheTVAppAndStayUnique() {
        // Same FNV-1a hash as src/m3u/parser.ts, so ids are comparable across apps
        XCTAssertEqual(M3UParser.hash("http://srv/1.m3u8"), "n3fdf7")
        XCTAssertEqual(M3UParser.hash("ñandú"), "ln5i85")
        let p = M3UParser.parse(sample, playlistId: "p1")
        XCTAssertEqual(p.channels[0].id, "p1:n3fdf7")
        XCTAssertEqual(Set(p.channels.map(\.id)).count, p.channels.count)
    }

    func testToleratesBOMWindowsLineEndingsAndBareLists() {
        let text = "\u{FEFF}#EXTM3U\r\n#EXTINF:-1,Uno\r\nhttp://a/1\r\n"
        XCTAssertEqual(M3UParser.parse(text).channels.map(\.name), ["Uno"])
        let bare = "http://a/stream1\nhttp://a/stream2\n"
        XCTAssertTrue(M3UParser.looksLikeM3U(bare))
        XCTAssertEqual(M3UParser.parse(bare).channels.map(\.name), ["stream1", "stream2"])
        XCTAssertFalse(M3UParser.looksLikeM3U("<html>Not found</html>"))
    }

    func testSearchNormalisation() {
        XCTAssertEqual(M3UParser.normalize("Película ÑANDÚ"), M3UParser.normalize("pelicula ñandu"))
    }

    func testDecodeRejectsNonPlaylists() {
        XCTAssertThrowsError(try PlaylistLoader.decode(Data("<html></html>".utf8)))
        XCTAssertNoThrow(try PlaylistLoader.decode(Data("#EXTM3U\n#EXTINF:-1,A\nhttp://x/1\n".utf8)))
    }
}
