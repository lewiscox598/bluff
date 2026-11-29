# Marketing plan: a Bluff account for short videos (P4-25)

For Lewis. Recommendations first; every decision is yours. Research was read on 29 November 2026, with sources linked. Not legal advice: the disclosure points are worth a CAP Copy Advice check before launch.

## Recommendations

1. **Run one clearly branded "Bluff" account on TikTok and Instagram.** It posts 30 to 45 second videos that teach one weak step each, with invented speakers. Bluff appears only in the last 5 seconds.
2. **Disclose in three ways, always:**
   - Branding: the Bluff name and mark on the account and in every frame, and a bio that says it is Bluff's account.
   - Promotion: TikTok's "Your brand" (promotional content) setting on every post.
   - AI: the AI label on every video, and "Invented example · AI voices" on screen throughout.
3. **You approve every video before it posts.** First the script, then the finished file. Nothing goes out automatically.
4. **Post through a scheduler**, not a self-built posting app. TikTok's audit lists "a utility tool to help upload contents to the account(s) you or your team manages" as not acceptable, so our own app would probably stay private-only.
5. **Never use real people or parliamentary footage in these videos.** Parliament's recording licence bars "advertising, promotion ... or any other form of publicity for commercial purposes", as well as satire and entertainment. Real politicians' clips also carry the defamation risk noted in legal fix L-03. Invented examples avoid both.
6. **Start at 3 videos a week**, then 5 if quality holds. Test hooks with Instagram's Trial Reels before posting to followers.

## What works now

