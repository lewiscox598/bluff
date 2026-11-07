**Internal reference only. Never ship these screenshots. Never copy their layout, copy or branding. The finished design must be original.**

# Research notes

Captured on 2026-11-07 at 1440 x 900. Each example folder holds `*-view.jpg` (first screen) and `*-full.jpg` (full page, cut off at 7000 px). Notes on on-page and popup states rely on vendors' public images where marked, because no extension was installed.

| Category | Examples |
|---|---|
| Fact-checking and claim detection | Full Fact, PolitiFact, Ground News |
| Live captioning and transcript overlays | Otter, Language Reactor |
| Debate and argument mapping | Kialo |
| Extension popups and on-page overlays | Grammarly, Dark Reader |
| SaaS landing, pricing, sign-up, billing and account | Linear, Plausible, Stripe customer portal |

## Fact-checking and claim detection

### Full Fact

- **Folder:** `full-fact/`
- **URLs:** https://fullfact.org/latest/, https://fullfact.org/ai/, https://fullfact.org/economy/income-tax-national-debt-100-years-ago/
- **Captured:** 2026-11-07
- **Why chosen:** a UK fact checker that also builds claim-detection tools, including for speech on live TV and podcasts. It is the nearest match to our audience and to the live problem.
- **Pattern to learn:** careful definitions. The AI page defines a claim as the checkable part of a sentence and explains how labelling filters the volume of material. The quick-check article gives a type label, a short finding and linked evidence. Our callout could borrow that order: what was said, what kind of problem it is, then a short reason.

### PolitiFact

- **Folder:** `politifact/`
- **URLs:** https://www.politifact.com/factchecks/, https://www.politifact.com/article/2018/feb/12/principles-truth-o-meter-politifacts-methodology-i/, https://www.politifact.com/factchecks/2026/nov/02/tweets/palm-beach-florida-plane-crash-video-ai/
- **Captured:** 2026-11-07
- **Why chosen:** a well-known example of showing a judgement through a fixed, named scale, with a public method behind it.
- **Pattern to learn:** a fixed vocabulary with a one-line definition for each term, which suits our fixed list of 12 fallacies. Articles open with an "If your time is short" summary and put the ruling and sources later, so the reader chooses how deep to go.

### Ground News

- **Folder:** `ground-news/`
- **URLs:** https://ground.news/extension, https://chromewebstore.google.com/detail/ground-news-bias-checker/agleiimpggapjekcdhdjbmegjbbkleie
- **Captured:** 2026-11-07
- **Why chosen:** a paid product with a browser extension that adds a judgement layer to pages people are already reading, so its sales story is close to ours.
- **Pattern to learn:** selling the extension as a "second opinion" rather than as an authority. The extension page explains the product through the moment of use, with images of the extension on a real article.

## Live captioning and transcript overlays

### Otter

- **Folder:** `otter/`
- **URLs:** https://otter.ai/, https://otter.ai/pricing, https://chromewebstore.google.com/detail/otterai-transcribe-record/bnmojkbbkkonlmlfgejehefjldooiedp
- **Captured:** 2026-11-07
- **Why chosen:** its Chrome extension offers live transcription of any tab with audio, including YouTube, which is the closest match to our capture model.
- **Pattern to learn:** stating plainly what is captured and when. The listing says that muted or paused audio is not recorded, which is a useful model for our listening state and consent screen. The landing page also shows the product's own transcript as the main visual.

### Language Reactor

- **Folder:** `language-reactor/`
- **URLs:** https://www.languagereactor.com/, https://chromewebstore.google.com/detail/language-reactor/hoombieeljmmljlkjmnheibnpciblicm
- **Captured:** 2026-11-07
- **Why chosen:** it places extra text over and beside video on sites it does not control, such as Netflix and YouTube.
- **Pattern to learn:** in the listing images, on-video text sits low in the frame and longer content moves to a side panel. Use this as a starting point for how a callout avoids the video controls. It is seen only in marketing images, so test it on a real player.

## Debate and argument mapping

### Kialo

- **Folder:** `kialo/`
- **URLs:** https://www.kialo.com/, https://www.kialo.com/tour, https://www.kialo.com/should-american-football-be-banned-10143
- **Captured:** 2026-11-07
- **Why chosen:** a well-regarded public argument-mapping site, and its debates can be read without an account.
- **Pattern to learn:** `debate-tree-view.jpg` shows the thesis on top, pros and cons in two colour-coded columns, and a small map giving your position in the tree. Each argument is a short, self-contained statement. This is useful for writing tight callout text and for colour that is backed by a text label.

## Extension popups and on-page overlays

### Grammarly

- **Folder:** `grammarly/`
- **URLs:** https://www.grammarly.com/browser/chrome, https://chromewebstore.google.com/detail/grammarly-ai-writing-assi/kbfnbcaeplbcioakkpcpgfkobkghlhen
- **Captured:** 2026-11-07
- **Why chosen:** a widely used on-page suggestion interface, and the best-known example of explaining a problem in place.
- **Pattern to learn:** a small card tied to the exact words, with a heading, a one-line reason and clear actions. The public images also show a per-site on/off control. The card anatomy maps well to quote, fallacy name, reason and dismiss.

