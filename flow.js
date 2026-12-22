// Shared script for flow.html and compare.html: the funnel steps, the visitor state each step needs, links that carry their step in ?step= (and write its state when storage works), and the four-look comparison frames.
import { KEY, defaults } from './core/state.js';
import { VARIANTS, DEFAULT_VARIANT, isVariant, normalizeOverrides } from './core/variants.js';
import { load, dataApi as data } from './core/data.js';
import { h, money, formatViews } from './core/ui.js';
import { coinsLine } from './screens/pricing-math.js';

const SERIES = 'kiss-me-never';
const DEMO_EMAIL = 'you@example.com';
const AD = { src: 'ad', campaign: 'demo', ad: 'demo-1' };
const AD_QUERY = new URLSearchParams(AD).toString();

// Swatch per look, for the small dot beside each look link (identity only, never text):
// Drama Red, Premiere's gold, a light tint of Midnight Grey (the grey itself is 1.63:1 on the page), and Marquee's lilac.
const SWATCH = { velvet: '#C20017', premiere: '#FFD98A', midnight: '#8A9BB0', marquee: '#B465FA' };

export const LOOKS = VARIANTS.map((v) => ({ id: v.id, label: v.label, blurb: v.blurb, swatch: SWATCH[v.id] || '#6B6B73' }));

/** Free-episode count and the first locked episode of the demo series, from series.json (8 and 9 when data is missing). */
function numbers() {
  const s = data.series(SERIES);
  const free = s ? Number(s.freeEpisodes) || 8 : 8;
  const lock = (s && data.firstLocked(s)) || free + 1;
  return { s, free, lock, title: s ? s.title : 'the demo series' };
}

