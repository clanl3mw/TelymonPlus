import TelymonCore
import SwiftUI

enum ChannelSection: Hashable {
    case all, favorites, recents, group(String)

    var title: String {
        switch self {
        case .all: return "Todos los canales"
        case .favorites: return "Favoritos"
        case .recents: return "Vistos recientemente"
        case let .group(g): return g
        }
    }
}

/// Channel list with categories, favorites, recents and search.
struct HomeView: View {
    @EnvironmentObject private var store: AppStore
    @State private var section: ChannelSection = .all
    @State private var query = ""
    @State private var playing: PlayRequest?
    @State private var showPlaylists = false

    struct PlayRequest: Identifiable {
        let id = UUID()
        let list: [Channel]
        let index: Int
        /// nil = whatever the "Reproductor" setting says
        let engine: Engine?
    }

    private var numberOf: [String: Int] {
        Dictionary(uniqueKeysWithValues: store.channels.enumerated().map { ($1.id, $0 + 1) })
    }

    private var list: [Channel] {
        let base: [Channel]
        switch section {
        case .all: base = store.channels
        case .favorites: base = store.channels.filter { store.favorites.contains($0.id) }
        case .recents:
            let byId = Dictionary(store.channels.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
            base = store.recents.compactMap { byId[$0] }
        case let .group(g): base = store.channels.filter { $0.group == g }
        }
        let q = M3UParser.normalize(query.trimmingCharacters(in: .whitespaces))
        guard !q.isEmpty else { return base }
        let terms = q.split(separator: " ").map(String.init)
        return base.filter { c in
            let hay = M3UParser.normalize("\(c.name) \(c.group)")
            return terms.allSatisfy { hay.contains($0) }
        }
    }

    var body: some View {
        NavigationStack {
            content
                .navigationTitle(section.title)
                .navigationBarTitleDisplayMode(.inline)
                .searchable(text: $query, placement: .navigationBarDrawer(displayMode: .automatic), prompt: "Buscar canal o categoría")
                .toolbar {
                    ToolbarItem(placement: .topBarLeading) {
                        Button { showPlaylists = true } label: {
                            HStack(spacing: 4) {
                                Image(systemName: "list.bullet.rectangle")
                                Text(store.active?.name ?? "Listas").lineLimit(1)
                            }
                        }
                    }
                    ToolbarItem(placement: .topBarTrailing) { sectionMenu }
                }
                .safeAreaInset(edge: .top) { chips }
                .background(Theme.background.ignoresSafeArea())
        }
        .tint(Theme.accent)
        .sheet(isPresented: $showPlaylists) { PlaylistsView() }
        .fullScreenCover(item: $playing) { req in
            PlayerView(list: req.list, index: req.index, forceEngine: req.engine).environmentObject(store)
        }
        .onChange(of: store.activeId) { _, _ in
            section = .all
            query = ""
        }
    }

    @ViewBuilder
    private var content: some View {
        switch store.loadState {
        case .loading:
            VStack(spacing: 12) {
                ProgressView().tint(Theme.accent)
                Text("Cargando \(store.active?.name ?? "")…").foregroundColor(Theme.textMuted)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        case let .error(msg):
            VStack(spacing: 14) {
                Text(msg).foregroundColor(Theme.danger).multilineTextAlignment(.center)
                HStack {
                    Button("Reintentar") { Task { await store.reload() } }.buttonStyle(.borderedProminent)
                    Button("Mis listas") { showPlaylists = true }.buttonStyle(.bordered)
                }
            }
            .padding()
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        default:
            channelList
        }
    }

    private var channelList: some View {
        let items = list
        let numbers = numberOf
        return List {
            if items.isEmpty {
                Text(emptyText).foregroundColor(Theme.textMuted).listRowBackground(Color.clear)
            }
            ForEach(Array(items.enumerated()), id: \.element.id) { i, c in
                Button { play(items, i) } label: {
                    ChannelRow(channel: c, number: numbers[c.id] ?? i + 1, favorite: store.favorites.contains(c.id))
                }
                .listRowBackground(Theme.background)
                .swipeActions(edge: .trailing) {
                    Button { store.toggleFavorite(c.id) } label: {
                        Label("Favorito", systemImage: store.favorites.contains(c.id) ? "star.slash" : "star")
                    }
                    .tint(Theme.favorite)
                }
                .contextMenu {
                    Button { store.toggleFavorite(c.id) } label: {
                        Label(store.favorites.contains(c.id) ? "Quitar de favoritos" : "Añadir a favoritos", systemImage: "star")
                    }
                    Button { play(items, i, engine: .vlc) } label: {
                        Label("Reproducir con VLC", systemImage: "play.rectangle")
                    }
                    Button { play(items, i, engine: .native) } label: {
                        Label("Reproducir con el del iPhone", systemImage: "play.tv")
                    }
                    Button { UIPasteboard.general.string = c.url } label: {
                        Label("Copiar enlace", systemImage: "link")
                    }
                }
            }
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .refreshable { await store.reload() }
    }

    private var emptyText: String {
        if !query.isEmpty { return "No hay canales que coincidan." }
        switch section {
        case .favorites: return "Aún no tienes favoritos. Desliza un canal a la izquierda o mantenlo pulsado para añadirlo."
        case .recents: return "Aquí aparecerán los canales que veas."
        default: return "Esta lista no tiene canales."
        }
    }

    private var sectionMenu: some View {
        Menu {
            Picker("Sección", selection: $section) {
                Label("Todos los canales", systemImage: "list.bullet").tag(ChannelSection.all)
                Label("Favoritos", systemImage: "star").tag(ChannelSection.favorites)
                Label("Vistos recientemente", systemImage: "clock.arrow.circlepath").tag(ChannelSection.recents)
            }
            if !store.groups.isEmpty {
                Picker("Categorías", selection: $section) {
                    ForEach(store.groups, id: \.self) { g in Text(g).tag(ChannelSection.group(g)) }
                }
            }
        } label: {
            Image(systemName: "line.3.horizontal.decrease.circle")
        }
    }

    /// Quick filters under the title (the full list of categories is in the menu).
    private var chips: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                chip("Todos", .all)
                chip("★ Favoritos", .favorites)
                chip("Recientes", .recents)
                ForEach(store.groups, id: \.self) { g in chip(g, .group(g)) }
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 8)
        }
        .background(Theme.background)
    }

