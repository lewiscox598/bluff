// The Android playback capture flag (task P4-15), off unless prebuild runs with BLUFF_ANDROID_CAPTURE=on. Off, it
// changes nothing at all. On, it adds exactly:
// - the permission FOREGROUND_SERVICE_MEDIA_PROJECTION (FOREGROUND_SERVICE and RECORD_AUDIO are already there
//   for the microphone, and playback capture uses RECORD_AUDIO too);
// - the service com.lewiscox.bluff.capture.PlaybackCaptureService, not exported, foregroundServiceType
//   mediaProjection;
// - the two Gradle projects in native/android (capture-core, tested; capture-service, not yet built).
// test/android-capture.test.ts checks the prebuild output.
const { AndroidConfig, withAndroidManifest, withAppBuildGradle, withSettingsGradle } = require('expo/config-plugins');

const PERMISSION = 'android.permission.FOREGROUND_SERVICE_MEDIA_PROJECTION';
const SERVICE = 'com.lewiscox.bluff.capture.PlaybackCaptureService';
const SETTINGS = [
  "include ':bluff-capture-core'",
  "project(':bluff-capture-core').projectDir = new File(rootDir, '../native/android/capture-core')",
  "include ':bluff-capture-service'",
  "project(':bluff-capture-service').projectDir = new File(rootDir, '../native/android/capture-service')",
].join('\n');
const DEPENDENCY = "    implementation project(':bluff-capture-service')";
const isOn = (env = process.env) => env.BLUFF_ANDROID_CAPTURE === 'on';

function withAndroidCapture(config) {
  if (!isOn()) return config;
  config = withAndroidManifest(config, (c) => {
    const manifest = c.modResults.manifest;
    manifest['uses-permission'] = manifest['uses-permission'] || [];
    for (const name of ['android.permission.FOREGROUND_SERVICE', PERMISSION]) {
      if (!manifest['uses-permission'].some((p) => p.$['android:name'] === name)) manifest['uses-permission'].push({ $: { 'android:name': name } });
    }
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(c.modResults);
    app.service = (app.service || []).filter((s) => s.$['android:name'] !== SERVICE);
    app.service.push({ $: { 'android:name': SERVICE, 'android:exported': 'false', 'android:foregroundServiceType': 'mediaProjection' } });
    return c;
  });
  config = withSettingsGradle(config, (c) => {
    if (!c.modResults.contents.includes(SETTINGS)) c.modResults.contents += `\n${SETTINGS}\n`;
    return c;
  });
  return withAppBuildGradle(config, (c) => {
    if (!c.modResults.contents.includes(DEPENDENCY)) {
      c.modResults.contents = c.modResults.contents.replace(/^dependencies\s*\{\s*$/m, (m) => `${m}\n${DEPENDENCY}`);
      if (!c.modResults.contents.includes(DEPENDENCY)) throw new Error('with-android-capture: no dependencies block in app/build.gradle');
    }
    return c;
  });
}

module.exports = withAndroidCapture;
module.exports.isOn = isOn;
module.exports.PERMISSION = PERMISSION;
module.exports.SERVICE = SERVICE;