/** The steps, built from the data so the episode numbers never drift from series.json. */
export function buildSteps() {
  const { free, lock, title } = numbers();
  const after = { series: SERIES, ep: lock };
  const q = (o) => new URLSearchParams(o).toString();
  const paid = (now) => ({
    source: { ...AD, landing: `/watch/${SERIES}/1` },
    email: DEMO_EMAIL,
    entitlement: { planId: 'weekly', since: now },
    progress: { [SERIES]: { ep: lock, t: now } },
  });
  const watched = (ep) => (now) => ({
    source: { ...AD, landing: `/watch/${SERIES}/1` },
    progress: { [SERIES]: { ep, t: now } },
  });

  const main = [
    { id: 'ad', lane: 'watch', title: 'The ad', route: `/watch/${SERIES}/1?${AD_QUERY}`, demo: null, ad: true,
      desc: `The ad opens the player on ${title}, episode 1, muted with a clear unmute. No landing page in between.`,
      events: ['landing_view', 'episode_start'], make: () => ({}) },
    { id: 'ep1', lane: 'watch', title: 'Player, episode 1', route: `/watch/${SERIES}/1`, demo: 8,
      desc: 'Episode 1 plays at once and nothing is asked first. The demo runs each episode for 8 seconds.',
      events: ['episode_start', 'episode_complete'], make: watched(1) },
    { id: 'free', lane: 'watch', title: `Free episodes 1 to ${free}`, route: `/watch/${SERIES}/2`, demo: 8,
      desc: 'Each episode moves on to the next by itself; arrows and keys work on desktop.',
      events: ['episode_start', 'episode_complete'], make: watched(1) },
    { id: 'lock', lane: 'watch', title: `The lock at episode ${lock}`, route: `/watch/${SERIES}/${free}`, demo: 8,
      desc: `Episode ${free} ends after 8 seconds; episode ${lock} shows blurred behind a lock gate, and the paywall opens over it.`,
      events: ['episode_complete', 'episode_locked_view'], make: watched(free) },
    { id: 'paywall', lane: 'pay', title: 'Paywall', route: `/watch/${SERIES}/${lock}`, demo: null,
      desc: 'Weekly, Yearly, then Monthly, with nothing preselected; choosing a plan goes to checkout. Coins and sign-in sit below.',
      events: ['paywall_view', 'plan_select'], make: watched(free) },
    { id: 'checkout', lane: 'pay', title: 'Checkout with email', route: `/checkout?${q({ plan: 'weekly', ...after })}`, demo: null,
      desc: 'The email for the app access link comes first, then the payment methods, the order, and the renewal terms in full.',
      events: ['checkout_view', 'email_submit', 'purchase_success'], make: watched(lock) },
    { id: 'welcome', lane: 'web', title: 'Welcome', route: `/welcome?${q(after)}`, demo: null,
      desc: '"MAX is active", with "Keep watching", "Get the app", and the line saying where the access link went, with "Change". Desktop adds the QR.',
      events: ['keep_watching_web', 'app_banner_click', 'qr_view'], make: paid },
    { id: 'keep', lane: 'web', title: 'Keep watching on the web', route: `/watch/${SERIES}/${lock}?welcome=1`, demo: null,
      desc: `Episode ${lock} plays at once after payment, with the banner "Continue watching in the app".`,
      events: ['keep_watching_web', 'app_banner_click'], make: paid },
    { id: 'email', lane: 'web', title: 'The access email', route: `/email?${q(after)}`, demo: null,
      desc: 'A link and a QR code to the app, the email to sign in with, the order and renewal, and support.',
      events: ['email_link_open'], make: paid },
    { id: 'store', lane: 'app', title: 'The store', route: `/app?${q({ step: 'store', ...after })}`, demo: null,
      desc: 'The link opens the App Store or Google Play and carries the series, the episode, and a one-time token through the install.',
      events: ['store_click'], make: paid },
    { id: 'signin', lane: 'app', title: 'App sign-in', route: `/app?${q({ step: 'signin', ...after })}`, demo: null,
      desc: 'The first app screen: continue with Apple, Google, or email with a 6-digit code. The purchase is found on the account.',
      events: ['app_signin'], make: paid },
    { id: 'resume', lane: 'app', title: 'Deep-linked episode', route: `/app?${q({ step: 'resume', ...after })}`, demo: null,
      desc: `The app opens episode ${lock} where the visitor stopped: "Picked up where you left off".`,
      events: ['deeplink_resume'], make: paid },
  ];

  const organic = [
    { id: 'home', lane: 'organic', title: 'Home', route: '/', demo: null,
      desc: 'Someone types drama.com: the logo, Sign in, the series (rows, a feed, a wall, or a billboard by look), then how it works, the plans with their terms, the app with its QR, and four questions. The footer holds Company, Legal, Support, and Download. No search and no language switch.',
      events: ['qr_view', 'store_click', 'plan_select'], make: () => ({}) },
    { id: 'series', lane: 'organic', title: 'Series page', route: `/series/${SERIES}`, demo: null,
      desc: 'Poster, synopsis, "Watch episode 1", and the episode list with a padlock on each episode past the free ones. Desktop adds the Download card, and phones a slim app strip.',
      events: ['qr_view', 'store_click'], make: () => ({}) },
    { id: 'player', lane: 'organic', title: 'Player', route: `/watch/${SERIES}/1`, demo: 8,
      desc: `The same player as the ad path, with the same lock at episode ${lock}, paywall, and checkout.`,
      events: ['episode_start', 'episode_complete'], make: () => ({}) },
  ];

  // Pages beside the paths: the returning member's web sign-in, the help pages, and the legal placeholders.
  const other = [
    { id: 'returning', lane: 'other', title: 'Returning member', route: '/signin', demo: null,
      desc: 'A member on another device gives the email they paid with and gets a sign-in link.',
      events: [], make: () => ({}) },
    { id: 'account', lane: 'other', title: 'Web account', route: '/signin?next=account', demo: null,
      desc: 'A paid member sees the plan, the renewal, the email with Change, and "Cancel MAX".',
      events: ['subscription_cancel'], make: paid },
    { id: 'cancel', lane: 'other', title: 'How to cancel', route: '/legal/how-to-cancel', demo: null,
      desc: 'Four numbered steps, a button to the account, and what happens next. Open it here as a paid member and walk it to "MAX is cancelled".',
      events: ['subscription_cancel'], make: paid },
    { id: 'support', lane: 'other', title: 'Contact support', route: '/legal/contact', demo: null,
      desc: 'Direct answers to the three common needs (cancel, billing, and access in the app), then the contact details, to be set.',
      events: [], make: () => ({}) },
    { id: 'pricing', lane: 'other', title: 'Pricing, FAQ, and About', route: '/legal/pricing', demo: null,
      desc: 'The plans with the renewal terms in full and coins to be set, eight questions, and three sentences about Drama.',
      events: ['plan_select'], make: () => ({}) },
    { id: 'legal', lane: 'other', title: 'Legal pages', route: '/legal/terms', demo: null,
      desc: 'Terms of Service, Privacy Policy, Cookie Policy, and Refund Policy: each says its Drama text is being written.',
      events: [], make: () => ({}) },
  ];

  // The app's edge paths, linked from the engineering questions.
  const edges = [
    { id: 'edge-apple', lane: 'app', title: 'Apple hides the email', route: `/app?${q({ step: 'signin', edge: 'apple', ...after })}`, demo: null,
      desc: '', events: ['app_signin'], make: paid },
    { id: 'edge-typo', lane: 'app', title: 'A typo in the email', route: `/app?${q({ step: 'signin', edge: 'typo', ...after })}`, demo: null,
      desc: '', events: ['app_signin'], make: paid },
  ];

  // Compare-only: the app handoff from its first screen.
  const extra = [
    { id: 'app', lane: 'app', title: 'App handoff', route: `/app?${q(after)}`, demo: null, desc: '', events: [], make: paid },
  ];
  return { main, organic, other, edges, all: [...main, ...organic, ...other, ...edges, ...extra] };
}

