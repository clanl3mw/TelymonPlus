import TelymonCore
import AVKit
import Combine
import MobileVLCKit
import SwiftUI

enum Engine: Equatable {
    /// AVPlayer: HLS, AirPlay, Picture in Picture
    case native
    /// Built-in VLC (MobileVLCKit): MPEG-TS and almost any other format
    case vlc

    var label: String { self == .vlc ? "VLC" : "iPhone" }
}

/// Plays one channel with AVPlayer or the built-in VLC engine and reports loading / errors.
@MainActor
final class PlayerModel: ObservableObject {
    let player = AVPlayer()
    private(set) lazy var vlc: VLCMediaPlayer = VLCMediaPlayer()
    @Published private(set) var engine: Engine = .native
    @Published var loading = true
    @Published var failed: String?
    @Published private(set) var paused = false

    private var channel: Channel?
    private var choice: PlayerChoice = .auto
    private var bag = Set<AnyCancellable>()
    private var itemSub: AnyCancellable?
    private var vlcPoll: Timer?
    private var vlcStarted = Date()

    init() {
        player.automaticallyWaitsToMinimizeStalling = true
        player.publisher(for: \.timeControlStatus)
            .receive(on: RunLoop.main)
            .sink { [weak self] s in
                guard let self, self.engine == .native else { return }
                if s == .playing { self.loading = false }
            }
            .store(in: &bag)
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .moviePlayback)
        try? AVAudioSession.sharedInstance().setActive(true)
    }

    /// Formats the iPhone player handles well; the rest goes straight to VLC in automatic mode.
    static func preferredEngine(for url: String, choice: PlayerChoice) -> Engine {
        switch choice {
        case .vlc: return .vlc
        case .native: return .native
        case .auto:
            let path = (URL(string: url)?.path ?? url).lowercased()
            let nativeExts = [".m3u8", ".mp4", ".m4v", ".mov", ".mp3", ".aac", ".m4a"]
            return nativeExts.contains { path.hasSuffix($0) } ? .native : .vlc
        }
    }

    func play(_ channel: Channel, choice: PlayerChoice, force: Engine? = nil) {
        self.channel = channel
        self.choice = choice
        start(force ?? Self.preferredEngine(for: channel.url, choice: choice))
    }

    /// Switch engine for the current channel (the "VLC / iPhone" button).
    func toggleEngine() {
        guard channel != nil else { return }
        start(engine == .vlc ? .native : .vlc)
    }

    func retry() {
        start(engine)
    }

    private func start(_ e: Engine) {
        guard let channel else { return }
        stopEngines()
        engine = e
        loading = true
        failed = nil
        paused = false
        guard let url = URL(string: channel.url) else {
            failed = "El enlace de este canal no es válido."
            loading = false
            return
        }
        switch e {
        case .native: startNative(url, channel.headers)
        case .vlc: startVLC(url, channel.headers)
        }
    }

    private func startNative(_ url: URL, _ headers: [String: String]) {
        var options: [String: Any] = [:]
        if !headers.isEmpty {
            // Widely used AVURLAsset option for per-request headers (User-Agent, Referer…)
            options["AVURLAssetHTTPHeaderFieldsKey"] = headers
        }
        let item = AVPlayerItem(asset: AVURLAsset(url: url, options: options))
        item.preferredForwardBufferDuration = 8
        itemSub = item.publisher(for: \.status)
            .receive(on: RunLoop.main)
            .sink { [weak self] status in
                guard let self, self.engine == .native, status == .failed else { return }
                if self.choice == .auto {
                    // The iPhone player can't play it: hand over to VLC without asking
                    self.start(.vlc)
                } else {
                    self.loading = false
                    self.failed = "El reproductor del iPhone no puede con este canal. Prueba con VLC."
                }
            }
        player.replaceCurrentItem(with: item)
        player.play()
    }

    private func startVLC(_ url: URL, _ headers: [String: String]) {
        let media = VLCMedia(url: url)
        media.addOption(":network-caching=1500")
        for (name, value) in headers {
            switch name.lowercased() {
            case "user-agent": media.addOption(":http-user-agent=\(value)")
            case "referer", "referrer": media.addOption(":http-referrer=\(value)")
            default: break
            }
        }
        vlc.media = media
        vlc.play()
        vlcStarted = Date()
        vlcPoll = Timer.scheduledTimer(withTimeInterval: 0.4, repeats: true) { [weak self] _ in
            Task { @MainActor in self?.pollVLC() }
        }
    }

    private func pollVLC() {
        guard engine == .vlc, failed == nil else { return }
        switch vlc.state {
        case .error:
            fail("No se pudo reproducir este canal. Puede que esté caído o no esté disponible ahora.")
            return
        case .ended:
            fail("El canal ha dejado de emitir.")
            return
        default:
            break
        }
        // On live streams VLC keeps reporting "buffering" while it plays, so look at the output itself:
        // a video picture on screen, or the clock moving (radio / audio-only channels).
        if vlc.hasVideoOut || vlc.time.intValue > 0 || vlc.state == .paused {
            loading = false
        } else if loading, Date().timeIntervalSince(vlcStarted) > 30 {
            fail("El canal no responde. Puede que esté caído o no esté disponible ahora.")
        }
    }

    private func fail(_ message: String) {
        vlcPoll?.invalidate()
        vlcPoll = nil
        vlc.stop()
        loading = false
        failed = message
    }

    func togglePause() {
        switch engine {
        case .native:
            if player.timeControlStatus == .paused { player.play() } else { player.pause() }
            paused = player.timeControlStatus == .paused
        case .vlc:
            if vlc.isPlaying { vlc.pause(); paused = true } else { vlc.play(); paused = false }
        }
    }

    private func stopEngines() {
        itemSub = nil
        player.pause()
        player.replaceCurrentItem(with: nil)
        vlcPoll?.invalidate()
        vlcPoll = nil
        if vlc.media != nil { vlc.stop() }
    }

    func stop() {
        stopEngines()
        channel = nil
    }
}

