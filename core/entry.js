// The plain #name links a shared claude.ai link can carry (it passes no #/route and no query): a look's home, the ad entry as a fresh visitor, and the presenter pages.

/** The ad entry: episode 1 of the demo series, as the ad would open it. The panel's "Start as an ad visitor" opens it too. */
export const AD_ENTRY = '/watch/kiss-me-never/1?src=ad&campaign=demo&ad=demo-1';

const PAGES = { flow: 'flow.html', compare: 'compare.html' };
// The flow page's own sections: a link copied there carries one of these, and the artifact opens on index.html.
const FLOW_SECTIONS = ['funnel', 'backend', 'questions', 'placeholders', 'events', 'share'];

/** The name in a plain '#name' hash (ASCII letters, digits, and hyphens), or null for a route, a key=value, or nothing. */
export function plainName(hash) {
  const m = /^#([A-Za-z0-9-]+)$/.exec(String(hash || ''));
  return m ? m[1] : null;
}

/**
 * What a plain #name asks for, or null when the hash is not one (the router takes it from there):
 * {look, path: '/'} for a look; {fresh: true, path} for #ad (a clean visitor); {page} for a presenter page.
 */
export function entryFor(hash, looks = []) {
  const name = plainName(hash);
  if (!name) return null;
  if (looks.includes(name)) return { look: name, path: '/' };
  if (name === 'ad') return { fresh: true, path: AD_ENTRY };
  if (PAGES[name]) return { page: PAGES[name] };
  if (FLOW_SECTIONS.includes(name)) return { page: 'flow.html#' + name };
  return null;
}
