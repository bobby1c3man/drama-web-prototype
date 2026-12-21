// Pure helpers for the player and the episode grid (no DOM): the live-player keeper, layout choice, clip paths, clock text (shown and spoken), episode length, resume, what follows an episode, input mapping (swipes, taps, keys, the wheel, and grid arrows), seasons, cell flags and labels, likes, progress, watched episodes, seeking, the welcome and paywall guards, and links.

export const DEFAULT_LAYOUT = Object.freeze({ home: 'rows', phonePlayer: 'immersive', deskPlayer: 'split', lockMark: 'max', appAtLock: false });
const PHONE_MODES = ['immersive', 'page'];
const DESK_MODES = ['split', 'column'];

/** ctx.layout, or the wave 1 defaults until core-ext builds it (missing keys take the defaults). */
export function layoutOf(ctx) {
  const c = ctx || {};
  return { ...DEFAULT_LAYOUT, home: c.homeLayout || DEFAULT_LAYOUT.home, ...(c.layout || {}) };
}

/** 'immersive' | 'page' on phones, 'split' | 'column' from 768 px. */
export function playerMode(layout, desktop) {
  const L = layout || DEFAULT_LAYOUT;
  if (desktop) return DESK_MODES.includes(L.deskPlayer) ? L.deskPlayer : 'split';
  return PHONE_MODES.includes(L.phonePlayer) ? L.phonePlayer : 'immersive';
}

/** Episode n plays clips[(n - 1) % clips.length]; null when the series has no clips. */
export function clipFor(series, ep) {
  const clips = series && Array.isArray(series.clips) ? series.clips : [];
  if (!clips.length) return null;
  const n = clips.length;
  const i = (((Number(ep) || 1) - 1) % n + n) % n;
  return clips[i];
}

/** The still for an episode: the clip's poster frame (same path, .webp), else the series poster. */
export function posterFrameFor(series, ep) {
  const clip = clipFor(series, ep);
  if (clip) return clip.replace(/\.mp4$/i, '.webp');
  return (series && series.poster) || null;
}

