// Marquee's motion, one theater sign: warm bulbs race round the window and shrink onto the billboard while the neon logo flies to the header; the same bulbs frame the billboard, the poster, the Top 10, and the locked picture; the lock puts them out from the foot up until one is left over the star; the unlock lights them all and the lightbox above. Bulbs are drawn on small canvases that stop drawing whenever nothing on them changes.
import { logoStrokes } from '../core/opener.js';

const WARM = ['#FFF3DA', '#FFD27A', '#CBBEFF', '#FFFFFF', '#FF5C6F'];
const mix = (a, b, k) => a + (b - a) * k;
const span = (p, a, b) => Math.min(1, Math.max(0, (p - a) / (b - a)));
const smooth = (t) => t * t * (3 - 2 * t);

// ---------- the bulb ----------

function sprite(size, draw) { const c = document.createElement('canvas'); c.width = c.height = size; draw(c.getContext('2d'), size / 2); return c; }
const radial = (g, x, y, r0, r, stops) => { const d = g.createRadialGradient(x, y, r0, x, y, r); for (const [k, v] of stops) d.addColorStop(k, v); g.fillStyle = d; };
let art = null;
const sprites = () => art || (art = {
  // cold: a glass ball in a brass cup, with its wire showing
  off: sprite(64, (g, m) => {
    radial(g, m, m, 0, 30, [[0, '#4A3426'], [0.62, '#2C2024'], [0.80, '#120C14'], [0.86, '#6B4E33'], [0.95, '#2A1C18'], [1, 'rgba(20,12,16,0)']]); g.beginPath(); g.arc(m, m, 30, 0, 7); g.fill();
    g.strokeStyle = 'rgba(222,160,96,.75)'; g.lineWidth = 2.2; g.beginPath(); g.moveTo(m - 9, m + 5); g.quadraticCurveTo(m - 5, m - 8, m, m + 1); g.quadraticCurveTo(m + 5, m - 8, m + 9, m + 5); g.stroke();
    radial(g, m - 9, m - 11, 0, 9, [[0, 'rgba(255,255,255,.55)'], [1, 'rgba(255,255,255,0)']]); g.beginPath(); g.arc(m - 9, m - 11, 9, 0, 7); g.fill();
  }),
  // ember: the wire glows red before the glass fills with light, and after
  ember: sprite(64, (g, m) => { radial(g, m, m + 1, 0, 26, [[0, '#FFC070'], [0.22, 'rgba(255,122,32,.95)'], [0.6, 'rgba(196,48,10,.45)'], [1, 'rgba(140,20,0,0)']]); g.fillRect(0, 0, 64, 64); }),
  on: sprite(64, (g, m) => { radial(g, m, m, 0, 31, [[0, '#FFFFFF'], [0.34, '#FFF9EA'], [0.60, '#FFE2A2'], [0.80, '#FFB24C'], [0.90, 'rgba(255,148,44,.55)'], [1, 'rgba(255,140,40,0)']]); g.fillRect(0, 0, 64, 64); }),
  glow: sprite(128, (g, m) => { radial(g, m, m, 0, 64, [[0, 'rgba(255,214,146,.80)'], [0.13, 'rgba(255,186,96,.46)'], [0.34, 'rgba(255,150,70,.15)'], [0.65, 'rgba(236,120,96,.045)'], [1, 'rgba(200,100,140,0)']]); g.fillRect(0, 0, 128, 128); }),
});

