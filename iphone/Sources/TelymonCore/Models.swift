import Foundation

/// One channel of a playlist.
public struct Channel: Identifiable, Hashable, Sendable {
    /// Stable id: playlist id + hash of the stream url
    public let id: String
    public let name: String
    public let url: String
    public let logo: String?
    public let group: String
    public let tvgId: String?
    public let tvgName: String?
    /// Extra HTTP headers some providers require (#EXTVLCOPT / pipe syntax)
    public let headers: [String: String]
}

public struct ParsedPlaylist: Sendable {
    public let channels: [Channel]
    public let groups: [String]
    /// EPG url announced in the #EXTM3U header (url-tvg / x-tvg-url)
    public let epgUrl: String?
}

/// A saved playlist: from a link, or imported from a file on the phone.
public struct Playlist: Identifiable, Codable, Hashable, Sendable {
    public enum Source: Codable, Hashable, Sendable {
        case url(String)
        /// Imported .m3u: the text lives in the app's cache, there is nothing to refresh
        case file(String)
    }

    public let id: String
    public var name: String
    public var source: Source
    public var addedAt: Date
    public var channelCount: Int?
    public var lastLoadedAt: Date?

    public init(id: String, name: String, source: Source, addedAt: Date = Date(), channelCount: Int? = nil, lastLoadedAt: Date? = nil) {
        self.id = id
        self.name = name
        self.source = source
        self.addedAt = addedAt
        self.channelCount = channelCount
        self.lastLoadedAt = lastLoadedAt
    }

    public var urlString: String? {
        if case let .url(u) = source { return u }
        return nil
    }

    public var subtitle: String {
        switch source {
        case let .url(u): return u
        case let .file(name): return "Archivo: \(name)"
        }
    }
}
