// The motion engine: one frame loop, the smoothed pointer (mouse, device tilt where no prompt is needed, or scroll), springs, in-view reveals, 3D tilt with a glare, particle bursts on one canvas, price count, and the runner that loads motion/<look>.js, starts its moments at the right time, and steps the motion down when frames run slow. Nothing here is needed to use the site.
import { h, icon, drainMoments } from './ui.js';

// ---------- rules without a browser (tests/motion-logic.test.mjs) ----------

/** 'off' (reduced motion always wins), 'calm' (the panel's choice, or stepped down), or 'full'. */
export function resolveLevel({ setting = 'full', reduced = false, stepped = false } = {}) {
  if (reduced) return 'off';
  return setting === 'calm' || stepped ? 'calm' : 'full';
}

/** Watches frame times; push(ms) is true when the last frames ran slow. A steady 30 frames a second is a display's choice, not a slow page. */
export function createGovernor({ slow = 27, size = 50 } = {}) {
  let list = [];
  return {
    push(ms) {
      if (!(ms > 0) || ms > 400) return false; // the tab was away
      list.push(ms);
      if (list.length < size) return false;
      const s = [...list].sort((a, b) => a - b);
      list = [];
      const mid = s[Math.floor(size / 2)];
      const spread = s[Math.floor(size * 0.9)] - s[Math.floor(size * 0.1)];
      return mid > slow && !(mid < 36 && spread < 6);
    },
    reset() { list = []; },
  };
}

/** One step of a damped spring {x, v} toward target; dt in seconds, long frames are cut into short ones. */
export function springStep(s, target, dt, { stiffness = 170, damping = 22 } = {}) {
  let { x, v } = s;
  let left = Math.min(dt, 0.1);
  while (left > 0) {
    const d = Math.min(left, 1 / 120);
    v += (-stiffness * (x - target) - damping * v) * d;
    x += v * d;
    left -= d;
  }
  return { x, v };
}

/** The dark cells of a QR drawn as SVG paths ("M4 4h1v1h-1z", runs included) or rects: {size, cells: [[x, y]]}, or null. */
export function qrCells(svg) {
  const text = String(svg || '');
  const vb = /viewBox="0 0 ([\d.]+) [\d.]+"/.exec(text);
  const size = vb ? Number(vb[1]) : 0;
  if (!size) return null;
  const cells = [];
  const add = (x, y, w, hh) => { for (let j = 0; j < hh; j++) for (let i = 0; i < w; i++) cells.push([Math.floor(x + i), Math.floor(y + j)]); };
  for (const m of text.matchAll(/M\s*([\d.]+)[ ,]+([\d.]+)\s*h\s*([\d.]+)\s*v\s*([\d.]+)/g)) add(+m[1], +m[2], Math.round(+m[3]), Math.round(+m[4]));
  for (const m of text.matchAll(/<rect\b[^>]*>/g)) {
    const at = (k) => { const a = new RegExp(`\\s${k}="([\\d.]+)`).exec(m[0]); return a ? +a[1] : 0; };
    if (at('width') < size / 2) add(at('x'), at('y'), Math.max(1, Math.round(at('width'))), Math.max(1, Math.round(at('height'))));
  }
  return cells.length ? { size, cells } : null;
}

/** '$7.99' -> {before: '$', value: 7.99, after: '', decimals: 2}; null without a number. */
export function parsePrice(text) {
  const m = /^([^\d]*)(\d+(?:\.(\d+))?)(.*)$/.exec(String(text || ''));
  return m ? { before: m[1], value: Number(m[2]), after: m[4], decimals: (m[3] || '').length } : null;
}

/** Which of several rects of the same poster to morph from: the visible one nearest the last press, else the largest; -1 for none. */
export function pickSource(rects, at, view) {
  let best = -1;
  let score = Infinity;
  rects.forEach((r, i) => {
    const w = Math.min(r.left + r.width, view.w) - Math.max(r.left, 0);
    const hh = Math.min(r.top + r.height, view.h) - Math.max(r.top, 0);
    if (w <= 0 || hh <= 0 || w * hh < r.width * r.height * 0.15) return;
    const s = at ? Math.hypot(Math.max(r.left - at.x, 0, at.x - r.left - r.width), Math.max(r.top - at.y, 0, at.y - r.top - r.height)) * 1e4 - w * hh : -w * hh;
    if (s < score) { score = s; best = i; }
  });
  return best;
}

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const ease = {
  out: (t) => 1 - (1 - t) ** 3,
  in: (t) => t ** 3,
  inOut: (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2),
  back: (t) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2,
};