function readSaved() {
  try { return JSON.parse(localStorage.getItem(KEY) || 'null') || {}; } catch { return {}; }
}

/** The full visitor state for a step in a look: a clean visitor plus what the step needs; the presenter's panel switches (saved.overrides) are kept. */
export function stateFor(step, look, now = Date.now(), saved = readSaved()) {
  return {
    ...defaults(),
    overrides: normalizeOverrides(saved && saved.overrides),
    variant: look,
    demoEpisodeSeconds: step.demo ?? null,
    ...step.make(now),
  };
}

export function writeState(step, look) {
  const next = stateFor(step, look);
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage off: the link carries ?step= instead */ }
  return next;
}

/** The link for a step in a look. ?step= lets the app rebuild the step's state when storage is off (see stepStateFromSearch). */
export function hrefFor(step, look) {
  return `index.html?v=${encodeURIComponent(look)}&step=${encodeURIComponent(step.id)}#${step.route}`;
}

/**
 * For the app's boot: the state a flow or compare link asks for in its ?step=, or null when it names no known step.
 * search is location.search; saved is the current state (its presenter switches are kept); the look is ?v=, else saved.variant, else velvet.
 * Returns {step, look, state}; the caller sets state (a full clean visitor) before the first render, then drops ?step= with withoutStep().
 */
export function stepStateFromSearch(search, { saved = {}, now = Date.now() } = {}) {
  const p = new URLSearchParams(search || '');
  const id = p.get('step');
  if (!id) return null;
  const step = buildSteps().all.find((s) => s.id === id);
  if (!step) return null;
  const v = p.get('v');
  const look = isVariant(v) ? v : isVariant(saved && saved.variant) ? saved.variant : DEFAULT_VARIANT;
  return { step, look, state: stateFor(step, look, now, saved) };
}

/** The same address without ?step=, so a reload keeps the visitor's own progress. */
export function withoutStep(href) {
  const u = new URL(href);
  u.searchParams.delete('step');
  return u.href;
}

/** A link that writes the step's state on activation (mouse, keyboard, or a new-tab open), then lets the browser navigate. */
function lookLink(step, look, { className = 'fl-look', text = look.label, label } = {}) {
  const a = h('a', {
    class: className, href: hrefFor(step, look.id),
    'aria-label': label || `Open ${step.title} in the ${look.label} look`,
    dataset: { step: step.id, look: look.id },
  }, h('span', { class: 'fl-dot', style: { background: look.swatch }, 'aria-hidden': 'true' }), text);
  const prime = () => writeState(step, look.id);
  a.addEventListener('click', prime);
  a.addEventListener('auxclick', prime);
  a.addEventListener('contextmenu', prime);
  return a;
}