/** Bulb places along a rounded rectangle, clockwise from the middle of the top edge; the count is a multiple of three, so a chase closes. */
function ring({ x, y, w, h, r = 0 }, gap, count = 0) {
  const seg = [[w / 2 - r, 0], [r * Math.PI / 2, 1], [h - 2 * r, 0], [r * Math.PI / 2, 1], [w - 2 * r, 0], [r * Math.PI / 2, 1], [h - 2 * r, 0], [r * Math.PI / 2, 1], [w / 2 - r, 0]];
  const L = seg.reduce((a, s) => a + s[0], 0), n = count || Math.max(12, Math.round(L / gap / 6) * 6), pts = [];
  for (let i = 0; i < n; i++) {
    let d = (L * i) / n, k = 0, a = 0, px = x + w / 2, py = y;
    while (k < 8 && d > seg[k][0]) { d -= seg[k][0]; const len = seg[k][0]; if (seg[k][1]) { const cx = px - Math.sin(a) * r, cy = py + Math.cos(a) * r; a += Math.PI / 2; px = cx + Math.sin(a) * r; py = cy - Math.cos(a) * r; } else { px += Math.cos(a) * len; py += Math.sin(a) * len; } k += 1; }
    if (seg[k][1] && r) { const cx = px - Math.sin(a) * r, cy = py + Math.cos(a) * r, b = a + d / r; pts.push([cx + Math.sin(b) * r, cy - Math.cos(b) * r]); } else pts.push([px + Math.cos(a) * d, py + Math.sin(a) * d]);
  }
  return pts;
}
const line = (x0, x1, y, gap) => { const n = Math.max(6, Math.round((x1 - x0) / gap / 3) * 3); return Array.from({ length: n }, (_, i) => [x0 + ((x1 - x0) * (i + 0.5)) / n, y]); };

/**
 * A canvas of bulbs over host. want[i] is each bulb's aim (0 to 1): the light follows with the lag of a hot wire, quick to light and slow to cool.
 * program(time, sign), when given, sets the aims. It draws only while something changes, and only while it is on screen.
 */
function sign(host, api, pts, { r = 4.5, className = '', program = null, box = null, before = null } = {}) {
  const canvas = api.h('canvas', { class: ['m-scene', 'mq-bulbs', className], 'aria-hidden': 'true' });
  if (before) host.insertBefore(canvas, before); else host.append(canvas);
  const b = box || { x: 0, y: 0, w: host.clientWidth || innerWidth, h: host.clientHeight || innerHeight };
  if (box) canvas.style.cssText = `left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px;right:auto;bottom:auto`;
  const dpr = api.maxDpr();
  canvas.width = Math.round(b.w * dpr); canvas.height = Math.round(b.h * dpr);
  const g = canvas.getContext('2d'), n = pts.length, want = new Float32Array(n), now = new Float32Array(n), s = sprites();
  const each = Float32Array.from({ length: n }, () => 0.90 + Math.random() * 0.10); // no two bulbs are quite the same
  const o = { n, pts, want, now, r, alpha: 1, canvas, dirty: true, t: 0, program };
  let seen = true;
  const io = typeof IntersectionObserver === 'function' ? new IntersectionObserver(([e]) => { seen = e.isIntersecting; }) : null;
  if (io) io.observe(canvas);
  const stop = api.onFrame((dt) => {
    if (!canvas.isConnected) { o.stop(); return; }
    if (!seen) return;
    o.t += dt;
    if (o.program) o.program(o.t, o);
    const up = 1 - Math.exp(-dt * 24), down = 1 - Math.exp(-dt * 7.5);
    let moved = o.dirty;
    for (let i = 0; i < n; i++) { const d = want[i] - now[i]; if (d > 0.006 || d < -0.006) { now[i] += d * (d > 0 ? up : down); moved = true; } }
    if (!moved) return;
    o.dirty = false;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, canvas.width, canvas.height);
    if (o.alpha <= 0.003) return;
    g.setTransform(dpr, 0, 0, dpr, -b.x * dpr, -b.y * dpr);
    const R = o.r;
    g.globalAlpha = o.alpha;
    for (const [x, y] of o.pts) g.drawImage(s.off, x - R * 1.25, y - R * 1.25, R * 2.5, R * 2.5);
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < n; i++) { const v = now[i] * each[i]; if (v < 0.02) continue; const [x, y] = o.pts[i], z = R * (7 + 4 * v); g.globalAlpha = Math.pow(v, 1.5) * 0.85 * o.alpha; g.drawImage(s.glow, x - z, y - z, z * 2, z * 2); }
    g.globalCompositeOperation = 'source-over';
    for (let i = 0; i < n; i++) {
      const v = now[i] * each[i]; if (v < 0.02) continue; const [x, y] = o.pts[i];
      if (v < 0.75) { g.globalAlpha = Math.min(1, v * 3.2) * o.alpha; g.drawImage(s.ember, x - R * 1.35, y - R * 1.35, R * 2.7, R * 2.7); }
      const z = R * 1.45; g.globalAlpha = Math.min(1, Math.pow(v, 1.7) * 1.15) * o.alpha; g.drawImage(s.on, x - z, y - z, z * 2, z * 2);
    }
    g.globalAlpha = 1;
  }, { signal: api.signal });
  o.stop = () => { stop(); if (io) io.disconnect(); };
  if (api.signal) api.signal.addEventListener('abort', () => { o.stop(); canvas.remove(); }, { once: true });
  /** Lights running round with a tail; k of them at once. */
  o.run = (at, { tail = 0.12, k = 2, floor = 0, top = 1 } = {}) => { for (let i = 0; i < n; i++) { const d = (((at - i / n) * k) % 1 + 1) % 1; want[i] = Math.max(floor, d < tail * k ? top * (1 - d / (tail * k)) : 0); } };
  /** The classic chase: every third bulb, one step on. */
  o.chase = (step, lo = 0.25, hi = 1) => { for (let i = 0; i < n; i++) want[i] = (((i - step) % 3) + 3) % 3 === 0 ? hi : lo; };
  o.all = (v) => want.fill(v);
  /** How far a bulb is from the middle of the top, 0 to 1, along either side. */
  o.far = (i) => 1 - Math.abs(1 - (2 * i) / n);
  return o;
}

