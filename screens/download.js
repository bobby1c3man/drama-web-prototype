// The app-download prompts before purchase: the floating Download card (desktop), the header's phone button with its QR popover, the phone home's bottom bar, the phone series page's strip under the header, and the QR code and store badges the footer and the homepage reuse. All follow ctx.layout.appPromo; never in the player, checkout, or over the paywall.
import { h, icon, ensureStyle } from '../core/ui.js';
import { CODES } from '../assets/qr/codes.js';

const CSS = 'styles/screens/download.css';
const CLOSED = 'drama-proto-download-closed'; // core/panel.js clears the drama-proto- session keys for a fresh visit
const SEEN = 'drama-proto-qr-seen-';
const QR_ROUTES = ['', 'series', 'legal', 'signin', 'account'];
const D_PATH = 'M225 362C160 300 160 200 240 150C320 100 440 120 500 200C570 290 640 420 635 510C630 620 520 700 410 695C330 690 280 670 230 640C180 600 140 572 105 575C55 578 30 615 37 645C45 690 110 700 160 670C220 635 250 580 290 510C360 380 420 230 520 150C600 95 720 100 765 180C810 262 728 358 636 424C556 482 480 535 435 578';

/* ---------- The visit's memory (sessionStorage; in memory where a frame refuses it) ---------- */

const memory = new Map();
const memoryStore = { getItem: (k) => (memory.has(k) ? memory.get(k) : null), setItem: (k, v) => memory.set(k, v) };
function session() {
  try { sessionStorage.getItem(CLOSED); return sessionStorage; } catch { return memoryStore; }
}
export function isClosed(store = session()) {
  try { return store.getItem(CLOSED) === '1'; } catch { return false; }
}
export function markClosed(store = session()) {
  try { store.setItem(CLOSED, '1'); } catch { memoryStore.setItem(CLOSED, '1'); }
}

/** qr_view, once per visit for each placement: download_card, header, footer, or marketing. */
export function trackQrOnce(ctx, placement, store = session()) {
  try {
    if (store.getItem(SEEN + placement) === '1') return;
    store.setItem(SEEN + placement, '1');
  } catch { /* storage refused: send it */ }
  if (ctx && typeof ctx.track === 'function') ctx.track('qr_view', { placement });
}

/* ---------- Where each prompt shows ---------- */

const segment = (ctx) => String((ctx && ctx.path) || '/').split('/')[1] || '';
const promoOn = (ctx) => !(ctx && ctx.layout && ctx.layout.appPromo === false);

/** Whether a download QR may show on this route (the header popover and the footer's Download column). */
export function qrAllowed(ctx) {
  return promoOn(ctx) && QR_ROUTES.includes(segment(ctx));
}

/** The floating prompt for this route and width: 'card', 'bar', 'strip', or null. */
export function promoKind(ctx, width, store = session()) {
  const seg = segment(ctx);
  if (!promoOn(ctx) || (seg !== '' && seg !== 'series') || isClosed(store)) return null;
  if (width >= 768) return 'card';
  return seg === 'series' ? 'strip' : 'bar';
}

/* ---------- Links and events ---------- */

/** The app handoff's store page for a store, with the series and episode to resume when there is one. */
export function storeHref(id, from, series = null, ep = null) {
  const q = new URLSearchParams({ step: 'store', store: id === 'android' ? 'android' : 'ios', from });
  if (series) { q.set('series', series); q.set('ep', String(Number(ep) || 1)); }
  return '#/app?' + q.toString();
}
/** The store_click props, the same schema as the app handoff's. */
export function storeProps(id, from) {
  return { store: id === 'android' ? 'google_play' : 'app_store', from };
}
const deviceStore = () => (/android/i.test((globalThis.navigator && navigator.userAgent) || '') ? 'android' : 'ios');

/** Both store badges; cls names each link. */
export function storeBadges(ctx, from, { cls = 'dl-store', series = null } = {}) {
  const badge = (id, src, alt, w) => h('a', {
    class: cls, href: storeHref(id, from, series),
    onclick: () => { if (ctx && typeof ctx.track === 'function') ctx.track('store_click', storeProps(id, from)); },
  }, h('img', { src, alt, width: w, height: 42, loading: 'lazy', decoding: 'async' }));
  return [
    badge('ios', 'assets/brand/app-store-black.png', 'Download on the App Store', 122),
    badge('android', 'assets/brand/google-play-black.png', 'Get it on Google Play', 137),
  ];
}

/* ---------- The code ---------- */

/**
 * The QR of a placement: crisp inline SVG on white with the Drama D in its clear middle. module is px per module, a whole
 * number, so no module lands between pixels (3 gives 123 px, 4 gives 164 px). data-moment="qr" is the light effect's hook:
 * CODES[placement].rows holds the modules.
 */
