// Shared page chrome for every catalogue screen: the header (logo, the phone button with the app QR, Sign in or the MAX chip), the footer (Company, Legal, Support, and Download columns, and who operates the site), the Figma Series Card, and the Figma Trending tag.
import { h, icon, ensureStyle, formatViews } from '../core/ui.js';
import { attachPromo, headerAppButton, qrAllowed, qrCode, storeBadges, storeProps, watchQr } from './download.js';

const CSS = 'styles/screens/chrome.css';
/** The web account (plan, email, and "Cancel MAX"): opens at once for a member on this device, after the sign-in link for anyone else. */
export const ACCOUNT = '#/signin?next=account';
const SVG_NS = 'http://www.w3.org/2000/svg';

function entitled(ctx) {
  const st = ctx && ctx.state && typeof ctx.state.get === 'function' ? ctx.state.get() : null;
  return !!(st && st.entitlement && st.entitlement.planId);
}

function totalEpisodes(ctx, s) {
  if (ctx && ctx.data && typeof ctx.data.totalEpisodes === 'function') return ctx.data.totalEpisodes(s);
  return (s.seasons || []).reduce((n, se) => n + (Number(se.episodes) || 0), 0);
}

let releaseLive = null; // stops the see-through header listening now, if any

/**
 * Turn a see-through header solid after 24 px of window scroll (exported for tests). One header listens at a time:
 * a newer header takes over at once, and the listener stops as soon as the router swaps the page out of the outlet.
 */
export function watchScroll(el, {
  win = globalThis.window,
  outlet = typeof document !== 'undefined' ? document.getElementById('app') : null,
  MO = globalThis.MutationObserver,
} = {}) {
  if (releaseLive) releaseLive();
  let seen = false;
  let mo = null;
  const onScroll = () => {
    if (el.isConnected) seen = true;
    else if (seen) { release(); return; } // no outlet to watch: stop on the first scroll after the page left
    el.classList.toggle('is-scrolled', win.scrollY > 24);
  };
  function release() {
    win.removeEventListener('scroll', onScroll);
    if (mo) { mo.disconnect(); mo = null; }
    if (releaseLive === release) releaseLive = null;
  }
  win.addEventListener('scroll', onScroll, { passive: true });
  if (typeof MO === 'function' && outlet) {
    mo = new MO(() => { if (!el.isConnected) release(); });
    mo.observe(outlet, { childList: true });
  }
  releaseLive = release;
  if (typeof win.requestAnimationFrame === 'function') win.requestAnimationFrame(onScroll);
  return release;
}

/** Routes that show the sign-in screen itself (it also serves the account), where a "Sign in" link would point at the page shown. */
const SIGNIN_PATHS = new Set(['/signin', '/account']);

/** What the header shows on the right: 'max' (the chip, for a member), 'signin', or null on the sign-in page itself. */
export function headerAction(ctx) {
  if (entitled(ctx)) return 'max';
  return ctx && SIGNIN_PATHS.has(ctx.path) ? null : 'signin';
}

/** The store_click props for a footer badge, the same schema the app handoff sends. */
export function storeClickProps(id) {
  return storeProps(id, 'footer');
}

/**
 * The site header. transparent: sits over a hero and turns solid once the page scrolls.
 * back: null, an href string ('#/'), or a function, for a back control left of the logo.
 * max: the content width in px (default 1200), so a screen can line the logo and Sign in up with its own column.
 */