/** Seconds as "mm:ss" (the Figma's "00:10"); "h:mm:ss" from an hour; anything invalid is "00:00". */
export function formatClock(sec) {
  const s = Number(sec);
  if (!Number.isFinite(s) || s <= 0) return '00:00';
  const total = Math.floor(s);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const r = total % 60;
  const pad = (x) => String(x).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(r)}` : `${pad(m)}:${pad(r)}`;
}

/** How long an episode runs: the clip, or the demo length when set (never past the clip); null while unknown. */
export function episodeLength(clipDuration, demoSeconds) {
  const d = Number.isFinite(clipDuration) && clipDuration > 0 ? clipDuration : null;
  const demo = Number(demoSeconds) > 0 ? Number(demoSeconds) : null;
  if (demo && d) return Math.min(demo, d);
  return demo || d;
}

/** What follows an episode: {kind: 'next', ep}, {kind: 'lock', ep} when the next one is locked, or {kind: 'end', ep: null}. */
export function afterEpisode(data, series, ep, state) {
  const next = data.nextEpisode(series, Number(ep));
  if (next == null) return { kind: 'end', ep: null };
  if (data.isLocked(series, next, state)) return { kind: 'lock', ep: next };
  return { kind: 'next', ep: next };
}

/** A vertical swipe: up (dy < 0) is the next episode, down the previous; null for short, slow, or sideways moves. */
export function classifySwipe({ dx = 0, dy = 0, dt = 0 } = {}) {
  const ady = Math.abs(dy);
  const adx = Math.abs(dx);
  if (ady < 24 || ady < adx * 1.5) return null;
  const v = ady / Math.max(dt, 1);
  if (ady >= 64 || v >= 0.45) return dy < 0 ? 'next' : 'prev';
  return null;
}

/** A single press: short and nearly still. */
export function isTap({ dx = 0, dy = 0, dt = 0 } = {}) {
  return Math.hypot(dx, dy) < 10 && dt < 350;
}

/** Keyboard: Space or K toggles play, M mutes, the up and down arrows change the episode, and the left and right arrows seek. */
export function keyAction({ key, code, ctrlKey, metaKey, altKey } = {}) {
  if (ctrlKey || metaKey || altKey) return null;
  if (key === ' ' || key === 'Spacebar' || code === 'Space' || key === 'k' || key === 'K') return 'toggle';
  if (key === 'm' || key === 'M') return 'mute';
  if (key === 'ArrowDown') return 'next';
  if (key === 'ArrowUp') return 'prev';
  if (key === 'ArrowLeft') return 'back';
  if (key === 'ArrowRight') return 'forward';
  return null;
}

/** One episode per wheel gesture: add up deltaY; fire once past the threshold; fire again only after a pause. */
export function wheelStep(st, deltaY, now, { threshold = 60, pause = 220 } = {}) {
  const s = st ? { ...st } : { acc: 0, last: -Infinity, armed: true };
  if (now - s.last > pause) { s.armed = true; s.acc = 0; }
  s.last = now;
  if (!s.armed) return { st: s, action: null };
  s.acc += Number(deltaY) || 0;
  if (Math.abs(s.acc) >= threshold) {
    const action = s.acc > 0 ? 'next' : 'prev';
    s.armed = false;
    s.acc = 0;
    return { st: s, action };
  }
  return { st: s, action: null };
}

function countOf(season) {
  const e = season && season.episodes;
  if (Array.isArray(e)) return e.length;
  return Number(e) || 0;
}

/** Seasons with global episode numbers: [{n, start, end, count}]. */
export function seasonRanges(series) {
  const out = [];
  let start = 1;
  for (const se of (series && Array.isArray(series.seasons) ? series.seasons : [])) {
    const count = countOf(se);
    if (!count) continue;
    out.push({ n: Number(se.n) || out.length + 1, start, end: start + count - 1, count });
    start += count;
  }
  return out;
}

/** The season holding a global episode number, or null. */
export function seasonOf(series, ep) {
  const n = Number(ep);
  const hit = seasonRanges(series).find((r) => n >= r.start && n <= r.end);
  return hit ? hit.n : null;
}

/** Seasons open when the accordion first draws: the first one and the current episode's. */
export function initialOpenSeasons(series, currentEp) {
  const ranges = seasonRanges(series);
  const open = [];
  if (ranges.length) open.push(ranges[0].n);
  const cur = currentEp == null ? null : seasonOf(series, currentEp);
  if (cur != null && !open.includes(cur)) open.push(cur);
  return open;
}

/** A cell's flags: the current episode shows the eyes glyph (not "watched"); a lock stays visible on any cell. */
export function cellFlags(ep, { currentEp = null, watched = [], locked = false } = {}) {
  const set = watched instanceof Set ? watched : new Set((watched || []).map(Number));
  const current = currentEp != null && Number(ep) === Number(currentEp);
  return { current, watched: !current && set.has(Number(ep)), locked: !!locked };
}

/**
 * What the player shows after purchase: the app banner (phones), the floating QR card or its folded pill (desktop), and
 * whether to send qr_view now. held: the welcome sheet is open (it carries its own QR), so nothing shows behind it yet.
 */
export function afterPurchaseUi({ entitled = false, held = false, bannerOff = false, qrFolded = false, qrSeen = false } = {}) {
  const on = !!entitled && !held;
  return { banner: on && !bannerOff, card: on && !qrFolded, pill: on && !!qrFolded, qrView: on && !qrFolded && !qrSeen };
}

/** The like count shown under the heart: series.likes when the data has it (a number or a numeric string), else a fixed share of views (set by us, never real). */
export function likeCount(series) {
  const raw = series ? series.likes : null;
  if (raw != null && raw !== '' && Number.isFinite(Number(raw))) return Number(raw);
  return Math.round((Number(series && series.views) || 0) / 40);
}

/** state.progress with this series at {ep, t, pos} (pos in seconds, one decimal). */
export function withProgress(progress, seriesId, ep, pos, now) {
  const p = Number.isFinite(pos) && pos > 0 ? Math.round(pos * 10) / 10 : 0;
  return { ...(progress || {}), [seriesId]: { ep: Number(ep), t: now, pos: p } };
}

/** state.watched with ep added for this series (sorted, no duplicates). */
export function withWatched(watched, seriesId, ep) {
  const w = watched || {};
  const list = new Set((w[seriesId] || []).map(Number));
  list.add(Number(ep));
  return { ...w, [seriesId]: [...list].sort((a, b) => a - b) };
}

/** current + delta, kept between 0 and the episode length (no upper bound while the length is unknown). */
export function seekTarget(current, delta, length) {
  const t = (Number(current) || 0) + (Number(delta) || 0);
  const max = Number.isFinite(length) && length > 0 ? length : Infinity;
  return Math.min(Math.max(t, 0), max);
}

/** Where a pointer sits along a bar, 0 to 1. */
export function ratioFromPointer(clientX, left, width) {
  if (!(width > 0)) return 0;
  return Math.min(Math.max((clientX - left) / width, 0), 1);
}

/** What a built player depends on; a change means a rebuild, anything else reuses the live one. */
export function signature({ seriesId, mode, lockMark, appAtLock, variant }) {
  return JSON.stringify([seriesId, mode, lockMark, !!appAtLock, variant]);
}

export function epPath(seriesId, ep) {
  return `/watch/${encodeURIComponent(seriesId)}/${Number(ep)}`;
}

/** The public link to an episode: this page without the prototype's query, plus the episode's hash. */
export function shareLink(href, seriesId, ep) {
  const u = new URL(href);
  u.search = '';
  u.hash = '#' + epPath(seriesId, ep);
  return u.toString();
}

export function isPlayerHash(hash) {
  return /^#?\/watch\/[^/?#]+\/\d+/.test(String(hash || ''));
}

/** Where to start an episode on open: the saved position of this same episode, unless it is under a second in or within a second of the end. */
export function resumePoint(progress, seriesId, ep, length) {
  const p = progress && progress[seriesId];
  if (!p || Number(p.ep) !== Number(ep)) return 0;
  const pos = Number(p.pos);
  if (!Number.isFinite(pos) || pos < 1) return 0;
  const len = Number(length);
  if (Number.isFinite(len) && len > 0 && pos >= len - 1) return 0;
  return pos;
}

/** Seconds in words for screen readers: "1 second", "1 minute 5 seconds". */
export function spokenClock(sec) {
  const s = Number(sec);
  const total = Number.isFinite(s) && s > 0 ? Math.floor(s) : 0;
  const m = Math.floor(total / 60);
  const r = total % 60;
  const unit = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  if (!m) return unit(r, 'second');
  return r ? `${unit(m, 'minute')} ${unit(r, 'second')}` : unit(m, 'minute');
}

/** The scrubber's aria-valuetext: "1 second of 12 seconds" (the position only while the length is unknown). */
export function scrubValueText(now, length) {
  const len = Number(length);
  return Number.isFinite(len) && len > 0 ? `${spokenClock(now)} of ${spokenClock(len)}` : spokenClock(now);
}

const ABBREV = /\b(?:Dr|Mr|Mrs|Ms|St|Jr|Sr)$/;
/** The synopsis up to the end of its first sentence ({first, rest}: rest is true when more follows), so a short view never ends mid-sentence. */
export function firstSentence(text) {
  const t = String(text == null ? '' : text).trim();
  const re = /[.!?](?=\s+["\u201C]?[A-Z])/g;
  let m;
  while ((m = re.exec(t))) {
    if (m[0] === '.' && ABBREV.test(t.slice(0, m.index))) continue;
    return { first: t.slice(0, m.index + 1), rest: true };
  }
  return { first: t, rest: false };
}

/** The app hand-off link for a placement, carrying the series and episode (the deep-link contract). */
export function appLink(placement, seriesId, ep) {
  return `#/app?from=${encodeURIComponent(placement)}&series=${encodeURIComponent(seriesId)}&ep=${Number(ep)}`;
}

