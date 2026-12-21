// Pure price helpers for the paywall and checkout: plan order, today's price, the weekly saving, the weekly equivalent, renewal sentences, the checkout's total breakdown, and the pay label, all read from data/pricing.json and safe on unset prices.

export const UNSET = 'Price to be set';

// The paywall order (PLAN.md 7.7): Weekly, Yearly, then Monthly; other plans follow in file order.
const ORDER = ['weekly', 'yearly', 'monthly'];
const WEEKS_IN = { week: 1, month: 52 / 12, year: 52 };
const SYMBOL = { USD: '$' };

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const round2 = (v) => Math.round(v * 100) / 100;

export function getPlan(pricing, id) {
  const plans = pricing && Array.isArray(pricing.plans) ? pricing.plans : [];
  return plans.find((p) => p && p.id === id) || null;
}

export function orderedPlans(pricing) {
  const plans = pricing && Array.isArray(pricing.plans) ? pricing.plans.filter(Boolean) : [];
  const rank = (p) => (ORDER.includes(p.id) ? ORDER.indexOf(p.id) : ORDER.length);
  return plans.map((p, i) => ({ p, i })).sort((a, b) => rank(a.p) - rank(b.p) || a.i - b.i).map((x) => x.p);
}

/** 7.99 -> "$7.99"; null when the price is not set. */
export function formatPrice(amount, currency = 'USD') {
  const n = num(amount);
  if (n === null) return null;
  const sym = SYMBOL[currency];
  return sym ? sym + n.toFixed(2) : `${n.toFixed(2)} ${currency}`;
}

export function regularPrice(plan) {
  return plan ? num(plan.price) : null;
}

export function introPrice(plan) {
  return plan && plan.intro ? num(plan.intro.price) : null;
}

/** What is charged today: the introductory price when the plan has one, else the regular price. */
export function todayPrice(plan) {
  const i = introPrice(plan);
  return i !== null ? i : regularPrice(plan);
}

export function isAvailable(plan) {
  return todayPrice(plan) !== null;
}

/** Percent saved on the introductory period against the regular price (Math.round); null when not comparable. */
export function savingPercent(plan) {
  const i = introPrice(plan);
  const r = regularPrice(plan);
  if (i === null || r === null || r <= 0 || i >= r) return null;
  if ((plan.intro.period || plan.period) !== plan.period) return null;
  return Math.round((1 - i / r) * 100);
}

/** The regular price per week, to two decimals (yearly: price / 52). */
export function weeklyEquivalent(plan) {
  const r = regularPrice(plan);
  const weeks = plan ? WEEKS_IN[plan.period] : undefined;
  if (r === null || !weeks) return null;
  return round2(r / weeks);
}

/** "a week", "a month", "a year". */
export function periodText(period) {
  return WEEKS_IN[period] ? `a ${period}` : null;
}

/** "for the first week". */
export function introText(period) {
  return WEEKS_IN[period] ? `for the first ${period}` : null;
}

/** One sentence per plan: "$7.99 for the first week, then $14.99 a week." / "$99.99 a year." / "Price to be set." */
export function renewalSentence(plan, currency = 'USD') {
  if (!plan) return null;
  const r = formatPrice(regularPrice(plan), currency);
  if (r === null) return `${UNSET}.`;
  const i = formatPrice(introPrice(plan), currency);
  if (i !== null) return `${i} ${introText(plan.intro.period || plan.period)}, then ${r} ${periodText(plan.period)}.`;
  return `${r} ${periodText(plan.period)}.`;
}

const RENEWS = 'MAX renews automatically at the end of each period until you cancel. Cancel anytime.';

/** The renewal terms for the paywall, every plan in paywall order, then how renewal works. */
export function paywallTerms(pricing) {
  const cur = (pricing && pricing.currency) || 'USD';
  const parts = orderedPlans(pricing).map((p) => {
    const s = renewalSentence(p, cur);
    const label = p.label || p.id;
    return isAvailable(p) ? `${label}: ${s}` : `${label}: ${UNSET.toLowerCase()}.`;
  });
  return [...parts, RENEWS].join(' ');
}

/** The renewal terms for one plan at checkout: what is paid today and what follows. */
export function checkoutTerms(plan, currency = 'USD') {
  if (!plan) return null;
  const label = plan.label || plan.id;
  if (!isAvailable(plan)) return `The ${label.toLowerCase()} price is still being set. Choose another plan.`;
  const r = formatPrice(regularPrice(plan), currency);
  const i = formatPrice(introPrice(plan), currency);
  const first = i !== null
    ? `You pay ${i} today ${introText(plan.intro.period || plan.period)}, then ${r} ${periodText(plan.period)}.`
    : `You pay ${r} today for one ${plan.period}.`;
  return `${first} ${RENEWS}`;
}

/**
 * The checkout's total with details: the regular price, the introductory discount when there is one, and the total today.
 * Each line is {id, label, amount, text}; null when the plan has no price yet.
 */
export function orderLines(plan, currency = 'USD') {
  if (!plan || !isAvailable(plan)) return null;
  const label = plan.label || plan.id;
  const regular = regularPrice(plan);
  const today = todayPrice(plan);
  const lines = regular === null ? [] : [{ id: 'regular', label: `${label}, regular price`, amount: regular, text: formatPrice(regular, currency) }];
  if (introPrice(plan) !== null && regular !== null && today < regular) {
    const off = round2(today - regular);
    lines.push({ id: 'discount', label: `Introductory price ${introText(plan.intro.period || plan.period)}`, amount: off, text: '\u2212' + formatPrice(-off, currency) });
  }
  lines.push({ id: 'total', label: 'Total today', amount: today, text: formatPrice(today, currency) });
  return lines;
}

/** "Pay $7.99", or null when the plan has no price yet. */
export function payLabel(plan, currency = 'USD') {
  const t = formatPrice(todayPrice(plan), currency);
  return t === null ? null : `Pay ${t}`;
}

/** Every number a plan card or the order summary shows, or null for an unknown plan. */
export function planView(pricing, id) {
  const plan = getPlan(pricing, id);
  if (!plan) return null;
  const cur = (pricing && pricing.currency) || 'USD';
  const available = isAvailable(plan);
  const hasIntro = introPrice(plan) !== null && regularPrice(plan) !== null;
  const saving = savingPercent(plan);
  const weeklyEq = plan.period === 'week' ? null : weeklyEquivalent(plan);
  const regular = formatPrice(regularPrice(plan), cur);
  return {
    id: plan.id,
    label: plan.label || plan.id,
    period: plan.period,
    available,
    today: todayPrice(plan),
    todayText: formatPrice(todayPrice(plan), cur) || UNSET,
    regularText: regular,
    struckText: hasIntro ? regular : null,
    saving,
    savingText: saving !== null ? `${saving}% off` : null,
    introText: hasIntro ? introText(plan.intro.period || plan.period) : null,
    thenText: hasIntro ? `then ${regular} ${periodText(plan.period)}` : null,
    periodText: available ? periodText(plan.period) : null,
    weeklyEq,
    weeklyEqText: weeklyEq !== null ? `${formatPrice(weeklyEq, cur)} a week` : null,
    renewal: renewalSentence(plan, cur),
    payLabel: payLabel(plan, cur),
    reason: available ? null : 'Not available yet: the price is still being set.',
  };
}

/** The coins row's second line. */
export function coinsLine(pricing) {
  const packs = pricing && pricing.coins && Array.isArray(pricing.coins.packs) ? pricing.coins.packs : [];
  if (!packs.length) return 'Packs and prices to be set';
  return `${packs.length} packs`;
}
