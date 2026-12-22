// Pure helpers for the email, app handoff, sign-in, and legal screens: which episode and second to resume, the resume event rule, plan lines from pricing.json, store pick, the typo email, email errors, illustrations, the web account, and the legal docs.
import { money } from '../../core/ui.js';

export const DEFAULT_SERIES = 'kiss-me-never';
export const DEMO_EMAIL = 'you@example.com';
/** The web account view: the sign-in page opens it for a member, or after the sign-in link. */
export const ACCOUNT_PATH = '/signin?next=account';

/** The saved second for this series when its saved episode is ep, else 0. */
function savedPos(state, seriesId, ep) {
  const p = state && state.progress && state.progress[seriesId];
  if (!p || Number(p.ep) !== Number(ep)) return 0;
  const pos = Number(p.pos);
  return Number.isFinite(pos) && pos > 0 ? pos : 0;
}

/**
 * The series, episode, and second to resume: ?series=&ep= when valid, else the latest saved progress,
 * else kiss-me-never at its first locked episode (the welcome episode of the demo funnel).
 * pos is progress[id].pos when the saved episode is the one resumed, else 0.
 */
export function resumeTarget(data, state, query = {}) {
  const fromQuery = query && query.series ? data.series(query.series) : null;
  if (fromQuery) {
    const n = Number(query.ep);
    const total = data.totalEpisodes(fromQuery);
    const ep = Number.isInteger(n) && n >= 1 && n <= total ? n : (data.firstLocked(fromQuery) || 1);
    return { series: fromQuery, ep, total, pos: savedPos(state, fromQuery.id, ep) };
  }
  const latest = data.inProgress(state)[0];
  if (latest && latest.series) {
    const total = data.totalEpisodes(latest.series);
    const ep = Math.min(Math.max(1, Number(latest.ep) || 1), total || 1);
    return { series: latest.series, ep, total, pos: savedPos(state, latest.series.id, ep) };
  }
  const s = data.series(DEFAULT_SERIES) || data.all()[0] || null;
  if (!s) return { series: null, ep: 1, total: 0, pos: 0 };
  return { series: s, ep: data.firstLocked(s) || 1, total: data.totalEpisodes(s), pos: 0 };
}

/** Where the app's video starts: the saved second while it is inside the clip, else 0 (unknown length, or within a second of the end). */
export function resumeStart(pos, duration) {
  const p = Number(pos);
  const d = Number(duration);
  if (!Number.isFinite(p) || p <= 0 || !Number.isFinite(d) || d <= 0) return 0;
  return p < d - 1 ? p : 0;
}

/** m:ss for the resume toast (7 -> "0:07"). */
export function clock(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** The resume toast's sub-line: "Episode 10 of Kiss Me Never at 0:07", without the time when there is none. */
export function resumeLine(series, ep, pos) {
  const base = series && series.title ? `Episode ${ep} of ${series.title}` : `Episode ${ep}`;
  return Number(pos) > 0 ? `${base} at ${clock(pos)}` : base;
}

/**
 * Whether the deep-linked player sends deeplink_resume: unless the last sign-in or resume in the log
 * is already a resume of this series and episode (so a reload, Forward, a look switch, or a step jump sends nothing new).
 */
export function shouldSendResume(events, seriesId, ep) {
  const list = Array.isArray(events) ? events : [];
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const e = list[i];
    if (!e) continue;
    if (e.name === 'app_signin') return true;
    if (e.name === 'deeplink_resume') {
      const p = e.props || {};
      return !(p.series === seriesId && Number(p.ep) === Number(ep));
    }
  }
  return true;
}

/** app_signin's props: typo only when the email path met the typo address first. */
export function signinProps({ method, store, viaApple, triedTypo, series }) {
  const m = method || 'email';
  return { method: m, store, apple_hid_email: !!viaApple, typo: !!triedTypo && m === 'email', series: series || null };
}

