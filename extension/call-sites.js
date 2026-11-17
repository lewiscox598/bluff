// Live calls and meetings (task L-01; bluff-eval/legal-risk-research.md, item 1): Bluff does not listen to
// them. On a call, the other people have not agreed to being recorded, and in many places (and under the
// interception rules the research lists) everyone would need to. So the extension refuses to start on these
// sites, by default and with no override in this version. The web app's tab sharing uses the same list later.
//
// One list, matched on the address's host (and, for a few sites where calls share a host with other pages,
// the start of its path). A site matches itself and its subdomains, so "zoom.us" covers app.zoom.us and
// us02web.zoom.us, but never a look-alike such as zoom.us.example.com or notzoom.us.

export const CALL_SITE_REASON = 'Bluff doesn’t listen to live calls, where everyone would need to agree to being recorded.';

// [site, path prefix or null, what it is]. A site matches itself and every subdomain.
export const CALL_SITES = [
  ['meet.google.com', null, 'Google Meet'],
  ['duo.google.com', null, 'Google Duo'],
  ['voice.google.com', null, 'Google Voice'],
  ['zoom.us', null, 'Zoom'],
  ['zoom.com', null, 'Zoom'],
  ['zoomgov.com', null, 'Zoom for Government'],
  ['teams.microsoft.com', null, 'Microsoft Teams'],
  ['teams.live.com', null, 'Microsoft Teams (free)'],
  ['teams.cloud.microsoft', null, 'Microsoft Teams'],
  ['web.skype.com', null, 'Skype'],
  ['webex.com', null, 'Webex'],
  ['whereby.com', null, 'Whereby'],
  ['meet.jit.si', null, 'Jitsi Meet'],
  ['8x8.vc', null, 'Jitsi (8x8)'],
  ['discord.com', null, 'Discord'],
  ['discordapp.com', null, 'Discord'],
  ['web.whatsapp.com', null, 'WhatsApp'],
  ['web.telegram.org', null, 'Telegram'],
  ['messenger.com', null, 'Messenger'],
  ['facebook.com', '/messages', 'Messenger on Facebook'],
  ['facebook.com', '/groupcall', 'Facebook group calls'],
  ['instagram.com', '/direct', 'Instagram messages and calls'],
  ['facetime.apple.com', null, 'FaceTime'],
  ['app.slack.com', null, 'Slack (huddles)'],
  ['app.chime.aws', null, 'Amazon Chime'],
  ['bluejeans.com', null, 'BlueJeans'],
  ['gotomeeting.com', null, 'GoTo Meeting'],
  ['app.goto.com', null, 'GoTo'],
  ['meet.goto.com', null, 'GoTo Meeting'],
  ['app.ringcentral.com', null, 'RingCentral'],
  ['v.ringcentral.com', null, 'RingCentral Video'],
  ['around.co', null, 'Around'],
  ['app.gather.town', null, 'Gather'],
];

// True if the address is a live-call or meeting site on the list. Anything that is not a web address is not.
export function isCallSite(url) {
  let u;
  try { u = new URL(url); } catch { return false; }
  if (!['https:', 'http:'].includes(u.protocol)) return false;
  const host = u.hostname.toLowerCase().replace(/\.$/, '');
  const path = u.pathname.toLowerCase();
  return CALL_SITES.some(([site, prefix]) => (host === site || host.endsWith(`.${site}`))
    && (prefix === null || path === prefix || path.startsWith(`${prefix}/`)));
}
