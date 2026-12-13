import Foundation

/// Tolerant M3U / M3U8 (extended) parser: IPTV lists in the wild are often malformed.
/// Same rules as the Android TV app (src/m3u/parser.ts).
public enum M3UParser {
    public static let ungrouped = "Sin categoría"

    private static let vlcOptHeaders: [String: String] = [
        "http-user-agent": "User-Agent",
        "http-referrer": "Referer",
        "http-referer": "Referer",
        "http-origin": "Origin",
    ]

    /// 32-bit FNV-1a, base 36: short stable ids (same values as the TV app).
    public static func hash(_ s: String) -> String {
        var h: UInt32 = 0x811c9dc5
        for unit in s.utf16 {
            h ^= UInt32(unit)
            h = h &* 0x01000193
        }
        return String(h, radix: 36)
    }

    /// key="value" pairs, keys lowercased.
    static func attributes(_ s: Substring) -> [String: String] {
        var out: [String: String] = [:]
        var i = s.startIndex
        while i < s.endIndex {
            // key
            guard let eq = s[i...].firstIndex(of: "=") else { break }
            let keyPart = s[i..<eq]
            let key = keyPart.split(whereSeparator: { $0 == " " || $0 == "\t" || $0 == "," }).last.map(String.init) ?? ""
            let afterEq = s.index(after: eq)
            guard afterEq < s.endIndex, s[afterEq] == "\"" else {
                i = afterEq
                continue
            }
            let valueStart = s.index(after: afterEq)
            guard let close = s[valueStart...].firstIndex(of: "\"") else { break }
            if !key.isEmpty, key.allSatisfy({ $0.isLetter || $0.isNumber || $0 == "-" || $0 == "_" }) {
                out[key.lowercased()] = s[valueStart..<close].trimmingCharacters(in: .whitespaces)
            }
            i = s.index(after: close)
        }
        return out
    }

    /// The comma that separates attributes from the title, skipping commas inside quotes.
    static func titleComma(_ s: Substring) -> Substring.Index? {
        var inQuotes = false
        var i = s.startIndex
        while i < s.endIndex {
            let c = s[i]
            if c == "\"" { inQuotes.toggle() } else if c == ",", !inQuotes { return i }
            i = s.index(after: i)
        }
        return nil
    }

    /// Kodi-style "url|User-Agent=x&Referer=y" headers.
    static func splitPipeHeaders(_ raw: String) -> (url: String, headers: [String: String]) {
        guard let pipe = raw.firstIndex(of: "|") else { return (raw, [:]) }
        var headers: [String: String] = [:]
        for part in raw[raw.index(after: pipe)...].split(separator: "&") {
            guard let eq = part.firstIndex(of: "="), eq > part.startIndex else { continue }
            let key = part[..<eq].trimmingCharacters(in: .whitespaces)
            var value = part[part.index(after: eq)...].trimmingCharacters(in: .whitespaces)
            value = value.removingPercentEncoding ?? value
            if !key.isEmpty { headers[key] = value }
        }
        return (String(raw[..<pipe]), headers)
    }

    private static func isStreamURL(_ s: String) -> Bool {
        guard let colon = s.range(of: "://") else { return false }
        let scheme = s[..<colon.lowerBound]
        guard let first = scheme.first, first.isLetter else { return false }
        return scheme.allSatisfy { $0.isLetter || $0.isNumber || $0 == "+" || $0 == "." || $0 == "-" }
    }