/// System video controller: native controls, AirPlay and Picture in Picture.
struct NativeSurface: UIViewControllerRepresentable {
    let player: AVPlayer

    func makeUIViewController(context: Context) -> AVPlayerViewController {
        let vc = AVPlayerViewController()
        vc.player = player
        vc.allowsPictureInPicturePlayback = true
        vc.canStartPictureInPictureAutomaticallyFromInline = true
        vc.videoGravity = .resizeAspect
        return vc
    }

    func updateUIViewController(_ vc: AVPlayerViewController, context: Context) {
        if vc.player !== player { vc.player = player }
    }
}

/// The view VLC draws its video into.
struct VLCSurface: UIViewRepresentable {
    let player: VLCMediaPlayer

    func makeUIView(context: Context) -> UIView {
        let v = UIView()
        v.backgroundColor = .black
        player.drawable = v
        return v
    }

    func updateUIView(_ v: UIView, context: Context) {
        if (player.drawable as? UIView) !== v { player.drawable = v }
    }
}

struct PlayerView: View {
    @EnvironmentObject private var store: AppStore
    @Environment(\.dismiss) private var dismiss
    @StateObject private var model = PlayerModel()
    let list: [Channel]
    @State var index: Int
    /// "Reproducir con VLC" from the channel list
    var forceEngine: Engine?
    @State private var overlay = true
    @State private var hideTask: Task<Void, Never>?

    private var channel: Channel { list[index] }

    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()
            switch model.engine {
            case .native: NativeSurface(player: model.player).ignoresSafeArea()
            case .vlc:
                VLCSurface(player: model.vlc)
                    .ignoresSafeArea()
                    .contentShape(Rectangle())
                    .onTapGesture { showOverlay() }
            }

            if model.loading, model.failed == nil {
                VStack(spacing: 10) {
                    ProgressView().tint(Theme.accent).scaleEffect(1.6)
                    Text(model.engine == .vlc ? "Cargando con VLC…" : "Cargando…")
                        .font(.footnote).foregroundColor(Theme.textMuted)
                }
            }
            if let failed = model.failed { errorBox(failed) }

