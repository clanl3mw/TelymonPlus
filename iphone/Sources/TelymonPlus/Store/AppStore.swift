import TelymonCore
import Foundation
import SwiftUI

/// Which engine plays channels. Both live inside the app.
public enum PlayerChoice: String, CaseIterable, Identifiable, Sendable {
    /// iPhone player for HLS (.m3u8), VLC for everything else or when the iPhone one fails
    case auto
    /// Always the built-in VLC engine
    case vlc
    /// Always the iPhone player (AVPlayer)
    case native

    public var id: String { rawValue }
    public var label: String {
        switch self {
        case .auto: return "Automático"
        case .vlc: return "VLC"
        case .native: return "iPhone"
        }
    }
}

/// App state: playlists, the active one's channels, favorites, recents and settings.
@MainActor
public final class AppStore: ObservableObject {
    public enum LoadState: Equatable { case idle, loading, ready, error(String) }

    @Published public private(set) var playlists: [Playlist] = []
    @Published public private(set) var activeId: String?
    @Published public private(set) var channels: [Channel] = []
    @Published public private(set) var groups: [String] = []
    @Published public private(set) var loadState: LoadState = .idle
    @Published public private(set) var favorites: Set<String> = []
    @Published public private(set) var recents: [String] = []
    @Published public var player: PlayerChoice {
        didSet { defaults.set(player.rawValue, forKey: Keys.player) }
    }

    /// Lists older than this are refreshed in the background when opened.
    static let staleAfter: TimeInterval = 12 * 3600
    static let maxRecents = 30

    private let defaults: UserDefaults
    private let cacheDir: URL
    private var loadToken = 0

    private enum Keys {
        static let playlists = "telymon.playlists"
        static let active = "telymon.active"
        static let favorites = "telymon.favorites"
        static let recents = "telymon.recents"
        static let player = "telymon.player"
    }

    public var active: Playlist? { playlists.first { $0.id == activeId } }

    public init(defaults: UserDefaults = .standard, cacheDir: URL? = nil) {
        self.defaults = defaults
        let base = cacheDir ?? FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        self.cacheDir = base.appendingPathComponent("playlists", isDirectory: true)
        try? FileManager.default.createDirectory(at: self.cacheDir, withIntermediateDirectories: true)

        player = PlayerChoice(rawValue: defaults.string(forKey: Keys.player) ?? "") ?? .auto
        if let data = defaults.data(forKey: Keys.playlists),
           let saved = try? JSONDecoder().decode([Playlist].self, from: data) {
            playlists = saved
        }
        favorites = Set(defaults.stringArray(forKey: Keys.favorites) ?? [])
        recents = defaults.stringArray(forKey: Keys.recents) ?? []
        let act = defaults.string(forKey: Keys.active)
        activeId = playlists.first { $0.id == act }?.id ?? playlists.first?.id
        if let p = active { Task { await load(p) } }
    }

    // MARK: Persistence

    private func savePlaylists() {
        if let data = try? JSONEncoder().encode(playlists) { defaults.set(data, forKey: Keys.playlists) }
    }

    private func cacheURL(_ id: String) -> URL { cacheDir.appendingPathComponent("\(id).m3u") }

    private func cached(_ id: String) -> (text: String, date: Date)? {
        let url = cacheURL(id)
        guard let text = try? String(contentsOf: url, encoding: .utf8),
              let attrs = try? FileManager.default.attributesOfItem(atPath: url.path),
              let date = attrs[.modificationDate] as? Date
        else { return nil }
        return (text, date)
    }

    private func setCache(_ id: String, _ text: String) {
        try? text.write(to: cacheURL(id), atomically: true, encoding: .utf8)
    }

    // MARK: Loading

    @discardableResult
    private func apply(_ p: Playlist, _ text: String) -> Int {
        let parsed = M3UParser.parse(text, playlistId: p.id)
        channels = parsed.channels
        groups = parsed.groups
        return parsed.channels.count
    }

    private func update(_ id: String, _ change: (inout Playlist) -> Void) {
        guard let i = playlists.firstIndex(where: { $0.id == id }) else { return }
        change(&playlists[i])
        savePlaylists()
    }