// ---------- the switches ----------

const media = (q) => !!(globalThis.matchMedia && globalThis.matchMedia(q).matches);
export const isPhone = () => !media('(min-width: 768px)');
export const finePointer = () => media('(hover: hover) and (pointer: fine)');
let quality = 2; // 2 as designed, 1 lighter (the stage at half rate and fewer particles), 0 stepped down to calm
let pinned = false; // a presenter or a test may hold the quality (window.drama.motion.pin())
export function level() {
  if (typeof document === 'undefined') return 'off';
  return resolveLevel({ setting: document.documentElement.dataset.motion || 'full', reduced: media('(prefers-reduced-motion: reduce)'), stepped: quality < 1 });
}

// ---------- one frame loop ----------

const subs = new Set();
let raf = 0;
let last = 0;
const governor = createGovernor();
let measureFrom = 0; // start-up and a new screen's first second are never judged

function tick(t) {
  raf = 0;
  if (!subs.size || document.hidden) { last = 0; return; }
  const ms = last ? t - last : 16.7;
  last = t;
  if (t > measureFrom && !pinned && governor.push(ms)) stepDown();
  stepPointer(Math.min(ms, 100) / 1000);
  for (const s of [...subs]) {
    if (s.signal && s.signal.aborted) { subs.delete(s); continue; }
    try { s.fn(Math.min(ms, 100) / 1000, t / 1000); } catch (e) { subs.delete(s); console.warn('[motion] a frame callback failed and was stopped:', e); }
  }
  wake();
}
function wake() { if (!raf && subs.size && typeof document !== 'undefined' && !document.hidden) raf = requestAnimationFrame(tick); }

/** Run fn(dtSeconds, timeSeconds) every frame until the returned stop() or the signal. Pauses while the tab is hidden. */
export function onFrame(fn, { signal } = {}) {
  const s = { fn, signal };
  if (signal && signal.aborted) return () => {};
  subs.add(s);
  wake();
  return () => subs.delete(s);
}

/** Run fn(progress 0 to 1, eased) over ms; resolves true at the end, false when the signal fired first (fn then gets its last value). */
export function tween(ms, fn, { signal, easing = ease.out, delay = 0 } = {}) {
  return new Promise((resolve) => {
    if (signal && signal.aborted) { resolve(false); return; }
    let t = -delay / 1000;
    let over = false;
    const end = (ok) => { if (over) return; over = true; stop(); clearTimeout(guard); if (signal) signal.removeEventListener('abort', cut); if (ok) { try { fn(1, 1); } catch { /* it left */ } } resolve(ok); };
    const cut = () => end(false);
    const stop = onFrame((dt) => { t += dt; if (t < 0) return; const p = Math.min(1, (t * 1000) / ms); if (p >= 1) { end(true); return; } fn(p, easing(p)); });
    const guard = setTimeout(() => end(true), delay + ms * 3 + 600); // a hidden tab or a stalled loop still reaches the end state
    if (signal) signal.addEventListener('abort', cut, { once: true });
  });
}

/** Wait ms, or less when the signal fires. */
export const wait = (ms, signal) => new Promise((r) => { const t = setTimeout(r, ms); if (signal) signal.addEventListener('abort', () => { clearTimeout(t); r(); }, { once: true }); });

/** A spring that calls onChange(x) until it rests. set(target, {jump}). */
export function spring({ value = 0, stiffness = 170, damping = 22, onChange = () => {}, signal } = {}) {
  let s = { x: value, v: 0 };
  let target = value;
  let stop = null;
  const run = () => {
    if (stop || (signal && signal.aborted)) return;
    stop = onFrame((dt) => {
      s = springStep(s, target, dt, { stiffness, damping });
      if (Math.abs(s.x - target) < 0.001 && Math.abs(s.v) < 0.01) { s = { x: target, v: 0 }; const f = stop; stop = null; f(); }
      onChange(s.x);
    }, { signal });
  };
  return { set(to, { jump = false } = {}) { target = to; if (jump) { s = { x: to, v: 0 }; onChange(to); } else run(); }, get value() { return s.x; } };
}

// ---------- the pointer ----------

