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
- **Guía de programación (EPG)** en Android TV: «ahora en emisión» en cada canal, «Ahora / Después» en el
  reproductor y una **Guía TV** en parrilla para moverse con el mando. Detalles más abajo.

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

## Guía de programación (EPG)

- **De dónde sale:** del enlace `url-tvg` / `x-tvg-url` de la cabecera `#EXTM3U` de la lista. En «Mis listas»
  se puede poner otro enlace XMLTV (`.xml` o `.xml.gz`), que tiene prioridad.
- **Cómo se lee:** en Kotlin (`android/.../epg/`), en streaming y fuera del hilo de JS, para que guías de
  decenas de MB no bloqueen la tele. Se queda solo con los canales de la lista y con 6 h hacia atrás y 48 h
  hacia delante. El gzip se detecta por el contenido, no por la extensión.
- **Emparejado de canales:** primero por `tvg-id` (sin distinguir mayúsculas); si no, por nombre, ignorando
  tildes, prefijos de país (`ES:`, `ES |`) y calidades (`HD`, `FHD`, `4K`…), contra los `display-name` de la guía.
- **Caché:** se guarda en la tele (`files/epg/<lista>.json`) y se renueva sola cada 12 h, mostrando mientras
  tanto la copia guardada. «Actualizar guía» en «Mis listas» la fuerza.
- **Dónde se ve:**
  - Tarjetas de canal: programa actual y barra de progreso.
  - Reproductor: «Ahora» (con lo que queda) y «Después»; botón «▦ Guía».
  - «▦ Guía TV» en el menú lateral: parrilla de 2 h con los canales de la categoría abierta. Al llegar al borde
    con ◀ ▶ la parrilla se mueve una hora; OK abre el canal; arriba se ven los detalles del programa.
- En iOS/tvOS la guía no aparece hasta que se implemente su parte nativa.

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
src/epg/                   Guía de programación: caché por canal, ahora/después, celdas de la parrilla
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
(cd android && ./gradlew :app:testReleaseUnitTest)   # tests del servidor QR y del lector XMLTV
npx tsc --noEmit  # tipos
npm run android   # en un emulador o una tele conectada por adb
```

## iOS / Apple TV (siguiente fase)

El proyecto ya incluye la carpeta `ios/` con los objetivos de iPhone/iPad y tvOS de `react-native-tvos`.
Hace falta un Mac con Xcode: `cd ios && bundle install && bundle exec pod install`, y añadir los iconos de `brand/`.