    private func chip(_ label: String, _ s: ChannelSection) -> some View {
        Button { section = s } label: {
            Text(label)
                .font(.subheadline.weight(.semibold))
                .lineLimit(1)
                .padding(.horizontal, 14)
                .padding(.vertical, 7)
                .background(Capsule().fill(section == s ? Theme.primary : Theme.surface))
                .foregroundColor(section == s ? .white : Theme.textMuted)
        }
        .buttonStyle(.plain)
    }

    private func play(_ items: [Channel], _ index: Int, engine: Engine? = nil) {
        playing = PlayRequest(list: items, index: index, engine: engine)
    }
}

struct ChannelRow: View {
    let channel: Channel
    let number: Int
    let favorite: Bool

    var body: some View {
        HStack(spacing: 12) {
            Text("\(number)")
                .font(.caption.monospacedDigit())
                .foregroundColor(Theme.textDim)
                .frame(width: 34, alignment: .trailing)
            ChannelLogo(url: channel.logo, name: channel.name, size: 46)
            VStack(alignment: .leading, spacing: 2) {
                Text(channel.name).font(.body.weight(.semibold)).foregroundColor(Theme.text).lineLimit(1)
                Text(channel.group).font(.caption).foregroundColor(Theme.textDim).lineLimit(1)
            }
            Spacer()
            if favorite { Image(systemName: "star.fill").foregroundColor(Theme.favorite).font(.caption) }
        }
        .padding(.vertical, 2)
        .contentShape(Rectangle())
    }
}
