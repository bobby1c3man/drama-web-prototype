// Home layout "billboard" (marquee, phones and desktop): a muted trailer of the first featured series in a whole 9:16 frame on its blurred backdrop, with one "Watch episode 1", a numbered Top 10 row under the popular Trending tag, the rows from home/rows.js without their hero, and the MAX band.
import { h, icon, formatViews } from '../../core/ui.js';
import { trendTag } from '../chrome.js';
import { Preview, previewControls, cssReady, clipFrame, loadSoundApi } from './feed.js';
import { livingPoster } from '../living-poster.js';
import { onFrame, pointer, level } from '../../core/motion.js';
import { maxBand } from './max-band.js';

/* ---------- Pure helpers (exported for tests) ---------- */

const byViews = (a, b) => (Number(b.views) || 0) - (Number(a.views) || 0);

/** The series the billboard plays: the first featured one, else the first one. */
export function leadSeries(all) {
  const list = Array.isArray(all) ? all : [];
  return list.find((s) => s.featured) || list[0] || null;
}

/** The Top 10 by views, most viewed first. */
export function topTen(all, n = 10) {
  return (Array.isArray(all) ? [...all] : []).sort(byViews).slice(0, n);
}

/* ---------- Parts ---------- */

function episodesOf(ctx, s) {
  if (ctx && ctx.data && typeof ctx.data.totalEpisodes === 'function') return ctx.data.totalEpisodes(s);
  return (s.seasons || []).reduce((n, se) => n + (Number(se.episodes) || 0), 0);
}

function buildHero(ctx, s, ctrls) {
  const id = encodeURIComponent(s.id);
  const clip = (s.clips || [])[0] || '';
  const frame = clipFrame(clip) || s.poster;
  return h('section', { class: 'bb-hero', 'aria-labelledby': 'bb-title', dataset: { clip } },
    h('div', { class: 'bb-hero__stage', 'aria-hidden': 'true' },
      h('img', { class: 'bb-hero__backdrop', src: frame, alt: '', width: 540, height: 960, decoding: 'async' }),
      h('div', { class: 'bb-hero__frame' },
        h('img', { class: 'bb-hero__still', src: frame, alt: '', width: 540, height: 960, decoding: 'async', fetchpriority: 'high' }))),
    h('div', { class: 'bb-hero__body' },
      // the controls come first: on phones they sit just above the panel, clear of the trailer's title art
      ctrls.el,
      h('div', { class: 'bb-hero__panel' },
        trendTag('exclusive', { as: 'p' }),
        h('h2', { class: 'bb-hero__title', id: 'bb-title' }, s.title),
        s.tagline ? h('p', { class: 'bb-hero__tagline' }, s.tagline) : null,
        h('p', { class: 'bb-hero__meta' }, `${episodesOf(ctx, s)} episodes`, h('span', { 'aria-hidden': 'true' }, ' \u00B7 '), h('span', { class: 'vh' }, ', '), `${formatViews(s.views)} views`),
        h('div', { class: 'bb-hero__actions' },
          h('a', { class: 'btn btn--primary btn--l bb-hero__watch', href: `#/watch/${id}/1` },
            icon('play'), 'Watch episode 1', h('span', { class: 'vh' }, `: ${s.title}`)),
          h('a', { class: 'btn btn--tertiary btn--l bb-hero__more', href: `#/series/${id}` },
            'Details', h('span', { class: 'vh' }, ` about ${s.title}`))))));
}

/** The Top 10 row, built on the rails' markup so home/rows.js can wire its arrows: big outlined numerals beside the cards. */
function buildTop(ctx, card, top, { arrows }) {
  const headId = 'rail-top10';
  const nav = (dir) => h('button', {
    class: ['btn', 'btn--tertiary', 'btn--m', 'btn--icon', 'rail__nav', `rail__nav--${dir}`],
    type: 'button',
    'aria-label': dir === 'prev' ? 'Show earlier titles' : 'Show more titles',
    'aria-controls': `${headId}-list`,
  }, icon('chevron-right'));
  return h('section', { class: 'rail bb-top', 'aria-labelledby': headId },
    h('div', { class: 'rail__head' },
      h('h2', { class: 'rail__title bb-top__title', id: headId }, trendTag('popular', { label: 'Top 10' })),
      arrows ? h('div', { class: 'rail__navs' }, nav('prev'), nav('next')) : null),
    h('ol', { class: 'rail__list bb-top__list', id: `${headId}-list` },
      top.map((s, i) => h('li', { class: ['rail__item', 'bb-top__item', i >= 9 && 'bb-top__item--two'] },
        h('span', { class: 'bb-top__num', 'aria-hidden': 'true' }, String(i + 1)),
        card(ctx, s, { size: 'm' })))));
}

/** Plain genre rails with the rails' markup, used only when home/rows.js cannot load. */
function simpleRails(ctx, card) {
  return ctx.data.rows()
    .filter((r) => r.id !== 'featured' && r.items.length >= 3)
    .map((r) => h('section', { class: 'rail', 'aria-labelledby': `rail-${r.id}` },
      h('div', { class: 'rail__head' }, h('h2', { class: 'rail__title', id: `rail-${r.id}` }, trendTag('category', { label: r.title }))),
      h('ul', { class: 'rail__list' }, r.items.map((s) => h('li', { class: 'rail__item' }, card(ctx, s, { size: 'm' }))))));
}

let rowsMod = null;

