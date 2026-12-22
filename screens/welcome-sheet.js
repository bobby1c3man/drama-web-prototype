// The post-purchase welcome: "MAX is active", what was unlocked, Keep watching, Get the app, the access-link line with an inline email change, the example order number with Copy, a folded "Or sign in yourself" (the access email's words), and on desktop the QR card with the store badges and Copy link; a sheet over the resumed player (a modal on desktop).
import { h, icon, sheet, toast, isDesktop, moment } from '../core/ui.js';
import { styleReady, illustration, isMember, keepWatchingTarget } from './paywall-sheet.js';
import { emailError, deviceFromUA } from './checkout.js';
import { appLink } from './player/logic.js';

const CSS = 'styles/screens/welcome.css';
const DEMO_EMAIL = 'you@example.com';
const APP_LINK = 'https://drama.com/app?ref=web-demo'; // what assets/qr/app-link.svg encodes
/** A placeholder order number, marked "Example" wherever it shows. */
export const EXAMPLE_ORDER_ID = 'DRM-7K4Q-29XB';
let uid = 0;

/** The glyph on "Get the app": the store mark on a phone; the neutral phone on desktop, where the visitor's phone is unknown. */
export function appIconFor(device, desktop) {
  if (desktop) return 'phone';
  return device === 'apple' ? 'apple' : device === 'android' ? 'google' : 'phone';
}

/**
 * Where a visitor without MAX goes instead of the welcome, or null for a member: the episode the address names,
 * else that series' first locked episode (the paywall), else Keep watching's target (the last episode in progress, else home).
 */
export function welcomeFallback(st, query, data) {
  if (isMember(st)) return null;
  const q = query || {};
  const s = q.series && data && typeof data.series === 'function' ? data.series(q.series) : null;
  if (s) {
    const ep = Number(q.ep) || (typeof data.firstLocked === 'function' ? data.firstLocked(s) : null) || 1;
    return `/watch/${s.id}/${ep}`;
  }
  return keepWatchingTarget(st, {}, data);
}

/** The store_click props for a QR card badge: the footer's and the app's keys and values, from '<placement>_qr'. */
export function qrStoreClick(storeId, placement, seriesId = null, ep = null) {
  return { store: storeId === 'android' ? 'google_play' : 'app_store', from: placement + '_qr', series: seriesId || null, ep: Number(ep) || null };
}

/** "Get the app": the player's app link shape, so the link carries the series and episode to resume. */
export function welcomeAppHref(seriesId, ep) {
  return seriesId ? appLink('welcome', seriesId, Number(ep) || 1) : '#/app?from=welcome';
}

/** A QR card badge: the app handoff's store page for that store, with the series and episode to resume. */
export function qrStoreHref(storeId, seriesId, ep) {
  const q = new URLSearchParams({ step: 'store', store: storeId, from: 'welcome' });
  if (seriesId) { q.set('series', seriesId); q.set('ep', String(Number(ep) || 1)); }
  return '#/app?' + q.toString();
}

/** Copy text to the clipboard, with a fallback for browsers without the async clipboard; a toast says how it went. */
async function copyText(text, done) {
  try {
    if (globalThis.navigator && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
    } else {
      const ta = h('textarea', { 'aria-hidden': 'true', readonly: true, style: { position: 'fixed', opacity: '0', top: '0', left: '0' } });
      ta.value = text;
      document.body.append(ta);
      ta.select();
      const ok = document.execCommand && document.execCommand('copy');
      ta.remove();
      if (!ok) throw new Error('copy refused');
    }
    toast(done);
  } catch {
    toast('Copy did not work here. Select the text to copy it.');
  }
}

function stateOf(ctx) {
  return ctx && ctx.state && typeof ctx.state.get === 'function' ? ctx.state.get() : {};
}

/**
 * The welcome content, shared by the sheet and the /welcome page.
 * mode: 'sheet' | 'page'. onKeepWatching(): after keep_watching_web is tracked. onLeave(): before "Get the app" navigates.
 */
