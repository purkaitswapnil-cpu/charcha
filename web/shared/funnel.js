// The marketing funnel: four stages (get seen, help him choose, get the order, after the order), the
// "plays" that make posts for each (a recipe of pictures, hooks, caption and what to ask for), the weekly
// mix, comment keywords, the profile and the paid set-up. The owner edits all of it on the Funnel screen;
// what is here is the starting point, from research on Instagram and Meta ads (December 2026, README).
// Works in the browser and in Node.
import { hasPrice, inr, noSize } from './data.js';
import { SIZES } from './formats.js';
import { check } from './rules.js';
import { orderBy as lastDay } from './dates.js';

export const STAGE_IDS = ['seen', 'choose', 'order', 'again'];
/** Carousels are posts with several pictures; a story is one picture. */
export const KIND_OF = { carousel: 'post', post: 'post', reel: 'reel', story: 'story' };
export const KINDS = [['carousel', 'Carousel'], ['reel', 'Reel'], ['post', 'Post'], ['story', 'Story']];
export const WHO = [['her', 'For her to send'], ['him', 'For him'], ['both', 'Both']];
export const CTAS = [['send', 'Send it'], ['save', 'Save it'], ['comment', 'Comment a word'], ['dm', 'DM us'], ['follow', 'Follow']];
/** Pictures a slide can be: Charcha's own layouts. */
export const SLIDES = [['title', 'Opening'], ['piece', 'Piece'], ['turn', 'Close up (3D)'], ['photo', 'Photo'], ['her', 'On her'], ['versus', 'A or B'], ['grid', 'Tiles'], ['look', 'Together'], ['box', 'Gift box'], ['note', 'Note card'], ['list', 'List'], ['chat', 'Chat'], ['end', 'Sign-off']];
/** Which of Charcha's content kinds belongs to which stage, for posts the planner made. */
export const PILLAR_STAGE = { show: 'seen', play: 'seen', hint: 'seen', find: 'choose', help: 'choose', date: 'order' };
/** Charcha's type each play is filed under (it must make that kind of post). */
const FORMAT_OK = { post: ['finder', 'budget', 'her', 'macro', 'story', 'look', 'which', 'card', 'how', 'nosize', 'match', 'hint', 'date'], reel: ['finder', 'budget', 'her', 'macro', 'look', 'which', 'guess', 'card', 'nosize', 'chat'], story: ['finder', 'budget', 'her', 'macro', 'which', 'guess', 'card', 'how', 'hint', 'date', 'ask'] };
export const formatFor = (play) => {
  const k = KIND_OF[play.kind] ?? 'post';
  return FORMAT_OK[k].includes(play.format) ? play.format : FORMAT_OK[k][0];
};

/* ------------------------------ the starting point ------------------------------ */

const slide = (layout, o = {}) => ({ layout, text: '', sub: '', ...o });

