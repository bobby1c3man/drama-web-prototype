// The moments every look shares, with each look's palette: cards that lean, sections that rise as they come in, episode tiles in a diagonal stagger, the paywall deal with one gold sweep and a price that lands whole, the QR of light, the like burst, and the welcome. A look's own moment of the same name replaces the default.
import { qrCells } from './motion.js';

/** Wait for the opening title to uncover the page, when one plays. */
const uncovered = (api) => (api.info.opening ? api.info.opening : Promise.resolve());

/** Every screen: tilt and reveals. seg is the route's first segment. */
export function common(seg, el, api) {
  const { signal } = api;
  if (seg === 'home') {
    api.tilt(el, { target: '.card__poster', within: '.card', signal });
    api.reveal(el.querySelectorAll('.rail'), { items: '.rail__item', step: 55, y: 34, scale: 0.94, duration: 760, signal });
    api.reveal(el.querySelectorAll('.home-rows__grid li, .wall__item, .home-wall__item'), { y: 30, scale: 0.95, duration: 700, signal });
    api.reveal(el.querySelectorAll('.max-band, [data-reveal]'), { y: 28, duration: 760, signal });
  } else if (seg === 'series') {
    api.tilt(el, { target: '.series__poster', max: 7, lift: 1.015, signal });
    api.stagger(el.querySelectorAll('.series__info > *:not(.series__cta)'), { y: 14, step: 38, duration: 520, delay: 90, signal });
    api.reveal(el.querySelectorAll('[data-reveal]'), { y: 28, signal });
  }
}

