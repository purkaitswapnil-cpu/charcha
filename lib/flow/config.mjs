// Configuration, paths, default Nisha & Sashi character bible, and Google Flow / Flow Music UI selectors.
import fs from 'node:fs';
import path from 'node:path';
import { DATA, OUT } from '../paths.mjs';

export const FLOW_DATA = () => process.env.FLOW_DATA_DIR || path.join(DATA, 'flow');
export const FLOW_OUT = () => process.env.FLOW_OUT_DIR || path.join(OUT, 'flow');
export const PROFILE_DIR = () => process.env.FLOW_PROFILE_DIR || path.join(FLOW_DATA(), 'browser-profile');
export const JOBS_DIR = () => path.join(FLOW_DATA(), 'jobs');
export const STATE_FILE = () => path.join(FLOW_DATA(), 'state.json');
export const CHARACTERS_FILE = () => path.join(FLOW_DATA(), 'characters.json');
export const CHARACTER_ASSETS_DIR = () => path.join(FLOW_DATA(), 'characters');
export const SELECTORS_FILE = () => path.join(FLOW_DATA(), 'selectors.json');
export const MUSIC_SELECTORS_FILE = () => path.join(FLOW_DATA(), 'music-selectors.json');
export const MUSIC_LIBRARY_DIR = () => path.join(FLOW_DATA(), 'music-library');
export const BROWSER_LOCK_FILE = () => path.join(FLOW_DATA(), 'browser.lock');
export const CATALOG_CACHE_FILE = () => path.join(FLOW_DATA(), 'catalog-cache.json');
export const STORY_FILE = () => path.join(FLOW_DATA(), 'story-bible.json');
export const SHORTLIST_FILE = () => path.join(FLOW_DATA(), 'shortlist.json');

export const DEFAULT_CATALOG_URL = 'https://charcha.129-225-106-30.sslip.io/new/index.json';
export const DEFAULT_FLOW_URL = 'https://flow.google.com/';
export const DEFAULT_FLOW_MUSIC_URL = 'https://www.flowmusic.app/';

export const DEFAULT_CHARACTERS = {
  language: 'Hindi',
  brand: 'Winniee',
  showFormat: 'Short 20-28 second vertical 9:16 Instagram Reels (3 to 4 scenes, ~6-8 seconds each) with warm, relatable slice-of-life storytelling and gentle romantic/comedic contrast.',
  promoEvery: 2,
  characters: [
    {
      name: 'Nisha',
      flowReferenceName: 'Nisha',
      description: 'A very calm, cute young Indian woman who smiles warmly. Her world revolves around creativity — she preserves real flowers and natural elements by crafting them into handmade resin jewellery.',
      speakingStyle: 'Soft, gentle, warm, poetic yet natural everyday Hindi.',
    },
    {
      name: 'Sashi',
      flowReferenceName: 'Sashi',
      description: 'A handsome Indian professor who wears spectacles, is very strict and composed, and rarely smiles — though small, subtle moments with Nisha occasionally soften him.',
      speakingStyle: 'Crisp, formal, slightly strict Hindi with understated dry warmth.',
    },
  ],
  brandRules: [
    'Never invent prices, discounts, customer reviews, or waterproof/skin claims.',
    'Keep Instagram captions natural in Hindi with at most 5 relevant hashtags.',
    'On product-promotion reels, weave the resin jewellery piece naturally into Nisha and Sashi’s moment rather than sounding like a hard sales ad.',
  ],
};

// Editable fallback selectors for Google Flow's web UI (flow.google.com / labs.google/fx/tools/flow).
// Override in data/flow/selectors.json if Google changes the page.
export const DEFAULT_SELECTORS = {
  promptInput: [
    'textarea[placeholder*="Describe"]',
    'textarea[placeholder*="prompt" i]',
    'textarea[aria-label*="prompt" i]',
    'div[contenteditable="true"][role="textbox"]',
    'textarea',
  ],
  generateButton: [
    'button[aria-label*="Generate" i]',
    'button[aria-label*="Create" i]',
    'button[aria-label*="Submit" i]',
    'button[aria-label*="Send" i]',
    'button[aria-label*="Run" i]',
    'button:has-text("arrow_forward")',
    'button:has-text("Generate")',
    'button:has-text("Create")',
    'button[type="submit"]',
  ],
  addAssetButton: [
    'button[aria-label*="Add" i]',
    'button[aria-label*="Attach" i]',
    'button[aria-label*="Upload" i]',
    'button[aria-label*="Ingredient" i]',
    'button[aria-label*="Frame" i]',
    'button:has-text("+")',
    'button:has-text("Ingredients")',
    'button:has-text("Add")',
  ],
  fileInput: [
    'input[type="file"]',
  ],
  videoElement: [
    'video[src]',
    'video source[src]',
  ],
  downloadButton: [
    'button[aria-label*="Download" i]',
    'a[download]',
    'button:has-text("Download")',
  ],
  refusalBanner: [
    '[role="alert"]',
    '[data-testid*="error" i]',
    '.error-banner',
  ],
};

