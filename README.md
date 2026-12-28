# Charcha

Winniee's marketing, made and run from this laptop. Free, no accounts, nothing uploaded until you say so. (*Charcha* is Hindi for talk, buzz.)

## Open it

Double-click **Start Charcha.cmd**. It opens http://localhost:4848. Keep the black window open while you use it.

## A normal week

1. **Month → Fill 30 days.** Ideas appear for every day: reels, posts, stories.
2. **Today → Make the week.** Pictures and reels are made for the next seven days (about a minute a reel).
3. Open any post and change anything (see Editing). **Approve** it.
4. **Phone** shows a QR code: scan it on the same Wi-Fi, save the file, copy the caption, post. Tap **Posted**. If the phone can't open it, Windows is blocking it: use **Save file**, or connect Telegram (below).

New account first: **Month → Profile → Make the first nine**, and copy the bio.

| Screen | For |
| --- | --- |
| Today | What goes out this week |
| Gallery | Everything already made: play it, swipe it, save it |
| Month | Five weeks, drag to move; Profile shows your Instagram grid before it exists |
| Funnel | The marketing plan by stage, the posts for each (plays), comment words, profile, ads, and what Instagram research found |
| Make | One post, reel or story from scratch, or from one of your own designs |
| Studio | New photos of any piece from its 3D model (the first one takes about 15 seconds) |
| Pieces | Drop real photos or clips on a piece. Until then posts use the site's AI pictures of it, with the AI label |
| Ads | Three campaigns of five ads, three sizes each, with text and tagged links, as a ZIP. Click a picture to edit it |
| Replies | Paste a DM, get an answer with true prices and dates. Red means you answer it yourself |
| Setup | Orders open or closed, brand fonts and colours, how often to post, what's connected |

Switch **Setup → Orders** to Open on the day ordering starts: until then nothing says "shop".

## Funnel

Four stages: **Get seen** (top), **Help him choose** (middle), **Get the order** (bottom), **After the order**. Everything on the screen is yours to change, and it is kept in `data/funnel.json`.

| To | Do |
| --- | --- |
| Set the mix | Pick the moment (before orders open, usual weeks, three weeks before an occasion) and type each stage's %. **Planned** shows the next four weeks. With **Plan by this mix** on, **Month → Fill** follows it |
| Change a stage | The pencil: its goal, who it's for, what to watch, its ads |
| Make a post from a play | **Make**: pick the pieces and a day; it goes in the plan and opens in the editor |
| Change a play | **Edit**: name, stage, kind, hooks, caption, what to ask for, and each picture (layout, words, which piece, its job). **Picture** adds one; the arrows move it. Words can hold `{name}`, `{price}`, `{line}`, `{meaning}` and the shop's facts, like `{{exchangeDays}}`, `{{orderBy}}` or `{{note:Birthday}}` |
| New play | **+ Play**, or copy one |
| Answer a comment word | **Comment words**: the reply, filled with true prices and days; copy it |
| Set up the profile | Bio lines, highlights (each from a play) and the three pinned posts |
| Plan ads | Main, tests and creators, with their share. They stay off until **Ads** says it's safe |
| Start over | The arrow at the top puts back the starting funnel |

Plays marked **Filming**, **A new layout** or **A real buyer** can't be made in Charcha yet: they say what they need. The research behind the plays (Instagram, December 2026) is under **What we found**.

## Editing

Every post, story, reel and ad is made of layers. Click **Edit** (or the picture) and change any of them.

| To | Do |
| --- | --- |
| Put in another piece | Click its picture at the top. Its photo, name, price, caption and 3D move all follow |
| Choose 3D or 2D | Click the piece → **Look**: 3D, cut-out, close-up, styled, on her, a studio photo, your own photo or clip |
| Shoot it for this post | **Look → Shoot**. On a later swap the studio shoots the new piece the same way |
| Change how it moves | **Move**, or **Turn it** and drag it on the picture (wheel for size). Start and End set the two ends |
| Change words | Double-click them. **Name · price** adds words that follow the piece |
| Font, colour, size | In the panel. **Post → Style** changes the whole post; **Use for everything** or **Setup → Brand** changes the brand. Add your own font files |
| Style | **Style**: Winniee's own or any of 19, in their colours or yours. **Another drawing** redraws it. Nothing else on the post changes, so switch as often as you like |
| Effects | Lettering (**Effect**) and a cut-out's **Edge**, on any layer, in any style |
| Background | **Picture**: colour, blend, photo or cloth. **Pattern** takes a style's drawing off |
| A product's own background | Off by itself, on every product picture: studio shots, close-ups, your photos. **Look → Background** turns it back on; ↓ saves the cut-out as a PNG. **Shadow** and, for clear resin shot on white, **Clear** |
| Add | Text, piece, photo, shape, together, gift box, card, list, chat, arrow on the left; or drop or paste a picture |
| Arrange | Drag, resize, tilt, align, reorder, hide, lock. Arrow keys nudge. Ctrl+Z, Ctrl+C, Ctrl+V (also between posts), Ctrl+D |
| Pictures in the post | The strip: drag to reorder, copy, delete, **+** for a new one |
| Reel timing | Beats per picture, how each layer comes in and goes, when it's on show. Space plays |
| Keep it | **Post → Save as design**: it's in Make for any piece |

