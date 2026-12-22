// The homepage below the catalogue, in every home layout: how it works (watch free, unlock with MAX, continue in the app), the plans from data/pricing.json, the app with its QR and store badges, and four questions. Also the FAQ's words, which the FAQ page reads.
import { h, icon, ensureStyle } from '../../core/ui.js';
import { orderedPlans, planView, paywallTerms, renewalSentence, coinsLine } from '../pricing-math.js';
import { qrAllowed, qrCode, storeBadges, watchQr } from '../download.js';

const CSS = 'styles/screens/marketing.css';
const FALLBACK_SERIES = 'kiss-me-never';

/* ---------- Words and numbers (pure, exported for tests and the help pages) ---------- */

/** pricing.json as pricing-math reads it, from ctx.data. */
export function pricingOf(data) {
  if (!data || typeof data.plans !== 'function') return { plans: [], coins: { packs: [] }, currency: 'USD' };
  return { plans: data.plans() || [], coins: typeof data.coins === 'function' ? data.coins() : { packs: [] }, currency: typeof data.currency === 'function' ? data.currency() : 'USD' };
}

/** {free: 8, first: 9} when every series has the same number of free episodes, else null (then no copy names a number). */
export function freeEpisodes(data) {
  const all = data && typeof data.all === 'function' ? data.all() || [] : [];
  const counts = new Set(all.map((s) => Number(s.freeEpisodes)));
  if (counts.size !== 1) return null;
  const free = [...counts][0];
  return Number.isInteger(free) && free > 0 ? { free, first: free + 1 } : null;
}

/** The FAQ: {id, q, a, link?: [text, href]}, every number read from the data files. */
export function faqItems(data) {
  const n = freeEpisodes(data);
  const pricing = pricingOf(data);
  const plans = orderedPlans(pricing).map((p) => `${p.label || p.id}: ${renewalSentence(p, pricing.currency).replace(/^Price/, 'price')}`).join(' ');
  return [
    { id: 'free', q: 'Which episodes are free?', a: n
      ? `Episodes 1 to ${n.free} of every series are free. From episode ${n.first}, you watch with MAX.`
      : 'The first episodes of every series are free. Each series page shows where MAX starts.' },
    { id: 'max', q: 'What is MAX?', a: 'MAX is the Drama subscription. It opens every episode of every series, on the web and in the app, with one account.' },
    { id: 'cost', q: 'How much does MAX cost?', a: plans, link: ['See the plans', '#/legal/pricing'] },
    { id: 'charge', q: 'How will I be charged?', a: 'You pay when you choose a plan. MAX then renews automatically at the end of each period, at the price shown with the plan, until you cancel. Your account shows your plan, its price, and its renewal.' },
    { id: 'cancel', q: 'How do I cancel?', a: 'Sign in, open your account, choose "Cancel MAX", and confirm. MAX stops renewing, and you are not charged again.', link: ['See the steps', '#/legal/how-to-cancel'] },
    { id: 'app', q: 'How do I watch in the app?', a: 'Get the Drama app and sign in with the email you paid with. The app opens the episode where you stopped.' },
    { id: 'coins', q: 'Can I unlock single episodes?', a: `Yes, with coins. ${coinsLine(pricing)}.` },
    { id: 'help', q: 'How do I reach support?', a: 'The support page answers the most common questions and holds the contact details.', link: ['Contact support', '#/legal/contact'] },
  ];
}
/** The four questions the homepage shows, in order. */
export const HOME_FAQ = ['free', 'charge', 'cancel', 'app'];

/* ---------- Shared pieces ---------- */

const art = (name) => `assets/illustrations/${name}-${typeof document !== 'undefined' && document.documentElement.dataset.variant === 'marquee' ? 'lilac' : 'red'}.webp`;
const stateOf = (ctx) => (ctx && ctx.state && typeof ctx.state.get === 'function' ? ctx.state.get() : {});
const isMember = (ctx) => { const e = stateOf(ctx).entitlement; return !!(e && e.planId); };

/** Where "watch" and the plans pick up: the series in progress, else the first featured one. {id, ep} */
export function startPoint(ctx) {
  const latest = ctx.data.inProgress ? ctx.data.inProgress(stateOf(ctx))[0] : null;
  if (latest && latest.series) return { id: latest.series.id, ep: Number(latest.ep) || 1, resumed: true };
  const all = ctx.data.all();
  const s = all.find((x) => x.featured) || ctx.data.series(FALLBACK_SERIES) || all[0];
  return { id: s ? s.id : FALLBACK_SERIES, ep: 1, resumed: false };
}

