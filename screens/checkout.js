// Checkout page (/checkout?plan=&series=&ep=): the email for the app access link, payment methods as big buttons (wallet first by device), the order with its total, the renewal terms, the consent sentence with a row of the three legal texts (each opens in a sheet), and a sticky Pay; a member sees "MAX is active" instead. A mock that takes no payment.
import { h, icon, sheet, prefersReducedMotion } from '../core/ui.js';
import { getPlan, planView, checkoutTerms, orderLines } from './pricing-math.js';
import { openPaywall, pricingFrom, styleReady, isMember, memberActive, keepWatchingTarget } from './paywall-sheet.js';
import { legalDoc, legalFacts } from './handoff/logic.js';

const CSS = 'styles/screens/checkout.css';
const PAYWALL_CSS = 'styles/screens/paywall.css'; // the member state's styles
const PROCESSING_MS = 900; // under 1.2 s; none under reduced motion

const EMAIL_RE = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)*\.[^\s@.]{2,}$/;

export function isValidEmail(value) {
  return EMAIL_RE.test(String(value == null ? '' : value).trim());
}

/** The inline message for the email field, or null when the address looks right. */
export function emailError(value) {
  const v = String(value == null ? '' : value).trim();
  if (!v) return 'Enter your email to get your app access link.';
  if (!isValidEmail(v)) return 'Check the email: it should look like you@example.com.';
  return null;
}

/** 'apple' for iPhone, iPad, and Mac; 'android'; else 'other'. */
export function deviceFromUA(ua) {
  const s = String(ua || '');
  if (/Android/i.test(s)) return 'android';
  if (/iPhone|iPad|iPod|Macintosh|Mac OS X/i.test(s)) return 'apple';
  return 'other';
}

/** The order of the payment buttons: the device's wallet first, then card and PayPal. */
export function methodOrder(device) {
  return [device === 'apple' ? 'apple-pay' : 'google-pay', 'card', 'paypal'];
}

/** The legal texts the consent line names, in order. */
export const CONSENT_DOCS = ['terms', 'privacy', 'refund'];

/** "By paying, you agree to the Terms of Service, the Privacy Policy, and the Refund Policy.", from the legal pages' titles. */
export function consentSentence() {
  const [a, b, c] = CONSENT_DOCS.map((id) => (legalDoc(id) || {}).title || id);
  return `By paying, you agree to the ${a}, the ${b}, and the ${c}.`;
}

/** The legal sheet's fact rows: the legal page's (company, US address, support, how to cancel), as plain text so the visitor stays in the checkout. */
export function legalSheetFacts(id) {
  return legalFacts(id).map(({ k, v }) => ({ k, v }));
}

/** The ad source for the purchase events (src, campaign, ad), or {} for an organic visitor. */
export function attribution(source) {
  if (!source || typeof source !== 'object') return {};
  return { src: source.src ?? null, campaign: source.campaign ?? null, ad: source.ad ?? null };
}

/** A route key that ignores the order of the query: '#/checkout?ep=9&plan=weekly' and '#/checkout?plan=weekly&ep=9' match. */
export function viewKey(hash) {
  let s = String(hash || '');
  if (s.startsWith('#')) s = s.slice(1);
  const qi = s.indexOf('?');
  const path = qi === -1 ? s : s.slice(0, qi);
  const q = new URLSearchParams(qi === -1 ? '' : s.slice(qi + 1));
  const pairs = [...q.entries()].sort((a, b) => (a[0] + '=' + a[1]).localeCompare(b[0] + '=' + b[1]));
  return path + '?' + new URLSearchParams(pairs).toString();
}

/** True when the checkout is drawn again on the route it just left (a look switch or the 768 px band), not opened anew. */
export function isSameView(leftHash, hash) {
  return leftHash != null && viewKey(leftHash) === viewKey(hash);
}

/**
 * What the checkout remembers when it unmounts: its own route when the address is unchanged (the router is about to draw it again),
 * else null. The router pushes a new address before it unmounts, so a move to another plan or page never counts as a redraw.
 */
export function leftView(renderedHash, hashAtUnmount) {
  return isSameView(renderedHash, hashAtUnmount) ? renderedHash : null;
}