export const DEFAULT_FUNNEL = {
  v: 1,
  mix: 'launch',
  planByMix: true,
  stages: [
    {
      id: 'seen', name: 'Get seen', short: 'Top',
      goal: 'Reach people who don’t know Winniee yet, and get posts sent on.',
      who: 'Women who’d love to be given it, and the men they send it to.',
      measure: ['Reach from non-followers', 'Sends per reach', 'Saves', 'Follows'],
      paid: 'Boost the posts with the most sends. Later, small creators’ posts as partnership ads.',
    },
    {
      id: 'choose', name: 'Help him choose', short: 'Middle',
      goal: 'Make choosing a gift easy, and start a conversation.',
      who: 'People who have seen Winniee: followers and anyone who engaged.',
      measure: ['Saves', 'Profile visits', 'Comments with a keyword', 'DMs'],
      paid: 'Show guides and how-it-works to people who engaged in the last 30 days.',
    },
    {
      id: 'order', name: 'Get the order', short: 'Bottom',
      goal: 'Turn a ready buyer into a WhatsApp order.',
      who: 'People who engaged, visited the profile or messaged.',
      measure: ['WhatsApp chats', 'Orders', 'Cost per order'],
      paid: 'Click-to-WhatsApp ads: the piece, the price, the date it arrives.',
    },
    {
      id: 'again', name: 'After the order', short: 'After',
      goal: 'Real buyers’ photos and words, and the next occasion.',
      who: 'People who bought.',
      measure: ['Photos shared with permission', 'Repeat orders'],
      paid: 'None. Ask buyers, and remind them before the next occasion.',
    },
  ],
  /** Share of posts per stage, by the shop's moment. */
  mixes: {
    launch: { name: 'Before orders open', seen: 70, choose: 30, order: 0, again: 0 },
    usual: { name: 'Usual weeks', seen: 50, choose: 30, order: 15, again: 5 },
    occasion: { name: 'Three weeks before an occasion', seen: 30, choose: 35, order: 30, again: 5 },
  },
  plays: [
    {
      id: 'send-him', stage: 'seen', name: 'Send this to him', kind: 'carousel', who: 'her', format: 'hint', pieces: 3,
      why: 'On Instagram the gift posts that travel ask her to send them to him: “Girlies share this with him” 425K likes, “December girls share this with him” 434K, “Tag him” 138K likes and 12K comments. Sends count most for reaching new people.',
      hooks: ['Girls, send this to him.', 'December girls, send this to him.', 'Tag him. Say nothing.', 'Men, take notes.', 'Boys, save this before her birthday.'],
      slides: [slide('title', { text: 'Girls, send this to him.', pieces: 'all', swipe: true, role: 'Hook' }), slide('piece', { piece: 0, text: '{name}', sub: '{line}', role: 'Show' }), slide('piece', { piece: 1, text: '{name}', sub: '{line}', role: 'Show' }), slide('piece', { piece: 2, text: '{name}', sub: '{line}', role: 'Show' }), slide('end', { text: 'He’ll take it from here.', role: 'Ask' })],
      caption: 'For the one who never knows what to get you. Send this. He’ll take it from here.',
      cta: 'send', measure: 'Sends per reach',
    },
    {
      id: 'box-pov', stage: 'seen', name: 'She opens the box', kind: 'reel', who: 'her', format: 'macro', pieces: 1, needs: ['filmed', 'giftBox'],
      why: 'The most-liked gift jewellery on Instagram is a phone-filmed reel of her opening the box he brought: Snarx’s reels get a median 15K likes against about 500 for its carousels, and its best reach 425K to 1M. Needs real pieces and a real box, so it waits for those.',
      hooks: ['Girls, send this to him.', '{price}, for her.', 'Mujhe bhi yeh chahiye.', 'Aisa gift dilaoge?', 'POV: he finally got it right.'],
      shots: ['He walks in holding the parcel (only his shoes and hands)', 'Her hands open the parcel', 'The Winniee box, close', 'The lid lifts: the piece and the note card', 'The note, readable', 'The piece on her: ear or neck, close', 'The hook stays on screen the whole time; a trending song'],
      slides: [slide('box', { piece: 0, text: 'Girls, send this to him.', role: 'Box' }), slide('note', { piece: 0, text: '{{note:Just because}}', role: 'Note' }), slide('her', { piece: 0, text: '{name}', role: 'On her' })],
      caption: 'Girls, send this to him. {name}, in a gift box with your note.',
      cta: 'send', measure: 'Sends, reach from non-followers',
    },
    {
      id: 'fill-the-o', stage: 'seen', name: 'Which one fills the O', kind: 'reel', who: 'her', format: 'which', pieces: 4, needs: ['layout'],
      why: 'A word on screen with pieces taking turns as one letter (“8 rings. 1 word. Which one filled the gap?”) got 16.9K shares from 8K likes: more shares than likes. It needs no filming, so Charcha could make it from Winniee’s own pictures.',
      hooks: ['Which one fills the O?', 'Four pieces. One word.'],
      shots: ['The word LOVE, large, on plain parchment', 'A piece sits in the O; it changes every second', 'Four pieces, then all four together', 'Last frame: “Comment 1, 2, 3 or 4”'],
      slides: [slide('versus', { a: 0, b: 1, text: 'Which one fills the O?', role: 'Pick' }), slide('versus', { a: 2, b: 3, text: 'Or these?', role: 'Pick' }), slide('end', { text: 'Comment 1, 2, 3 or 4.', role: 'Ask' })],
      caption: 'Four pieces, one word. Comment 1, 2, 3 or 4, and send it to the one who should know.',
      cta: 'comment', measure: 'Shares and comments',
    },
    {
      id: 'look-closer', stage: 'seen', name: 'Look closer', kind: 'carousel', who: 'both', format: 'macro', pieces: 1,
      why: 'Close-ups of what’s inside the resin stop the scroll: “LOOK CLOSELY” 11.8M views, a floral resin jhumka 10.5M, a rose kept in a pendant 371K.',
      hooks: ['Look closer.', 'Zoom in.', 'What’s inside?'],
      slides: [slide('turn', { piece: 0, text: 'Look closer.', role: 'Hook' }), slide('photo', { piece: 0, photo: 'detail', role: 'Detail' }), slide('piece', { piece: 0, text: '{name}', sub: '{meaning}', role: 'Name' }), slide('her', { piece: 0, text: 'On her.', role: 'Worn' }), slide('end', { text: 'Save it for later.', role: 'Ask' })],
      caption: '{meaning} Save it for later.',
      cta: 'save', measure: 'Saves and watch time',
    },
    {
      id: 'kept', stage: 'seen', name: 'For the haldi', kind: 'carousel', who: 'her', format: 'story', pieces: 2, pick: { style: 'botanical' }, keyword: 'HALDI',
      why: 'Resin for the haldi and mehendi is where Instagram buyers ask most: “Comment link to get details” 4,406 comments, a resin haldi carousel 3,179 comments, “2026 brides, your Haldi look…” 1,146. Comments beat likes here, which means people want to buy. Only for pieces with pressed flowers.',
      hooks: ['Fresh flowers wilt by the sangeet.', '2027 brides, your haldi needs these.', 'Haldi jewellery that lasts past the haldi.'],
      slides: [slide('title', { text: 'Fresh flowers wilt by the sangeet.', sub: 'These are kept in resin.', pieces: 'all', role: 'Hook' }), slide('turn', { piece: 0, text: '{name}', role: 'Detail' }), slide('look', { pieces: 'all', text: 'For the haldi, the mehendi and every photo after.', role: 'Occasion' }), slide('end', { text: 'Comment HALDI for the set.', role: 'Ask' })],
      caption: 'Pressed flowers, kept in resin. For the haldi, the mehendi and every photo after. Comment HALDI and we’ll send you the set.',
      cta: 'comment', measure: 'HALDI comments, sends',
    },
    {
      id: 'what-she-opens', stage: 'seen', name: 'What she opens', kind: 'carousel', who: 'both', format: 'how', pieces: 1, needs: ['giftBox'],
      why: 'Gift boxes being opened are among the most watched gift posts (5.8M, 995K, 994K views). For a gift, the box is half the present.',
      hooks: ['What she opens.', 'Before she sees the piece.'],
      slides: [slide('box', { piece: 0, text: 'What she opens.', role: 'Hook' }), slide('note', { piece: 0, text: '{{note:Just because}}', role: 'Note' }), slide('piece', { piece: 0, text: '{name}', sub: '{line}', role: 'Piece' }), slide('list', { text: 'In the parcel', items: ['A gift box', 'Your note on a card', 'No prices'], role: 'What’s in it' }), slide('end', { text: 'Save it for her birthday.', role: 'Ask' })],
      caption: 'What she opens: a gift box, your note on a card, and no prices.',
      cta: 'save', measure: 'Saves and watch time',
    },
    {
      id: 'pick-one', stage: 'seen', name: 'Pick one', kind: 'carousel', who: 'her', format: 'which', pieces: 4,
      why: 'Asking for a pick brings comments, and women tag the one who should be taking notes.',
      hooks: ['Pick one. He’s watching.', 'Left or right?'],
      slides: [slide('versus', { a: 0, b: 1, text: 'Pick one. He’s watching.', role: 'Hook' }), slide('versus', { a: 2, b: 3, text: 'And this one?', role: 'Again' }), slide('end', { text: 'Comment 1 or 2, and tag him.', role: 'Ask' })],
      caption: 'Comment 1 or 2, and tag the one who should be taking notes.',
      cta: 'comment', measure: 'Comments and sends',
    },
    {
      id: 'by-budget', stage: 'choose', name: 'By budget', kind: 'carousel', who: 'him', format: 'budget', pieces: 0, keyword: 'GIFT',
      why: 'Gift guides by price get saved and sent. GIVA’s festive carousels are reported to beat discount banners by 40%, and most Indian jewellery ads lead with discounts, so guides stand out.',
      hooks: ['What to get her, by budget.', 'Her gift, sorted by budget.'],
      slides: [slide('title', { text: 'What to get her, by budget.', pieces: 'all', swipe: true, role: 'Hook' }), slide('grid', { under: 699, text: 'Under ₹699', prices: true, role: 'Budget' }), slide('grid', { under: 999, text: 'Under ₹999', prices: true, role: 'Budget' }), slide('grid', { under: 1499, text: 'Under ₹1,499', prices: true, role: 'Budget' }), slide('end', { text: 'Comment GIFT and we’ll help you pick.', role: 'Ask' })],
      caption: 'Her gift, by budget. Comment GIFT, tell us who it’s for, and we’ll help you choose.',
      cta: 'comment', measure: 'Saves and GIFT comments',
    },
    {
      id: 'by-who', stage: 'choose', name: 'By who she is', kind: 'carousel', who: 'him', format: 'finder', pieces: 4, pick: { who: ['wife', 'sister', 'mother', 'friend'] }, keyword: 'GIFT',
      why: 'The top jewellery gift guide on Instagram sorts by the kind of girl she is, not the price: “for the girl who has everything”, “for the coolest girl you know”, “for the minimalist”. One look on every slide (the piece, worn, boxed), and the last slide asks for a comment (Kampy, 1,316 likes, first in “jewellery gift guide”).',
      hooks: ['Gifts for every girl on your list.', 'Who is she?', 'Non-boring gifts for her.'],
      slides: [slide('title', { text: 'Gifts for every girl on your list.', pieces: 'all', swipe: true, role: 'Hook' }), slide('piece', { piece: 0, text: 'For the girl who has everything', sub: '{name}, {price}', role: 'Her' }), slide('piece', { piece: 1, text: 'For the one who dresses up for everything', sub: '{name}, {price}', role: 'Her' }), slide('piece', { piece: 2, text: 'For the minimalist', sub: '{name}, {price}', role: 'Her' }), slide('piece', { piece: 3, text: 'For your best friend', sub: '{name}, {price}', role: 'Her' }), slide('end', { text: 'Comment GIFT and we’ll help you pick.', role: 'Ask' })],
      caption: 'One for every girl on your list. Comment GIFT, tell us about her, and we’ll help you pick.',
      cta: 'comment', measure: 'Saves and GIFT comments',
    },
    {
      id: 'how-it-works', stage: 'choose', name: 'How gifting works', kind: 'carousel', who: 'him', format: 'how', pieces: 3, needs: ['giftBox'],
      why: 'Men buying for women worry about the size, the price slip and the date. Answering that is the teaching content Indian jewellery brands rarely run, and it does well with people who have already seen you.',
      hooks: ['Gifting her? Sorted.', 'Four things you won’t worry about.'],
      slides: [slide('title', { text: 'Gifting her? Sorted.', pieces: 'all', role: 'Hook' }), slide('box', { piece: 0, text: 'In a gift box, with your note.', role: 'Box' }), slide('list', { text: 'What you won’t worry about', items: ['No prices in the parcel', 'The date it arrives, before you pay', 'Not her size? Exchange it unworn within {{exchangeDays}} days', 'Free shipping from {{freeShippingFrom}}'], role: 'Reasons' }), slide('end', { text: 'Save this for her birthday.', role: 'Ask' })],
      caption: 'No prices in the parcel, your note on a card, and the date before you pay. Not her size? Exchange it unworn within {{exchangeDays}} days.',
      cta: 'save', measure: 'Saves and DMs',
    },
    {
      id: 'what-to-write', stage: 'choose', name: 'What to write', kind: 'carousel', who: 'him', format: 'card', pieces: 3,
      why: 'Card lines get saved for the day, and they settle the last worry before buying.',
      hooks: ['Don’t know what to write on the card?', 'Take one.'],
      slides: [slide('title', { text: 'Don’t know what to write on the card?', pieces: 'all', role: 'Hook' }), slide('note', { piece: 0, text: '{{note:Birthday}}', role: 'Line' }), slide('note', { piece: 1, text: '{{note:Anniversary}}', role: 'Line' }), slide('note', { piece: 2, text: '{{note:Just because}}', role: 'Line' }), slide('end', { text: 'Save it for the day.', role: 'Ask' })],
      caption: 'Three lines for the card. Save it for the day.',
      cta: 'save', measure: 'Saves',
    },
    {
      id: 'no-size', stage: 'choose', name: 'No size to guess', kind: 'carousel', who: 'him', format: 'nosize', pieces: 3, pick: { noSize: true },
      why: 'Not knowing her size stops men buying jewellery. These pieces need none.',
      hooks: ['Don’t know her size?', 'No size to guess.'],
      slides: [slide('title', { text: 'Don’t know her size?', sub: 'You don’t need it.', pieces: 'all', role: 'Hook' }), slide('piece', { piece: 0, text: '{name}', sub: '{price}', role: 'Pick' }), slide('piece', { piece: 1, text: '{name}', sub: '{price}', role: 'Pick' }), slide('piece', { piece: 2, text: '{name}', sub: '{price}', role: 'Pick' }), slide('end', { text: 'Comment GIFT and we’ll help.', role: 'Ask' })],
      caption: 'No size to guess. Comment GIFT and we’ll help you choose.',
      cta: 'comment', measure: 'Saves and GIFT comments',
    },
    {
      id: 'the-piece', stage: 'order', name: 'The piece, all of it', kind: 'carousel', who: 'him', format: 'macro', pieces: 1, needs: ['giftBox'],
      why: 'At the bottom, product carousels with pictures of it worn, the price and reasons to trust do best: product ads with lifestyle pictures and badges are reported 34 to 54% above plain catalogue ads, and GIVA’s ads end on a ticked list.',
      hooks: ['{name}.', 'Her next favourite.'],
      slides: [slide('her', { piece: 0, text: 'Her next favourite.', role: 'Hook' }), slide('photo', { piece: 0, photo: 'detail', role: 'Detail' }), slide('piece', { piece: 0, text: '{name}', sub: '{line}', price: true, role: 'Price' }), slide('list', { text: '{name}, {price}', items: ['In a gift box, with your note', 'No prices in the parcel', 'Exchange it unworn within {{exchangeDays}} days'], role: 'Reasons' }), slide('end', { text: 'DM us to order.', role: 'Ask' })],
      caption: '{name}, {price}. {line} DM us to order; we reply on WhatsApp.',
      cta: 'dm', measure: 'DMs and orders',
    },
    {
      id: 'order-by', stage: 'order', name: 'In time for the day', kind: 'carousel', who: 'him', format: 'date', pieces: 3,
      why: 'Occasions turn browsing into buying. The date to order by is a true fact from the shop’s delivery days, never made-up urgency.',
      hooks: ['{{occasion}} is on {{occasionDate}}.', 'Order by {{orderBy}}.'],
      slides: [slide('title', { text: '{{occasion}} is on {{occasionDate}}.', pieces: 'all', role: 'Hook' }), slide('grid', { pieces: 'all', text: 'In time for {{occasion}}', prices: true, role: 'Picks' }), slide('list', { text: 'Order by {{orderBy}}', items: ['Arrives before {{occasion}}', 'In a gift box, with your note', 'No prices in the parcel'], role: 'Facts' }), slide('end', { text: 'DM us to order.', role: 'Ask' })],
      caption: '{{occasion}} is on {{occasionDate}}. Order by {{orderBy}} and it arrives in time.',
      cta: 'dm', measure: 'DMs and orders',
    },
    {
      id: 'his-questions', stage: 'order', name: 'What he asks', kind: 'carousel', who: 'him', format: 'how', pieces: 1,
      why: 'The last doubts before a gift order are the date, the size and the price slip. Answered in a post, they stop being questions.',
      hooks: ['What he asks before he buys.'],
      slides: [slide('title', { text: 'What he asks before he buys.', pieces: 'all', role: 'Hook' }), slide('chat', { messages: [{ me: true, text: 'Will it reach her by Saturday?' }, { text: 'You see the date before you pay.' }], role: 'Date' }), slide('chat', { messages: [{ me: true, text: 'What if it’s not her size?' }, { text: 'Exchange it unworn within {{exchangeDays}} days.' }], role: 'Size' }), slide('chat', { messages: [{ me: true, text: 'Will she see the price?' }, { text: 'No prices in the parcel. Just your note.' }], role: 'Price' }), slide('end', { text: 'Ask us anything in DM.', role: 'Ask' })],
      caption: 'The date, the size and the price slip: answered. Ask us anything in DM.',
      cta: 'dm', measure: 'DMs',
    },
    {
      id: 'what-she-said', stage: 'again', name: 'What she said', kind: 'carousel', who: 'both', format: 'story', pieces: 1, needs: ['buyer'],
      why: 'Real buyers’ photos and words are the strongest proof there is, and the only kind Winniee uses: never invented, always with permission.',
      hooks: ['What she said when she opened it.'],
      slides: [slide('title', { text: 'What she said when she opened it.', pieces: 'all', role: 'Hook' }), slide('photo', { piece: 0, photo: 'styled', text: '', role: 'Her photo (with permission)' }), slide('end', { text: 'Thank you for sharing.', role: 'Thanks' })],
      caption: 'Shared with her permission. Thank you.',
      cta: 'follow', measure: 'Saves and follows',
    },
    {
      id: 'care', stage: 'again', name: 'Keep it like new', kind: 'carousel', who: 'both', format: 'how', pieces: 1,
      why: 'Care tips keep pieces looking new and give buyers a reason to come back to the account.',
      hooks: ['Keep it like new.'],
      slides: [slide('title', { text: 'Keep it like new.', pieces: 'all', role: 'Hook' }), slide('list', { text: 'How to care for resin', items: '{{care}}', role: 'Care' }), slide('end', { text: 'Save it.', role: 'Ask' })],
      caption: 'How to keep resin glossy and clear. Save it.',
      cta: 'save', measure: 'Saves',
    },
  ],
  keywords: [
    { word: 'GIFT', reply: 'Happy to help. Who is it for, and what’s your budget? A few to start: {{picks}}. {{orders}}' },
    { word: 'SIZE', reply: 'Earrings and pendants need no size. Bangles come in 2.4, 2.6 and 2.8; not sure? Exchange it unworn within {{exchangeDays}} days. {{orders}}' },
    { word: 'PRICE', reply: 'Our pieces are {{priceRange}}, with free shipping from {{freeShippingFrom}}. Which one did you like? {{orders}}' },
    { word: 'HALDI', reply: 'Here’s the set: {{picks}}. When is the haldi? We’ll tell you the date it reaches you. {{orders}}' },
  ],
  profile: {
    bio: ['Resin jewellery to gift her.', 'Designed in India. Gift box and your note.', 'Comment GIFT on any post.'],
    highlights: [
      { name: 'By budget', play: 'by-budget' }, { name: 'How it works', play: 'how-it-works' }, { name: 'Notes', play: 'what-to-write' },
      { name: 'Delivery', play: 'his-questions' }, { name: 'Care', play: 'care' }, { name: 'Her words', play: 'what-she-said' },
    ],
    pinned: ['send-him', 'by-budget', 'how-it-works'],
    pinNote: 'Once a post takes off, pin it in place of the first: brands keep their best one pinned for months (Snarx 1M, artbygauri 332K).',
  },
  paid: {
    campaigns: [
      { name: 'Main', share: 80, goal: 'Sales, or WhatsApp chats', audience: 'Broad: India, 22 to 45, men and women. Meta finds the buyers.', creatives: '10 to 15 different ones, from every stage: a send-this, a close-up, the budget guide, how it works, product carousels.' },
      { name: 'Tests', share: 20, goal: 'The same', audience: 'The same', creatives: '3 to 5 new ideas a week. Winners move to Main.' },
      { name: 'Creators', share: 0, goal: 'Reach', audience: 'Their followers, then as partnership ads', creatives: 'Small creators post Winniee with you as collaborator; run the best as partnership ads.' },
    ],
    note: 'Boost what already did well on its own: the posts with the most sends and saves. One broad campaign with many truly different creatives beats many small audiences, because Meta matches each creative to the people it suits. Measure cost per WhatsApp chat and per order; Indian jewellery brands are reported to make 2 to 3 times their ad spend back.',
    budget: '',
  },
  research: [
    { from: 'instagram', say: 'Small gift-jewellery brands: reels get far more than carousels. Snarx (last 36 posts): reels median 15K likes, carousels about 500. Bold Petals: 1.8K against 480. Reels find new people; carousels are for people who already know you.', src: 'https://www.instagram.com/snarx.in/' },
    { from: 'instagram', say: '37 top reels watched frame by frame. Gift reels are nearly all a box being opened: his hands or her POV, the lid lifts (often fairy lights inside), 6 to 25 seconds, a trending song, no talking. One line sits on screen from the first frame: a price (“Just for ₹149, for her 🥺”) or a send line (“Girlies share this with him”, 425K likes).', src: 'https://www.instagram.com/p/DgebMhOP31r/' },
    { from: 'instagram', say: 'What else took off without a box: a pendant being put on, 7 seconds (350K); a necklace on sunlit linen, 6 seconds (97K); the word LOVE with rings taking turns as the O (16.9K shares); a man talking through gift ideas for her (174K).', src: 'https://www.instagram.com/p/DaA1Om9vxGq/' },
    { from: 'instagram', say: 'Resin reels are “how it’s made”: flowers into the bezel, the pour, the UV lamp, then the finished piece held up. The one premium resin brand shows the set on a model, close, and on a bust. Haldi sellers film their shop counter with prices.', src: 'https://www.instagram.com/p/DU9y7aOCGmY/' },
    { from: 'instagram', say: '“Comment a word for the link” turns posts into thousands of comments, and comments push reach: 18K comments on a ₹149 box, 49K on “Please don’t share this reel on my DM”, 19K on “Comment ‘Gifts’ for links”.', src: 'https://www.instagram.com/p/DfmZbatO-yj/' },
    { from: 'instagram', say: 'Resin for the haldi, mehendi and carnival is a buying niche: comments beat likes (4,406 comments on “Comment link to get details”; 3,179 on a resin haldi carousel).', src: 'https://www.instagram.com/p/DZSUz08SEkn/' },
    { from: 'instagram', say: 'The top jewellery gift-guide carousel sorts by her type (“for the girl who has everything”, “for the minimalist”), the same look on every slide (the piece, worn, boxed), and ends with “Comment GIFT GUIDE”.', src: 'https://www.instagram.com/p/DfU81IeIdtM/' },
    { from: 'instagram', say: 'Big brands’ own posts get little (GIVA, last 48: median 150 likes; sale posts the least). Their best are creators posting with them: 4,455 and 2,287 likes.', src: 'https://www.instagram.com/giva.co/' },
    { from: 'instagram', say: 'Resin search is mostly “how it’s made” videos (1M, 369K) and resin-kit sellers. Few resin brands sell gifts, so the gift angle is open.', src: 'https://www.instagram.com/explore/search/keyword/?q=resin%20jewellery' },
    { from: 'web', say: 'Carousels earn the most saves and engagement; reels reach the most people. Single pictures keep falling.', src: 'https://metricool.com/press-release-instagram-study-2026/' },
    { from: 'web', say: 'Watch time, likes and sends are Instagram’s top signals; sends matter most for reaching people who don’t follow you.', src: 'https://buffer.com/resources/instagram-algorithms/' },
    { from: 'web', say: 'Meta now favours one broad campaign with many different creatives over many audiences.', src: 'https://confect.io/tactics/meta-andromeda-2026' },
    { from: 'web', say: 'Jewellery: UGC opens, teaching and carousels warm up, product ads with lifestyle pictures close. Discount ads are saturated in India; teaching is rare.', src: 'https://www.quickads.ai/jewelry-report' },
    { from: 'web', say: 'Comment-a-word-to-get-a-DM is how gift posts sell now (“Comment ‘Gift’ for the link”). Vendors report 12% to 35% of those DMs buying; test it yourself.', src: 'https://creatorlanehq.com/blog/dm-automation-for-jewelry-brands-2026' },
    { from: 'web', say: 'Ads that speak to the man choosing (“You want her to feel chosen”) and creator partnership ads run for months in India’s Ad Library.', src: 'https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=IN&q=gift%20for%20her%20jewellery&search_type=keyword_unordered' },
  ],
};