/** The house rhythm at rest: full light, then every nine seconds a few steps of the chase and one light running round. No bulb blinks more than twice a second. */
const STEP = 0.18;
const house = (level = 0.86, first = 0.2) => (t, s) => {
  const c = (t + 9 - first) % 9;
  if (c < STEP * 9) { s.chase(Math.floor(c / STEP), 0.34, 1); return; }
  if (c < STEP * 9 + 2.4) { const at = (c - STEP * 9) / 2.4; for (let i = 0; i < s.n; i++) { const d = ((((at - i / s.n) * 2) % 1) + 1) % 1; s.want[i] = d < 0.22 ? mix(1, 0.55, d / 0.22) : level * mix(0.62, 1, span(d, 0.22, 0.6)); } return; }
  s.all(level);
};

// ---------- the billboard's frame: the same places for the opening and the home ----------

/** Where the billboard's bulbs hang, in the hero's own pixels: round the whole board on desktop, round the title's panel on phones. */
function boardOf(root) {
  const hero = root.querySelector('.bb-hero'), phone = innerWidth < 768;
  const el = hero && hero.querySelector(phone ? '.bb-hero__panel' : '.bb-hero__stage');
  if (!el) return null;
  const a = hero.getBoundingClientRect(), b = el.getBoundingClientRect(), out = phone ? 0 : 13;
  if (b.width < 100) return null;
  return { hero, at: a, phone, r: phone ? 3.6 : 5, gap: phone ? 22 : 27, rect: { x: b.left - a.left - out, y: b.top - a.top - out, w: b.width + out * 2, h: b.height + out * 2, r: (parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0) + out } };
}

// ---------- 1. the opening ----------

let landed = false; // the opening's bulbs are in the billboard's places

