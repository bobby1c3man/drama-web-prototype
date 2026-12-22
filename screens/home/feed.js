// Home layout "feed" (midnight on phones): a full-screen vertical feed, one series per screen with scroll snap, each previewing its first clip muted in a whole 9:16 frame; it also exports the shared preview-video controller and controls that home/billboard.js reuses.
import { h, icon, ensureStyle, prefersReducedMotion, formatViews } from '../../core/ui.js';
import { onFrame, level } from '../../core/motion.js';
import { maxBand } from './max-band.js';

const CSS = 'styles/screens/home-alt.css';
const BLOB_MAX = 3; // clips kept in memory: the one playing and its neighbours
const COVER = 0.55; // share of the screen an item must cover to become the one that plays
export const PREFETCH_AFTER = 3; // seconds a trailer plays before the next one is fetched

/* ---------- Pure helpers (exported for tests) ---------- */

const byViews = (a, b) => (Number(b.views) || 0) - (Number(a.views) || 0);

/** Feed order: the featured series in file order, then every other series by views. */
export function feedOrder(all) {
  const list = Array.isArray(all) ? all : [];
  return [...list.filter((s) => s.featured), ...list.filter((s) => !s.featured).sort(byViews)];
}

/** True once the scroller has reached the "All series" screen (tailTop: its offset in the scroller; 0 = not measured). */
export function endReached(scrollTop, tailTop) {
  return tailTop > 0 && scrollTop >= tailTop - 1;
}

/** The "Sound off" pill shows once a preview plays or has played; before that (reduced motion, blocked autoplay) only Play shows. */
export function soundShown(st) {
  return !!(st && (st.playing || st.started || st.soundOn));
}

/** A series' place on the way through the screen: 0 when it fills it, 1 a whole screen below, -1 a whole screen above. */
export function passage(top, scrollTop, height) {
  if (!(height > 0)) return 0;
  const p = Math.max(-1, Math.min(1, (top - scrollTop) / height));
  return Math.abs(p) < 0.002 ? 0 : p;
}

/** Fetch the next trailer only after this one has played a few seconds, so the first screen loads one clip. */
export function prefetchDue(currentTime, nextUrl) {
  return !!nextUrl && Number(currentTime) >= PREFETCH_AFTER;
}

/** The poster frame that sits next to each clip: same path, .webp. */
export function clipFrame(url) {
  return typeof url === 'string' && url ? url.replace(/\.mp4(\?.*)?$/i, '.webp') : null;
}

/** The Trending tag a cover carries in data-tag (a skin may show it): 'exclusive' from the series' tags, else from featured, as home/rows.js does. */
export function feedTag(s) {
  const tags = Array.isArray(s && s.tags) ? s.tags.map((t) => String(t).trim().toLowerCase()) : null;
  if (tags && tags.length) return tags.includes('exclusive') ? 'exclusive' : null;
  return s && s.featured ? 'exclusive' : null;
}

function episodesOf(ctx, s) {
  if (ctx && ctx.data && typeof ctx.data.totalEpisodes === 'function') return ctx.data.totalEpisodes(s);
  return (s.seasons || []).reduce((n, se) => n + (Number(se.episodes) || 0), 0);
}

/* ---------- Styles ---------- */

/** Link home-alt.css once and wait for it (at most 1.5 s), so a layout never paints unstyled. */
export function cssReady() {
  const link = ensureStyle(CSS);
  if (!link || link.sheet) return Promise.resolve();
  return new Promise((res) => {
    link.addEventListener('load', () => res(), { once: true });
    link.addEventListener('error', () => res(), { once: true });
    setTimeout(res, 1500);
  });
}

/* ---------- The session's sound choice, shared with the player when its module is there ---------- */

let soundApi = null;
/** Load the player's soundWanted/setSoundWanted; a missing player module only means home keeps its own choice. */
export async function loadSoundApi() {
  if (soundApi) return soundApi;
  try {
    const m = await import('../player/media.js');
    if (m && typeof m.soundWanted === 'function' && typeof m.setSoundWanted === 'function') soundApi = m;
  } catch (e) {
    console.warn('[home] player sound setting not available:', e.message);
  }
  return soundApi;
}

/* ---------- Preview: one <video> that moves to whichever host is showing, so only one clip plays at a time ---------- */