/** A small mock of the ad creative for the ad step: the poster, the hook (the series tagline), the views from series.json, and the action. */
function adMock() {
  const { s } = numbers();
  if (!s) return null;
  return h('figure', { class: 'fl-ad' },
    h('img', { class: 'fl-ad__poster', src: s.poster, alt: '', width: 64, height: 96, loading: 'lazy', decoding: 'async' }),
    h('figcaption', { class: 'fl-ad__body' },
      h('span', { class: 'vh' }, 'A mock of the ad: '),
      h('span', { class: 'fl-ad__hook' }, s.tagline),
      h('span', { class: 'fl-ad__meta' }, `${s.title}, ${formatViews(s.views)} views`),
      h('span', { class: 'fl-ad__cta' }, 'Watch episode 1')));
}

function looksGroup(step) {
  return h('div', { class: 'fl-looks', role: 'group', 'aria-label': `Open ${step.title} in a look` },
    LOOKS.map((l) => lookLink(step, l)));
}

function stepCard(step, n) {
  return h('li', { class: 'fl-step', id: 'step-' + step.id },
    h('article', { class: 'fl-card' },
      h('h4', { class: 'fl-card__title' }, h('span', { class: 'fl-card__n t-num' }, n), step.title),
      step.ad ? adMock() : null,
      h('p', { class: 'fl-card__desc' }, step.desc),
      step.events.length ? h('p', { class: 'fl-card__events' }, h('span', { class: 'vh' }, 'Events: '), step.events.join(' · ')) : null,
      looksGroup(step)));
}

const LANES = [
  ['watch', 'Watch free'],
  ['pay', 'Pay on the web'],
  ['web', 'Keep watching on the web'],
  ['app', 'Into the app'],
];

function renderFunnel(root, steps) {
  let n = 0;
  const lanes = LANES.map(([id, name], i) => h('li', { class: 'fl-lane' },
    h('h3', { class: 'fl-lane__title' }, h('span', { class: 'fl-lane__n t-num' }, String(i + 1)), name),
    h('ol', { class: 'fl-steps' }, steps.main.filter((s) => s.lane === id).map((s) => stepCard(s, String(++n))))));
  root.querySelector('[data-slot="lanes"]').replaceChildren(...lanes);

  const { lock } = numbers();
  const org = steps.organic.map((s, i) => stepCard(s, 'O' + (i + 1)));
  root.querySelector('[data-slot="organic"]').replaceChildren(...org,
    h('li', { class: 'fl-join' }, h('p', null, `Joins the ad path at the lock (step 4, episode ${lock}).`)));

  const other = root.querySelector('[data-slot="other"]');
  if (other) other.replaceChildren(...steps.other.map((s, i) => stepCard(s, 'P' + (i + 1))));

  // The engineering questions open the app's edge paths with a paid visitor.
  root.querySelectorAll('[data-slot="step-looks"]').forEach((slot) => {
    const s = steps.all.find((x) => x.id === slot.dataset.step);
    if (s) slot.replaceChildren(looksGroup(s));
  });
}

/** "a", "a and b", or "a, b, and c" (the Oxford comma). */
function listText(parts) {
  if (parts.length < 3) return parts.join(' and ');
  return `${parts.slice(0, -1).join(', ')}, and ${parts[parts.length - 1]}`;
}

function renderLooksLegend(root) {
  const slot = root.querySelector('[data-slot="looks"]');
  if (!slot) return;
  slot.replaceChildren(...LOOKS.map((l) => h('li', { class: 'fl-legend__item' },
    h('span', { class: 'fl-dot', style: { background: l.swatch }, 'aria-hidden': 'true' }),
    h('strong', null, l.label), h('span', { class: 'fl-legend__blurb' }, l.blurb))));
}

