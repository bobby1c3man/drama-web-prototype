// Living posters: a poster that shows at once as a still, then wakes into a layered scene with its own weather, light, and depth that follows the pointer, the tilt, or the scroll; a change of series plays as a camera cut. Rests as a still under calm or reduced motion, without WebGL2, or when two others are awake.
import { ensureStyle } from '../core/ui.js';
import { onFrame, pointer, level } from '../core/motion.js';
import { createPainter } from './living-gl.js';
import { FOCAL } from './living-focal.js';

const CSS = 'styles/screens/living-poster.css';
const PW = 405, PH = 636; // the poster's own units
const MARGIN = 0.026;     // of the poster kept outside the picture on each side, so a moving plane never shows its end
const CUT_MS = 1150;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (t) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };

/** Each look's voice: how far the planes move, how fast the camera drifts, and the grade over the whole picture. */
export const LOOKS = {
  velvet: { depth: 1, drift: 1, tint: null, light: 1 },
  premiere: { depth: 1.65, drift: 1.25, tint: ['#FF3448', 0.2], light: 1.5 },
  midnight: { depth: 0.85, drift: 0.55, tint: ['#A9BFD8', 0.22], light: 0.7 },
  marquee: { depth: 1.3, drift: 0.9, tint: ['#BBA8FF', 0.12], light: 1.1 },
};

/* ---------- Rules without a browser (tests/living-logic.test.mjs) ---------- */

/** Which part of the poster the picture shows. hero, card: the poster covers the box. wide: it stands right of the middle in a wide box and its backdrop carries on past its sides. */
export function frame({ w, h, mode = 'hero', focal = [0.5, 0.35], sink = 0 }) {
  if (mode === 'wide') {
    const ph = clamp(h * 1.62, 820, 1240), pw = (ph * PW) / PH;
    const span = [w / pw, h / ph];
    const x = w > 1100 ? 0.71 : 0.74; // where the poster's middle lands across the box
    const y = clamp(focal[1] + 0.11, span[1] / 2 + 0.005, 1 - span[1] / 2);
    return { at: [0.5 - (x - 0.5) * span[0], y], span };
  }
  const k = Math.max(w / PW, h / PH) / (1 - 2 * MARGIN);
  const span = [w / (PW * k), h / (PH * k)];
  const put = (f, s, at, more = 0) => clamp(f + (0.5 - at) * s, MARGIN + s / 2, 1 - MARGIN - s / 2 + more);
  return { at: [put(focal[0], span[0], 0.5), put(focal[1], span[1], mode === 'hero' ? 0.32 : 0.4, sink)], span };
}

/** Where a still of the whole poster sits (px) so that it lines up with the scene that fades up over it. */
export function stillBox({ w, h, mode, focal, sink, push = 0.012 }) {
  const f = frame({ w, h, mode: mode === 'backdrop' ? 'hero' : mode, focal, sink });
  const k = 1 + push; // the scene starts a touch closer
  const width = (w / f.span[0]) * k, height = (h / f.span[1]) * k;
  return { width, height, left: ((0.5 * (1 - k) - f.at[0]) / f.span[0] + 0.5) * w, top: ((0.42 * (1 - k) - f.at[1]) / f.span[1] + 0.5) * h };
}

/** The travelling light: one slow pass every nine seconds, resting outside the picture between passes (x from -1.6 to 1.6). */
export function lightAt(t) {
  const p = ((t + 6.6) % 9) / 3.6;
  return p >= 1 ? 1.6 : -1.6 + 3.2 * smooth(p);
}

/** The camera cut at progress p (0 to 1): where each scene's camera is (x in depth units), how far out of focus, how close, and how far the seam has crossed. */
export function cutView(p, dir = 1) {
  const a = smooth(p / 0.72), b = smooth((p - 0.12) / 0.88);
  return {
    wipe: clamp((p - 0.06) / 0.8, 0, 1) >= 1 ? 1 : smooth(clamp((p - 0.06) / 0.8, 0, 1)),
    out: { x: dir * a * 5.5, blur: a * 2.6, near: a * 0.12, light: -0.3 + a * 1.2 },
    in: { x: (1 - b) * -dir * 6.5 || 0, blur: (1 - b) * 3, near: (1 - b) * 0.14, light: (1 - b) * 1.2 },
  };
}