export class Preview {
  /** onChange({soundOn, playing}) runs whenever the sound or play state changes. */
  constructor({ onChange = () => {} } = {}) {
    this.onChange = onChange;
    this.userPaused = prefersReducedMotion(); // reduced motion: nothing moves until the visitor asks
    this.blocked = false; // the browser refused even a muted autoplay
    this.soundOn = !!(soundApi && soundApi.soundWanted());
    this.inView = true;
    this.host = null;
    this.url = null;
    this.nextUrl = null;
    this.dead = false;
    this.started = false; // a clip has played at least once
    this.blobs = new Map(); // url -> {promise, objectUrl}

    const v = document.createElement('video');
    v.className = 'ha-video';
    v.muted = true;
    v.defaultMuted = true;
    v.loop = true;
    v.preload = 'metadata';
    for (const a of ['muted', 'loop', 'playsinline', 'webkit-playsinline', 'disableremoteplayback', 'disablepictureinpicture']) v.setAttribute(a, '');
    v.setAttribute('aria-hidden', 'true');
    v.setAttribute('tabindex', '-1');
    this.video = v;

    this.off = [];
    const on = (el, type, fn) => { el.addEventListener(type, fn); this.off.push(() => el.removeEventListener(type, fn)); };
    on(v, 'playing', () => {
      v.classList.add('is-ready');
      this.started = true;
      this.emit();
    });
    on(v, 'timeupdate', () => { if (prefetchDue(v.currentTime, this.nextUrl)) this.prefetch(this.nextUrl); });
    on(v, 'pause', () => this.emit());
    on(v, 'error', () => v.classList.remove('is-ready'));
    on(document, 'visibilitychange', () => { if (document.hidden) v.pause(); else this.resume(); });
  }

  state() {
    return { soundOn: this.soundOn, playing: !this.userPaused && !this.blocked, started: this.started };
  }

  emit() {
    if (this.dead) return;
    try { this.onChange(this.state()); } catch (e) { console.error(e); }
  }

  /** Show the preview inside host for a clip url; next is the clip to fetch once this one plays. */
  show(host, url, { next = null } = {}) {
    if (this.dead) return;
    const v = this.video;
    if (host !== this.host) {
      v.pause();
      v.classList.remove('is-ready');
      if (this.host) this.host.classList.remove('is-live');
      this.host = host;
      if (host) { host.append(v); host.classList.add('is-live'); }
    }
    if (url !== this.url) {
      this.url = url;
      v.classList.remove('is-ready');
    }
    this.nextUrl = next;
    this.resume();
  }

  /** Stop playing without moving (the feed's last screen). */
  park() {
    this.url = null;
    this.video.pause();
  }

  setInView(on) {
    this.inView = !!on;
    if (this.inView) this.resume(); else this.video.pause();
  }

  async resume() {
    const v = this.video;
    const ok = () => !this.dead && this.host && this.url && !this.userPaused && this.inView && !document.hidden;
    if (!ok()) return;
    const want = this.url;
    if (v.dataset.clip !== want) {
      let src;
      try { src = await this.load(want); } catch { src = want; }
      if (!ok() || this.url !== want) return;
      if (v.dataset.clip !== want) {
        v.dataset.clip = want;
        v.classList.remove('is-ready');
        v.src = src;
      }
    }
    this.play();
  }

  /** play() with the session's sound choice; falls back to muted when the browser refuses sound. */
  play() {
    const v = this.video;
    v.muted = !this.soundOn;
    const p = v.play();
    if (!p || typeof p.catch !== 'function') return;
    p.then(() => { if (this.blocked) { this.blocked = false; this.emit(); } }).catch((e) => {
      if (this.dead || (e && e.name === 'AbortError')) return; // a newer load or pause won
      if (!v.muted) {
        // Sound was refused without a fresh press: keep watching muted and show "Sound off".
        this.soundOn = false;
        v.muted = true;
        v.play().catch(() => { this.blocked = true; this.emit(); });
      } else {
        this.blocked = true;
      }
      this.emit();
    });
  }

