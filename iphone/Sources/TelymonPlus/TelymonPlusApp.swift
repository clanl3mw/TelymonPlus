import TelymonCore
import SwiftUI

@main
struct TelymonPlusApp: App {
    @StateObject private var store = AppStore()
    @State private var importMessage: String?

    var body: some Scene {
        WindowGroup {
            Group {
                if store.playlists.isEmpty {
                    WelcomeView()
                } else {
                    HomeView()
                }
            }
            .environmentObject(store)
            .preferredColorScheme(.dark)
            .tint(Theme.accent)
            // .m3u opened from Files / Safari / "Share → Telymon+"
            .onOpenURL { url in
                guard url.isFileURL else { return }
                do {
                    let (name, count) = try store.importFile(url)
                    importMessage = "«\(name)» añadida con \(count) canales"
                } catch {
                    importMessage = error.localizedDescription
                }
            }
            .alert(importMessage ?? "", isPresented: Binding(
                get: { importMessage != nil },
                set: { if !$0 { importMessage = nil } }
            )) {
                Button("Aceptar", role: .cancel) {}
            }
        }
    }
}
