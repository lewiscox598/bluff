# Competitor analysis (P4-24)

For Lewis, to set pricing and tiers. Research only: nothing here changes a price or a page. Recommendations are marked as such; the decisions are yours.

Read on 29 November 2026 with web search and fetch, unless a line says 18 November (the earlier price scan, kept outside the repo, whose figures are reused only where they were not re-read). No accounts, installs or purchases. Prices are copied from the source named next to them. "$" means the page showed a dollar sign; "not public" means a price sits behind a sign-in or a sales call. Nothing in design/research was used.

## Summary

- **Nobody does what Bluff does.** Across 24 products profiled (and about 10 smaller ones checked), none combines live tab audio, notes on reasoning shown within seconds, and "possible, never a verdict". The live tools check facts; the fallacy tools work on text or finished videos, on demand, and give scores or verdicts.
- **The two closest threats:**
  - **InTruth**, a Chrome extension that listens to tab audio live (10,000 users). It is free if you bring your own AI keys, or $7 a month without. It checks facts only and deliberately ignores rhetoric. FactLens does the same live fact-checking at $5 a month, but has 14 users.
  - **BSmeter**, which names fallacies in YouTube and TikTok videos and scores each claim ($3.99 or $8.99 a month). It has almost no users.

  Either could add the other half. Bluff's lead is the combination plus the careful wording, not one feature.
- **Other gaps Bluff fills:** no rival offers the fair version (steelman), a question to ask, or a practise mode that comments on the reasoning in your own speech. Speaking coaches judge delivery (pace, filler words), not argument.
- **Rival prices cluster at £5 to £9 a month.** Fallacy and bias tools: $3.99 to $10. Live transcription, the nearest "listening" cost model, costs more: Otter Pro is $16.99 a month for 20 hours. Yearly plans run at 4 to 8 months of the monthly price.
- **The 20-hour cap decides the price.** At £0.43 per listening hour, a user who uses all 20 hours costs £8.60 a month. After VAT and Stripe fees, a plan needs to cost at least £12.99 to cover that, and £14.99 to cover the £0.54 worst case. £4.99 loses £4.93 on such a user, and £9.99 loses £1.04.
- **Recommended (option A):** two tiers.
  - Bluff at £6.99 a month (£69.99 a year) with 8 hours.
  - Bluff Plus at £14.99 a month (£169.99 a year) with the full 20 hours.
  - The one free hour with no card from the trial design (docs/FREE_TRIAL.md).

  Every plan stays above cost for a user at the cap, even at the worst-case cost.

## 1. Direct rivals: tools that flag fallacies, bias or spin

### Fallacy and argument tools

