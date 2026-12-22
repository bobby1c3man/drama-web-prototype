// Boot: starts through the claude.ai hot reload when present, retries a failed screen import or data fetch (then shows a Reload message, never a blank page; index.html shows the loading state until the first screen), opens a plain #name entry (a look, the ad entry, or a presenter page) on load and when one is typed on an open page, applies a flow link's ?step=, picks the variant, loads data and only the first route's screen (the rest after the first render), builds ctx.layout, re-renders when the look or the 768 px band changes, records ad landings, names each tab, moves focus on route changes, closes a sheet on Back or a link, mounts the prototype panel, plays the opening title on the first home visit of a session, starts the motion engine after the first screen (and never waits for it), and keeps the route and typed text across a republish.
import { createRouter, compile, parseLocation } from './router.js';
import * as state from './state.js';
import { dataApi, load } from './data.js';
import * as ui from './ui.js';
import { VARIANTS, getVariant, isVariant, resolveLayout, layoutKey } from './variants.js';
import { entryFor } from './entry.js';
import { routeName, routeTitle, startWithHot, snapshotOf, restoreOf, draftsFrom, lazyScreen, retry, retryUrl } from './shell.js';
import { loadFailed, failureView } from '../screens/_placeholder.js';
import { mountPanel, clearVisitSession, inCompareFrame } from './panel.js';

// Module path, the route it serves, and a readable name (for the placeholder when the module is missing).
const SCREENS = [
  ['../screens/home.js', '/', 'Home'],
  ['../screens/series.js', '/series/:id', 'Series'],
  ['../screens/player.js', '/watch/:id/:ep', 'Player'],
  ['../screens/checkout.js', '/checkout', 'Checkout'],
  ['../screens/welcome.js', '/welcome', 'Welcome'],
  ['../screens/email.js', '/email', 'Access email'],
  ['../screens/app.js', '/app', 'App handoff'],
  ['../screens/signin.js', '/signin', 'Sign in'],
  ['../screens/legal.js', '/legal/:doc', 'Legal'],
];
const ALIASES = [['/account', '/signin']]; // the sign-in screen also serves the web account at /account

/** Replace the address without breaking boot where the host forbids it (a sandboxed frame). */
function replaceAddress(url) {
  try { history.replaceState(history.state, '', url); } catch { /* the host keeps its own address */ }
}

/** Apply a variant: swap the skin stylesheet, set data-variant, save it, and keep ?v= in the address. */
export function applyVariant(id) {
  const v = getVariant(id);
  const link = document.getElementById('variant-css');
  if (link && String(link.getAttribute('href')).split('?')[0] !== v.stylesheet) link.setAttribute('href', v.stylesheet);
  document.documentElement.dataset.variant = v.id;
  if (state.get().variant !== v.id) state.set({ variant: v.id });
  try {
    const url = new URL(location.href);
    if (url.searchParams.get('v') !== v.id) {
      url.searchParams.set('v', v.id);
      replaceAddress(url);
    }
  } catch { /* an address that is not a URL (about:srcdoc) */ }
  return v;
}

/** ctx.layout for the current variant, panel overrides, and window width. */
export function currentLayout() {
  const st = state.get();
  return resolveLayout(st.variant, window.innerWidth, st.overrides);
}

/** Mirror the layout on <html> so skins can style by it: data-home, data-phone-player, data-desk-player, data-lock-mark, data-app-at-lock. */
function markLayout(L) {
  const d = document.documentElement.dataset;
  d.home = L.home;
  d.phonePlayer = L.phonePlayer;
  d.deskPlayer = L.deskPlayer;
  d.lockMark = L.lockMark;
  d.appAtLock = String(L.appAtLock);
  d.appPromo = String(L.appPromo);
  d.motion = L.motion;
}

function pathOf(route) {
  const q = new URLSearchParams(route.query).toString();
  return route.path + (q ? '?' + q : '');
}

let busts = 0; // each retried import gets a new address: the browser keeps a failed import for its address

