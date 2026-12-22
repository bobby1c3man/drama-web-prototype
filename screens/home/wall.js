// Home layout "wall" (midnight on desktop): an editorial poster wall with large title type, an asymmetric grid of posters at three sizes, genre chips that filter the wall in place, and the MAX band.
import { h, icon, formatViews } from '../../core/ui.js';
import { cssReady, clipFrame } from './feed.js';
import { livingPoster, destroyLiving } from '../living-poster.js';
import { maxBand } from './max-band.js';

/* ---------- Pure helpers (exported for tests) ---------- */

/** Every genre once, most titles first; ties keep the order of first appearance. */
export function genreList(all) {
  const list = Array.isArray(all) ? all : [];
  const seen = new Map(); // name -> {name, count, first}
  list.forEach((s, i) => {
    for (const g of s.genres || []) {
      const e = seen.get(g);
      if (e) e.count += 1;
      else seen.set(g, { name: g, count: 1, first: i });
    }
  });
  return [...seen.values()].sort((a, b) => b.count - a.count || a.first - b.first).map(({ name, count }) => ({ name, count }));
}

/** Titles in a genre; null or '' keeps every title. */
export function filterSeries(all, genre) {
  const list = Array.isArray(all) ? all : [];
  return genre ? list.filter((s) => (s.genres || []).includes(genre)) : list.slice();
}

/**
 * Cut a list into the wall's bands, in order: a lead (one title, poster beside giant type), a quad (one big poster
 * and four small ones), the lead and quad again mirrored, then strips of up to four. A quad needs five titles;
 * with fewer left the rest go into strips.
 */
export function packBands(items) {
  const list = Array.isArray(items) ? items : [];
  const seq = ['lead', 'quad', 'lead', 'quad', 'strip'];
  const bands = [];
  let i = 0;
  let k = 0;
  let leads = 0;
  let quads = 0;
  while (i < list.length) {
    const left = list.length - i;
    let kind = k < seq.length ? seq[k] : 'strip';
    if (kind === 'quad' && left < 5) kind = 'strip';
    const size = kind === 'lead' ? 1 : kind === 'quad' ? 5 : Math.min(4, left);
    let flip = false;
    if (kind === 'lead') flip = leads++ % 2 === 1;
    if (kind === 'quad') flip = quads++ % 2 === 1;
    bands.push({ kind, flip, items: list.slice(i, i + size) });
    i += size;
    k += 1;
  }
  return bands;
}

/** "The first 8 episodes of every series are free." when every title shares one free count, else null. */
export function freeLine(all) {
  const list = Array.isArray(all) ? all : [];
  if (!list.length) return null;
  const n = Number(list[0].freeEpisodes) || 0;
  if (n < 1 || !list.every((s) => Number(s.freeEpisodes) === n)) return null;
  return `The first ${n} episodes of every series are free.`;
}

/* ---------- Tiles ---------- */

function episodesOf(ctx, s) {
  if (ctx && ctx.data && typeof ctx.data.totalEpisodes === 'function') return ctx.data.totalEpisodes(s);
  return (s.seasons || []).reduce((n, se) => n + (Number(se.episodes) || 0), 0);
}

function tileLabel(ctx, s) {
  return `${s.title}, ${episodesOf(ctx, s)} episodes, ${formatViews(s.views)} views`;
}

function meta(ctx, s) {
  return h('p', { class: 'wall-tile__meta' }, `${episodesOf(ctx, s)} episodes`, h('span', { 'aria-hidden': 'true' }, ' \u00B7 '), `${formatViews(s.views)} views`);
}

function poster(s, { eager = false, still = false, href = null } = {}) {
  // A big tile shows the series' 540 x 960 clip still, so it stays sharp under our title.
  const frame = still ? clipFrame((s.clips || [])[0]) : null;
  // A lead's poster is a second, pointer-only way to the series page; its title link carries the name.
  const attrs = href ? { class: 'wall-tile__poster', href, tabindex: '-1', 'aria-hidden': 'true' } : { class: 'wall-tile__poster' };
  // The large ones are alive: a lead keeps its own lettering, a big tile shows the picture alone under our title.
  if (typeof document !== 'undefined' && document.documentElement.dataset.home === 'wall') {
    return h(href ? 'a' : 'span', { ...attrs, dataset: { poster: '', series: s.id } }, livingPoster(null, s, { mode: still ? 'hero' : 'card', eager, lettering: !still }));
  }
  return h(href ? 'a' : 'span', attrs,
    h('img', { src: frame || s.poster, alt: '', width: frame ? 540 : 405, height: frame ? 960 : 636, loading: eager ? 'eager' : 'lazy', decoding: 'async', draggable: 'false' }));
}