export function welcomeContent(ctx, { seriesId = null, ep = null, mode = 'sheet', onKeepWatching = () => {}, onLeave = () => {} } = {}) {
  const data = ctx && ctx.data;
  const s = seriesId && data && typeof data.series === 'function' ? data.series(seriesId) : null;
  const epNum = Number(ep) || null;
  const placement = mode === 'page' ? 'welcome_page' : 'welcome_sheet';
  const track = (name, props) => { if (ctx && typeof ctx.track === 'function') ctx.track(name, props); };
  const where = { series: s ? s.id : null, ep: epNum, placement };
  const id = 'wl' + (++uid);
  const desktop = isDesktop();
  let email = stateOf(ctx).email || DEMO_EMAIL;

  const unlocked = s
    ? (epNum ? `Episode ${epNum} of ${s.title} is unlocked, and so is every other episode.` : `${s.title} is unlocked, and so is every other series.`)
    : 'Every episode of every series is unlocked.';

  // Access line, with an inline email change.
  const access = h('div', { class: 'wl-access' });
  let changeBtn = null;
  const showLine = (focus = false) => {
    changeBtn = h('button', { type: 'button', class: 'btn btn--text btn--s wl-access__change', 'aria-label': 'Change the email for the access link', onclick: showEdit }, 'Change');
    access.replaceChildren(
      h('p', { class: 'wl-access__line' },
        icon('mail', { className: 'wl-access__icon' }),
        h('span', { class: 'wl-access__text' }, 'Access link sent to ', h('span', { class: 'wl-access__email' }, email))),
      changeBtn);
    if (focus) changeBtn.focus({ preventScroll: true });
  };
  function showEdit() {
    const err = h('p', { class: 'field__error', id: id + '-err', role: 'alert', hidden: true });
    const input = h('input', {
      class: 'input', id: id + '-email', type: 'email', name: 'email', autocomplete: 'email', inputmode: 'email',
      autocapitalize: 'off', spellcheck: 'false', placeholder: DEMO_EMAIL, 'aria-describedby': id + '-err',
      value: email === DEMO_EMAIL && !stateOf(ctx).email ? null : email,
    });
    const form = h('form', { class: 'wl-edit', novalidate: true },
      h('label', { class: 'field__label', for: id + '-email' }, 'Email for your app access link'),
      input, err,
      h('div', { class: 'wl-edit__actions' },
        h('button', { type: 'submit', class: 'btn btn--tertiary btn--m' }, 'Save and resend'),
        h('button', { type: 'button', class: 'btn btn--text btn--m', onclick: () => showLine(true) }, 'Cancel')));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const msg = emailError(input.value);
      err.hidden = !msg;
      err.textContent = msg || '';
      if (msg) { input.setAttribute('aria-invalid', 'true'); input.focus(); return; }
      email = input.value.trim();
      if (ctx && ctx.state && typeof ctx.state.set === 'function') ctx.state.set({ email });
      showLine(true);
      toast('Access link sent to the new email');
    });
    access.replaceChildren(form);
    input.focus({ preventScroll: true });
  }
  showLine();

  const device = deviceFromUA(globalThis.navigator && navigator.userAgent);
  const appIcon = appIconFor(device, desktop);
  const Title = mode === 'page' ? 'h1' : 'h2';

  // The order number support asks for when a link never arrives (an example here).
  const order = h('div', { class: 'wl-order' },
    h('p', { class: 'wl-order__line' },
      h('span', { class: 'wl-order__label' }, 'Order'),
      h('span', { class: 'wl-order__id t-num' }, EXAMPLE_ORDER_ID),
      h('span', { class: 'wl-order__example' }, 'Example')),
    h('button', { type: 'button', class: 'btn btn--text btn--s wl-order__copy', 'aria-label': 'Copy the order number', onclick: () => copyText(EXAMPLE_ORDER_ID, 'Order number copied') }, 'Copy'));

  // The manual route when the link fails on the phone: folded by default.
  const byHandPanel = h('div', { class: 'wl-byhand__panel', id: id + '-byhand', hidden: true },
    h('ol', { class: 'wl-steps' },
      h('li', null, h('span', { class: 'wl-steps__n', 'aria-hidden': 'true' }, '1'), h('span', null, 'Get the Drama app from the App Store or Google Play.')),
      h('li', null, h('span', { class: 'wl-steps__n', 'aria-hidden': 'true' }, '2'), h('span', null, 'Open it and choose "Continue with email."')),
      h('li', null, h('span', { class: 'wl-steps__n', 'aria-hidden': 'true' }, '3'), h('span', null, 'Enter the email you paid with and the code we send you.'))),
    h('button', { type: 'button', class: 'btn btn--tertiary btn--m wl-byhand__copy', onclick: () => copyText(email, 'Email copied') }, 'Copy email'));
  const byHand = h('div', { class: 'wl-byhand' },
    h('button', {
      type: 'button', class: 'wl-byhand__toggle', 'aria-expanded': 'false', 'aria-controls': id + '-byhand',
      onclick: (e) => {
        const open = byHandPanel.hidden;
        byHandPanel.hidden = !open;
        e.currentTarget.setAttribute('aria-expanded', String(open));
      },
    }, h('span', null, 'Or sign in yourself'), icon('chevron-down', { className: 'wl-byhand__chev' })),
    byHandPanel);

  const main = h('div', { class: 'wl-main' },
    h('img', { class: 'wl-art', src: illustration('logo-d'), alt: '', width: 72, height: 72, decoding: 'async' }),
    h('div', { class: 'wl-copy' },
      h(Title, { class: 'wl-title', id: id + '-title', tabindex: '-1', 'data-autofocus': true },
        h('span', { class: 'badge-max badge-max--l' }, 'MAX'), ' is active'),
      h('p', { class: 'wl-unlocked' }, unlocked)),
    h('div', { class: 'wl-actions' },
      h('button', {
        type: 'button', class: 'btn btn--primary btn--l btn--block wl-keep',
        onclick: () => { track('keep_watching_web', where); onKeepWatching(); },
      }, icon('play'), 'Keep watching'),
      h('a', {
        class: 'btn btn--tertiary btn--l btn--block wl-app', href: welcomeAppHref(where.series, epNum),
        onclick: () => { track('app_banner_click', { ...where, target: 'app' }); onLeave(); },
      }, icon(appIcon), 'Get the app')),
    access,
    order,
    byHand);

  const store = (storeId, src, alt, w) => h('a', {
    class: 'wl-qr__store', href: qrStoreHref(storeId, where.series, epNum),
    onclick: () => { track('store_click', qrStoreClick(storeId, placement, where.series, epNum)); onLeave(); },
  }, h('img', { src, alt, width: w, height: 42, decoding: 'async' }));

  const qr = desktop
    ? h('aside', { class: 'wl-qr', 'aria-labelledby': id + '-qr' },
      h('div', { class: 'qr wl-qr__code', 'data-moment': 'qr' },
        h('img', { src: 'assets/qr/app-link.svg', alt: 'QR code that opens the Drama app in the App Store or Google Play', width: 160, height: 160 }),
        h('span', { class: 'wl-qr__mark', 'aria-hidden': 'true' }, h('img', { src: 'assets/brand/logo-mark.svg', alt: '', width: 24, height: 20 }))),
      h('p', { class: 'wl-qr__title', id: id + '-qr' }, 'Scan to continue on your phone'),
      h('p', { class: 'wl-qr__sub' }, 'Then sign in with the email you paid with.'),
      h('div', { class: 'wl-qr__stores' },
        store('ios', 'assets/brand/app-store-black.png', 'Download on the App Store', 122),
        store('android', 'assets/brand/google-play-black.png', 'Get it on Google Play', 137)),
      h('button', { type: 'button', class: 'btn btn--text btn--s wl-qr__copy', onclick: () => copyText(APP_LINK, 'Link copied') }, 'Copy link'))
    : null;

  return h('div', { class: ['welcome', 'welcome--' + mode, qr && 'welcome--qr'], 'aria-labelledby': id + '-title' }, main, qr);
}

/**
 * Open the welcome sheet over the player (a modal on desktop). Keep watching tracks keep_watching_web and closes it.
 * Only for a member: anyone else gets nothing (false), so "MAX is active" never shows without a purchase.
 * returnFocus (an element or a function giving one) takes focus when the sheet closes.
 */
export function openWelcome(ctx, { seriesId = null, ep = null, onClose, returnFocus = null } = {}) {
  if (!isMember(stateOf(ctx))) return false;
  styleReady(CSS).then(() => {
    const content = welcomeContent(ctx, {
      seriesId, ep, mode: 'sheet',
      onKeepWatching: () => sheet.close('keep-watching'),
      onLeave: () => sheet.close('navigate'),
    });
    sheet.open(content, { label: 'MAX is active', className: 'sheet--welcome', onClose, returnFocus });
    moment('welcome', content);
    if (content.classList.contains('welcome--qr') && ctx && typeof ctx.track === 'function') {
      ctx.track('qr_view', { placement: 'welcome_sheet', series: seriesId || null, ep: Number(ep) || null });
    }
  });
  return true;
}
