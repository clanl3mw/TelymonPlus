import TelymonCore
import SwiftUI

/// Telymon+ palette (same as src/theme/colors.ts of the TV app).
enum Theme {
    static let background = Color(hex: 0x0B0F19)
    static let surface = Color(hex: 0x121826)
    static let surfaceRaised = Color(hex: 0x1A2233)
    static let border = Color(hex: 0x2B3444)
    static let primary = Color(hex: 0x2563EB)
    static let accent = Color(hex: 0x60A5FA)
    static let text = Color.white
    static let textMuted = Color(hex: 0x94A3B8)
    static let textDim = Color(hex: 0x64748B)
    static let danger = Color(hex: 0xEF4444)
    static let favorite = Color(hex: 0xFBBF24)
}

extension Color {
    init(hex: UInt32) {
        self.init(
            red: Double((hex >> 16) & 0xFF) / 255,
            green: Double((hex >> 8) & 0xFF) / 255,
            blue: Double(hex & 0xFF) / 255
        )
    }
}

/// "Telymon+" wordmark with the blue plus.
struct BrandTitle: View {
    var size: CGFloat = 28
    var body: some View {
        (Text("Telymon").foregroundColor(Theme.text) + Text("+").foregroundColor(Theme.primary))
            .font(.system(size: size, weight: .heavy, design: .rounded))
    }
}

/// Channel logo with initials as fallback.
struct ChannelLogo: View {
    let url: String?
    let name: String
    var size: CGFloat = 44

    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: size * 0.22).fill(Theme.background)
            if let url, let u = URL(string: url) {
                AsyncImage(url: u) { phase in
                    switch phase {
                    case let .success(img): img.resizable().scaledToFit().padding(size * 0.1)
                    default: initials
                    }
                }
            } else {
                initials
            }
        }
        .frame(width: size, height: size)
    }

    private var initials: some View {
        Text(String(name.split(separator: " ").prefix(2).compactMap(\.first)).uppercased())
            .font(.system(size: size * 0.34, weight: .bold))
            .foregroundColor(Theme.textMuted)
    }
}
