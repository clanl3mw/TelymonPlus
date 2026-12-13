#!/bin/bash
# Fetches the official MobileVLCKit (VideoLAN, LGPL 2.1) and leaves an iPhone-only (arm64)
# copy at Vendor/MobileVLCKit.xcframework, which Package.swift links as a binary target.
# Run it once before `xtool dev` (from WSL/Linux or macOS). The download is cached in ~/vendor/vlckit.
set -euo pipefail

VERSION=3.7.5
FILE=MobileVLCKit-3.7.5-a213fd11-6de05adc.tar.xz
SHA256=a76f7a6cfcde4209b56f943e6e18400659d8a7a93ff482f8b1d059468d11e6be
URL="https://download.videolan.org/pub/cocoapods/prod/$FILE"

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CACHE="$HOME/vendor/vlckit"
OUT="$ROOT/Vendor/MobileVLCKit.xcframework"

mkdir -p "$CACHE"
if [ ! -f "$CACHE/$FILE" ]; then
  echo "Descargando MobileVLCKit $VERSION (222 MB)…"
  curl -fL --progress-bar -o "$CACHE/$FILE.part" "$URL"
  mv "$CACHE/$FILE.part" "$CACHE/$FILE"
fi
echo "$SHA256  $CACHE/$FILE" | sha256sum -c -

SRC="$CACHE/x/MobileVLCKit-binary/MobileVLCKit.xcframework/ios-arm64_armv7_armv7s/MobileVLCKit.framework"
if [ ! -d "$SRC" ]; then
  rm -rf "$CACHE/x" && mkdir -p "$CACHE/x"
  tar -xJf "$CACHE/$FILE" -C "$CACHE/x"
fi

rm -rf "$OUT"
FW="$OUT/ios-arm64/MobileVLCKit.framework"
mkdir -p "$FW"
cp -r "$SRC/Headers" "$SRC/Modules" "$SRC/Info.plist" "$FW/"

# Keep only the arm64 slice of the universal binary (no lipo on Linux, so a tiny fat-Mach-O reader).
python3 -I - "$SRC/MobileVLCKit" "$FW/MobileVLCKit" <<'PY'
import struct, sys
src, dst = sys.argv[1], sys.argv[2]
with open(src, "rb") as f:
    data = f.read()
magic, count = struct.unpack(">II", data[:8])
if magic != 0xCAFEBABE:
    sys.exit("not a universal binary")
CPU_ARM64 = 0x0100000C
for i in range(count):
    cpu, sub, off, size, align = struct.unpack(">iiIII", data[8 + i * 20: 28 + i * 20])
    if cpu == CPU_ARM64:
        with open(dst, "wb") as o:
            o.write(data[off:off + size])
        print(f"arm64: {size / 1e6:.1f} MB")
        break
else:
    sys.exit("arm64 slice not found")
PY

cat > "$OUT/Info.plist" <<'EOF'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>AvailableLibraries</key>
	<array>
		<dict>
			<key>LibraryIdentifier</key>
			<string>ios-arm64</string>
			<key>LibraryPath</key>
			<string>MobileVLCKit.framework</string>
			<key>SupportedArchitectures</key>
			<array>
				<string>arm64</string>
			</array>
			<key>SupportedPlatform</key>
			<string>ios</string>
		</dict>
	</array>
	<key>CFBundlePackageType</key>
	<string>XFWK</string>
	<key>XCFrameworkFormatVersion</key>
	<string>1.0</string>
</dict>
</plist>
EOF
cp "$CACHE/x/MobileVLCKit-binary/COPYING.txt" "$ROOT/Vendor/MobileVLCKit-COPYING.txt"
echo "Listo: $OUT"
