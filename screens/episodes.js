// The episode list the player and the series page share. episodeGrid: a season accordion of numbered cells in four states (default, current, watched, and locked) with the MAX or padlock lock mark, one Tab stop per season and the arrow keys inside it. episodeStrip: one sideways row that starts at the current episode, one Tab stop with the left and right arrows.
import { h, icon, ensureStyle, moment } from '../core/ui.js';
import { seasonRanges, initialOpenSeasons, cellFlags, cellLabelText, gridMove } from './player/logic.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
let seq = 0;

function svg(tag, attrs) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

/** The Figma's "eyes" glyph for the episode playing now. */
function eyes() {
  const s = svg('svg', { viewBox: '0 0 26 18', class: 'ep-cell__eyes', 'aria-hidden': 'true', focusable: 'false' });
  s.append(
    svg('ellipse', { cx: 7.5, cy: 9, rx: 5.6, ry: 7.4, fill: '#fff' }),
    svg('ellipse', { cx: 18.5, cy: 9, rx: 5.6, ry: 7.4, fill: '#fff' }),
    svg('circle', { cx: 9.4, cy: 10.4, r: 2.7, fill: '#111' }),
    svg('circle', { cx: 20.4, cy: 10.4, r: 2.7, fill: '#111' }));
  return s;
}

function lockMarkOf(ctx) {
  const L = (ctx && ctx.layout) || {};
  return L.lockMark === 'padlock' ? 'padlock' : 'max';
}

function snapshot(ctx) {
  try { return ctx.state.get(); } catch { return {}; }
}

function watchedOf(st, series) {
  return new Set((((st && st.watched) || {})[series.id] || []).map(Number));
}

function lockedOf(ctx, series, ep, st) {
  try { return !!ctx.data.isLocked(series, ep, st); } catch { return false; }
}

/**
 * One Tab stop per group of cells (a roving tabindex): the current episode's cell when it is in the group, else the last one
 * focused, else the first. The arrow keys, Home, and End move inside the group; rows follow the grid as laid out.
 */
function rove(group, cells, { rows = true } = {}) {
  let active = null;
  const list = () => cells();
  const columns = (all) => {
    if (!rows || all.length < 2) return 1;
    const top = all[0].offsetTop;
    const n = all.findIndex((c) => c.offsetTop !== top);
    return n === -1 ? all.length : n;
  };
  const place = () => {
    const all = list();
    if (!all.length) return;
    const cur = all.find((c) => c.dataset.current === 'true');
    if (cur) active = cur;
    else if (!active || !all.includes(active)) active = all[0];
    for (const c of all) c.tabIndex = c === active ? 0 : -1;
  };
  group.addEventListener('focusin', (e) => {
    const c = e.target.closest && e.target.closest('.ep-cell');
    if (!c || !group.contains(c)) return;
    active = c;
    for (const x of list()) x.tabIndex = x === c ? 0 : -1;
  });
  group.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (!rows && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) return;
    const all = list();
    const i = all.indexOf(e.target);
    if (i === -1) return;
    const next = gridMove(i, e.key, { count: all.length, cols: columns(all) });
    if (next == null) return;
    e.preventDefault();
    if (next === i) return;
    const c = all[next];
    active = c;
    for (const x of all) x.tabIndex = x === c ? 0 : -1;
    c.focus();
  });
  return place;
}

/** Paint one cell for its flags and the lock mark. */
function paint(cell, ep, f, mark) {
  cell.dataset.current = String(f.current);
  cell.dataset.watched = String(f.watched);
  cell.dataset.locked = String(f.locked);
  cell.setAttribute('aria-label', cellLabelText(ep, f));
  if (f.current) cell.setAttribute('aria-current', 'true'); else cell.removeAttribute('aria-current');
  const lock = f.locked
    ? (mark === 'padlock'
      ? h('span', { class: 'ep-cell__pad', 'aria-hidden': 'true' }, icon('lock'))
      : h('span', { class: 'ep-cell__max', 'aria-hidden': 'true' }, 'MAX'))
    : null;
  const face = f.current ? eyes() : h('span', { class: 'ep-cell__n', 'aria-hidden': 'true' }, String(ep));
  cell.replaceChildren(...(lock ? [face, lock] : [face])); // replaceChildren would print a null as text
}

function makeCell(ep, onPick) {
  return h('button', { class: 'ep-cell t-num', type: 'button', 'data-ep': String(ep), onclick: () => { if (onPick) onPick(ep); } });
}

/**
 * The season accordion: a button header per season ("Season 1 · 40 episodes") with aria-expanded; Season 1 and the
 * current episode's season start open; cells sit in a grid of 6. onPick(ep) fires for every cell, locked ones included.
 * The element also carries setCurrent(ep), refresh(), and cellFor(ep) for a player that keeps it on screen.
 */
