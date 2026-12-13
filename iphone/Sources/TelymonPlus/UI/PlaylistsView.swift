import TelymonCore
import SwiftUI

/// "Mis listas": switch, refresh, rename, delete and add lists; player setting.
struct PlaylistsView: View {
    @EnvironmentObject private var store: AppStore
    @Environment(\.dismiss) private var dismiss
    @State private var renaming: Playlist?
    @State private var newName = ""

    var body: some View {
        NavigationStack {
            Form {
                Section("Mis listas") {
                    ForEach(store.playlists) { p in
                        Button {
                            store.select(p.id)
                            dismiss()
                        } label: {
                            row(p)
                        }
                        .swipeActions {
                            Button(role: .destructive) { store.remove(p.id) } label: {
                                Label("Borrar", systemImage: "trash")
                            }
                            Button {
                                newName = p.name
                                renaming = p
                            } label: {
                                Label("Renombrar", systemImage: "pencil")
                            }
                            .tint(Theme.primary)
                        }
                    }
                    if store.active?.urlString != nil {
                        Button {
                            Task { await store.reload() }
                        } label: {
                            Label(store.loadState == .loading ? "Actualizando…" : "Actualizar la lista activa",
                                  systemImage: "arrow.clockwise")
                        }
                        .disabled(store.loadState == .loading)
                    }
                }

                Section {
                    Picker("Reproductor", selection: $store.player) {
                        ForEach(PlayerChoice.allCases) { Text($0.label).tag($0) }
                    }
                    .pickerStyle(.segmented)
                } header: {
                    Text("Reproductor")
                } footer: {
                    Text("Los dos van dentro de la app. «Automático» usa el del iPhone para HLS (.m3u8), con AirPlay e imagen en imagen, y VLC para .ts y el resto de formatos; si el del iPhone falla, cambia solo a VLC. Mientras ves un canal puedes cambiar de uno a otro con el botón «VLC / iPhone».")
                }

                Section("Añadir otra lista") {
                    AddPlaylistForm(onAdded: { dismiss() })
                        .listRowBackground(Color.clear)
                        .listRowInsets(EdgeInsets())
                }
            }
            .scrollContentBackground(.hidden)
            .background(Theme.background.ignoresSafeArea())
            .navigationTitle("Listas y ajustes")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) { Button("Listo") { dismiss() } }
            }
            .alert("Renombrar lista", isPresented: Binding(get: { renaming != nil }, set: { if !$0 { renaming = nil } })) {
                TextField("Nombre", text: $newName)
                Button("Guardar") {
                    if let p = renaming { store.rename(p.id, to: newName) }
                    renaming = nil
                }
                Button("Cancelar", role: .cancel) { renaming = nil }
            }
        }
        .tint(Theme.accent)
    }

    private func row(_ p: Playlist) -> some View {
        let isActive = p.id == store.activeId
        return VStack(alignment: .leading, spacing: 3) {
            HStack {
                if isActive { Image(systemName: "checkmark.circle.fill").foregroundColor(Theme.primary) }
                Text(p.name).font(.headline).foregroundColor(Theme.text)
            }
            Text(meta(p)).font(.caption).foregroundColor(Theme.accent)
            Text(p.subtitle).font(.caption2).foregroundColor(Theme.textDim).lineLimit(1)
        }
        .padding(.vertical, 2)
    }

    private func meta(_ p: Playlist) -> String {
        var parts: [String] = []
        if let n = p.channelCount { parts.append("\(n) canales") }
        if p.urlString != nil, let d = p.lastLoadedAt {
            let f = RelativeDateTimeFormatter()
            f.locale = Locale(identifier: "es_ES")
            parts.append("actualizada \(f.localizedString(for: d, relativeTo: Date()))")
        } else if p.urlString == nil {
            parts.append("importada")
        }
        return parts.joined(separator: " · ")
    }
}