/* ------------------------------ facts and words ------------------------------ */

const DAY = 86400000;
const iso = (t) => new Date(t).toISOString().slice(0, 10);
const nice = (date) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', timeZone: 'UTC' });
/** The last day to order so it arrives in time: the shop's own rule (dates.js). */
export const orderBy = (date, d) => lastDay(date, d.commerce?.days ?? { dispatch: [2, 4], delivery: [3, 7] });
/** The next occasion from a date, with a day to order by that hasn't passed. */
export function nextOccasion(d, today) {
  return (d.days ?? []).find((x) => x.date >= today && orderBy(x.date, d) >= today) ?? null;
}

/** Shop facts in a play's words: {{exchangeDays}}, {{freeShippingFrom}}, {{occasion}}, {{note:Birthday}}… */
export function facts(text, d, ctx = {}) {
  const c = d.commerce ?? {};
  const occ = ctx.occasion ?? nextOccasion(d, ctx.today ?? iso(Date.now()));
  const live = (d.forSale ?? []).filter(hasPrice);
  const lo = Math.min(...live.map((p) => p.price)), hi = Math.max(...live.map((p) => p.price));
  const picks = (ctx.picks ?? live.slice(0, 3)).map((p) => `${p.name} ${inr(p.price)}`).join(', ');
  const map = {
    exchangeDays: String(c.exchangeDays ?? 7), freeShippingFrom: inr(c.freeShipping ?? 0), shipping: inr(c.shipping ?? 0), dispatch: c.dispatchDays ?? '', delivery: c.deliveryDays ?? '',
    occasion: occ?.name ?? 'The day', occasionDate: occ ? nice(occ.date) : '', orderBy: occ ? nice(orderBy(occ.date, d)) : '',
    picks, priceRange: live.length ? `${inr(lo)} to ${inr(hi)}` : '', orders: ctx.orders === 'open' ? 'We take orders on WhatsApp.' : 'Orders open soon.',
  };
  return String(text ?? '').replace(/\{\{\s*([a-zA-Z]+)(?::([^}]+))?\s*\}\}/g, (m, key, arg) => {
    if (key === 'note') {
      const n = (d.gifting?.notes ?? []).find((x) => x.occasion.toLowerCase() === String(arg).trim().toLowerCase()) ?? d.gifting?.notes?.[0];
      return n?.lines?.[0] ?? m;
    }
    return key in map ? map[key] : m;
  }).replace(/\s{2,}/g, ' ').trim();
}