/** Import a screen module, retried up to 3 times (a cold host right after a publish); after that, the reload message. */
async function loadScreen([path, pattern, name]) {
  try {
    const mod = await retry((attempt) => import(retryUrl(path, attempt ? (busts += 1) : 0)), { timeout: 15000 });
    const screen = mod.default;
    if (!screen || typeof screen.render !== 'function') throw new Error('no default export with render()');
    return screen;
  } catch (e) {
    console.warn(`[screens] ${path} not loaded after its retries, showing the reload message:`, e.message);
    return loadFailed(name, pattern, e.message);
  }
}

/** Replace the page with the short "did not load" message and its Reload button (never a blank page). */
function showFailure(detail) {
  const el = document.getElementById('app');
  if (el) {
    const view = failureView(detail);
    el.replaceChildren(view);
    const h1 = view.querySelector('h1');
    if (h1) h1.focus({ preventScroll: true });
  }
  document.documentElement.classList.add('boot-failed');
}

/** Record an ad landing once per visit state: on the first route carrying src=ad while no source is saved. */
function recordLanding(route) {
  const search = Object.fromEntries(new URLSearchParams(location.search));
  const q = { ...search, ...route.query };
  if (q.src !== 'ad' || state.get().source) return;
  const source = { src: 'ad', campaign: q.campaign || null, ad: q.ad || null, landing: route.path };
  state.set({ source });
  state.track('landing_view', { ...source, variant: state.get().variant });
}

/** A flow or compare link's ?step= (fix-flow-r1): the step's full visitor state, then the address without it. Null when there is none. */
async function applyFlowStep() {
  if (!/[?&]step=/.test(location.search)) return null;
  try {
    const { stepStateFromSearch, withoutStep } = await import('../flow.js');
    const r = stepStateFromSearch(location.search, { saved: state.get() });
    if (!r) return null;
    state.set(r.state);
    replaceAddress(withoutStep(location.href));
    return r.look;
  } catch (e) {
    console.warn('[flow] the step in this link could not be applied:', e.message);
    return null;
  }
}

/** The typed text of fields with ids (no secrets), for the hot-reload snapshot. */
function collectDrafts() {
  return draftsFrom([...document.querySelectorAll('input[id], textarea[id]')].map((e) => ({
    id: e.id, type: e.tagName === 'TEXTAREA' ? 'textarea' : e.type, value: e.value, name: e.name, autocomplete: e.autocomplete,
  })));
}

/** Put snapshot text back into empty fields of the first screen (and tell the screen, as typing would). */
function restoreDrafts(drafts) {
  for (const [id, value] of Object.entries(drafts)) {
    const el = document.getElementById(id);
    if (!el || el.value) continue;
    el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }
}

/** A play() function when this visit gets the opening title, or null. Never throws. */
async function openingFor({ look, restored }) {
  try {
    const st = state.get();
    const { openerWanted, openingSeen, prepareOpener } = await import('./opener.js');
    const ad = /[?&]src=ad\b/.test(location.search + location.hash);
    const setting = (st.overrides || {}).motion === 'calm' ? 'calm' : ui.prefersReducedMotion() ? 'off' : 'full';
    if (!openerWanted({ path: '/', level: setting, seen: openingSeen(look), ad, framed: inCompareFrame(), restored })) return null;
    return await prepareOpener({ look });
  } catch (e) {
    console.warn('[opening] not played:', e && e.message);
    return null;
  }
}

