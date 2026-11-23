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
| Make | One post, reel or story from scratch, or from one of your own designs |
| Studio | New photos of any piece from its 3D model (the first one takes about 15 seconds) |
| Pieces | Drop real photos or clips on a piece. Until then it's a 3D placeholder |
| Ads | Three campaigns of five ads, three sizes each, with text and tagged links, as a ZIP. Click a picture to edit it |
| Replies | Paste a DM, get an answer with true prices and dates. Red means you answer it yourself |
| Setup | Orders open or closed, brand fonts and colours, how often to post, what's connected |

Switch **Setup → Orders** to Open on the day ordering starts: until then nothing says "shop".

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
| Background | **Picture**: colour, blend, photo or cloth |
| Add | Text, piece, photo, shape, together, gift box, card, list, chat, arrow on the left; or drop or paste a picture |
| Arrange | Drag, resize, tilt, align, reorder, hide, lock. Arrow keys nudge. Ctrl+Z, Ctrl+C, Ctrl+V (also between posts), Ctrl+D |
| Pictures in the post | The strip: drag to reorder, copy, delete, **+** for a new one |
| Reel timing | Beats per picture, how each layer comes in and goes, when it's on show. Space plays |
| Keep it | **Post → Save as design**: it's in Make for any piece |

The first change makes the post its own. **Start over** goes back to the idea.

## Real products

The pieces on the site now are placeholders, so reels use their 3D models. When you have the real ones, open **Pieces** and drop photos (JPG, PNG, WebP) or clips (MP4, MOV) on each. Posts, stories, reels and ads switch to them; made files are made again.

**How to shoot:** lay the piece on a plain white or cream sheet near a window, phone straight above, whole piece in the frame with some sheet all round. Charcha takes the piece off the sheet with its own pixels and shadow (a ✓ on the photo), puts the colours right, and sets it on your brand's grounds, in moving shots, or on silk and linen in **Studio**. Nothing is redrawn. A photo on cloth, on the model or on a busy table is used whole (a !), and so is a white piece on white paper. Add one or two of those and a short clip as well: reels cut between them. New products appear once they're on the site (**Setup → Sync**), with their shop photo until you add your own.

**Post now**, Autopilot and timed Telegram sends refuse anything with a placeholder, and anything with the model, who was photographed wearing placeholders.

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

It reads your shop from `../taarini` and never changes it: pieces, gift picks, hook bank, campaigns, 3D models, music composer. A post is a document of layers (`web/shared/doc.js`); formats only make the first one. One drawing engine (`web/engine/layers.js`) makes the preview and the final file, so what you approve is what you get. 3D (`stage3d.js`) is drawn over whatever is behind it, and its camera moves (`web/shared/poses.js`) are fitted to any piece. Plans are in `data/`, files in `out/`.

`npm test` runs the checks. `docs/findings.md` says how Scalio works, which GitHub projects matter, and what was left out.

## Screens

![Month](docs/screens/2-month.jpg)
