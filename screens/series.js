// Series page (/series/:id): the living poster (full width on phones), title, views and episode count, the line saying where MAX starts, genres, synopsis, "Watch episode 1" or "Continue episode N", Save and Share (a sheet with the public link), and the season accordion of episodes with lock marks.
import { h, icon, ensureStyle, formatViews, toast, sheet } from '../core/ui.js';
import { header, footer } from './chrome.js';
import { livingPoster, destroyLiving } from './living-poster.js';

let pillWatch = null;
let alive = null; // the mounted page, so its living pictures can be stopped

function layoutOf(ctx) {
  return ctx.layout || { home: ctx.homeLayout || 'rows', phonePlayer: 'immersive', deskPlayer: 'split', lockMark: 'max', appAtLock: false };
}

function styleReady(link) {
  if (!link || link.sheet) return Promise.resolve();
  return new Promise((res) => {
    const done = () => res();
    link.addEventListener('load', done, { once: true });
    link.addEventListener('error', done, { once: true });
    setTimeout(done, 1500);
  });
}

function plural(n, one, many) { return `${n} ${n === 1 ? one : many}`; }

/** The line under the button that says where MAX starts, from freeEpisodes in series.json. */
export function accessLine(s, { entitled, firstLocked }) {
  if (entitled) return 'MAX is active: every episode is open.';
  if (!firstLocked) return 'Every episode is free.';
  const free = firstLocked - 1;
  if (free <= 0) return 'Every episode is part of MAX.';
  const open = free === 1 ? 'Episode 1 is free.' : `Episodes 1 to ${free} are free.`;
  return `${open} From episode ${firstLocked}, watch with MAX.`;
}

/** The bookmark glyph for Save, on a 24 grid in currentColor (the player draws the same one). */
function bookmark() {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const p = document.createElementNS(NS, 'path');
  p.setAttribute('d', 'M7 3.5h10a1.5 1.5 0 0 1 1.5 1.5v15.2a.6.6 0 0 1-.95.5L12 17l-5.55 3.7a.6.6 0 0 1-.95-.5V5A1.5 1.5 0 0 1 7 3.5z');
  p.setAttribute('fill', 'none');
  p.setAttribute('stroke', 'currentColor');
  p.setAttribute('stroke-width', '2');
  p.setAttribute('stroke-linejoin', 'round');
  svg.append(p);
  return svg;
}

/** The stats under the title, in the feed's and the wall's order: episodes, views, then seasons when there are several. */
export function seriesStats(s, total) {
  const stats = [plural(total, 'episode', 'episodes'), `${formatViews(s.views)} views`];
  const seasons = (s.seasons || []).length;
  if (seasons > 1) stats.push(plural(seasons, 'season', 'seasons'));
  return stats;
}

/** The link a share would carry on the live site (the prototype's own address opens for nobody else; the player shares the same way). */
export function seriesPublicLink(id) {
  return `https://drama.com/series/${encodeURIComponent(id)}`;
}

/** Save's line: before purchase it names no app (PLAN 7.10), as the player's Save does. */
export function saveMessage(entitled) {
  return entitled ? 'My List comes with the app.' : 'My List is not part of the web player.';
}

/** Copy text: the Clipboard API, else a hidden textarea; true only when one of them worked. */
export async function copyText(text, {
  clipboard = typeof navigator !== 'undefined' ? navigator.clipboard : null,
  doc = typeof document !== 'undefined' ? document : null,
} = {}) {
  try { if (clipboard && clipboard.writeText) { await clipboard.writeText(text); return true; } } catch { /* blocked: try the fallback */ }
  if (!doc) return false;
  const ta = doc.createElement('textarea');
  ta.setAttribute('readonly', '');
  ta.setAttribute('class', 'vh');
  ta.value = text;
  doc.body.append(ta);
  ta.select();
  let ok = false;
  try { ok = doc.execCommand('copy'); } catch { ok = false; }
  ta.remove();
  return !!ok;
}