/** The plan cards, as the paywall orders and words them: choosing one goes to checkout with that plan. */
export function planCards(ctx, { cls = 'mk-plans__cards' } = {}) {
  ensureStyle(CSS);
  const pricing = pricingOf(ctx.data);
  const member = isMember(ctx);
  const at = startPoint(ctx);
  return h('ul', { class: cls, 'aria-label': 'MAX plans' }, orderedPlans(pricing).map((p) => {
    const v = planView(pricing, p.id);
    const sub = v.thenText ? `${v.introText}, ${v.thenText}` : v.weeklyEqText ? `Works out to ${v.weeklyEqText}` : v.reason;
    const body = [
      h('span', { class: 'mk-plan__top' }, h('span', { class: 'mk-plan__label' }, v.label), v.savingText ? h('span', { class: 'mk-plan__badge t-num' }, v.savingText) : null),
      h('span', { class: ['mk-plan__price', !v.available && 'is-unset'] },
        h('span', { class: 'mk-plan__amount t-num' }, v.todayText),
        v.struckText ? h('s', { class: 'mk-plan__struck t-num' }, h('span', { class: 'vh' }, 'regular price '), v.struckText) : null,
        !v.introText && v.periodText ? h('span', { class: 'mk-plan__per' }, v.periodText) : null),
      sub ? h('span', { class: 'mk-plan__sub t-num' }, sub) : null,
    ];
    const cn = ['mk-plan', 'mk-plan--' + v.id, v.saving !== null && 'mk-plan--lead', !v.available && 'is-off'];
    if (!v.available || member) return h('li', null, h('div', { class: cn }, body));
    const q = new URLSearchParams({ plan: v.id });
    if (at.resumed) { q.set('series', at.id); q.set('ep', String(at.ep)); }
    return h('li', null, h('a', {
      class: cn, href: '#/checkout?' + q.toString(),
      onclick: () => ctx.track('plan_select', { plan: v.id, series: at.resumed ? at.id : null, ep: at.resumed ? at.ep : null, price: v.today }),
    }, body, h('span', { class: 'mk-plan__go' }, `Get ${v.label}`, icon('chevron-right'))));
  }));
}

/** Questions as native disclosures; open: the ids open at the start. */
export function faqList(items, { open = [], cls = 'mk-faq__list' } = {}) {
  ensureStyle(CSS);
  return h('div', { class: cls }, items.map((x) => h('details', { class: 'mk-qa', open: open.includes(x.id) ? true : null },
    h('summary', { class: 'mk-qa__q' }, h('span', null, x.q), icon('chevron-down')),
    h('div', { class: 'mk-qa__a' }, h('p', null, x.a), x.link ? h('a', { class: 'link mk-link', href: x.link[1] }, x.link[0]) : null))));
}

/* ---------- The four sections ---------- */

function how(ctx) {
  const n = freeEpisodes(ctx.data) || { free: 8, first: 9 };
  const tile = (i, locked) => h('i', { class: ['mk-tile', locked && 'is-locked'] }, String(i), locked ? h('b', null, icon('lock')) : null);
  const eight = (from, locked) => h('span', { class: 'mk-tiles' }, Array.from({ length: 8 }, (_, i) => tile(from + i, locked)));
  const glass = (name, cls = '') => h('img', { class: ['mk-step__art', cls], src: art(name), alt: '', width: 200, height: 200, loading: 'lazy', decoding: 'async' });
  const step = (cls, stage, title, line) => h('li', { class: ['mk-step', 'mk-step--' + cls], 'data-reveal': '' },
    h('div', { class: 'mk-step__stage', 'aria-hidden': 'true' }, stage),
    h('div', { class: 'mk-step__text' }, h('h3', { class: 'mk-step__title' }, title), h('p', { class: 'mk-step__line' }, line)));
  const known = freeEpisodes(ctx.data);
  return h('section', { class: 'mk-sec mk-how', 'aria-labelledby': 'mk-how-title' },
    h('h2', { class: 'mk-title', id: 'mk-how-title', 'data-reveal': '' }, known ? `The first ${known.free} episodes are free` : 'The first episodes are free'),
    h('ol', { class: 'mk-steps' },
      step('free', [eight(1, false), glass('film')], 'Watch free', known ? `Episodes 1 to ${n.free} of every series. No sign-up.` : 'The first episodes of every series. No sign-up.'),
      step('max', [eight(n.first, true), glass('star')], 'Unlock with MAX', known ? `From episode ${n.first}, one plan opens every series.` : 'One plan opens every episode of every series.'),
      step('app', [h('span', { class: 'mk-halo' }), glass('logo-d')], 'Continue in the app', 'Same account, same episode, on your phone.')));
}

