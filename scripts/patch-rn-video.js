/**
 * react-native-video creates ExoPlayer with extension renderers turned off.
 * Turn them on so the FFmpeg audio decoder (android/app/build.gradle) is used
 * for audio the device cannot decode itself, such as MP2 on SD channels.
 * Runs on postinstall; does nothing when already patched.
 */
const fs = require('fs');
const path = require('path');

const file = path.join(
  __dirname,
  '..',
  'node_modules/react-native-video/android/src/main/java/com/brentvatne/exoplayer/ReactExoplayerView.java',
);
if (!fs.existsSync(file)) process.exit(0);
const src = fs.readFileSync(file, 'utf8');
const off = 'EXTENSION_RENDERER_MODE_OFF';
if (src.includes(off)) {
  fs.writeFileSync(file, src.replace(off, 'EXTENSION_RENDERER_MODE_ON'));
  console.log('react-native-video: extension renderers enabled (FFmpeg audio)');
}
