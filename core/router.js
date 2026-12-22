// Hash router: register(pattern, screen), navigate(path, {replace}), current(); renders screens into an outlet, unmounts on leave, scrolls to top. Falls back to an in-memory route where the address cannot take one (a sandboxed host), routes plain clicks on #/ links itself, re-renders on Back to an entry with the same address, lets an intercept hook take an address change first (a plain #name typed on an open page), and lets a swap hook wrap the moment the new screen goes in (the poster morph).

/** Compile a pattern like '/watch/:id/:ep' into a matcher; match(path) returns the params object or null. */
export function compile(pattern) {
  const parts = split(pattern);
  return {
    pattern,
    match(path) {
      const segs = split(path);
      if (segs.length !== parts.length) return null;
      const params = {};
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i];
        if (p.startsWith(':')) params[p.slice(1)] = safeDecode(segs[i]);
        else if (p !== segs[i]) return null;
      }
      return params;
    },
  };
}

function split(path) {
  return String(path).split('/').filter(Boolean);
}

function safeDecode(s) {
  try { return decodeURIComponent(s); } catch { return s; }
}

/** Parse a location hash ('#/watch/a/1?src=ad') into {path, query}. */
export function parseLocation(hash) {
  let h = String(hash || '');
  if (h.startsWith('#')) h = h.slice(1);
  const qi = h.indexOf('?');
  const rawPath = qi === -1 ? h : h.slice(0, qi);
  const rawQuery = qi === -1 ? '' : h.slice(qi + 1);
  const path = '/' + split(rawPath).join('/');
  const query = {};
  for (const [k, v] of new URLSearchParams(rawQuery)) query[k] = v;
  return { path, query };
}

/**
 * Create a router. win is window (or a fake in tests); doc receives the click listener for #/ links;
 * outlet receives replaceChildren(el); context(route) adds fields to every screen ctx;
 * onNavigate(route, {external, how, sameScreen}) runs as a render starts (external: Back, Forward, a typed address, or a link;
 * sameScreen: the screen on show renders again, as on an episode change);
 * onRoute(route, {fresh, external, how}) runs after each render (fresh: a new element went in).
 * intercept(hash, how) runs first on a hashchange or popstate; when it returns true it has handled the address (main.js opens a
 * plain #name there, as on a fresh load) and the router resolves nothing for that event.
 * swap(run, {from, to, how, sameScreen, outlet, el}) puts the new screen in: it must call run() once, soon (main.js runs it inside a
 * View Transition, so a poster can grow into the next screen); the default calls it at once.
 */
