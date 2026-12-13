import TelymonCore
import SwiftUI
import UniformTypeIdentifiers

/// Add a list by pasting its link or importing an .m3u file from Files.
struct AddPlaylistForm: View {
    @EnvironmentObject private var store: AppStore
    var onAdded: (() -> Void)?

    @State private var name = ""
    @State private var url = ""
    @State private var busy = false
    @State private var error: String?
    @State private var success: String?
    @State private var importing = false

    static let m3uTypes: [UTType] = [
        UTType(filenameExtension: "m3u") ?? .plainText,
        UTType(filenameExtension: "m3u8") ?? .plainText,
        .plainText,
    ]

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            field("NOMBRE") {
                TextField("Ej.: Mi IPTV", text: $name)
                    .textInputAutocapitalization(.words)
            }
            field("ENLACE DE LA LISTA M3U") {
                HStack {
                    TextField("http://servidor.com/lista.m3u", text: $url)
                        .keyboardType(.URL)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                    Button {
                        if let s = UIPasteboard.general.string { url = s.trimmingCharacters(in: .whitespacesAndNewlines) }
                    } label: {
                        Label("Pegar", systemImage: "doc.on.clipboard").labelStyle(.titleAndIcon).font(.footnote.weight(.semibold))
                    }
                    .buttonStyle(.bordered)
                    .tint(Theme.accent)
                }
            }

            if let error {
                Text(error).font(.footnote).foregroundColor(Theme.danger)
            }
            if let success {
                Text(success).font(.footnote.weight(.semibold)).foregroundColor(Theme.accent)
            }

            Button(action: submit) {
                HStack {
                    if busy { ProgressView().tint(.white) }
                    Text(busy ? "Descargando…" : "Añadir lista").fontWeight(.bold)
                }
                .frame(maxWidth: .infinity)
                .padding(.vertical, 12)
            }
            .buttonStyle(.borderedProminent)
            .tint(Theme.primary)
            .disabled(busy || url.trimmingCharacters(in: .whitespaces).isEmpty)

            HStack {
                Rectangle().fill(Theme.border).frame(height: 1)
                Text("o").font(.footnote).foregroundColor(Theme.textDim)
                Rectangle().fill(Theme.border).frame(height: 1)
            }

            Button { importing = true } label: {
                Label("Importar archivo M3U", systemImage: "folder")
                    .fontWeight(.semibold)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 10)
            }
            .buttonStyle(.bordered)
            .tint(Theme.accent)
            .disabled(busy)
            Text("Desde Archivos, iCloud Drive o una descarga. También puedes abrir un .m3u con «Compartir → Telymon+».")
                .font(.caption)
                .foregroundColor(Theme.textDim)
        }
        .fileImporter(isPresented: $importing, allowedContentTypes: Self.m3uTypes) { result in
            switch result {
            case let .success(fileURL):
                do {
                    let (n, count) = try store.importFile(fileURL, name: name)
                    done(n, count)
                } catch {
                    self.error = error.localizedDescription
                }
            case let .failure(e):
                error = e.localizedDescription
            }
        }
    }

    private func field<Content: View>(_ label: String, @ViewBuilder _ content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label).font(.caption.weight(.bold)).tracking(1).foregroundColor(Theme.textMuted)
            content()
                .padding(.horizontal, 12)
                .padding(.vertical, 10)
                .background(RoundedRectangle(cornerRadius: 12).fill(Theme.surface))
                .overlay(RoundedRectangle(cornerRadius: 12).stroke(Theme.border))
        }
    }

    private func submit() {
        error = nil
        success = nil
        busy = true
        Task {
            defer { busy = false }
            do {
                let (n, count) = try await store.addPlaylist(name: name, url: url)
                done(n, count)
            } catch {
                self.error = error.localizedDescription
            }
        }
    }

    private func done(_ listName: String, _ count: Int) {
        error = nil
        success = "«\(listName)» añadida con \(count) canales"
        name = ""
        url = ""
        onAdded?()
    }
}

struct WelcomeView: View {
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 22) {
                BrandTitle(size: 34)
                VStack(alignment: .leading, spacing: 6) {
                    Text("Tu televisión, a tu manera").font(.largeTitle.weight(.heavy))
                    Text("Añade el enlace de tu lista M3U o importa el archivo. Se guarda solo en este dispositivo.")
                        .foregroundColor(Theme.textMuted)
                }
                AddPlaylistForm()
                    .padding(18)
                    .background(RoundedRectangle(cornerRadius: 20).fill(Theme.surface.opacity(0.6)))
                    .overlay(RoundedRectangle(cornerRadius: 20).stroke(Theme.border))
            }
            .padding(22)
            .frame(maxWidth: 640)
            .frame(maxWidth: .infinity)
        }
        .background(Theme.background.ignoresSafeArea())
    }
}