/** Lead: the poster beside the title set large, the tagline, the genres, the counts, and the two actions. */
function leadTile(ctx, s, { flip, eager }) {
  const id = encodeURIComponent(s.id);
  const href = `#/series/${id}`;
  return h('div', { class: ['wall-tile', 'wall-tile--lead', flip && 'is-flipped'], dataset: { series: s.id } },
    poster(s, { eager, href }),
    h('div', { class: 'wall-tile__text' },
      (s.genres || []).length ? h('span', { class: 'wall-tile__genres' }, s.genres.slice(0, 3).map((g) => h('span', { class: 'chip' }, g))) : null,
      h('h2', { class: 'wall-tile__heading' }, h('a', { class: 'wall-tile__title', href }, s.title)),
      s.tagline ? h('span', { class: 'wall-tile__tagline' }, s.tagline) : null,
      // the actions come before the synopsis, so they sit in the first fold under a large title
      h('div', { class: 'wall-tile__actions' },
        h('a', { class: 'btn btn--primary btn--l wall-tile__watch', href: `#/watch/${id}/1` },
          icon('play'), 'Watch episode 1', h('span', { class: 'vh' }, `: ${s.title}`)),
        h('a', { class: 'btn btn--tertiary btn--l wall-tile__more', href },
          'Details', h('span', { class: 'vh' }, ` about ${s.title}`))),
      s.synopsis ? h('span', { class: 'wall-tile__synopsis' }, s.synopsis) : null,
      meta(ctx, s)));
}

/** Big: a poster two rows tall with the title set over its foot. */
function bigTile(ctx, s, { eager }) {
  return h('a', {
    class: ['wall-tile', 'wall-tile--big'],
    href: `#/series/${encodeURIComponent(s.id)}`, 'aria-label': tileLabel(ctx, s), dataset: { series: s.id },
  },
  poster(s, { eager, still: true }),
  h('span', { class: 'wall-tile__over' },
    h('span', { class: 'wall-tile__title' }, s.title),
    s.tagline ? h('span', { class: 'wall-tile__tagline' }, s.tagline) : null,
    meta(ctx, s)));
}

function band(ctx, card, b, index) {
  const eager = index === 0;
  if (b.kind === 'lead') {
    return h('div', { class: 'wall-band wall-band--lead' }, leadTile(ctx, b.items[0], { flip: b.flip, eager }));
  }
  if (b.kind === 'quad') {
    const [first, ...rest] = b.items;
    return h('div', { class: ['wall-band', 'wall-band--quad', b.flip && 'is-flipped'] },
      bigTile(ctx, first, { eager }),
      rest.map((s) => h('div', { class: 'wall-cell' }, card(ctx, s, { size: 'l' }))));
  }
  return h('div', { class: 'wall-band wall-band--strip' }, b.items.map((s) => h('div', { class: 'wall-cell' }, card(ctx, s, { size: 'l' }))));
}

function countText(n, genre) {
  return genre ? `${n} series in ${genre}` : `${n} series`; // "series" is both singular and plural
}

/* ---------- Render ---------- */

let current = null; // the chosen genre, kept while the page is open so Back returns to the same wall

export default async function render(ctx, { header, footer, card }) {
  await cssReady();
  const all = ctx.data.all();
  const genres = genreList(all);
  if (current && !genres.some((g) => g.name === current)) current = null;

  const grid = h('div', { class: 'wall-grid', id: 'wall-grid' });
  const count = h('p', { class: 'wall-count', role: 'status', 'aria-live': 'polite' });

  const chip = (name, label) => h('button', {
    class: 'wall-chip', type: 'button',
    'aria-pressed': String((name || null) === current),
    'aria-controls': 'wall-grid',
    dataset: { genre: name || '' },
  }, label);
  const filters = h('div', { class: 'wall-filters', role: 'group', 'aria-label': 'Filter series by genre' },
    chip(null, 'All'), genres.map((g) => chip(g.name, g.name)));

  function draw() {
    const list = filterSeries(all, current);
    destroyLiving(grid);
    grid.replaceChildren(...packBands(list).map((b, i) => band(ctx, card, b, i)));
    count.textContent = countText(list.length, current);
    filters.querySelectorAll('.wall-chip').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.genre || null) === current)));
  }

  filters.addEventListener('click', (e) => {
    const b = e.target.closest('.wall-chip');
    if (!b) return;
    const next = b.dataset.genre || null;
    if (next === current) return;
    current = next;
    grid.classList.remove('is-fresh');
    draw();
    void grid.offsetWidth; // restart the short fade
    grid.classList.add('is-fresh');
  });

  draw();

  return h('div', { class: 'home-wall' },
    header(ctx),
    h('main', { class: 'wall__main' },
      h('section', { class: 'wall-mast', 'aria-labelledby': 'wall-title' },
        // No free-count line here: the series page states it, and headlining it on the home is a test for later (planning sync).
        h('h1', { class: 'wall-mast__title', id: 'wall-title' }, 'Short series to watch now')),
      h('section', { class: 'wall-body', 'aria-label': 'Every series' },
        h('div', { class: 'wall-bar' }, filters, count),
        grid),
      maxBand(ctx)),
    footer(ctx));
}

let wall = null;
export function mount(root) { wall = root; }
export function unmount() { destroyLiving(wall); wall = null; }