const opener = {
  play(root, api) {
    const { h, signal } = api;
    landed = false;
    const phone = api.isPhone(), W = innerWidth, H = innerHeight;
    root.style.background = '#0B0812';
    const lw = phone ? 292 : Math.min(620, W * 0.46);
    const wall = h('div', { style: 'position:absolute;inset:0;opacity:0;background:radial-gradient(58% 40% at 50% 48%,rgba(214,8,40,.50),rgba(104,64,210,.30) 48%,rgba(12,9,20,0) 100%)' });
    const spill = h('div', { style: `position:absolute;inset:0;opacity:0;box-shadow:inset 0 0 ${phone ? 90 : 170}px rgba(255,160,70,.42),inset 0 0 ${phone ? 26 : 44}px rgba(255,196,120,.30)` });
    const off = logoStrokes({ width: lw, color: '#352C4B', stroke: 46 });
    const halo = logoStrokes({ width: lw, color: '#FF1F42', stroke: 50 }), tube = logoStrokes({ width: lw, color: '#FF4A60', stroke: 40 }), hot = logoStrokes({ width: lw, color: '#FFECE6', stroke: 15 });
    halo.el.style.filter = `blur(${phone ? 12 : 20}px)`;
    for (const x of [halo, tube, hot]) { x.el.style.cssText += ';position:absolute;inset:0;opacity:0'; }
    const logo = h('div', { style: 'position:relative;transform-origin:0 0' }, off.el, halo.el, tube.el, hot.el);
    root.append(wall, spill, h('div', { class: 'm-open__center' }, logo));
    const lit = (v) => { tube.el.style.opacity = String(v); hot.el.style.opacity = String(v * v); halo.el.style.opacity = String(v); wall.style.opacity = String(v); };
    const in0 = phone ? 13 : 20;
    const board = boardOf(document);
    if (board) board.hero.dataset.bulbs = 'on'; // the frame on its way is the billboard's own
    const page = board ? ring({ ...board.rect, x: board.rect.x + board.at.left, y: board.rect.y + board.at.top }, board.gap) : null;
    const from = ring({ x: in0, y: in0, w: W - in0 * 2, h: H - in0 * 2, r: phone ? 34 : 18 }, phone ? 26 : 34, page ? page.length : 0);
    const r0 = phone ? 4.6 : 7;
    const s = sign(root, api, from, { r: r0 });
    const finished = (async () => {
      // one clock: a bulb wakes over the middle, two lights race down both sides and round, the neon catches, everything holds
      await api.tween(1500, (p) => {
        const ms = p * 1640;
        if (ms < 1000) {
          const reach = span(ms, 0, 520) ** 1.7, lap = 1.15 * span(ms, 300, 1000) ** 1.25, floor = 0.42 * smooth(span(ms, 420, 1000));
          for (let i = 0; i < s.n; i++) { const f = s.far(i); const head = reach > 0 && f <= reach ? Math.max(0.10, 1 - (reach - f) * 4.2) : 0; const d = ((((lap - i / s.n) * 2) % 1) + 1) % 1; const run = ms > 300 ? Math.max(0, 1 - d / 0.30) * span(ms, 300, 480) : 0; s.want[i] = Math.max(floor, head * (1 - span(ms, 420, 640)), run); }
        } else if (ms < 1140) s.all(1); else if (ms < 1640) s.chase(Math.floor((ms - 1140) / 170), 0.5, 1);
        // a neon tube starts: a short try, a gap, and then it holds
        lit(ms < 640 ? 0 : ms < 720 ? 0.55 : ms < 900 ? 0.10 : span(ms, 900, 990));
        spill.style.opacity = String(0.9 * span(ms, 500, 1050));
      }, { signal, easing: (t) => t });
      if (signal.aborted) return;
      s.all(1); lit(1);
      // the frame shrinks onto the billboard, and the neon flies up to be the header's logo
      const to = document.querySelector('.chrome-header__logo img');
      const a = logo.getBoundingClientRect(), b = to && to.getBoundingClientRect();
      if (b && b.width) to.style.opacity = '0';
      const show = () => { if (to) to.style.opacity = ''; };
      signal.addEventListener('abort', show, { once: true });
      root.style.background = 'transparent';
      const dark = h('div', { style: 'position:absolute;inset:0;background:#0B0812' });
      root.prepend(dark);
      api.uncover();
      await api.tween(680, (p) => {
        const k = api.ease.inOut(p), z = page ? k : 0;
        dark.style.opacity = String(1 - smooth(span(p, 0.02, 0.62))); wall.style.opacity = String(1 - span(p, 0, 0.5)); spill.style.opacity = String(0.9 * (1 - span(p, 0, 0.55)));
        if (page) { s.pts = from.map(([x, y], i) => [mix(x, page[i][0], z), mix(y, page[i][1], z)]); s.r = mix(r0, board.r, z); }
        if (p > 0.94) landed = true;
        s.dirty = true; s.alpha = page ? 1 : 1 - k;
        if (b && b.width) { const q = api.ease.inOut(span(p, 0, 0.92)); logo.style.transform = `translate(${((b.left - a.left) * q).toFixed(1)}px, ${((b.top - a.top) * q - Math.sin(q * Math.PI) * 30).toFixed(1)}px) scale(${mix(1, b.width / a.width, q).toFixed(4)})`; hot.el.style.opacity = String(1 - span(p, 0.55, 0.95)); halo.el.style.opacity = String(1 - span(p, 0.5, 0.95)); off.el.style.opacity = '0'; } else logo.style.opacity = String(1 - k);
      }, { signal, easing: (t) => t });
      show();
    })();
    return { finished, skip() {} };
  },
};