export function createRouter({
  win = globalThis.window, doc = win && win.document, outlet,
  context = () => ({}), onNavigate = () => {}, onRoute = () => {}, fallback = '/', intercept = () => false,
  swap = (run) => { run(); },
} = {}) {
  const routes = [];
  let active = null; // {screen, el}
  let cur = { path: '/', params: {}, query: {} };
  let token = 0;
  let lastHash = null;
  let pending = Promise.resolve();
  let memory = null; // the route's hash while the address cannot hold it (a sandboxed host)

  function register(pattern, screen) {
    routes.push({ matcher: compile(pattern), screen });
    return api;
  }

  function find(path) {
    for (const r of routes) {
      const params = r.matcher.match(path);
      if (params) return { route: r, params };
    }
    return null;
  }

  function addressHash() {
    try { return (win && win.location && win.location.hash) || ''; } catch { return ''; }
  }

  function currentHash() {
    return memory || addressHash() || '#/';
  }

  /** Put a hash in the address (push or replace). Where that throws or does not stick, keep the route in memory instead. */
  function write(hash, replace) {
    try {
      if (replace) win.history.replaceState(null, '', hash);
      else if (addressHash() !== hash) win.history.pushState(null, '', hash);
    } catch {
      try {
        if (replace && typeof win.location.replace === 'function') win.location.replace(hash);
        else if (addressHash() !== hash) win.location.hash = hash;
      } catch { /* the address is out of reach: memory below */ }
    }
    memory = addressHash() === hash ? null : hash;
  }

  function go(path, { replace = false, how = replace ? 'replace' : 'push' } = {}) {
    const hash = '#' + (path.startsWith('/') ? path : '/' + path);
    write(hash, replace);
    return resolve(true, how);
  }

  function navigate(path, { replace = false } = {}) {
    return go(path, { replace });
  }

  function resolve(force = false, how = 'push') {
    const hash = currentHash();
    if (!force && hash === lastHash) return pending;
    lastHash = hash;
    const my = token + 1;
    const p = render(hash, how);
    if (token === my) pending = p; // a screen that redirected while it rendered has set the later render already: keep that one
    return pending;
  }

  async function render(hash, how) {
    const my = ++token;
    const external = how === 'hashchange' || how === 'popstate' || how === 'link';
    const { path, query } = parseLocation(hash);
    const hit = find(path);
    if (!hit) {
      if (path === fallback || !find(fallback)) return; // nothing to show
      return go(fallback, { replace: true, how });
    }
    const route = { path, params: hit.params, query };
    const sameScreen = !!active && active.screen === hit.route.screen;
    try { onNavigate(route, { external, how, sameScreen }); } catch (e) { console.error(e); }
    const ctx = { ...context(route), ...route, navigate };
    const before = active ? active.el : null;
    if (active && active.screen.unmount) {
      try { active.screen.unmount(); } catch (e) { console.error(e); }
    }
    active = null;
    let el;
    try {
      el = await hit.route.screen.render(ctx);
    } catch (e) {
      console.error('render failed', path, e);
      return;
    }
    if (my !== token) return; // a newer navigation won
    const from = cur;
    let ran = false;
    const run = () => {
      if (ran || my !== token) return; // once, and never for a navigation a newer one has overtaken
      ran = true;
      cur = route;
      // The same element again (the player keeps one across episodes): leave it in place, so focus inside it survives.
      const shown = outlet && outlet.firstChild === el && outlet.childNodes && outlet.childNodes.length === 1;
      if (outlet && !shown) outlet.replaceChildren(el);
      active = { screen: hit.route.screen, el };
      if (typeof win.scrollTo === 'function') win.scrollTo(0, 0);
      if (hit.route.screen.mount) {
        try { hit.route.screen.mount(el, ctx); } catch (e) { console.error(e); }
      }
      try { onRoute(route, { fresh: el !== before, external, how, el, from }); } catch (e) { console.error(e); }
    };
    let wait = null;
    try { wait = swap(run, { from, to: route, how, sameScreen, outlet, el }); } catch (e) { console.error(e); run(); }
    if (wait && typeof wait.then === 'function') await wait;
  }

  /** Plain left clicks on same-page #/ links go through navigate(): they then also work where the address cannot change. */
  function onClick(e) {
    if (!e || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target && typeof e.target.closest === 'function' ? e.target.closest('a[href]') : null;
    if (!a) return;
    const href = a.getAttribute('href') || '';
    if (!href.startsWith('#/')) return;
    const target = a.getAttribute('target');
    if ((target && target !== '_self') || a.hasAttribute('download')) return;
    e.preventDefault();
    go(href.slice(1), { how: 'link' });
  }

  /** Start listening and render the first route; start({path}) opens that route first (replacing the address). */
  /** An address change from outside the app (Back, Forward, a typed address): the intercept hook first, then the route. */
  function fromOutside(how, force) {
    memory = null;
    let taken = false;
    try { taken = !!intercept(addressHash(), how); } catch (e) { console.error(e); }
    if (!taken) resolve(force, how);
  }

  function start({ path } = {}) {
    win.addEventListener('hashchange', () => fromOutside('hashchange', false));
    // Back or Forward between entries with the same address fires no hashchange: render again anyway.
    win.addEventListener('popstate', () => fromOutside('popstate', true));
    if (doc && typeof doc.addEventListener === 'function') doc.addEventListener('click', onClick);
    if (path) write('#' + (path.startsWith('/') ? path : '/' + path), true);
    return resolve(true, 'start');
  }

  const api = {
    register,
    navigate,
    start,
    current: () => ({ path: cur.path, params: { ...cur.params }, query: { ...cur.query } }),
    /** The current route as a hash ('#/watch/a/1?src=ad'), from memory where the address cannot hold it. */
    hash: currentHash,
    inMemory: () => memory !== null,
    settled: () => pending,
  };
  return api;
}
