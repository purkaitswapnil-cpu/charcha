// Charcha for Flow: runs inside the Google Flow page (the extension loads it). It asks Charcha, on this laptop, what
// to do next for the reel being made (lib/reels/agent.mjs), does that one step in Flow, and reports back:
//   project  make a Flow project for the reel
//   upload   put the product photo in it
//   photo    make a start photo with the product photo as ingredient (Nano Banana, free), send it to Charcha
//   clip     make a clip from a start photo (Veo, credits), send its 1080p file to Charcha
// It clicks what a person would click, one generation at a time, and stops on anything Flow refuses: it never works
// around Flow's own checks. With no reel being made it does nothing, so Flow can be used by hand as usual.
(() => {
  if (window.__charcha) return;
  window.__charcha = { version: 1 };
  const CHARCHA = 'https://charcha.purkaitswapnil.pages.dev';

  /* ---------------- Files Flow makes and asks for (installed before Flow's own code runs) ---------------- */

  // Downloads: Flow builds the file in the page (a blob) and hands it to the browser. While a step is taking a
  // file, the blob is kept and goes to Charcha instead of the Downloads folder.
  const blobs = new Map(), grabs = [];
  const made = URL.createObjectURL;
  URL.createObjectURL = function (b) {
    const u = made.apply(this, arguments);
    if (b instanceof Blob && b.size > 100000) {
      blobs.set(u, b);
      if (blobs.size > 6) blobs.delete(blobs.keys().next().value);
    }
    return u;
  };
  const aClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (window.__charcha.takingFile && /^blob:/.test(this.href) && blobs.has(this.href)) {
      grabs.push({ url: this.href, name: this.download, at: Date.now() });
      return undefined;
    }
    return aClick.apply(this, arguments);
  };
  // Uploads: Flow opens a file picker; while a step is uploading, the product photo is handed over instead.
  const iClick = HTMLInputElement.prototype.click;
  HTMLInputElement.prototype.click = function () {
    if (this.type === 'file' && window.__charcha.giving) {
      const file = window.__charcha.giving;
      window.__charcha.giving = null;
      const dt = new DataTransfer();
      dt.items.add(file);
      this.files = dt.files;
      this.dispatchEvent(new Event('input', { bubbles: true }));
      this.dispatchEvent(new Event('change', { bubbles: true }));
      window.__charcha.gave = Date.now();
      return undefined;
    }
    return iClick.apply(this, arguments);
  };
  const iPicker = HTMLInputElement.prototype.showPicker;
  if (iPicker) HTMLInputElement.prototype.showPicker = function () {
    if (this.type === 'file' && window.__charcha.giving) return this.click();
    return iPicker.apply(this, arguments);
  };

  /* ---------------- Small helpers ---------------- */

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const txt = (e) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const label = (e) => e?.getAttribute?.('aria-label') ?? '';
  const all = (sel, root = document) => [...root.querySelectorAll(sel)];
  const buttons = () => all('button, [role="button"], [role="radio"], [role="menuitem"], [role="menuitemradio"], [role="option"], [role="tab"]');
  const byLabel = (re) => buttons().find((b) => re.test(label(b)));
  const visible = (e) => { const r = e?.getBoundingClientRect?.(); return Boolean(r && r.width > 0 && r.height > 0); };
  const setInput = (input, value) => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value').set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const until = async (fn, ms, every = 500) => {
    const t0 = Date.now();
    for (;;) {
      const v = await fn();
      if (v) return v;
      if (Date.now() - t0 > ms) return null;
      await sleep(every);
    }
  };
  class Stop extends Error {} // Flow refused: pause the run, don't retry

  /* ---------------- Real input (through the extension's worker) ---------------- */

  let seq = 0;
  function input(actions) {
    if (window.__charchaInput) return window.__charchaInput(actions); // a stand-in, for trying this without the extension
    if (!document.documentElement.dataset.charchaBridge) return Promise.reject(new Error('The Charcha extension is not loaded in this tab'));
    const id = `i${Date.now()}-${seq++}`;
    return new Promise((ok, no) => {
      const t = setTimeout(() => { window.removeEventListener('message', on); no(new Error('The extension did not answer')); }, 20000);
      function on(e) {
        if (e.source !== window || e.data?.charcha !== 'input-done' || e.data.id !== id) return;
        clearTimeout(t);
        window.removeEventListener('message', on);
        e.data.ok ? ok() : no(new Error(e.data.error || 'Input failed'));
      }
      window.addEventListener('message', on);
      window.postMessage({ charcha: 'input', id, actions }, '*');
    });
  }
  const centre = (el) => {
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
  };
  // Where to click: once the element has stopped moving (Flow's prompt box grows as text goes in) and it is what's
  // actually under that point.
  async function spot(el) {
    let last = null;
    for (let i = 0; i < 12; i++) {
      const c = centre(el), hit = document.elementFromPoint(c.x, c.y);
      if (last && last.x === c.x && last.y === c.y && hit && (hit === el || el.contains(hit))) return c;
      last = c;
      await sleep(200);
    }
    return last;
  }
  const real = {
    click: async (el, count = 1) => { if (!el) throw new Error('Nothing to click'); await input([{ type: 'click', ...(await spot(el)), count }]); await sleep(400); },
    hover: async (el) => { await input([{ type: 'hover', ...(await spot(el)) }]); await sleep(500); },
    type: async (text) => { await input([{ type: 'text', text }]); await sleep(200); },
    key: async (key) => { await input([{ type: 'key', key }]); await sleep(250); },
  };

  /* ---------------- Talking to Charcha ---------------- */

  const TAB = sessionStorage.getItem('charcha.tab') || `t${Math.random().toString(36).slice(2, 10)}`;
  sessionStorage.setItem('charcha.tab', TAB);
  async function api(method, path, body) {
    const r = await fetch(`${CHARCHA}${path}`, {
      method, mode: 'cors', cache: 'no-store',
      ...(body !== undefined ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `Charcha said ${r.status}`);
    return j;
  }
  const say = (task, text) => api('POST', `/api/reels/agent/progress?task=${encodeURIComponent(task.task)}`, { text }).catch(() => {});

  /* ---------------- A small note on the page, so whoever looks knows what's going on ---------------- */

  let note = null;
  function badge(text, tone = 'work') {
    if (!document.body) return;
    if (!text) { note?.remove(); note = null; return; }
    if (!note) {
      note = document.createElement('div');
      Object.assign(note.style, { position: 'fixed', left: '12px', bottom: '12px', zIndex: 2147483647, maxWidth: '420px', padding: '8px 12px', borderRadius: '10px', font: '13px/1.35 system-ui, sans-serif', boxShadow: '0 2px 10px rgba(0,0,0,.35)', pointerEvents: 'none' });
      document.body.appendChild(note);
    }
    note.style.background = tone === 'stop' ? '#7a1f1f' : tone === 'idle' ? '#303030' : '#24452f';
    note.style.color = '#fff';
    note.textContent = `Charcha · ${text}`;
  }

  /* ---------------- Flow: what's on the page ---------------- */

  const inEdit = () => /\/edit\//.test(location.pathname);
  const projectId = () => (location.pathname.match(/^\/project\/([^/]+)/) || [])[1] ?? null;
  function tiles() {
    return all('[role="group"]').filter((g) => g.closest('main') || true).map((g) => {
      const t = txt(g), pct = t.match(/(\d+)\s*%/);
      return { el: g, label: label(g), pct: pct ? +pct[1] : null, failed: /Failed|couldn.t|went wrong/i.test(t), video: /play_circle|play_arrow/.test(t) || !!g.querySelector('video') };
    });
  }
  // Flow keeps only the tiles in view on the page, so a new one shows as a different newest tile, not a longer list.
  const headOf = () => { const t = tiles()[0]; return { el: t?.el ?? null, label: t?.label ?? null }; };
  const newHead = (h) => { const t = tiles()[0]; return Boolean(t && (t.el !== h.el || t.label !== h.label || t.pct != null)); };
  const refusal = () => {
    const words = all('[role="alert"], [role="status"], [aria-live], [role="dialog"]').map(txt).join(' | ');
    const m = words.match(/[^|]*(unusual activity|try again later|out of credits|not enough credits|don.t have enough|daily limit|limit reached|sign in again|violat[^|]*polic)[^|]*/i);
    return m ? m[0].trim().slice(0, 200) : null;
  };
  // Dialogs that only say hello ("What's new") are closed; anything asking to agree to something stops the run.
  async function clearDialogs() {
    for (const d of all('[role="dialog"]').filter(visible)) {
      const t = txt(d);
      if (/agree|accept|terms|consent/i.test(t) && !/What.s new/i.test(t)) throw new Stop(`Flow is asking for an agreement: "${t.slice(0, 120)}". Look at the Flow tab.`);
      const ok = all('button', d).find((b) => /^(Get started|Got it|Close|Dismiss|Not now|Maybe later)$/i.test(txt(b)) || /^close$/i.test(label(b)));
      if (ok && !d.querySelector('input[type="search"], input[placeholder*="Search" i]')) { ok.click(); await sleep(600); }
    }
  }
  async function backToGrid() {
    if (inEdit()) { history.back(); await until(() => !inEdit(), 8000); await sleep(1200); }
  }

  /* ---------------- Flow: settings ---------------- */

  const chip = () => txt(byLabel(/Settings trigger/i));
  async function openSettings() {
    if (all('[role="radio"]').some((r) => /^(image)?Image$|^(videocam)?Video$/.test(txt(r)))) return;
    const trig = byLabel(/Settings trigger/i);
    if (!trig) throw new Error('No settings button on this page');
    trig.click(); await sleep(700);
    if (!all('[role="radio"]').length) { await real.click(trig); await sleep(500); }
  }
  async function closeSettings() { await real.key('Escape'); await sleep(300); }
  const radio = (re) => all('[role="radio"]').find((r) => re.test(txt(r)));
  async function choose(re) {
    const r = radio(re);
    if (!r) return false;
    if (r.getAttribute('aria-checked') !== 'true') { r.click(); await sleep(400); if (r.getAttribute('aria-checked') !== 'true') await real.click(r); }
    return true;
  }
  async function model(names) {
    const fam = byLabel(/Select model family/i);
    if (!fam) throw new Error('No model menu');
    if (names.some((n) => txt(fam).includes(n))) return txt(fam);
    await real.click(fam); await sleep(500);
    for (const n of names) {
      const item = all('[role="menuitem"], [role="menuitemradio"], [role="option"]').filter(visible).find((o) => txt(o).includes(n));
      if (item) { await real.click(item); await sleep(500); return n; }
    }
    await real.key('Escape');
    throw new Error(`None of these models is offered: ${names.join(', ')}`);
  }
  async function ratio916() {
    if (radio(/9:16$/)) return choose(/9:16$/);
    const b = byLabel(/^Aspect ratio/i);
    if (!b || /9:16/.test(label(b))) return true;
    await real.click(b); await sleep(400);
    const item = all('[role="menuitem"], [role="menuitemradio"], [role="option"]').filter(visible).find((o) => /9:16/.test(txt(o)));
    if (item) await real.click(item);
    return true;
  }
  async function settings({ mode, type, models, res }) {
    await openSettings();
    await choose(mode === 'video' ? /^(videocam)?Video$/ : /^(image)?Image$/);
    if (type) await choose(type === 'frames' ? /Frames$/ : /Ingredients$/);
    const m = await model(models);
    await ratio916();
    if (res) await choose(new RegExp(`^${res}$`, 'i'));
    await choose(/^x1$/);
    await closeSettings();
    return { model: m, chip: chip() };
  }

  /* ---------------- Flow: the prompt box ---------------- */

  const box = () => document.querySelector('[contenteditable="true"]');
  async function clearBox() {
    // Leftover ingredients or frames from an earlier step that didn't finish.
    for (let i = 0; i < 6; i++) {
      const ed = box();
      let wrap = ed;
      for (let k = 0; k < 7 && wrap; k++) wrap = wrap.parentElement;
      const x = wrap && all('button', wrap).find((b) => /remove|clear|delete|close/i.test(label(b)) && visible(b));
      if (!x) break;
      x.click(); await sleep(400);
    }
  }
  async function writePrompt(text) {
    const ed = box();
    if (!ed) throw new Error('No prompt box');
    ed.focus();
    document.execCommand('selectAll', false);
    document.execCommand('insertText', false, text);
    await sleep(300);
    if (txt(ed).length < Math.min(40, text.length * 0.8)) throw new Error('The prompt did not go in');
  }
  // Flow's asset picker (ingredient, or a video's first frame): search by the asset's name and pick it.
  async function pick(name, opener) {
    if (!opener) throw new Error('No picker button');
    opener.click(); await sleep(900);
    const dlg = await until(() => all('[role="dialog"]').filter(visible).at(-1), 4000);
    if (!dlg) { await real.click(opener); }
    const search = all('input', document).find((i) => /search/i.test(i.placeholder || label(i)) && i.closest('[role="dialog"]') && visible(i));
    if (search) { setInput(search, name); await sleep(1000); }
    const item = await until(() => all('[role="dialog"] [role="option"], [role="dialog"] li, [role="dialog"] button').filter(visible).find((o) => txt(o).startsWith(name) || label(o) === name), 5000);
    if (!item) { await real.key('Escape'); throw new Error(`Flow has no asset named "${name}"`); }
    item.click(); await sleep(800);
    return name;
  }

  /* ---------------- Flow: generate and wait ---------------- */

  async function generate(task) {
    const go = byLabel(/Start generation/i);
    if (!go || go.disabled) throw new Error('Generate is not ready');
    const head = headOf();
    await real.click(go);
    const started = await until(() => {
      const r = refusal();
      if (r) return { refused: r };
      return newHead(head) ? { ok: true } : null;
    }, 25000);
    if (!started) throw new Error('Flow did not start the generation');
    if (started.refused) throw new Stop(`Flow said: ${started.refused}`);
    await api('POST', `/api/reels/agent/progress?task=${encodeURIComponent(task.task)}`, { started: true });
    return head;
  }
  async function waitDone(task, ms, what) {
    const t0 = Date.now();
    const done = await until(() => {
      const r = refusal();
      if (r) return { refused: r };
      const n = tiles()[0];
      if (!n) return null;
      if (n.failed) return { failed: true };
      badge(`${task.shot} ${what}: Flow is making it${n.pct != null ? ` (${n.pct}%)` : ''} · ${Math.round((Date.now() - t0) / 1000)} s`);
      return n.pct == null && Date.now() - t0 > 4000 ? { ok: true } : null;
    }, ms, 2000);
    if (!done) throw new Error(`Flow took longer than ${Math.round(ms / 60000)} minutes`);
    if (done.refused) throw new Stop(`Flow said: ${done.refused}`);
    if (done.failed) throw new Error('Flow says the generation failed');
  }

  /* ---------------- Flow: a finished tile ---------------- */

  async function openNewest() {
    await backToGrid();
    const g = tiles()[0]?.el;
    if (!g) throw new Error('No tile to open');
    (g.querySelector('img, video') || g).click();
    if (!(await until(inEdit, 8000))) { await real.click(g); if (!(await until(inEdit, 8000))) throw new Error('The tile did not open'); }
    await sleep(1500);
    return location.pathname.split('/').pop();
  }
  async function rename(name) {
    const field = await until(() => all('input[aria-label="Editable text"]').find(visible), 5000);
    if (!field) throw new Error('No title to rename');
    if (field.value === name) return;
    await real.click(field, 3);
    await real.key('ctrl+a');
    await real.type(name);
    await real.key('Enter');
    await sleep(800);
    const h = txt(document.querySelector('h1, [role="heading"]'));
    if (field.value !== name && h !== name) throw new Error(`The title did not change to "${name}"`);
  }
  async function sendTo(task, what, blob, name) {
    const ext = /\.(\w+)$/.exec(name || '')?.[1] || (/mp4/.test(blob.type) ? 'mp4' : /jpe?g/.test(blob.type) ? 'jpg' : /webp/.test(blob.type) ? 'webp' : 'png');
    const q = new URLSearchParams({ job: task.job, shot: task.shot, what, ext, title: task.name, flowId: location.pathname.split('/').pop() });
    const r = await fetch(`${CHARCHA}/api/reels/receive?${q}`, { method: 'POST', body: blob, mode: 'cors' });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `Charcha said ${r.status}`);
    return j;
  }
  async function photoFile() {
    const img = await until(() => all('img').find((i) => /Read-only image view/i.test(i.alt) && i.naturalWidth > 300), 15000);
    if (!img) throw new Error('No full-size photo in this tile');
    return (await fetch(img.currentSrc || img.src, { credentials: 'include' })).blob();
  }
  // Flow's own Download (1080p is upscaled first, a minute or two); the file is caught in the page.
  async function clipFile(size, ms) {
    const t0 = Date.now();
    window.__charcha.takingFile = true;
    try {
      const more = buttons().find((b) => label(b) === 'More options' && b.getBoundingClientRect().y < 120 && visible(b));
      if (!more) throw new Error('No menu on this tile');
      await real.click(more);
      const dl = await until(() => all('[role="menuitem"]').filter(visible).find((m) => /Download/.test(txt(m))), 4000);
      if (!dl) throw new Error('No Download in the menu');
      await real.hover(dl);
      let opt = await until(() => all('[role="menuitem"]').filter(visible).find((m) => new RegExp(size, 'i').test(txt(m))), 3000);
      if (!opt) { await real.click(dl); opt = await until(() => all('[role="menuitem"]').filter(visible).find((m) => new RegExp(size, 'i').test(txt(m))), 3000); }
      if (!opt) throw new Error(`No ${size} download`);
      await real.click(opt);
      const g = await until(() => grabs.find((x) => x.at >= t0 && blobs.has(x.url)), ms, 1000);
      if (!g) throw new Error(`Flow did not hand over the ${size} file`);
      return { blob: blobs.get(g.url), name: g.name };
    } finally {
      window.__charcha.takingFile = false;
    }
  }

  /* ---------------- The steps ---------------- */

  const STEPS = {
    async project(task) {
      // After "New project" Flow opens it; the flag says it's the one just made (even if the page reloaded).
      if (projectId() && sessionStorage.getItem('charcha.newproject') === task.job) {
        sessionStorage.removeItem('charcha.newproject');
        await sleep(1500);
        await clearDialogs();
        const title = await until(() => all('input[aria-label="Editable text"]').find(visible), 6000);
        if (title) await rename(task.name).catch(() => {});
        return { project: projectId() };
      }
      if (location.pathname !== '/') { location.href = '/'; return 'reload'; }
      const nb = await until(() => buttons().find((b) => /New project/i.test(txt(b)) && visible(b)), 15000);
      if (!nb) throw new Error('No "New project" button');
      sessionStorage.setItem('charcha.newproject', task.job);
      await real.click(nb);
      if (!(await until(projectId, 20000))) throw new Error('Flow did not open the new project');
      return STEPS.project(task);
    },

    async upload(task) {
      await backToGrid();
      const blob = await (await fetch(`${CHARCHA}${task.file}`, { mode: 'cors' })).blob();
      if (blob.size < 1000) throw new Error('Charcha sent no product photo');
      const file = new File([blob], task.filename, { type: blob.type || 'image/webp' });
      const head = headOf();
      window.__charcha.giving = file;
      window.__charcha.gave = 0;
      try {
        const add = byLabel(/Add media menu/i);
        if (!add) throw new Error('No "Add media" button');
        add.click(); await sleep(700);
        let up = all('[role="menuitem"]').find((m) => /Upload/.test(txt(m)));
        if (!up) { await real.click(add); up = await until(() => all('[role="menuitem"]').find((m) => /Upload/.test(txt(m))), 3000); }
        if (!up) throw new Error('No Upload in the menu');
        up.click();
        if (!(await until(() => window.__charcha.gave, 5000))) { await real.click(up); }
        if (!(await until(() => window.__charcha.gave, 5000))) throw new Error('Flow did not ask for the file');
      } finally {
        window.__charcha.giving = null;
      }
      await clearDialogs();
      if (!(await until(() => newHead(head) && tiles()[0].pct == null, 90000, 1500))) throw new Error('The upload did not show up');
      // Flow names an upload after its file, which is already unique (the product's id).
      return { title: tiles()[0].label || task.filename };
    },

    async photo(task) {
      await backToGrid();
      await clearDialogs();
      await clearBox();
      const s = await settings({ mode: 'image', models: ['Nano Banana 3', 'Nano Banana 2.1'], res: '2k' });
      await pick(task.ingredient, byLabel(/Add ingredients/i));
      await writePrompt(task.prompt);
      await generate(task);
      await waitDone(task, 4 * 60000, 'photo');
      const flowId = await openNewest();
      await rename(task.name);
      badge(`${task.shot} photo: sending to Charcha`);
      const got = await sendTo(task, 'photo', await photoFile());
      await backToGrid();
      return { title: task.name, flowId, model: s.model, state: got.state };
    },

    async clip(task) {
      await backToGrid();
      await clearDialogs();
      await clearBox();
      const s = await settings({ mode: 'video', type: 'frames', models: [task.model] });
      if (/Veo 3\.1 - Lite/.test(task.model) && !/8s/.test(s.chip)) throw new Error(`The settings read "${s.chip}", not an 8-second Veo clip`);
      const startBtn = buttons().find((b) => /^Start$/i.test(label(b) || txt(b)) && visible(b));
      await pick(task.start, startBtn);
      await writePrompt(task.prompt);
      await generate(task);
      await waitDone(task, 10 * 60000, 'clip');
      const flowId = await openNewest();
      await rename(task.name);
      badge(`${task.shot} clip: Flow is making the ${task.download} file`);
      const f = await clipFile(task.download || '1080p', 12 * 60000);
      badge(`${task.shot} clip: sending to Charcha`);
      const got = await sendTo(task, 'clip', f.blob, f.name);
      await backToGrid();
      return { title: task.name, flowId, state: got.state };
    },
  };

  /* ---------------- The loop ---------------- */

  async function loop() {
    await until(() => document.body, 10000, 200);
    await sleep(2500);
    for (;;) {
      let task;
      try {
        task = await api('GET', `/api/reels/agent/next?tab=${TAB}`);
      } catch {
        badge(null); // Charcha isn't running: stay out of the way
        await sleep(30000);
        continue;
      }
      if (task.do === 'idle') {
        badge(task.job ? task.why : null, task.paused ? 'stop' : 'idle');
        await sleep(task.job ? 8000 : 30000);
        continue;
      }
      if (task.project && task.do !== 'project' && projectId() !== task.project) {
        badge(`opening the reel's Flow project`);
        location.href = `/project/${task.project}`;
        return;
      }
      badge(`${task.shot ? `${task.shot} ` : ''}${task.do}${task.try > 1 ? ` (try ${task.try})` : ''}`);
      try {
        const r = await STEPS[task.do](task);
        if (r === 'reload') return;
        await api('POST', `/api/reels/agent/done?task=${encodeURIComponent(task.task)}`, r ?? {});
      } catch (e) {
        const stop = e instanceof Stop;
        badge(`${task.do} ${task.shot ?? ''}: ${e.message}`, 'stop');
        await api('POST', `/api/reels/agent/fail?task=${encodeURIComponent(task.task)}`, { error: e.message, stop }).catch(() => {});
        await backToGrid().catch(() => {});
        await sleep(stop ? 15000 : 6000);
      }
    }
  }

  window.__charcha.steps = STEPS;
  window.__charcha.tiles = tiles;
  window.__charcha.start = () => loop().catch((e) => badge(`stopped: ${e.message}`, 'stop'));
  if (!window.__charchaNoLoop) window.__charcha.start();
})();