export function qrCode(placement, { module = 3 } = {}) {
  ensureStyle(CSS);
  const c = CODES[placement];
  const full = c.size + 8;
  const px = full * module;
  const el = h('div', { class: 'dl-qr', 'data-moment': 'qr', 'data-placement': placement });
  el.style.width = el.style.height = px + 'px';
  el.innerHTML = `<svg class="dl-qr__svg" viewBox="0 0 ${full} ${full}" width="${px}" height="${px}" role="img" aria-label="QR code that opens the Drama app page on your phone">`
    + `<rect width="${full}" height="${full}" fill="#fff"/><path class="dl-qr__modules" d="${c.path}" fill="#111111" shape-rendering="crispEdges"/>`
    + `<svg class="dl-qr__mark" x="${full / 2 - 3.7}" y="${full / 2 - 3.1}" width="7.4" height="6.2" viewBox="0 80 812 680"><path d="${D_PATH}" fill="none" stroke="#C20017" stroke-width="66" stroke-linecap="round" stroke-linejoin="round"/></svg></svg>`;
  return el;
}

/** The app icon: the white D on the red gradient, as the store page draws it. */
export function appIcon() {
  const el = h('span', { class: 'dl-icon', 'aria-hidden': 'true' });
  el.innerHTML = `<svg viewBox="0 80 812 680"><path d="${D_PATH}" fill="none" stroke="#fff" stroke-width="60" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  return el;
}

/* ---------- Mounting ---------- */

/** Run onIn once el is in the page (the same task, so nothing shifts after a paint), and what it returns once el leaves. */
export function lifecycle(el, onIn) {
  const outlet = typeof document !== 'undefined' ? document.getElementById('app') : null;
  if (!outlet || typeof MutationObserver !== 'function') return;
  let off = null;
  let inside = false;
  const mo = new MutationObserver(() => {
    if (!inside && el.isConnected) { inside = true; off = onIn(); }
    else if (inside && !el.isConnected) { mo.disconnect(); if (typeof off === 'function') off(); }
  });
  mo.observe(outlet, { childList: true, subtree: true });
  setTimeout(() => { if (!inside) mo.disconnect(); }, 20000); // a render that was superseded never reaches the page
}

/** Send qr_view for a code once half of it has been on screen. */
export function watchQr(el, ctx, placement) {
  if (typeof IntersectionObserver !== 'function') return;
  lifecycle(el, () => {
    const io = new IntersectionObserver((es) => {
      if (es.some((e) => e.isIntersecting && e.intersectionRatio >= 0.5)) { io.disconnect(); trackQrOnce(ctx, placement); }
    }, { threshold: [0.5] });
    io.observe(el);
    return () => io.disconnect();
  });
}

function closeButton(onClose, label = 'Close the app prompt') {
  return h('button', { class: 'dl-close', type: 'button', 'aria-label': label, onclick: onClose }, icon('close'));
}

function buildCard(onClose) {
  return h('aside', { class: 'dl-card', 'aria-labelledby': 'dl-card-title' },
    h('h2', { class: 'dl-card__title', id: 'dl-card-title' }, 'Get the app'),
    closeButton(onClose),
    qrCode('download_card', { module: 3 }),
    h('p', { class: 'dl-card__line' }, 'Scan with your phone'));
}

function buildBar(ctx, kind, onClose) {
  const strip = kind === 'strip';
  const from = strip ? 'app_strip' : 'app_bar';
  const store = deviceStore();
  const series = strip ? (ctx.params && ctx.params.id) || null : null;
  return h('aside', { class: ['dl-bar', 'dl-bar--' + kind], 'aria-label': 'The Drama app', 'data-toast-clear': strip ? null : '' },
    appIcon(),
    h('p', { class: 'dl-bar__line' }, 'Watch in the app'),
    h('a', {
      class: 'btn btn--tertiary btn--s dl-bar__open', href: storeHref(store, from, series), 'aria-label': 'Open the Drama app page',
      onclick: () => { if (typeof ctx.track === 'function') ctx.track('store_click', storeProps(store, from)); },
    }, 'Open'),
    closeButton(onClose));
}

/**
 * Attach this route's floating prompt to a page through its header (chrome.js calls it): the prompt lives inside the page's
 * own root, so it leaves with the page and goes inert under a sheet with it.
 */
export function attachPromo(headerEl, ctx) {
  if (typeof window === 'undefined') return;
  const kind = promoKind(ctx, window.innerWidth);
  if (!kind) return;
  ensureStyle(CSS);
  lifecycle(headerEl, () => {
    let root = headerEl;
    while (root.parentElement && root.parentElement.id !== 'app') root = root.parentElement;
    const cleanups = [];
    const stop = () => { cleanups.splice(0).forEach((fn) => fn()); };
    const close = () => {
      markClosed();
      const hadFocus = el.contains(document.activeElement);
      stop();
      el.remove();
      if (hadFocus) { const to = root.querySelector('h1, main'); if (to) { if (!to.hasAttribute('tabindex')) to.setAttribute('tabindex', '-1'); to.focus({ preventScroll: true }); } }
    };
    const el = kind === 'card' ? buildCard(close) : buildBar(ctx, kind, close);

    if (kind === 'strip') { headerEl.after(el); return stop; }
    root.append(el);

    // Step aside where the page itself offers the app (the end of the homepage and the footer), and, on the phone home,
    // wait until the hero with its controls has scrolled by (in the feed: until the last screen).
    let endInView = 0;
    let past = kind === 'card';
    const paint = () => {
      const on = past && !endInView;
      el.classList.toggle('is-away', !on);
      el.inert = !on;
    };
    const ends = [...root.querySelectorAll('[data-app-end]')];
    if (ends.length && typeof IntersectionObserver === 'function') {
      const io = new IntersectionObserver((es) => {
        for (const e of es) e.target.dlSeen = e.isIntersecting;
        endInView = ends.filter((x) => x.dlSeen).length;
        paint();
      }, { rootMargin: '0px 0px -48px 0px' });
      ends.forEach((x) => io.observe(x));
      cleanups.push(() => io.disconnect());
    }
    if (kind === 'bar') {
      const scroller = root.querySelector('.feed__scroller');
      const tail = root.querySelector('.feed__end');
      const onScroll = () => {
        const next = scroller && tail
          ? scroller.scrollTop >= tail.offsetTop - 8
          : window.scrollY > window.innerHeight * 0.6;
        if (next !== past) { past = next; paint(); }
      };
      const target = scroller || window;
      target.addEventListener('scroll', onScroll, { passive: true });
      cleanups.push(() => target.removeEventListener('scroll', onScroll));
      onScroll();
    }
    paint();
    if (kind === 'card') watchCard(el, ctx, cleanups);
    return stop;
  });
}

/** The card is already in the page: count its view when it is on screen, not away. */
function watchCard(el, ctx, cleanups) {
  const qr = el.querySelector('.dl-qr');
  if (!qr || typeof IntersectionObserver !== 'function') return;
  const io = new IntersectionObserver((es) => {
    if (es.some((e) => e.isIntersecting) && !el.classList.contains('is-away')) { io.disconnect(); trackQrOnce(ctx, 'download_card'); }
  }, { threshold: 0.5 });
  io.observe(qr);
  cleanups.push(() => io.disconnect());
}

/** The header's phone button and its popover (desktop; the stylesheet hides it under 768 px). */
export function headerAppButton(ctx) {
  if (!qrAllowed(ctx)) return null;
  ensureStyle(CSS);
  let pop = null;
  const wrap = h('div', { class: 'dl-head' });
  const btn = h('button', {
    class: 'dl-head__btn', type: 'button', 'aria-label': 'Get the app', 'aria-expanded': 'false', 'aria-haspopup': 'dialog',
    onclick: () => (pop ? shut() : show()),
  }, icon('phone'));
  const outside = (e) => { if (!wrap.contains(e.target)) shut(false); };
  const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); shut(); } };
  const onBlur = (e) => { if (pop && e.relatedTarget && !wrap.contains(e.relatedTarget)) shut(false); };
  function show() {
    pop = h('div', { class: 'dl-pop', role: 'dialog', 'aria-labelledby': 'dl-pop-title', tabindex: '-1' },
      h('h2', { class: 'dl-pop__title', id: 'dl-pop-title' }, 'Get the app'),
      closeButton(() => shut(), 'Close'),
      qrCode('header', { module: 4 }),
      h('p', { class: 'dl-pop__line' }, 'Scan with your phone'),
      h('div', { class: 'dl-pop__stores' }, storeBadges(ctx, 'header')));
    wrap.append(pop);
    wrap.classList.add('is-open');
    document.documentElement.dataset.appQr = 'open'; // the floating card steps aside: one code at a time
    btn.setAttribute('aria-expanded', 'true');
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', onKey, true);
    wrap.addEventListener('focusout', onBlur);
    pop.focus({ preventScroll: true });
    trackQrOnce(ctx, 'header');
  }
  function shut(refocus = true) {
    if (!pop) return;
    document.removeEventListener('pointerdown', outside, true);
    document.removeEventListener('keydown', onKey, true);
    wrap.removeEventListener('focusout', onBlur);
    pop.remove();
    pop = null;
    wrap.classList.remove('is-open');
    delete document.documentElement.dataset.appQr;
    btn.setAttribute('aria-expanded', 'false');
    if (refocus && btn.isConnected) btn.focus({ preventScroll: true });
  }
  wrap.append(btn);
  lifecycle(wrap, () => () => shut(false));
  return wrap;
}