            VStack {
                if overlay || model.engine == .native || model.failed != nil { topBar }
                Spacer()
                if model.engine == .vlc, overlay, model.failed == nil { vlcControls }
            }
            .animation(.easeInOut(duration: 0.2), value: overlay)
        }
        .onAppear {
            start(force: forceEngine)
            showOverlay()
        }
        .onChange(of: index) { _, _ in
            start(force: nil)
            showOverlay()
        }
        .onDisappear { model.stop() }
        .statusBarHidden()
    }

    private func start(force: Engine?) {
        store.markWatched(channel.id)
        model.play(channel, choice: store.player, force: force)
    }

    private func zap(_ delta: Int) {
        index = (index + delta + list.count) % list.count
    }

    /// VLC has no system controls: show ours for a few seconds after each tap.
    private func showOverlay() {
        overlay = true
        hideTask?.cancel()
        hideTask = Task {
            try? await Task.sleep(nanoseconds: 4_000_000_000)
            if !Task.isCancelled { overlay = false }
        }
    }

    private var topBar: some View {
        HStack(spacing: 12) {
            Button { dismiss() } label: {
                Image(systemName: "chevron.down").font(.title3.weight(.bold))
            }
            ChannelLogo(url: channel.logo, name: channel.name, size: 36)
            VStack(alignment: .leading, spacing: 1) {
                Text(channel.group.uppercased())
                    .font(.caption2.weight(.bold)).foregroundColor(Theme.accent).lineLimit(1)
                Text(channel.name).font(.headline).lineLimit(1)
            }
            Spacer(minLength: 4)
            Button { zap(-1) } label: { Image(systemName: "chevron.left") }
            Button { zap(1) } label: { Image(systemName: "chevron.right") }
            Button { store.toggleFavorite(channel.id) } label: {
                Image(systemName: store.favorites.contains(channel.id) ? "star.fill" : "star")
                    .foregroundColor(store.favorites.contains(channel.id) ? Theme.favorite : .white)
            }
            Button {
                model.toggleEngine()
                showOverlay()
            } label: {
                Text(model.engine.label).font(.caption.weight(.heavy))
                    .padding(.horizontal, 8).padding(.vertical, 4)
                    .background(Capsule().fill(model.engine == .vlc ? Color(hex: 0xFF8800) : Theme.primary))
            }
            .accessibilityLabel(model.engine == .vlc ? "Reproduciendo con VLC. Cambiar al del iPhone" : "Reproduciendo con el iPhone. Cambiar a VLC")
        }
        .font(.title3)
        .foregroundColor(.white)
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        .background(LinearGradient(colors: [.black.opacity(0.75), .clear], startPoint: .top, endPoint: .bottom))
    }

    private var vlcControls: some View {
        HStack(spacing: 40) {
            Button { zap(-1); showOverlay() } label: { Image(systemName: "backward.end.fill") }
            Button { model.togglePause(); showOverlay() } label: {
                Image(systemName: model.paused ? "play.fill" : "pause.fill").font(.largeTitle)
            }
            Button { zap(1); showOverlay() } label: { Image(systemName: "forward.end.fill") }
        }
        .font(.title2)
        .foregroundColor(.white)
        .padding(.vertical, 18)
        .frame(maxWidth: .infinity)
        .background(LinearGradient(colors: [.clear, .black.opacity(0.75)], startPoint: .top, endPoint: .bottom))
    }

    private func errorBox(_ message: String) -> some View {
        VStack(spacing: 14) {
            Text(channel.name).font(.title3.weight(.heavy))
            Text(message).font(.subheadline).foregroundColor(Theme.textMuted).multilineTextAlignment(.center)
            HStack {
                if model.engine == .native {
                    Button("Probar con VLC") { model.toggleEngine() }.buttonStyle(.borderedProminent).tint(Theme.primary)
                }
                Button("Reintentar") { model.retry() }.buttonStyle(.bordered)
                Button("Siguiente") { zap(1) }.buttonStyle(.bordered)
            }
        }
        .padding(22)
        .background(RoundedRectangle(cornerRadius: 18).fill(Theme.background.opacity(0.94)))
        .overlay(RoundedRectangle(cornerRadius: 18).stroke(Theme.border))
        .padding(24)
        .foregroundColor(.white)
    }
}