export function header(ctx, { transparent = false, back = null, max = null } = {}) {
  ensureStyle(CSS);
  let backEl = null;
  if (typeof back === 'string') {
    backEl = h('a', { class: 'chrome-header__back', href: back, 'aria-label': 'Back' }, icon('back'));
  } else if (typeof back === 'function') {
    backEl = h('button', { class: 'chrome-header__back', type: 'button', 'aria-label': 'Back', onclick: back }, icon('back'));
  }

  const action = headerAction(ctx);
  const right = action === 'max'
    ? h('a', { class: 'chrome-header__max', href: ACCOUNT, 'aria-label': 'MAX is active: your account' },
      h('span', { class: 'badge-max', 'aria-hidden': 'true' }, 'MAX'),
      h('span', { class: 'chrome-header__max-label', 'aria-hidden': 'true' }, 'active'))
    : action === 'signin' ? h('a', { class: 'btn btn--tertiary btn--s chrome-header__signin', href: '#/signin' }, 'Sign in') : null;

  const width = Number(max) > 0 ? Number(max) : null;
  const el = h('header', { class: ['chrome-header', transparent ? 'chrome-header--transparent' : 'chrome-header--solid'] },
    h('div', { class: 'chrome-header__inner' },
      backEl,
      h('a', { class: 'chrome-header__logo', href: '#/', 'aria-label': 'Drama, home' },
        h('img', { src: 'assets/brand/logo.svg', alt: '', width: 82, height: 29, decoding: 'async' })),
      h('div', { class: 'chrome-header__right' }, headerAppButton(ctx), right)));
  // h()'s style object goes through Object.assign, which skips custom properties, so set the width here.
  if (width) el.style.setProperty('--chrome-max', `${width}px`);

  if (transparent && typeof window !== 'undefined') watchScroll(el);
  attachPromo(el, ctx); // the floating Download card, the phone bar, or the strip, on the home and series pages only
  return el;
}

/** The footer's link columns, in order (exported for tests). Every link opens a page of the site. */
export const FOOTER_COLUMNS = [
  { title: 'Company', links: [['About', '#/legal/about'], ['Pricing', '#/legal/pricing'], ['FAQ', '#/legal/faq'], ['How to cancel', '#/legal/how-to-cancel']] },
  { title: 'Legal', links: [['Terms of Service', '#/legal/terms'], ['Privacy Policy', '#/legal/privacy'], ['Cookie Policy', '#/legal/cookies'], ['Refund Policy', '#/legal/refund']] },
  { title: 'Support', links: [['Contact support', '#/legal/contact'], ['Manage subscription', ACCOUNT]] },
];

/**
 * The site footer: the wordmark, the Company, Legal, and Support columns, a Download column (the QR on desktop, the store
 * badges everywhere), and who operates the site. The company and its address stay "to be set" until they exist.
 */
export function footer(ctx) {
  ensureStyle(CSS);
  const qr = qrAllowed(ctx) ? qrCode('footer', { module: 3 }) : null;
  if (qr) watchQr(qr, ctx, 'footer');
  const column = ({ title, links }) => h('nav', { class: 'chrome-footer__col', 'aria-label': title },
    h('h2', { class: 'chrome-footer__head' }, title),
    h('ul', { class: 'chrome-footer__links' }, links.map(([text, href]) => h('li', null, h('a', { class: 'chrome-footer__link', href }, text)))));

  return h('footer', { class: 'chrome-footer', 'data-app-end': '' },
    h('div', { class: 'chrome-footer__inner', 'data-reveal': '' },
      h('div', { class: 'chrome-footer__brand' },
        h('a', { class: 'chrome-footer__logo', href: '#/', 'aria-label': 'Drama, home' },
          h('img', { src: 'assets/brand/logo.svg', alt: '', width: 82, height: 29, loading: 'lazy', decoding: 'async' })),
        h('p', { class: 'chrome-footer__line' }, 'Short series, made for your phone.')),
      FOOTER_COLUMNS.map(column),
      h('section', { class: ['chrome-footer__download', qr && 'has-qr'], 'aria-label': 'Download the app' },
        h('h2', { class: 'chrome-footer__head' }, 'Download'),
        h('div', { class: 'chrome-footer__get' },
          qr,
          h('div', { class: 'chrome-footer__stores' }, storeBadges(ctx, 'footer', { cls: 'chrome-footer__store' })))),
      h('p', { class: 'chrome-footer__copy' }, '\u00A9 Drama. Operated by: company name to be set, US address to be set.')));
}

/**
 * The Figma Series Card: a 7:11 poster with radius 10, the glass "60 ep." chip bottom-left, the title, and a views caption.
 * No MAX badge (PLAN.md 7.2). size: 's' (about 108 x 170), 'm' (140 x 220), or 'l' (about 200 x 314).
 * A container can make cards fill their cells by setting --card-fill (for example 100%).
 */
