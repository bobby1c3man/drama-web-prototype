// The MAX paywall: a bottom sheet on phones and a centered modal up to 880 px on desktop, with the plans (Weekly, Yearly, Monthly), the coins row, the renewal terms, and sign-in; choosing a plan goes to checkout. A member sees "MAX is active" instead of the plans.
import { h, icon, sheet, ensureStyle, moment } from '../core/ui.js';
import { orderedPlans, planView, paywallTerms, coinsLine, getPlan, renewalSentence } from './pricing-math.js';
import { posterFrameFor } from './player/logic.js';

const CSS = 'styles/screens/paywall.css';

/** Link a stylesheet and resolve once it has loaded (or failed, or after 500 ms), so a sheet never opens unstyled. */
export function styleReady(href) {
  const link = ensureStyle(href);
  if (!link || link.sheet) return Promise.resolve();
  return new Promise((resolve) => {
    link.addEventListener('load', () => resolve(), { once: true });
    link.addEventListener('error', () => resolve(), { once: true });
    setTimeout(resolve, 500);
  });
}

/** A glass illustration in the look's color: lilac on the marquee look, red elsewhere. */
export function illustration(name) {
  const lilac = typeof document !== 'undefined' && document.documentElement.dataset.variant === 'marquee';
  return `assets/illustrations/${name}-${lilac ? 'lilac' : 'red'}.webp`;
}

/** The pricing object the helpers read, rebuilt from ctx.data (which wraps data/pricing.json). */
export function pricingFrom(data) {
  if (!data || typeof data.plans !== 'function') return { plans: [], coins: { packs: [] }, currency: 'USD' };
  return { plans: data.plans(), coins: data.coins(), currency: data.currency() };
}

const imageLoads = new Map();
function loadImage(src) {
  if (typeof Image === 'undefined') return Promise.resolve();
  if (!imageLoads.has(src)) {
    const img = new Image();
    imageLoads.set(src, new Promise((resolve) => { img.onload = img.onerror = () => resolve(); }));
    img.decoding = 'async';
    img.src = src;
  }
  return imageLoads.get(src);
}

/**
 * Fetch the paywall's stylesheet and its two illustrations ahead of time, so the sheet opens complete.
 * The player can call this when the last free episode starts. Resolves when all three are in (or failed).
 */
export function preloadPaywall() {
  return Promise.all([styleReady(CSS), loadImage(illustration('star')), loadImage(illustration('coins'))]).then(() => {});
}

/**
 * The gate's still as the paywall's --pw-frame custom property (marquee.css draws it blurred behind the head), or null.
 * The URL is absolute: a relative url() inside a custom property resolves against the stylesheet that uses it, not the page.
 */
export function paywallFrameStyle(series, ep, base) {
  if (!series || !base) return null;
  const still = posterFrameFor(series, ep);
  if (!still) return null;
  try { return `--pw-frame: url("${new URL(still, base).href}")`; } catch { return null; }
}

/** True when the visitor already has MAX (an entitlement with a plan). */
export function isMember(st) {
  return !!(st && st.entitlement && st.entitlement.planId);
}

/** Where "Keep watching" goes: the last episode in progress, else the series the address names, else home. */
export function keepWatchingTarget(st, query, data) {
  const latest = data && typeof data.inProgress === 'function' ? data.inProgress(st || {})[0] : null;
  if (latest && latest.series) return `/watch/${latest.series.id}/${Number(latest.ep) || 1}`;
  const q = query || {};
  const s = q.series && data && typeof data.series === 'function' ? data.series(q.series) : null;
  if (s) return `/watch/${s.id}/${Number(q.ep) || 1}`;
  return '/';
}

/** "Weekly plan: $7.99 for the first week, then $14.99 a week." from pricing.json; a general line for an unknown plan. */
export function memberPlanLine(pricing, planId) {
  const plan = getPlan(pricing, planId);
  if (!plan) return 'Every series and every episode.';
  return `${plan.label || plan.id} plan: ${renewalSentence(plan, (pricing && pricing.currency) || 'USD')}`;
}