/** One wording for a malformed address across checkout, sign-in, and the app (checkout.js emailError); the empty line is each screen's own. */
export const EMAIL_FORMAT_ERROR = 'Check the email: it should look like you@example.com.';
export function emailProblem(value, emptyMessage) {
  const v = String(value == null ? '' : value).trim();
  if (!v) return emptyMessage;
  return isEmail(v) ? null : EMAIL_FORMAT_ERROR;
}

/** A glass illustration: the lilac set on the marquee look, red elsewhere; the app frame always shows the app's own red set. */
export function illustrationSrc(name, variant, { app = false } = {}) {
  const tone = !app && variant === 'marquee' ? 'lilac' : 'red';
  return `assets/illustrations/${name}-${tone}.webp`;
}

/** A member on this device: MAX is active in this browser (bought here, or signed in by the link). */
export function isMember(state) {
  return !!(state && state.entitlement && state.entitlement.planId);
}

/** The web account view's lines from pricing.json, or null for a visitor without MAX. No date: the renewal day is not shown. price is the first period only, so the regular price shows once, in renewal. */
export function accountLines(data, state) {
  if (!isMember(state)) return null;
  const p = planLines(data, state.entitlement.planId);
  return { plan: `MAX ${p.label}`, price: p.first, summary: p.summary, renewal: p.renewal, email: state.email || DEMO_EMAIL };
}

/** The sign-in page's first view: the account for a member with ?next=account, "You are signed in" for a member otherwise, else the form. */
export function signinStartView({ member, toAccount }) {
  if (!member) return 'form';
  return toAccount ? 'account' : 'member';
}

/**
 * The app's email step on leave: {hash, email} when the email step is drawn again at the same address (a look switch
 * or the 768 px band re-render the route in place), else null. The router changes the address before it unmounts a screen it leaves.
 */
export function leftAppEmail({ screen, shownHash, hashNow, value }) {
  if (screen !== 'email' || typeof value !== 'string' || shownHash == null || shownHash !== hashNow) return null;
  return { hash: shownHash, email: value };
}

/** The typed email to put back on the next draw of the same address (even an empty one), else null. */
export function keptAppEmail(kept, hash) {
  return kept && kept.hash === hash && typeof kept.email === 'string' ? kept.email : null;
}

/** One wording for the unset support contact, the same as the footer's lines. */
export const SUPPORT_PLACEHOLDER = 'Support email and phone: to be set';

const PERIOD = { week: 'a week', month: 'a month', year: 'a year', day: 'a day' };
export function perPeriod(period) {
  return PERIOD[period] || (period ? 'a ' + period : '');
}

/**
 * Plan lines for receipts and confirmations, all from pricing.json:
 * {id, label, today, first, renewal, summary}. first is what the first period costs; renewal names the regular price
 * once, so a Price row (first) and a Renewal row never repeat each other; summary is both in one line.
 * An unknown id falls back to the first plan.
 */
export function planLines(data, planId) {
  const plans = data.plans();
  const p = data.plan(planId) || plans[0] || null;
  if (!p) return { id: null, label: 'MAX', today: money(null), first: money(null), renewal: 'Renewal price to be set', summary: 'Price to be set' };
  const intro = data.introPrice(p.id);
  const price = data.price(p.id);
  const each = perPeriod(p.period);
  if (intro != null) {
    const introPeriod = (p.intro && p.intro.period) || p.period;
    const first = `${money(intro)} for the first ${introPeriod} (introductory price)`;
    return {
      id: p.id,
      label: p.label,
      today: money(intro),
      first,
      renewal: `${money(price)} ${each} from ${introPeriod} two, until you cancel`,
      summary: `${first}, then ${money(price)} ${each}`,
    };
  }
  if (price == null) {
    return { id: p.id, label: p.label, today: money(null), first: money(null), renewal: 'Renewal price to be set', summary: money(null) };
  }
  return {
    id: p.id,
    label: p.label,
    today: money(price),
    first: `${money(price)} ${each}`,
    renewal: `Renews at ${money(price)} ${each} until you cancel`,
    summary: `${money(price)} ${each}`,
  };
}

