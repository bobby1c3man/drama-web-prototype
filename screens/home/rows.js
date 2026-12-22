// Home layout "rows" (velvet and premiere): a hero carousel of the featured series over one living scene (screens/living-poster.js) that cuts from story to story, rows under the Figma Trending tags (new, popular, for you, exclusive), the genre rows, and a grid of every series.
import { h, icon, prefersReducedMotion } from '../../core/ui.js';
import { trendTag } from '../chrome.js';
import { livingPoster } from '../living-poster.js';
import { maxBand } from './max-band.js';

const SLIDE_MS = 6000;
const ROW_MAX = 8;
const MIN_GENRE_ROW = 3; // a genre row with fewer titles would look empty

let cleanups = [];
let heroSeries = [];

const byViews = (a, b) => (Number(b.views) || 0) - (Number(a.views) || 0);

const TAG_KINDS = ['new', 'popular', 'for-you', 'exclusive'];
const tagKey = (t) => String(t || '').trim().toLowerCase().replace(/[\s_]+/g, '-');

/**
 * The Trending rows. When series.json carries tags (for example "tags": ["new", "for you"]), a kind's row holds
 * the titles tagged with it, in file order. A kind no title carries keeps its fixed rule:
 * new = the last titles added to series.json, newest first; popular = most views;
 * for you = the titles outside the popular row, most viewed first; exclusive = the featured originals by views.
 */
export function tagRows(all) {
  const list = Array.isArray(all) ? all : [];
  const tagged = (kind) => list.filter((s) => Array.isArray(s.tags) && s.tags.some((t) => tagKey(t) === kind));
  const pick = (kind, rule) => {
    const t = tagged(kind);
    return (t.length ? t : rule()).slice(0, ROW_MAX);
  };
  const popular = pick('popular', () => [...list].sort(byViews));
  const popularIds = new Set(popular.map((s) => s.id));
  const items = {
    new: pick('new', () => [...list].reverse()),
    popular,
    'for-you': pick('for-you', () => list.filter((s) => !popularIds.has(s.id)).sort(byViews)),
    exclusive: pick('exclusive', () => list.filter((s) => s.featured).sort(byViews)),
  };
  return TAG_KINDS.map((kind) => ({ kind, items: items[kind] })).filter((r) => r.items.length);
}

/** The hero's small tag: popular for the three most viewed featured titles, exclusive for the rest. */
function heroTag(s, featured) {
  const top = [...featured].sort(byViews).slice(0, 3).map((x) => x.id);
  return top.includes(s.id) ? 'popular' : 'exclusive';
}

function buildHero(items) {
  const n = items.length;
  const slides = items.map((s, i) => h('div', {
    class: ['hero__slide', i === 0 && 'is-active'],
    id: `hero-slide-${i}`,
    role: 'tabpanel',
    'aria-roledescription': 'slide',
    'aria-label': `${i + 1} of ${n}`,
    dataset: { index: i, series: s.id },
  },
  // the pictures are one living scene behind every slide (mountArt below); this box stands for it in the poster morph
  h('div', { class: 'hero__media', 'aria-hidden': 'true', dataset: { poster: '' } }),
  h('div', { class: 'hero__body' },
    h('div', { class: 'hero__text' },
      trendTag(heroTag(s, items), { as: 'p' }),
      h('h2', { class: 'hero__title' }, s.title),
      s.tagline ? h('p', { class: 'hero__tagline' }, s.tagline) : null,
      h('ul', { class: 'hero__chips', 'aria-label': 'Genres' }, (s.genres || []).slice(0, 3).map((g) => h('li', { class: 'chip' }, g))),
      h('div', { class: 'hero__actions' },
        h('a', { class: 'btn btn--primary btn--l hero__watch', href: `#/watch/${encodeURIComponent(s.id)}/1` }, icon('play'), 'Watch episode 1'),
        h('a', { class: 'btn btn--tertiary btn--l hero__more', href: `#/series/${encodeURIComponent(s.id)}` }, 'Details', h('span', { class: 'vh' }, ` about ${s.title}`)))))));

  const picks = items.map((s, i) => h('button', {
    class: 'hero__pick', type: 'button', role: 'tab',
    id: `hero-pick-${i}`,
    'aria-selected': i === 0 ? 'true' : 'false',
    'aria-controls': `hero-slide-${i}`,
    'aria-label': s.title,
    tabindex: i === 0 ? '0' : '-1',
    dataset: { index: i },
  },
  h('span', { class: 'hero__pick-dash', 'aria-hidden': 'true' }),
  h('img', { class: 'hero__pick-thumb', src: s.poster, alt: '', width: 405, height: 636, loading: 'lazy', decoding: 'async' })));

  const toggle = h('button', { class: 'hero__toggle', type: 'button', 'aria-label': 'Pause the slideshow' }, icon('pause'), icon('play'));

  return h('section', { class: 'hero', 'aria-roledescription': 'carousel', 'aria-label': 'Featured series' },
    h('div', { class: 'hero__slides', 'aria-live': 'off' }, slides),
    h('div', { class: 'hero__controls' },
      h('div', { class: 'hero__picks', role: 'tablist', 'aria-label': 'Choose a featured series' }, picks),
      toggle));
}