function plans(ctx) {
  const member = isMember(ctx);
  const at = startPoint(ctx);
  const pricing = pricingOf(ctx.data);
  return h('section', { class: 'mk-sec mk-plans', 'aria-labelledby': 'mk-plans-title' },
    h('div', { class: 'mk-plans__lead', 'data-reveal': '' },
      h('h2', { class: 'mk-title', id: 'mk-plans-title' }, member ? 'MAX is active' : ['Every series with ', h('span', { class: 'badge-max badge-max--l' }, 'MAX')]),
      h('p', { class: 'mk-lede' }, member ? 'Every episode of every series is open.' : 'Every episode, on the web and in the app.'),
      h('a', { class: 'btn btn--primary btn--l mk-plans__watch', href: `#/watch/${encodeURIComponent(at.id)}/${at.ep}` },
        icon('play'), at.resumed ? `Continue episode ${at.ep}` : 'Watch episode 1 free')),
    h('div', { class: 'mk-plans__offer', 'data-reveal': '' },
      planCards(ctx),
      h('p', { class: 'mk-plans__terms' }, paywallTerms(pricing), ' ', h('a', { class: 'link mk-link', href: '#/legal/how-to-cancel' }, 'How to cancel'))));
}

function app(ctx) {
  const at = startPoint(ctx);
  const s = ctx.data.series(FALLBACK_SERIES) || ctx.data.series(at.id);
  const n = freeEpisodes(ctx.data);
  const qr = qrAllowed(ctx) ? qrCode('marketing', { module: 4 }) : null;
  if (qr) watchQr(qr, ctx, 'marketing');
  return h('section', { class: 'mk-sec mk-app', 'aria-labelledby': 'mk-app-title' },
    h('div', { class: 'mk-app__panel' },
      h('div', { class: 'mk-app__scene', 'aria-hidden': 'true', 'data-reveal': '' },
        h('div', { class: 'mk-phone' },
          h('img', { class: 'mk-phone__poster', src: s ? s.poster : '', alt: '', width: 405, height: 636, loading: 'lazy', decoding: 'async' }),
          h('div', { class: 'mk-phone__toast' }, icon('play'),
            h('span', null, h('b', null, s ? s.title : 'Drama'), `Resume episode ${n ? n.first : 9}`))),
        h('img', { class: 'mk-app__art', src: art('folder-heart'), alt: '', width: 200, height: 200, loading: 'lazy', decoding: 'async' })),
      h('div', { class: 'mk-app__text', 'data-reveal': '' },
        h('h2', { class: 'mk-title', id: 'mk-app-title' }, 'Pick up where you left off'),
        h('p', { class: 'mk-lede' }, 'Sign in to the Drama app, and your episode is waiting.'),
        h('div', { class: ['mk-app__get', qr && 'has-qr'] },
          qr ? h('div', { class: 'mk-app__qr' }, qr) : null,
          h('div', { class: 'mk-app__side' },
            qr ? h('p', { class: 'mk-app__scan' }, 'Scan with your phone, or choose your store.') : null,
            h('div', { class: 'mk-app__stores' }, storeBadges(ctx, 'marketing')))))));
}

function faq(ctx) {
  const all = faqItems(ctx.data);
  return h('section', { class: 'mk-sec mk-faq', 'aria-labelledby': 'mk-faq-title' },
    h('div', { class: 'mk-faq__lead', 'data-reveal': '' },
      h('h2', { class: 'mk-title', id: 'mk-faq-title' }, 'Good to know'),
      h('a', { class: 'link mk-link', href: '#/legal/faq' }, 'All questions')),
    h('div', { 'data-reveal': '' }, faqList(HOME_FAQ.map((id) => all.find((x) => x.id === id)), { open: ['free'] })));
}

/** The marketing part; home.js puts it between the catalogue and the footer of every layout. */
export function marketing(ctx) {
  ensureStyle(CSS);
  return h('div', { class: 'mk', 'data-app-end': '' }, how(ctx), plans(ctx), app(ctx), faq(ctx));
}