/** A cell's spoken label from its flags; a locked current episode is "you are here", since it is not playing. */
export function cellLabelText(ep, f = {}) {
  const parts = [`Episode ${ep}`];
  if (f.current && f.locked) return `Episode ${ep}, part of MAX, you are here`;
  if (f.current) parts.push('playing now');
  else if (f.watched) parts.push('watched');
  if (f.locked) parts.push('part of MAX');
  return parts.join(', ');
}

/** What ?welcome=1 does: 'open' the welcome sheet for a member, 'strip' the flag for anyone else, or null without it. */
export function welcomeAction(query, entitlement) {
  if (!query || query.welcome !== '1') return null;
  return entitlement && entitlement.planId ? 'open' : 'strip';
}

/** Whether a paywall asked for at askedEp should still open: the player is alive, on that episode, and (for the lock) still at the gate. */
export function paywallStillWanted({ destroyed = false, gated = false, ep, askedEp, reason = 'locked' } = {}) {
  if (destroyed || Number(ep) !== Number(askedEp)) return false;
  return reason === 'locked' ? !!gated : true;
}

/** The pinned line in the episodes sheet: how many episodes MAX unlocks (null when none are locked). */
export function lockedCountText(total, free) {
  const n = Math.max(0, (Number(total) || 0) - (Number(free) || 0));
  if (!n) return null;
  return `${n} episode${n === 1 ? '' : 's'} with MAX`;
}

/** Arrow keys in a grid of cells: the next index, the same index at an edge, or null for other keys. */
export function gridMove(index, key, { count, cols = 1 } = {}) {
  const last = Math.max(0, (Number(count) || 0) - 1);
  const c = Math.max(1, Number(cols) || 1);
  const i = Number(index) || 0;
  const down = c === 1 ? 1 : c;
  switch (key) {
    case 'ArrowRight': return Math.min(i + 1, last);
    case 'ArrowLeft': return Math.max(i - 1, 0);
    case 'ArrowDown': return i + down <= last ? i + down : i;
    case 'ArrowUp': return i - down >= 0 ? i - down : i;
    case 'Home': return 0;
    case 'End': return last;
    default: return null;
  }
}

/** The link a share would carry on the live site (the prototype's own address cannot open an episode for someone else). */
export function publicLink(seriesId, ep) {
  return `https://drama.com${epPath(seriesId, ep)}`;
}

/**
 * Keeps the live player across the router's unmount-then-render gap: release() marks it for teardown on the next task
 * (not a microtask, so a render that starts after a lazy screen's await can still claim it), and the next player render
 * claims it back first; a render for another screen never claims it, so the teardown runs.
 */
export function createKeeper({ dispose, later = (fn) => setTimeout(fn, 0) } = {}) {
  let live = null;
  let marked = null;
  const api = {
    get: () => live,
    set(view) { live = view; },
    claim() { marked = null; return live; },
    release() {
      const v = live;
      if (!v || marked === v) return;
      marked = v;
      later(() => { if (marked === v) api.drop(v); });
    },
    drop(view) {
      if (marked === view) marked = null;
      if (live === view) live = null;
      if (view) dispose(view);
    },
  };
  return api;
}