const meaning = (p) => (p.facts?.meaning && !/paint/i.test(p.facts.meaning) ? p.facts.meaning : p.description?.[0]?.split(/(?<=\.)\s/)[0] ?? p.gift ?? '');
/** A slide's own piece in its words: {name}, {price}, {line}, {meaning}. */
export function pieceWords(text, p) {
  if (!p) return String(text ?? '').replace(/\{(name|price|line|meaning)\}/g, '');
  return String(text ?? '').replace(/\{(name|price|line|meaning)\}/g, (_, k) => ({ name: p.name, price: hasPrice(p) ? inr(p.price) : '', line: p.gift ?? p.short ?? '', meaning: meaning(p) })[k]);
}
const words = (t, p, d, ctx) => pieceWords(facts(t, d, ctx), p);

/* ------------------------------ pieces ------------------------------ */

const seeded = (s) => { let x = 0; for (const c of String(s)) x = (x * 31 + c.charCodeAt(0)) >>> 0; return x; };
/** Pieces a play suits, best first: from its rule (a style, who it's for, no size), else spread round the shop. */
export function suggestPieces(play, d, seed = 0) {
  const n = Math.max(0, Math.min(4, Number(play.pieces) || 0));
  if (!n) return [];
  const pool = (d.ours ?? []).filter((p) => !play.needs?.includes('price') || hasPrice(p));
  let list = pool;
  if (play.pick?.style) list = pool.filter((p) => p.styles?.includes(play.pick.style));
  if (play.pick?.noSize) list = pool.filter((p) => noSize({ variants: [], ...p }));
  if (play.pick?.who) {
    const out = [];
    for (const r of play.pick.who) { const s = (d.picks?.(r, null, 'any') ?? []).find((x) => !out.includes(x) && d.piece(x)); if (s) out.push(s); }
    list = [...out.map((s) => d.piece(s)), ...pool.filter((p) => !out.includes(p.slug))];
  }
  if (list.length < n) list = [...list, ...pool.filter((p) => !list.includes(p))];
  const keep = play.pick?.who ? list : [...list].sort((a, b) => (seeded(seed + a.slug + play.id) % 997) - (seeded(seed + b.slug + play.id) % 997));
  return keep.slice(0, n).map((p) => p.slug);
}

