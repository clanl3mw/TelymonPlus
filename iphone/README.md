# Telymon+ para iPhone

App nativa en SwiftUI, compilada con [xtool](https://github.com/xtool-org/xtool) desde Linux/WSL (sin Mac).

- Añadir listas pegando el enlace o importando un `.m3u` (Archivos, iCloud Drive o «Compartir → Telymon+").
- Categorías, favoritos, vistos recientemente y búsqueda sin tildes.
- Dos reproductores **dentro de la app**:
  - **iPhone** (AVPlayer): HLS `.m3u8`, AirPlay e imagen en imagen.
  - **VLC** (MobileVLCKit de VideoLAN, LGPL 2.1): MPEG-TS `.ts` y casi cualquier otro formato.
  - En «Automático» (por defecto) cada canal usa el adecuado y, si el del iPhone falla, cambia solo a VLC.

## Estructura

```
iphone/
├── Package.swift               # SwiftPM: TelymonCore + app + MobileVLCKit (binario)
├── xtool.yml, Info.plist       # bundle id, icono, ajustes de iOS
├── Sources/TelymonCore/        # lector M3U y descarga (solo Foundation: se prueba en Linux)
├── Sources/TelymonPlus/        # app: Store/, UI/, Player/
├── Tests/TelymonCoreTests/     # tests del lector M3U
└── scripts/fetch-vlckit.sh     # descarga MobileVLCKit y deja Vendor/ (no va en git)
```

## Compilar e instalar (Windows + WSL, Apple ID gratuito)

Una sola vez:

1. WSL con Ubuntu 24.04, [Swift 6.4](https://swift.org/install/linux) (swiftly) y `sudo apt-get install usbmuxd libimobiledevice-utils`.
2. xtool: `curl -fL "https://github.com/xtool-org/xtool/releases/latest/download/xtool-$(uname -m).AppImage" -o xtool && chmod +x xtool && sudo mv xtool /usr/local/bin/`
3. Descargar Xcode (`.xip`) de developer.apple.com y ejecutar `xtool setup` (modo **1: Password**).
4. En Windows, instalar **Dispositivos Apple** (Microsoft Store) y, como administrador, reenviar su puerto a WSL
   (es la solución del [issue #19](https://github.com/xtool-org/xtool/issues/19); el paso USB con usbipd se corta):
   ```powershell
   New-NetFirewallRule -DisplayName "WSL usbmuxd 27015" -Direction Inbound -InterfaceAlias "vEthernet (WSL (Hyper-V firewall))" -Protocol TCP -LocalPort 27015 -Action Allow
   netsh interface portproxy set v4tov4 listenport=27015 listenaddress=<IP de Windows vista desde WSL> connectport=27015 connectaddress=127.0.0.1
   ```
   La IP es la que da `ip route list default` dentro de WSL.
5. `bash scripts/fetch-vlckit.sh` (descarga 222 MB y deja solo la parte arm64, ~39 MB, en `Vendor/`).

Cada vez (iPhone conectado y desbloqueado):

```bash
USBMUXD_SOCKET_ADDRESS=<IP de Windows>:27015 xtool dev
```

La primera vez, en el iPhone: **Ajustes → Privacidad y seguridad → Modo de desarrollador** y
**Ajustes → General → VPN y gestión de dispositivos → Confiar**. Con un Apple ID gratuito la app
caduca a los 7 días: basta con volver a ejecutar `xtool dev`.

## Tests

`TelymonCore` no depende de iOS, así que sus tests se ejecutan en Linux con un paquete que solo
incluya ese módulo y `Tests/` (`swift test`).