/** x and y run -1 to 1 from the middle of the window, smoothed; scroll is the smoothed page scroll in screens; px and py are the raw pixels. */
export const pointer = { x: 0, y: 0, scroll: 0, px: -1, py: -1, source: 'none', pressX: -1, pressY: -1, pressT: 0 };
const aim = { x: 0, y: 0 };
let tiltBase = null;
function stepPointer(dt) {
  const k = 1 - Math.exp(-dt * 6);
  if (pointer.source === 'scroll') aim.y = clamp(window.scrollY / Math.max(1, window.innerHeight)) * 1.0;
  pointer.x += (aim.x - pointer.x) * k;
  pointer.y += (aim.y - pointer.y) * k;
  pointer.scroll += (window.scrollY / Math.max(1, window.innerHeight) - pointer.scroll) * (1 - Math.exp(-dt * 10));
}
let listening = false;
function listenPointer() {
  if (listening) return;
  listening = true;
  const press = (e) => { pointer.pressX = e.clientX; pointer.pressY = e.clientY; pointer.pressT = performance.now(); };
  addEventListener('pointerdown', press, { capture: true, passive: true });
  addEventListener('click', (e) => { if (e.clientX || e.clientY) press(e); }, { capture: true, passive: true });
  addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    pointer.source = 'mouse';
    pointer.px = e.clientX; pointer.py = e.clientY;
    aim.x = (e.clientX / window.innerWidth) * 2 - 1;
    aim.y = (e.clientY / window.innerHeight) * 2 - 1;
  }, { passive: true });
  if (finePointer()) return;
  pointer.source = 'scroll';
  const D = globalThis.DeviceOrientationEvent;
  if (!D || typeof D.requestPermission === 'function') return; // a prompt would be needed: scroll drives it
  addEventListener('deviceorientation', (e) => {
    if (e.gamma == null || e.beta == null || (e.gamma === 0 && e.beta === 0)) return;
    if (!tiltBase) tiltBase = { g: e.gamma, b: e.beta };
    tiltBase.g = lerp(tiltBase.g, e.gamma, 0.008); // how the phone is held slowly becomes the middle
    tiltBase.b = lerp(tiltBase.b, e.beta, 0.008);
    pointer.source = 'tilt';
    aim.x = clamp((e.gamma - tiltBase.g) / 16, -1, 1);
    aim.y = clamp((e.beta - tiltBase.b) / 16, -1, 1);
  }, { passive: true });
}

// ---------- reveals ----------

const EASE_OUT = 'cubic-bezier(.16,1,.3,1)';
const listOf = (els, root = document) => (typeof els === 'string' ? [...root.querySelectorAll(els)] : els instanceof Element ? [els] : [...(els || [])]);

/** element.animate that never leaves the element hidden: cancelled on the signal, and it always ends on the element's own style. */
export function animate(el, frames, opts = {}, { signal } = {}) {
  if (!el || typeof el.animate !== 'function' || (signal && signal.aborted) || level() === 'off') return { finished: Promise.resolve(), cancel() {} };
  const a = el.animate(frames, { duration: 600, easing: EASE_OUT, fill: 'backwards', ...opts });
  if (signal) signal.addEventListener('abort', () => { try { a.cancel(); } catch { /* gone */ } }, { once: true });
  return { finished: a.finished.catch(() => {}), cancel: () => a.cancel(), raw: a };
}

/** Elements rise in one after the other, now. They are hidden only by the running animation itself. */
export function stagger(els, { step = 45, y = 24, x = 0, scale = 1, rotate = 0, duration = 640, delay = 0, max = 14, signal, easing = EASE_OUT } = {}) {
  if (level() !== 'full') return Promise.resolve();
  return Promise.all(listOf(els).map((el, i) => animate(el, [
    { opacity: 0, transform: `translate3d(${x}px, ${y}px, 0) scale(${scale}) rotate(${rotate}deg)` }, { opacity: 1, transform: 'none' },
  ], { duration, delay: delay + Math.min(i, max) * step, easing }, { signal }).finished));
}

/**
 * Reveal on scroll. Nothing is hidden beforehand: as an element comes in at the bottom edge its animation starts in that same frame.
 * What is on screen already stays as it is. items: a selector inside each element to stagger instead of moving the element itself.
 */