- **Hooks:**
  - Instagram's head says the first 3 seconds are "super important" ([Shopify](https://www.shopify.com/blog/how-often-post-instagram)).
  - TikTok recommends a hook, body and close, with text on screen "fewer and sooner" ([TikTok](https://ads.tiktok.com/business/en/blog/creative-best-practices-top-performing-ads/)).
  - The samples open with a question on screen and in the voice.
- **Length:** for Reels, 30 to 59 seconds does slightly better than an account's own average (+2.7%), and 3 minutes is the cut-off for reaching non-followers ([Buffer, 2.7M Reels](https://buffer.com/library/instagram-reels-length)). One idea in 30 to 45 seconds fits.
- **Rhythm:** on TikTok, 2 to 5 posts a week gave about 17% more views per post than one a week ([Buffer, 11.4M posts](https://buffer.com/resources/how-often-should-you-post-on-tiktok/)).
- **Formats close to ours:**
  - @abriteedu runs a numbered fallacy series and sells tutoring through the link in its bio.
  - @doss.discourse breaks down real political speech as fallacies (about 200K likes on one video). That is the angle closest to Bluff, but it uses real people, which we avoid.
  - The Paint Explainer (1.95M on YouTube) uses an AI-narrated fallacy explainer.
  - Duolingo shows how a brand teaches while selling: the product is part of the story, not a demo ([TikTok case study](https://ads.tiktok.com/business/en-GB/inspiration/ad-awards-duolingo-case-study)).
- **Carousels:** Instagram is pushing them, and "sends" (shares by direct message) are its measure for reaching non-followers ([Mosseri, 3 November](https://uppbeat.io/blog/creator-news/whats-working-on-instagram-right-now-carousels-and-sends-says-adam-mosseri)). Each video's script can become a 5-slide carousel at no extra cost.

## The rules, and how the plan meets them

| Rule | What it says | How we meet it |
|---|---|---|
| CAP Code 2.1 and 2.3 | Marketing must be "obviously identifiable", with commercial intent clear unless "apparent from the context". On a brand's own account, posts are "generally considered" identifiable and "Ad" is "unlikely to be necessary" ([ASA](https://www.asa.org.uk/advice-online/recognising-ads-brand-owned-and-paid-social-media.html)) | The account is Bluff, the mark is in every frame, and the bio says so. Never posing as an independent educator |
| DMCC Act 2024 | "You must not use hidden advertising on social media"; failing to identify commercial intent is a misleading omission ([gov.uk](https://www.gov.uk/government/publications/what-businesses-need-to-know-about-unfair-commercial-practices/what-businesses-need-to-know-about-unfair-commercial-practices), [CMA207](https://www.gov.uk/government/publications/unfair-commercial-practices-cma207/unfair-commercial-practices)) | As above. No undisclosed paid creators |
| TikTok disclosure | The setting must be on when content "promotes a brand, product, or service". "Your brand" is for your own business ([TikTok](https://ads.tiktok.com/help/article/about-the-content-disclosure-setting-for-creators)) | "Your brand" on every post |
| TikTok AI label | Creators must label AI-generated content showing realistic scenes or people ([guidelines](https://www.tiktok.com/community-guidelines/en/integrity-authenticity)) | The AI label on every post, as the voices are realistic |
| Instagram AI label | Required for "realistic-sounding audio that was digitally created" ([Meta](https://www.meta.com/en-gb/help/artificial-intelligence/1783222608822690/)) | The "AI info" label on every post. The publishing API seems to have no field for it, so check it is set when scheduling |
| Parliamentary footage | Not for advertising, promotion, satire or entertainment (clause 1.2, read through a search snippet; the page refused automated reading) | None used. Hansard text with credit stays allowed under the Open Parliament Licence, but not in these videos |
| Original content | Instagram cuts reach for accounts that mostly post unoriginal or templated content ([Instagram](https://creators.instagram.com/blog/rewarding-original-creators-on-instagram)) | Each script is written fresh for its topic. The template is a style, not repeated content |

## The pipeline

1. **Script.** Claude drafts a script from docs/FALLACIES.md (and docs/BEYOND_FALLACIES.md for dodging and spin): an invented speaker and quote, an explanation saying "may be", a question to ask, and the same Bluff line. Format: `site/scripts/marketing-samples.json`. A test checks each script says "may be", labels the speaker invented, avoids ruling words, and mentions Bluff only in the last line. **You approve the script.**
2. **Voice.** ElevenLabs, a premade British narrator (Alice), with a different premade voice for each invented speaker. Never a voice that imitates a real person. Each line is cached, so re-rendering never pays twice.
3. **Picture.** Each caption state is drawn in Bluff's brand in the silent test browser. The end card is a still of the real on-page B, opened on that video's own invented note, made the same way as the site demo. ffmpeg joins the stills and the audio into a 1080x1920 MP4. Nothing is played on the Mac.
4. **Review.** You watch the file and approve or reject it.
5. **Post.** You queue it in the scheduler with the two labels set. Instagram's Graph API (free, no review for your own account) could post later if the scheduler becomes a bottleneck.

Commands, from `site/`:

```
node --env-file=../.env scripts/marketing-video.js voice
```

```
node scripts/marketing-video.js render
```

## Content pillars

1. **Spot the weak step:** one fallacy, one invented quote. This is the three samples.
2. **Ask a better question:** the question each fallacy invites, using the fair version and question from P4-18.
3. **Beyond fallacies:** question dodging, numbers with no context, loaded words, false urgency, bandwagon appeals.
4. **Practise:** answering without dodging, for interviews and debates. This leads to practise mode.

## Cost per video

| Item | Cost |
|---|---|
| Script drafted by Claude (one call, about 2,000 tokens) | Under 1p |
| Voice, about 450 characters on the ElevenLabs Creator plan | About 450 of its 131,000 monthly characters, worth about 8p. No extra bill until the allowance runs out |
| Rendering in the silent test browser | £0 |
| Scheduler | Metricool free (1 brand, 20 posts a month), or Buffer Essentials at $5 a channel a month ([Buffer](https://buffer.com/pricing), [Metricool](https://metricool.com/pricing/)) |

So about 10p a video, plus £0 to about £8 a month for the scheduler. At 3 a week, the voice uses about 6,000 characters a month, under 5% of the Creator allowance.

## What you would set up

- A TikTok Business account and an Instagram Professional account, both named Bluff, with the bio line. That needs your sign-ups and a handle choice; the domain is still open.
- A scheduler account, Metricool or Buffer, linked to both.
- Nothing on the developer side for now. No TikTok developer app, so no audit, website demo or yearly re-authorisation.

## Decisions for you

1. Go or no-go on the account, and the handle.
2. The narrator voice: Alice, or another. You could also record your own voice for some videos. Surveys suggest audiences trust real people more, and 36% say AI brand videos lower their view of the brand ([Adweek](https://www.adweek.com/adweek-wire/83-of-consumers-can-spot-ai-videos-36-say-it-hurts-brand-trust-new-animoto-report/)).
3. The disclosure wording, and whether to ask CAP Copy Advice first.
4. The rhythm: 3 a week to start, or another.
5. Metricool free or Buffer.

## The samples

Three samples, 31 to 33 seconds, are in `~/bluff-marketing/samples/`, outside the repo: `straw-man.mp4`, `false-dilemma.mp4` and `slippery-slope.mp4`. Each has an invented speaker, burned-in captions, and Bluff for 4.5 to 5.1 seconds at the end. They use still frames that change with the captions, not animation. Motion would be the next step if you like the direction.