/** At most max scenes awake; the newest wish wins and the oldest rests until there is room again. */
export function createRota(max = 2) {
  const awake = [], waiting = [];
  const cut = (list, x) => { const i = list.indexOf(x); if (i >= 0) list.splice(i, 1); return i >= 0; };
  return {
    want(x) {
      if (awake.includes(x)) return;
      cut(waiting, x);
      while (awake.length >= max) { const old = awake.shift(); waiting.push(old); old.rest(); }
      awake.push(x); x.wake();
    },
    drop(x) {
      cut(waiting, x);
      if (!cut(awake, x)) return;
      x.rest();
      if (waiting.length && awake.length < max) { const n = waiting.pop(); awake.push(n); n.wake(); }
    },
    awake: (x) => awake.includes(x),
  };
}

/* ---------- Data ---------- */

let table = null;
/** data/layers.json, fetched once; an empty table when it cannot load. */
export function layersInfo() {
  if (!table) table = fetch('data/layers.json').then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))).catch((e) => { table = null; console.warn('[living] layers.json:', e.message); return {}; });
  return table;
}
/** The clean still by its fixed name, usable before layers.json is here; the caller's image falls back to the poster on error. */
export const cleanStill = (id) => `assets/layers/${id}-clean.webp`;

const rota = createRota(2);
const canRun = () => level() === 'full' && !(navigator.connection && navigator.connection.saveData);

/** Run fn when the page has loaded and the browser is idle, so a scene never competes with the first screen. */
function whenIdle(fn) {
  let off = false, timer = 0;
  const idle = () => { if (off) return; if (typeof requestIdleCallback === 'function') requestIdleCallback(() => { if (!off) fn(); }, { timeout: 900 }); else timer = setTimeout(() => { if (!off) fn(); }, 120); };
  if (document.readyState === 'complete') idle(); else addEventListener('load', idle, { once: true });
  return () => { off = true; clearTimeout(timer); removeEventListener('load', idle); };
}

/**
 * A living poster element (aria-hidden: it repeats what the text beside it says).
 * mode: 'hero' (covers a tall box, the face high), 'card' (a whole poster), 'wide' (a wide box, people on the right), 'backdrop' (the plate and weather only).
 * strength: multiplies the depth. eager: wake as soon as the still is there. lettering: keep the poster's own title. still: false adds no image (the host has one).
 * sink: how much of the poster's foot (0 to 1) may slide under a host's bottom veil, so faces sit higher.
 * The element carries show(series, {dir, upcoming}), place(), pause(), play(), awake(), and destroy().
 */