/** The kept method when this device offers it, else the device's first. */
export function pickMethod(method, methods) {
  return methods.includes(method) ? method : methods[0];
}

/** The kept typed email (even an empty one), else the saved email, else ''. */
export function draftEmail(draft, savedEmail) {
  if (draft && typeof draft.email === 'string') return draft.email;
  return savedEmail || '';
}

function glyph(kind) {
  // Small neutral glyphs for card and PayPal (no brand logos); wallets use the sprite's apple and google marks.
  if (kind === 'apple-pay') return icon('apple');
  if (kind === 'google-pay') return icon('google');
  const line = { fill: 'none', stroke: 'currentColor', 'stroke-width': '1.5' };
  const parts = kind === 'card'
    ? [h('rect', { x: '2.75', y: '5.75', width: '18.5', height: '12.5', rx: '2.25', ...line }), h('rect', { x: '2.75', y: '9', width: '18.5', height: '2.5', fill: 'currentColor' })]
    : [h('path', { d: 'M4.75 7.75A2 2 0 0 1 6.75 5.75h10.5a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2H6.75a2 2 0 0 1-2-2z', ...line }), h('path', { d: 'M15 11.25h4.25v3.5H15a1.75 1.75 0 0 1 0-3.5z', ...line })];
  return h('svg', { class: 'icon co-glyph', viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' }, parts);
}
const METHOD_NAME = { 'apple-pay': 'Apple Pay', 'google-pay': 'Google Pay', card: 'Card', paypal: 'PayPal' };

/** The red status triangle that gives the email error a shape as well as a color. */
function warningGlyph() {
  return h('svg', { class: 'co-warn', viewBox: '0 0 16 16', width: 16, height: 16, 'aria-hidden': 'true', focusable: 'false' },
    h('path', { d: 'M8 1.5 15 14.25H1z', fill: 'currentColor' }),
    h('path', { d: 'M8 6v4', stroke: 'var(--bg, #111)', 'stroke-width': '1.6', 'stroke-linecap': 'round' }),
    h('circle', { cx: '8', cy: '12', r: '0.9', fill: 'var(--bg, #111)' }));
}

/** A legal text in a large sheet over the checkout, so the typed email and the chosen method stay. */
function openLegal(id) {
  const doc = legalDoc(id);
  if (!doc) return;
  const body = h('article', { class: 'co-legal-doc', 'aria-labelledby': 'co-legal-title' },
    h('h2', { class: 'co-legal-doc__title', id: 'co-legal-title', tabindex: '-1', 'data-autofocus': true }, doc.title),
    h('div', { class: 'co-legal-doc__body t-prose' },
      h('p', null, doc.lead || `The Drama ${doc.title} text is being written.`),
      h('p', null, 'The full text will be here.')),
    h('dl', { class: 'co-legal-doc__facts' },
      legalSheetFacts(id).map((f) => h('div', { class: 'co-legal-doc__fact' }, h('dt', null, f.k), h('dd', null, f.v)))),
    h('button', { type: 'button', class: 'btn btn--tertiary btn--l btn--block co-legal-doc__back', onclick: () => sheet.close('button') }, 'Back to checkout'));
  sheet.open(body, { label: doc.title, className: 'sheet--legal' });
}

function legalLink(id, text) {
  return h('a', {
    class: 'link co-doc', href: `#/legal/${id}`,
    onclick: (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return; // a new tab keeps the page link
      e.preventDefault();
      openLegal(id);
    },
  }, text);
}

/** The shared site header (screens/chrome.js) when it is there; a minimal back-and-logo bar when it is not. */
export async function pageHeader(ctx, { back = null } = {}) {
  try {
    const m = await import('./chrome.js');
    if (m && typeof m.header === 'function') return m.header(ctx, { back });
  } catch (e) {
    console.warn('[checkout] chrome.js not loaded, using a plain header:', e && e.message);
  }
  return h('header', { class: 'pw-fallback-header' },
    typeof back === 'string' ? h('a', { class: 'pw-fallback-header__back', href: back, 'aria-label': 'Back' }, icon('back')) : null,
    h('a', { class: 'pw-fallback-header__logo', href: '#/', 'aria-label': 'Drama, home' },
      h('img', { src: 'assets/brand/logo.svg', alt: '', width: 82, height: 29 })));
}

let processingTimer = null;
let draft = null; // {email, method}: what the visitor typed and chose, restored when the same route is drawn again
let renderedHash = null; // location.hash of the checkout on screen
let leftHash = null; // the checkout's route when it unmounted for a redraw, else null
let sameView = false; // this render redraws the route it just left; mount sends no second checkout_view

const currentHash = () => (typeof location !== 'undefined' ? location.hash : '');

export default {
  pattern: '/checkout',

  async render(ctx) {
    renderedHash = currentHash();
    sameView = isSameView(leftHash, renderedHash);
    leftHash = null;
    const kept = sameView ? draft : null;
    if (!sameView) draft = null;

    const st = ctx.state && typeof ctx.state.get === 'function' ? ctx.state.get() : {};
    const s = ctx.query.series && ctx.data && typeof ctx.data.series === 'function' ? ctx.data.series(ctx.query.series) : null;
    const ep = Number(ctx.query.ep) || null;
    const back = s ? `#/watch/${encodeURIComponent(s.id)}/${ep || 1}` : '#/';

    // A member is never asked to pay twice: "MAX is active" and Keep watching, no form and no Pay.
    if (isMember(st)) {
      await Promise.all([styleReady(CSS), styleReady(PAYWALL_CSS)]);
      const header = await pageHeader(ctx, { back });
      return h('div', { class: 'checkout checkout--member' }, header,
        h('main', { class: 'checkout__main', id: 'main' },
          memberActive(ctx, { mode: 'page', placement: 'checkout_member', onKeep: () => ctx.navigate(keepWatchingTarget(st, ctx.query, ctx.data)) })));
    }

    await styleReady(CSS);
    const pricing = pricingFrom(ctx.data);
    const planId = ctx.query.plan || '';
    const plan = getPlan(pricing, planId);
    const v = planView(pricing, planId);
    const device = ['apple', 'android', 'other'].includes(ctx.query.device) ? ctx.query.device : deviceFromUA(globalThis.navigator && navigator.userAgent);
    const methods = methodOrder(device);
    const header = await pageHeader(ctx, { back });
    const seeOtherPlans = () => openPaywall(ctx, { seriesId: s ? s.id : null, ep, reason: 'checkout' });

    // No known plan: ask the visitor to choose one.
    if (!v) {
      return h('div', { class: 'checkout' }, header,
        h('main', { class: 'checkout__main', id: 'main' },
          h('h1', { class: 'checkout__title' }, 'Choose a plan first'),
          h('p', { class: 'checkout__lead' }, 'Choose a MAX plan to continue.'),
          h('button', { type: 'button', class: 'btn btn--primary btn--l btn--block', onclick: seeOtherPlans }, 'See MAX plans')));
    }

    const chosen = pickMethod(kept && kept.method, methods);
    draft = { email: draftEmail(kept, st.email), method: chosen };

    // The email for the app access link: label, field, the error right under the field, then the hint.
    const errorText = h('span', { class: 'co-email__error-text' });
    const errorEl = h('p', { class: 'field__error co-email__error', id: 'co-email-error', role: 'alert', hidden: true }, warningGlyph(), errorText);
    const input = h('input', {
      class: 'input', id: 'co-email', name: 'email', type: 'email', autocomplete: 'email', inputmode: 'email',
      autocapitalize: 'off', spellcheck: 'false', placeholder: 'you@example.com', required: true,
      'aria-describedby': 'co-email-error co-email-hint', value: draft.email || null,
    });
    const showError = (msg) => {
      errorEl.hidden = !msg;
      errorText.textContent = msg || '';
      if (msg) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
    };
    input.addEventListener('blur', () => { if (input.value.trim()) showError(emailError(input.value)); });
    input.addEventListener('input', () => {
      draft.email = input.value;
      if (!errorEl.hidden) showError(emailError(input.value));
    });

    const cardBox = h('div', { class: 'co-card', id: 'co-card', hidden: chosen !== 'card' },
      h('div', { class: 'co-card__fields', 'aria-hidden': 'true' },
        h('span', { class: 'co-card__box co-card__box--wide' }, 'Card number'),
        h('span', { class: 'co-card__box' }, 'MM / YY'),
        h('span', { class: 'co-card__box' }, 'CVC')),
      h('p', { class: 'co-card__note' }, 'On the live site, card details go into the payment provider\u2019s secure form here.'));

    const methodTiles = methods.map((m) => h('label', { class: 'co-method', 'data-method': m },
      h('input', { class: 'co-method__input', type: 'radio', name: 'method', value: m, checked: m === chosen,
        onchange: () => {
          draft.method = m;
          cardBox.hidden = m !== 'card';
          if (m === 'card') cardBox.scrollIntoView({ block: 'nearest', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
        } }),
      h('span', { class: 'co-method__mark' }, glyph(m)),
      h('span', { class: 'co-method__name' }, METHOD_NAME[m]),
      h('span', { class: 'co-method__radio', 'aria-hidden': 'true' })));

    // The order: what is bought, the total today (with the introductory discount behind Details), and what follows.
    const what = s ? (ep ? `${s.title}, from episode ${ep}` : s.title) : 'Every series and every episode';
    const lines = orderLines(plan, pricing.currency);
    const total = lines ? lines.find((l) => l.id === 'total') : null;
    const detailLines = lines ? lines.filter((l) => l.id !== 'total') : [];
    const hasDetails = detailLines.some((l) => l.id === 'discount');
    const detailsEl = hasDetails
      ? h('dl', { class: 'co-total__details', id: 'co-total-details', hidden: true },
        detailLines.map((l) => h('div', { class: ['co-total__line', 'co-total__line--' + l.id] },
          h('dt', null, l.label), h('dd', { class: 't-num' }, l.text))))
      : null;
    const toggle = hasDetails
      ? h('button', {
        type: 'button', class: 'btn btn--text btn--s co-total__toggle', 'aria-expanded': 'false', 'aria-controls': 'co-total-details',
        onclick: (e) => {
          const open = detailsEl.hidden;
          detailsEl.hidden = !open;
          e.currentTarget.setAttribute('aria-expanded', String(open));
          e.currentTarget.querySelector('.co-total__toggle-label').textContent = open ? 'Hide details' : 'Details';
        },
      }, h('span', { class: 'co-total__toggle-label' }, 'Details'), icon('chevron-down', { className: 'co-total__chev' }))
      : null;

    const summary = h('section', { class: 'co-summary', 'aria-labelledby': 'co-summary-title' },
      h('div', { class: 'co-summary__row' },
        s && s.poster ? h('img', { class: 'co-summary__poster', src: s.poster, alt: '', width: 56, height: 88, decoding: 'async' }) : null,
        h('div', { class: 'co-summary__what' },
          h('h2', { class: 'co-summary__plan', id: 'co-summary-title' }, h('span', { class: 'badge-max' }, 'MAX'), ' ', v.label),
          h('p', { class: 'co-summary__series' }, what))),
      h('div', { class: 'co-total' },
        h('div', { class: 'co-total__row' },
          h('div', { class: 'co-total__label' }, h('span', null, 'Total today'), toggle),
          h('span', { class: ['co-total__amount', 'co-summary__amount', 't-num', !v.available && 'is-unset'] }, total ? total.text : v.todayText)),
        detailsEl),
      // A plan with no price yet says why here, in the order, so the Pay bar holds only "See other plans".
      v.available
        ? h('p', { class: 'co-summary__then t-num' }, v.thenText ? `${cap(v.thenText)} until you cancel` : `Renews at ${v.regularText} ${v.periodText} until you cancel`)
        : h('p', { class: 'co-summary__then co-summary__why' }, checkoutTerms(plan, pricing.currency)));

    const payText = h('span', { class: 'co-pay__label' }, v.payLabel || 'Pay');
    const payBtn = h('button', {
      type: 'submit', class: 'btn btn--primary btn--l btn--block co-pay',
      disabled: !v.available, 'aria-disabled': v.available ? null : 'true',
    }, payText);

    const form = h('form', { class: 'co-form', novalidate: true, 'aria-labelledby': 'co-title' },
      h('div', { class: 'field co-email' },
        h('label', { class: 'field__label', for: 'co-email' }, 'Email for your app access link'),
        input,
        errorEl,
        h('p', { class: 'field__hint', id: 'co-email-hint' }, 'We send the link that opens the app here. Sign in to the app with this email.')),
      h('fieldset', { class: 'co-methods' },
        h('legend', { class: 'field__label co-methods__legend' }, 'Payment method'),
        h('div', { class: 'co-methods__grid' }, methodTiles),
        cardBox),
      summary,
      h('ul', { class: 'co-trust', 'aria-label': 'Payment and support' },
        h('li', null, icon('lock', { className: 'co-trust__icon' }), 'Payment by Stripe'),
        h('li', null, icon('check', { className: 'co-trust__icon' }), 'We never see your card details'),
        h('li', null, icon('mail', { className: 'co-trust__icon' }), 'Support contact to be set')),
      h('p', { class: 'co-proto' }, 'This is a prototype: no payment is taken and no card details are asked for.'),
      // The renewal terms and the consent sit directly above the Pay bar, which keeps its own height in the flow.
      v.available ? h('p', { class: 'co-terms' }, checkoutTerms(plan, pricing.currency)) : null,
      // The consent as a plain sentence, then the three texts as a row of 44 px links, so no link's hit area sits on another's.
      h('div', { class: 'co-consent' },
        h('p', { class: 'co-legal' }, consentSentence()),
        h('ul', { class: 'co-docs', 'aria-label': 'Read the legal texts' },
          CONSENT_DOCS.map((id) => h('li', null, legalLink(id, (legalDoc(id) || {}).title || id))))),
      // A plan with no price yet cannot be bought: the order card says why, and the bar offers the other plans instead of Pay.
      v.available
        ? h('div', { class: 'co-paybar' }, h('p', { class: 'co-paybar__then t-num' }, v.thenText ? `${cap(v.thenText)} until you cancel` : `Renews at ${v.regularText} ${v.periodText} until you cancel`), payBtn)
        : h('div', { class: 'co-paybar co-paybar--unset' },
          h('button', { type: 'button', class: 'btn btn--primary btn--l btn--block', onclick: seeOtherPlans }, 'See other plans')));

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!v.available || payBtn.disabled) return;
      const msg = emailError(input.value);
      showError(msg);
      if (msg) {
        input.focus({ preventScroll: true });
        input.scrollIntoView({ block: 'center', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
        return;
      }
      const email = input.value.trim();
      const method = (form.querySelector('input[name="method"]:checked') || {}).value || methods[0];
      const where = { plan: v.id, series: s ? s.id : null, ep };
      const src = attribution(ctx.state.get().source);
      ctx.track('email_submit', { ...where, method, ...src });

      const finish = () => {
        processingTimer = null;
        draft = null;
        ctx.state.set({ email, entitlement: { planId: v.id, since: Date.now() } });
        ctx.track('purchase_success', { ...where, method, amount: v.today, currency: pricing.currency || 'USD', ...src });
        const target = s ? `/watch/${s.id}/${ep || 1}?welcome=1` : '/welcome';
        ctx.navigate(target, { replace: true });
      };

      if (prefersReducedMotion()) { finish(); return; }
      payBtn.disabled = true;
      payBtn.setAttribute('aria-busy', 'true');
      form.classList.add('is-processing');
      for (const el of form.querySelectorAll('input')) el.disabled = true;
      payText.textContent = 'Processing';
      payBtn.prepend(h('span', { class: 'co-spinner', 'aria-hidden': 'true' }));
      processingTimer = setTimeout(finish, PROCESSING_MS);
    });

    return h('div', { class: 'checkout' },
      header,
      h('main', { class: 'checkout__main', id: 'main' },
        h('h1', { class: 'checkout__title', id: 'co-title' }, 'Get MAX'),
        form));
  },

  mount(el, ctx) {
    // One checkout_view per route: a redraw of the same route (a look switch, the 768 px band) is not a new view; a member sees no checkout.
    if (sameView || el.classList.contains('checkout--member')) return;
    const plan = ctx.query.plan || null;
    const v = planView(pricingFrom(ctx.data), plan || '');
    ctx.track('checkout_view', { plan, series: ctx.query.series || null, ep: Number(ctx.query.ep) || null, available: !!(v && v.available) });
  },

  unmount() {
    leftHash = leftView(renderedHash, currentHash());
    renderedHash = null;
    if (processingTimer) { clearTimeout(processingTimer); processingTimer = null; }
  },
};

function cap(s) {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}