    /// Cache first (instant), network when missing, stale or forced.
    func load(_ p: Playlist, force: Bool = false) async {
        loadToken += 1
        let token = loadToken
        var shown = false
        if !force, let c = cached(p.id) {
            apply(p, c.text)
            loadState = .ready
            shown = true
            if p.urlString == nil || Date().timeIntervalSince(c.date) < Self.staleAfter { return }
        }
        guard let url = p.urlString else {
            if !shown { loadState = .error("No se encontró el archivo de esta lista. Vuelve a importarlo.") }
            return
        }
        if !shown {
            channels = []
            groups = []
            loadState = .loading
        }
        do {
            let text = try await PlaylistLoader.download(url)
            guard token == loadToken else { return }
            let count = apply(p, text)
            loadState = .ready
            setCache(p.id, text)
            update(p.id) {
                $0.channelCount = count
                $0.lastLoadedAt = Date()
            }
        } catch {
            guard token == loadToken else { return }
            // With a cached copy on screen a failed background refresh is not an error
            if !shown { loadState = .error(error.localizedDescription) }
        }
    }

    // MARK: Playlists

    private func add(name: String, source: Playlist.Source, text: String, fallbackName: String) -> (String, Int) {
        let key: String
        switch source {
        case let .url(u): key = u
        case let .file(f): key = f
        }
        var p = Playlist(
            id: M3UParser.hash(key + "\(Date().timeIntervalSince1970)"),
            name: name.trimmingCharacters(in: .whitespaces).isEmpty ? fallbackName : name.trimmingCharacters(in: .whitespaces),
            source: source,
            addedAt: Date(),
            channelCount: nil,
            lastLoadedAt: Date()
        )
        loadToken += 1
        p.channelCount = apply(p, text)
        loadState = .ready
        setCache(p.id, text)
        playlists.append(p)
        savePlaylists()
        select(p.id, load: false)
        return (p.name, p.channelCount ?? 0)
    }

    /// Downloads and validates a list from a link; returns its name and channel count.
    @discardableResult
    public func addPlaylist(name: String, url: String) async throws -> (String, Int) {
        let clean = url.trimmingCharacters(in: .whitespacesAndNewlines)
        let text = try await PlaylistLoader.download(clean)
        return add(name: name, source: .url(clean), text: text, fallbackName: "Mi lista")
    }

    /// Imports an .m3u file chosen in Files (or shared from another app).
    @discardableResult
    public func importFile(_ fileURL: URL, name: String = "") throws -> (String, Int) {
        let scoped = fileURL.startAccessingSecurityScopedResource()
        defer { if scoped { fileURL.stopAccessingSecurityScopedResource() } }
        let data: Data
        do { data = try Data(contentsOf: fileURL) } catch { throw LoadError("No se pudo abrir el archivo") }
        let text = try PlaylistLoader.decode(data)
        let fileName = fileURL.lastPathComponent
        let base = fileURL.deletingPathExtension().lastPathComponent
        return add(name: name, source: .file(fileName), text: text, fallbackName: base.isEmpty ? "Mi lista" : base)
    }

    public func select(_ id: String, load: Bool = true) {
        guard let p = playlists.first(where: { $0.id == id }) else { return }
        activeId = id
        defaults.set(id, forKey: Keys.active)
        if load { Task { await self.load(p) } }
    }

    public func reload() async {
        if let p = active { await load(p, force: true) }
    }

    public func rename(_ id: String, to name: String) {
        let n = name.trimmingCharacters(in: .whitespaces)
        guard !n.isEmpty else { return }
        update(id) { $0.name = n }
    }

    public func remove(_ id: String) {
        playlists.removeAll { $0.id == id }
        savePlaylists()
        try? FileManager.default.removeItem(at: cacheURL(id))
        let prefix = "\(id):"
        favorites = favorites.filter { !$0.hasPrefix(prefix) }
        defaults.set(Array(favorites), forKey: Keys.favorites)
        recents.removeAll { $0.hasPrefix(prefix) }
        defaults.set(recents, forKey: Keys.recents)
        if activeId == id {
            activeId = nil
            loadToken += 1
            channels = []
            groups = []
            loadState = .idle
            if let next = playlists.first { select(next.id) } else { defaults.removeObject(forKey: Keys.active) }
        }
    }

    // MARK: Favorites & recents

    public func toggleFavorite(_ id: String) {
        if favorites.contains(id) { favorites.remove(id) } else { favorites.insert(id) }
        defaults.set(Array(favorites), forKey: Keys.favorites)
    }

    public func markWatched(_ id: String) {
        recents.removeAll { $0 == id }
        recents.insert(id, at: 0)
        if recents.count > Self.maxRecents { recents.removeLast(recents.count - Self.maxRecents) }
        defaults.set(recents, forKey: Keys.recents)
    }
}