export function reveal(els, { signal, items = null, onShow = null, ...opts } = {}) {
  if (level() !== 'full' || typeof IntersectionObserver !== 'function') return;
  let first = true;
  const io = new IntersectionObserver((list) => {
    for (const e of list) {
      if (!e.isIntersecting) continue;
      io.unobserve(e.target);
      if (first && !onShow) continue;
      if (e.boundingClientRect.bottom < 0) continue;
      if (onShow) { onShow(e.target); continue; }
      const kids = items ? [...e.target.querySelectorAll(items)].filter((k) => { const r = k.getBoundingClientRect(); return r.left < window.innerWidth && r.right > 0; }) : [e.target];
      stagger(kids, { signal, ...opts });
    }
    first = false;
  }, { rootMargin: '0px 0px -2% 0px' });
  for (const el of listOf(els)) io.observe(el);
  if (signal) signal.addEventListener('abort', () => io.disconnect(), { once: true });
}

/** Cards lean toward a mouse with a moving glare. root: where to listen; target: the part that leans (its closest match under the pointer). */
export function tilt(root, { target = '.card__poster', within = null, max = 9, lift = 1.035, glare = true, signal } = {}) {
  if (!finePointer() || level() !== 'full') return;
  const live = new Map();
  const make = (el) => {
    const shine = glare ? h('span', { class: 'm-glare', 'aria-hidden': 'true' }) : null;
    if (shine) el.append(shine);
    let rx = { x: 0, v: 0 }, ry = { x: 0, v: 0 }, up = { x: 0, v: 0 };
    const o = { on: true, tx: 0, ty: 0, gx: 50, gy: 50 };
    o.stop = onFrame((dt) => {
      rx = springStep(rx, o.on ? -o.ty * max : 0, dt);
      ry = springStep(ry, o.on ? o.tx * max : 0, dt);
      up = springStep(up, o.on ? 1 : 0, dt);
      el.style.transform = `perspective(900px) rotateX(${rx.x.toFixed(2)}deg) rotateY(${ry.x.toFixed(2)}deg) scale(${(1 + (lift - 1) * up.x).toFixed(4)})`;
      if (shine) { shine.style.opacity = clamp(up.x).toFixed(3); shine.style.setProperty('--gx', o.gx + '%'); shine.style.setProperty('--gy', o.gy + '%'); }
      if (!o.on && Math.abs(rx.x) + Math.abs(ry.x) < 0.05 && Math.abs(up.x) < 0.01) drop(el, o);
    }, { signal });
    const drop = (x, y) => { y.stop(); x.style.transform = ''; x.classList.remove('is-tilting'); if (shine) shine.remove(); live.delete(x); };
    o.drop = () => drop(el, o);
    el.classList.add('is-tilting');
    return o;
  };
  root.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    const holder = within ? e.target.closest(within) : e.target.closest(target);
    const el = holder && (within ? holder.querySelector(target) || holder : holder);
    for (const [x, o] of live) if (x !== el) o.on = false;
    if (!el || !root.contains(el)) return;
    let o = live.get(el);
    if (!o) { o = make(el); live.set(el, o); }
    const r = el.getBoundingClientRect();
    o.on = true;
    o.tx = clamp(((e.clientX - r.left) / r.width) * 2 - 1, -1, 1);
    o.ty = clamp(((e.clientY - r.top) / r.height) * 2 - 1, -1, 1);
    o.gx = Math.round((o.tx + 1) * 50); o.gy = Math.round((o.ty + 1) * 50);
  }, { passive: true, signal });
  root.addEventListener('pointerleave', () => { for (const o of live.values()) o.on = false; }, { signal });
  if (signal) signal.addEventListener('abort', () => { for (const o of [...live.values()]) o.drop(); }, { once: true });
}

/** A price or count runs from one number to the text the element already holds, and always ends on exactly that text. */
export function countTo(el, { from, duration = 700, delay = 0, signal } = {}) {
  const end = el && el.textContent;
  const p = parsePrice(end);
  if (!p || level() !== 'full') return Promise.resolve();
  const a = from == null ? 0 : from;
  if (delay) el.textContent = p.before + a.toFixed(p.decimals) + p.after;
  return tween(duration, (_, k) => { el.textContent = p.before + lerp(a, p.value, k).toFixed(p.decimals) + p.after; }, { signal, delay }).then(() => { el.textContent = end; });
}

// ---------- particles on one shared canvas ----------

