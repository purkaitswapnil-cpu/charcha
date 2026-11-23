# Findings: how Scalio works, and what to build instead

Checked 23 November 2026, from three places: Scalio's public pages and store listings, **the app code its website sends to every browser** (web.scalio.app), and GitHub. No account, no login bypass, no calls to its private API, and none of its code, text or artwork is in Charcha.

**How sure:** "Seen" = in the app's own code or pages. "Guess" = it happens on their servers, which nobody outside can see.

## 1. Which Scalio

[scalio.app](https://scalio.app), **"Scalio — Run marketing 24/7"**, an AI marketing app for small Indian businesses by Scalio Technology Private Limited (2025). Web, [Android](https://play.google.com/store/apps/details?id=com.scalioai.app) (5 lakh+ downloads, 4.5★ from 12.8K reviews) and [iPhone](https://apps.apple.com/in/app/scalio-run-marketing-24-7/id6752993248) (4.6★ from 4K in India). Same name but not it: the agency at scal.io, a food-scale app, and the German `github.com/Scalio-Cloud`.

| Plan | Price | What you get |
| --- | --- | --- |
| Starter | ₹999/month | 30 posts, 10 stories, 60 credits (about 3 ten-second reels) |
| Professional | ₹1,999/month | 30 posts, 25 stories, 200 credits (about 10 reels), website, message replies, Google tools, 5 people |

**What users say.** Averages are high. The critical store reviews repeat: credits spent on clips that came out wrong, logos and garments redrawn inaccurately, extra charges after the plan, slow support. I found no independent YouTube, Reddit or Product Hunt review.

## 2. Inside Scalio

### What it's made of

| Part | Seen |
| --- | --- |
| App | One Expo (React Native) codebase for iPhone, Android and web; 135 screens; 13 interface languages |
| Servers | One API on `studio.scalio.app` (about 230 app endpoints), a separate inbox service for replies, web on Vercel, media on CloudFront and Bunny |
| Chat agents | Vercel's AI SDK, with actions that need your tap before they run |
| Pictures of AI actors | ByteDance **Seedream** |
| Photo to video | Google **Veo 3** and **Veo 3 Fast**, plus a cheaper "standard" model |
| Writing, planning, photoshoots, storyboards | Guess: rented models; none is named |
| Billing, support, tracking | Juspay, RevenueCat and Stripe; Chatwoot; Microsoft Clarity, Google and Meta tags |

### How it decides what to post

1. **Setup** reads your site or Instagram and asks business type, category, location, tone, colours and photos. It scores how much it knows and asks for what's missing.
2. **A month is planned as ideas only**: date, time, format, hook, caption, call to action, hashtags, festival. No pictures yet, so planning is almost free. A month can only be planned from a week before it starts.
3. **Mix**: by default 70% single pictures, 30% carousels, **no reels** (reels cost credits, so you make them by hand). Changing the mix re-plans only ideas that have no picture yet.
4. **Eight content styles** you switch on or off: product, education, festival, customer trust, offers, behind the scenes, awareness, tips.
5. **Pictures are made for today and the next 6 days only**, then wait.
6. **Three modes**: plan only, approve each post, or autopilot per channel. Autopilot skips a post it can't afford and marks it. It can be paused.
7. **One story a day**, made from that day's post or from your own line.
8. **Cheap edits first**: words are free; then an AI edit; then new photos; then a full remake (1 credit plus the picture). A scheduled post keeps its old picture until the new one is accepted.

### How it makes reels

- **Maya** (the video agent): pick a goal → a plan in scenes → **one preview image showing every scene** → you approve the cost → scenes are made and stitched (2 credits a second). One bad scene can be redone alone. It also studies a reference video shot by shot and plans your version.
- **Your own clips**: pick clips, it ranks templates for them and edits a reel.
- **Proven templates** by category, AI presenter videos, and photo-to-video.

### How it runs ads, replies and the rest

- **Ads**: from your profile it proposes **3 campaigns of 5 ads**; each ad has words on the image, a headline, a caption and the customer's first WhatsApp message. You choose place, age, budget and days. The campaign is created **paused** in your own Meta account, and all five ads must be approved before it goes live.
- **Replies**: knowledge from your site plus your own answers; a **practice chat** to test it; *approve first* or *autopilot with handover when unsure*; labels such as complaint; WhatsApp templates; a lead list.
- **Google**: weekly tasks, profile fixes, review replies you approve. 10 credits a month per place.
- **Website**: 10 credits to make, 10 a month to keep.

## 3. GitHub

### "The repo used to reverse engineer"

Almost certainly **[morluto/rea](https://github.com/morluto/rea), "Reverse Engineer Anything"**: MIT, TypeScript, 475K stars since April 2026, active daily. It lets an AI agent take apart apps, binaries and websites. [Fake copies carrying a trojan were reported](https://pub.towardsai.net/reverse-engineer-anything-just-passed-300k-stars-2f94ba43d57c), so only ever use that one. I read it and didn't need to run it: Scalio's web app is plain JavaScript that can be read directly, and installing REA rewires your Claude setup.

One thing to know: Scalio's [terms](https://scalio.app/legal/terms-conditions/) forbid reverse engineering by people who use the service. You have no account, so there is nothing for them to suspend. If you ever sign up, keep that in mind.

Other "clone any site" repos ([ai-website-cloner-template](https://github.com/JCodesMore/ai-website-cloner-template) 40K★, [screenshot-to-code](https://github.com/abi/screenshot-to-code) 81K★, [open-lovable](https://github.com/firecrawl/open-lovable) 29K★, all MIT) copy how a site *looks*, which isn't what you need.

**No repo clones Scalio.**

### Closest projects

| Project | ★ | Licence | Last push | Tech | Covers | Verdict |
| --- | --- | --- | --- | --- | --- | --- |
| [postmill-app](https://github.com/postmill-ai/postmill-app) | 347 | AGPL-3.0 | Nov 2026 | TypeScript, Postgres, Redis | Calendar, designer, publishing, inbox, results: the closest whole product | Don't copy (AGPL). Self-host later if you need a team tool |
| [postiz-app](https://github.com/gitroomhq/postiz-app) | 42K | AGPL-3.0 | Nov 2026 | TypeScript | Scheduling, AI captions | Same; needs a server |
| [brightbean-studio](https://github.com/brightbeanxyz/brightbean-studio), [trypost](https://github.com/trypostit/trypost) | 2.7K, 1.5K | AGPL-3.0 | Nov 2026 | Python, PHP | Scheduling | Avoid: heavier than one person needs |
| [mixpost](https://github.com/inovector/mixpost) | 4K | MIT | Mar 2026 | PHP, Vue | Scheduling | Not needed: a cut-down version of a paid one |
| [cogsend](https://github.com/cogsend/cogsend) | 305 | MIT | Nov 2026 | TypeScript, Cloudflare | Always-on scheduler, Instagram | **Best add-on later**, if posts must go out with the laptop off |
| [adbrain](https://github.com/vanshulgoyal101/adbrain) | 1 | none | Nov 2026 | Next.js, Supabase | Brand file → Meta ad variants → campaign created paused | Ideas only (no licence) |
| [OpenAdFormats](https://github.com/clawnify/OpenAdFormats) | 4 | MIT | Nov 2026 | TypeScript | 42 ad layouts; copy can't invent claims | **Ideas borrowed**: each format declares its fields; claims come only from your data. Its fake-review formats left out |
| [OpenAdKit](https://github.com/IamRamgarhia/OpenAdKit-Open-Source-AI-Marketing-Tool) | 51 | MIT | Nov 2026 | TypeScript | Ad copy with your own AI key | Idea borrowed: check text against platform limits |
| [clipforge](https://github.com/xixihhhh/clipforge) | 1.4K | AGPL-3.0 | Nov 2026 | TypeScript | One product photo → selling video | Idea borrowed: lock the real product image |
| [MoneyPrinterTurbo](https://github.com/harry0703/MoneyPrinterTurbo) | 145K | MIT | Nov 2026 | Python | Topic → stock-footage short | Avoid: someone else's footage |
| [Open-AI-UGC](https://github.com/Anil-matcha/Open-AI-UGC) | 445 | MIT | Oct 2026 | JavaScript | AI "customers" through a paid API | Avoid: fake testimonials |
| [insta-p8](https://github.com/ayuuxh2/insta-p8) | 193 | MIT | Oct 2026 | Next.js, Supabase | DM and comment automation on Meta's official API | Later, for automatic DMs |
| [chatwoot](https://github.com/chatwoot/chatwoot) | 40K | MIT core | Nov 2026 | Ruby | Shared inbox | Too heavy for one person |
| [social-ai-team](https://github.com/stevenflanagan1/social-ai-team), [instagram-skills](https://github.com/sergebulaev/instagram-skills) | 284, 912 | none, MIT | Nov 2026 | Claude skills | Prompts for calendars and captions | Not needed: your hook bank is already checked |
| [AdDownloader](https://github.com/Paularossi/AdDownloader), [facebook-ad-library-scraper](https://github.com/minimaxir/facebook-ad-library-scraper) | 37, 147 | GPL-3.0, MIT | 2026, 2019 | Python | Official Ad Library API | Not useful for India (section 6) |
| "No-token" Ad Library scrapers | — | mixed | — | — | Scrape Meta | **Avoid**: breaks Meta's terms |

Charcha contains no code from any of them.

## 4. What Winniee needs from it

No Instagram account, orders closed, no domain. So the first need isn't autopilot. It is **an account that looks alive on day one, a month of gift-first posts you approve quickly, and a way to get each one onto your phone**.

- Buyers are men choosing for women: lead with "what do I get her", price, date, "no size to guess", what to write on the card. Women send hints.
- Never redraw the jewellery (Scalio's top complaint). You have 3D models, so every picture can be exact.
- Nothing untrue: no discounts, reviews, "handmade", "made in India", no web address on Instagram yet.
- While orders are closed, no post says "shop now".

What I took from how Scalio works: ideas first and pictures later; pictures only for the coming week; three modes; a storyboard before a reel; free word edits; 3 campaigns × 5 ads; approve-first replies with a practice chat.
What I changed: reels are in the mix from the start, because here they cost nothing.

## 5. What to build, in order

| # | Feature | Cost | Status |
| --- | --- | --- | --- |
| 1 | Brand from your own files (pieces, hooks, campaigns, rules) | Free | Built |
| 2 | Month of ideas in one tap, with grid preview | Free | Built |
| 3 | Posts, carousels, stories (16 formats) | Free | Built |
| 4 | Reels with your own music, made on this laptop (under a minute each, live 3D) | Free | Built |
| 5 | Photoshoots from your 3D models | Free | Built |
| 6 | Ad packs: pictures, text within Meta's limits, tagged links | Free (Meta charges to run ads) | Built |
| 7 | Replies to pasted DMs, with true prices and dates | Free | Built |
| 8 | Send to phone | Free | Built; Telegram needs your bot |
| 9 | Publish and autopilot through Meta's official API | Free | Built, off until your keys; tested only against a stand-in |
| 10 | Comments and DMs inside the app | Free | Next |
| 11 | Results that steer the plan | Free | Next |
| 12 | AI backgrounds behind the real product (AI Horde) | Free, slow | Next |
| 13 | A presenter that speaks (Kaggle or Modal GPU) | Free credits | Later, labelled as AI |
| 14 | Ads created paused through Meta's API | Free + ad spend | Later, after orders and a domain |
| 15 | AI writing with your key | Free tier or paid | Optional |

## 6. Left out, and why

| Scalio feature | Why not |
| --- | --- |
| "Build trust with reviews", AI customers, testimonial videos | A made-up customer is a fake review |
| Offers and price slashes | You don't discount |
| Remaking someone's reel shot by shot | You don't use other creators' reels |
| Learning from a pasted Instagram profile | Needs scraping. Charcha reads your own files |
| Google Business Profile | Only for businesses customers visit or that travel to them ([Google](https://support.google.com/business/answer/3038177)); Winniee is online only |
| Competitor ads inside the app | Meta's API returns ads seen only outside the EU just when they are political ([Meta](https://developers.facebook.com/docs/graph-api/reference/ads_archive/)). Charcha opens the public Ad Library instead |
| Website builder, teams, credits | You have a better site, you work alone, nothing is metered |
| Fully automatic DMs | Needs a server that is always on. Charcha drafts, you send |

## 7. Platform facts the build relies on

- Publishing: JPEG from a public address, carousels up to 20, reels 3 s to 15 min, stories without stickers, API v27.0; your own account needs no app review ([Meta](https://developers.facebook.com/docs/instagram-platform/content-publishing/)).
- AI labels: since 20 February 2026 platforms in India must ask whether content is AI-made ([Nishith Desai](https://www.nishithdesai.com/research-and-articles/hotline/technology-law-analysis/deepfakes-disclosure-and-due-diligence-unpacking-indias-sgi-amendments-15532)). Instagram's API has a flag; Charcha sets it on anything showing the AI model and reminds you when you post by hand.
- Hashtags: five per post since December 2025 ([Business Today](https://www.businesstoday.in/technology/news/story/no-more-hashtag-stuffing-instagram-limits-hashtag-usage-to-just-5-per-reel-and-post-507444-2025-12-19)).
- Messages: replies are allowed within 24 hours of the customer's last message ([Meta](https://developers.facebook.com/docs/messenger-platform/policy/policy-overview/)).