/** 'ios' or 'android': ?store= wins (ios, apple, app-store; android, google, play), else the user agent; desktops get the App Store look. */
export function storeFor(ua = '', query = {}) {
  const q = String((query && query.store) || '').toLowerCase();
  if (['ios', 'apple', 'app-store', 'appstore'].includes(q)) return 'ios';
  if (['android', 'google', 'play', 'google-play'].includes(q)) return 'android';
  return /android/i.test(String(ua)) ? 'android' : 'ios';
}

/**
 * A believable typo of an address, made before the @ so the domain stays the reserved one:
 * the last two letters of the local part swapped (you@example.com -> yuo@example.com), or a letter
 * doubled when the local part is one letter or the swap changes nothing.
 */
export function typoOf(email) {
  const e = String(email || DEMO_EMAIL).trim();
  const at = e.lastIndexOf('@');
  if (at < 1) return e + 'm';
  const local = e.slice(0, at);
  const domain = e.slice(at);
  let typo = local.length >= 2 ? local.slice(0, -2) + local.slice(-1) + local.slice(-2, -1) : local;
  if (typo === local) typo = local + local.slice(-1);
  return `${typo}${domain}`;
}

export function sameEmail(a, b) {
  if (!a || !b) return false;
  return String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
}

export function isEmail(s) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(s || '').trim());
}

export function digits(s, max = 6) {
  return String(s || '').replace(/\D+/g, '').slice(0, max);
}

// The legal pages and the help page. The tab names match the page titles and the footer links.
const DOCS = {
  terms: { id: 'terms', title: 'Terms of Service', lead: 'The Drama Terms of Service text is being written.' },
  privacy: { id: 'privacy', title: 'Privacy Policy', lead: 'The Drama Privacy Policy text is being written.' },
  refund: { id: 'refund', title: 'Refund Policy', lead: 'The Drama Refund Policy text is being written.' },
  contact: { id: 'contact', title: 'Help and support', lead: 'If something looks wrong, write to us first and we will fix it.' },
};
const TO_BE_SET = 'To be set';
const CANCEL = { k: 'How to cancel', v: 'From your account page', href: ACCOUNT_PATH };
const COMPANY_FACTS = [
  { k: 'Company', v: TO_BE_SET },
  { k: 'US address', v: TO_BE_SET },
];
const CONTACT_FACTS = [
  { k: 'Support email', v: TO_BE_SET },
  { k: 'Support phone', v: TO_BE_SET },
];
// The app handoff's steps as the address names them (?step=); 'resume' is the flow page's name for the deep-linked episode.
export const APP_STEPS = ['store', 'signin', 'email', 'code', 'active', 'player'];
export function stepFromQuery(query) {
  const step = query && query.step === 'resume' ? 'player' : query && query.step;
  return APP_STEPS.includes(step) ? step : 'store';
}

export const LEGAL_ORDER = ['terms', 'privacy', 'refund', 'contact'];
export function legalDoc(id) {
  return DOCS[id] || null;
}
/** The tab name for a doc: its full title, as the footer names it. */
export function legalTab(id) {
  const d = DOCS[id];
  return d ? d.title : null;
}
/** The facts a doc will state that are not set yet, each {k, v, href?}: the company, the address, support, and how to cancel. */
export function legalFacts(id) {
  if (!DOCS[id]) return [];
  if (id === 'contact') return [...CONTACT_FACTS, CANCEL].map((f) => ({ ...f }));
  return [...COMPANY_FACTS, ...CONTACT_FACTS, CANCEL].map((f) => ({ ...f }));
}

export function subjectFor(series) {
  return series && series.title ? `MAX is active: continue ${series.title} in the app` : 'MAX is active: your Drama app link';
}

/** The clip and its poster frame for an episode: clips[(n - 1) % clips.length]. */
export function clipFor(series, ep) {
  const clips = (series && series.clips) || [];
  if (!clips.length) return { src: null, poster: series ? series.poster : null };
  const src = clips[(Math.max(1, Number(ep) || 1) - 1) % clips.length];
  return { src, poster: src.replace(/\.mp4$/, '.webp') };
}

export function mmss(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
}