export function card(ctx, series, { size = 'm' } = {}) {
  ensureStyle(CSS);
  const s = series;
  const eps = totalEpisodes(ctx, s);
  const views = formatViews(s.views);
  return h('a', {
    class: ['card', 'card--fig', 'card--' + (['s', 'm', 'l'].includes(size) ? size : 'm')],
    href: `#/series/${encodeURIComponent(s.id)}`,
    'aria-label': `${s.title}, ${eps} episodes, ${views} views`,
    dataset: { series: s.id },
  },
  h('span', { class: 'card__poster' },
    h('img', { src: s.poster, alt: '', width: 405, height: 636, loading: 'lazy', decoding: 'async', draggable: 'false' }),
    eps ? h('span', { class: 'card__eps chip' }, icon('episodes'), `${eps} ep.`) : null),
  h('span', { class: 'card__title' }, s.title),
  h('span', { class: 'card__meta' }, `${views} views`));
}

// The Figma Trending tag glyphs, drawn on a 24 grid in currentColor.
const TAGS = {
  new: { word: 'new', path: 'M10 4c.7 5.6 2.4 7.3 8 8-5.6.7-7.3 2.4-8 8-.7-5.6-2.4-7.3-8-8 5.6-.7 7.3-2.4 8-8zM18.5 1.5c.3 2.3.9 2.9 3.2 3.2-2.3.3-2.9.9-3.2 3.2-.3-2.3-.9-2.9-3.2-3.2 2.3-.3 2.9-.9 3.2-3.2z' },
  popular: { word: 'popular', path: 'M13.6 2 4.5 13.6h6.6L10.2 22l9.3-11.8h-6.7z' },
  'for-you': { word: 'for you', evenodd: true, path: 'M2.5 7A2.5 2.5 0 0 1 5 4.5h4l2 2h8A2.5 2.5 0 0 1 21.5 9v8.5A2.5 2.5 0 0 1 19 20H5a2.5 2.5 0 0 1-2.5-2.5zM12 17.2l-3.4-3.3a2.1 2.1 0 0 1 3-3l.4.4.4-.4a2.1 2.1 0 0 1 3 3z' },
  exclusive: { word: 'exclusive', evenodd: true, path: 'M12.6 1.8c.9 3.6 5.9 5.9 5.9 11.6a6.5 6.5 0 0 1-13 0c0-2.9 1.4-4.8 3-6 0 2.2 1 3.5 2.3 3.9-.6-3.5.6-7 1.8-9.5zM12 21a2.8 2.8 0 0 0 2.8-2.8c0-2-1.5-3-2.8-4.8-1.3 1.8-2.8 2.8-2.8 4.8A2.8 2.8 0 0 0 12 21z' },
  category: { word: 'category', stroke: true, path: 'M9.5 3 7.8 21M16.2 3l-1.7 18M4 8.5h16.5M3.5 15.5H20' },
};

/**
 * A Figma Trending tag: a glyph plus a bold lowercase word in the tag's color.
 * kind: 'new' | 'popular' | 'for-you' | 'exclusive' | 'category'; label replaces the word (a genre for 'category').
 */
export function trendTag(kind, { label, as = 'span', id } = {}) {
  ensureStyle(CSS);
  const t = TAGS[kind] || TAGS.category;
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'trend-tag__glyph');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const p = document.createElementNS(SVG_NS, 'path');
  p.setAttribute('d', t.path);
  if (t.stroke) {
    p.setAttribute('fill', 'none');
    p.setAttribute('stroke', 'currentColor');
    p.setAttribute('stroke-width', '2.4');
    p.setAttribute('stroke-linecap', 'round');
  } else {
    p.setAttribute('fill', 'currentColor');
    if (t.evenodd) p.setAttribute('fill-rule', 'evenodd');
  }
  svg.append(p);
  return h(as, { class: ['trend-tag', 'trend-tag--' + (TAGS[kind] ? kind : 'category')], id }, svg, h('span', { class: 'trend-tag__word' }, (label || t.word).toLowerCase()));
}