/** Share: a sheet with the series' public link as text; Copy says "Link copied" only when the copy worked (as the player's Share does). */
function share(s) {
  const url = seriesPublicLink(s.id);
  const link = h('p', { class: 'series-share__link t-num', id: `series-share-${s.id}` }, url.replace(/^https:\/\//, ''));
  const copy = h('button', { class: 'btn btn--secondary btn--m series-share__copy', type: 'button', 'aria-describedby': link.id, onclick: async () => {
    if (await copyText(url)) { toast('Link copied'); return; }
    const sel = window.getSelection();
    if (sel) { const r = document.createRange(); r.selectNodeContents(link); sel.removeAllRanges(); sel.addRange(r); }
    toast('Copy did not work here. The link is selected.');
  } }, 'Copy link');
  sheet.open(h('div', { class: 'series-share' },
    h('h2', { class: 'series-share__title' }, 'Share this series'),
    h('p', { class: 'series-share__sub' }, s.title),
    link,
    h('p', { class: 'series-share__text' }, 'Sharing works on the live site.'),
    copy), { label: 'Share this series', className: 'series-sheet' });
}

/** A plain numbered grid, used only when screens/episodes.js is missing. */
function fallbackGrid(ctx, s, currentEp, onPick) {
  const lockMark = layoutOf(ctx).lockMark === 'padlock' ? 'padlock' : 'max';
  let ep = 0;
  return h('div', { class: 'series-eps-fallback' }, (s.seasons || []).map((se) => {
    const count = Number(se.episodes) || 0;
    const cells = [];
    for (let i = 0; i < count; i++) {
      ep += 1;
      const n = ep;
      const locked = ctx.data.isLocked(s, n);
      const current = n === currentEp;
      cells.push(h('li', null, h('button', {
        class: ['series-eps-fallback__cell', locked && 'is-locked', current && 'is-current'],
        type: 'button',
        'aria-label': `Episode ${n}${locked ? ', part of MAX' : ''}${current ? ', where you stopped' : ''}`,
        onclick: () => onPick(n),
      },
      h('span', { 'aria-hidden': 'true' }, String(n)),
      locked ? (lockMark === 'padlock'
        ? h('span', { class: 'series-eps-fallback__padlock', 'aria-hidden': 'true' }, icon('lock'))
        : h('span', { class: 'series-eps-fallback__max', 'aria-hidden': 'true' }, 'MAX')) : null)));
    }
    return h('section', { class: 'series-eps-fallback__season' },
      (s.seasons || []).length > 1 ? h('h3', { class: 'series-eps-fallback__title' }, `Season ${se.n}`) : null,
      h('ol', { class: 'series-eps-fallback__grid' }, cells));
  }));
}

async function episodesBlock(ctx, s, currentEp) {
  const onPick = (ep) => ctx.navigate(`/watch/${encodeURIComponent(s.id)}/${ep}`);
  try {
    const mod = await import('./episodes.js');
    if (mod && typeof mod.episodeGrid === 'function') {
      const el = await mod.episodeGrid(ctx, { series: s, currentEp, onPick });
      if (el) return el;
    }
  } catch (e) {
    console.warn('[series] ./episodes.js not loaded; showing the plain grid:', e.message);
  }
  return fallbackGrid(ctx, s, currentEp, onPick);
}

export default {
  pattern: '/series/:id',
  async render(ctx) {
    await Promise.all([styleReady(ensureStyle('styles/screens/chrome.css')), styleReady(ensureStyle('styles/screens/series.css'))]);
    const s = ctx.data.series(ctx.params.id);
    if (!s) { ctx.navigate('/', { replace: true }); return h('div'); }
    if (typeof document !== 'undefined') document.title = `${s.title} | Drama`;

    const st = ctx.state.get();
    const total = ctx.data.totalEpisodes(s);
    const saved = st.progress && st.progress[s.id];
    const savedEp = saved ? Number(saved.ep) : NaN;
    const resumeEp = Number.isInteger(savedEp) && savedEp >= 1 && savedEp <= total ? savedEp : null;
    const entitled = !!(st.entitlement && st.entitlement.planId);
    const id = encodeURIComponent(s.id);
    const stats = seriesStats(s, total);
    const member = () => { const e = ctx.state.get().entitlement; return !!(e && e.planId); };

    const eps = await episodesBlock(ctx, s, resumeEp);
    const desk = typeof window === 'undefined' || window.innerWidth >= 768; // main.js re-renders when this changes

    return h('div', { class: 'series' },
      header(ctx, { back: '#/' }),
      h('main', { class: 'series__main' },
        h('div', { class: 'series__backdrop', 'aria-hidden': 'true' },
          h('img', { src: s.poster, alt: '', width: 405, height: 636, decoding: 'async' }),
          desk ? livingPoster(ctx, s, { mode: 'backdrop', still: false }) : null),
        h('div', { class: 'series__layout' },
          // Desktop: the poster itself, alive, with its lettering. Phones: the picture alone, edge to edge, melting into the page under our title.
          h('div', { class: 'series__poster is-living-art' }, livingPoster(ctx, s, { mode: desk ? 'card' : 'hero', eager: true, sink: desk ? 0 : 0.12 })),
          h('div', { class: 'series__info' },
            h('h1', { class: 'series__title' }, s.title),
            s.tagline ? h('p', { class: 'series__tagline' }, s.tagline) : null,
            h('p', { class: 'series__stats' }, stats.map((t, i) => [i ? h('span', { class: 'series__dot', 'aria-hidden': 'true' }, '\u00B7') : null, h('span', null, t)])),
            // read first, and never under the fixed watch bar on phones
            h('p', { class: 'series__access' }, accessLine(s, { entitled, firstLocked: ctx.data.firstLocked(s) })),
            h('ul', { class: 'series__genres', 'aria-label': 'Genres' }, (s.genres || []).map((g) => h('li', { class: 'chip chip--solid' }, g))),
            h('p', { class: 'series__synopsis' }, s.synopsis),
            h('div', { class: 'series__cta' },
              h('a', { class: 'btn btn--primary btn--l btn--block series__watch', href: `#/watch/${id}/${resumeEp || 1}` },
                icon('play'), resumeEp ? `Continue episode ${resumeEp}` : 'Watch episode 1')),
            h('div', { class: 'series__actions' },
              h('button', { class: 'btn btn--tertiary btn--m series__save', type: 'button', onclick: () => toast(saveMessage(member())) }, bookmark(), 'Save'),
              h('button', { class: 'btn btn--tertiary btn--m series__share', type: 'button', onclick: () => share(s) }, icon('share'), 'Share'))),
          h('section', { class: 'series__episodes', 'aria-labelledby': 'series-eps-title' },
            h('div', { class: 'series__eps-head' },
              h('h2', { class: 'series__eps-title', id: 'series-eps-title' }, 'Episodes'),
              h('span', { class: 'series__eps-count' }, plural(total, 'episode', 'episodes'))),
            eps))),
      footer(ctx));
  },

  mount(el) {
    alive = el;
    // The fixed watch button on phones leaves room under it while the prototype pill sits bottom-left (it is compact only on the player).
    const sync = () => {
      const pill = document.querySelector('.proto-pill');
      // offsetParent is always null for a fixed element, so ask for its boxes instead
      const room = !!pill && !pill.classList.contains('is-compact') && pill.getClientRects().length > 0;
      el.style.setProperty('--pill-room', room ? '52px' : '0px');
    };
    sync();
    if (typeof MutationObserver === 'function') {
      pillWatch = new MutationObserver(sync);
      pillWatch.observe(document.body, { childList: true, subtree: false, attributes: true, attributeFilter: ['class'] });
      const pill = document.querySelector('.proto-pill');
      if (pill) pillWatch.observe(pill, { attributes: true, attributeFilter: ['class'] });
    }
  },

  unmount() {
    destroyLiving(alive);
    alive = null;
    if (pillWatch) pillWatch.disconnect();
    pillWatch = null;
  },
};
