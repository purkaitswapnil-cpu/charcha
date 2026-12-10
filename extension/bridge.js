// Passes the Flow page's requests for real clicks and typing (page.js) to the extension (worker.js), and the answer
// back. Only input in this same tab; nothing else crosses.
window.addEventListener('message', (e) => {
  if (e.source !== window || e.data?.charcha !== 'input' || !e.data.id) return;
  const { id, actions } = e.data;
  try {
    chrome.runtime.sendMessage({ charcha: 'input', actions }, (r) => {
      const answer = r ?? { ok: false, error: chrome.runtime.lastError?.message ?? 'The extension did not answer' };
      window.postMessage({ charcha: 'input-done', id, ...answer }, '*');
    });
  } catch (err) {
    window.postMessage({ charcha: 'input-done', id, ok: false, error: String(err?.message ?? err) }, '*');
  }
});
document.documentElement.dataset.charchaBridge = '1';