/**
 * "MAX is active": what a member sees instead of the plans or the Pay button. One primary action, Keep watching.
 * mode 'page' (checkout) uses an h1; 'sheet' (paywall) an h2. placement goes on keep_watching_web.
 */
export function memberActive(ctx, { mode = 'sheet', placement = 'paywall_member', onKeep = () => {} } = {}) {
  const st = ctx && ctx.state && typeof ctx.state.get === 'function' ? ctx.state.get() : {};
  const pricing = pricingFrom(ctx && ctx.data);
  const planId = st.entitlement && st.entitlement.planId;
  const email = st.email || 'you@example.com';
  const Title = mode === 'page' ? 'h1' : 'h2';
  return h('div', { class: ['pw-active', 'pw-active--' + mode] },
    h('img', { class: 'pw-active__art', src: illustration('logo-d'), alt: '', width: 72, height: 72, decoding: 'async' }),
    h('div', { class: 'pw-active__copy' },
      h(Title, { class: 'pw-active__title', id: 'pw-active-title', tabindex: '-1', 'data-autofocus': true },
        h('span', { class: 'badge-max badge-max--l' }, 'MAX'), ' is active'),
      h('p', { class: 'pw-active__plan t-num' }, memberPlanLine(pricing, planId)),
      h('p', { class: 'pw-active__line' }, h('span', { class: 'pw-active__email' }, email), ' already has MAX, so there is nothing to pay. Every series and every episode is unlocked.')),
    h('button', {
      type: 'button', class: 'btn btn--primary btn--l btn--block pw-active__keep',
      onclick: () => { if (ctx && typeof ctx.track === 'function') ctx.track('keep_watching_web', { placement }); onKeep(); },
    }, icon('play'), 'Keep watching'));
}

function checkoutPath(planId, seriesId, ep) {
  const q = new URLSearchParams({ plan: planId });
  if (seriesId) q.set('series', seriesId);
  if (ep) q.set('ep', String(ep));
  return '/checkout?' + q.toString();
}

function planCard(v, onChoose) {
  const off = !v.available;
  const sub = v.thenText ? `${v.introText}, ${v.thenText}` : v.weeklyEqText ? `Works out to ${v.weeklyEqText}` : v.reason;
  return h('button', {
    type: 'button',
    class: ['pw-plan', 'pw-plan--' + v.id, v.saving !== null && 'pw-plan--anchor'],
    'data-plan': v.id,
    'aria-disabled': off ? 'true' : null,
    onclick: () => { if (!off) onChoose(v); },
  },
  h('span', { class: 'pw-plan__top' },
    h('span', { class: 'pw-plan__label' }, v.label),
    v.savingText ? h('span', { class: 'pw-plan__badge t-num' }, v.savingText) : null),
  h('span', { class: ['pw-plan__price', off && 'pw-plan__price--unset'] },
    h('span', { class: 'pw-plan__amount t-num' }, v.todayText),
    v.struckText ? h('s', { class: 'pw-plan__struck t-num' }, h('span', { class: 'vh' }, 'regular price '), v.struckText) : null,
    !v.introText && v.periodText ? h('span', { class: 'pw-plan__per' }, v.periodText) : null),
  sub ? h('span', { class: 'pw-plan__sub t-num' }, sub) : null,
  off ? null : h('span', { class: 'pw-plan__go', 'aria-hidden': 'true' }, icon('chevron-right')));
}

