// A helper for the capture tests (tasks P4-15 and P4-16): `expo prebuild --no-install` on a copy of the app in a
// temporary folder, so the real mobile/ never gains ios/ or android/ folders. Expo's template is in
// node_modules, so this runs offline. The caller removes the folder.
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';

const MOBILE = new URL('..', import.meta.url).pathname;
const SKIP = new Set(['node_modules', 'ios', 'android']);

export function prebuild(platform: 'ios' | 'android', env: Record<string, string> = {}): string {
  const dir = mkdtempSync(join(tmpdir(), `bluff-prebuild-${platform}-`));
  cpSync(MOBILE, dir, { recursive: true, filter: (from) => !SKIP.has(relative(MOBILE, from).split('/')[0]) });
  symlinkSync(join(MOBILE, 'node_modules'), join(dir, 'node_modules'));
  const clean = { ...process.env };
  delete clean.BLUFF_IOS_CAPTURE; delete clean.BLUFF_ANDROID_CAPTURE;
  const run = spawnSync('npx', ['expo', 'prebuild', '--platform', platform, '--no-install'], {
    cwd: dir, encoding: 'utf8', timeout: 120_000, env: { ...clean, CI: '1', EXPO_NO_TELEMETRY: '1', ...env },
  });
  if (run.status !== 0) throw new Error(`prebuild ${platform} failed: ${(run.stderr || run.stdout).slice(-400)}`);
  return dir;
}

// A plist as JSON, by macOS's own plutil.
export function plist(path: string): Record<string, unknown> {
  const run = spawnSync('plutil', ['-convert', 'json', '-o', '-', path], { encoding: 'utf8' });
  if (run.status !== 0) throw new Error(`plutil: ${run.stderr}`);
  return JSON.parse(run.stdout);
}

export const read = (path: string) => readFileSync(path, 'utf8');