/** Up to four pieces under a price, cheapest last so the tiles show a spread. */
const under = (d, max, seed) => (d.forSale ?? []).filter((p) => hasPrice(p) && p.price < max && !(p.design && p.pictures === 'reference')).sort((a, b) => (seeded(seed + a.slug) % 997) - (seeded(seed + b.slug) % 997)).slice(0, 4).map((p) => p.slug);

/* ------------------------------ a play as a post ------------------------------ */

/** The scenes Charcha draws for a play with its pieces, and its caption. ctx: { orders, today, seed } */
export function specFor(play, slugs, d, ctx = {}) {
  const kind = KIND_OF[play.kind] ?? 'post';
  const ps = slugs.map((s) => d.piece(s)).filter(Boolean);
  const at = (i) => ps[Math.min(Math.max(0, Number(i) || 0), ps.length - 1)];
  const all = ps.map((p) => p.slug);
  const fill = (t, p) => words(t, p, d, { ...ctx, picks: ps.length ? ps : undefined });
  const list = (kind === 'story' ? play.slides.slice(0, 1) : play.slides).filter(Boolean);
  const scenes = list.map((s) => {
    const p = at(s.piece ?? 0), theme = s.theme ?? (s.layout === 'note' ? 'sage' : 'parchment');
    const pieces = s.under ? under(d, s.under, ctx.seed ?? 0) : s.pieces === 'all' || !s.pieces ? all : [].concat(s.pieces).map((i) => at(i)?.slug).filter(Boolean);
    const text = fill(s.text, p), sub = s.sub ? fill(s.sub, p) : undefined;
    switch (s.layout) {
      case 'title': return { scene: 'title', theme, text, sub, pieces: pieces.length ? pieces : all, swipe: Boolean(s.swipe) };
      case 'piece': return p ? { scene: 'piece', theme, slug: p.slug, text: text || p.name, sub, price: s.price && hasPrice(p) ? inr(p.price) : undefined } : null;
      case 'turn': return p ? { scene: 'turn', cam: 'macro', slug: p.slug, text } : null;
      case 'photo': return p ? { scene: 'photo', photo: s.photo ?? 'styled', slug: p.slug, text } : null;
      case 'her': return p ? { scene: 'her', slug: p.slug, text } : null;
      case 'versus': { const a = at(s.a ?? 0), b = at(s.b ?? 1); return a && b && a !== b ? { scene: 'versus', a: a.slug, b: b.slug, text } : null; }
      case 'grid': return pieces.length ? { scene: 'grid', theme, text, pieces: pieces.slice(0, 4), prices: Boolean(s.prices) } : null;
      case 'look': return pieces.length ? { scene: 'look', theme, text, pieces: pieces.slice(0, 4) } : null;
      case 'box': return p ? { scene: 'box', theme, slug: p.slug, text } : null;
      case 'note': return p ? { scene: 'note', theme, slug: p.slug, text } : null;
      case 'list': { const items = s.items === '{{care}}' ? (d.care ?? []).slice(0, 4) : (s.items ?? []).map((x) => fill(x, p)).filter(Boolean); return { scene: 'list', text, items: items.length ? items : ['…'] }; }
      case 'chat': return { scene: 'chat', text, messages: (s.messages ?? []).map((m) => ({ me: Boolean(m.me), text: fill(m.text, p) })) };
      default: return { scene: 'end', text: text || 'Follow for more', tagline: d.brand?.tagline ?? '' };
    }
  }).filter(Boolean);
  if (!scenes.length) scenes.push({ scene: 'end', text: 'Follow for more', tagline: d.brand?.tagline ?? '' });
  return { kind, size: SIZES[kind], scenes, caption: kind === 'story' ? '' : fill(play.caption, ps[0]) };
}

