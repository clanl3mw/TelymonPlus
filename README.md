# Telymon+

Reproductor de listas **M3U / IPTV** para **Android TV**, móviles Android y, próximamente, **Apple TV / iPhone / iPad**.
Hecho con React Native TV (`react-native-tvos`), con un único código para todas las plataformas.

## Funciones

- Añadir varias listas M3U por enlace (`http://` o `https://`) y cambiar de una a otra.
- **Añadir la lista desde el móvil con un QR** (en Android TV): la tele muestra un código QR, el móvil
  abre un formulario de Telymon+, pegas el enlace y la lista aparece en la tele. El móvil confirma
  cuántos canales tiene o explica el error. Detalles más abajo.
- Las listas se guardan en caché: la app abre al instante y se actualiza sola cada 12 h (o con «Actualizar»).
- Categorías (`group-title` / `#EXTGRP`), **Favoritos**, **Vistos recientemente** y **Buscar** (sin distinguir acentos ni mayúsculas).
- Navegación completa con el mando: foco azul visible y regreso al canal que estabas viendo.
- Reproductor con ExoPlayer (Media3): HLS, DASH, MPEG-TS y RTSP.
  - ▲▼ o CH+/CH- para cambiar de canal; ATRÁS para salir.
  - Barra de información (logo, categoría, calidad SD/HD/FHD/4K y hora), panel con la lista de canales, modos Ajustar/Rellenar/Estirar.
  - Si un enlace sin extensión falla, se reintenta automáticamente como HLS.
- Lee las cabeceras que exigen algunos proveedores: `#EXTVLCOPT:http-user-agent`, `http-referrer` y la sintaxis `url|User-Agent=…`.
- Admite listas grandes (50.000 canales se procesan en menos de medio segundo).

## Identidad visual

Paleta tomada de `brand/logo.svg`. **Todos los colores de la app están en `src/theme/colors.ts`.**

| Uso | Color |
| --- | --- |
| Fondo | `#0B0F19` |
| Bordes | `#2B3444` |
| Primario (el «+») | `#2563EB` |
| Acento (las ondas) | `#60A5FA` |
| Texto (la «T») | `#FFFFFF` |

Iconos del lanzador (normales, redondos y adaptativos) y banner de Android TV (320×180) en `android/app/src/main/res/`.

## Añadir listas desde el móvil (QR)

Mientras se ve la pantalla de bienvenida o «Mis listas», la tele levanta un pequeño servidor web
**solo en la red local** (`NanoHTTPD`, puerto 8642 o el siguiente libre) y lo apaga al salir de esa pantalla.

- El QR apunta a `http://<ip-de-la-tele>:8642/<clave>`. La clave son 6 caracteres aleatorios que cambian
  cada vez, así que otros dispositivos de la WiFi no pueden enviar listas sin ver la pantalla.
- La misma dirección aparece escrita debajo del QR, por si prefieres teclearla en el navegador.
- Nada pasa por internet ni por servidores externos: el enlace va directo del móvil a la tele.
- Código: `android/.../pairing/` (servidor y módulo nativo), `android/app/src/main/assets/pairing.html`
  (web del móvil), `src/pairing/` y `src/components/PhonePairingCard.tsx` / `QRCode.tsx`.
- En iOS/tvOS la tarjeta del QR no aparece hasta que se implemente la parte nativa.

## Estructura

```
App.tsx                    Navegación (inicio · reproductor · mis listas)
src/theme/                 Paleta y tamaños (escalado para la tele)
src/m3u/parser.ts          Lector M3U tolerante a listas mal formadas
src/m3u/loader.ts          Descarga con tiempo límite y errores claros
src/storage/               Listas, favoritos, recientes y caché (AsyncStorage)
src/screens/               Bienvenida, Inicio, Reproductor, Mis listas
src/components/            Componentes con foco para el mando
src/pairing/               Emparejamiento móvil → tele (QR)
__tests__/                 Tests del lector, del flujo completo y del emparejamiento
android/app/src/test/      Tests JVM del servidor de emparejamiento
```

## Cómo obtener el APK

**Opción A, GitHub (sin instalar nada):** sube el proyecto a un repositorio de GitHub. El flujo
`.github/workflows/android.yml` compila el APK en cada push a `main`. Lo encontrarás en la pestaña
*Actions* → última ejecución → *Artifacts* → `TelymonPlus-apk`.

**Opción B, en tu ordenador:** instala Node 22, JDK 17 y Android Studio (con el SDK 36). Después:

```bash
npm install
cd android && ./gradlew assembleRelease
```

El APK queda en `android/app/build/outputs/apk/release/app-release.apk`.

### Instalarlo en Android TV

1. En la tele: *Ajustes → Preferencias del dispositivo → Información →* pulsa 7 veces en *Compilación* para activar las opciones de desarrollador, y permite *orígenes desconocidos*.
2. Copia el APK con un USB o con la app «Send Files to TV», o instálalo con `adb install app-release.apk`.

> El APK de `release` está firmado con la clave de depuración. Para publicarlo en Google Play hay que crear una clave propia.

## Desarrollo

```bash
npm install
npm test          # tests JS
(cd android && ./gradlew :app:testReleaseUnitTest)   # tests del servidor QR
npx tsc --noEmit  # tipos
npm run android   # en un emulador o una tele conectada por adb
```

## iOS / Apple TV (siguiente fase)

El proyecto ya incluye la carpeta `ios/` con los objetivos de iPhone/iPad y tvOS de `react-native-tvos`.
Hace falta un Mac con Xcode: `cd ios && bundle install && bundle exec pod install`, y añadir los iconos de `brand/`.