const KINDS = {
  gold: { life: 2.2, gravity: 620, drag: 1.5, size: [4, 9], shape: 'foil', colors: ['#FFE9A8', '#F6C95B', '#D9962B', '#FFF6D8'] },
  confetti: { life: 2.8, gravity: 520, drag: 1.7, size: [5, 10], shape: 'foil', colors: ['#E3243B', '#FF5C6F', '#F6C95B', '#FFFFFF', '#CBBEFF'] },
  sparks: { life: 0.75, gravity: 240, drag: 2.6, size: [1.4, 2.6], shape: 'streak', colors: ['#FFF1C9', '#FFD27A', '#FF9E57'] },
  hearts: { life: 1.3, gravity: -120, drag: 2.4, size: [10, 20], shape: 'heart', colors: ['#FF5C6F', '#E3243B', '#FF8D9A'] },
  light: { life: 1.8, gravity: -26, drag: 1.5, size: [5, 13], shape: 'glow', colors: ['#FFD9A0', '#FF8A8A', '#FFF3DA'] },
};
const MAX_PARTICLES = 420;
let sky = null; // {canvas, ctx, list, dpr, stop}
const glows = new Map();

function glowSprite(color) {
  if (glows.has(color)) return glows.get(color);
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, '#fff'); r.addColorStop(0.16, color); r.addColorStop(0.45, color + '55'); r.addColorStop(1, color + '00');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  glows.set(color, c);
  return c;
}
let heartPath = null;
const heart = () => heartPath || (heartPath = new Path2D('M0 .9C-.35.55-1 .15-1-.35-1-.75-.7-1-.42-1-.2-1-.06-.85 0-.68.06-.85.2-1 .42-1 .7-1 1-.75 1-.35 1 .15.35.55 0 .9Z'));

export const maxDpr = () => Math.min(globalThis.devicePixelRatio || 1, isPhone() ? 1.5 : 2);

function openSky() {
  if (sky) return sky;
  const canvas = h('canvas', { class: 'm-sky', 'aria-hidden': 'true' });
  const dpr = maxDpr();
  canvas.width = Math.round(window.innerWidth * dpr); canvas.height = Math.round(window.innerHeight * dpr);
  document.body.append(canvas);
  sky = { canvas, ctx: canvas.getContext('2d'), list: [], dpr };
  sky.stop = onFrame(drawSky);
  return sky;
}
function drawSky(dt) {
  const { ctx, canvas, dpr } = sky;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const alive = [];
  for (const p of sky.list) {
    if (p.signal && p.signal.aborted) continue;
    p.t += dt;
    if (p.t < 0) { alive.push(p); continue; }
    if (p.t > p.life || p.y > window.innerHeight + 60) continue;
    alive.push(p);
    const f = Math.exp(-p.drag * dt);
    p.vx *= f; p.vy = p.vy * f + p.g * dt;
    p.x += (p.vx + (p.sway ? Math.sin(p.t * p.sway + p.ph) * 34 : 0)) * dt; p.y += p.vy * dt;
    p.a += p.spin * dt; p.flip += p.flipV * dt;
    const k = p.t / p.life;
    const o = Math.min(1, p.t * 14) * (k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1);
    ctx.globalAlpha = clamp(o);
    if (p.shape === 'glow') {
      ctx.globalCompositeOperation = 'lighter';
      const s = p.size * (1 + 0.25 * Math.sin(p.t * 5 + p.ph)) * dpr * 2;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(glowSprite(p.color), p.x * dpr - s / 2, p.y * dpr - s / 2, s, s);
      ctx.globalCompositeOperation = 'source-over';
      continue;
    }
    if (p.shape === 'streak') {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = p.color; ctx.lineWidth = p.size; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035); ctx.stroke();
      ctx.globalCompositeOperation = 'source-over';
      continue;
    }
    const c = Math.cos(p.a) * dpr, s = Math.sin(p.a) * dpr;
    ctx.fillStyle = p.color;
    if (p.shape === 'heart') {
      const z = p.size * (0.4 + 0.6 * ease.back(Math.min(1, p.t * 4))) * 0.5;
      ctx.setTransform(c * z, s * z, -s * z, c * z, p.x * dpr, p.y * dpr);
      ctx.fill(heart());
      continue;
    }
    const flip = Math.cos(p.flip); // foil turns over and catches the light on its flat side
    ctx.setTransform(c, s, -s * flip, c * flip, p.x * dpr, p.y * dpr);
    ctx.fillRect(-p.size / 2, -p.size * 0.32, p.size, p.size * 0.64);
    if (flip > 0.86) { ctx.globalAlpha = clamp(o) * (flip - 0.86) * 6; ctx.fillStyle = '#fff'; ctx.fillRect(-p.size / 2, -p.size * 0.32, p.size, p.size * 0.64); }
  }
  sky.list = alive;
  if (!alive.length) { sky.stop(); sky.canvas.remove(); sky = null; }
}

const rnd = (a, b) => a + Math.random() * (b - a);