The first change makes the post its own. **Start over** goes back to the idea.

## Making more

**Make** suggests posts, reels and stories that are ready to use. Choose as much as you like and leave the rest to it: the kind, the type (Gift finder, Close up, This or that…), the style, the piece, the colours, the date, how many. Click a suggestion to open it, **+** to put it on the next free day, **Make 4** to add four and make their files. Point at a reel to play it. In **Gallery**, **+** on anything makes more like it. **Month → Styles** restyles everything planned and untouched (the opening nine stay in Winniee's own). **Setup → Styles** says which styles the plan may use.

The 19: Skeuomorphism, Neumorphism, Art Nouveau, Liquid chrome, De Stijl, Memphis, Psychedelic, Vaporwave, Steampunk, Grunge, Paper cutout, Glitch, Anti-design, 3D inflated, Isometric, Ukiyo-e, Brutalism, Bauhaus, Mid-century modern. A style's drawing follows the layout (it frames the piece and keeps off the words), and words that wouldn't read on it change colour by themselves.

## Google Drive

Charcha can keep everything it makes in your Google Drive, in **Charcha / month / post**, as it's made. It sees only the files it put there.

1. [console.cloud.google.com](https://console.cloud.google.com): make a project (free, no card), then **APIs & Services → Library → Google Drive API → Enable**.
2. **OAuth consent screen**: External, any name, your email. Then **Publish app** (no review is needed for this; without it Google asks again every week).
3. **Credentials → Create credentials → OAuth client ID → Desktop app**. Copy the ID and the secret into `.env` as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, and start Charcha again.
4. **Setup → Google Drive → Connect**, say yes in the browser. **Keep everything** sends what's already made.

Or, if Google Drive for desktop is on the laptop, put its folder in `.env` as `DRIVE_DIR`; nothing else is needed.

## Real products

The pieces on the site now have AI pictures. Posts and reels use those, and Instagram shows its AI label on them. When you have the real ones, open **Pieces** and drop photos (JPG, PNG, WebP) or clips (MP4, MOV) on each. Posts, stories, reels and ads switch to them; made files are made again.

**How to shoot:** any plain-ish ground works (white sheet, cloth, wood), phone above, whole piece in the frame with some room round it. Charcha cuts the piece out by itself (a ✓ on the photo) and lays it on any ground: light, dark, a photo or silk, in moving shots too. On a plain sheet its real shadow comes along; otherwise it gets a soft one. Nothing is redrawn. A photo where the piece is worn or is part of a scene is used whole (a !). Add one or two of those and a short clip as well: reels cut between them. New products appear once they're on the site (**Setup → Sync**), with their shop photo until you add your own.

**Post now**, Autopilot, the server and timed Telegram sends refuse only what isn't yours or isn't a piece: reference screenshots, and old 3D stand-ins without real photos.

**Designs to be:** a piece you plan to make goes in `data/designs/<slug>/`: a `design.json` shaped like a site product (no price yet) and its pictures, `product.jpg` at least, then `detail.jpg`, `styled.jpg`, `her-1.jpg` and any others. It shows within a minute, marked **Design**, with those pictures. It has no price, so it never appears in Guess the price or "under ₹" posts. Anything with one is marked **AI label** and can be posted once you approve it. Screenshots kept for reference instead: add `"pictures": "reference"` to design.json; it's marked **Reference**, and is never posted. Designs never go on the site.

## New designs

**Designs** shows the batches of new design photos from `~/personal/Winniee/Business/designs`. Bring in new batches with `node lib/newdesigns.mjs`.

## Online

A copy to look at from the phone: https://charcha.129-225-106-30.sslip.io, behind your password. It shows what the laptop made (posts, reels, pieces, new designs); making and changing stay on the laptop. Refresh it with `bash ~/personal/Tools/deploy-charcha.sh`; `deploy-charcha.sh link` gives a one-time link to set or reset the password.

## Instagram, by itself, at 7:00 and 7:30

A reel at 7:00 pm and a post at 7:30 pm, every day, from the Oracle server. The laptop can be shut. **Only what you approved goes out.**

**Once**

1. Instagram app: **Settings → Account type and tools → Switch to professional account**.
2. [developers.facebook.com](https://developers.facebook.com): create an app, **API setup with Instagram login**, add the account, **Generate token** (as for SwingX, but with Winniee's account).
3. Double-click **Instagram.cmd**. It installs the poster on the server, asks for the token (nothing shows while you paste), says whose account it is, and gives a link to choose the phone page's password.
4. Close Charcha and open it again. Setup now says 7 reels at 7:00 pm and 7 posts at 7:30 pm; change them there.

**Every few days:** open Charcha, approve, and wait until **Today** says you can close the laptop. It hands over two weeks at most.

**Reels you already made**, in Flow Studio or in Charcha, go to the phone page by themselves while Charcha is open (30 at a time). Each takes the next evening that has no reel, after your **Approve**. Ones you rejected, skipped or posted already are left out. One you approved in Charcha for a day to come goes out on that day.

**A reel from the website:** upload it in the site editor (a **Videos** section). Within minutes of the site updating, Telegram says it's there. Open the phone page (https://post.129-225-106-30.sslip.io), change the words if you like, **Approve**. It takes the next evening that has no reel yet.

| It says | Do |
| --- | --- |
| Won’t post: needs real photos | It's someone else's picture (a reference screenshot) or an old 3D stand-in. Add real photos in **Pieces** |
| Not on the server | The laptop couldn't reach it; it tries again every minute |
| Nothing approved for tomorrow (Telegram, 5 pm) | Approve something |
| It didn’t go out (Telegram) | The reason is there. Phone page → **Try again**, or give it another time |

`Instagram.cmd status`, `pause`, `resume`, `logs`; `key` for a new Instagram key, `password` for a new phone password. The phone page has **Pause** too. Trending songs can't be added this way: the sound has to be in the video.

How it works: `lib/poster/core.mjs`. Don't also put Instagram keys on the website's GitHub (its *Instagram daily* job posts without asking).

## What it won't let out

Discounts, reviews, "handmade", "made in India", waterproof or skin claims, a web address on Instagram before you have a domain, shopping words while orders are closed, "under ₹699" beside a piece that isn't, more than five hashtags. Anything with the model in it is marked **AI label**: switch the label on when you post it by hand.

## Switch on later

Copy `.env.example` to `.env` and fill in a block. Never paste keys into a chat.

| What | Needs | Then |
| --- | --- | --- |
| Send to Telegram | A bot from @BotFather, your chat ID | Phone sends the post to you; approved posts arrive at their time |
| Post to Instagram | Professional account, Meta app token; your clone of the public site repo and its address, where the pictures are put | **Post now**, and **Autopilot** (posts ideas you haven't approved too, so use it knowingly) |

The laptop must be on and Charcha open at posting time. Anything more than three hours late waits for you.

## How it works

It reads your shop from `../taarini` and never changes it: pieces, gift picks, hook bank, campaigns, 3D models, music composer. A post is a document of layers (`web/shared/doc.js`); formats only make the first one. A style (`web/shared/styles.js`) belongs to the document: grounds, frames and overlays in `web/engine/art.js`, shaders in `gl.js`, lettering in `type.js`; fonts are all open licence (`web/fonts/LICENCES.txt`). One drawing engine (`web/engine/layers.js`) makes the preview and the final file, so what you approve is what you get. 3D (`stage3d.js`) is drawn over whatever is behind it, and its camera moves (`web/shared/poses.js`) are fitted to any piece. Plans are in `data/`, files in `out/`.

**Cut-outs** (`lib/nobg.mjs`): a 3D piece is shot again with nothing behind it, over white and over black, so clear resin stays clear and tinted resin keeps its colour on any ground. Any other photo goes through BiRefNet lite (MIT, `data/models/`, from huggingface.co/onnx-community/BiRefNet_lite-ONNX, `model_fp16.onnx`), run on the laptop's own graphics chip with `onnxruntime-node` (`npm i onnxruntime-node --no-save --ignore-scripts`). `lib/slim.mjs` rewrites the model once so it fits a laptop (2.6 GB, about 10 s a photo), and `lib/cutout.mjs` sets the edge from the photo's own pixels, opens chain links, takes the old background's colour out of the rim and keeps a real shadow. Without the model, only pieces on a plain sheet are cut out. Cut-outs are kept in `data/nobg/`.

`npm test` runs the checks. `docs/findings.md` says how Scalio works, which GitHub projects matter, and what was left out.

## Screens

![Month](docs/screens/2-month.jpg)