  /** Called inside the press, so phones allow sound. Turning sound on also starts a paused preview. */
  setSound(on) {
    const v = this.video;
    this.soundOn = !!on;
    v.muted = !this.soundOn;
    if (soundApi) soundApi.setSoundWanted(this.soundOn);
    if (this.soundOn && (this.userPaused || this.blocked)) { this.userPaused = false; this.blocked = false; }
    if (this.soundOn && v.paused && v.dataset.clip && v.dataset.clip === this.url) this.play();
    else if (this.soundOn) this.resume();
    this.emit();
  }

  /** The pause and play button. */
  togglePlay() {
    const v = this.video;
    if (this.userPaused || this.blocked) {
      this.userPaused = false;
      this.blocked = false;
      if (v.dataset.clip && v.dataset.clip === this.url) this.play(); // inside the press
      else this.resume();
    } else {
      this.userPaused = true;
      v.pause();
    }
    this.emit();
  }

  /** Fetch a clip whole and keep it as an object URL, so it plays on any static server (no range requests needed). */
  load(url) {
    const hit = this.blobs.get(url);
    if (hit) {
      this.blobs.delete(url);
      this.blobs.set(url, hit);
      return hit.promise;
    }
    const entry = { objectUrl: null, promise: null };
    entry.promise = fetch(url).then((r) => {
      if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
      return r.blob();
    }).then((b) => {
      if (this.dead || this.blobs.get(url) !== entry) return url; // dropped while loading
      entry.objectUrl = URL.createObjectURL(b);
      return entry.objectUrl;
    }).catch((e) => {
      if (this.blobs.get(url) === entry) this.blobs.delete(url);
      throw e;
    });
    this.blobs.set(url, entry);
    this.trim();
    return entry.promise;
  }

  prefetch(url) {
    if (url && !this.dead && !this.blobs.has(url)) this.load(url).catch(() => {});
  }

  trim() {
    for (const [u, e] of this.blobs) {
      if (this.blobs.size <= BLOB_MAX) break;
      if (u === this.url || u === this.video.dataset.clip) continue;
      if (e.objectUrl) URL.revokeObjectURL(e.objectUrl);
      this.blobs.delete(u);
    }
  }

  destroy() {
    if (this.dead) return;
    this.dead = true;
    const v = this.video;
    v.pause();
    v.removeAttribute('src');
    delete v.dataset.clip;
    try { v.load(); } catch { /* nothing to release */ }
    v.remove();
    this.off.forEach((fn) => fn());
    this.off = [];
    for (const e of this.blobs.values()) if (e.objectUrl) URL.revokeObjectURL(e.objectUrl);
    this.blobs.clear();
    this.host = null;
  }
}

/**
 * The "Sound off" pill and the pause button for a preview. getPreview() returns the live Preview (set in mount).
 * Returns {el, sync(state)}; sync runs on every Preview change.
 */
export function previewControls(getPreview, { className = '' } = {}) {
  const soundLabel = h('span', { class: 'ha-sound__label' }, 'Sound off');
  const soundHint = h('span', { class: 'vh' }, ', turn sound on');
  const sound = h('button', {
    class: 'ha-sound', type: 'button',
    onclick: () => { const p = getPreview(); if (p) p.setSound(!p.soundOn); },
  }, icon('mute'), icon('volume'), soundLabel, soundHint);
  const pause = h('button', {
    class: 'ha-pause', type: 'button', 'aria-label': 'Pause the preview',
    onclick: () => { const p = getPreview(); if (p) p.togglePlay(); },
  }, icon('pause'), icon('play'));
  const el = h('div', { class: ['ha-ctrls', className] }, sound, pause);

  function sync(st) {
    sound.hidden = !soundShown(st);
    sound.classList.toggle('is-on', st.soundOn);
    soundLabel.textContent = st.soundOn ? 'Sound on' : 'Sound off';
    soundHint.textContent = st.soundOn ? ', turn sound off' : ', turn sound on';
    pause.classList.toggle('is-paused', !st.playing);
    pause.setAttribute('aria-label', st.playing ? 'Pause the preview' : 'Play the preview');
  }
  sync({ soundOn: !!(soundApi && soundApi.soundWanted()), playing: !prefersReducedMotion(), started: false });
  return { el, sync };
}

/* ---------- The feed ---------- */

