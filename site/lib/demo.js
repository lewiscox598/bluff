// The scroll demo on /how-it-works (task P4-04b), as an App Service app setting with a plain value:
//   BLUFF_SCROLL_DEMO   "on" shows the laptop scroll demo; anything else shows the earlier 14-second video,
//                       the default until Lewis's real footage is in (DECISIONS.md, 2026-11-28)
// Read per request: the root layout's connection() renders every page per request.
export const scrollDemoOn = (env = process.env) => env.BLUFF_SCROLL_DEMO === 'on';