// ---------- 2 and 9. the home: the billboard, the Top 10 as a sign being hung ----------

/** Bulbs along the top and foot of a band. CSS paints the same bulbs still where this does not run. */
function strips(el, api, { gap = 26, r = 4, delay = 0, level = 0.86 } = {}) {
  if (!el || el.dataset.bulbs === 'on') return;
  const w = el.clientWidth, hh = el.clientHeight, G = 34;
  el.dataset.bulbs = 'on';
  for (const foot of [false, true]) {
    const y = foot ? hh : 0;
    const prog = house(level, 1.6);
    sign(el, api, foot ? line(0, w, y, gap).reverse() : line(0, w, y, gap), { r, box: { x: 0, y: y - G, w, h: G * 2 }, program: (t, s) => { const u = t - delay; if (u < 0.9) { const at = span(u, 0, 0.8) * 1.15; for (let i = 0; i < s.n; i++) s.want[i] = i / s.n < at ? (at - i / s.n < 0.12 ? 1 : level) : 0; } else prog(u, s); } });
  }
  api.signal.addEventListener('abort', () => { delete el.dataset.bulbs; }, { once: true });
}

/** The Top 10 comes down on its rods, swings, and settles; then each number's neon catches. */
function hang(top, api, { drop = true } = {}) {
  const { signal } = api;
  strips(top, api);
  const items = [...top.querySelectorAll('.bb-top__item')].filter((e) => { const q = e.getBoundingClientRect(); return q.left < innerWidth + 40 && q.right > 0; });
  items.forEach((li, i) => {
    const way = i % 2 ? -1 : 1, card = li.querySelector('.card'), num = li.querySelector('.bb-top__num'), delay = 120 + i * 95;
    const at = (deg, y = 0) => `translate3d(0, ${y}px, 0) rotate(${deg * way}deg)`;
    api.animate(card, [drop ? { transform: at(0, -90), opacity: 0 } : { transform: 'none', opacity: 1 }, { transform: at(-3.4, drop ? 6 : 0), opacity: 1, offset: 0.20 }, { transform: at(2.6), offset: 0.38 }, { transform: at(-1.6), offset: 0.55 }, { transform: at(0.9), offset: 0.71 }, { transform: at(-0.4), offset: 0.85 }, { transform: 'none', opacity: 1 }], { duration: 1500, delay, easing: 'cubic-bezier(.35,0,.3,1)' }, { signal });
    api.animate(num, [{ opacity: drop ? 0.10 : 1 }, { opacity: 0.85, offset: 0.16 }, { opacity: 0.25, offset: 0.34 }, { opacity: 1, offset: 0.62 }, { opacity: 1 }], { duration: 760, delay: delay + 420, easing: 'linear' }, { signal });
  });
}