    public static func parse(_ text: String, playlistId: String = "p") -> ParsedPlaylist {
        var channels: [Channel] = []
        var groupOrder: [String] = []
        var groupSet = Set<String>()
        var seen = Set<String>()
        var epgUrl: String?

        struct Info { var name = ""; var logo: String?; var group: String?; var tvgId: String?; var tvgName: String? }
        var info: Info?
        var pendingGroup: String?
        var pendingHeaders: [String: String] = [:]

        let body = text.hasPrefix("\u{FEFF}") ? String(text.dropFirst()) : text
        body.enumerateLines { rawLine, _ in
            let line = rawLine.trimmingCharacters(in: .whitespacesAndNewlines)
            if line.isEmpty { return }

            if line.hasPrefix("#EXTM3U") {
                let a = attributes(line[...])
                if let u = a["url-tvg"] ?? a["x-tvg-url"] ?? a["tvg-url"] {
                    let first = u.split(separator: ",").first.map { $0.trimmingCharacters(in: .whitespaces) }
                    if let first, !first.isEmpty { epgUrl = first }
                }
                return
            }

            if line.hasPrefix("#EXTINF") {
                let colon = line.firstIndex(of: ":").map { line.index(after: $0) } ?? line.endIndex
                let rest = line[colon...]
                let comma = titleComma(rest)
                let attrPart = comma.map { rest[..<$0] } ?? rest
                let title = comma.map { rest[rest.index(after: $0)...].trimmingCharacters(in: .whitespaces) } ?? ""
                let a = attributes(attrPart)
                info = Info(
                    name: title.isEmpty ? (a["tvg-name"] ?? "") : title,
                    logo: a["tvg-logo"] ?? a["logo"],
                    group: a["group-title"],
                    tvgId: a["tvg-id"],
                    tvgName: a["tvg-name"]
                )
                return
            }

            if line.hasPrefix("#EXTGRP:") {
                let g = line.dropFirst(8).trimmingCharacters(in: .whitespaces)
                pendingGroup = g.isEmpty ? nil : g
                return
            }

            if line.hasPrefix("#EXTVLCOPT:") {
                let opt = line.dropFirst(11)
                if let eq = opt.firstIndex(of: "="), eq > opt.startIndex {
                    let name = opt[..<eq].trimmingCharacters(in: .whitespaces).lowercased()
                    if let header = vlcOptHeaders[name] {
                        pendingHeaders[header] = opt[opt.index(after: eq)...].trimmingCharacters(in: .whitespaces)
                    }
                }
                return
            }

            if line.hasPrefix("#") { return }

            let (url, pipeHeaders) = splitPipeHeaders(line)
            guard isStreamURL(url) else {
                info = nil
                pendingGroup = nil
                pendingHeaders = [:]
                return
            }
            let group = nonEmpty(info?.group) ?? pendingGroup ?? ungrouped
            var id = "\(playlistId):\(hash(url))"
            if seen.contains(id) { id = "\(id):\(channels.count)" }
            seen.insert(id)

            let fallbackName = url.split(separator: "/").last.map(String.init) ?? url
            channels.append(Channel(
                id: id,
                name: nonEmpty(info?.name) ?? fallbackName,
                url: url,
                logo: nonEmpty(info?.logo),
                group: group,
                tvgId: nonEmpty(info?.tvgId),
                tvgName: nonEmpty(info?.tvgName),
                headers: pendingHeaders.merging(pipeHeaders) { _, new in new }
            ))
            if groupSet.insert(group).inserted { groupOrder.append(group) }

            info = nil
            pendingGroup = nil
            pendingHeaders = [:]
        }

        // Keep the provider's order but move the "no category" bucket to the end
        if let i = groupOrder.firstIndex(of: ungrouped) {
            groupOrder.remove(at: i)
            groupOrder.append(ungrouped)
        }
        return ParsedPlaylist(channels: channels, groups: groupOrder, epgUrl: epgUrl)
    }

    private static func nonEmpty(_ s: String?) -> String? {
        guard let s, !s.isEmpty else { return nil }
        return s
    }

    /// Accent/case-insensitive normalisation used by search.
    public static func normalize(_ s: String) -> String {
        s.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: nil)
    }

    /// Does the text look like an M3U list?
    public static func looksLikeM3U(_ text: String) -> Bool {
        if text.contains("#EXTINF") || text.contains("#EXTM3U") { return true }
        var found = false
        text.enumerateLines { line, stop in
            let t = line.trimmingCharacters(in: .whitespaces)
            if isStreamURL(t) { found = true; stop = true }
        }
        return found
    }
}
