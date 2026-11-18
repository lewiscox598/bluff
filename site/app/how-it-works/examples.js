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
    quote: 'The unions—Labour’s own paymasters, for crying out loud—the Financial Times, and even the renewables sector: everyone knows that we must have a change in the electric vehicle mandate.',
    reason: 'A list of groups that agree may be standing in for the reasons the mandate should change.',
    role: 'An MP', house: 'House of Commons', date: '18 March 2026', debate: 'Fuel Duty', column: 'volume 782',
    url: 'https://hansard.parliament.uk/Commons/2026-03-18/debates/76C1AE5B-B546-4C4E-BCA9-88639050614A/FuelDuty#contribution-E6D65915-49AC-4987-A717-A57AA97D8FD8',
  },
  {
    kind: 'post hoc',
    quote: '…we are already seeing results. Since the start of this Parliament, knife crime has fallen by 8% and knife homicides are down 27% to their lowest level in a decade',
    reason: 'Falls that came after the policy began may be presented as caused by it, without ruling out other causes or longer trends.',
    role: 'A minister', house: 'House of Commons', date: '23 March 2026', debate: 'Knife Crime', column: 'volume 783',
    url: 'https://hansard.parliament.uk/Commons/2026-03-23/debates/E2B84F06-FF5F-47FD-84F3-5190A1433351/KnifeCrime#contribution-E93FC08C-86AB-4C89-B7C8-0BAA6585886C',
  },
  {
    kind: 'appeal to emotion',
    quote: '…I have three grandchildren, and if we do not do something now, they will never forgive us.',
    reason: 'Feelings about the next generation may be doing the work that evidence for the investment would do.',
    role: 'A member of the House of Lords', house: 'House of Lords', date: '22 July 2025', debate: 'Great British Energy: Nuclear Development', column: 'volume 848',
    url: 'https://hansard.parliament.uk/Lords/2025-07-22/debates/0CE9E270-5293-4F76-8AB1-352B21183B91/GreatBritishEnergyNuclearDevelopment#contribution-FD5E1E23-C849-4D33-81DF-E75467F73B0A',
  },
];