/** Prices still to be set, read from pricing.json (never typed here). */
function renderPrices(root) {
  const monthly = data.plan('monthly');
  root.querySelectorAll('[data-slot="monthly"]').forEach((el) => {
    el.textContent = `${money(data.price('monthly'))}. ${monthly && monthly.note && monthly.note !== 'Price to be set' ? monthly.note : 'A monthly plan exists; it shows in the paywall but cannot be chosen yet.'}`;
  });
  root.querySelectorAll('[data-slot="coins"]').forEach((el) => {
    const c = data.coins();
    el.textContent = `${c.note || 'Prices to be set'}. Coins unlock single episodes as an alternative to MAX.`;
  });
  root.querySelectorAll('[data-slot="unset"]').forEach((el) => {
    // Quote the screens' own words: money(null) on the plans, and the paywall's coins row (screens/pricing-math.js).
    const unset = data.plans().filter((p) => data.price(p.id) == null).map((p) => `the ${p.label.toLowerCase()} plan says "${money(null)}"`);
    const parts = [...unset, `the coins row says "${coinsLine({ coins: data.coins() })}"`];
    const text = `${listText(parts)}; every price on screen comes from one prices file.`;
    el.textContent = text.charAt(0).toUpperCase() + text.slice(1);
  });
}

function wireStart(root, steps) {
  const ad = steps.main.find((s) => s.id === 'ad');
  root.querySelectorAll('[data-start]').forEach((a) => {
    const look = LOOKS.find((l) => l.id === a.dataset.start) || LOOKS[0];
    a.setAttribute('href', hrefFor(ad, look.id));
    const prime = () => writeState(ad, look.id);
    a.addEventListener('click', prime);
    a.addEventListener('auxclick', prime);
  });
}

/* ---------- compare.html ---------- */

const COMPARE_STEPS = [
  ['home', 'Home'],
  ['ad', 'Ad entry, episode 1'],
  ['lock', 'The lock'],
  ['paywall', 'Paywall'],
  ['checkout', 'Checkout'],
  ['welcome', 'Welcome'],
  ['email', 'Access email'],
  ['app', 'App handoff'],
];
const MODES = { phone: { w: 390, h: 844, label: 'Phone' }, desktop: { w: 1440, h: 900, label: 'Desktop' } };

function readHash() {
  const p = new URLSearchParams(location.hash.slice(1));
  const step = COMPARE_STEPS.some(([id]) => id === p.get('step')) ? p.get('step') : 'home';
  const mode = MODES[p.get('mode')] ? p.get('mode') : 'phone';
  return { step, mode };
}

function blank(frame) {
  return new Promise((resolve) => {
    if (!frame.getAttribute('src') || frame.getAttribute('src') === 'about:blank') return resolve();
    const done = () => { frame.removeEventListener('load', done); resolve(); };
    frame.addEventListener('load', done);
    frame.setAttribute('src', 'about:blank');
    setTimeout(done, 1500);
  });
}

