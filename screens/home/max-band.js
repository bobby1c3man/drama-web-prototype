// The MAX band every home layout carries: what MAX opens, every plan's price from data/pricing.json (through screens/pricing-math.js), the renewal terms in full, how to manage or cancel, and three short answers.
import { h } from '../../core/ui.js';
import { orderedPlans, renewalSentence } from '../pricing-math.js';
import { ACCOUNT } from '../chrome.js';

// The same renewal wording the paywall and checkout show (screens/pricing-math.js).
const RENEWS = 'MAX renews automatically at the end of each period until you cancel. Cancel anytime.';

/** One line per plan in paywall order: {id, label, text}, e.g. "$7.99 for the first week, then $14.99 a week." */
export function maxBandPlans(pricing) {
  if (!pricing || !Array.isArray(pricing.plans)) return [];
  const cur = pricing.currency || 'USD';
  return orderedPlans(pricing).map((p) => ({ id: p.id, label: p.label || p.id, text: renewalSentence(p, cur) }));
}

/** pricing.json as pricing-math reads it, from ctx.data. */
function pricingOf(ctx) {
  const d = ctx && ctx.data;
  if (!d || typeof d.plans !== 'function') return null;
  return { plans: d.plans() || [], currency: typeof d.currency === 'function' ? d.currency() : 'USD' };
}

const FAQ = [
  ['Where do paid episodes start?', 'The first episodes of every series are free, and each series page shows where MAX starts. Watch the free ones first: MAX is offered at the first locked episode.'],
  ['How do I cancel?', 'Cancel anytime from your account: sign in with the email you paid with, then choose Cancel MAX.'],
  ['How do I reach support?', 'Support email and phone: to be set.'],
];

/** The band itself; one per page (its heading id is fixed). */
export function maxBand(ctx) {
  const plans = maxBandPlans(pricingOf(ctx));
  return h('section', { class: 'max-band', 'aria-labelledby': 'max-band-title' },
    h('div', { class: 'max-band__inner' },
      h('div', { class: 'max-band__lead' },
        h('span', { class: 'badge-max badge-max--l', 'aria-hidden': 'true' }, 'MAX'),
        h('h2', { class: 'max-band__title', id: 'max-band-title' }, 'Every episode of every series'),
        h('p', { class: 'max-band__text' }, 'MAX opens every episode on the web and in the Drama app, with one account.')),
      h('div', { class: 'max-band__offer' },
        plans.length ? h('ul', { class: 'max-band__plans', 'aria-label': 'MAX plans' }, plans.map((p) => h('li', { class: 'max-band__plan' },
          h('span', { class: 'max-band__plan-name' }, p.label),
          h('span', { class: 'max-band__plan-price' }, p.text)))) : null,
        h('p', { class: 'max-band__terms' }, RENEWS, ' ',
          h('a', { class: 'link max-band__manage', href: ACCOUNT }, 'Manage or cancel MAX'))),
      h('dl', { class: 'max-band__faq' }, FAQ.map(([q, a]) => h('div', { class: 'max-band__qa' },
        h('dt', { class: 'max-band__q' }, q),
        h('dd', { class: 'max-band__a' }, a))))));
}