**BSmeter** ([bsmeter.ai](https://bsmeter.ai), [pricing](https://bsmeter.ai/pricing))
- **What it does:** pulls the claims out of a video and scores each from 0 to 100. Names rhetorical moves and fallacies, such as straw man and false dilemma.
- **Platforms:** Chrome and Firefox extensions, an Android app and a web tool. Works with YouTube, TikTok, Instagram, X, Facebook and podcasts.
- **Live or not:** it says it flags weak claims "as the video plays". Whether it reads the transcript or the audio is not confirmed. The 18 November scan found live streams are analysed only after the broadcast.
- **Price:**
  - Free: 1 analysis a day on the web, 3 in the extension, videos up to 30 minutes.
  - Basic: $3.99 a month (50 a day, 60 minutes).
  - Premium: $8.99 a month (150 a day, 3 hours).
  - No trial.
- **Reviews:** about 5 Chrome users and 1 Firefox user, from a search snippet. No ratings found.
- **Positioning:** "an uncensored meter", with a sarcastic "Roast" mode.
- **Does what Bluff does not:** fact-checks with sources, gives credibility scores, AI narration, transcript export, skips sponsor segments.

**InTruth** ([site](https://intruth-beta.vercel.app/), [Chrome Web Store](https://chromewebstore.google.com/detail/intruth/ikmpglbpcdoapfelcbfpoaddmhmaaocg))
- **What it does:** listens to live audio from videos and broadcasts in the browser, transcribes it with Deepgram, and labels claims from True to False or Unverifiable. It works out who said each claim. No fallacies: it "filters out rhetoric".
- **Platform:** Chrome. Live.
- **Price:** two ways to pay, side by side.
  - The extension is free if you bring your own AI keys: the listing says "requires users to provide their own AI API key", and a [press piece of 15 July](https://www.gadgetreview.com/?p=393908) says "No subscription".
  - The site sells a beta at $7 a month, "22¢ a day for unlimited use", with "no api key needed".
  - In the reviews the developer points people with no key to the paid beta (25 July and 13 August), and users mention paying $7 a month.
  - The $7 is charged on the developer's own site, not through the store, so aggregators such as ExtScope report "no paid features".
- **Reviews:** 10,000 users, 3.9 out of 5 from 69 ratings, last updated 10 August ([reviews](https://chromewebstore.google.com/detail/intruth/ikmpglbpcdoapfelcbfpoaddmhmaaocg/reviews); [chrome-stats](https://chrome-stats.com/d/ikmpglbpcdoapfelcbfpoaddmhmaaocg) and [ExtScope](https://www.extscope.org/extension/ikmpglbpcdoapfelcbfpoaddmhmaaocg) show the same figures for 23 to 29 November). A search snippet showing 20,000 users and 36 ratings came from an old or faulty crawl. Themes:
  - Confusion over having to supply your own API key, and hidden costs.
  - It transcribes but shows no verdicts.
  - People like the idea and ask for TikTok Live.
- **Positioning:** "Fact-check political speech as it happens."
- **Does what Bluff does not:** true or false verdicts, speaker attribution, "speaker conviction" analysis, outlet bias labels, 16 languages (claimed).

**FactLens: Live Fact Checker** ([Chrome Web Store](https://chromewebstore.google.com/detail/gaehhhejkanjgmjnfpkemmelcnmcnjoo), [factlens.pro](https://factlens.pro), [Product Hunt](https://www.producthunt.com/products/factlens-live-fact-checking-for-chrome))
- **What it does:** captures the tab's audio with Chrome's tab capture, sends it to a transcription provider you choose, and checks claims live against web sources. It also checks images, memes, posts and selected text. No fallacy detection.
- **Verdicts:** True, Mostly True, Misleading, False, Unverified, Opinion and "Larping".
- **Platform:** Chrome, English only. Live.
- **Price:** a 7-day free trial, then $5 a month or $50 a year (shown as down from $15 and $180). It renews automatically. You bring your own provider keys, which stay on the device.
- **Reviews:** 14 users, 5.0 from 2 ratings, last updated 23 August.
- **Positioning:** "Fact check anything you watch, as you watch it."
- **Does what Bluff does not:** verdicts backed by evidence with links, speaker names and reports, claim history, trusted and blocked source lists, a choice of AI and transcription providers.

**Receipts / LogicLens** ([thelogiclens.com](https://thelogiclens.com/), [App Store GB](https://apps.apple.com/gb/app/receipts-fact-check/id6794138947))
- **What it does:** you share a post, article, screenshot or short video and get a verdict with sources ("Checks Out", "Mixed Bag", "Opinions, Not Facts"). It flags 80+ kinds of persuasion and reasoning problems, including fallacies and loaded language.
- **Platforms:** iPhone, Chrome, Discord and Reddit bots. On demand. No audio input mentioned.
- **Price:**
  - UK App Store: £4.99 and £8.99, or £49.00 and £99.00 (periods not labelled).
  - Web: $49 or $99 a year as a founding offer, normally $69 or $109.
  - Free: 15 analyses a day, 100 a month ([The Register, 13 November](https://www.theregister.com/a/5309876)).
- **Reviews:** too few for a rating. The iPhone app launched on 11 November.
- **Positioning:** "Stop the Spin. Spot the BS." "Stubbornly non-partisan."
- **Does what Bluff does not:** verdicts and fact-checks, drafts a reply for you, works on screenshots and short videos, a 30-day "Info Diet" dashboard.
- **Note:** the strongest-funded direct rival seen. It is on demand, not live.

**HowTrue** ([howtrue.app](https://howtrue.app/))
- **What it does:** paste a video link and get one 0 to 100 truth score, combining fact accuracy with "how it's said" (fallacies, loaded framing, false certainty, manufactured urgency). A check takes about 90 seconds.
- **Platforms:** web, plus a Chrome extension that shows scores on video thumbnails. On demand.
- **Price:** credit packs that never expire.
  - $9 for 20 credits, $29 for 80, $79 for 250.
  - Quick first-pass reads are free.
- **Reviews:** none found.
- **Positioning:** "Know how true a video is before you give it an hour."
- **Does what Bluff does not:** scores before you watch, tracks each speaker's record over time, channel audits, an API.

**LogicalFallacies.org** ([pricing](https://www.logicalfallacies.org/pricing.html), [upgrade](https://www.logicalfallacies.org/tools/account/upgrade.php))
- **What it does:** fallacy and bias checker for pasted text, plus a Writing Lab, quizzes and a library.
- **Platform:** web. On demand.
- **Price:**
  - Free: short texts, 3 quizzes a day.
  - Pro: $8 a month (Claude Opus in place of Sonnet, 10,000+ characters in place of 1,500).
  - Educator Pack: $39 one-off.
- **Reviews:** none found.
- **Positioning:** "Tools, references, and teaching resources for clearer thinking."
- **Does what Bluff does not:** classroom material, feedback on your own writing.

**Rhetoric Audit** ([Chrome Web Store](https://chromewebstore.google.com/detail/rhetoric-audit/oikodkfpppakpnkkkodbiffaihbnoofd))
- **What it does:** a button on news articles opens a panel scoring bias, propaganda, 24 fallacy types and omissions, quoting the text.
- **Platform:** Chrome. On demand, text only.
- **Price:** free. 30 analyses a day with an account, 10 without.
- **Reviews:** 11 users, 5.0 from 1 rating.
- **Positioning:** "Forensic Media Evaluation."
- **Does what Bluff does not:** a propaganda score, and spotting what an article leaves out.

**ReProof.AI, "Live Debate" mode** ([Product Hunt](https://www.producthunt.com/products/reproof-ai))
- **What it does:** a Christian apologetics tool whose live teleprompter "captures and transcribes arguments in real-time" with "21+ logical fallacy detection" and suggested rebuttals ([listing](https://seofai.com/?p=26055)).
- **Price:** full pricing is not public. A free tier of 3 questions an hour, per a third party ([source](https://learnofchrist.com/resources/reproof-ai)).
- **Reviews:** user numbers not confirmed. One critical review raises consent and privacy worries about Live Debate.
- **Note:** the only other live fallacy detection found, in a religious niche. It argues back rather than staying neutral.

**ArgueResolver: Who's Right?** ([App Store US](https://apps.apple.com/us/app/-/id6753915561))
- **What it does:** records an in-person argument, transcribes it, detects fallacies and weak reasoning, then gives a verdict on who is right and a compromise.
- **Platform:** iPhone. The analysis comes after recording, not live.
- **Price:** $6.99 and $49.99; whether these are one-off or subscriptions is not stated.
- **Reviews:** 4.7 from 22 ratings. Themes: recordings went missing (since fixed); a user charged $50 for an app that did not work.
- **Positioning:** "Record, transcribe, resolve."
- **Note:** its pipeline is the nearest to Bluff's, but it settles personal rows and gives verdicts.

**Rhetro** ([App Store US](https://apps.apple.com/us/app/id6751085582))
- **What it does:** a critical-thinking trainer. 22 lessons, a daily fallacy challenge, and instant analysis of pasted or scanned text with suggestions for a stronger argument.
- **Platforms:** iPhone and Mac. On demand, no audio.
- **Price:** free, then Pro at $4.99 a month or $39.99 a year.
- **Reviews:** 5.0 from 4 ratings.
- **Positioning:** "Trains you to spot arguments designed to sway you."

### Bias and spin tools for news

**Ground News** ([App Store GB](https://apps.apple.com/gb/app/ground-news/id1324203419), [subscribe](https://ground.news/subscribe))
- **What it does:** shows the bias, reliability and ownership of the outlets covering each story. Its "Blindspot" shows stories one side barely covers. Its free Chrome extension has about 30,000 users and 4.0 from 52 ratings (search snippet).
- **Platforms:** iPhone, Android and web. On demand.
- **Price, UK App Store:**
  - Pro: £0.99 a month or £9.99 a year.
  - Premium: £4.99 a month, or £29.99 to £44.99 a year.
  - Vantage: £8.99 a month, or £87.99 to £99.99 a year.
  - Vantage has a 7-day trial that converts to yearly ([third party, read 6 September](https://www.readless.app/blog/ground-news-pricing-free-vs-paid-2026)).
- **Reviews:** App Store GB 4.6 from 3,300 ratings; Trustpilot 4.1 from 238 ([link](https://www.trustpilot.com/review/ground.news)). Themes:
  - People like seeing every side.
  - Billing after cancelling is the commonest complaint.
  - Some crashes.
- **Positioning:** "See every side of every story."

**Biasly** ([pricing](https://biasly.com/pricing/news-memberships/))
- **What it does:** a left-to-right Bias Meter for articles and outlets, and charts on politicians' positions.
- **Platforms:** web, Android and Chrome. On demand.
- **Price:**
  - Free: 3 checks.
  - Premium: $5 a month or $29.90 a year (50 checks a month).
  - Pro: $10 a month (100 checks; the yearly price is shown as both $50 and $99.99).
  - 10-day trial with no card.
- **Reviews:** none found.

**AllSides** ([App Store GB](https://apps.apple.com/gb/app/allsides-balanced-news/id1535521873))
- **What it does:** left, centre and right headlines side by side, and 800+ outlet ratings.
- **Price:** not confirmed, because the site blocked automated reading.
- **Reviews:** App Store GB 5.0 from 7 ratings.

**NewsGuard** ([newsguardtech.com](https://www.newsguardtech.com/))
- **What it does:** journalist-written reliability ratings for news sites, shown on search results and feeds, and a new AI news assistant.
- **Price:** sources disagree: $4.95 or $8 a month, with a 14-day trial ([third party](https://www.itechguides.com/products/newsguard/)).

**Price point note.** InTruth and FactLens both let users bring their own AI keys, which moves the running cost onto the user. Bluff cannot do that and keep one simple price, so it will look dearer than "free with your own key". The site should say that no keys or setup are needed.
- **Reviews:** about 248 reviews on its Firefox add-on ([link](https://addons.mozilla.org/firefox/addon/newsguard/)).

**Smaller ones checked** (too little traction to profile):
- **Fallacy Detector**, a Chrome extension with 25 users, free.
- **FactCheck AI**, a Chrome extension with 12 users that fact-checks tab audio live.
- **Who's Right**, debate duels on iPhone, 1 Product Hunt upvote.
- **Rhetoriq**, which checks text against 16 fallacies for about €0.025 to €0.05 a credit.
- **Skeptic Reader** and **BS-Detector**, both on Product Hunt.
- Several open-source live fallacy prototypes on GitHub, none shipped.
- **The Factual** was folded into Yahoo News in 2022 ([Axios](https://www.axios.com/2022/09/06/yahoo-factual-credibility-ratings)).

## 2. Neighbours

**Fact-checking.**
- **Factiverse** ([factiverse.ai](https://www.factiverse.ai/)) now sells claim detection to AI labs, defence and media. Prices are not public, and there is no consumer product.
- **Full Fact AI** ([fullfact.org/ai](https://fullfact.org/ai/)) is licensed to over 40 fact-checking organisations. It splits live TV and podcasts into sentences and filters out claims that cannot be checked, close in shape to Bluff's two-step check. Prices are not public.
- **ClaimBuster** ([idir.uta.edu/claimbuster](https://idir.uta.edu/claimbuster)) is a free research API. Whether it is still active in 2026 is not confirmed.

None sells to consumers, so the consumer live fact-check space holds only InTruth, FactLens and FactCheck AI.

**Live transcription** (the nearest model for paying by listening time):
- **Otter.ai** ([pricing](https://otter.ai/pricing)):
  - Free: 300 minutes a month, 30 minutes per conversation.
  - Pro: $16.99 a month, or $8.33 a month billed yearly, for 1,200 minutes (20 hours).
  - Business: $30 a month for unlimited minutes.
  - Trustpilot 4.5 from 976 reviews, praising support.
- **Tactiq** ([pricing](https://tactiq.io/pricing)):
  - A Chrome extension that reads meeting audio in the tab, built much like Bluff.
  - 4.9 from 4,700 ratings and over 1,000,000 users.
  - Free: 10 transcripts a month.
  - Pro: $8 a month billed yearly, with unlimited transcripts but only 10 AI credits.
  - At the limit, transcription carries on and only the AI pauses. That is worth copying: Bluff's analysis costs more than its transcript.
- **Notta** (18 November): Pro $8.17 a month billed yearly for 30 hours.

**Argument mapping.** Kialo Edu ([kialo-edu.com](https://www.kialo-edu.com/)) maps pros and cons as trees and is "free and always will be". Schools expect critical-thinking tools to be free.

**Speech and interview coaching** (for practise mode):
- **Yoodli** ([pricing](https://yoodli.ai/pricing)):
  - Free: 5 sessions for life.
  - Pro: $8 a month billed yearly (10 role-plays a week).
  - Advanced: $20 a month (unlimited).
  - It caps sessions, not minutes.
- **Orai** ([App Store GB](https://apps.apple.com/gb/app/orai-ai-public-speaking-coach/id1203178170)):
  - £12.99 a month, £49.99 a year or £99.99 for life.
  - 4.5 from 426 ratings.
  - It scores delivery: filler words, pace and energy.
- **Big Interview** ([pricing](https://www.biginterview.com/pricing)) sells fixed passes: $39 for 30 days, $99 for 3 months, $299 for life. Its one Trustpilot review complains about an undisclosed renewal.
- **Poised** ([pricing](https://www.poised.com/pricing)) gives live meeting feedback for $19 a month. Its page footer says 2022, so it may not be active.

None of these comments on the reasoning in an answer.

## 3. Comparison

| Product | Live | Input | Reasoning or fallacies | Verdict or score | From (monthly) | Users or ratings |
|---|---|---|---|---|---|---|
| **Bluff** | Yes, tab audio | Any tab | Yes, 12 fallacies plus other kinds | No, "possible" only | Not set | Pre-launch |
| InTruth | Yes, tab audio | Browser video | No, facts only | True to False | Free with own keys, or $7 | 10,000; 3.9 (69) |
| FactLens | Yes, tab audio | Tab, images, text | No, facts only | True to False | $5 after 7-day trial | 14; 5.0 (2) |
| BSmeter | Partly | Video links | Yes | 0 to 100 per claim | $3.99 | ~5 |
| Receipts / LogicLens | No | Posts, articles, short video | Yes, 80+ kinds | Yes | £4.99 | New |
| HowTrue | No | Video links | Yes | 0 to 100 truth score | $9 for 20 credits | Not found |
| LogicalFallacies.org | No | Pasted text | Yes | Not stated | $8 | Not found |
| Rhetoric Audit | No | Articles | Yes, 24 types | Scores | Free | 11 |
| ReProof.AI Live Debate | Yes, microphone | Speech | Yes, 21+ | Argues back | Not public | Not confirmed |
| ArgueResolver | No, after recording | Microphone | Yes | Who is right | $6.99 | 4.7 (22) |
| Rhetro | No | Text | Yes | No | $4.99 | 5.0 (4) |
| Ground News | No | News | Outlet bias | Outlet ratings | £0.99 | 4.6 (3,300) |
| Biasly | No | Articles | Bias | Bias score | $5 | Not found |
| Otter.ai | Yes | Meetings | No | No | $16.99 (20 h) | 4.5 (976) |
| Tactiq | Yes, tab audio | Meetings | No | No | $8 yearly | 4.9 (4,700) |
| Yoodli | Partly | Your speech | Delivery | Scores | $8 yearly | 4.7 (8) |
| Orai | No | Your speech | Delivery | Scores | £12.99 | 4.5 (426) |

## 4. Where Bluff is clearly different

1. **Live notes on reasoning, in the tab, within seconds.** InTruth and FactLens are live but check facts. ReProof is live but argues for one side. The rest work on demand.
2. **"Possible, never a verdict."** Nearly every rival scores, rates or rules: InTruth, BSmeter, HowTrue, LogicLens, ArgueResolver. Bluff's wording is a real difference and a legal choice (no truth judgements). It needs saying plainly in marketing, because users may expect a score.
3. **The fair version and a question to ask.** Found nowhere else.
4. **Practise mode on reasoning.** Coaching apps judge delivery, and debate apps judge school formats. None comments on the argument in an interview answer.
5. **Notes beyond fallacies without fact-checking:** question dodging, claims or numbers with no reason given, loaded words, slogans.

## 5. Gaps and risks

- **Close to "possible fallacy, live, in the tab":**
  - **InTruth** has the live tab capture and 10,000 users. Adding a fallacy prompt would be a small step.
  - **BSmeter** names fallacies and claims to work as a video plays.
  - **ReProof.AI** already does live fallacy detection, in a niche.

  Expect a copy within months of launch. The lasting differences are the careful wording, the quality of notes (the two-step check), and the fair version.
- **Users may want verdicts.** InTruth's reviewers complain when it shows no verdict. Some visitors will see "possible" as weak. The site must explain why Bluff does not rule.
- **Billing trust is the commonest complaint** in this space: Ground News (charged after cancelling), Big Interview (renewal not disclosed), ArgueResolver ($50 for a broken app). A no-card free hour and an easy cancel are an advantage. They also fit the 2027 subscription rules noted in docs/FREE_TRIAL.md.
- **Price expectations are low.** Fallacy and bias tools sit at £5 to £9, and some are free (Rhetoric Audit, Kialo, Ground News' extension). Bluff costs more to run than any text tool, because it pays for every listening hour.
- **Features Bluff lacks that rivals use as selling points:**
  - Short-video and screenshot input (LogicLens).
  - Scoring a video before you watch it (HowTrue).
  - Speaker history (HowTrue, InTruth).
  - Outlet bias labels (InTruth, Ground News).
  - Languages other than English (InTruth claims 16).

  None is needed for launch. Short-form input is already researched as a later phone feature.

## 6. Pricing and tier options

**Basis.**
- **Cost:** £0.43 per listening or practise hour. That is $0.54 at the 18 November rate of £1 = $1.316, and the practise figure is the same.
- **Worst case:** £0.54 an hour, to cover a rise in vendor prices or exchange rates.
- **Cap:** listening and practise share the approved 20-hour monthly cap.
- **Price paid:** shelf prices include 20% VAT.
- **Fees:** Stripe card fee 1.5% + 20p, Stripe Billing 0.7%, and Managed Payments about 3.5% (your estimate, 16 November). That is 5.7% + 20p per charge.
- **Typical user:** 7 hours a month, assumed (6 listening plus 1 practise).
- **Not included:** the fixed running cost of about £24 a month, app store commission, refunds.
- **Working:** monthly net = price / 1.2 − (5.7% of price + 20p). Yearly plans: one charge a year, net divided by 12.

**Why the 20 hours matter.** A user at the full cap costs £8.60 a month (£10.80 at the worst case).

| Monthly price | Net after VAT and fees | Margin, user at the 20 h cap | Hours before a loss |
|---|---|---|---|
| £4.99 | £3.67 | −£4.93 | 8.5 |
| £9.99 | £7.56 | −£1.04 | 17.6 |
| £12.99 | £9.88 | £1.28 | 23.0 |
| £14.99 | £11.44 | £2.84 | 26.6 |

### Option A (recommended): two tiers, with the 20 hours only on the higher one

| Tier | Price | Hours a month | Margin at the cap | At worst-case cost | At typical use |
|---|---|---|---|---|---|
| Free | £0 | 1 hour once, no card (docs/FREE_TRIAL.md) | Costs £0.43 once | £0.54 | |
| Bluff | £6.99 a month | 8 | £1.79 (34%) | £0.91 | £2.22 |
| Bluff, yearly | £69.99 (17% off) | 8 | £1.07 (24%) | £0.19 | |
| Bluff Plus | £14.99 a month | 20 | £2.84 (25%) | £0.64 | £8.43 |
| Bluff Plus, yearly | £169.99 (5% off) | 20 | £2.38 (22%) | £0.18 | |

**Why.**
- £6.99 sits inside the band where rivals are priced: InTruth $7, BSmeter $8.99, LogicLens £4.99 to £8.99, LogicalFallacies $8.
- 8 hours covers the typical user.
- Heavy users get the approved 20 hours at a price that pays for them, still below Otter's $16.99 for 20 hours.
- Features can be the same on both tiers. Then the only difference is hours, which is easy to explain and fair.

**Risk.** The Plus yearly discount is small, because a deeper one would lose money on full-cap users.

### Option B: one tier with the full 20 hours

- **Plans:** £14.99 a month or £169.99 a year, plus the free hour. Same margins as Bluff Plus above.
- **For:** simplest, and keeps the approved cap for everyone.
- **Against:** about twice the price of every direct rival, for a typical user who needs a third of the hours.

### Option C: one cheaper tier with a lower cap

- **Plans:** £7.99 a month or £84.99 a year (11% off), with 10 hours, plus the free hour.
- **Margins:**
  - At the cap: £1.70 (28%), or £0.60 at the worst case.
  - Yearly at the cap: £1.18, or £0.08 at the worst case.
  - Typical use: £2.99.
- **For:** in the rival band with one plan.
- **Against:** it means lowering the 20-hour cap you approved on 14 November, and it gives heavy users nowhere to go.

**In every option:**
- Listening stops at the cap until the next month, as the API does today.
- A student price can follow later, once the costs are known. Otter and Notta give 20% to 50% off.
- Show prices with VAT included, which is what UK buyers expect. This is still open from 16 November.