function buildItem(ctx, s, i, list) {
  const n = list.length;
  const id = encodeURIComponent(s.id);
  const clip = (s.clips || [])[0] || '';
  const frame = clipFrame(clip) || s.poster;
  const eager = i < 2;
  const next = list[i + 1];
  const titleId = `feed-title-${s.id}`;
  return h('article', {
    class: 'feed__item', tabindex: '-1',
    'aria-labelledby': titleId, 'aria-posinset': i + 1, 'aria-setsize': n,
    dataset: { index: i, clip, ...(feedTag(s) ? { tag: feedTag(s) } : {}) },
  },
  h('div', { class: 'feed__media', 'aria-hidden': 'true' },
    h('img', { class: 'feed__backdrop', src: frame, alt: '', width: 540, height: 960, loading: eager ? 'eager' : 'lazy', decoding: 'async' }),
    h('div', { class: 'feed__frame' },
      h('img', { class: 'feed__still', src: frame, alt: '', width: 540, height: 960, loading: eager ? 'eager' : 'lazy', decoding: 'async', fetchpriority: i === 0 ? 'high' : null }))),
  h('div', { class: 'feed__body' },
    h('div', { class: 'feed__info' },
      h('p', { class: 'feed__meta' }, `${episodesOf(ctx, s)} episodes`, h('span', { 'aria-hidden': 'true' }, ' \u00B7 '), h('span', { class: 'vh' }, ', '), `${formatViews(s.views)} views`),
      h('h2', { class: 'feed__title', id: titleId }, s.title),
      s.tagline ? h('p', { class: 'feed__tagline' }, s.tagline) : null,
      (s.genres || []).length ? h('ul', { class: 'feed__chips', 'aria-label': 'Genres' }, s.genres.slice(0, 3).map((g) => h('li', { class: 'chip' }, g))) : null),
    h('div', { class: 'feed__actions' },
      h('a', { class: 'btn btn--primary btn--l btn--block feed__watch', href: `#/watch/${id}/1` },
        icon('play'), 'Watch episode 1', h('span', { class: 'vh' }, `: ${s.title}`)),
      h('div', { class: 'feed__row' },
        h('a', { class: 'btn btn--tertiary btn--m feed__more', href: `#/series/${id}` },
          'Details', h('span', { class: 'vh' }, `: ${s.title}`)),
        h('button', {
          class: 'feed__next', type: 'button',
          'aria-label': next ? `Next series: ${next.title}` : 'All series',
          dataset: { go: String(i + 1) },
        }, icon('chevron-down'))))));
}

export default async function render(ctx, { header, footer, card }) {
  await Promise.all([cssReady(), loadSoundApi()]);
  const list = feedOrder(ctx.data.all());
  const ctrls = previewControls(() => live && live.preview, { className: 'feed__ctrls' });
  pendingSync = ctrls.sync;

  const tail = h('section', { class: 'feed__end', tabindex: '-1', 'aria-labelledby': 'feed-all-title' },
    h('h2', { class: 'feed__end-title', id: 'feed-all-title' }, 'All series'),
    h('ul', { class: 'feed__grid' }, list.map((s) => h('li', null, card(ctx, s, { size: 's' })))),
    maxBand(ctx));

  const items = list.map((s, i) => buildItem(ctx, s, i, list));
  // The controls start in the first series' bottom row; mount moves them with the series on screen.
  const row = items[0] && items[0].querySelector('.feed__row');
  if (row) row.insertBefore(ctrls.el, row.querySelector('.feed__next'));

  return h('div', { class: 'home-feed' },
    header(ctx, { transparent: true }),
    row ? null : ctrls.el,
    h('div', { class: 'feed__scroller' },
      h('main', { class: 'feed__main' },
        h('h1', { class: 'vh' }, 'Drama: short series to watch now'),
        h('div', { class: 'feed', role: 'feed', 'aria-label': 'Series previews' }, items),
        tail),
      footer(ctx)));
}

/* ---------- Mount: one playing preview, snap-aware keys, focus follows the screen ---------- */

let live = null; // {preview, cleanups}
let pendingSync = null;
let lastIndex = 0; // where the visitor was, restored when they come back to home

