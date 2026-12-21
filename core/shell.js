// App shell helpers with no DOM: the route name <html data-route> carries, each route's default tab title, the lazy screen wrapper (loads a screen on first use, then renders it in the same task; a failed load is not kept), retry with backoff and the cache-busted address a retried import needs, and the claude.ai hot reload (start through hot.ready, the snapshot of route, drafts, and memory-only state, and what a restore may use).

/** 'watch' for '/watch/a/1', 'home' for '/': the first path segment, for CSS (html[data-route]). */
export function routeName(path) {
  const seg = String(path || '/').split('/').filter(Boolean)[0];
  return seg || 'home';
}

const TITLES = {
  checkout: 'Get MAX',
  welcome: 'MAX is active',
  email: 'Access email',
  app: 'The app',
  signin: 'Sign in',
  account: 'Your account',
};

/** The tab title a route starts with; a screen may set its own in render() (the legal screen names its document). */
export function routeTitle(route, data) {
  const name = routeName(route && route.path);
  const params = (route && route.params) || {};
  const s = params.id && data && typeof data.series === 'function' ? data.series(params.id) : null;
  if (name === 'home') return 'Drama: short series';
  if (name === 'series') return s ? `${s.title} | Drama` : 'Drama';
  if (name === 'watch') return s ? `${s.title}, episode ${Number(params.ep) || 1} | Drama` : 'Drama';
  return TITLES[name] ? `${TITLES[name]} | Drama` : 'Drama';
}

/**
 * A screen that loads its module on first use. load() starts the load once; render waits for it only the first time.
 * Once the module is in, render calls it in the same task: the player defers its teardown a microtask on unmount, and a render
 * that ran a microtask later would find it gone and build a new player on every episode change (core-r2-4, -11, -13).
 */
export function lazyScreen(pattern, loader) {
  let mod = null;
  let loading = null;
  // A load that came back { failed: true } (the reload message) is shown but not kept, so the next visit tries again.
  const keep = (m) => {
    if (m && m.failed) loading = null;
    else mod = m;
    return m;
  };
  const load = () => loading || (loading = Promise.resolve().then(loader).then(keep));
  return {
    pattern,
    load,
    render(ctx) { return mod ? mod.render(ctx) : load().then((m) => m.render(ctx)); },
    mount(el, ctx) { if (mod && mod.mount) return mod.mount(el, ctx); },
    unmount() { if (mod && mod.unmount) return mod.unmount(); },
  };
}

/** Backoff before each retry (ms): short, so a first open on a cold host recovers in about 2 s. */
export const RETRY_DELAYS = [250, 600, 1200];

const defaultSleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Run fn(attempt) until it succeeds: the first try and then up to RETRY_DELAYS.length retries, waiting each delay before a retry.
 * With timeout, a try that has not settled by then counts as failed (a stalled request on a host that just published).
 * Throws the last error when every try failed.
 */
export async function retry(fn, { delays = RETRY_DELAYS, sleep = defaultSleep, timeout = 0 } = {}) {
  let last;
  for (let attempt = 0; attempt <= delays.length; attempt += 1) {
    if (attempt > 0) await sleep(delays[attempt - 1]);
    try {
      const run = Promise.resolve().then(() => fn(attempt));
      if (!timeout) return await run;
      run.catch(() => {}); // a try that fails after its timeout has passed is already counted
      const LATE = {};
      const out = await Promise.race([run, sleep(timeout).then(() => LATE)]);
      if (out === LATE) throw new Error(`no answer after ${timeout} ms`);
      return out;
    } catch (e) {
      last = e;
    }
  }
  throw last;
}

/** The address for a retried dynamic import: browsers keep a failed module import for its address, so a retry needs a new one. */
export function retryUrl(path, attempt) {
  if (!attempt) return path;
  return `${path}${path.includes('?') ? '&' : '?'}retry=${attempt}`;
}

/**
 * Boot through the claude.ai hot reload when the host offers it: hot.ready(start) hands back the last snapshot.
 * Without a host, start at once with hot.data (or {}). A host that never calls back still gets a page after wait ms.
 */
export function startWithHot({ hot, start, wait = 2000, setTimer = (fn, ms) => setTimeout(fn, ms) }) {
  if (!hot || typeof hot.ready !== 'function') { start((hot && hot.data) || {}); return; }
  let done = false;
  const once = (d) => {
    if (done) return;
    done = true;
    start(d && typeof d === 'object' ? d : {});
  };
  try { hot.ready(once); } catch { once({}); return; }
  setTimer(() => once({}), wait);
}

/** What a republish should hand back: the route and the unsent field text; the visitor state too when it lives in memory only. */
export function snapshotOf({ router, state, drafts = {} }) {
  const snap = { route: router.hash(), drafts };
  if (!state.persistent()) snap.state = state.get();
  return snap;
}

/** The parts of a snapshot a restore may use: a #/ route, text drafts, and a state object. */
export function restoreOf(d) {
  const x = d && typeof d === 'object' ? d : {};
  const route = typeof x.route === 'string' && x.route.startsWith('#/') ? x.route : null;
  const drafts = {};
  if (x.drafts && typeof x.drafts === 'object') {
    for (const [k, v] of Object.entries(x.drafts)) if (typeof v === 'string') drafts[k] = v;
  }
  const state = x.state && typeof x.state === 'object' && !Array.isArray(x.state) ? x.state : null;
  return { route, drafts, state };
}

const TEXT_TYPES = new Set(['text', 'email', 'search', 'tel', 'url', 'number', 'textarea']);
const SECRET = /pass|card|cc-|cvc|cvv|secret|token|key|otp|one-time|pin\b/i;

/** {id: text} for fields with an id and typed text; never passwords, card fields, one-time codes, or choices. fields: [{id, type, value, name, autocomplete}]. */
export function draftsFrom(fields) {
  const out = {};
  for (const f of fields || []) {
    if (!f || !f.id || !f.value || !TEXT_TYPES.has(String(f.type || 'text').toLowerCase())) continue;
    if (SECRET.test([f.id, f.name, f.autocomplete].filter(Boolean).join(' '))) continue;
    out[f.id] = String(f.value);
  }
  return out;
}