async function home(root, api) {
  const { signal } = api;
  const opened = !!api.info.opening;
  const b = boardOf(root);
  let s = null;
  const light = () => {
    if (signal.aborted) return;
    const q = boardOf(root) || b;
    if (!q) return;
    if (s) { s.stop(); s.canvas.remove(); }
    const M = 60, box = { x: Math.max(0, q.rect.x - M), y: Math.max(0, q.rect.y - M) };
    box.w = Math.min(q.at.width, q.rect.x + q.rect.w + M) - box.x; box.h = Math.min(q.at.height, q.rect.y + q.rect.h + M) - box.y;
    q.hero.dataset.bulbs = 'on';
    s = sign(q.hero, api, ring(q.rect, q.gap), { r: q.r, box, className: 'mq-bulbs--board' });
    s.wide = innerWidth;
  };
  if (opened) await Promise.race([api.info.opening, api.wait(2600, signal)]);
  let first = true; // on screen already: it only sways, unless the opening still covers it
  setTimeout(() => { first = false; }, 400);
  api.reveal(root.querySelectorAll('.bb-top'), { onShow: (el) => hang(el, api, { drop: opened || !first }), signal });
  api.reveal(root.querySelectorAll('.mk-app__panel'), { onShow: (el) => strips(el, api, { gap: 28, delay: 0.35 }), signal });
  light();
  if (s) {
    s.now.fill(opened ? 1 : 0.86); // lit from the first frame: the page's own still bulbs were
    s.program = house(0.86, opened ? 2.8 : 0.7);
    if (opened) { // the opening's own bulbs are still on their way here: these wait, lit, until those land
      const c = s.canvas; let t = 0; c.style.visibility = 'hidden';
      const stop = api.onFrame((dt) => { t += dt; if (t > 1.2 || landed || !document.querySelector('.m-open')) { c.style.visibility = ''; stop(); } }, { signal });
    }
    const re = () => { if (s && s.wide === innerWidth) return; const p = house(0.86, 3); light(); s.now.fill(0.86); s.program = p; }; // a phone's bars change only the height: nothing to do
    addEventListener('resize', re, { signal });
  }
  signal.addEventListener('abort', () => { if (b) delete b.hero.dataset.bulbs; }, { once: true });
}

/** The series page's poster stands in a lit case (desktop, where the whole poster shows). */
function series(root, api) {
  const p = root.querySelector('.series__poster');
  if (!p || innerWidth < 768) return;
  const w = p.clientWidth, h = p.clientHeight, o = 12;
  p.dataset.bulbs = 'on';
  const s = sign(p, api, ring({ x: -o, y: -o, w: w + o * 2, h: h + o * 2, r: 16 + o }, 25), { r: 4, box: { x: -56, y: -56, w: w + 112, h: h + 112 } });
  s.now.fill(0.84); s.program = house(0.84, 0.9);
}

// ---------- 5. the lock: the sign goes dark from the foot up ----------

const gateRing = (host, phone) => ring({ x: 13, y: 13, w: host.clientWidth - 26, h: host.clientHeight - 26, r: phone ? 30 : 10 }, 27);