/** Build the paywall body (exported for the flow page and tests). */
export function paywallContent(ctx, { seriesId = null, ep = null, reason = 'locked', close = () => sheet.close('navigate') } = {}) {
  const data = ctx && ctx.data;
  const pricing = pricingFrom(data);
  const s = seriesId && data && typeof data.series === 'function' ? data.series(seriesId) : null;
  const epNum = Number(ep) || null;
  const go = (path) => { close(); if (ctx && typeof ctx.navigate === 'function') ctx.navigate(path); else location.hash = '#' + path; };
  const track = (name, props) => { if (ctx && typeof ctx.track === 'function') ctx.track(name, props); };

  const choose = (v) => {
    track('plan_select', { plan: v.id, series: s ? s.id : seriesId || null, ep: epNum, price: v.today });
    go(checkoutPath(v.id, s ? s.id : seriesId, epNum));
  };

  const context = reason === 'locked' && epNum ? `Episode ${epNum} is part of MAX` : null;
  const plans = orderedPlans(pricing).map((p) => planView(pricing, p.id)).filter(Boolean);

  const lockEp = epNum || (s && typeof data.firstLocked === 'function' ? data.firstLocked(s) : null);
  const frame = typeof document !== 'undefined' ? paywallFrameStyle(s, lockEp, document.baseURI) : null;

  return h('div', { class: 'paywall', style: frame },
    h('div', { class: 'pw-head' },
      h('img', { class: 'pw-head__art', src: illustration('star'), alt: '', width: 96, height: 96, decoding: 'async' }),
      h('div', { class: 'pw-head__text' },
        context ? h('p', { class: 'pw-head__context' }, context) : null,
        // "with MAX" never breaks apart, so the badge is never alone on the last line
        h('h2', { class: 'pw-head__title', id: 'pw-title', tabindex: '-1', 'data-autofocus': true },
          'Unlock every episode ', h('span', { class: 'pw-head__keep' }, 'with ', h('span', { class: 'badge-max badge-max--l' }, 'MAX'))),
        h('p', { class: 'pw-head__sub' }, 'Every series, on the web and in the app.'))),
    h('div', { class: 'pw-plans', role: 'group', 'aria-labelledby': 'pw-plans-label' },
      h('h3', { class: 'vh', id: 'pw-plans-label' }, 'Choose a plan'),
      plans.map((v) => planCard(v, choose))),
    h('div', { class: 'pw-coins' },
      h('img', { class: 'pw-coins__art', src: illustration('coins'), alt: '', width: 48, height: 48, decoding: 'async' }),
      h('div', { class: 'pw-coins__text' },
        h('p', { class: 'pw-coins__title' }, 'Unlock single episodes with coins'),
        h('p', { class: 'pw-coins__note' }, coinsLine(pricing)))),
    h('p', { class: 'pw-terms' }, paywallTerms(pricing)),
    h('p', { class: 'pw-signin' }, 'Already a member? ',
      h('a', { class: 'link pw-link', href: '#/signin', onclick: (e) => { e.preventDefault(); go('/signin'); } }, 'Sign in')));
}

/**
 * Open the paywall over the current screen. Tracks paywall_view; choosing a plan tracks plan_select
 * and goes to /checkout?plan=<id>&series=<id>&ep=<n>. onClose(reason) is optional.
 * A member never sees the plans: the sheet shows "MAX is active" with Keep watching, and no paywall_view is sent.
 */
export function openPaywall(ctx, { seriesId = null, ep = null, reason = 'locked', onClose } = {}) {
  const epNum = Number(ep) || null;
  const st = ctx && ctx.state && typeof ctx.state.get === 'function' ? ctx.state.get() : {};
  const ready = Promise.race([preloadPaywall(), new Promise((r) => setTimeout(r, 500))]);
  if (isMember(st)) {
    ready.then(() => {
      const onWatch = String((ctx && ctx.path) || '').startsWith('/watch/');
      const content = memberActive(ctx, {
        mode: 'sheet', placement: 'paywall_member',
        onKeep: () => {
          if (onWatch) { sheet.close('keep-watching'); return; }
          sheet.close('navigate');
          if (ctx && typeof ctx.navigate === 'function') ctx.navigate(keepWatchingTarget(st, { series: seriesId, ep: epNum }, ctx.data));
        },
      });
      sheet.open(content, { label: 'MAX is active', className: 'sheet--member', onClose });
    });
    return;
  }
  if (ctx && typeof ctx.track === 'function') ctx.track('paywall_view', { series: seriesId || null, ep: epNum, reason });
  ready.then(() => {
    const content = paywallContent(ctx, { seriesId, ep: epNum, reason });
    sheet.open(content, { label: 'Choose a MAX plan', className: 'sheet--paywall', onClose });
    moment('paywall', content, { reason });
  });
}
