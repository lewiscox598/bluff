// The Android playback capture flag and its native core (task P4-15). One test per risk:
// - the flag changing the app when it is off;
// - the flag on adding more than intended: any permission but FOREGROUND_SERVICE_MEDIA_PROJECTION, a service that
//   is exported or of another type, or a second service;
// - the native audio path (Java, capture-core) not giving the API the bytes src/pcm.ts gives. Its JUnit tests run
//   here on JDK 17 with a stand-in for JUnit (offline-junit/), until Gradle can run the real one.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { prebuild, read } from './prebuild.ts';

const made: string[] = [];
after(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); });
const build = (env: Record<string, string>) => { const d = prebuild('android', env); made.push(d); return d; };

const permissions = (xml: string) => [...xml.matchAll(/<uses-permission android:name="([^"]+)"/g)].map((m) => m[1]).sort();
const services = (xml: string) => [...xml.matchAll(/<service [^>]*\/>/g)].map((m) => m[0]);

test('off, the manifest is the app as it was; on, it adds only the media projection permission and service', () => {
  const off = read(join(build({}), 'android/app/src/main/AndroidManifest.xml'));
  const onDir = build({ BLUFF_ANDROID_CAPTURE: 'on' });
  const on = read(join(onDir, 'android/app/src/main/AndroidManifest.xml'));

  assert.doesNotMatch(off, /MEDIA_PROJECTION|mediaProjection|PlaybackCapture/);
  assert.deepEqual(permissions(on), [...permissions(off), 'android.permission.FOREGROUND_SERVICE_MEDIA_PROJECTION'].sort(), 'exactly one permission more');
  assert.ok(permissions(off).includes('android.permission.RECORD_AUDIO'), 'playback capture uses the microphone permission the app already has');

  const added = services(on).filter((s) => !services(off).includes(s));
  assert.deepEqual(added, ['<service android:name="com.lewiscox.bluff.capture.PlaybackCaptureService" android:exported="false" android:foregroundServiceType="mediaProjection"/>']);
  assert.equal(on.replace(/\s*<uses-permission android:name="android.permission.FOREGROUND_SERVICE_MEDIA_PROJECTION"\/>/, '').replace(/\s*<service android:name="com.lewiscox.bluff.capture.PlaybackCaptureService"[^>]*\/>/, ''), off, 'nothing else in the manifest changes');

  assert.match(read(join(onDir, 'android/settings.gradle')), /project\(':bluff-capture-core'\)\.projectDir = new File\(rootDir, '\.\.\/native\/android\/capture-core'\)/);
  assert.match(read(join(onDir, 'android/app/build.gradle')), /^dependencies \{\n {4}implementation project\(':bluff-capture-service'\)/m);
});

const JDK = '/opt/homebrew/opt/openjdk@17/bin';
test('the native audio path: capture-core\'s JUnit tests on JDK 17', { skip: existsSync(join(JDK, 'javac')) ? false : 'JDK 17 is not installed' }, () => {
  const core = new URL('../native/android/capture-core/', import.meta.url).pathname;
  const java = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? java(join(dir, e.name)) : e.name.endsWith('.java') ? [join(dir, e.name)] : []);
  const out = mkdtempSync(join(tmpdir(), 'bluff-java-'));
  made.push(out);
  const compile = spawnSync(join(JDK, 'javac'), ['-Xlint:all', '-Werror', '-d', out, ...java(join(core, 'src')), ...java(join(core, 'offline-junit'))], { encoding: 'utf8' });
  assert.equal(compile.status, 0, compile.stderr);
  const fixtures = new URL('../native/ios/BluffCaptureCore/Tests/BluffCaptureCoreTests/Fixtures', import.meta.url).pathname;
  const run = spawnSync(join(JDK, 'java'), ['-cp', out, `-Dbluff.fixtures=${fixtures}`, 'org.junit.Assert', 'com.lewiscox.bluff.capture.CaptureCoreTest'], { encoding: 'utf8', timeout: 120_000 });
  assert.equal(run.status, 0, run.stdout + run.stderr);
  assert.match(run.stdout, /junit-standin passed 6 failed 0/);
});

test('the capture service is marked as not yet compiled, and nothing in the Android code writes audio to disk', () => {
  const root = new URL('../native/android/', import.meta.url).pathname;
  const service = read(join(root, 'capture-service/src/main/java/com/lewiscox/bluff/capture/PlaybackCaptureService.kt'));
  assert.match(service, /^\/\/ NOT YET COMPILED/);
  const sources = [service, ...['Downsampler', 'CaptureSession', 'Json'].map((n) => read(join(root, `capture-core/src/main/java/com/lewiscox/bluff/capture/${n}.java`)))];
  for (const text of sources) assert.doesNotMatch(text, /FileOutputStream|MediaRecorder|openFileOutput|Files\.write|RandomAccessFile/);
});