async function boot(hotData = {}) {
  const restore = restoreOf(hotData);
  if (restore.state) state.set(restore.state); // a republish while storage was off: the visitor carries over
  ui.mountToast();
  ui.inlineIcons(); // icons draw even where the frame blocks the external sprite

  // The first route: a republish keeps the viewer's route; else a plain #name from a shared link, a flow step, or the address.
  let startPath = null;
  let look = null;
  if (restore.route) {
    startPath = restore.route.slice(1);
  } else {
    const entry = entryFor(location.hash, VARIANTS.map((v) => v.id));
    if (entry && entry.page) { location.replace(entry.page); return; }
    if (entry && entry.look) look = entry.look;
    if (entry && entry.fresh) { state.reset({ source: 'ad' }); clearVisitSession(); }
    if (entry) startPath = entry.path;
    else look = await applyFlowStep();
  }
  const asked = new URLSearchParams(location.search).get('v');
  applyVariant(look || (isVariant(asked) ? asked : state.get().variant));

  const outlet = document.getElementById('app');
  // Each screen loads on first use: the first route before the first render, the others while the page is idle (shell.js lazyScreen).
  const lazies = SCREENS.map((entry) => lazyScreen(entry[1], () => loadScreen(entry)));
  const firstPath = parseLocation('#' + (startPath || location.hash.slice(1) || '/')).path;
  const first = lazies.find((l) => compile(l.pattern).match(firstPath));
  // The opening title loads beside the first home screen and never holds it back: not in within a moment of the page being ready, it does not play.
  const opening = firstPath === '/' ? openingFor({ look: document.documentElement.dataset.variant, restored: !!restore.route }) : null;
  const [res] = await Promise.all([load(), first ? first.load() : null]);
  if (!res.ok) {
    console.error('[data] not loaded after its retries:', res.error);
    showFailure('data: ' + res.error);
    return;
  }

  let renderedKey = null; // layoutKey of the last render
  const ctxExtra = () => {
    const st = state.get();
    const layout = currentLayout();
    renderedKey = layoutKey(st, window.innerWidth);
    markLayout(layout);
    return {
      state,
      data: dataApi,
      track: state.track,
      ui,
      variant: getVariant(st.variant),
      layout,
      homeLayout: layout.home,
    };
  };

  // As a route starts: name it on <html> (base.css places the toast by it), give the tab its title, and close a sheet that belongs
  // to what the visitor left: on Back, Forward, or a link, and whenever another screen takes over (a screen's own re-render keeps it).
  const onNavigate = (route, { external, sameScreen }) => {
    if (freeze && !sameScreen && document.documentElement.dataset.route === 'watch') freeze(outlet); // the way back starts from the picture
    document.documentElement.dataset.route = routeName(route.path);
    document.title = routeTitle(route, dataApi);
    if ((external || !sameScreen) && ui.sheet.isOpen()) ui.sheet.close('navigate');
  };

  let panel = null; // mounted below; places the prototype pill after every render
  let drafts = restore.drafts;
  let motion = null; // core/motion.js, once it is in (after the first screen)
  let morph = null; // core/morph.js: the poster morph around a render
  let freeze = null;
  let shown = null; // the last rendered {route, el}, for a motion engine that arrives later
  const onRoute = (route, { fresh, how, el }) => {
    shown = { route, el };
    if (motion) motion.screen(route, el, { fresh, how });
    recordLanding(route);
    if (panel && typeof panel.place === 'function') panel.place();
    if (drafts) { restoreDrafts(drafts); drafts = null; }
    // A new screen after a navigation: focus its heading when focus was left on nothing (it went with the old screen).
    const a = document.activeElement;
    if (fresh && how !== 'start' && (!a || a === document.body)) {
      const h1 = outlet.querySelector('h1') || outlet.querySelector('main');
      if (h1) {
        if (!h1.hasAttribute('tabindex')) h1.setAttribute('tabindex', '-1');
        h1.setAttribute('data-route-focus', '');
        h1.focus({ preventScroll: true });
      }
    }
  };
  // A plain #name typed or set on a page that is already open (core-r2-2, -14): the same result as a fresh load of it.
  // A look switches the look and opens its home; #ad starts a fresh visitor at the ad entry; a presenter page opens that page.
  let entering = false; // a look switch here renders once, through the navigate below, not again through the state subscription
  const intercept = (hash) => {
    const entry = entryFor(hash, VARIANTS.map((v) => v.id));
    if (!entry) return false;
    if (entry.page) { location.replace(entry.page); return true; }
    if (entry.fresh) { state.reset({ source: 'ad' }); clearVisitSession(); }
    if (entry.look) {
      entering = true;
      try { applyVariant(entry.look); } finally { entering = false; }
    }
    router.navigate(entry.path, { replace: true }); // the name leaves the address, so a reload stays where the visitor is
    return true;
  };
  try { history.scrollRestoration = 'manual'; } catch { /* the host keeps it */ } // Back puts the home where it was itself (core/morph.js); the browser's own jump would move the page before the morph
  const router = createRouter({ win: window, doc: document, outlet, context: ctxExtra, onNavigate, onRoute, intercept, swap: (run, info) => (morph ? morph(run, info) : run()) });
  for (const l of lazies) router.register(l.pattern, l);
  for (const [alias, target] of ALIASES) {
    const l = lazies.find((x) => x.pattern === target);
    if (l) router.register(alias, l);
  }

  // Re-render the current route when the look changes: the variant, a panel override, or the 768 px band.
  const rerenderIfChanged = () => {
    if (layoutKey(state.get(), window.innerWidth) === renderedKey) return;
    router.navigate(pathOf(router.current()), { replace: true });
  };
  state.subscribe((st, meta) => {
    if ((meta && meta.reset) || st.variant !== document.documentElement.dataset.variant) motion.resetLocks(); // a new visitor or a new look sees the lock in full
    if (entering) return;
    if (st.variant !== document.documentElement.dataset.variant) applyVariant(st.variant);
    rerenderIfChanged();
  });
  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(rerenderIfChanged, 150);
  });

  window.drama = { router, state, data: dataApi, ui, applyVariant, layout: currentLayout }; // for the console and the flow page
  /** The panel's "Replay the opening": the home of the current look, then its opening title over it. False when motion is calm or off. */
  const replayOpening = async () => {
    const { prepareOpener } = await import('./opener.js');
    const play = await prepareOpener({ look: document.documentElement.dataset.variant, force: true });
    if (!play) return false;
    document.documentElement.classList.add('m-opening'); // no morph under the opening
    if (router.current().path !== '/') await router.navigate('/'); else window.scrollTo(0, 0);
    play();
    return true;
  };
  window.drama.replayOpening = replayOpening;
  panel = mountPanel({ router, state, data: dataApi, ui, applyVariant, replayOpening });
  await router.start(startPath ? { path: startPath } : {});
  if (!outlet.firstElementChild) { showFailure('the first screen did not render'); return; } // a render that threw leaves the outlet empty
  const play = opening ? await Promise.race([opening, new Promise((r) => setTimeout(r, 350))]) : null;
  if (play) play().catch((e) => console.warn('[opening]', e)); // over the ready page, in the frame the loading state goes
  document.documentElement.classList.add('is-ready');

  // Motion comes last and is never needed: without it every screen works as drawn.
  Promise.all([import('./motion.js'), import('./morph.js')]).then(([mo, mp]) => {
    motion = mo.motion;
    morph = mp.createSwap({ data: dataApi });
    freeze = mp.freezeVideo;
    window.drama.motion = motion;
    return motion.start(shown || {});
  }).catch((e) => console.warn('[motion] not running:', e && e.message));

  // The other screens load while the page is idle, so later steps open at once.
  const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 600));
  idle(() => { for (const l of lazies) l.load(); });

  // claude.ai hot reload: a republish hands this back to boot (route, typed text, and the state when storage is off).
  const hot = globalThis.claude && globalThis.claude.hot;
  if (hot && typeof hot.snapshot === 'function') {
    const take = () => snapshotOf({ router, state, drafts: collectDrafts() });
    const keep = () => { try { hot.snapshot(take); } catch { /* the host refused it */ } };
    keep();
    document.addEventListener('input', keep, true);
  }
}

function fail(e) {
  console.error('[boot] the prototype failed to start:', e);
  showFailure(e && e.message);
}

startWithHot({ hot: globalThis.claude && globalThis.claude.hot, start: (d) => boot(d).catch(fail) });