/** The rows from home/rows.js without its hero (or plain rails), with the Top 10 first and the duplicate popular row left out. */
async function buildRows(ctx, card, top) {
  rowsMod = null;
  try {
    const mod = await import('./rows.js');
    if (mod && typeof mod.default === 'function') {
      const el = await mod.default(ctx, { header: () => null, footer: () => null, card });
      const rails = el && el.querySelector('.home-rows__rails');
      if (rails) {
        const dup = rails.querySelector('[aria-labelledby="rail-popular"]');
        if (dup) dup.remove();
        rails.prepend(buildTop(ctx, card, top, { arrows: true }));
        rowsMod = mod;
        return h('div', { class: 'home-rows bb-rows' }, rails, maxBand(ctx), el.querySelector('.home-rows__all'));
      }
    }
  } catch (e) {
    console.warn('[billboard] home/rows.js not used; showing plain rows:', e.message);
  }
  return h('div', { class: 'home-rows bb-rows' },
    h('div', { class: 'home-rows__rails' }, buildTop(ctx, card, top, { arrows: false }), simpleRails(ctx, card)),
    maxBand(ctx));
}

/* ---------- Render and mount ---------- */

let preview = null;
let io = null;
let pendingSync = null;

export default async function render(ctx, { header, footer, card }) {
  await Promise.all([cssReady(), loadSoundApi()]);
  const all = ctx.data.all();
  const lead = leadSeries(all);
  const ctrls = previewControls(() => preview, { className: 'bb-hero__ctrls' });
  pendingSync = ctrls.sync;
  const rows = await buildRows(ctx, card, topTen(all));

  return h('div', { class: 'home-billboard' },
    header(ctx, { transparent: true }),
    h('main', { class: 'bb__main' },
      h('h1', { class: 'vh' }, 'Drama: short series to watch now'),
      lead ? buildHero(ctx, lead, ctrls) : null,
      rows),
    footer(ctx));
}

/** Run fn once the still has painted and the page has loaded, at idle: the trailer never competes with the first paint. */
function afterFirstPaint(still, fn) {
  let off = false;
  const idle = () => {
    if (off) return;
    if (typeof requestIdleCallback === 'function') requestIdleCallback(() => { if (!off) fn(); }, { timeout: 1200 });
    else setTimeout(() => { if (!off) fn(); }, 200);
  };
  const loaded = () => {
    if (document.readyState === 'complete') idle();
    else window.addEventListener('load', idle, { once: true });
  };
  if (!still || still.complete) loaded();
  else {
    still.addEventListener('load', loaded, { once: true });
    still.addEventListener('error', loaded, { once: true });
  }
  return () => { off = true; window.removeEventListener('load', idle); };
}

let cancelStart = null;
let scene = null;     // the living backdrop behind the trailer (desktop)
let stopDrift = null; // the trailer's own drift against it

/** The billboard in depth: on desktop the story's own weather and light move behind the trailer, and the trailer drifts against them with the pointer; on phones it drifts with the scroll. */
function wakeStage(hero, ctx) {
  const lead = ctx && ctx.data ? leadSeries(ctx.data.all()) : null;
  const stage = hero.querySelector('.bb-hero__stage');
  const frame = hero.querySelector('.bb-hero__frame');
  if (!lead || !stage || !frame) return;
  const desk = window.innerWidth >= 768;
  if (desk) {
    scene = livingPoster(ctx, lead, { mode: 'backdrop', still: false, className: 'bb-hero__living' });
    stage.insertBefore(scene, frame);
  }
  stopDrift = onFrame(() => {
    if (level() !== 'full' || pointer.scroll > 1.2) { if (frame.style.translate) frame.style.translate = ''; return; }
    const x = pointer.source === 'mouse' ? pointer.x * -9 : 0;
    const y = pointer.source === 'mouse' ? pointer.y * -6 : 0;
    frame.style.translate = `${x.toFixed(1)}px ${(y + pointer.scroll * (desk ? 40 : 90)).toFixed(1)}px`;
  });
}

export function mount(root, ctx) {
  unmount();
  const hero = root.querySelector('.bb-hero');
  if (hero && hero.dataset.clip) {
    const p = new Preview({ onChange: pendingSync || (() => {}) });
    preview = p;
    cancelStart = afterFirstPaint(hero.querySelector('.bb-hero__still'), () => {
      if (preview === p) p.show(hero.querySelector('.bb-hero__frame'), hero.dataset.clip);
    });
    if (typeof IntersectionObserver === 'function') {
      // Off screen, the trailer pauses; back on screen, it carries on.
      io = new IntersectionObserver(([e]) => { if (preview) preview.setInView(e.isIntersecting && e.intersectionRatio >= 0.2); }, { threshold: [0, 0.2, 0.5] });
      io.observe(hero);
    }
  }
  if (hero) wakeStage(hero, ctx);
  const rows = root.querySelector('.bb-rows');
  if (rowsMod && typeof rowsMod.mount === 'function' && rows) {
    try { rowsMod.mount(rows, ctx); } catch (e) { console.error('[billboard] rows mount failed', e); }
  }
}

export function unmount() {
  if (scene) { scene.destroy(); scene.remove(); scene = null; }
  if (stopDrift) { stopDrift(); stopDrift = null; }
  if (cancelStart) { cancelStart(); cancelStart = null; }
  if (io) { io.disconnect(); io = null; }
  if (preview) { preview.destroy(); preview = null; }
  if (rowsMod && typeof rowsMod.unmount === 'function') {
    try { rowsMod.unmount(); } catch (e) { console.error(e); }
  }
}