/** Episode tiles come in on the diagonal; only the ones on screen move. */
export async function episodes(el, api) {
  await api.unheld(api.signal);
  const cells = [...el.querySelectorAll('.ep-cell')].map((c) => [c, c.getBoundingClientRect()]).filter(([, r]) => r.width && r.bottom > 0 && r.top < window.innerHeight * (el.closest('.sheet') ? 2.1 : 1.1)); // a sheet may still be below the edge, rising
  if (!cells.length) return;
  const x0 = Math.min(...cells.map(([, r]) => r.left));
  const y0 = Math.min(...cells.map(([, r]) => r.top));
  const step = cells[0][1].width || 48;
  for (const [c, r] of cells) {
    const d = (r.left - x0) / step + (r.top - y0) / step;
    api.animate(c, [{ opacity: 0, transform: 'translateY(16px) scale(.72)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: Math.min(d * 26, 420), easing: 'cubic-bezier(.2,1.3,.4,1)' }, { signal: api.signal });
  }
}

/** Plans are dealt in, one sweep of gold crosses the leading plan, and its price lands whole. */
export async function paywall(el, api, { from = 'translate3d(0,72px,0) rotateX(-32deg) scale(.93)', step = 95, sweep = true } = {}) {
  const { signal } = api;
  await api.unheld(signal);
  if (signal.aborted) return;
  const art = el.querySelector('.pw-head__art');
  api.animate(art, [{ opacity: 0, transform: 'perspective(600px) rotateY(-160deg) scale(.5)' }, { opacity: 1, transform: 'none' }], { duration: 900, delay: 60 }, { signal });
  api.stagger(el.querySelectorAll('.pw-head__text > *'), { y: 16, step: 45, duration: 480, delay: 80, signal });
  const plans = [...el.querySelectorAll('.pw-plan')];
  plans.forEach((p, i) => api.animate(p, [{ opacity: 0, transform: `perspective(900px) ${from}`, transformOrigin: '50% 100%' }, { opacity: 1, transform: 'perspective(900px)', transformOrigin: '50% 100%' }], { duration: 640, delay: 150 + i * step, easing: 'cubic-bezier(.18,1.12,.36,1)' }, { signal }));
  api.stagger(el.querySelectorAll('.pw-coins, .pw-terms, .pw-signin'), { y: 18, step: 50, duration: 480, delay: 200 + plans.length * step, signal });
  const lead = el.querySelector('.pw-plan--anchor') || plans[0];
  if (!lead) return;
  // The price lands whole: it never counts through amounts that nobody charges.
  const amount = lead.querySelector('.pw-plan__amount');
  if (amount) api.animate(amount, [{ opacity: 0, transform: 'translate3d(0,-10px,0) scale(1.22)', transformOrigin: '0 60%' }, { opacity: 1, transform: 'none', transformOrigin: '0 60%' }], { duration: 460, delay: 170, easing: 'cubic-bezier(.18,1.12,.36,1)' }, { signal });
  const struck = lead.querySelector('.pw-plan__struck');
  if (struck) api.animate(struck, [{ opacity: 0 }, { opacity: 1 }], { duration: 320, delay: 380 }, { signal }); // after the price it compares with
  if (!sweep) return;
  await api.wait(900, signal);
  if (signal.aborted || !lead.isConnected) return;
  const s = api.h('span', { class: 'm-sweep', 'aria-hidden': 'true' });
  if (getComputedStyle(lead).position === 'static') lead.style.position = 'relative';
  lead.append(s);
  const r = lead.getBoundingClientRect();
  api.burst({ x: r.right - 40, y: r.top + 24, kind: 'sparks', count: 14, speed: 260, delay: 520, colors: api.palette.sparks, signal });
  setTimeout(() => s.remove(), 1100);
}

/** The welcome sheet after the unlock: the mark lands, the lines follow. */
export async function welcome(el, api) {
  await api.unheld(api.signal);
  api.animate(el.querySelector('.wl-art'), [{ opacity: 0, transform: 'perspective(600px) rotateY(-200deg) scale(.4)' }, { opacity: 1, transform: 'none' }], { duration: 1000 }, { signal: api.signal });
  api.stagger(el.querySelectorAll('.wl-copy > *, .wl-actions > *, .wl-access, .wl-order, .wl-byhand, .wl-qr'), { y: 18, step: 55, duration: 520, delay: 90, signal: api.signal });
}

/** A like: hearts leave the button, and it springs back. */
export function like({ x, y, el }, api) {
  api.burst({ x, y, kind: 'hearts', count: 16, angle: x > window.innerWidth * 0.7 ? -118 : -90, spread: 76, speed: 420, // from the rail they lean into the picture, not off the edge
    colors: api.palette.hearts, signal: api.signal });
  api.burst({ x, y, kind: 'sparks', count: 12, speed: 260, colors: api.palette.sparks, signal: api.signal });
  api.animate(el, [{ transform: 'scale(.6)' }, { transform: 'scale(1.35)', offset: 0.4 }, { transform: 'none' }], { duration: 520 }, { signal: api.signal });
}

const svgText = new Map();
function textOf(src) {
  if (!svgText.has(src)) svgText.set(src, fetch(src).then((r) => (r.ok ? r.text() : '')).catch(() => ''));
  return svgText.get(src);
}

/**
 * The QR of light: points of light fly in and land on the code's own cells. The real code sits underneath, untouched and readable, the
 * whole time: cells not landed yet are only washed a little lighter,
 * and points crossing the code are smaller than a cell, so a scan works at any moment (shots/motion/engine/t-qr.mjs decodes the frames). Then the canvas goes.
 */
export async function qr(card, api, { duration = 1500 } = {}) {
  const { signal } = api;
  const code = card.matches('img, svg') ? card : card.querySelector('img[src*="qr"], svg[viewBox]:not(.icon), img[src$=".svg"]');
  if (!code) return;
  const data = qrCells(code.tagName.toLowerCase() === 'img' ? await textOf(code.currentSrc || code.src) : code.outerHTML);
  if (!data || signal.aborted) return;
  await api.unheld(signal);
  const box = () => code.getBoundingClientRect();
  let r = box();
  if (!r.width) return;
  const sheet = card.closest('.sheet-root');
  const host = api.layer({ over: !!sheet, className: 'm-layer--qr', signal });
  const M = Math.min(170, r.width * 1.1); // room around the code for the flight
  const dpr = api.maxDpr();
  const size = r.width + M * 2;
  const canvas = api.h('canvas', { class: 'm-qr', width: Math.round(size * dpr), height: Math.round(size * dpr), style: `width:${size}px;height:${size}px` });
  host.append(canvas);
  const g = canvas.getContext('2d');
  const colors = api.palette.points || ['#E3243B', '#FF5C6F', '#C20017', '#7A000F'];
  const ink = api.palette.pointsInk || '#7A000F'; // the landed cell's color before it is plain black: dark enough to scan
  const u = r.width / data.size;
  // The brand mark over the middle of the code stays clear.
  const mark = [...card.querySelectorAll('[class*="mark"], [class*="logo"]')].map((e) => e.getBoundingClientRect()).find((m) => m.width && m.width < r.width * 0.5);
  const mid = data.size / 2;
  const pts = data.cells.filter(([x, y]) => !mark || !(r.left + (x + 0.5) * u > mark.left && r.left + (x + 0.5) * u < mark.right && r.top + (y + 0.5) * u > mark.top && r.top + (y + 0.5) * u < mark.bottom)).map(([cx, cy], i) => {
    const a = Math.atan2(cy - mid, cx - mid) + (Math.random() - 0.5) * 1.3;
    const far = r.width * (0.62 + Math.random() * 0.42);
    const d = Math.hypot(cx - mid, cy - mid) / mid;
    return { cx, cy, sx: M + r.width / 2 + Math.cos(a) * far, sy: M + r.width / 2 + Math.sin(a) * far, turn: (Math.random() < 0.5 ? -1 : 1) * (18 + Math.random() * 46), at: 0.06 + 0.42 * d * 0.7 + Math.random() * 0.2, len: 0.34 + Math.random() * 0.14, c: colors[i % colors.length] };
  });
  const S = r.width / data.size;
  await api.tween(duration, (p) => {
    r = box();
    canvas.style.transform = `translate3d(${r.left - M}px, ${r.top - M}px, 0)`;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, size, size);
    // 1. wash the cells still waiting for their light
    g.fillStyle = `rgba(255,255,255,${0.30 * Math.min(1, p * 9)})`;
    for (const q of pts) if (p < q.at + q.len) g.fillRect(M + q.cx * S, M + q.cy * S, S + 0.3, S + 0.3);
    // 2. cells just landed glow, then turn black
    for (const q of pts) {
      const k = (p - q.at - q.len) / 0.16;
      if (k < 0 || k > 1) continue;
      g.globalAlpha = 1 - k; g.fillStyle = ink;
      const z = S * (1 + 0.22 * (1 - k)); g.fillRect(M + (q.cx + 0.5) * S - z / 2, M + (q.cy + 0.5) * S - z / 2, z, z);
    }
    g.globalAlpha = 1;
    // 3. the points in flight
    for (const q of pts) {
      const k = (p - q.at) / q.len;
      if (k <= 0 || k >= 1) continue;
      const e = 1 - (1 - k) ** 3;
      const tx = M + (q.cx + 0.5) * S, ty = M + (q.cy + 0.5) * S;
      const dx = tx - q.sx, dy = ty - q.sy, L = Math.hypot(dx, dy) || 1, bend = Math.sin(e * Math.PI) * q.turn;
      const x = q.sx + dx * e - (dy / L) * bend, y = q.sy + dy * e + (dx / L) * bend;
      const inside = x > M - S * 2 && y > M - S * 2 && x < M + r.width + S * 2 && y < M + r.width + S * 2;
      const z = S * (inside ? 0.26 : 0.46);
      g.fillStyle = q.c;
      if (!inside) { g.globalAlpha = Math.min(1, k * 6) * 0.22; g.beginPath(); g.arc(x, y, z * 3.4, 0, 6.3); g.fill(); }
      g.globalAlpha = Math.min(1, k * 6) * (inside ? 0.75 : 1); g.beginPath(); g.arc(x, y, z, 0, 6.3); g.fill();
    }
    g.globalAlpha = 1;
  }, { signal, easing: (t) => t });
  host.remove();
}

export const defaults = { paywall, welcome, qr, like };