function buildRail(ctx, card, { key, heading, items }) {
  const headId = `rail-${key}`;
  const nav = (dir) => h('button', {
    class: ['btn', 'btn--tertiary', 'btn--m', 'btn--icon', 'rail__nav', `rail__nav--${dir}`],
    type: 'button',
    'aria-label': dir === 'prev' ? 'Show earlier titles' : 'Show more titles',
    'aria-controls': `${headId}-list`,
    dataset: { dir },
  }, icon('chevron-right'));
  return h('section', { class: 'rail', 'aria-labelledby': headId },
    h('div', { class: 'rail__head' },
      h('h2', { class: 'rail__title', id: headId }, heading),
      h('div', { class: 'rail__navs' }, nav('prev'), nav('next'))),
    h('ul', { class: 'rail__list', id: `${headId}-list` },
      items.map((s) => h('li', { class: 'rail__item' }, card(ctx, s, { size: 'm' })))));
}

export default function render(ctx, { header, footer, card }) {
  const all = ctx.data.all();
  const featured = all.filter((s) => s.featured);
  const heroItems = (featured.length ? featured : all).slice(0, 6);
  heroSeries = heroItems;

  const rails = tagRows(all).map((r) => buildRail(ctx, card, { key: r.kind, heading: trendTag(r.kind), items: r.items }));
  const genres = ctx.data.rows()
    .filter((r) => r.id !== 'featured' && r.items.length >= MIN_GENRE_ROW)
    .map((r) => buildRail(ctx, card, { key: r.id, heading: trendTag('category', { label: r.title }), items: r.items }));

  const grid = h('section', { class: 'home-rows__all', 'aria-labelledby': 'rail-all' },
    h('div', { class: 'rail__head' }, h('h2', { class: 'rail__title', id: 'rail-all' }, trendTag('category', { label: 'all series' }))),
    h('ul', { class: 'home-rows__grid' }, all.map((s) => h('li', null, card(ctx, s, { size: 's' })))));

  return h('div', { class: 'home-rows' },
    header(ctx, { transparent: true }),
    h('main', { class: 'home-rows__main' },
      h('h1', { class: 'vh' }, 'Drama: short series to watch now'),
      heroItems.length ? buildHero(heroItems) : null,
      h('div', { class: 'home-rows__rails' }, rails, genres),
      maxBand(ctx),
      grid),
    footer(ctx));
}