/**
 * Throw particles: burst({ x, y, kind, count, angle, spread, speed, width, delay, colors, signal }).
 * kind: gold, confetti, sparks, hearts, or light. angle in degrees (-90 is up), width spreads the start sideways (px), speed in px a second.
 */
export function burst({ x = window.innerWidth / 2, y = window.innerHeight / 2, kind = 'gold', count = 40, angle = -90, spread = 360, speed = 420, width = 0, height = 0, delay = 0, over = 0, colors, size, life, gravity, signal } = {}) {
  if (level() !== 'full' || document.hidden || (signal && signal.aborted)) return;
  const k = KINDS[kind] || KINDS.gold;
  const s = openSky();
  const n = Math.min(Math.round(count * (quality < 2 ? 0.5 : 1)), MAX_PARTICLES - s.list.length);
  const pal = colors || k.colors;
  const sz = size || k.size;
  for (let i = 0; i < n; i++) {
    const a = ((angle + rnd(-spread / 2, spread / 2)) * Math.PI) / 180;
    const v = speed * rnd(0.35, 1);
    s.list.push({
      x: x + rnd(-width / 2, width / 2), y: y + rnd(-height / 2, height / 2), vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      g: (gravity == null ? k.gravity : gravity) * rnd(0.8, 1.15), drag: k.drag, life: (life || k.life) * rnd(0.7, 1.15), t: -(delay + rnd(0, over)) / 1000,
      size: rnd(sz[0], sz[1]), color: pal[i % pal.length], shape: k.shape, a: k.shape === 'heart' ? rnd(-0.4, 0.4) : rnd(0, 6.28), spin: k.shape === 'heart' ? rnd(-0.6, 0.6) : rnd(-5, 5),
      flip: rnd(0, 6.28), flipV: rnd(5, 13), sway: k.shape === 'foil' ? rnd(2, 5) : k.shape === 'heart' ? rnd(3, 6) : 0, ph: rnd(0, 6.28), signal,
    });
  }
}

// ---------- layers and beats ----------

/** A fixed, click-through layer over the page (under any sheet; over: true puts it above). Removed on the signal. */
export function layer({ over = false, host = document.body, className = '', signal } = {}) {
  const el = h('div', { class: ['m-layer', over && 'm-layer--over', host !== document.body && 'm-layer--in', className], 'aria-hidden': 'true' });
  host.append(el);
  if (signal) signal.addEventListener('abort', () => el.remove(), { once: true });
  return el;
}

