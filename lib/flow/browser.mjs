// Shared Chromium / Chrome DevTools Protocol (CDP) browser manager for Google Flow & Google Flow Music.
// Supports attaching to your already signed-in real Chrome (FLOW_CDP_URL=http://127.0.0.1:9222)
// or using Charcha's persistent Chromium profile (data/flow/browser-profile), with cross-process locking.
import fs from 'node:fs';
import { borrow, browserOptions } from '../paths.mjs';
import { BROWSER_LOCK_FILE, PROFILE_DIR, ensureDirs, envConfig } from './config.mjs';

export function loadPlaywright() {
  const pw = borrow('playwright');
  if (!pw) {
    throw new Error('Playwright is not installed. Run `npm install playwright` or keep the Winniee repo alongside Charcha.');
  }
  return pw;
}

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err?.code === 'EPERM';
  }
}

/**
 * Serializes access to the shared Flow browser profile / CDP browser across Studio & daemon processes.
 */
export async function withBrowserLock(fn, { timeoutMs = 15000 } = {}) {
  ensureDirs();
  const lockFile = BROWSER_LOCK_FILE();
  const deadline = Date.now() + timeoutMs;

  while (true) {
    try {
      const fd = fs.openSync(lockFile, 'wx');
      fs.writeFileSync(fd, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }));
      fs.closeSync(fd);
      break;
    } catch (err) {
      if (err?.code !== 'EEXIST') throw err;
      let stale = false;
      try {
        const info = JSON.parse(fs.readFileSync(lockFile, 'utf8'));
        const ageMs = Date.now() - Date.parse(info.at || 0);
        if (!isPidAlive(Number(info.pid)) || ageMs > 30 * 60 * 1000) {
          stale = true;
        }
      } catch {
        stale = true;
      }
      if (stale) {
        try { fs.unlinkSync(lockFile); } catch {}
        continue;
      }
      if (Date.now() >= deadline) {
        const lockErr = new Error('Another Charcha Flow/Music browser task is currently running. Wait for it to finish and retry.');
        lockErr.code = 'BROWSER_BUSY';
        throw lockErr;
      }
      await new Promise((r) => setTimeout(r, 300));
    }
  }

  try {
    return await fn();
  } finally {
    try { fs.unlinkSync(lockFile); } catch {}
  }
}

/**
 * Probes a local Chrome remote debugging endpoint (e.g. http://127.0.0.1:9222) without launching Playwright.
 */
export async function checkCdpHealth(cdpUrl, { fetchImpl = fetch, timeoutMs = 2500 } = {}) {
  const base = String(cdpUrl || '').trim().replace(/\/$/, '');
  if (!base) return { configured: false, reachable: false, browser: null };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(`${base}/json/version`, { signal: ctrl.signal });
    if (!res.ok) return { configured: true, reachable: false, browser: null, error: `HTTP ${res.status}` };
    const json = await res.json().catch(() => ({}));
    return {
      configured: true,
      reachable: true,
      browser: json.Browser || 'Chrome CDP',
      wsUrl: json.webSocketDebuggerUrl || null,
    };
  } catch (err) {
    return { configured: true, reachable: false, browser: null, error: err?.message || 'unreachable' };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Finds the first visible locator matching any selector in selectorList.
 */
export async function findFirst(page, selectorList, timeout = 8000) {
  const list = Array.isArray(selectorList) ? selectorList : selectorList ? [selectorList] : [];
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    for (const sel of list) {
      try {
        const loc = page.locator(sel).first();
        if (await loc.isVisible({ timeout: 250 })) return loc;
      } catch {}
    }
    await page.waitForTimeout(300);
  }
  return null;
}

/**
 * Checks whether Google redirected to a login wall, marketing /about page, or human verification gate.
 * Never attempts to bypass authentication or bot checks — fails fast with a clear actionable code.
 */