/** The carousel: auto-advance every 6 s, paused under reduced motion, on hover, on focus, off screen, or by the button. */
function wireHero(root, items = []) {
  const slides = [...root.querySelectorAll('.hero__slide')];
  const picks = [...root.querySelectorAll('.hero__pick')];
  const toggle = root.querySelector('.hero__toggle');
  const n = slides.length;
  if (!n) return () => {};
  let index = 0;
  let timer = null;
  let userPaused = prefersReducedMotion();
  let hover = false;
  let focusIn = false;
  let onScreen = true;

  // One living scene behind the slides; it repeats the slides' pictures, so it is hidden from assistive technology.
  const wide = typeof matchMedia === 'function' && matchMedia('(min-width: 768px)');
  let art = null;
  let artMode = '';
  function mountArt() {
    if (!items.length) return;
    const mode = wide && wide.matches ? 'wide' : 'hero';
    if (art && mode === artMode) return;
    if (art) { art.destroy(); art.remove(); }
    artMode = mode;
    art = livingPoster(null, items[index], { mode, eager: true, lettering: false, sink: 0.17, className: 'hero__living' });
    root.prepend(art);
    if (userPaused) art.pause();
    art.place();
    root.classList.add('has-living');
  }

  function show(i, { focus = false } = {}) {
    const dir = i < index ? -1 : 1;
    index = (i + n) % n;
    if (art) art.show(items[index], { dir, upcoming: items[(index + 1) % n] });
    slides.forEach((el, k) => {
      const on = k === index;
      el.classList.toggle('is-active', on);
      el.inert = !on;
      if (on) el.removeAttribute('aria-hidden'); else el.setAttribute('aria-hidden', 'true');
    });
    picks.forEach((b, k) => {
      const on = k === index;
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
    });
    root.dataset.index = String(index);
    if (focus) picks[index].focus();
  }

  function paused() { return userPaused || hover || focusIn || !onScreen || document.hidden; }
  function schedule() {
    clearTimeout(timer);
    timer = null;
    root.classList.toggle('is-playing', !paused());
    if (paused() || n < 2) return;
    timer = setTimeout(() => { show(index + 1); schedule(); }, SLIDE_MS);
  }
  function syncToggle() {
    toggle.setAttribute('aria-label', userPaused ? 'Play the slideshow' : 'Pause the slideshow');
    toggle.classList.toggle('is-paused', userPaused);
  }

  const on = [];
  const listen = (el, type, fn, opts) => { el.addEventListener(type, fn, opts); on.push(() => el.removeEventListener(type, fn, opts)); };

  picks.forEach((b, k) => listen(b, 'click', () => { show(k); schedule(); }));
  listen(root.querySelector('.hero__picks'), 'keydown', (e) => {
    const map = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: n - 1 };
    if (!(e.key in map)) return;
    e.preventDefault();
    show(map[e.key], { focus: true });
    schedule();
  });
  listen(toggle, 'click', () => { userPaused = !userPaused; if (art) { if (userPaused) art.pause(); else art.play(); } syncToggle(); schedule(); });
  if (wide) listen(wide, 'change', mountArt);
  listen(root, 'pointerenter', (e) => { if (e.pointerType === 'mouse') { hover = true; schedule(); } });
  listen(root, 'pointerleave', (e) => { if (e.pointerType === 'mouse') { hover = false; schedule(); } });
  listen(root, 'focusin', () => { focusIn = true; schedule(); });
  listen(root, 'focusout', (e) => { if (!root.contains(e.relatedTarget)) { focusIn = false; schedule(); } });
  listen(document, 'visibilitychange', schedule);

  // Swipe on phones: a mostly horizontal drag of 48 px or more changes the slide.
  const area = root.querySelector('.hero__slides');
  let start = null;
  listen(area, 'pointerdown', (e) => { if (e.pointerType !== 'mouse') start = { x: e.clientX, y: e.clientY }; });
  listen(area, 'pointerup', (e) => {
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    start = null;
    if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.5) { show(index + (dx < 0 ? 1 : -1)); schedule(); }
  });
  listen(area, 'pointercancel', () => { start = null; });

  let io = null;
  if (typeof IntersectionObserver === 'function') {
    io = new IntersectionObserver(([entry]) => { onScreen = entry.isIntersecting; schedule(); }, { threshold: 0.25 });
    io.observe(root);
  }

  show(0);
  mountArt();
  syncToggle();
  schedule();
  return () => { clearTimeout(timer); if (art) art.destroy(); on.forEach((off) => off()); if (io) io.disconnect(); };
}

/** Desktop rail arrows: page the row sideways; disabled at the ends, hidden when everything fits. */
function wireRail(section) {
  const list = section.querySelector('.rail__list');
  const prev = section.querySelector('.rail__nav--prev');
  const next = section.querySelector('.rail__nav--next');
  if (!list || !prev || !next) return () => {};
  const update = () => {
    const max = list.scrollWidth - list.clientWidth;
    section.classList.toggle('is-static', max <= 2);
    prev.disabled = list.scrollLeft <= 2;
    next.disabled = list.scrollLeft >= max - 2;
  };
  const page = (dir) => {
    const step = Math.max(list.clientWidth * 0.8, 200);
    list.scrollBy({ left: dir * step, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  };
  const onPrev = () => page(-1);
  const onNext = () => page(1);
  prev.addEventListener('click', onPrev);
  next.addEventListener('click', onNext);
  list.addEventListener('scroll', update, { passive: true });
  let ro = null;
  if (typeof ResizeObserver === 'function') { ro = new ResizeObserver(update); ro.observe(list); }
  update();
  return () => {
    prev.removeEventListener('click', onPrev);
    next.removeEventListener('click', onNext);
    list.removeEventListener('scroll', update);
    if (ro) ro.disconnect();
  };
}

export function mount(el) {
  unmount();
  const hero = el.querySelector('.hero');
  if (hero) cleanups.push(wireHero(hero, heroSeries));
  el.querySelectorAll('.rail').forEach((s) => cleanups.push(wireRail(s)));
}

export function unmount() {
  cleanups.forEach((fn) => { try { fn(); } catch (e) { console.error(e); } });
  cleanups = [];
}
