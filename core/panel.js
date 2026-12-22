// Prototype panel for presenters: a small round button (left edge over video and below a lock gate there, at the page end on phone pages and on desktop pages narrower than 1344 px, the bottom-left corner on the desktop player and wider desktop pages; never inside the compare page) that opens a sheet with the look switch, the layout switches (phone player, desktop player, lock mark, and app option at the lock), the ad-visitor start, jump to the lock, replay the opening, episode length, links to the flow and compare pages, reset, and the live event log.
import { VARIANTS, getVariant } from './variants.js';
import { AD_ENTRY } from './entry.js';

const DEFAULT_SERIES = 'kiss-me-never';
const PLAYER_NAMES = { immersive: 'Immersive', page: 'Page' };
const DESK_NAMES = { split: 'Split', column: 'Column' };
const SESSION_PREFIX = 'drama-proto-'; // the visit's session keys: sound, app banner, and QR card

function time(t) {
  const d = new Date(t);
  return [d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, '0')).join(':');
}

let uid = 0;

/** The narrowest desktop width where the corner button (x 8 to 52) stays clear of the content column, which starts at max(gutter, (width - 1200) / 2): 72 px in at 1344. */
export const CORNER_MIN_WIDTH = 1344;
/** The strip series.js and checkout.css keep under their bottom bars for the docked button: 44 px plus 8. */
export const DOCK_ROOM = 52;

/**
 * Where the pill sits. Phones: 'edge' (the left edge at mid-height) over full-screen video (the immersive player and a
 * feed trailer); 'dock' (the end of the page, in the footer's bottom room) on pages, the page player and the app handoff
 * included (the app's last 80 px are empty), so it never covers text at rest; 'none' on the feed's end screen. Desktop: 'corner'
 * (the bottom-left corner) on the player, whose sides are empty, and on pages from CORNER_MIN_WIDTH; narrower desktop pages
 * dock it as phones do, because their content starts 40 px in (core-r2-5, -8). 'none' inside the compare page.
 */
export function pillMode({ path = '/', phone = false, layout = {}, feed = false, feedEnd = false, framed = false, width = Infinity } = {}) {
  if (framed) return 'none';
  const p = String(path || '/');
  if (!phone) return p.startsWith('/watch/') || width >= CORNER_MIN_WIDTH ? 'corner' : 'dock';
  if (p.startsWith('/watch/')) return (layout && layout.phonePlayer) === 'page' ? 'dock' : 'edge';
  if (p === '/' && feed) return feedEnd ? 'none' : 'edge';
  return 'dock';
}

/**
 * Whether the docked pill needs the strip under a bottom bar now (series.js and checkout.css reserve it unless the pill is
 * .is-compact). Only near the page end, where the docked pill shows (core-r2-10). The page height is taken without the strip,
 * so adding or removing it (the page grows or shrinks by that much) cannot flip the answer back.
 */
export function dockNeedsRoom({ scrollY = 0, viewH = 0, pageH = 0, roomOn = false, room = DOCK_ROOM, margin = 16 } = {}) {
  const base = pageH - (roomOn ? room : 0);
  return scrollY + viewH > base - room - margin;
}

/** True inside the compare page's frames (same-origin parent at compare.html, or ?embed=1). A cross-origin host frame (claude.ai) is not one. */
export function inCompareFrame(win = typeof window === 'undefined' ? undefined : window) {
  try {
    if (!win || !win.parent || win.parent === win) return false;
    if (/(?:^|[?&])embed=1(?:&|$)/.test((win.location && win.location.search) || '')) return true;
    return /\/compare\.html$/.test(win.parent.location.pathname || '');
  } catch {
    return false;
  }
}

/** Drop the visit's session keys (sound on, banner closed, QR seen or folded), so a fresh ad visit starts muted with a clean banner and QR card. */
export function clearVisitSession(given) {
  try {
    // Read sessionStorage inside the try: in an opaque-origin frame the read itself throws.
    const store = given !== undefined ? given : (typeof sessionStorage === 'undefined' ? null : sessionStorage);
    if (!store) return;
    const keys = [];
    for (let i = 0; i < store.length; i++) { const k = store.key(i); if (k && k.startsWith(SESSION_PREFIX)) keys.push(k); }
    for (const k of keys) store.removeItem(k);
  } catch { /* storage off: nothing to clear */ }
}

