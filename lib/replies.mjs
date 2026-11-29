// Drafts an answer to a pasted message, from the catalogue and the shop's rules. It never invents:
// when it doesn't know, or someone is unhappy, it hands over to the owner.
import { inr, noSize } from '../web/shared/data.js';
import { addDays, arrives, dayMonth, today as todayIst } from '../web/shared/dates.js';
import { check } from '../web/shared/rules.js';

const HINGLISH = /\b(kya|kitna|kitne|kitni|hai|hain|chahiye|bhai|kab|milega|milegi|mujhe|liye|biwi|patni|behen|didi|mummy|karo|kaise|kaisa|nahi|mein|ka|ki|ke|aap|wala|wali|batao|dikhao|paisa|rupaye)\b/gi;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

const INTENTS = [
  ['complaint', /\b(broken|broke|damaged?|cracked|wrong (item|piece|product|order)|not (received|delivered)|never (came|arrived)|refund|fraud|scam|cheat(ed)?|worst|terrible|disappoint|angry|complain|tuta|toot|kharab|galat|paise wapas)\b/i],
  ['status', /\b(where('s| is)? my (order|parcel)|track(ing)?|order status|my order|kab (aayega|milega|pahu))\b/i],
  ['bulk', /\b(bulk|wholesale|resell|corporate|50 pieces|100 pieces|\d{2,} (pcs|pieces)|return gifts?)\b/i],
  ['collab', /\b(collab|influencer|barter|promot(e|ion)|paid partnership|shoot for you|model for)\b/i],
  ['custom', /\b(custom|customi[sz]e|personali[sz]ed?|engrave|initials?|name on|own (photo|flower|design)|different colou?r)\b/i],
  ['discount', /\b(discount|offer|sale|coupon|code|best price|last price|less price|kam (karo|kar)|negotiat|cheaper|thoda kam)\b/i],
  ['cod', /\b(cod|cash on delivery|cash)\b/i],
  ['exchange', /\b(return|exchange|refund policy|doesn'?t fit|what if (it|she)|not like|change (it|the size)|wapas)\b/i],
  ['skin', /\b(allerg|sensitive skin|rash|hypoallergenic|nickel|skin safe|irritat)\w*/i],
  ['water', /\b(water|tarnish|shower|swim|sweat|rain|rust|fade|colou?r (go|leave)|black(en)?|polish|pani)\w*/i],
  ['handmade', /\b(hand ?made|handcrafted|made by hand|who makes|machine|kahan ban)\w*/i],
  ['origin', /\b(made in|which country|china|imported|indian (brand|made))\b/i],
  ['flowers', /\b(real|natural|original|asli|actual) (flower|petal|leaf|leaves|phool)|(flower|petal|phool)s? (real|asli|original)\b/i],
  ['gold', /\b(real gold|gold plated|is (it|this) gold|pure gold|silver|brass|which metal|metal)\b/i],
  ['material', /\b(material|made of|what is resin|resin|plastic|acrylic|glass|quality)\b/i],
  ['weight', /\b(heavy|light ?weight|weight|bhari|halka)\b/i],
  ['size', /\b(size|length|how (big|long is)|dimension|cm|inch|fit|adjustable|kitna bada|chain)\b/i],
  ['stock', /\b(available|in stock|stock|left|sold out|hai kya|milega)\b/i],
  ['by', /\b(by|before|till|until|tak)\s+(the\s+)?(\d{1,2}|tomorrow|christmas|valentine|new year|diwali|rakhi|this (week|sunday|saturday)|next week)|\b(urgent|asap|how (soon|fast|long)|when will|delivery time|days|kab tak|kitne din)\b/i],
  ['shipping', /\b(shipping|delivery (charge|cost|fee)|deliver|ship|courier|pin ?code|charges)\b/i],
  ['wrap', /\b(gift ?(wrap|box|pack)|wrapp?ed|note|card|message with|packaging|surprise)\b/i],
  ['tryon', /\b(try ?on|see (it )?on|how (it|they) (look|will look)|look on her)\b/i],
  ['where', /\b(store|shop|location|visit|address|showroom|kahan (hai|pe)|where are you|based)\b/i],
  ['gift', /\b(gift|for my|wife|girlfriend|gf|sister|mom|mother|mummy|maa|friend|bestie|bday|birthday|anniversary|biwi|behen|didi|suggest|recommend|which one|idea)\b/i],
  ['how', /\b(how (to|do i|can i) (order|buy|pay)|want to (order|buy)|order (karna|kaise)|place an order|payment|pay|upi|gpay)\b/i],
  ['price', /\b(price|cost|rate|how much|kitne? ?(ka|ki|ke)?|pp|rs)\b|\?\s*price|^price/i],
  ['thanks', /\b(thank|thanks|thx|love it|so pretty|beautiful|gorgeous|wow|nice|sundar|pyaar)\w*/i],
  ['hello', /^\s*(hi+|hello|hey+|hii+|namaste|good (morning|evening|afternoon))\b/i],
];

const WHO = [['wife', /\b(wife|biwi|patni|mrs|better half)\b/i], ['girlfriend', /\b(girlfriend|gf|fianc[eé]e)\b/i], ['sister', /\b(sister|sis|behen|didi|bhabhi|cousin)\b/i], ['mother', /\b(mom|mother|mummy|mumma|maa|ma|mum)\b/i], ['friend', /\b(friend|bestie|bff|colleague)\b/i]];
const WHEN = [['birthday', /\b(birthday|bday|b'day|janamdin)\b/i], ['anniversary', /\banniversary\b/i], ['festival', /\b(diwali|rakhi|raksha|karwa|festival|eid|christmas|puja|holi)\b/i], ['sorry', /\b(sorry|apolog|fight|upset|angry with me)\w*/i], ['just-because', /\b(just because|no reason|surprise)\b/i]];
const KINDS = [['jhumka', 'rangoli-jhumka-earrings'], ['hoop', 'amber-sandhya-hoops'], ['choker', 'kesar-resin-choker'], ['cuff', 'kinara-sculptural-cuff'], ['payal', 'nupur-bell-anklet'], ['bell', 'nupur-bell-anklet'], ['stud', 'panna-geometric-studs']];

/** Which pieces a message is about: by name, or by a word only one piece has. */
export function findPieces(text, d) {
  const t = ` ${text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ')} `;
  const out = d.forSale.filter((p) => t.includes(` ${p.name.split(' ')[0].toLowerCase()} `) || t.includes(p.name.toLowerCase()) || (p.slug === 'amber-sandhya-hoops' && t.includes(' sandhya ')));
  if (!out.length) for (const [w, slug] of KINDS) if (new RegExp(`\\b${w}s?\\b`).test(t)) out.push(d.piece(slug));
  return [...new Set(out)];
}

/** A budget in rupees mentioned in a message. */
export function findBudget(text) {
  const m = text.match(/(?:under|below|within|upto|up to|around|less than|max|budget(?: is| of)?|₹|rs\.?)\s*₹?\s*(\d{1,2}(?:[.,]\d)?\s?k|\d[\d,]{2,})/i) ?? text.match(/\b(\d{3,5})\s*(?:rs|rupees|tak|budget|ke andar)\b/i) ?? text.match(/\b(\d(?:\.\d)?\s?k)\b/i);
  if (!m) return null;
  const s = m[1].toLowerCase().replace(/[,\s]/g, '');
  return s.endsWith('k') ? Math.round(parseFloat(s) * 1000) : Number(s);
}

/** A date mentioned in a message, as YYYY-MM-DD. */
export function findDate(text, now) {
  const t = text.toLowerCase();
  if (/\btomorrow\b/.test(t)) return addDays(now, 1);
  const y = Number(now.slice(0, 4));
  const on = (m, dd) => { const iso = `${y}-${String(m).padStart(2, '0')}-${String(dd).padStart(2, '0')}`; return iso >= now ? iso : `${y + 1}${iso.slice(4)}`; };
  if (/christmas/.test(t)) return on(12, 25);
  if (/valentine/.test(t)) return on(2, 14);
  if (/new year/.test(t)) return on(12, 31);
  const a = t.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/) ?? t.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{1,2})\b/);
  if (a) {
    const [dd, mm] = /^\d/.test(a[1]) ? [a[1], a[2]] : [a[2], a[1]];
    return Number(dd) <= 31 ? on(MONTHS.indexOf(mm) + 1, Number(dd)) : null;
  }
  const n = t.match(/\bin (\d{1,2}) days?\b/);
  return n ? addDays(now, Number(n[1])) : null;
}

export function reply(text, { d, settings, channel = 'instagram', now = todayIst() }) {
  const t = String(text ?? '').trim();
  const open = settings.orders === 'open';
  const c = d.commerce;
  const hi = (t.match(HINGLISH) ?? []).length >= 2;
  const other = /[ऀ-෿]/.test(t);
  const pieces = findPieces(t, d);
  const p = pieces[0];
  const found = INTENTS.filter(([, re]) => re.test(t)).map(([id]) => id);
  const who = WHO.find(([, re]) => re.test(t))?.[0];
  const when = WHEN.find(([, re]) => re.test(t))?.[0];
  const budget = findBudget(t);
  const date = findDate(t, now);
  let intent = found[0] ?? (p ? 'price' : 'unknown');
  // "Gift for my wife, under 1500?" is advice, even though it mentions a price or a date.
  if (['stock', 'size', 'by', 'price', 'wrap', 'how', 'material'].includes(intent) && (who || when) && !p && (budget || found.includes('gift'))) intent = 'gift';
  if (intent === 'by' && !date && found.includes('shipping')) intent = 'by';
  if (['thanks', 'hello'].includes(intent) && p) intent = 'price';

  const link = (path, what) => (channel === 'whatsapp' ? ` ${d.brand.url}${path}?utm_source=whatsapp&utm_medium=chat&utm_campaign=replies${what ? `&utm_content=${what}` : ''}` : '');
  const L = (en, hg) => (hi ? hg : en);
  const soon = L('Orders open soon. Shall I message you on launch day?', 'Orders jaldi khulenge. Launch day par message kar doon?');
  const next = open ? L('Tell me the piece and your PIN code and I’ll send the total.', 'Piece aur PIN code bata dijiye, total bhej deti hoon.') : soon;
  const list = (ps) => ps.map((x) => `• ${x.name}, ${inr(x.price)}. ${x.gift}`).join('\n');
  const dims = (x) => x.dimensions.join('. ').replace(/approx\. /g, 'about ');
  const stockLine = (x) => (x.availability === 'sold-out' ? L('It’s sold out right now.', 'Abhi sold out hai.') : x.availability === 'made-to-order' ? L(`It’s made to order and leaves in ${c.madeToOrderDays}.`, `Yeh made to order hai, ${c.madeToOrderDays} mein nikalta hai.`) : L('Yes, it’s available.', 'Haan, available hai.'));
  const out = { intent, pieces: pieces.map((x) => x.slug), hinglish: hi, handover: false, drafts: [] };
  const say = (...drafts) => { out.drafts = drafts.filter(Boolean).map((x) => x.replace(/[ \t]+/g, ' ').trim()); };
  const hand = (why, draft) => { out.handover = true; out.why = why; if (draft) say(draft); };

  switch (intent) {
    case 'complaint':
      hand('Someone is unhappy', L('I’m sorry about this. Please send your order number and a photo, and I’ll look into it right away.', 'Maaf kijiye. Apna order number aur ek photo bhej dijiye, main abhi dekhti hoon.'));
      break;
    case 'status': hand('Needs the order', L('Let me check. What’s your order number?', 'Main check karti hoon. Order number kya hai?')); break;
    case 'bulk': hand('Bulk order', L('Happy to help. How many pieces, for when, and what budget per piece?', 'Zaroor. Kitne pieces, kab tak, aur per piece kitna budget?')); break;
    case 'collab': hand('Collaboration', L('Thank you for thinking of us. Please share your profile and idea, and we’ll get back to you.', 'Shukriya. Apni profile aur idea bhej dijiye, hum jawab denge.')); break;
    case 'custom': hand('Custom piece', L('We don’t take custom designs yet, but tell me what you had in mind.', 'Abhi custom design nahi karte, par bataiye kya socha tha.')); break;
    case 'discount':
      say(L(`Prices are as listed, the same for everyone. Shipping is free from ${inr(c.freeShipping)}.`, `Price sabke liye same hai. ${inr(c.freeShipping)} se shipping free hai.`),
        budget ? L(`Within ${inr(budget)}, I’d pick:`, `${inr(budget)} ke andar yeh achhe hain:`) + '\n' + list(byBudget(d, budget).slice(0, 2)) : null);
      break;
    case 'cod': say(L(`We don’t do cash on delivery. ${open ? 'You can pay by UPI from any app.' : soon}`, `Cash on delivery nahi hai. ${open ? 'Kisi bhi app se UPI kar sakte hain.' : soon}`)); break;
    case 'exchange':
      say(p?.category === 'earrings'
        ? L('Earrings can be exchanged only if they arrive damaged or incorrect, for hygiene.', 'Earrings sirf damaged ya galat aane par exchange hote hain, hygiene ki wajah se.')
        : L(`Unworn necklaces, bracelets, bangles and anklets can be exchanged within ${c.exchangeDays} days of delivery, for another size or piece. Earrings only if damaged or incorrect. We don’t refund a change of mind.`, `Bina pehne necklace, bracelet, bangle, anklet delivery ke ${c.exchangeDays} din mein exchange hote hain. Earrings sirf damaged ya galat hone par. Mann badalne par refund nahi.`));
      break;
    case 'skin': say(L('The metal parts have a gold-tone finish. If she has sensitive skin or a metal allergy, wear a new piece for short periods first.', 'Metal parts gold-tone finish ke hain. Skin sensitive ho ya metal allergy ho, to pehle thodi der pehen kar dekhein.')); break;
    case 'water': say(L('Take it off before bathing, swimming or exercise, keep perfume off it, and wipe it with a soft dry cloth.', 'Nahane, swimming aur exercise se pehle utaar dein, perfume se door rakhein, aur soft sookhe kapde se ponchhein.')); break;
    case 'handmade': case 'origin': say(L('It’s cast in resin and designed in India. Marbling and flowers vary a little, so no two are exactly alike.', 'Resin mein cast hota hai, India mein design kiya hua. Marbling aur phool thode alag hote hain, to har piece thoda alag hai.')); break;
    case 'flowers':
      if (p) say(/pressed/i.test(p.materials.join(' ')) ? L(`Yes, the ${p.name} holds pressed botanicals sealed in resin.`, `Haan, ${p.name} mein pressed phool resin mein seal hain.`) : L(`No, the ${p.name} is resin without flowers.`, `Nahi, ${p.name} mein phool nahi, sirf resin hai.`));
      else say(L('Our botanical pieces hold pressed flowers sealed in resin. Which piece are you looking at?', 'Botanical pieces mein pressed phool resin mein seal hote hain. Kaunsa piece dekh rahe hain?'));
      break;
    case 'gold': say(L('It’s a gold-tone finish on the metal parts, with resin. Not gold jewellery.', 'Metal parts par gold-tone finish hai, saath mein resin. Sone ki jewellery nahi.')); break;
    case 'material': say(p ? L(`The ${p.name}: ${p.materials.join(', ').toLowerCase()}. Finish: ${p.finish.toLowerCase()}.`, `${p.name}: ${p.materials.join(', ').toLowerCase()}. Finish: ${p.finish.toLowerCase()}.`) : L('They’re cast in resin, poured so colour, marbling or pressed flowers sit inside. The metal parts have a gold-tone finish.', 'Resin mein cast hote hain, andar colour, marbling ya pressed phool. Metal parts gold-tone finish ke.')); break;
    case 'weight': say(L('Light. Resin is much lighter than metal or stone of the same size.', 'Halke hain. Resin same size ke metal ya stone se kaafi halka hota hai.')); break;
    case 'size':
      if (p) say(`${p.name}. ${dims(p)}.${p.variants.length ? ` ${L('Options', 'Options')}: ${p.variants.map((x) => x.label).join(', ')}.` : ''}`, p.variants.length && p.category === 'bracelets-and-bangles' ? L(`Not sure of her size? Unworn, it can be exchanged within ${c.exchangeDays} days.`, `Size pakka nahi? Bina pehne ${c.exchangeDays} din mein exchange ho jayega.`) : null);
      else say(L('Bangles come in 2.4, 2.6 and 2.8. Chains are 40 to 50 cm. Anklets are 23 cm with a 5 cm extender. Which piece?', 'Bangles 2.4, 2.6, 2.8 mein. Chain 40 se 50 cm. Anklet 23 cm, 5 cm extender ke saath. Kaunsa piece?'));
      break;
    case 'stock': say(p ? `${stockLine(p)} ${p.name}, ${inr(p.price)}. ${next}${link(`/products/${p.slug}`, p.slug)}` : L(`Which piece would you like? ${open ? '' : soon}`, `Kaunsa piece chahiye? ${open ? '' : soon}`)); break;
    case 'by': {
      const mto = p?.availability === 'made-to-order';
      const [a, b] = arrives(now, c.days, mto);
      if (!open) say(L(`Once orders open: it leaves in ${mto ? c.madeToOrderDays : c.dispatchDays} and takes 3–7 working days after that. ${soon}`, `Orders khulne ke baad: ${mto ? c.madeToOrderDays : c.dispatchDays} mein nikalta hai, phir 3–7 working days. ${soon}`));
      else if (date) say(b <= date ? L(`Yes. Ordered today it should reach between ${dayMonth(a)} and ${dayMonth(b)}.`, `Haan. Aaj order karein to ${dayMonth(a)} se ${dayMonth(b)} ke beech pahunchna chahiye.`) : a <= date ? L(`It might, but I can’t promise. Ordered today it should reach between ${dayMonth(a)} and ${dayMonth(b)}.`, `Ho sakta hai, par pakka nahi. Aaj order par ${dayMonth(a)} se ${dayMonth(b)} ke beech.`) : L(`I’m afraid not. Ordered today it would reach between ${dayMonth(a)} and ${dayMonth(b)}.`, `Maaf kijiye, mushkil hai. Aaj order par ${dayMonth(a)} se ${dayMonth(b)} ke beech pahunchega.`));
      else say(L(`Ordered today it should reach between ${dayMonth(a)} and ${dayMonth(b)}. When do you need it?`, `Aaj order par ${dayMonth(a)} se ${dayMonth(b)} ke beech. Kab tak chahiye?`));
      break;
    }
    case 'shipping': say(L(`We ship across India. Free from ${inr(c.freeShipping)}, otherwise ${inr(c.shipping)}.`, `Poore India mein bhejte hain. ${inr(c.freeShipping)} se free, warna ${inr(c.shipping)}.`)); break;
    case 'wrap': say(L(`Every order comes in a ${c.giftBox ? 'Winniee gift box' : 'Winniee pouch'}. Tell us it’s a gift and your note goes on a card, with no prices inside. ${open ? 'What should the note say?' : soon}`, `Har order ${c.giftBox ? 'Winniee gift box' : 'Winniee pouch'} mein aata hai. Gift bataiye to aapka note card par, aur andar koi price nahi. ${open ? 'Note mein kya likhein?' : soon}`)); break;
    case 'tryon': say(L('You can see the earrings on her photo first, on our site’s try-on. Her photo stays on your phone.', 'Earrings pehle uski photo par dekh sakte hain, site ke try-on mein. Photo aapke phone mein hi rehti hai.') + link('/try-on')); break;
    case 'where': say(L('We’re online only, and ship across India.', 'Hum sirf online hain, aur poore India mein bhejte hain.')); break;
    case 'gift': {
      const b = budget ? (budget <= 699 ? '699' : budget <= 1000 ? '999' : budget <= 1500 ? '1499' : 'any') : 'any';
      const limit = budget ?? Infinity;
      const picks = (pieces.length ? pieces : d.picks(who, when, b).map(d.piece)).filter((x) => x.price <= limit).slice(0, 3);
      if (!picks.length) { say(L(`Our pieces start at ${inr(Math.min(...d.forSale.map((x) => x.price)))}. What budget works?`, `Pieces ${inr(Math.min(...d.forSale.map((x) => x.price)))} se shuru hain. Budget kitna hai?`)); break; }
      const ask = !who && !pieces.length ? L('Who is it for?', 'Kiske liye hai?') : !budget && !pieces.length ? L('Any budget in mind?', 'Budget kitna hai?') : next;
      const open1 = who ? { wife: L('For your wife', 'Aapki wife ke liye'), girlfriend: L('For your girlfriend', 'Aapki girlfriend ke liye'), sister: L('For your sister', 'Aapki sister ke liye'), mother: L('For your mother', 'Aapki mummy ke liye'), friend: L('For your friend', 'Aapki friend ke liye') }[who] : L('I’d pick', 'Yeh achhe rahenge');
      say(`${open1}:\n${list(picks)}\n${picks.every(noSize) ? L('No size to guess. ', 'Size ka jhanjhat nahi. ') : ''}${ask}${link('/gifts')}`);
      break;
    }
    case 'how': say(open ? L(`${p ? `${p.name}, ${inr(p.price)}. ` : ''}${next} You pay by UPI.`, `${p ? `${p.name}, ${inr(p.price)}. ` : ''}${next} Payment UPI se.`) : soon); break;
    case 'price':
      if (p) say(`${pieces.slice(0, 3).map((x) => `${x.name}: ${inr(x.price)}${x.variants.length ? ` (${x.variants.map((y) => y.label).join(', ')})` : ''}.`).join('\n')} ${pieces.length === 1 ? (p.price >= c.freeShipping ? L('Free shipping.', 'Shipping free.') : L(`Shipping ${inr(c.shipping)}.`, `Shipping ${inr(c.shipping)}.`)) : ''} ${next}${link(`/products/${p.slug}`, p.slug)}`);
      else say(L(`Pieces run from ${inr(Math.min(...d.forSale.map((x) => x.price)))} to ${inr(Math.max(...d.forSale.map((x) => x.price)))}. Which one caught your eye?`, `Pieces ${inr(Math.min(...d.forSale.map((x) => x.price)))} se ${inr(Math.max(...d.forSale.map((x) => x.price)))} tak hain. Kaunsa pasand aaya?`));
      break;
    case 'thanks': say(L('Thank you! That means a lot.', 'Bahut shukriya!'), L('Thank you. Is it for you, or a gift?', 'Shukriya. Aapke liye, ya gift?')); break;
    case 'hello': say(L('Hello! Looking for a gift, or something for yourself?', 'Namaste! Gift dhoondh rahe hain, ya apne liye?')); break;
    default: hand('Not sure what they’re asking');
  }
  if (other) { out.handover = true; out.why = 'Not in English or Hinglish'; }
  const ctx = { orders: settings.orders, website: settings.website || d.brand.website, prices: null };
  out.problems = out.drafts.flatMap((x) => check(x, channel === 'whatsapp' ? 'whatsapp' : 'dm', ctx)).map((x) => x.say);
  return out;
}

function byBudget(d, max) {
  return d.forSale.filter((p) => p.price <= max).sort((a, b) => b.price - a.price);
}