export async function detectAuthOrGate(page, { appName = 'Google Flow', allowAbout = false } = {}) {
  function withLoginHint(err) {
    if (process.env.CHARCHA_ORACLE === '1') err.message = `${appName} needs your attention. Run Oracle.cmd login on Windows and sign in or complete verification on Oracle, then retry.`;
    return err;
  }
  const url = String(page.url() || '');
  if (/accounts\.google\.com/i.test(url)) {
    const err = new Error(
      `${appName} session expired (redirected to Google Sign-In). Sign in via your Chrome CDP browser (Start Chrome for Flow.cmd) or run \`npm run flow:login\`.`,
    );
    err.code = 'FLOW_LOGIN_REQUIRED';
    throw withLoginHint(err);
  }

  if (!allowAbout && /\/about(?:\/|\?|$)/i.test(url)) {
    const err = new Error(
      `${appName} redirected to its landing page (${url}) — your Google account is not signed in here. Sign in via Chrome CDP or \`npm run flow:login\`.`,
    );
    err.code = 'FLOW_LOGIN_REQUIRED';
    throw withLoginHint(err);
  }

  const bodyText = await page.locator('body').innerText({ timeout: 2500 }).catch(() => '');
  if (/\b(?:verify you are human|unusual traffic|complete the captcha|i'm not a robot)\b/i.test(bodyText)) {
    const err = new Error(
      `${appName} paused: Google requested manual human verification. Complete it directly in your browser window, then retry.`,
    );
    err.code = 'FLOW_VERIFICATION_REQUIRED';
    throw withLoginHint(err);
  }

  // Detect signed-out landing prompts when no composer/textbox is present.
  const hasComposer = (await page.locator('textarea, [contenteditable="true"][role="textbox"]').count().catch(() => 0)) > 0;
  if (!hasComposer && /\b(?:sign in with google|sign in to continue|get started with google)\b/i.test(bodyText)) {
    const err = new Error(
      `${appName} requires Google sign-in. Sign in inside your Chrome CDP window or run \`npm run flow:login\`.`,
    );
    err.code = 'FLOW_LOGIN_REQUIRED';
    throw withLoginHint(err);
  }
}

/**
 * Checks if a Flow / Flow Music page shows an explicit refusal or quota/error banner so polling can fail fast.
 */
export async function detectErrorBanner(page, selectors = {}) {
  const candidates = Array.isArray(selectors.refusalBanner) ? selectors.refusalBanner : ['[role="alert"]'];
  const refusalPattern = /(?:can'?t generate|unable to generate|violat(?:es|ed)|policy|safety filter|not enough credits|insufficient credits|out of credits|daily limit|quota exceeded|generation failed|something went wrong)/i;
  for (const sel of candidates) {
    try {
      const texts = await page.locator(sel).allInnerTexts();
      for (const raw of texts) {
        const clean = String(raw || '').trim();
        if (clean && refusalPattern.test(clean)) {
          return clean.slice(0, 220);
        }
      }
    } catch {}
  }
  return null;
}

/**
 * Launches a persistent Playwright Chromium/Chrome context (fallback when FLOW_CDP_URL is not used).
 */
export async function launchPersistent({ headless = true, cfg = envConfig() } = {}) {
  ensureDirs();
  const pw = loadPlaywright();
  const userDataDir = cfg.flowChromeUserDataDir || PROFILE_DIR();
  const extraArgs = ['--disable-blink-features=AutomationControlled'];
  if (cfg.flowChromeProfile) {
    extraArgs.push(`--profile-directory=${cfg.flowChromeProfile}`);
  }
  let lastErr;
  for (const opt of browserOptions()) {
    try {
      const mergedArgs = [...new Set([...(opt.args || []), ...extraArgs])];
      return await pw.chromium.launchPersistentContext(userDataDir, {
        headless,
        viewport: { width: 1366, height: 900 },
        acceptDownloads: true,
        ...opt,
        args: mergedArgs,
      });
    } catch (err) {
      lastErr = err;
    }
  }
  throw new Error(`Could not launch Chromium for Google Flow: ${lastErr?.message || lastErr}`);
}

/**
 * Opens a browser session for Google Flow or Google Flow Music.
 * Prefers connecting to your already signed-in Chrome via FLOW_CDP_URL (no credential sharing,
 * uses your exact Google Flow & Flow Music credits), falling back to Charcha's persistent profile.
 * Always call session.close() in a finally block.
 */
export async function openFlowSession({ headless, cfg = envConfig() } = {}) {
  const cdpUrl = cfg.flowCdpUrl?.trim();
  if (cdpUrl) {
    const pw = loadPlaywright();
    try {
      const browser = await pw.chromium.connectOverCDP(cdpUrl);
      const context = browser.contexts()[0] || (await browser.newContext({ viewport: { width: 1366, height: 900 }, acceptDownloads: true }));
      const page = await context.newPage();
      return {
        mode: 'cdp',
        browser,
        context,
        page,
        async close() {
          await page.close().catch(() => {});
          await browser.close().catch(() => {});
        },
      };
    } catch (err) {
      const cdpErr = new Error(
        `Could not connect to Chrome CDP at ${cdpUrl} (${err?.message || err}). Launch Chrome via "Start Chrome for Flow.cmd" (with --remote-debugging-port=9222) or unset FLOW_CDP_URL to use the persistent profile.`,
      );
      cdpErr.code = 'FLOW_CDP_UNREACHABLE';
      throw cdpErr;
    }
  }

  const context = await launchPersistent({ headless: headless ?? cfg.headless, cfg });
  const page = context.pages()[0] || (await context.newPage());
  return {
    mode: 'persistent',
    browser: null,
    context,
    page,
    async close() {
      await context.close().catch(() => {});
    },
  };
}

/**
 * Opens a visible Chrome/Chromium window with both Google Flow and Google Flow Music tabs
 * so one Google sign-in authenticates both video and audio automation in the persistent profile.
 */
export async function loginAllInteractive(cfg = envConfig()) {
  const ctx = await launchPersistent({ headless: false, cfg });
  const flowPage = ctx.pages()[0] || (await ctx.newPage());
  await flowPage.goto(cfg.flowProjectUrl, { waitUntil: 'domcontentloaded' }).catch(() => {});
  const musicPage = await ctx.newPage();
  await musicPage.goto(cfg.flowMusicUrl, { waitUntil: 'domcontentloaded' }).catch(() => {});
  await flowPage.bringToFront().catch(() => {});

  console.log(`\nGoogle Flow opened at:       ${cfg.flowProjectUrl}`);
  console.log(`Google Flow Music opened at: ${cfg.flowMusicUrl}`);
  console.log(`Profile saved to:            ${cfg.flowChromeUserDataDir || PROFILE_DIR()}`);
  console.log('Sign into your Google account in both tabs, confirm your Flow & Flow Music credits load, then close the browser window.\n');
  await new Promise((resolve) => ctx.once('close', resolve));
}

export function hasPersistentProfile(cfg = envConfig()) {
  const dir = cfg.flowChromeUserDataDir || PROFILE_DIR();
  return fs.existsSync(dir) && fs.readdirSync(dir).length > 0;
}