export function episodeGrid(ctx, { series, currentEp = null, onPick } = {}) {
  ensureStyle('styles/screens/episodes.css');
  const mark = lockMarkOf(ctx);
  const root = h('div', { class: 'ep-grid', 'data-lock-mark': mark });
  const cells = new Map();
  const heads = new Map();
  let cur = currentEp == null ? null : Number(currentEp);
  if (!series) return root;
  const uid = `epg-${++seq}`;
  const open = new Set(initialOpenSeasons(series, cur));
  const ranges = seasonRanges(series);

  const setOpen = (n, yes) => {
    const x = heads.get(n);
    if (!x) return;
    x.head.setAttribute('aria-expanded', String(yes));
    x.list.hidden = !yes;
  };

  for (const r of ranges) {
    const listId = `${uid}-s${r.n}`;
    const isOpen = open.has(r.n);
    const list = h('div', { class: 'ep-season__cells', id: listId, role: 'group', 'aria-label': `Season ${r.n}, episodes ${r.start} to ${r.end}`, hidden: !isOpen });
    const head = h('button', { class: 'ep-season__head', type: 'button', 'aria-expanded': String(isOpen), 'aria-controls': listId },
      h('span', { class: 'ep-season__label' }, `Season ${r.n} · ${r.count} episodes`),
      icon('chevron-down', { className: 'ep-season__chev' }));
    head.addEventListener('click', () => { setOpen(r.n, head.getAttribute('aria-expanded') !== 'true'); if (!list.hidden) moment('episodes', list); });
    for (let ep = r.start; ep <= r.end; ep++) {
      const c = makeCell(ep, onPick);
      cells.set(ep, c);
      list.append(c);
    }
    const place = rove(list, () => [...list.querySelectorAll('.ep-cell')]);
    heads.set(r.n, { head, list, range: r, place });
    root.append(h('section', { class: 'ep-season', 'data-season': String(r.n) }, h('h3', { class: 'ep-season__h' }, head), list));
  }

  const refresh = () => {
    const st = snapshot(ctx);
    const watched = watchedOf(st, series);
    for (const [ep, c] of cells) paint(c, ep, cellFlags(ep, { currentEp: cur, watched, locked: lockedOf(ctx, series, ep, st) }), mark);
    for (const x of heads.values()) x.place();
  };
  refresh();
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => moment('episodes', root));

  root.setCurrent = (ep) => {
    cur = ep == null ? null : Number(ep);
    const r = ranges.find((x) => cur >= x.start && cur <= x.end);
    if (r) setOpen(r.n, true);
    refresh();
  };
  root.refresh = refresh;
  root.cellFor = (ep) => cells.get(Number(ep)) || null;
  return root;
}

/**
 * One sideways row of cells for the phone page layout; scrollToCurrent() brings the current episode to the start.
 * Carries setCurrent(ep) and refresh() like the grid.
 */
export function episodeStrip(ctx, { series, currentEp = null, onPick } = {}) {
  ensureStyle('styles/screens/episodes.css');
  const mark = lockMarkOf(ctx);
  const root = h('div', { class: 'ep-strip', role: 'group', 'aria-label': 'Episodes', 'data-lock-mark': mark });
  const cells = new Map();
  let cur = currentEp == null ? null : Number(currentEp);
  if (!series) return root;
  const total = seasonRanges(series).reduce((n, r) => Math.max(n, r.end), 0);
  for (let ep = 1; ep <= total; ep++) {
    const c = makeCell(ep, onPick);
    cells.set(ep, c);
    root.append(c);
  }
  const place = rove(root, () => [...cells.values()], { rows: false });
  const refresh = () => {
    const st = snapshot(ctx);
    const watched = watchedOf(st, series);
    for (const [ep, c] of cells) paint(c, ep, cellFlags(ep, { currentEp: cur, watched, locked: lockedOf(ctx, series, ep, st) }), mark);
    place();
  };
  refresh();
  root.scrollToCurrent = (smooth = false) => {
    const c = cells.get(cur);
    if (!c || !root.isConnected) return;
    const pad = parseFloat(getComputedStyle(root).paddingLeft) || 0;
    root.scrollTo({ left: Math.max(0, c.offsetLeft - pad), behavior: smooth ? 'smooth' : 'auto' });
  };
  root.setCurrent = (ep, { smooth = false } = {}) => {
    cur = ep == null ? null : Number(ep);
    refresh();
    root.scrollToCurrent(smooth);
  };
  root.refresh = refresh;
  root.cellFor = (ep) => cells.get(Number(ep)) || null;
  return root;
}
