// Sharing a tab's audio in the web app (task P4-08; docs/PHASE4_PLAN.md, "Web app"). Browser-side, with the
// browser's objects passed in, so it runs the same in the page and in the tests (which use stand-ins: no real
// capture, no audio device).
//
// getDisplayMedia asks for a tab with its audio: the picker favours tabs (displaySurface 'browser'), leaves out
// this page (selfBrowserSurface 'exclude'), whole screens and system audio (monitorTypeSurfaces and systemAudio
// 'exclude'). It must come from a click, and CaptureController.setFocusBehavior('no-focus-change') must be
// called within a second, so the shared tab does not take the focus away from the listening page. Chrome and
// Edge share tab audio; Firefox and Safari do not, so there the page says to use Chrome or Edge.
//
// Live calls and meetings (task L-01): the browser does not tell the page which address was shared, so the
// extension's call-site list cannot be applied directly. The page asks the person to confirm the tab is not a
// live call or meeting before sharing, and refuses a shared tab whose name is a known call service's, as far as
// the browser gives one (best effort; see docs/WEB_APP.md).

export const SHARE_OPTIONS = {
  video: { displaySurface: 'browser' },
  audio: { suppressLocalAudioPlayback: false },
  preferCurrentTab: false,
  selfBrowserSurface: 'exclude',
  systemAudio: 'exclude',
  surfaceSwitching: 'exclude',
  monitorTypeSurfaces: 'exclude',
};

// Names call services give their tabs and shared surfaces (the extension's list, extension/call-sites.js, is by
// address; this is by name, which is all the browser may give here).
export const CALL_NAMES = /\b(google meet|meet\.google\.com|zoom( meeting| workplace|\.us)?|microsoft teams|teams\.microsoft\.com|webex|whereby|jitsi|discord|whatsapp|messenger|facetime|skype|google voice|slack huddle|amazon chime|bluejeans|gotomeeting|ringcentral)\b/i;

export const PROBLEMS = {
  unsupported: 'This browser cannot share a tab’s audio. Use Chrome or Edge on a computer.',
  cancelled: 'No tab was shared. Press Share a tab to choose one.',
  'not-a-tab': 'Bluff can listen to a browser tab only. Press Share a tab, choose the Tab option, and pick the tab.',
  'no-audio': 'The tab was shared without its sound. Press Share a tab again, and tick “Also share tab audio” before you press Share.',
  'call-site': 'Bluff doesn’t listen to live calls, where everyone would need to agree to being recorded. That tab looks like a call or meeting, so it was not shared.',
};

export class ShareProblem extends Error {
  constructor(code) { super(PROBLEMS[code]); this.code = code; }
}

// { audio, label, stop } for the shared tab's audio track, or a ShareProblem. The video track is stopped at
// once: Bluff needs only the sound.
export async function shareTab({ mediaDevices = globalThis.navigator?.mediaDevices, Controller = globalThis.CaptureController } = {}) {
  if (typeof mediaDevices?.getDisplayMedia !== 'function') throw new ShareProblem('unsupported');
  const controller = typeof Controller === 'function' ? new Controller() : null;
  let stream;
  try {
    stream = await mediaDevices.getDisplayMedia({ ...SHARE_OPTIONS, ...(controller ? { controller } : {}) });
  } catch (error) {
    throw new ShareProblem(error?.name === 'NotSupportedError' || error?.name === 'TypeError' ? 'unsupported' : 'cancelled');
  }
  // Within a second of the share, or the browser switches to the shared tab.
  try { controller?.setFocusBehavior?.('no-focus-change'); } catch { /* too late, or not supported: harmless */ }
  const stopAll = () => stream.getTracks().forEach((t) => t.stop());
  const video = stream.getVideoTracks()[0];
  const surface = video?.getSettings?.().displaySurface;
  if (surface && surface !== 'browser') { stopAll(); throw new ShareProblem('not-a-tab'); }
  const audio = stream.getAudioTracks()[0];
  if (!audio) { stopAll(); throw new ShareProblem('no-audio'); }
  const label = String(video?.label ?? '');
  if (CALL_NAMES.test(label)) { stopAll(); throw new ShareProblem('call-site'); }
  video?.stop();
  return { audio, label, stop: stopAll };
}