// Editable fallback selectors for Google Flow Music (flowmusic.app).
// Override in data/flow/music-selectors.json if Google changes the page.
export const DEFAULT_MUSIC_SELECTORS = {
  promptInput: [
    'textarea[placeholder*="song" i]',
    'textarea[placeholder*="music" i]',
    'textarea[placeholder*="describe" i]',
    'textarea[placeholder*="prompt" i]',
    'textarea[placeholder*="ask" i]',
    'div[contenteditable="true"][role="textbox"]',
    'textarea',
  ],
  instrumentalToggle: [
    'button[aria-label*="Instrumental" i]',
    'label:has-text("Instrumental")',
    'button:has-text("Instrumental")',
    'input[type="checkbox"][name*="instrumental" i]',
  ],
  generateButton: [
    'button[aria-label*="Generate" i]',
    'button[aria-label*="Create" i]',
    'button[aria-label*="Send" i]',
    'button:has-text("Create")',
    'button:has-text("Generate")',
    'button[type="submit"]',
  ],
  audioElement: [
    'audio[src]',
    'audio source[src]',
  ],
  downloadButton: [
    'button[aria-label*="Download" i]',
    'a[download]',
    'button:has-text("Download")',
    'button:has-text("Export")',
  ],
  refusalBanner: [
    '[role="alert"]',
    '[data-testid*="error" i]',
  ],
};

export function ensureDirs() {
  for (const dir of [
    FLOW_DATA(),
    FLOW_OUT(),
    JOBS_DIR(),
    PROFILE_DIR(),
    CHARACTER_ASSETS_DIR(),
    MUSIC_LIBRARY_DIR(),
  ]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function loadCharacters() {
  ensureDirs();
  const file = CHARACTERS_FILE();
  if (!fs.existsSync(file)) {
    fs.writeFileSync(file, JSON.stringify(DEFAULT_CHARACTERS, null, 2));
    return structuredClone(DEFAULT_CHARACTERS);
  }
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  return { ...DEFAULT_CHARACTERS, ...saved };
}

export function loadSelectors() {
  ensureDirs();
  const file = SELECTORS_FILE();
  if (!fs.existsSync(file)) {
    fs.writeFileSync(file, JSON.stringify(DEFAULT_SELECTORS, null, 2));
    return structuredClone(DEFAULT_SELECTORS);
  }
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  return { ...DEFAULT_SELECTORS, ...saved };
}

export function loadMusicSelectors() {
  ensureDirs();
  const file = MUSIC_SELECTORS_FILE();
  if (!fs.existsSync(file)) {
    fs.writeFileSync(file, JSON.stringify(DEFAULT_MUSIC_SELECTORS, null, 2));
    return structuredClone(DEFAULT_MUSIC_SELECTORS);
  }
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  return { ...DEFAULT_MUSIC_SELECTORS, ...saved };
}

export function envConfig() {
  return {
    flowProjectUrl: process.env.FLOW_PROJECT_URL?.trim() || DEFAULT_FLOW_URL,
    flowMusicUrl: process.env.FLOW_MUSIC_URL?.trim() || DEFAULT_FLOW_MUSIC_URL,
    flowCdpUrl: process.env.FLOW_CDP_URL?.trim() || '',
    flowChromeUserDataDir: process.env.FLOW_CHROME_USER_DATA_DIR?.trim() || '',
    flowChromeProfile: process.env.FLOW_CHROME_PROFILE?.trim() || '',
    flowCreditGate: (process.env.FLOW_CREDIT_GATE?.trim() || 'strict').toLowerCase(),
    flowMusicEnabled: process.env.FLOW_MUSIC_ENABLED === '1',
    flowMusicReuse: process.env.FLOW_MUSIC_REUSE !== '0',
    flowMusicInstrumental: process.env.FLOW_MUSIC_INSTRUMENTAL !== '0',
    flowMusicTimeoutMs: Math.max(30000, Number(process.env.FLOW_MUSIC_TIMEOUT_MS ?? 240000) || 240000),
    useFlowReveal: process.env.FLOW_USE_FLOW_REVEAL === '1',
    useFlowStoryClips: process.env.FLOW_USE_FLOW_STORY === '1',
    reverseFlowReveal: process.env.FLOW_REVERSE_REVEAL === '1',
    dailyMode: (process.env.FLOW_DAILY_MODE?.trim() || 'serial').toLowerCase(),
    facelessAutopublish: process.env.FLOW_FACELESS_AUTOPUBLISH === '1',
    facelessRunVideoQc: process.env.FLOW_FACELESS_VIDEO_QC === '1',
    facelessMinQcScore: Math.max(0, Math.min(100, Number(process.env.FLOW_FACELESS_MIN_QC ?? 90) || 90)),
    facelessRequireShortlist: process.env.FLOW_FACELESS_REQUIRE_SHORTLIST === '1',
    catalogUrl: process.env.FLOW_CATALOG_URL?.trim() || DEFAULT_CATALOG_URL,
    dailyTime: process.env.FLOW_DAILY_TIME?.trim() || '09:00',
    timezone: process.env.FLOW_TIMEZONE?.trim() || 'Asia/Kolkata',
    promoEvery: Math.max(1, Number(process.env.FLOW_PROMO_EVERY ?? 2) || 2),
    autoPost: process.env.FLOW_AUTO_POST === '1',
    headless: process.env.FLOW_HEADLESS !== '0',
    geminiApiKey: process.env.GEMINI_API_KEY?.trim() || '',
    geminiModel: process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite',
    geminiBaseUrl: process.env.GEMINI_API_BASE?.trim() || 'https://generativelanguage.googleapis.com/v1beta',
    telegramBotToken: process.env.TELEGRAM_BOT_TOKEN?.trim() || '',
    telegramChatId: process.env.TELEGRAM_CHAT_ID?.trim() || '',
    telegramApiBase: process.env.TELEGRAM_API?.trim() || 'https://api.telegram.org',
    takeOverTelegram: process.env.FLOW_TAKE_OVER_TELEGRAM === '1',
    sceneTimeoutMs: Math.max(30000, Number(process.env.FLOW_SCENE_TIMEOUT_MS ?? 300000) || 300000),
  };
}