/* ------------------------------ checks ------------------------------ */

/** Why a play can't go out yet, and anything its words break. ctx: { orders, website, today, real } */
export function playStatus(play, d, ctx = {}) {
  const needs = [];
  if (play.needs?.includes('giftBox') && !d.commerce?.giftBox) needs.push('Gift boxes are switched off in the shop');
  if (play.needs?.includes('buyer')) needs.push('A real buyer’s photo and words, with her permission');
  if (play.needs?.includes('filmed')) needs.push('Filming on a phone, with real pieces');
  if (play.needs?.includes('layout')) needs.push('A new reel layout in Charcha');
  if (play.needs?.includes('real') && !(d.forSale ?? []).some((p) => !p.design || p.shop)) needs.push('Real pieces in the shop');
  if (/\{\{\s*(occasion|orderBy)/.test(JSON.stringify(play)) && !nextOccasion(d, ctx.today ?? iso(Date.now()))) needs.push('No occasion coming up');
  const slugs = suggestPieces(play, d, 0);
  const spec = specFor(play, slugs, d, ctx);
  const drawn = spec.scenes.flatMap((s) => [s.text, s.sub, ...(s.items ?? []), ...(s.messages ?? []).map((m) => m.text)]).filter(Boolean).join('\n');
  const rules = [...check(drawn, 'image', ctx), ...check(spec.caption, 'caption', ctx), ...(play.hooks ?? []).flatMap((x) => check(words(x, d.piece(slugs[0]), d, ctx), 'image', ctx))];
  const closed = rules.filter((p) => p.id === 'closed');
  if (closed.length) needs.push('Orders to be open');
  const problems = rules.filter((p) => p.id !== 'closed').filter((p, i, a) => a.findIndex((x) => x.say === p.say) === i);
  return { needs, problems, ready: !needs.length && !problems.some((p) => p.stop) };
}

/* ------------------------------ the mix ------------------------------ */

/** Which stage a planned item serves: its play's, or its content kind's. */
export const stageOf = (it) => it.funnel?.stage ?? PILLAR_STAGE[it.pillar] ?? 'seen';
/** Share of planned posts per stage, from a date for some days. */
export function mixOf(items, from, days = 28) {
  const to = iso(Date.parse(`${from}T00:00:00Z`) + (days - 1) * DAY);
  const list = items.filter((it) => it.date >= from && it.date <= to && it.status !== 'skipped');
  const out = Object.fromEntries(STAGE_IDS.map((s) => [s, 0]));
  for (const it of list) out[stageOf(it)]++;
  return { total: list.length, counts: out, share: Object.fromEntries(STAGE_IDS.map((s) => [s, list.length ? Math.round((out[s] / list.length) * 100) : 0])) };
}
/** The planner's weights for Charcha's content kinds, from a stage mix. */
export function weightsFor(mix) {
  const m = { seen: 0, choose: 0, order: 0, ...mix };
  const w = { show: m.seen * 0.6, play: m.seen * 0.25, hint: m.seen * 0.15, find: m.choose * 0.6, help: m.choose * 0.4, date: Math.max(3, m.order * 0.3) };
  return Object.fromEntries(Object.entries(w).map(([k, v]) => [k, Math.round(v * 10) / 10]));
}

/* ------------------------------ keeping it whole ------------------------------ */

const str = (v, n = 400) => (typeof v === 'string' ? v.slice(0, n) : '');
const strs = (v, n = 12, len = 300) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, n).map((x) => x.slice(0, len)) : []);
const LAYOUTS = new Set(SLIDES.map(([k]) => k));
const cleanSlide = (s) => {
  if (!s || !LAYOUTS.has(s.layout)) return null;
  const out = { layout: s.layout, text: str(s.text, 200), sub: str(s.sub, 200), role: str(s.role, 40) };
  for (const k of ['piece', 'a', 'b']) if (Number.isInteger(s[k]) && s[k] >= 0 && s[k] < 4) out[k] = s[k];
  if (s.pieces === 'all') out.pieces = 'all';
  else if (Array.isArray(s.pieces)) out.pieces = s.pieces.filter((i) => Number.isInteger(i) && i >= 0 && i < 4).slice(0, 4);
  if (Number(s.under) > 0) out.under = Math.round(Number(s.under));
  for (const k of ['swipe', 'prices', 'price']) if (s[k]) out[k] = true;
  if (['styled', 'detail'].includes(s.photo)) out.photo = s.photo;
  if (['parchment', 'sage', 'champagne', 'forest', 'blush', 'white'].includes(s.theme)) out.theme = s.theme;
  if (s.items === '{{care}}') out.items = '{{care}}';
  else if (Array.isArray(s.items)) out.items = strs(s.items, 8, 120);
  if (Array.isArray(s.messages)) out.messages = s.messages.slice(0, 6).map((m) => ({ me: Boolean(m?.me), text: str(m?.text, 160) }));
  return out;
};
const cleanPlay = (p, i) => {
  if (!p || typeof p !== 'object') return null;
  const id = (str(p.id, 40).toLowerCase().replace(/[^a-z0-9-]/g, '') || `play-${i + 1}`);
  return {
    id, stage: STAGE_IDS.includes(p.stage) ? p.stage : 'seen', name: str(p.name, 60) || 'New play', kind: KIND_OF[p.kind] ? p.kind : 'carousel', who: WHO.some(([k]) => k === p.who) ? p.who : 'both',
    format: str(p.format, 20), pieces: Math.max(0, Math.min(4, Math.round(Number(p.pieces) || 0))),
    ...(p.pick && typeof p.pick === 'object' ? { pick: { ...(str(p.pick.style, 30) ? { style: str(p.pick.style, 30) } : {}), ...(p.pick.noSize ? { noSize: true } : {}), ...(Array.isArray(p.pick.who) ? { who: strs(p.pick.who, 4, 20) } : {}) } } : {}),
    ...(Array.isArray(p.needs) ? { needs: p.needs.filter((x) => ['giftBox', 'buyer', 'price', 'filmed', 'real', 'layout'].includes(x)) } : {}),
    ...(str(p.keyword, 20) ? { keyword: str(p.keyword, 20).toUpperCase() } : {}),
    why: str(p.why, 600), hooks: strs(p.hooks, 8, 160), ...(Array.isArray(p.shots) ? { shots: strs(p.shots, 12, 160) } : {}), slides: (Array.isArray(p.slides) ? p.slides : []).slice(0, 10).map(cleanSlide).filter(Boolean),
    caption: str(p.caption, 2000), cta: CTAS.some(([k]) => k === p.cta) ? p.cta : 'save', measure: str(p.measure, 80),
  };
};
/** A funnel as saved: only known fields, within sizes; anything missing comes from the starting point. */
export function cleanFunnel(f) {
  const base = DEFAULT_FUNNEL;
  if (!f || typeof f !== 'object') return structuredClone(base);
  const stages = base.stages.map((b) => {
    const s = (Array.isArray(f.stages) ? f.stages : []).find((x) => x?.id === b.id) ?? {};
    return { id: b.id, short: b.short, name: str(s.name, 40) || b.name, goal: str(s.goal, 300) || b.goal, who: str(s.who, 300) || b.who, measure: Array.isArray(s.measure) ? strs(s.measure, 6, 60) : b.measure, paid: str(s.paid, 400) || b.paid };
  });
  const mixes = Object.fromEntries(Object.entries(base.mixes).map(([k, b]) => {
    const m = f.mixes?.[k] ?? {};
    return [k, { name: b.name, ...Object.fromEntries(STAGE_IDS.map((s) => [s, Math.max(0, Math.min(100, Math.round(Number(m[s] ?? b[s]) || 0)))])) }];
  }));
  const plays = (Array.isArray(f.plays) ? f.plays : base.plays).slice(0, 60).map(cleanPlay).filter(Boolean);
  const seen = new Set();
  for (const p of plays) { while (seen.has(p.id)) p.id = `${p.id}-2`; seen.add(p.id); }
  const profile = f.profile ?? base.profile;
  return {
    v: 1, mix: f.mix in mixes ? f.mix : base.mix, planByMix: f.planByMix !== false,
    stages, mixes, plays,
    keywords: (Array.isArray(f.keywords) ? f.keywords : base.keywords).slice(0, 12).map((k) => ({ word: str(k?.word, 20).toUpperCase().replace(/[^A-Z0-9]/g, ''), reply: str(k?.reply, 900) })).filter((k) => k.word),
    profile: { bio: strs(profile.bio, 4, 80), highlights: (Array.isArray(profile.highlights) ? profile.highlights : []).slice(0, 8).map((x) => ({ name: str(x?.name, 15), play: str(x?.play, 40) })).filter((x) => x.name), pinned: strs(profile.pinned, 3, 40), pinNote: str(profile.pinNote, 300) },
    paid: { campaigns: (Array.isArray(f.paid?.campaigns) ? f.paid.campaigns : base.paid.campaigns).slice(0, 4).map((c) => ({ name: str(c?.name, 40), share: Math.max(0, Math.min(100, Math.round(Number(c?.share) || 0))), goal: str(c?.goal, 120), audience: str(c?.audience, 200), creatives: str(c?.creatives, 300) })), note: str(f.paid?.note, 600) || base.paid.note, budget: str(f.paid?.budget, 60) },
    research: Array.isArray(f.research) ? f.research.slice(0, 20).map((r) => ({ from: r?.from === 'web' ? 'web' : 'instagram', say: str(r?.say, 400), src: /^https:\/\//.test(r?.src ?? '') ? str(r.src, 400) : '' })).filter((r) => r.say) : base.research,
  };
}
