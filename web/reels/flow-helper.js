// Helpers for Google Flow (labs.google/fx/tools/flow), loaded into the Flow page by the operator (Claude, in the
// browser pane) so each step of a reel job is one action: settings, ingredient or start frame, prompt, generate,
// wait, open, download. It only clicks what a person would click, one generation at a time; it never works around
// Flow's own checks. Load it with:  eval(<this file>)  — then use window.cf.
(() => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const txt = (e) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const label = (e) => e?.getAttribute?.('aria-label') ?? '';
  const buttons = () => [...document.querySelectorAll('button, [role="button"], [role="tab"], [role="radio"], [role="option"], [role="menuitem"]')];
  const byLabel = (re) => buttons().find((b) => re.test(label(b)));
  const byText = (re, root = document) => [...root.querySelectorAll('button, [role="button"], [role="tab"], [role="radio"], [role="option"], [role="menuitem"], li, div')].find((b) => b.children.length <= 3 && re.test(txt(b)));
  const setInput = (input, value) => {
    const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value').set;
    set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const hover = (el) => { for (const t of ['pointerover', 'pointerenter', 'mouseover', 'mouseenter', 'pointermove', 'mousemove']) el.dispatchEvent(new MouseEvent(t, { bubbles: true })); };

  // Flow's Download builds the file in the page (a blob) and hands it to the browser, which in this pane saves it
  // nowhere useful. So the files Flow makes are kept as they're made, and a download Flow starts is handed to Charcha
  // instead (cf.takeDownload). The clip itself, at the size Flow made it, nothing re-encoded.
  if (!window.__cfBlobs) {
    window.__cfBlobs = new Map();
    window.__cfGrab = [];
    const made = URL.createObjectURL;
    URL.createObjectURL = function (b) {
      const u = made.apply(this, arguments);
      if (b instanceof Blob && b.size > 100000) {
        window.__cfBlobs.set(u, b);
        if (window.__cfBlobs.size > 6) window.__cfBlobs.delete(window.__cfBlobs.keys().next().value);
      }
      return u;
    };
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      if (/^blob:/.test(this.href) && window.__cfBlobs.has(this.href)) {
        window.__cfGrab.push({ full: this.href, name: this.download, at: Date.now() });
        if (window.__cfHold !== false) return undefined;
      }
      return click.apply(this, arguments);
    };
  }

  const cf = {
    version: 3,
    /** The tiles in the project, newest first: [{ label, pct (null when done), video }]. */
    tiles() {
      return [...document.querySelectorAll('[role="group"]')].map((g) => ({
        label: label(g), pct: (txt(g).match(/(\d+)%/) || [])[1] ? +(txt(g).match(/(\d+)%/))[1] : null,
        failed: /Failed/.test(txt(g)), video: !!g.querySelector('img[alt*="video" i]') || /play_(circle|arrow)/.test(txt(g)),
      }));
    },
    /** The settings chip as it reads now, e.g. "Video · 720p · 8s crop_9_16 x1". */
    chip: () => txt(byLabel(/Settings trigger/i)),
    /**
     * Sets the generator: { mode: 'image'|'video', type: 'frames'|'ingredients', model: 'Veo 3.1 - Lite'|'Omni 1.2 Flash'|'Nano Banana 2.1', res: '720p', count: 1 }.
     */
    async settings({ mode = 'image', type, model, res, count = 1 } = {}) {
      byLabel(/Settings trigger/i).click(); await sleep(600);
      const tab = buttons().find((b) => new RegExp(`^\\s*(image|videocam)?\\s*${mode}\\s*$`, 'i').test(txt(b)));
      if (tab) { tab.click(); await sleep(500); }
      if (type) { const t = buttons().find((b) => new RegExp(`${type}\\s*$`, 'i').test(txt(b)) && txt(b).length < 30); if (t) { t.click(); await sleep(400); } }
      if (model && !buttons().some((b) => b.getAttribute('aria-expanded') !== null && txt(b).includes(model))) {
        const cur = buttons().find((b) => /Omni|Veo|Nano Banana/.test(txt(b)) && txt(b).length < 30 && !/Settings trigger/i.test(label(b)));
        if (cur && !txt(cur).includes(model)) {
          cur.click(); await sleep(500);
          const pick = [...document.querySelectorAll('[role="option"], [role="menuitem"], li, button')].find((o) => txt(o).startsWith(model));
          if (!pick) throw new Error(`No model ${model}`);
          pick.click(); await sleep(500);
        }
      }
      if (res) { const r = buttons().find((b) => txt(b) === res); if (r) { r.click(); await sleep(300); } }
      if (count) { const c = buttons().find((b) => txt(b) === `x${count}`); if (c) { c.click(); await sleep(300); } }
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await sleep(400);
      return cf.chip();
    },
    /** Picks an asset by its exact name in Flow's picker (opened by `opener`). */
    async pick(name, opener) {
      opener.click(); await sleep(900);
      const search = [...document.querySelectorAll('input[type="text"]')].find((i) => /search/i.test(i.placeholder || label(i)) && i.closest('[role="dialog"]'));
      if (search) { setInput(search, name); await sleep(900); }
      const item = [...document.querySelectorAll('[role="dialog"] [role="option"], [role="dialog"] li, [role="dialog"] button')].find((o) => txt(o).startsWith(name));
      if (!item) throw new Error(`No asset named ${name}`);
      item.click(); await sleep(700);
      return name;
    },
    /** Adds an ingredient (image mode, or video Ingredients). */
    ingredient: (name) => cf.pick(name, byLabel(/Add ingredients/i)),
    /** Sets the first frame (video Frames). */
    start: (name) => cf.pick(name, buttons().find((b) => /^Start$/i.test(label(b) || txt(b)))),
    /** Writes the prompt (replacing what was there). */
    async prompt(text) {
      const ed = document.querySelector('[contenteditable="true"]');
      if (!ed) throw new Error('No prompt box');
      ed.focus(); document.execCommand('selectAll', false); document.execCommand('insertText', false, text);
      await sleep(300);
      return txt(ed).length;
    },
    /** What is in the prompt box now: { text length, images }. */
    box() {
      const ed = document.querySelector('[contenteditable="true"]');
      let b = ed; for (let i = 0; i < 8 && b; i++) b = b.parentElement;
      return { len: txt(ed).length, images: b ? b.querySelectorAll('img').length : 0, ready: !byLabel(/Start generation/i)?.disabled };
    },
    /**
     * Is Generate ready? Flow only starts a generation on a real click, so the operator clicks "Start generation"
     * with the browser tool (find "Start generation", then click it): one at a time, after checking box().
     */
    ready() {
      const go = byLabel(/Start generation/i);
      return { ready: Boolean(go && !go.disabled), ...cf.box() };
    },
    /** The newest tile and whether it's done (call again until done). */
    newest() { const t = cf.tiles()[0]; return t ? { ...t, done: t.pct === null && !t.failed } : null; },
    /** Opens a tile by its label (nth match). Returns its id. */
    async open(name, nth = 0) {
      if (/\/edit\//.test(location.pathname)) { history.back(); await sleep(2200); }
      const g = [...document.querySelectorAll('[role="group"]')].filter((x) => label(x) === name)[nth];
      if (!g) throw new Error(`No tile ${name}`);
      (g.querySelector('img') || g).click(); await sleep(2200);
      return location.pathname.split('/').pop();
    },
    /** In an opened tile: downloads it. which: 'original' or e.g. '1080p'. */
    async download(which = 'original') {
      const more = buttons().find((b) => label(b) === 'More options' && b.getBoundingClientRect().y < 90);
      if (!more) throw new Error('Open a tile first');
      more.click(); await sleep(700);
      const dl = [...document.querySelectorAll('[role="menuitem"]')].find((m) => /Download media/.test(txt(m)));
      hover(dl); await sleep(700);
      const re = which === 'original' ? /Original size/ : new RegExp(which, 'i');
      let opt = [...document.querySelectorAll('[role="menuitem"]')].find((m) => re.test(txt(m)));
      if (!opt) { dl.click(); await sleep(700); opt = [...document.querySelectorAll('[role="menuitem"]')].find((m) => re.test(txt(m))); }
      if (!opt) throw new Error(`No download option ${which}`);
      const what = txt(opt);
      opt.click(); await sleep(800);
      return what;
    },
    /** Opens the tile at a position in the grid (0 = newest): titles repeat, positions don't. Returns its id. */
    async openAt(i) {
      if (/\/edit\//.test(location.pathname)) { history.back(); await sleep(2200); }
      const g = [...document.querySelectorAll('[role="group"]')][i];
      if (!g) throw new Error(`No tile at ${i}`);
      (g.querySelector('img') || g).click(); await sleep(2200);
      return location.pathname.split('/').pop();
    },
    /**
     * In an opened tile: sends the full-size photo or clip straight into a reel job on this laptop (Charcha must be
     * running; it accepts this one address from Flow). No download, no Save dialog. → { shot, state, screen, … }
     */
    async send({ job, shot, what, size = '1080p' }) {
      if (!/\/edit\//.test(location.pathname)) throw new Error('Open a tile first');
      if (what === 'clip') {
        // Clip files sit on Google storage that won't hand them to a page script: Flow's own Download (1080p is
        // upscaled by Flow first, a minute or two) builds the file in the page, and that file goes to Charcha.
        const waiting = cf.takeDownload({ job, shot, what });
        const picked = await cf.download(size);
        return { ...(await waiting), picked };
      }
      let src = null;
      for (let k = 0; k < 20 && !src; k++) {
        const v = document.querySelector('video');
        const img = [...document.querySelectorAll('img')].find((i) => /Read-only image view/i.test(i.alt) && i.naturalWidth > 300);
        src = what === 'clip' ? (v?.currentSrc || v?.src || null) : img?.currentSrc || img?.src || null;
        if (!src) await sleep(500);
      }
      if (!src) throw new Error(`No ${what} found in this tile`);
      const blob = await (await fetch(src, { credentials: 'include' })).blob();
      const ext = /mp4/.test(blob.type) ? 'mp4' : /jpe?g/.test(blob.type) ? 'jpg' : /webp/.test(blob.type) ? 'webp' : 'png';
      const title = txt(document.querySelector('h1, [role="heading"]'));
      const flowId = location.pathname.split('/').pop();
      const q = new URLSearchParams({ job, shot, what, ext, title, flowId });
      const r = await fetch(`http://localhost:4848/api/reels/receive?${q}`, { method: 'POST', body: blob, mode: 'cors' });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || `Charcha said ${r.status}`);
      return { ...j, kb: Math.round(blob.size / 1024), title };
    },
    /** Back to the project grid. */
    /** Waits for the next file Flow hands over (after cf.download) and sends it into a job shot. */
    async takeDownload({ job, shot, what = 'clip', waitMs = 10 * 60000 } = {}) {
      const t0 = Date.now();
      let g;
      while (!(g = window.__cfGrab.find((x) => x.at >= t0 - 2000 && window.__cfBlobs.has(x.full)))) {
        if (Date.now() - t0 > waitMs) throw new Error('No download came from Flow');
        await sleep(1000);
      }
      const blob = window.__cfBlobs.get(g.full);
      const ext = /\.(\w+)$/.exec(g.name || '')?.[1] || (what === 'clip' ? 'mp4' : 'png');
      const title = txt(document.querySelector('h1, [role="heading"]'));
      const flowId = location.pathname.split('/').pop();
      const q = new URLSearchParams({ job, shot, what, ext, title, flowId });
      const r = await fetch(`http://localhost:4848/api/reels/receive?${q}`, { method: 'POST', body: blob, mode: 'cors' });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || `Charcha said ${r.status}`);
      return { ...j, kb: Math.round(blob.size / 1024), name: g.name };
    },
    async back() { if (/\/edit\//.test(location.pathname)) { history.back(); await sleep(2000); } return location.pathname; },
  };
  window.cf = cf;
  return `cf ${cf.version} ready`;
})();