### Dark Reader

- **Folder:** `dark-reader/`
- **URLs:** https://darkreader.org/, https://chromewebstore.google.com/detail/dark-reader/eimadpbcbfnmbkopoojfekhnkhdbieeh
- **Captured:** 2026-11-07
- **Why chosen:** a popular extension whose popup is mainly settings, like our sensitivity and overlay controls.
- **Pattern to learn:** in the listing images, a clear on/off state at the top with grouped sliders below, in a small space. Its listing also carries a privacy declaration that it does not collect or use data, which shows how much that section matters for our Web Store review.

## SaaS landing, pricing, sign-up, billing and account

### Linear

- **Folder:** `linear/`
- **URLs:** https://linear.app/, https://linear.app/pricing, https://linear.app/signup
- **Captured:** 2026-11-07
- **Why chosen:** a widely admired SaaS site that shows a restrained visual system across landing, pricing and sign-up.
- **Pattern to learn:** the product itself as the hero, plans in simple columns with a detailed comparison further down, and a sign-up screen with one centred column, a few sign-in options and the legal line beneath.

### Plausible

- **Folder:** `plausible/`
- **URLs:** https://plausible.io/, https://plausible.io/#pricing, https://plausible.io/register, https://plausible.io/login
- **Captured:** 2026-11-07
- **Why chosen:** a small paid product that leads on privacy, which is close to our position on third-party audio and data retention. Its sign-up and log-in pages are both public.
- **Pattern to learn:** a usage slider that updates the plans, which could help explain usage caps. The register page answers objections at the point of decision ("No credit card required. Cancel anytime.") and shows password rules before the user makes an error. `pricing-view.jpg` has no matching full-page shot, because it is the same page as the landing shot.

### Stripe customer portal

- **Folder:** `stripe-customer-portal/`
- **URLs:** https://docs.stripe.com/customer-management, https://docs.stripe.com/no-code/customer-portal, https://billing.stripe.com/customer-portal-demo
- **Captured:** 2026-11-07
- **Why chosen:** HANDOFF.md sends plan changes, payment methods and cancellation through this hosted portal, so our account page has to lead into it. Stripe's public demo uses sample data.
- **Pattern to learn:** a simple structure of Overview, Wallet and History, with a plan view showing the upcoming payment and payment method. Our account page should stay brief and hand off clearly, not rebuild these screens.

## What to avoid

- **Blocking the content.** PolitiFact's consent dialog and on-page ad panels cover the article, and Language Reactor opens with a modal over its landing page. A callout must not do this to the video.
- **Tall cookie banners.** Grammarly's takes up about the bottom fifth of the first screen, so keep ours shorter. Its choice is a good model, though: "Accept non-essential cookies" and "Reject non-essential cookies" are the same size and style, and ours should match that.
- **Playful verdicts.** PolitiFact's flaming meter suits its brand, but it would undercut our conservative tone. A flag is a reasoned suggestion, not a ruling on the speaker.
- **Colour as the only signal.** Always pair it with a text label.
- **Very long comparison tables.** Otter's pricing table is long, and our plan is simple enough not to need one.
- **Low contrast on dark pages.** Parts of Linear's full page are very dim. Check our dark theme against contrast targets rather than copying the mood.
- **Crowded promotion.** Dark Reader's landing page puts store badges, payment and product images in one screen. Keep a single main action on our install page.

## Gaps

- **Live extension states.** No extension was installed, so popups and on-page states for Grammarly, Dark Reader, Otter, Language Reactor and Ground News come only from public vendor images. They may be idealised, and interaction and timing were not seen.
- **Ground News.** The landing and subscribe pages returned `403 ERROR: The request could not be satisfied` to the automated browser. I did not try to get around this, and its extension page and Web Store listing were used instead. No pricing was captured.
- **Signed-in account pages.** Account and settings pages at Linear, Plausible and Otter sit behind sign-in. The Stripe demo is the only billing screen seen.
- **Cancellation.** The Stripe cancel flow was not opened, so nothing could change. The docs describe it.
- **Language Reactor.** Its first-visit language picker stays open in `landing-view.jpg`, because closing it would mean confirming a form.
- **Otter.** The live transcript panel sits behind sign-up and install, so it is seen only in marketing images.
- **Stripe docs.** These pages scroll inside a panel, so their `-full.jpg` files show only the first screen.
- **Long pages.** PolitiFact, Otter and Linear full-page shots stop at 7000 px.

## Capture notes

- **Browser:** Playwright with Chrome, in a new isolated context for each example. The Playwright MCP server was not used for captures, because it runs on a persistent profile that has been used before.
- **No accounts:** no log-ins, accounts, trials, payments, form submissions or extension installs. The Web Store notice about Incognito or Guest mode is a result of this clean context.
- **Cookies:** non-essential cookies were declined where a control could be found. PolitiFact was saved through "Manage options" and "Confirm choices" without changing any toggle.
- **Banners still showing:**
  - Grammarly's banner remains because of a capture limitation: it has a visible "Reject non-essential cookies" button, equal in prominence to Accept, but the script failed to click it. Neither button was used.
  - Full Fact shows a notice whose only button is "Okay". It was not clicked.