async function lock(gate, api) {
  const { signal } = api;
  api.beat(1180);
  const bg = gate.querySelector('.pl-gate__bg'), shade = gate.querySelector('.pl-gate__shade'), body = gate.querySelector('.pl-gate__body');
  const host = api.layer({ host: gate, signal });
  shade.after(host);
  // The dark climbs with the bulbs: its soft top edge is level with the last one still lit.
  const dark = api.h('div', { style: 'position:absolute;left:0;right:0;top:-30%;height:160%;background:linear-gradient(to bottom,rgba(9,6,16,0) 0,rgba(9,6,16,.90) 24%,rgba(9,6,16,.90) 100%);transform:translateY(100%)' });
  const last = api.h('div', { style: 'position:absolute;inset:0;opacity:0;background:radial-gradient(46% 40% at 50% 0,rgba(255,206,140,.50),rgba(255,160,90,.16) 48%,rgba(255,150,90,0))' });
  host.append(dark, last);
  api.animate(bg, [{ filter: 'blur(0px) saturate(1.15) brightness(1.05)' }, { filter: 'blur(2px) saturate(.6) brightness(.8)', offset: 0.45 }, { filter: 'blur(12px) saturate(.12) brightness(.42)' }], { duration: 1000, easing: 'ease-in' }, { signal });
  api.animate(shade, [{ opacity: 0 }, { opacity: 1 }], { duration: 1000, easing: 'ease-in' }, { signal });
  api.animate(body, [{ opacity: 0, transform: 'translateY(34px) scale(.95)' }, { opacity: 1, transform: 'none' }], { duration: 620, delay: 800 }, { signal });
  [...body.children].forEach((p, i) => api.animate(p, [{ opacity: 0, transform: i ? 'translateY(16px)' : 'perspective(600px) rotateY(-150deg) scale(.5)' }, { opacity: 1, transform: 'none' }], { duration: i ? 460 : 760, delay: 820 + i * 60 }, { signal }));
  const s = sign(host, api, gateRing(host, api.isPhone()), { r: 4.6 });
  s.all(1); s.now.fill(1);
  const jit = Float32Array.from({ length: s.n }, () => (Math.random() - 0.5) * 0.07);
  await api.tween(860, (p) => { // slow first pairs, then a run: each side climbs to the middle of the top
    const line0 = 1.04 - 1.06 * (span(p, 0.10, 1) ** 1.55 * 0.35 + span(p, 0.10, 1) * 0.65);
    for (let i = 0; i < s.n; i++) if (i && s.far(i) + jit[i] > line0) s.want[i] = 0;
    dark.style.transform = `translateY(${(100 * Math.max(0, line0 - 0.12)).toFixed(1)}%)`;
    last.style.opacity = String(smooth(span(p, 0.55, 1)));
  }, { signal, easing: (t) => t });
  if (signal.aborted) return;
  // one bulb is left over the star; it dips as if it would go too, and holds
  let t = 0;
  s.program = (x, o) => { t += 1 / 60; const v = t < 0.16 ? 0.45 : 0.92 + 0.05 * Math.sin(t * 2.1); o.want.fill(0); o.want[0] = v; o.want[1] = o.want[o.n - 1] = 0.12; };
  api.tween(260, (p) => { last.style.opacity = String(1 - 0.35 * Math.sin(p * Math.PI)); }, { signal });
}

// ---------- 6. the paywall: plans fold down like a sign's flaps ----------

const paywall = (el, api) => api.shared.paywall(el, api, { from: 'translate3d(0,-14px,0) rotateX(-82deg)', step: 115 });

// ---------- 7. the unlock: the whole sign lights ----------

