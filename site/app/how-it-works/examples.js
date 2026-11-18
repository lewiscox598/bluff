// Real examples for the How it works page (task P4-04): short passages from Hansard, reused under the Open
// Parliament Licence v3.0. Each is labelled "possible", with a hand-written note in the way Bluff writes one.
//
// Sources, read on 18 November 2026:
// - Words: checked character by character against Parliament's own Hansard data service
//   (hansard-api.parliament.uk), which serves the Official Report text. The hansard.parliament.uk pages and
//   the licence's own page on parliament.uk refused automated reads (HTTP 403), so the page addresses below
//   follow Hansard's address pattern and were not opened. For Lewis: open each link and the licence page by
//   eye before this goes live (the page's Draft block says so).
// - Licence: the OPL v3.0 text as published by SPDX (https://spdx.org/licenses/OPL-UK-3.0.html), and the
//   statement in Hansard's own daily issues that they "may be reproduced under the terms of the Open
//   Parliament licence". The licence asks for the attribution statement below, with a link where possible,
//   and no suggestion that Parliament endorses the use. It does not cover personal data.
// Picked to be about policy, not people: no passage names or attacks a person. Speakers are shown by role,
// house and date only, with no name or party (card defamation is legal risk 4); the Hansard link lets anyone
// check. Naming speakers is Lewis's call after the solicitor.
export const OPL_ATTRIBUTION = 'Contains Parliamentary information licensed under the Open Parliament Licence v3.0.';
export const OPL_URL = 'https://www.parliament.uk/site-information/copyright-parliament/open-parliament-licence/';

export const EXAMPLES = [
  {
    kind: 'slippery slope',
    quote: 'It is a slippery slope that the Government have started on with EVs, and if the system progresses to cover petrol and diesel vehicles, it will be a hell of a lot worse for a lot of people.',
    reason: 'It may take for granted that a charge on electric cars will spread to petrol and diesel, without showing why that next step would follow.',
    role: 'An MP', house: 'House of Commons', date: '18 March 2026', debate: 'Fuel Duty', column: 'volume 782, column 885',
    url: 'https://hansard.parliament.uk/Commons/2026-03-18/debates/76C1AE5B-B546-4C4E-BCA9-88639050614A/FuelDuty#contribution-81DBC960-4E4E-4CC0-940A-87A2252F731B',
  },
  {
    kind: 'false dilemma',
    quote: 'Intellectual property either belongs to its creator or it does not; there is no halfway house.',
    reason: 'It may leave out options in between, such as licensing or payment schemes.',
    role: 'A member of the House of Lords', house: 'House of Lords', date: '19 May 2026', debate: 'King’s Speech', column: 'volume 856, column 319',
    url: 'https://hansard.parliament.uk/Lords/2026-05-19/debates/9B9FB90B-6A43-4100-8BBD-BA2E33C169F9/KingSSpeech#contribution-89E0E32A-6DB0-4F5F-A7F1-86CCE47BE387',
  },
  {
    kind: 'appeal to popularity',
    quote: 'The British people know what they want—they tell us often enough.',
    reason: 'What people want may be assumed rather than shown, so their support may be standing in for the evidence.',
    role: 'An MP', house: 'House of Commons', date: '25 June 2025', debate: 'Criminal Justice', column: 'volume 769, column 1146',
    url: 'https://hansard.parliament.uk/Commons/2025-06-25/debates/4328F5CE-EC40-4668-BCFF-2A434293CEE4/CriminalJustice#contribution-9E718CD9-36AB-46D7-81A1-206AF8FF84B1',
  },
  {
    kind: 'post hoc',
    quote: 'Since 2019, we have taken 138,000 weapons off our streets, and violent crime has fallen by 44% since we took office in 2010…',
    reason: 'A fall that came after a change of government may be credited to it, without ruling out other causes or longer trends.',
    role: 'A minister', house: 'House of Commons', date: '23 May 2024', debate: 'Business of the House', column: 'volume 750, column 1074',
    url: 'https://hansard.parliament.uk/Commons/2024-05-23/debates/C52D3989-077A-4399-8E91-EB312A43EA86/BusinessOfTheHouse#contribution-74DCDF4C-BB30-4119-B593-C79E7DAC06F0',
  },
  {
    kind: 'appeal to emotion',
    quote: '…I have three grandchildren, and if we do not do something now, they will never forgive us.',
    reason: 'Feelings about the next generation may be doing the work that evidence for the investment would do.',
    role: 'A member of the House of Lords', house: 'House of Lords', date: '22 July 2025', debate: 'Great British Energy: Nuclear Development', column: 'volume 848',
    url: 'https://hansard.parliament.uk/Lords/2025-07-22/debates/0CE9E270-5293-4F76-8AB1-352B21183B91/GreatBritishEnergyNuclearDevelopment#contribution-FD5E1E23-C849-4D33-81DF-E75467F73B0A',
  },
];