function initCompare(root, steps) {
  const byId = Object.fromEntries(steps.all.map((s) => [s.id, s]));
  let cur = readHash();
  let busy = Promise.resolve();

  const stepGroup = root.querySelector('[data-slot="steps"]');
  const modeGroup = root.querySelector('[data-slot="modes"]');
  const grid = root.querySelector('[data-slot="frames"]');
  const note = root.querySelector('[data-slot="stepnote"]');

  const stepBtns = COMPARE_STEPS.map(([id, label]) => h('button', {
    type: 'button', class: 'cmp-seg__btn', 'aria-pressed': 'false', dataset: { step: id }, onclick: () => go({ step: id }),
  }, label));
  stepGroup.replaceChildren(...stepBtns);
  const modeBtns = Object.entries(MODES).map(([id, m]) => h('button', {
    type: 'button', class: 'cmp-seg__btn', 'aria-pressed': 'false', dataset: { mode: id }, onclick: () => go({ mode: id }),
  }, m.label));
  modeGroup.replaceChildren(...modeBtns);

  const tiles = LOOKS.map((l) => {
    const frame = h('iframe', { class: 'cmp-frame__iframe', title: `${l.label} look`, loading: 'eager', allow: 'autoplay; fullscreen', tabindex: '0' });
    // Same tab: a sandboxed host frame blocks new windows. The app panel's "All four side by side" leads back.
    const open = h('a', { class: 'cmp-frame__open link' }, 'Open full size');
    open.addEventListener('click', () => writeState(byId[cur.step], l.id));
    open.addEventListener('auxclick', () => writeState(byId[cur.step], l.id));
    const stage = h('div', { class: 'cmp-frame__stage' }, frame);
    const tile = h('li', { class: 'cmp-frame', dataset: { look: l.id } },
      h('div', { class: 'cmp-frame__head' },
        h('h2', { class: 'cmp-frame__title' }, h('span', { class: 'fl-dot', style: { background: l.swatch }, 'aria-hidden': 'true' }), l.label,
          h('span', { class: 'cmp-frame__blurb' }, l.blurb)),
        open),
      stage);
    return { look: l, frame, open, stage, tile };
  });
  grid.replaceChildren(...tiles.map((t) => t.tile));

  function fit() {
    const m = MODES[cur.mode];
    const top = grid.getBoundingClientRect().top + window.scrollY;
    // One head height for all four, so every frame gets the same scale and starts at the same y.
    const headH = Math.max(...tiles.map((t) => t.tile.firstChild.offsetHeight)) + 8;
    for (const t of tiles) {
      const colW = t.tile.clientWidth;
      let scale = colW / m.w;
      if (cur.mode === 'phone' && window.innerWidth >= 1100) {
        const avail = window.innerHeight - (top - window.scrollY > 0 ? Math.min(top, 260) : 0) - headH - 24;
        scale = Math.min(scale, Math.max(avail, 420) / m.h);
      }
      t.frame.style.width = m.w + 'px';
      t.frame.style.height = m.h + 'px';
      t.frame.style.transform = `scale(${scale})`;
      t.stage.style.width = Math.round(m.w * scale) + 'px';
      t.stage.style.height = Math.round(m.h * scale) + 'px';
    }
  }

  function paint() {
    stepBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.step === cur.step)));
    modeBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === cur.mode)));
    grid.dataset.mode = cur.mode;
    const label = COMPARE_STEPS.find(([id]) => id === cur.step)[1];
    note.textContent = cur.step === 'lock'
      ? `${label}: episode ${numbers().free} runs 8 seconds, then the lock gate and the paywall.`
      : `${label}: set once, shown in all four looks.`;
    for (const t of tiles) {
      t.frame.title = `${t.look.label} look, ${label}, ${MODES[cur.mode].label.toLowerCase()} size`;
      t.open.href = hrefFor(byId[cur.step], t.look.id);
      t.open.setAttribute('aria-label', `Open ${label} in the ${t.look.label} look at full size`);
    }
    fit();
  }

  async function load() {
    // Frames share one storage: empty them first so none writes over the step's state, then write it once and load all four.
    await Promise.all(tiles.map((t) => blank(t.frame)));
    const step = byId[cur.step];
    writeState(step, LOOKS[0].id);
    for (const t of tiles) t.frame.setAttribute('src', hrefFor(step, t.look.id));
  }

  function go(patch) {
    cur = { ...cur, ...patch };
    history.replaceState(null, '', `#step=${cur.step}&mode=${cur.mode}`);
    paint();
    // Width changes the layout inside the app, so a mode switch reloads too.
    busy = busy.then(load);
    return busy;
  }

  window.addEventListener('resize', fit);
  if ('ResizeObserver' in window) new ResizeObserver(fit).observe(grid);
  // An edited or pasted address (#step=...&mode=...) switches too; go() itself uses replaceState, which fires no hashchange.
  window.addEventListener('hashchange', () => {
    const next = readHash();
    if (next.step !== cur.step || next.mode !== cur.mode) go(next);
  });
  go({});
}

async function start() {
  const res = await load();
  if (!res.ok) console.warn('[flow] data not loaded:', res.error);
  const steps = buildSteps();
  const root = document.body;
  if (root.dataset.page === 'flow') {
    renderFunnel(root, steps);
    renderLooksLegend(root);
    renderPrices(root);
    wireStart(root, steps);
  } else if (root.dataset.page === 'compare') {
    initCompare(root, steps);
  }
  document.documentElement.classList.add('is-ready');
}

// Only the two presenter pages start; importing this module elsewhere (the tests, or the app reading ?step=) has no side effects.
if (typeof document !== 'undefined' && document.body && /^(flow|compare)$/.test(document.body.dataset.page || '')) start();
