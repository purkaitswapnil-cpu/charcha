const $ = (selector) => document.querySelector(selector);
const dialog = $('dialog'),
  player = $('.viewer video'),
  grid = $('#grid');
const selected = () => new URL(location.href).searchParams.get('reel');
const src = (id) => `media/${id}.mp4`;
const downloadHref = (id) => `${src(id)}?download=1`;
const downloadName = (item) => {
  const slug = String(item?.title || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return slug ? `winniee-${slug}-${item.id}.mp4` : `${item.id}.mp4`;
};
let reels = [],
  active,
  fetching = false;
const previews = new IntersectionObserver(
  (entries) => {
    for (const { target, isIntersecting } of entries)
      if (isIntersecting) {
        target.preload = 'metadata';
        target.src = target.dataset.src;
        previews.unobserve(target);
      }
  },
  { rootMargin: '200px' },
);

function draw() {
  previews.disconnect();
  grid.replaceChildren();
  $('#count').textContent = reels.length ? `${reels.length} reel${reels.length === 1 ? '' : 's'}` : '';
  $('label').hidden = reels.length < 2;
  for (const item of $('select').selectedIndex ? [...reels].reverse() : reels) {
    const card = $('template').content.firstElementChild.cloneNode(true);
    const tile = card.querySelector('.tile');
    const save = card.querySelector('.save');
    tile.querySelector('strong').textContent = item.title;
    if (item.product !== item.title) tile.querySelector('.product').textContent = item.product;
    save.href = downloadHref(item.id);
    save.download = downloadName(item);
    save.setAttribute('aria-label', `Download ${item.title} MP4`);
    const preview = tile.querySelector('video');
    preview.dataset.src = `${src(item.id)}#t=0.1`;
    preview.onloadedmetadata = () => {
      const s = Math.round(preview.duration);
      if (Number.isFinite(s))
        tile.querySelector('small').textContent =
          `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    };
    tile.onclick = () => {
      history.pushState({ gallery: true }, '', `?reel=${item.id}`);
      showSelection(true);
    };
    grid.append(card);
    previews.observe(preview);
  }
}

function showSelection(play = false) {
  const item = reels.find((r) => r.id === selected());
  $('#notice').textContent =
    selected() && !item
      ? 'This reel is no longer available.'
      : reels.length
        ? ''
        : 'No reels yet. Check back soon for our first film.';
  document.title = `${item?.title || 'The reel collection'} · Winniee`;
  if (!item) {
    if (active) {
      active = null;
      player.pause();
      player.removeAttribute('src');
      player.load();
      dialog.close();
    }
    return;
  }
  $('#title').textContent = item.title;
  $('#piece').textContent = item.product === item.title ? '' : item.product;
  $('#caption').textContent = item.caption;
  const dl = $('#download');
  dl.href = downloadHref(item.id);
  dl.download = downloadName(item);
  if (active === item.id) return;
  active = item.id;
  $('#feedback').textContent = $('#error').textContent = '';
  $('input').hidden = true;
  player.src = src(item.id);
  dialog.showModal();
  dialog.scrollTop = 0;
  if (play) player.play().catch(() => {}); // native controls remain available
}
function close() {
  if (history.state?.gallery) history.back();
  else {
    history.replaceState(null, '', './');
    showSelection();
  }
}
$('.close').onclick = close;
dialog.oncancel = (e) => {
  e.preventDefault();
  close();
};
dialog.onclick = (e) => {
  if (e.target === dialog) close();
};
window.onpopstate = () => showSelection();
$('select').onchange = draw;
player.onerror = () => {
  if (active) $('#error').textContent = 'This video could not be played. Please reload the page.';
};
$('#share').onclick = async () => {
  const url = location.href;
  try {
    if (navigator.share) return await navigator.share({ url, title: document.title });
    await navigator.clipboard.writeText(url);
    $('#feedback').textContent = 'Link copied';
  } catch (error) {
    if (error.name === 'AbortError') return;
    const field = $('input');
    field.value = url;
    field.hidden = false;
    field.select();
  }
};
async function refresh() {
  if (fetching) return;
  fetching = true;
  try {
    const response = await fetch('reels.json', { cache: 'no-store', signal: AbortSignal.timeout(12000) });
    if (!response.ok) throw Error();
    const next = await response.json();
    if (JSON.stringify(next) !== JSON.stringify(reels)) {
      reels = next;
      draw();
    }
    $('#retry').hidden = true;
    showSelection();
  } catch {
    $('#notice').textContent = 'Could not refresh the collection.';
    $('#retry').hidden = false;
  } finally {
    fetching = false;
  }
}
$('#retry').onclick = refresh;
window.onpageshow = refresh;
document.onvisibilitychange = () => {
  if (document.hidden) player.pause();
  else refresh();
};
setInterval(() => {
  if (!document.hidden) refresh();
}, 30000);
refresh();