export function mount(root) {
  unmount();
  const scroller = root.querySelector('.feed__scroller');
  const items = [...root.querySelectorAll('.feed__item')];
  const tail = root.querySelector('.feed__end');
  const ctrlsEl = root.querySelector('.feed__ctrls');
  if (!scroller || !items.length) return;

  const sync = pendingSync || (() => {});
  const preview = new Preview({ onChange: sync });
  const cleanups = [() => preview.destroy()];
  live = { preview, cleanups };
  const listen = (el, type, fn, opts) => { el.addEventListener(type, fn, opts); cleanups.push(() => el.removeEventListener(type, fn, opts)); };
  const END = items.length;
  let active = -1;

  const hdr = root.querySelector('.chrome-header');

  function activate(i) {
    if (i === active) return;
    active = i;
    items.forEach((el, k) => el.classList.toggle('is-active', k === i));
    const onEnd = i >= END;
    ctrlsEl.classList.toggle('is-off', onEnd);
    ctrlsEl.inert = onEnd;
    // The Sound and pause controls sit in the showing series' bottom row, clear of the frame and its title art.
    const row = !onEnd && items[i].querySelector('.feed__row');
    const nextBtn = row && row.querySelector('.feed__next');
    if (row && ctrlsEl.parentNode !== row) {
      const keep = ctrlsEl.contains(document.activeElement) ? document.activeElement : null;
      row.insertBefore(ctrlsEl, nextBtn);
      if (keep) keep.focus({ preventScroll: true });
    }
    // The feed scrolls inside its own box, so the see-through header never sees a window scroll: it turns solid
    // on the "All series" screen, where the logo and Sign in would sit over the poster grid. (A frame later than
    // the header's own first check, which would undo it.)
    if (hdr) requestAnimationFrame(() => hdr.classList.toggle('is-scrolled', onEnd));
    if (onEnd) { preview.park(); lastIndex = END; return; }
    lastIndex = i;
    const el = items[i];
    // Load the neighbours' still frames now (lazy images in a scroller can wait too long).
    for (const k of [i - 1, i + 1]) {
      const img = items[k] && items[k].querySelectorAll('img[loading="lazy"]');
      if (img) img.forEach((x) => { x.loading = 'eager'; });
    }
    const next = items[i + 1] ? items[i + 1].dataset.clip : null;
    preview.show(el.querySelector('.feed__frame'), el.dataset.clip || null, { next });
  }

  /** Bring series i (or the last screen) to the screen. focus: 'always' (keys, the next button) or 'inside' (only when focus is already in the feed). */
  function go(i, { focus = 'always' } = {}) {
    const k = Math.max(0, Math.min(END, i));
    const el = k >= END ? tail : items[k];
    if (!el) return;
    // One step glides; a jump (Home, End) lands at once.
    const glide = Math.abs(k - Math.max(0, active)) <= 1 && !prefersReducedMotion();
    el.scrollIntoView({ block: 'start', behavior: glide ? 'smooth' : 'auto' });
    const f = document.activeElement;
    const inside = f && f !== document.body && root.contains(f);
    if (inside || (focus === 'always' && (!f || f === document.body))) el.focus({ preventScroll: true });
    activate(k);
  }

  // Which screen is showing: the one that covers most of the scroller (the tail is taller than a screen).
  const cover = new Map();
  if (typeof IntersectionObserver === 'function') {
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        const rootH = (e.rootBounds && e.rootBounds.height) || scroller.clientHeight || 1;
        cover.set(e.target, e.isIntersecting ? e.intersectionRect.height / rootH : 0);
      }
      let best = null;
      let bestC = 0;
      for (const [el, c] of cover) if (c > bestC) { best = el; bestC = c; }
      if (best && bestC >= COVER) activate(best === tail ? END : items.indexOf(best));
    }, { root: scroller, threshold: [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1] });
    items.forEach((el) => io.observe(el));
    if (tail) io.observe(tail);
    cleanups.push(() => io.disconnect());
  }

  // Keys: Arrow and Page keys move one series; Home and End jump; inside the last screen they scroll it.
  listen(document, 'keydown', (e) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    if (document.documentElement.classList.contains('has-sheet')) return;
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    if (t && t.closest && t.closest('.proto-pill, .sheet-root')) return;
    const dir = { ArrowDown: 1, PageDown: 1, ArrowUp: -1, PageUp: -1 }[e.key];
    if (e.key === 'Home') { e.preventDefault(); go(0); return; }
    if (e.key === 'End') { e.preventDefault(); go(END); return; }
    if (!dir) return;
    e.preventDefault();
    if (active >= END) {
      const atTop = tail.getBoundingClientRect().top - scroller.getBoundingClientRect().top >= -4;
      if (dir < 0 && atTop) go(END - 1);
      else scroller.scrollBy({ top: dir * (e.key.startsWith('Page') ? scroller.clientHeight * 0.85 : 64), behavior: 'auto' });
      return;
    }
    go((active < 0 ? 0 : active) + dir);
  });

  // Tab into a series' controls brings that series to the screen.
  listen(scroller, 'focusin', (e) => {
    const art = e.target.closest && e.target.closest('.feed__item');
    if (!art) return;
    const i = items.indexOf(art);
    if (i !== active) { art.scrollIntoView({ block: 'start' }); activate(i); }
  });

  // Wheel and trackpad: one flick moves one series (a single wheel step would otherwise snap back to the same one);
  // the flick's trailing inertia is absorbed. On the last screen the wheel scrolls it as a page. Over the fixed
  // header and controls (outside the scroller) the wheel still moves the feed.
  let acc = 0;
  let lastWheel = 0;
  let lockedAt = -1;
  let lockDir = 0;
  let lastMag = 0;
  listen(root, 'wheel', (e) => {
    if (e.ctrlKey) return; // pinch zoom
    if (active >= END) {
      const atTop = tail.getBoundingClientRect().top - scroller.getBoundingClientRect().top >= -4;
      if (!(e.deltaY < 0 && atTop)) {
        if (!scroller.contains(e.target)) { e.preventDefault(); scroller.scrollBy({ top: e.deltaY, behavior: 'auto' }); }
        return;
      }
    }
    e.preventDefault();
    const now = performance.now();
    const gap = now - lastWheel;
    const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    const mag = Math.abs(delta);
    lastWheel = now;
    // Still the same flick: no pause, same direction, no fresh push (a sharp rise), and under 2 s.
    const fresh = mag > 24 && mag > lastMag * 1.6;
    lastMag = mag;
    if (lockedAt >= 0 && gap < 160 && Math.sign(delta) === lockDir && !fresh && now - lockedAt < 2000) return;
    lockedAt = -1;
    if (gap > 160) acc = 0;
    acc += delta;
    if (Math.abs(acc) >= 24) {
      lockDir = Math.sign(acc);
      go(Math.max(0, active) + lockDir, { focus: 'inside' });
      acc = 0;
      lockedAt = now;
    }
  }, { passive: false });

  listen(scroller, 'click', (e) => {
    const b = e.target.closest && e.target.closest('.feed__next');
    if (b) go(Number(b.dataset.go));
  });

  // A jump straight to the foot (scrollTo, a scrollbar drag) can leave the tail under the coverage the observer
  // needs, so reaching the tail's top always counts as the last screen.
  listen(scroller, 'scroll', () => {
    if (active < END && endReached(scroller.scrollTop, tail.offsetTop - items[0].offsetTop)) activate(END);
  }, { passive: true });

  // Moving between series: the picture, the haze behind it, and the words travel at their own speeds, like planes at different distances (home-alt.css reads --go).
  const placed = new Array(items.length).fill(null);
  cleanups.push(onFrame(() => {
    const full = level() === 'full';
    const H = scroller.clientHeight || 1;
    const top = scroller.scrollTop;
    const near = Math.round(top / H);
    for (let i = Math.max(0, near - 1); i <= Math.min(items.length - 1, near + 1); i += 1) {
      const p = full ? passage(i * H, top, H).toFixed(3) : '0';
      if (placed[i] === p) continue;
      placed[i] = p;
      items[i].style.setProperty('--go', p);
    }
  }));

  // Back on home: return to the series the visitor left from.
  if (lastIndex > 0) {
    const el = lastIndex >= END ? tail : items[lastIndex];
    if (el) scroller.scrollTop = el.offsetTop - items[0].offsetTop;
  }
  activate(Math.min(lastIndex, END));
}

export function unmount() {
  if (!live) return;
  live.cleanups.forEach((fn) => { try { fn(); } catch (e) { console.error(e); } });
  live = null;
}
