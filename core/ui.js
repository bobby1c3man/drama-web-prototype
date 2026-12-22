// Shared UI helpers: h() element builder, icon() with the sprite inlined at boot, the bottom sheet (focus trap, Escape, backdrop, focus return, and a kept presenter sheet that holds others back), the toast live region (lifted above a bottom bar), formatViews, money, ensureStyle, reduced motion, and moment(), the one-line hook a screen sends to the motion engine.

const SVG_NS = 'http://www.w3.org/2000/svg';
const SVG_TAGS = new Set(['svg', 'use', 'path', 'g', 'circle', 'rect', 'line', 'polyline', 'polygon', 'defs', 'linearGradient', 'radialGradient', 'stop', 'text']);

/**
 * h('button', {class: 'btn btn--primary', onclick: fn, 'aria-label': 'Play'}, 'Watch')
 * attrs: class | className, style (string or object), on<event> functions, dataset object,
 * true/false booleans (false omits), everything else as attributes. Children: nodes, strings, numbers, arrays; null and false skipped.
 */
export function h(tag, attrs, ...children) {
  if (attrs == null || typeof attrs !== 'object' || (typeof Node !== 'undefined' && attrs instanceof Node) || Array.isArray(attrs)) {
    if (attrs != null && attrs !== false) children.unshift(attrs);
    attrs = {};
  }
  const el = SVG_TAGS.has(tag) ? document.createElementNS(SVG_NS, tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class' || k === 'className') el.setAttribute('class', Array.isArray(v) ? v.filter(Boolean).join(' ') : v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'ref' && typeof v === 'function') v(el);
    else if (v === true) el.setAttribute(k, '');
    else if ((k === 'value' || k === 'checked') && k in el) el[k] = v;
    else el.setAttribute(k, String(v));
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const c of children) {
    if (c == null || c === false || c === true) continue;
    if (Array.isArray(c)) append(el, c);
    else el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export const ICON_PREFIX = 'dicon-';
const SPRITE_URL = 'assets/icons.svg';
const SPRITE_ID = 'drama-icons';
let spriteInline = false; // true once the sprite sits in the page: icons then point at '#dicon-<name>'

/**
 * The sprite file as inline markup: symbol ids prefixed (no clash with ids on the page), the comment dropped,
 * hidden from assistive tech and out of the layout. '' when the text holds no <svg>.
 */
export function prefixSprite(text) {
  const t = String(text || '').replace(/<!--[\s\S]*?-->/g, ''); // comments first: the file's header comment holds an example <svg>
  const at = t.indexOf('<svg');
  if (at === -1) return '';
  return t.slice(at)
    .replace(/<symbol\s+id="([^"]+)"/g, `<symbol id="${ICON_PREFIX}$1"`)
    .replace(/style="display:none"/, 'style="position:absolute;width:0;height:0;overflow:hidden"')
    .replace(/^<svg\b/, `<svg id="${SPRITE_ID}" aria-hidden="true" focusable="false"`)
    .trim();
}

/**
 * Put the icon sprite into the page once (main.js calls this at boot), so icons draw in a frame that blocks
 * external <use> references (an opaque-origin sandbox). Icons drawn before it arrives are pointed at it too.
 */
export async function inlineIcons({ fetchFn = globalThis.fetch, url = SPRITE_URL } = {}) {
  if (spriteInline || typeof document === 'undefined') return spriteInline;
  if (document.getElementById(SPRITE_ID)) return (spriteInline = true);
  try {
    const r = await fetchFn(url);
    if (!r || !r.ok) return false;
    const svg = prefixSprite(await r.text());
    if (!svg || document.getElementById(SPRITE_ID)) return spriteInline;
    document.body.insertAdjacentHTML('beforeend', svg);
    spriteInline = true;
    for (const u of document.querySelectorAll(`use[href^="${SPRITE_URL}#"]`)) u.setAttribute('href', '#' + ICON_PREFIX + u.getAttribute('href').split('#')[1]);
    return true;
  } catch {
    return false; // icons keep the external sprite
  }
}

/** An icon from the sprite assets/icons.svg (inlined at boot when it could be). Decorative unless a label is given. */
export function icon(name, { label, size, className } = {}) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', ['icon', 'icon--' + name, className].filter(Boolean).join(' '));
  if (size) { svg.setAttribute('width', size); svg.setAttribute('height', size); }
  if (label) { svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', label); }
  else svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const use = document.createElementNS(SVG_NS, 'use');
  use.setAttribute('href', spriteInline ? '#' + ICON_PREFIX + name : SPRITE_URL + '#' + name);
  svg.append(use);
  return svg;
}

/** 258000 -> "258K", 1200000 -> "1.2M". */
export function formatViews(n) {
  const v = Number(n) || 0;
  const fmt = (x) => (Math.round(x * 10) / 10).toString().replace(/\.0$/, '');
  if (v >= 1e6) return fmt(v / 1e6) + 'M';
  if (v >= 1e3) return fmt(v / 1e3) + 'K';
  return String(Math.round(v));
}

/** 14.99 -> "$14.99"; null -> "Price to be set" (prices only come from data/pricing.json). */
export function money(n) {
  if (typeof n !== 'number' || !Number.isFinite(n)) return 'Price to be set';
  return '$' + n.toFixed(2);
}

export function prefersReducedMotion() {
  return !!(globalThis.matchMedia && globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

export function isDesktop() {
  return !!(globalThis.matchMedia && globalThis.matchMedia('(min-width: 768px)').matches);
}

/** Link a stylesheet once (per-screen CSS): ensureStyle('styles/screens/home.css'). */
export function ensureStyle(href) {
  if (typeof document === 'undefined') return null;
  const id = 'css-' + href.replace(/[^a-z0-9]+/gi, '-');
  let link = document.getElementById(id);
  if (!link) {
    link = h('link', { rel: 'stylesheet', href, id });
    const variant = document.getElementById('variant-css');
    // Screen CSS goes before the variant skin so the skin can override it.
    if (variant) variant.before(link); else document.head.append(link);
  }
  return link;
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), video[controls]';

/** Close reasons that dismiss a kept sheet (the presenter panel) by hand: a sheet held behind it opens then; any other reason drops it. */
export function heldOpensOn(reason) {
  return reason === 'button' || reason === 'escape' || reason === 'backdrop';
}

/** A real place to put focus back: connected, focusable, and not the page itself. */
function focusable(el) {
  return !!el && typeof document !== 'undefined' && el !== document.body && el !== document.documentElement
    && typeof el.focus === 'function' && document.contains(el);
}

/** When the opener is gone (it left with its page): the screen's heading, else its main region. */
function screenHeading() {
  const app = document.getElementById('app');
  const t = app && (app.querySelector('h1') || app.querySelector('main'));
  if (!t) return null;
  if (!t.hasAttribute('tabindex')) t.setAttribute('tabindex', '-1');
  t.setAttribute('data-route-focus', ''); // base.css: no focus ring on a heading focused by script
  return t;
}

/**
 * The bottom sheet: one at a time. On phones it slides up; from 768 px it is a centered panel of at most 480 px.
 * open(content, {label, onClose, dismissible, className, keep, returnFocus}):
 * keep (the presenter panel): a sheet another screen opens meanwhile waits behind it, and opens once the panel is
 * dismissed by hand (heldOpensOn); returnFocus (an element or a function giving one) takes focus on close when
 * the element that opened the sheet has left the page; otherwise focus goes to the screen's heading.
 * Elements with autofocus (or data-autofocus) get focus on open; autofocus becomes data-autofocus before the sheet
 * is inserted, so a cross-origin frame logs no blocked-autofocus errors.
 */
export const sheet = (() => {
  let root = null;
  let opts = {};
  let lastFocus = null;
  let onKey = null;
  let held = null; // [content, options] waiting behind a kept sheet

  function dropHeld() {
    if (!held) return;
    const [, o] = held;
    held = null;
    try { if (o && o.onClose) o.onClose('replaced'); } catch (e) { console.error(e); }
  }

  function close(reason = 'close') {
    if (!root) return;
    const r = root;
    const o = opts;
    root = null;
    document.removeEventListener('keydown', onKey, true);
    const app = document.getElementById('app');
    if (app) app.inert = false;
    document.documentElement.classList.remove('has-sheet');
    r.classList.remove('is-open');
    const done = () => r.remove();
    if (prefersReducedMotion()) done(); else setTimeout(done, 220);
    const asked = typeof o.returnFocus === 'function' ? o.returnFocus() : o.returnFocus;
    const back = focusable(lastFocus) ? lastFocus : focusable(asked) ? asked : screenHeading();
    if (back) { try { back.focus({ preventScroll: true }); } catch { /* ignore */ } }
    if (o.onClose) o.onClose(reason);
    if (o.keep && held) {
      if (heldOpensOn(reason)) { const [c, op] = held; held = null; open(c, op); } else dropHeld();
    }
  }

  function open(content, options = {}) {
    const { label = 'Dialog', onClose, dismissible = true, className = '', keep = false, returnFocus = null } = options;
    if (root && opts.keep && !keep) {
      // The presenter panel stays put: this sheet waits until the panel is dismissed (a newer one takes its place).
      dropHeld();
      held = [content, options];
      return () => { if (held && held[0] === content) { held = null; if (onClose) onClose('replaced'); } };
    }
    if (root) close('replaced');
    opts = { onClose, dismissible, keep, returnFocus };
    lastFocus = document.activeElement;
    if (content && typeof content.querySelectorAll === 'function') {
      for (const el of [content, ...content.querySelectorAll('[autofocus]')]) {
        if (el.hasAttribute && el.hasAttribute('autofocus')) { el.removeAttribute('autofocus'); el.setAttribute('data-autofocus', ''); }
      }
    }
    const closeBtn = h('button', { class: 'btn btn--tertiary btn--s btn--icon sheet__close', type: 'button', 'aria-label': 'Close', onclick: () => close('button') }, h('span', { class: 'x-mark', 'aria-hidden': 'true' }));
    // Once the body scrolls, .is-scrolled fades it out under the handle and the close button (base.css), so text never runs under the button.
    const onBodyScroll = (e) => panel.classList.toggle('is-scrolled', e.currentTarget.scrollTop > 2);
    const panel = h('div', { class: ['sheet', className], role: 'dialog', 'aria-modal': 'true', 'aria-label': label, tabindex: '-1' },
      h('div', { class: 'sheet__handle', 'aria-hidden': 'true' }),
      dismissible ? closeBtn : null,
      h('div', { class: 'sheet__body', onscroll: onBodyScroll }, content));
    root = h('div', { class: 'sheet-root' },
      h('div', { class: 'sheet__backdrop', onclick: () => dismissible && close('backdrop') }),
      panel);
    document.body.append(root);
    const app = document.getElementById('app');
    if (app) app.inert = true;
    document.documentElement.classList.add('has-sheet');
    onKey = (e) => {
      if (e.key === 'Escape' && dismissible) { e.preventDefault(); close('escape'); return; }
      if (e.key !== 'Tab') return;
      const f = [...panel.querySelectorAll(FOCUSABLE)].filter((x) => x.offsetParent !== null || x === document.activeElement);
      if (!f.length) { e.preventDefault(); panel.focus(); return; }
      const first = f[0];
      const last = f[f.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === panel)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey, true);
    const mine = root;
    requestAnimationFrame(() => {
      if (root !== mine) return; // closed or replaced before the first frame
      root.classList.add('is-open');
      const first = panel.querySelector('[data-autofocus], [autofocus]') || panel.querySelector('.sheet__body ' + FOCUSABLE.split(',')[0]) || panel;
      first.focus({ preventScroll: true });
    });
    return close;
  }

  return { open, close, isOpen: () => !!root, isHolding: () => !!held };
})();

let toastEl = null;
let toastTimer = null;

/** The toast's live region, created empty once (main.js calls this at boot), so a screen reader announces even the first message. */
export function mountToast() {
  if (toastEl || typeof document === 'undefined' || !document.body) return toastEl;
  toastEl = h('div', { class: 'toast', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' });
  document.body.append(toastEl);
  return toastEl;
}

/**
 * Bars a bottom-placed toast must not cover: a screen marks its own with data-toast-clear; the series page's fixed watch bar and
 * the checkout's sticky Pay bar are named until they carry the attribute (core-r2-1).
 */
export const TOAST_CLEAR = '[data-toast-clear], .series__cta, .co-paybar';

/** How far (px) a bottom-placed toast must rise to clear the tallest bar fixed or stuck at the bottom of the screen; 0 when none is there. */
export function toastLift(rects, viewH) {
  let lift = 0;
  for (const r of rects || []) {
    if (!r || !(r.height > 0) || r.height > viewH / 2) continue; // hidden, or a full-screen layer rather than a bar
    if (r.bottom < viewH - 1) continue; // in the flow, not at the bottom edge
    lift = Math.max(lift, Math.round(viewH - r.top));
  }
  return lift;
}

/** A short status message (announced to screen readers): at the bottom above any bottom bar, or under the top controls on the player (base.css). */
export function toast(text, { ms = 2600 } = {}) {
  const el = mountToast();
  if (!el) return;
  try {
    const lift = toastLift([...document.querySelectorAll(TOAST_CLEAR)].map((b) => b.getBoundingClientRect()), window.innerHeight);
    if (lift) el.style.setProperty('--toast-lift', lift + 'px');
    else el.style.removeProperty('--toast-lift');
  } catch { /* no layout to read: keep the default place */ }
  el.textContent = text;
  el.classList.add('is-on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('is-on'), ms);
}

const early = []; // moments sent before the motion engine is in (it loads after the first screen)
let momentSink = null;
/** Tell the motion engine a story moment happened: moment('lock', gateEl, {trigger}). Does nothing visible without the engine, and never throws. */
export function moment(name, el, info = {}) {
  if (momentSink) { try { momentSink({ name, el, info }); } catch (e) { console.warn('[motion]', e); } return; }
  early.push({ name, el, info, t: Date.now() });
  if (early.length > 12) early.shift();
}
/** The engine (core/motion.js) takes the moments from here on; those sent in the last 2 s play now. */
export function drainMoments(sink) {
  momentSink = sink;
  for (const m of early.splice(0)) if (Date.now() - m.t < 2000) moment(m.name, m.el, m.info);
}