let lockCount = 0; // locks shown since the visitor or the look last changed: the first is held in full, later ones only for a moment
/** The next lock plays in full again (a new visitor, or a new look). */
export function resetLocks() { lockCount = 0; }
let beatTimer = 0;
let beatEnd = null;
/** Hold the next sheet's rise for ms so a moment can be seen first. The sheet is in the page and readable at once; any press or key brings it up. */
export function beat(ms) {
  const d = document.documentElement;
  if (level() !== 'full') return;
  if (running.has('lock') && !running.has('unlock') && lockCount > 1) ms = Math.min(ms, 380);
  if (beatEnd) beatEnd();
  d.dataset.beat = 'hold';
  const off = (e) => {
    if (e && e.type === 'keydown' && ['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
    clearTimeout(beatTimer);
    removeEventListener('pointerdown', off, true); removeEventListener('keydown', off, true);
    beatEnd = null;
    if (e && e.type === 'pointerdown') { // the press that ends the hold must not land on the sheet's backdrop
      d.dataset.beat = 'press';
      const clear = () => setTimeout(() => { if (d.dataset.beat === 'press') delete d.dataset.beat; }, 60);
      addEventListener('pointerup', clear, { once: true, capture: true });
      addEventListener('pointercancel', clear, { once: true, capture: true });
    } else delete d.dataset.beat;
  };
  beatEnd = off;
  addEventListener('pointerdown', off, true); addEventListener('keydown', off, true);
  beatTimer = setTimeout(off, ms);
}

/** Resolves once no sheet is held by a beat: start a sheet's own entrance then. */
export function unheld(signal) {
  const d = document.documentElement;
  if (d.dataset.beat !== 'hold') return Promise.resolve();
  return new Promise((r) => {
    const mo = new MutationObserver(() => { if (d.dataset.beat !== 'hold') { mo.disconnect(); r(); } });
    mo.observe(d, { attributes: true, attributeFilter: ['data-beat'] });
    if (signal) signal.addEventListener('abort', () => { mo.disconnect(); r(); }, { once: true });
  });
}

/** styles/motion.css, after the skin so it can open the backgrounds over the stage. Resolves when it is in. */
let styleIn = null;
export function motionStyle() {
  if (styleIn) return styleIn;
  const link = h('link', { rel: 'stylesheet', href: 'styles/motion.css', id: 'motion-css' });
  styleIn = new Promise((r) => { link.addEventListener('load', () => r(true), { once: true }); link.addEventListener('error', () => r(false), { once: true }); setTimeout(() => r(false), 3000); });
  document.head.append(link);
  return styleIn;
}

// ---------- the runner ----------

const MOMENT_OF = { home: 'home', series: 'series', watch: 'player' };
let deps = null;
let stage = null; // core/stage.js ambient(), once it runs
let look = null; // the current look's default export
let lookId = null;
let shared = null; // core/moments.js
let screen = null; // {ac, route, el}
const running = new Map(); // moment name -> {ac, cleanup}

const NO_STAGE = { running: false, set() {}, pulse() {}, dim() {} };

/** What every moment gets. signal fires when the screen leaves (or the moment runs again, or its gate or sheet goes). */
function apiFor(signal, info = {}) {
  return {
    level, pointer, burst, reveal, stagger, tilt, countTo, spring, tween, wait, animate, onFrame, layer, beat, unheld, ease, clamp, lerp, h, icon, signal, info, isPhone, finePointer, maxDpr,
    stage: stage || NO_STAGE, look: lookId, palette: (look && look.palette) || {}, shared, quality: () => quality,
  };
}

function stopMoment(name) {
  const r = running.get(name);
  if (!r) return;
  running.delete(name);
  r.ac.abort();
  if (typeof r.cleanup === 'function') { try { r.cleanup(); } catch (e) { console.warn('[motion]', e); } }
}

/** Run one moment of the look (or the shared default) with its own signal, stopped with the screen. */
function runMoment(name, arg, info = {}) {
  if (level() !== 'full' || !look || document.hidden) return;
  const fn = (look.moments && look.moments[name]) || (shared && shared.defaults[name]);
  if (typeof fn !== 'function') return;
  const key = name === 'qr' ? info.key || name : name;
  stopMoment(key);
  const ac = new AbortController();
  const rec = { ac, cleanup: null, el: arg };
  running.set(key, rec);
  if (name === 'lock') lockCount += 1;
  try {
    const out = fn(arg, apiFor(ac.signal, info));
    if (typeof out === 'function') rec.cleanup = out;
    else if (out && typeof out.catch === 'function') out.then((c) => { if (typeof c !== 'function') return; if (ac.signal.aborted) c(); else rec.cleanup = c; }).catch((e) => console.warn(`[motion] ${name} stopped:`, e));
  } catch (e) { console.warn(`[motion] ${name} stopped:`, e); }
}

/** The hooks the screens send (core/ui.js moment()). */
function onMoment({ name, el, info }) {
  if (name === 'lock-end') { stopMoment('lock'); return; }
  if (!el || (el.isConnected === false)) return;
  if (name === 'like') {
    const r = el.getBoundingClientRect();
    runMoment('like', { x: r.left + r.width / 2, y: r.top + r.height / 2, el }, info);
    return;
  }
  if (name === 'episodes') { if (shared && level() === 'full') shared.episodes(el, apiFor(screen ? screen.ac.signal : undefined, info)); return; }
  runMoment(name, el, info);
}

/** Any [data-moment="qr"] that comes into view plays once per visit to the screen, wherever it is inserted. */
let qrIo = null;
let qrSeen = new WeakSet();
let qrN = 0;
function watchQr() {
  if (typeof IntersectionObserver !== 'function' || typeof MutationObserver !== 'function') return;
  qrIo = new IntersectionObserver((list) => {
    for (const e of list) {
      if (!e.isIntersecting || qrSeen.has(e.target)) continue;
      qrSeen.add(e.target);
      qrIo.unobserve(e.target);
      runMoment('qr', e.target, { key: 'qr' + (qrN = (qrN + 1) % 6) });
    }
  }, { threshold: 0.6 });
  const scan = () => { for (const el of document.querySelectorAll('[data-moment="qr"]')) if (!qrSeen.has(el)) qrIo.observe(el); };
  let due = 0;
  new MutationObserver(() => { if (!due) due = setTimeout(() => { due = 0; scan(); }, 80); }).observe(document.body, { childList: true, subtree: true });
  scan();
}

async function loadLook(id) {
  if (lookId === id && look) return look;
  try {
    const mod = await import(`../motion/${id}.js`);
    look = mod.default; lookId = id;
  } catch (e) { console.warn(`[motion] motion/${id}.js did not load:`, e.message); look = { id, moments: {} }; lookId = id; }
  return look;
}

/** The stage follows the look, the level, and the route: paused on the player, gone at calm. */
async function syncStage(route) {
  const want = level() === 'full' && look && look.stage;
  const watching = !!route && String(route.path || '').startsWith('/watch/');
  if (!want) { if (stage) stage.hide(); return; }
  if (watching) { if (stage) stage.pause(); return; }
  if (!stage) {
    try { const m = await import('./stage.js'); if (!stage) stage = m.createAmbient({ onFrame, pointer, isPhone, maxDpr, quality: () => quality }); } catch (e) { console.warn('[motion] the stage did not load:', e.message); return; }
  }
  stage.show(look.stage.scene, look.stage.params || {});
}

function stepDown() {
  quality -= 1;
  governor.reset();
  measureFrom = performance.now() + 1500;
  console.info(`[motion] frames ran slow, quality is now ${quality}`);
  if (quality < 1) { for (const k of [...running.keys()]) stopMoment(k); if (stage) stage.hide(); }
}

/** A screen went in. A kept screen (the player across episodes) keeps its moments. */
async function onScreen(route, el, { fresh = true } = {}) {
  if (screen && !fresh && screen.el === el) return;
  if (screen) screen.ac.abort();
  // A moment the new screen has already sent from its own mount (a lock on a direct link) stays.
  for (const [k, r] of [...running]) if (!(el && r.el instanceof Node && el.contains(r.el))) stopMoment(k);
  const ac = new AbortController();
  const mine = (screen = { ac, route, el });
  measureFrom = performance.now() + 1200;
  governor.reset();
  await loadLook(document.documentElement.dataset.variant);
  if (screen !== mine) return;
  syncStage(route);
  const seg = String(route.path || '/').split('/').filter(Boolean)[0] || 'home';
  if (level() === 'full') {
    if (shared && !(look.common === false)) shared.common(seg, el, apiFor(ac.signal, { route, opening: motion.opening }));
    if (MOMENT_OF[seg]) runMoment(MOMENT_OF[seg], el, { route, opening: motion.opening });
  }
}

export const motion = {
  resetLocks, level, pointer, onFrame, spring, reveal, stagger, tilt, burst, countTo, tween, wait, animate, layer, beat, isPhone,
  /** main.js, once the first screen shows: {route, el}. Loads the shared moments and the look, then listens for the hooks. */
  async start({ route, el }) {
    if (deps) return;
    deps = {};
    listenPointer();
    motionStyle();
    shared = await import('./moments.js').catch((e) => { console.warn('[motion] moments.js did not load:', e.message); return null; });
    document.addEventListener('visibilitychange', () => { last = 0; governor.reset(); wake(); });
    if (globalThis.matchMedia) { const m = matchMedia('(prefers-reduced-motion: reduce)'); if (m.addEventListener) m.addEventListener('change', () => motion.refresh()); }
    const now = motion.pending || { route, el };
    motion.pending = null;
    motion.ready = true;
    await onScreen(now.route, now.el, { fresh: true });
    drainMoments(onMoment);
    watchQr();
  },
  /** main.js, after each render. */
  screen(route, el, info) { if (!motion.ready) { motion.pending = { route, el }; return; } onScreen(route, el, info); },
  /** The level or the look changed without a new screen. */
  refresh() { if (screen) { const s = screen; screen = null; s.ac.abort(); onScreen(s.route, s.el, { fresh: true }); } },
  /** Hold the quality (a presenter on a slow machine, or a screenshot script). */
  pin(on = true) { pinned = on; if (on && quality < 2) { quality = 2; motion.refresh(); } },
  /** What runs now, for checks. */
  report: () => ({ level: level(), quality, look: lookId, stage: stage ? stage.state() : null, moments: [...running.keys()], loops: subs.size, particles: sky ? sky.list.length : 0, pointer: { ...pointer } }),
  play: (name, el, info) => runMoment(name, el, info || {}),
  api: (signal, info) => { listenPointer(); return apiFor(signal, info); },
  loadLook,
  ready: false,
  pending: null,
  /** While the opening title plays: a promise that resolves when the page comes into view; else null. */
  opening: null,
};
export default motion;
