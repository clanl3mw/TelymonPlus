// swift-tools-version: 6.0
// Telymon+ para iPhone/iPad: app nativa en SwiftUI, compilada con xtool (https://github.com/xtool-org/xtool).
import PackageDescription

let package = Package(
    name: "TelymonPlus",
    platforms: [.iOS(.v17)],
    products: [
        .library(name: "TelymonPlus", targets: ["TelymonPlus"]),
    ],
    targets: [
        // M3U reader and downloader: Foundation only, so its tests also run on Linux (`swift test`)
        .target(name: "TelymonCore"),
        // VLC engine (VideoLAN, LGPL 2.1), arm64 only: created by scripts/fetch-vlckit.sh
        .binaryTarget(name: "MobileVLCKit", path: "Vendor/MobileVLCKit.xcframework"),
        // The iOS app (SwiftUI, AVKit + VLC)
        .target(name: "TelymonPlus", dependencies: ["TelymonCore", "MobileVLCKit"]),
        .testTarget(name: "TelymonCoreTests", dependencies: ["TelymonCore"]),
    ],
    swiftLanguageModes: [.v5]
)