export function livingPoster(ctx, series, { mode = 'hero', strength = 1, eager = false, lettering = mode === 'card', still = true, sink = 0, className = '' } = {}) {
  ensureStyle(CSS);
  const el = document.createElement('div');
  el.className = `living living--${mode} ${className}`.trim();
  el.setAttribute('aria-hidden', 'true');
  const focal = (x) => FOCAL[x.id] || [0.5, 0.35];
  let img = null;
  function picture(x) {
    const i = document.createElement('img');
    i.className = 'living__still';
    i.alt = ''; i.decoding = 'async'; i.draggable = false;
    if (eager) i.setAttribute('fetchpriority', 'high'); else i.loading = 'lazy';
    i.onerror = () => { i.onerror = null; i.src = x.poster; };
    i.src = lettering ? x.poster : cleanStill(x.id);
    return i;
  }
  function place() {
    const w = el.clientWidth, h = el.clientHeight;
    if (!img || !w || !h) return;
    const b = stillBox({ w, h, mode, focal: focal(current), sink });
    Object.assign(img.style, { width: `${b.width.toFixed(1)}px`, height: `${b.height.toFixed(1)}px`, left: `${b.left.toFixed(1)}px`, top: `${b.top.toFixed(1)}px` });
  }

  let current = series;
  let canvas = null, painter = null, building = null;
  let scene = null, next = null;
  let cut = null;                 // { from, to, t, dir }
  let clock = Math.random() * 40; // each scene's own time, so two never move as one
  let age = 0, scroll0 = null;
  let stop = null, paused = false, seen = false, dead = false, wanted = 0;
  let box = { w: 0, h: 0 };
  const look = LOOKS[(typeof document !== 'undefined' && document.documentElement.dataset.variant) || 'velvet'] || LOOKS.velvet;
  if (still) { img = picture(series); el.append(img); }

  function size() {
    place();
    const w = el.clientWidth, h = el.clientHeight;
    if (!w || !h || !canvas) return;
    box = { w, h };
    const cap = innerWidth < 768 ? 1.5 : 2;
    const k = Math.min(devicePixelRatio || 1, cap, Math.sqrt((innerWidth < 768 ? 0.62e6 : 1.25e6) / (w * h)));
    const cw = Math.round(w * k), ch = Math.round(h * k);
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; if (painter && scene) paint(0); }
  }

  function view(s, extra = {}) {
    const f = frame({ ...box, mode: mode === 'backdrop' ? 'hero' : mode, focal: focal(s.info), sink });
    const wide = mode === 'wide', k = s.info.depth * look.depth * strength, d = look.drift;
    if (scroll0 == null) scroll0 = pointer.scroll;
    const px = pointer.source === 'scroll' ? 0 : pointer.x, py = pointer.source === 'scroll' ? clamp(pointer.scroll - scroll0, -1, 1) * 1.5 : pointer.y;
    const x = 0.55 * Math.sin(clock * 0.23 * d) + 0.2 * Math.sin(clock * 0.51 * d + 1) + px * 0.95 + (extra.x || 0);
    const y = 0.3 * Math.sin(clock * 0.19 * d + 2) + py * 0.6;
    const push = 0.012 + 0.05 * (1 - Math.exp(-age / 6)) + 0.008 * Math.sin(clock * 0.13);
    const focus = Math.max(0, 1 - age / 1.1), breathe = 0.5 + 0.5 * Math.sin(clock * 0.31 * d);
    const follow = pointer.source === 'mouse' ? pointer.x * 0.75 : null;
    const sweep = lightAt(clock);
    return {
      t: clock, ...f, cam: [x, y, push + (extra.near || 0), 0.004 * Math.sin(clock * 0.17)],
      depth: [-0.011 * k, 0.005 * k, 0.0155 * k],
      lod: [(mode === 'backdrop' ? 3 : wide ? 1.5 : 0.75) + breathe * 0.7 + (extra.blur || 0) * 0.8, 0.2 + focus + (extra.blur || 0) * 0.9, focus * 1.6 + (extra.blur || 0), 0.6],
      light: extra.light != null ? extra.light : Math.abs(sweep) < 1.55 || follow == null ? sweep : follow, tint: look.tint, title: lettering ? 1 : 0, wide, back: mode === 'backdrop',
      weather: mode === 'backdrop' ? 0.85 : 1, expo: mode === 'backdrop' ? 0.6 : 1, lite: innerWidth < 768 && (devicePixelRatio || 1) > 2.5,
    };
  }

  function paint(dt) {
    if (!painter || !box.w) return;
    if (painter.lost()) { sleep(true); return; }
    painter.clear();
    if (cut) {
      cut.t += (dt * 1000) / CUT_MS;
      const c = cutView(Math.min(1, cut.t), cut.dir);
      if (c.wipe < 1) painter.draw(cut.from, view(cut.from, c.out));
      painter.draw(cut.to, { ...view(cut.to, c.in), wipe: c.wipe, dir: cut.dir });
      if (cut.t >= 1) cut = null;
      return;
    }
    if (scene) painter.draw(scene, view(scene));
  }

  let checks = 0;
  function tick(dt) {
    if (++checks % 30 === 0 && !canRun()) { rota.drop(slot); return; }
    clock += dt; age += dt;
    paint(dt);
  }

  async function build() {
    if (painter || building) return building;
    building = (async () => {
      canvas = document.createElement('canvas');
      canvas.className = 'living__canvas';
      el.append(canvas);
      painter = createPainter(canvas, { keep: 3 });
      if (!painter) { canvas.remove(); canvas = null; el.classList.add('is-flat'); return; }
      size();
    })();
    return building;
  }

  /** Bring the current series' layers in; the first time the canvas fades up over the still, later changes play as a cut. */
  async function bring(dir) {
    const id = ++wanted;
    const info = (await layersInfo())[current.id];
    if (dead || id !== wanted || !painter) return;
    if (!info || !info.files.front) { el.classList.remove('is-living'); return; }
    let s = null;
    try { s = await painter.load(info, { title: lettering }); } catch (e) { if (!dead) console.warn('[living]', current.id, e.message); }
    if (dead || id !== wanted || !s) return;
    if (scene && scene !== s && el.classList.contains('is-living')) {
      const from = cut && cut.t < 0.45 ? cut.from : scene; // chosen again before the last cut landed: go on from the picture still showing
      cut = from === s ? null : { from, to: s, t: 0, dir };
      age = 1.2;
    } else if (scene !== s) { age = 0; cut = null; }
    scene = s;
    el.classList.add('is-living');
    if (!stop) paint(0);
    if (next && next.id !== current.id) { const n = next; whenIdle(async () => { const i = (await layersInfo())[n.id]; if (!dead && painter && i && canRun()) painter.load(i, { title: lettering }).catch(() => {}); }); }
  }

  const slot = {
    async wake() {
      if (dead) return;
      await build();
      if (dead || !painter || !rota.awake(slot)) return;
      if (!scene) await bring(1);
      if (!stop && !dead && !paused && rota.awake(slot)) stop = onFrame(tick);
    },
    rest() { if (stop) { stop(); stop = null; } if (!canRun()) sleep(false); },
  };
  /** Back to the still: calm or reduced motion, or a lost context (which is given up for good). */
  function sleep(lost) {
    el.classList.remove('is-living');
    if (stop) { stop(); stop = null; }
    if (lost && painter) { painter.destroy(); painter = null; building = null; scene = null; if (canvas) canvas.remove(); canvas = null; }
  }
  const settle = () => { if (dead) return; if (seen && !paused && canRun()) { rota.want(slot); if (scene) el.classList.add('is-living'); } else rota.drop(slot); };

  let io = null, ro = null, mo = null, cancelIdle = null;
  const start = () => {
    if (typeof IntersectionObserver === 'function') { io = new IntersectionObserver(([e]) => { seen = e.isIntersecting && e.intersectionRatio >= 0.15; settle(); }, { threshold: [0, 0.15, 0.4] }); io.observe(el); } else { seen = true; settle(); }
    mo = new MutationObserver(settle); mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion'] });
  };
  if (typeof ResizeObserver === 'function') { ro = new ResizeObserver(size); ro.observe(el); }
  if (eager) { if (!img || img.complete) cancelIdle = whenIdle(start); else { const go = () => { if (!dead) cancelIdle = whenIdle(start); }; img.addEventListener('load', go, { once: true }); img.addEventListener('error', go, { once: true }); } } else cancelIdle = whenIdle(start);

  /** Change the series. dir 1 moves on, -1 goes back; upcoming is loaded in the quiet after. */
  el.show = (s, { dir = 1, upcoming = null } = {}) => {
    next = upcoming;
    if (dead || (s.id === current.id && scene)) return;
    current = s;
    if (img) { // the still changes too: a short dissolve when it is what shows, unseen under a scene
      const old = img;
      img = picture(s); img.loading = 'eager';
      if (el.classList.contains('is-living')) setTimeout(() => old.remove(), CUT_MS); else { img.classList.add('is-new'); setTimeout(() => old.remove(), 700); }
      old.after(img); place();
    }
    if (painter) bring(dir);
  };
  /** Set the still's place now (a host calls it right after inserting the element, before the first paint). */
  el.place = place;
  el.pause = () => { paused = true; if (stop) { stop(); stop = null; } rota.drop(slot); };
  el.play = () => { paused = false; settle(); };
  el.awake = () => !!stop;
  el.scene = () => ({ id: current.id, cutting: !!cut, clock });
  el.destroy = () => {
    if (dead) return;
    dead = true;
    if (cancelIdle) cancelIdle();
    if (io) io.disconnect(); if (ro) ro.disconnect(); if (mo) mo.disconnect();
    if (stop) { stop(); stop = null; }
    rota.drop(slot);
    if (painter) painter.destroy();
    painter = null; scene = null;
  };
  return el;
}

/** Destroy every living poster under root (for a screen's unmount). */
export function destroyLiving(root) { if (root) root.querySelectorAll('.living').forEach((x) => { if (x.destroy) x.destroy(); }); }
