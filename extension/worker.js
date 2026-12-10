// Real clicks and typing for the Flow page. Flow only starts a generation (and renames a title) on real input, so
// the page (page.js) asks for them here and they're made through Chrome's debugger, in that tab only. Chrome shows
// a "started debugging this browser" bar while it's attached; it's let go after a minute and a half of quiet.
const attached = new Set();
const quiet = {};

chrome.debugger.onDetach.addListener((src) => attached.delete(src.tabId));

async function attach(tabId) {
  if (attached.has(tabId)) return;
  try {
    await chrome.debugger.attach({ tabId }, '1.3');
  } catch (e) {
    if (!/already attached/i.test(String(e?.message ?? e))) throw e;
  }
  attached.add(tabId);
}

const send = (tabId, method, params) => chrome.debugger.sendCommand({ tabId }, method, params);

const KEYS = {
  Enter: { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' },
  Escape: { key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 },
  Backspace: { key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 },
  Tab: { key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 },
  'ctrl+a': { key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, modifiers: 2, commands: ['selectAll'] },
};

async function act(tabId, a) {
  if (a.type === 'click') {
    const at = { x: a.x, y: a.y };
    await send(tabId, 'Input.dispatchMouseEvent', { type: 'mouseMoved', ...at });
    for (let n = 1; n <= (a.count ?? 1); n++) {
      await send(tabId, 'Input.dispatchMouseEvent', { type: 'mousePressed', ...at, button: 'left', buttons: 1, clickCount: n });
      await send(tabId, 'Input.dispatchMouseEvent', { type: 'mouseReleased', ...at, button: 'left', buttons: 0, clickCount: n });
    }
  } else if (a.type === 'hover') {
    await send(tabId, 'Input.dispatchMouseEvent', { type: 'mouseMoved', x: a.x, y: a.y });
  } else if (a.type === 'text') {
    await send(tabId, 'Input.insertText', { text: a.text });
  } else if (a.type === 'key') {
    const k = KEYS[a.key];
    if (!k) throw new Error(`No key ${a.key}`);
    const { text, ...rest } = k;
    await send(tabId, 'Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', ...rest, ...(text ? { text } : {}) });
    await send(tabId, 'Input.dispatchKeyEvent', { type: 'keyUp', ...rest });
  } else {
    throw new Error(`No action ${a.type}`);
  }
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg?.charcha !== 'input' || !sender.tab?.id) return undefined;
  const tabId = sender.tab.id;
  (async () => {
    await attach(tabId);
    for (const a of msg.actions) await act(tabId, a);
    clearTimeout(quiet[tabId]);
    quiet[tabId] = setTimeout(() => chrome.debugger.detach({ tabId }).catch(() => {}), 90000);
  })().then(() => reply({ ok: true }), (e) => reply({ ok: false, error: String(e?.message ?? e) }));
  return true;
});
