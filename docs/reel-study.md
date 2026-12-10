# Reel study: what jewellery reels on Instagram actually do

A slow study of real Instagram jewellery reels, 25 at a time, one niche after another, across every jewellery niche
(not only the most viral). Each reel is measured frame by frame in the browser (every cut, how long each shot holds,
how much the picture moves, how bright and colourful it is) and looked at shot by shot. No videos are kept; numbers
and short notes are in `data/reels/study/instagram.jsonl` (phone numbers and @handles taken out of captions).

Goal: 1,000 reels over about a week. The pipeline (`lib/reels`, `web/reels`) is rebuilt from what this finds.

## Progress

| Batch | Niche | Reels | When |
| --- | --- | --- | --- |
| 1 | Resin jewellery (#resinjewellery, #resinjewelry) | 24 | 8 Dec 2026 |

Total: 24 of 1,000.

## Batch 1: resin jewellery (24 reels, 996 to 15.6M views)

**Numbers**

| | Median | Middle half |
| --- | --- | --- |
| Length | 32 s | 19–45 s |
| Shot length | 1.6 s | 0.9–2.7 s (10% under 0.6 s, 10% over 5.5 s) |
| Cuts a second | 0.38 | 0.33–0.56 |
| Brightness (0–255) | 141 | bright, clean |
| Colourfulness (0–1) | 0.22 | soft, pastel |

Two reels are one continuous handheld take with no cut at all (a stall at a fair, a set laid on grass).

**What they show**

- **Making it is the content.** 17 of 24 are the making: flowers placed with tweezers into bezels, a slow pour,
  the purple UV lamp, demoulding, sanding, then the finished piece held up. The most viewed (15.6M) is the calmest:
  a still, top-down camera, dried blue flowers in round bezels, a slow pour, 7 cuts in 21 seconds.
- **Hands, not faces.** 21 of 24 show only hands (3 in black gloves); 2 show a face.
- **The reveal is in the hand.** Finished pieces are held up to window light or against greenery, turned so the
  resin catches the light; earrings come on display cards, one card per cut.
- **Two rhythms.** Calm (5–10 s shots, the satisfying pour) or a fast montage (45 cuts in 41 s, 0.6–0.9 s each);
  a few use 0.3 s flash cuts.
- **Same piece, new colour each cut**: a bracelet in a different colour every cut, placed into an open wooden box of pearls,
  shot from above.
- **Text hooks** sit at the top of the frame: "I bet you haven't seen a resin hack like this before" over a 24 s single take.
- **Light** is bright and soft (white desks, mint boards, window light); colour comes from the flowers, not the set.

**What this means for Winniee's reels**

- The camera mostly stays still and close; the interest comes from something happening (a pour, a hand placing, a
  piece turning in the light), not from the camera flying around.
- Without footage of the pieces being made or handled, the closest a still can come is a hand holding the piece in
  real light: that needs real photos or video of the pieces, or AI photo-to-video of a hand holding them.