/** A fresh ad visit: a clean visitor (the presenter settings stay), no session leftovers, then the ad entry. */
export function startAdVisit({ state, navigate, source = 'ad' }) {
  state.reset({ source });
  clearVisitSession();
  return navigate(AD_ENTRY);
}

/** Mount the pill and wire the sheet. deps = {router, state, data, ui, applyVariant, replayOpening}. Inside the compare page there is no pill. */
export function mountPanel({ router, state, data, ui, applyVariant, replayOpening = null }) {
  const { h, sheet } = ui;
  if (inCompareFrame()) return { open() {}, place() {}, el: null };

  const pill = h('button', {
    class: 'proto-pill', type: 'button', 'aria-haspopup': 'dialog', 'aria-label': 'Open the prototype panel', title: 'Prototype panel',
    onclick: open,
  }, h('span', { class: 'proto-pill__dot', 'aria-hidden': 'true' }), h('span', { class: 'proto-pill__label' }, 'Prototype'));
  document.body.append(pill);

  const feedEndShown = () => {
    const end = document.querySelector('.feed__end');
    if (!end) return false;
    const r = end.getBoundingClientRect();
    return r.top < window.innerHeight * 0.5; // the end screen fills most of the view
  };
  // .is-compact tells series.js and checkout.css to keep no strip under their bottom bars: always over video ('edge'), and
  // in 'dock' while the page end (where the docked pill shows) is out of view, so the main button sits at the bottom at rest.
  const syncRoom = () => {
    const mode = pill.dataset.mode;
    let compact = mode === 'edge';
    if (mode === 'dock') {
      const se = document.scrollingElement || document.documentElement;
      compact = !dockNeedsRoom({ scrollY: se.scrollTop, viewH: window.innerHeight, pageH: se.scrollHeight, roomOn: !pill.classList.contains('is-compact') });
    }
    if (pill.classList.contains('is-compact') !== compact) pill.classList.toggle('is-compact', compact);
  };
  // Over the immersive player's lock gate (its "Watch in the app" option makes it reach mid-height), the edge button moves below it (core-r2-7).
  const syncGate = () => {
    let below = 0;
    if (pill.dataset.mode === 'edge') {
      const body = document.querySelector('.player--immersive .pl-gate:not([hidden]) .pl-gate__body');
      if (body && body.getClientRects().length) below = Math.ceil(body.getBoundingClientRect().bottom);
    }
    if (below) pill.style.setProperty('--pill-below', below + 'px');
    else pill.style.removeProperty('--pill-below');
  };
  // main.js calls place() after every route renders (a direct load and a replace navigation fire no hashchange).
  const place = () => {
    const route = router.current();
    const phone = !(window.matchMedia && window.matchMedia('(min-width: 768px)').matches);
    const feed = !!document.querySelector('.home[data-layout="feed"]');
    const layout = typeof window.drama?.layout === 'function' ? window.drama.layout() : {};
    const mode = pillMode({ path: route.path, phone, layout, feed, feedEnd: feed && feedEndShown(), width: window.innerWidth });
    pill.dataset.mode = mode;
    pill.hidden = mode === 'none';
    syncRoom();
    syncGate();
  };
  let raf = 0;
  const later = (fn) => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; fn(); }); };
  // The feed scrolls inside its own box: follow it, so the pill steps aside on the end screen; a docked pill follows the page end.
  document.addEventListener('scroll', () => {
    if (router.current().path === '/') later(place);
    else if (pill.dataset.mode === 'dock') later(syncRoom);
  }, { capture: true, passive: true });
  window.addEventListener('resize', () => later(place)); // 1344 px is not a re-render band, so the corner or dock follows the width here
  window.addEventListener('hashchange', () => setTimeout(place, 0));
  // The gate comes and goes inside the player (a relock after Reset, the app option): follow class and hidden changes only,
  // not text, so the player's time labels do not wake it.
  if (typeof MutationObserver === 'function') {
    const app = document.getElementById('app');
    if (app) new MutationObserver(() => later(place)).observe(app, { subtree: true, attributes: true, attributeFilter: ['hidden', 'class'] });
  }
  setTimeout(place, 0);

  function currentSeriesId() {
    const r = router.current();
    if (r.params && r.params.id && data.series(r.params.id)) return r.params.id;
    if (r.query && r.query.series && data.series(r.query.series)) return r.query.series;
    const latest = data.inProgress(state.get())[0];
    return latest ? latest.series.id : DEFAULT_SERIES;
  }

  /**
   * A labelled group of toggle buttons (one pressed at a time).
   * options: [{value, label, sub?: (st) => string}]; read(st) gives the current value; choose(value) applies it.
   * Returns {el, refresh(st)}.
   */
  function segGroup(title, options, read, choose, { columns = 0 } = {}) {
    const id = `proto-g-${++uid}`;
    const buttons = options.map((o) => {
      const sub = h('span', { class: 'proto-seg__sub' });
      const btn = h('button', {
        type: 'button', class: 'proto-seg__btn',
        onclick: () => { choose(o.value); refresh(state.get()); },
      }, h('span', { class: 'proto-seg__label' }, o.label), sub);
      return { o, btn, sub };
    });
    // columns: a fixed grid (the four looks go 2 by 2, so none is left alone on a row at 390 px).
    const style = columns ? { display: 'grid', gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` } : undefined;
    const group = h('div', { class: 'proto-seg', role: 'group', 'aria-labelledby': id, style }, buttons.map((b) => b.btn));
    function refresh(st) {
      const cur = read(st);
      for (const { o, btn, sub } of buttons) {
        btn.setAttribute('aria-pressed', String(cur === o.value));
        const text = o.sub ? o.sub(st) : '';
        sub.textContent = text;
        sub.hidden = !text;
      }
    }
    refresh(state.get());
    const el = h('section', { class: 'proto-panel__group' }, h('h3', { class: 't-headline', id }, title), group);
    return { el, refresh };
  }

  function open() {
    let unsub = null;
    const log = h('ol', { class: 'proto-log', 'aria-label': 'Event log, newest first' });
    const renderLog = (st) => {
      const evs = (st.events || []).slice().reverse();
      log.replaceChildren(...(evs.length ? evs.map((e) => h('li', { class: 'proto-log__row' },
        h('span', { class: 'proto-log__name' }, e.name),
        h('span', { class: 'proto-log__time' }, time(e.t)),
        Object.keys(e.props || {}).length ? h('code', { class: 'proto-log__props' }, JSON.stringify(e.props)) : null))
        : [h('li', { class: 'proto-log__empty' }, 'No events yet. Start as an ad visitor to see the funnel events.')]));
    };

    // main.js re-renders the current route when the variant or an override changes.
    const variantGroup = segGroup('Design',
      VARIANTS.map((v) => ({ value: v.id, label: v.label, sub: () => v.blurb })),
      (st) => st.variant,
      (id) => applyVariant(id),
      { columns: 2 });

    const phoneGroup = segGroup('Phone player',
      [
        { value: null, label: 'Look default', sub: (st) => PLAYER_NAMES[getVariant(st.variant).phonePlayer] },
        { value: 'immersive', label: 'Immersive', sub: () => 'Full-bleed, right rail' },
        { value: 'page', label: 'Page', sub: () => 'Header, video, and strip' },
      ],
      (st) => (st.overrides || {}).phonePlayer ?? null,
      (v) => state.setOverride('phonePlayer', v));

    const deskGroup = segGroup('Desktop player',
      [
        { value: null, label: 'Look default', sub: (st) => DESK_NAMES[getVariant(st.variant).deskPlayer] },
        { value: 'split', label: 'Split', sub: () => 'Video left, panel right' },
        { value: 'column', label: 'Column', sub: () => 'Centered video, rail beside' },
      ],
      (st) => (st.overrides || {}).deskPlayer ?? null,
      (v) => state.setOverride('deskPlayer', v));

    const lockGroup = segGroup('Lock mark',
      [
        { value: 'padlock', label: 'Padlock', sub: () => 'Dark tab, padlock' },
        { value: 'max', label: 'MAX tag', sub: () => 'Gold corner tag' },
      ],
      (st) => (st.overrides || {}).lockMark || 'padlock',
      (v) => state.setOverride('lockMark', v));

    const appGroup = segGroup('App option at the lock',
      [
        { value: false, label: 'Off', sub: () => 'Web purchase only' },
        { value: true, label: 'On', sub: () => 'Adds "Watch in the app"' },
      ],
      (st) => !!(st.overrides || {}).appAtLock,
      (v) => state.setOverride('appAtLock', v));

    const promoGroup = segGroup('App download before purchase',
      [
        { value: true, label: 'On', sub: () => 'QR card and app bar' },
        { value: false, label: 'Off', sub: () => 'Only after purchase' },
      ],
      (st) => (st.overrides || {}).appPromo !== false,
      (v) => state.setOverride('appPromo', v));

    const motionGroup = segGroup('Motion',
      [
        { value: 'full', label: 'Full', sub: () => 'The whole show' },
        { value: 'calm', label: 'Calm', sub: () => 'Short fades only' },
      ],
      (st) => (st.overrides || {}).motion || 'full',
      (v) => state.setOverride('motion', v));

    const lengthGroup = segGroup('Episode length',
      [{ value: null, label: 'Real length' }, { value: 8, label: '8 s demo' }],
      (st) => st.demoEpisodeSeconds ?? null,
      (v) => state.set({ demoEpisodeSeconds: v }));

    const groups = [variantGroup, phoneGroup, deskGroup, lockGroup, appGroup, promoGroup, motionGroup, lengthGroup];

    const content = h('div', { class: 'proto-panel' },
      h('h2', { class: 't-title-3' }, 'Prototype'),
      h('p', { class: 't-footnote proto-panel__note' }, 'For presenting only; not part of the site.'),
      variantGroup.el,
      motionGroup.el,
      h('section', { class: 'proto-panel__group' }, h('h3', { class: 't-headline' }, 'Jump in'),
        h('div', { class: 'proto-panel__actions' },
          h('button', { type: 'button', class: 'btn btn--primary btn--m', onclick: () => {
            sheet.close('action');
            startAdVisit({ state, navigate: router.navigate, source: 'panel' });
          } }, 'Start as an ad visitor'),
          h('button', { type: 'button', class: 'btn btn--tertiary btn--m', onclick: () => {
            const id = currentSeriesId();
            const s = data.series(id);
            if (!s) { ui.toast('No series data yet'); return; }
            const ep = Math.max(1, Number(s.freeEpisodes) || 1);
            state.update((st) => ({ progress: { ...st.progress, [id]: { ep, t: Date.now(), pos: (st.demoEpisodeSeconds || 12) - 4 } } })); // four seconds before the lock
            sheet.close('action');
            router.navigate(`/watch/${id}/${ep}`);
          } }, 'Jump to the lock'),
          replayOpening ? h('button', { type: 'button', class: 'btn btn--tertiary btn--m', onclick: async () => {
            sheet.close('action');
            if (!(await replayOpening())) ui.toast('Motion is calm, so the opening does not play');
          } }, 'Replay the opening') : null)),
      phoneGroup.el,
      deskGroup.el,
      lockGroup.el,
      appGroup.el,
      promoGroup.el,
      lengthGroup.el,
      h('section', { class: 'proto-panel__group' }, h('h3', { class: 't-headline' }, 'Pages'),
        h('div', { class: 'proto-panel__actions' },
          h('a', { class: 'btn btn--tertiary btn--m', href: 'flow.html' }, 'Flow page'),
          h('a', { class: 'btn btn--tertiary btn--m', href: 'compare.html' }, 'All four side by side'))),
      h('section', { class: 'proto-panel__group' },
        h('div', { class: 'proto-panel__row' },
          h('h3', { class: 't-headline' }, 'Event log'),
          h('button', { type: 'button', class: 'btn btn--text btn--s', onclick: () => {
            state.reset({ source: 'panel' }); // the panel stays open: a sheet the reset brings up waits behind it (ui.sheet keep)
            ui.toast('Visitor state reset');
          } }, 'Reset')),
        log));

    const refreshAll = (st) => {
      renderLog(st);
      for (const g of groups) g.refresh(st);
    };
    refreshAll(state.get());
    unsub = state.subscribe(refreshAll);
    sheet.open(content, { label: 'Prototype panel', className: 'sheet--panel', keep: true, onClose: () => unsub && unsub() });
  }

  return { open, place, el: pill };
}
