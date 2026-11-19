// The iPhone capture flag and its native core (task P4-16). One test per risk:
// - the flag changing the app when it is off;
// - the flag on adding more than intended: an extra permission or wording, an entitlement, an App Group or an
//   extension target (ScreenCaptureKit captures in the app's own process, so none is needed);
// - the Swift tests comparing against stale bytes (the fixtures must still be what src/pcm.ts makes);
// - the uncompiled ScreenCaptureKit draft being built by anything, or audio being written to disk.
// The Swift tests themselves (resampling, chunking, start and stop, the handoff, the memory budget) run with
// xcodebuild on the iPhone 17 Pro simulator: see native/ios/BluffCaptureCore/Package.swift.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { FIXTURE_DIR, fixtures } from '../scripts/capture-fixture.ts';
import { plist, prebuild, read } from './prebuild.ts';

const made: string[] = [];
after(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); });
const build = (env: Record<string, string>) => { const d = prebuild('ios', env); made.push(d); return d; };

const MIC = 'Bluff listens to the speech you choose, to write notes beside weak steps in the argument.';
const POD = "pod 'BluffCaptureCore', :path => '../native/ios/BluffCaptureCore'";

test('the Swift fixtures are still exactly what src/pcm.ts makes', () => {
  for (const [name, bytes] of fixtures()) assert.ok(Buffer.from(bytes).equals(readFileSync(new URL(name, FIXTURE_DIR))), name);
});

test('off, prebuild is the app as it was; on, it adds only the screen-capture background mode and the core pod', () => {
  const off = build({});
  const on = build({ BLUFF_IOS_CAPTURE: 'on' });
  const info = (d: string) => plist(join(d, 'ios/Bluff/Info.plist'));
  const [a, b] = [info(off), info(on)];

  // Off: nothing of the capture anywhere.
  assert.deepEqual(a.UIBackgroundModes, ['audio']);
  assert.doesNotMatch(read(join(off, 'ios/Podfile')), /BluffCaptureCore/);

  // Exactly the permissions and wording intended, the same either way: the microphone's own wording, and the
  // Face ID line expo-secure-store adds. No screen, camera, photo or local network wording.
  for (const p of [a, b]) {
    const usage = Object.fromEntries(Object.entries(p).filter(([k]) => /UsageDescription$/.test(k)));
    assert.deepEqual(Object.keys(usage).sort(), ['NSFaceIDUsageDescription', 'NSMicrophoneUsageDescription']);
    assert.equal(usage.NSMicrophoneUsageDescription, MIC);
  }

  // On: the one Info.plist change.
  assert.deepEqual([...(b.UIBackgroundModes as string[])].sort(), ['audio', 'screen-capture']);
  const { UIBackgroundModes: _a, ...restA } = a; const { UIBackgroundModes: _b, ...restB } = b;
  assert.deepEqual(restB, restA, 'nothing else in Info.plist changes');

  // On: no entitlement at all, so no App Group, and no extension target.
  for (const d of [off, on]) {
    assert.deepEqual(plist(join(d, 'ios/Bluff/Bluff.entitlements')), {});
    const project = read(join(d, 'ios/Bluff.xcodeproj/project.pbxproj'));
    assert.equal((project.match(/isa = PBXNativeTarget;/g) || []).length, 1, 'one target: the app');
    assert.doesNotMatch(project, /app-extension|appex|com\.apple\.security\.application-groups/);
  }

  // On: the core pod, once, inside the app's target.
  const podfile = read(join(on, 'ios/Podfile'));
  assert.equal(podfile.split(POD).length - 1, 1);
  assert.match(podfile, /use_expo_modules!\n\s+pod 'BluffCaptureCore'/);
});

test('the ScreenCaptureKit draft is never built, and the core writes no audio to disk', () => {
  const native = new URL('../native/ios/', import.meta.url).pathname;
  const swift = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? swift(join(dir, e.name)) : e.name.endsWith('.swift') ? [join(dir, e.name)] : []);
  const files = swift(native);
  assert.ok(files.length >= 7, 'the core and its tests are found');
  for (const f of files) assert.doesNotMatch(read(f), /import ScreenCaptureKit|import ReplayKit/, f);
  const draft = read(join(native, 'ScreenCaptureKitDraft/ScreenCaptureKitCapture.swift.draft'));
  assert.match(draft, /^\/\/ DRAFT, NEVER COMPILED/);
  assert.match(read(join(native, 'BluffCaptureCore/BluffCaptureCore.podspec')), /s\.source_files = 'Sources\/BluffCaptureCore\/\*\*\/\*\.swift'/);

  const sources = files.filter((f) => f.includes('/Sources/'));
  for (const f of sources) {
    const text = read(f);
    assert.doesNotMatch(text, /AVAudioFile|ExtAudioFile|AudioFileCreate|FileHandle|OutputStream/, `${f}: no audio files`);
    if (!f.endsWith('SharedContainer.swift')) assert.doesNotMatch(text, /\.write\(to:|createFile/, `${f}: only the handoff writes files`);
  }
});