async function unlock(el, api) {
  const { signal, h } = api;
  api.beat(1980);
  const html = document.documentElement;
  html.dataset.sky = 'under'; // the confetti falls behind the welcome sheet, never over its words
  const fallen = setInterval(() => { if (!document.querySelector('.m-sky')) { clearInterval(fallen); delete html.dataset.sky; } }, 3000);
  const host = api.layer({ signal });
  const ph = api.isPhone(), W = innerWidth, H = innerHeight;
  const dark = h('div', { style: 'position:absolute;inset:0;background:#0B0812' });
  const last = h('div', { style: 'position:absolute;inset:0;background:radial-gradient(46% 40% at 50% 0,rgba(255,206,140,.42),rgba(255,160,90,.12) 48%,rgba(255,150,90,0))' });
  const wash = h('div', { style: 'position:absolute;inset:0;opacity:0;background:radial-gradient(80% 64% at 50% 46%,rgba(255,206,130,.34),rgba(176,150,255,.18) 62%,rgba(176,150,255,0))' });
  const words = `Episode ${api.info.ep || 9}`;
  const box = h('div', { class: 'mq-lightbox' }, h('span', { class: 'mq-lightbox__glass' }), h('span', { class: 'mq-lightbox__word' }, words));
  host.append(dark, last, wash, h('div', { class: 'mq-lightbox__at' }, box));
  const glass = box.firstChild, i0 = ph ? 13 : 20, i1 = ph ? 37 : 54;
  const a = sign(host, api, ring({ x: i0, y: i0, w: W - i0 * 2, h: H - i0 * 2, r: ph ? 34 : 18 }, ph ? 27 : 36), { r: ph ? 4.8 : 7 });
  const b = sign(host, api, ring({ x: i1, y: i1, w: W - i1 * 2, h: H - i1 * 2, r: ph ? 22 : 8 }, ph ? 25 : 32), { r: ph ? 3.6 : 5 });
  a.now[0] = a.want[0] = 0.9;
  let thrown = false;
  await api.tween(2250, (p) => {
    const ms = p * 2250;
    const reach = span(ms, 90, 620) ** 1.8 * 1.08, in1 = span(ms, 200, 680) ** 1.8 * 1.08; // the lock, backwards: down both sides from the one that stayed
    if (ms < 700) { for (let i = 0; i < a.n; i++) a.want[i] = i === 0 || a.far(i) < reach ? 1 : 0; for (let i = 0; i < b.n; i++) b.want[i] = b.far(i) < in1 ? 1 : 0; }
    else if (ms < 1600) { const st = Math.floor((ms - 700) / 180); a.chase(st, 0.40, 1); b.chase(-st, 0.40, 1); } else { a.all(1); b.all(1); }
    const on = ms < 560 ? 0 : ms < 620 ? 0.6 : ms < 700 ? 0.15 : span(ms, 700, 780); // the tubes behind the lightbox try once, then hold
    glass.style.opacity = String(on);
    if (ms > 700 && !thrown) {
      thrown = true;
      for (const side of [0, 1]) api.burst({ x: side ? W + 10 : -10, y: H * 0.70, kind: 'confetti', count: ph ? 66 : 120, angle: side ? -124 : -56, spread: 42, speed: ph ? 1000 : 1550, over: 220, life: 2.0, colors: WARM, signal });
      const q = box.getBoundingClientRect(); api.burst({ x: q.left + q.width / 2, y: q.top + q.height / 2, kind: 'sparks', count: 44, width: q.width, height: q.height, speed: 560, colors: ['#FFF3DA', '#FFD27A', '#FFB24C'], signal });
    }
    dark.style.opacity = String(1 - 0.22 * on * span(ms, 700, 900) - 0.78 * smooth(span(ms, 900, 1450)));
    last.style.opacity = String(1 - span(ms, 300, 800));
    wash.style.opacity = String(Math.sin(span(ms, 700, 2000) * Math.PI));
    const pop = span(ms, 700, 980), up = api.ease.in(span(ms, 1330, 1760));
    box.style.transform = `translateY(${(-H * 0.75 * up).toFixed(1)}px) rotate(${(-3 * up).toFixed(2)}deg) scale(${(1 + 0.07 * Math.sin(pop * Math.PI)).toFixed(4)})`;
    const out = 1 - smooth(span(ms, 1780, 2250)); if (out < 1) { a.alpha = b.alpha = out; a.dirty = b.dirty = true; }
  }, { signal, easing: (t) => t });
  host.remove();
}

export default {
  id: 'marquee',
  stage: { scene: 'bokeh', params: { u_gold: [1.0, 0.66, 0.30], u_lilac: [0.66, 0.54, 1.0], u_cap: 0.032 } },
  palette: { points: ['#7C5CD6', '#E3243B', '#D9962B', '#A48BF0'], pointsInk: '#3B2A78', hearts: ['#FF5C6F', '#CBBEFF', '#E3243B'], sparks: ['#FFF3DA', '#FFD27A', '#CBBEFF'] },
  opener,
  moments: { home, series, lock, paywall, unlock },
};
