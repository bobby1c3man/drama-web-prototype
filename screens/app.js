// The app handoff (/app): a phone frame (full screen on phones) walking store listing, sign-in, email and code, "MAX is active", and the deep-linked episode at the saved second, with a step list and the two edge-path switches beside it.
import { h, icon, ensureStyle, isDesktop, prefersReducedMotion, sheet, formatViews } from '../core/ui.js';
import { resumeTarget, planLines, storeFor, typoOf, sameEmail, digits, clipFor, mmss, DEMO_EMAIL, stepFromQuery, resumeStart, resumeLine, shouldSendResume, signinProps, emailProblem, illustrationSrc, ACCOUNT_PATH, leftAppEmail, keptAppEmail } from './handoff/logic.js';
import { likeCount } from './player/logic.js';

const FRAME_W = 393;
const FRAME_H = 852;
const BEZEL = 10;
const RESEND_SECONDS = 30;

const STEPS = [
  { key: 'store', letter: 'A', label: 'Store listing', sub: 'Get, then Open' },
  { key: 'signin', letter: 'B', label: 'Sign-in screen', sub: 'Apple, Google, or email' },
  { key: 'email', letter: 'C', label: 'Email and code', sub: 'A 6-digit code, no password' },
  { key: 'active', letter: 'D', label: 'MAX is active', sub: 'The purchase is found' },
  { key: 'player', letter: 'E', label: 'Back in the episode', sub: 'The deep link resumes it' },
];

// Which step each inner screen belongs to, and the step key written to the address.
const STEP_OF = { opening: 'store', store: 'store', signin: 'signin', signing: 'signin', restoring: 'signin', 'none-restore': 'signin', email: 'email', code: 'email', checking: 'email', 'none-apple': 'signin', 'none-typo': 'email', active: 'active', player: 'player' };
const URL_STEP = { opening: 'store', store: 'store', signin: 'signin', signing: 'signin', restoring: 'signin', 'none-restore': 'signin', email: 'email', code: 'code', checking: 'code', 'none-apple': 'signin', 'none-typo': 'email', active: 'active', player: 'player' };

let live = null; // the running controller, for unmount
let kept = null; // {hash, email}: the email step's typed address, put back when the same address is drawn again (a look switch, the 768 px band)
const hashNow = () => (typeof location !== 'undefined' ? location.hash : '');

export default {
  pattern: '/app',
  render(ctx) {
    const css = ensureStyle('styles/screens/app.css');
    if (live) live.destroy();
    live = createHandoff(ctx, css);
    return live.el;
  },
  mount(el, ctx) {
    if (live) live.start();
  },
  unmount() {
    if (live) live.destroy();
    live = null;
  },
};

function createHandoff(ctx, cssLink) {
  const q = ctx.query || {};
  const st0 = ctx.state.get();
  const ent = st0.entitlement && st0.entitlement.planId ? st0.entitlement : null;
  const edges = String(q.edge || '').split(',');
  const c = {
    screen: stepFromQuery(q), // ?step=, with the flow page's step=resume as the deep-linked episode
    store: storeFor(globalThis.navigator ? navigator.userAgent : '', q),
    edgeApple: edges.includes('apple'),
    edgeTypo: edges.includes('typo'),
    from: q.from || null,
    target: resumeTarget(ctx.data, st0, q),
    plan: planLines(ctx.data, ent ? ent.planId : 'weekly'),
    example: !ent,
    baseEmail: st0.email || DEMO_EMAIL,
    email: '', // the address typed in the app (empty: prefill)
    method: null, // apple | google | email
    viaApple: false, // Apple found nothing, then the email path linked it
    timers: new Set(),
    cleanups: [],
    started: false,
    userMoved: false,
  };
  if (c.screen === 'code') c.email = prefillEmail();
  c.typed = c.screen === 'email' ? keptAppEmail(kept, hashNow()) : null; // null: show the prefill
  kept = null;
  if (c.screen === 'active' && !c.method) c.method = 'email';

  const screenEl = h('div', { class: 'handoff__screen' });
  const panels = [];

  // Phone frame: status bar, the screen, home indicator. Scaled to fit on desktop; full screen on phones.
  const statusBar = h('div', { class: 'handoff__status', 'aria-hidden': 'true' },
    h('img', { class: 'handoff__status-ios', src: 'assets/brand/status-bar-ios-clear.png', alt: '', width: '393', height: '54' }),
    h('span', { class: 'handoff__status-android' }, h('span', null, '7:30'), h('span', { class: 'handoff__cam' }), h('span', { class: 'handoff__batt' })));
  const phone = h('div', { class: 'handoff__phone', role: 'region', 'aria-label': 'Drama app on a phone' },
    statusBar,
    screenEl,
    h('img', { class: 'handoff__home', src: 'assets/brand/home-indicator-white.png', alt: '', width: '134', height: '5', 'aria-hidden': 'true' }));
  const device = h('main', { class: 'handoff__device', id: 'main' }, phone);

  const stripLabel = h('span', { class: 'handoff__strip-label' });
  const strip = h('div', { class: 'handoff__strip' },
    h('span', { class: 'handoff__strip-dot', 'aria-hidden': 'true' }),
    stripLabel,
    h('button', { class: 'btn btn--tertiary btn--s handoff__strip-btn', type: 'button', 'aria-haspopup': 'dialog', onclick: openStepsSheet }, 'Steps and switches'));

  const aside = h('aside', { class: 'handoff__aside', 'aria-label': 'Steps and switches' }, controlsPanel());
  const backHref = c.target.series ? `#/watch/${c.target.series.id}/${c.target.ep}` : '#/';

  const el = h('div', { class: ['handoff', `handoff--${c.store}`] },
    strip,
    h('div', { class: 'handoff__bar' },
      h('a', { class: 'link handoff__backlink', href: backHref }, 'Back to Drama'),
      h('p', { class: 'handoff__title' }, 'App handoff', h('span', { class: 'handoff__title-sub' }, c.from === 'email' ? 'Opened from the access email' : 'From the web purchase into the app'))),
    h('div', { class: 'handoff__stage' }, device, aside));

  // ---------- controls (aside on desktop, a sheet on phones) ----------

  function controlsPanel({ inSheet = false } = {}) {
    const stepBtns = STEPS.map((s) => h('button', { class: 'handoff__step', type: 'button', onclick: () => { if (inSheet) sheet.close('action'); goStep(s.key); } },
      h('span', { class: 'handoff__step-letter', 'aria-hidden': 'true' }, s.letter),
      h('span', { class: 'handoff__step-text' },
        h('span', { class: 'handoff__step-label' }, s.label),
        h('span', { class: 'handoff__step-sub' }, s.key === 'player' && c.target.series ? `Episode ${c.target.ep} of ${c.target.series.title}` : s.sub))));
    const storeBtns = [['ios', 'App Store'], ['android', 'Google Play']].map(([id, label]) => h('button', {
      class: 'handoff__seg-btn', type: 'button', onclick: () => setStore(id),
    }, label));
    const sw = (key, label, desc) => h('button', { class: 'handoff__switch', type: 'button', role: 'switch', 'data-key': key, onclick: () => toggleEdge(key) },
      h('span', { class: 'handoff__switch-text' }, h('span', { class: 'handoff__switch-label' }, label), h('span', { class: 'handoff__switch-desc' }, desc)),
      h('span', { class: 'handoff__switch-track', 'aria-hidden': 'true' }, h('span', { class: 'handoff__switch-thumb' })));
    const switches = [
      sw('apple', 'Apple hides my email', 'Apple sign-in finds no purchase; the email you paid with finds it.'),
      sw('typo', 'Typo in the email', 'The first email finds no purchase; the fixed one does.'),
    ];
    const panel = h('div', { class: ['handoff__panel', inSheet && 'handoff__panel--sheet'] },
      h('h2', { class: 't-title-3' }, 'Into the app after paying'),
      c.example ? h('p', { class: 'handoff__note' }, h('span', { class: 'handoff__note-dot', 'aria-hidden': 'true' }), `No purchase in this visit, so the app shows the ${c.plan.label} plan as an example.`) : null,
      h('ol', { class: 'handoff__steps', 'aria-label': 'Steps' }, stepBtns.map((b) => h('li', null, b))),
      h('div', { class: 'handoff__group', role: 'group', 'aria-labelledby': `handoff-store-${inSheet ? 's' : 'a'}` },
        h('h3', { class: 'handoff__h3', id: `handoff-store-${inSheet ? 's' : 'a'}` }, 'Store'),
        h('div', { class: 'handoff__seg' }, storeBtns)),
      h('div', { class: 'handoff__group', role: 'group', 'aria-labelledby': `handoff-edge-${inSheet ? 's' : 'a'}` },
        h('h3', { class: 'handoff__h3', id: `handoff-edge-${inSheet ? 's' : 'a'}` }, 'Edge paths'),
        switches),
      h('p', { class: 'handoff__caption' }, `The link carries the series, episode ${c.target.ep}, and a one-time sign-in token through the install, so the app opens on the episode.`));
    const api = {
      el: panel,
      update() {
        const cur = STEP_OF[c.screen];
        stepBtns.forEach((b, i) => {
          if (STEPS[i].key === cur) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
        });
        storeBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(['ios', 'android'][i] === c.store)));
        switches.forEach((b) => b.setAttribute('aria-checked', String(b.dataset.key === 'apple' ? c.edgeApple : c.edgeTypo)));
      },
    };
    panels.push(api);
    api.update();
    return panel;
  }

  let sheetOpen = false;
  function openStepsSheet() {
    const p = controlsPanel({ inSheet: true });
    sheetOpen = true;
    sheet.open(p, { label: 'Steps and switches', className: 'handoff-sheet', onClose: () => {
      sheetOpen = false;
      const i = panels.findIndex((x) => x.el === p);
      if (i >= 0) panels.splice(i, 1);
    } });
  }

  function refreshControls() {
    for (const p of panels) p.update();
    const cur = STEPS.find((s) => s.key === STEP_OF[c.screen]);
    stripLabel.textContent = `Step ${cur.letter} of E: ${cur.label}`;
  }

  // ---------- state changes ----------

  function later(fn, ms) {
    const id = setTimeout(() => { c.timers.delete(id); fn(); }, ms);
    c.timers.add(id);
    return id;
  }
  function every(fn, ms) {
    const id = setInterval(fn, ms);
    c.timers.add(id);
    return id;
  }
  function clearTimers() {
    for (const id of c.timers) { clearTimeout(id); clearInterval(id); }
    c.timers.clear();
  }

  function goStep(key) {
    c.userMoved = true;
    if (['store', 'signin', 'email'].includes(key)) { c.viaApple = false; c.triedTypo = false; }
    if (key === 'store') return show('opening');
    if (key === 'email') { c.email = ''; return show('email'); }
    if (key === 'active') { c.method = c.method || 'email'; return show('active'); }
    return show(key);
  }

  function setStore(id) {
    if (c.store === id) return;
    c.store = id;
    el.classList.toggle('handoff--ios', id === 'ios');
    el.classList.toggle('handoff--android', id === 'android');
    if (['store', 'opening', 'signin'].includes(c.screen)) show(c.screen === 'opening' ? 'store' : c.screen, { focus: false });
    else { refreshControls(); syncUrl(); }
  }

  function toggleEdge(key) {
    if (key === 'apple') c.edgeApple = !c.edgeApple; else c.edgeTypo = !c.edgeTypo;
    c.email = '';
    c.viaApple = false;
    c.triedTypo = false;
    if (c.screen === 'email') show('email', { focus: false });
    else { refreshControls(); syncUrl(); }
  }

  function prefillEmail() {
    return c.edgeTypo ? typoOf(c.baseEmail) : c.baseEmail;
  }

  function syncUrl() {
    const p = new URLSearchParams();
    p.set('step', URL_STEP[c.screen]);
    p.set('store', c.store);
    if (c.from) p.set('from', c.from);
    if (c.target.series) { p.set('series', c.target.series.id); p.set('ep', String(c.target.ep)); }
    const e = [c.edgeApple && 'apple', c.edgeTypo && 'typo'].filter(Boolean);
    if (e.length) p.set('edge', e.join(','));
    const hash = '#/app?' + p.toString();
    if (location.hash !== hash) history.replaceState(history.state, '', hash);
    c.shownHash = hashNow();
  }

  function show(name, { focus = true } = {}) {
    clearTimers();
    stopVideo();
    c.screen = name;
    const build = SCREENS[name] || SCREENS.store;
    const node = build();
    node.classList.add('ah-scr');
    if (!prefersReducedMotion() && c.started) node.classList.add('is-entering');
    screenEl.replaceChildren(node);
    refreshControls();
    syncUrl();
    if (focus && c.started && c.userMoved) {
      const t = node.querySelector('[data-focus]') || node.querySelector('h1');
      if (t) t.focus({ preventScroll: true });
    }
    if (c.started) onShown(name, node);
  }

  // Side effects that need the screen in the document: events, autoplay, timers.
  function onShown(name, node) {
    if (name === 'opening') later(() => show('store', { focus: false }), 1000);
    if (name === 'active') ctx.track('app_signin', signinProps({ method: c.method, store: c.store, viaApple: c.viaApple, triedTypo: c.triedTypo, series: c.target.series ? c.target.series.id : null }));
    if (name === 'player') {
      // Once per sign-in and episode: a reload, Forward, a look switch, or a step jump sends nothing new.
      const sid = c.target.series ? c.target.series.id : null;
      if (shouldSendResume(ctx.state.get().events, sid, c.target.ep)) {
        ctx.track('deeplink_resume', { series: sid, ep: c.target.ep, pos: c.target.pos || 0, from: c.from || 'app' });
      }
      startVideo(node);
    }
    if (typeof node._onShown === 'function') node._onShown();
  }

  let videoEl = null;
  let blobUrl = null; // the clip in memory when the episode resumes mid-way
  function stopVideo() {
    if (videoEl) { try { videoEl.pause(); } catch { /* ignore */ } videoEl = null; }
    if (blobUrl) { URL.revokeObjectURL(blobUrl); blobUrl = null; }
  }
  function startVideo(node) {
    const v = node.querySelector('video');
    if (!v) return;
    videoEl = v;
    v.muted = true;
    const p = v.play();
    if (p && typeof p.catch === 'function') p.catch(() => { /* autoplay refused: the poster frame stays */ });
  }

  // ---------- inner screens ----------

  const S = (cls, ...children) => h('div', { class: cls }, ...children);
  const nav = (onBack, label = 'Back') => h('div', { class: 'ah-nav' },
    h('button', { class: 'ah-iconbtn', type: 'button', 'aria-label': label, onclick: () => { c.userMoved = true; onBack(); } }, icon('back')));
  // Inside the phone the app keeps its own red illustration set in every look.
  const art = (name, size = 112) => h('img', { class: 'ah-art', src: illustrationSrc(name, null, { app: true }), alt: '', width: String(size), height: String(size) });
  const appIcon = (cls = '') => h('span', { class: ['ah-appicon', cls], role: 'img', 'aria-label': 'Drama app icon' }, h('span', { class: 'ah-appicon__mark' }));
  const spinner = () => h('span', { class: 'ah-spinner', 'aria-hidden': 'true' });

  const SCREENS = {
    opening() {
      return S('ah-opening',
        spinner(),
        h('p', { class: 'ah-opening__text', role: 'status' }, c.store === 'android' ? 'Opening Google Play' : 'Opening the App Store'));
    },

    store() {
      let state = 'get';
      const ring = h('svg', { class: 'ah-ring', viewBox: '0 0 36 36', 'aria-hidden': 'true' },
        h('circle', { cx: '18', cy: '18', r: '15', class: 'ah-ring__track' }),
        h('circle', { cx: '18', cy: '18', r: '15', class: 'ah-ring__bar' }));
      const label = h('span', { class: 'ah-get__label' }, c.store === 'android' ? 'Install' : 'Get');
      const btn = h('button', { class: ['ah-get', c.store === 'android' ? 'ah-get--android' : 'ah-get--ios'], type: 'button', 'data-focus': '', onclick: () => {
        if (state === 'get') {
          state = 'loading';
          ctx.track('store_click', { store: c.store === 'android' ? 'google_play' : 'app_store', from: c.from || 'direct', series: c.target.series ? c.target.series.id : null, ep: c.target.ep });
          btn.classList.add('is-loading');
          btn.setAttribute('aria-label', 'Installing');
          label.textContent = c.store === 'android' ? 'Installing' : '';
          later(() => {
            state = 'open';
            btn.classList.remove('is-loading');
            btn.classList.add('is-open');
            btn.removeAttribute('aria-label');
            label.textContent = 'Open';
            btn.focus({ preventScroll: true });
          }, 1400);
        } else if (state === 'open') {
          c.userMoved = true;
          show('signin');
        }
      } }, ring, label);

      const posters = ctx.data.all().slice(0, 3);
      const captions = ['Pick up where you left off', 'Short episodes, big twists', 'MAX opens every episode'];
      const shots = h('div', { class: 'ah-shots', 'aria-label': 'Screenshots', role: 'group' },
        posters.map((p, i) => h('figure', { class: 'ah-shot' },
          h('img', { src: p.poster, alt: '', loading: 'lazy', width: '405', height: '636' }),
          h('figcaption', null, captions[i]))));
      const facts = h('ul', { class: 'ah-facts' },
        h('li', null, h('span', { class: 'ah-facts__k' }, 'Ratings'), h('span', { class: 'ah-facts__v' }, 'New'), h('span', { class: 'ah-facts__s' }, 'Not yet rated')),
        h('li', null, h('span', { class: 'ah-facts__k' }, 'Age'), h('span', { class: 'ah-facts__v ah-facts__v--small' }, 'To be set'), h('span', { class: 'ah-facts__s' }, 'Age rating')),
        h('li', null, h('span', { class: 'ah-facts__k' }, 'Category'), h('span', { class: 'ah-facts__v ah-facts__v--small' }, 'Entertainment'), h('span', { class: 'ah-facts__s' }, 'Series')),
        h('li', null, h('span', { class: 'ah-facts__k' }, 'Language'), h('span', { class: 'ah-facts__v' }, 'EN'), h('span', { class: 'ah-facts__s' }, 'English')));
      const about = h('div', { class: 'ah-about' },
        h('h2', { class: 'ah-h2' }, c.store === 'android' ? 'About this app' : 'Description'),
        h('p', null, 'Short drama series in episodes of about a minute. Bought MAX on drama.com? Sign in with the same email, and every episode is open.'));

      if (c.store === 'android') {
        return S('ah-store ah-store--android',
          h('div', { class: 'ah-store__head' },
            appIcon('ah-appicon--play'),
            h('div', { class: 'ah-store__id' },
              h('h1', { class: 'ah-store__name', tabindex: '-1' }, 'Drama'),
              h('p', { class: 'ah-store__dev' }, 'Drama'),
              h('p', { class: 'ah-store__iap' }, 'Contains in-app purchases'))),
          facts,
          h('div', { class: 'ah-store__cta' }, btn),
          shots,
          about);
      }
      return S('ah-store ah-store--ios',
        h('div', { class: 'ah-store__head' },
          appIcon(),
          h('div', { class: 'ah-store__id' },
            h('h1', { class: 'ah-store__name', tabindex: '-1' }, 'Drama'),
            h('p', { class: 'ah-store__dev' }, 'Short drama series'),
            h('div', { class: 'ah-store__getrow' }, btn, h('span', { class: 'ah-store__iap' }, 'In-app purchases')))),
        facts,
        shots,
        about);
    },

    signin() {
      const posters = ctx.data.all().slice(0, 9);
      const apple = h('button', { class: 'ah-btn ah-btn--apple', type: 'button', onclick: () => signInWith('apple') }, icon('apple'), 'Continue with Apple');
      const google = h('button', { class: 'ah-btn ah-btn--quiet', type: 'button', onclick: () => signInWith('google') }, icon('google'), 'Continue with Google');
      const mail = h('button', { class: 'ah-btn ah-btn--quiet', type: 'button', onclick: () => { c.userMoved = true; c.email = ''; show('email'); } }, icon('mail'), 'Continue with email');
      const order = c.store === 'android' ? [google, apple, mail] : [apple, google, mail];
      const restore = h('button', { class: 'ah-textbtn ah-restore', type: 'button', onclick: restorePurchases }, 'Restore purchases');
      return S('ah-signin',
        h('div', { class: 'ah-wall', 'aria-hidden': 'true' }, posters.map((p) => h('img', { src: p.poster, alt: '', loading: 'lazy' }))),
        h('div', { class: 'ah-signin__body' },
          h('img', { class: 'ah-wordmark', src: 'assets/brand/logo.svg', alt: 'Drama', width: '132', height: '47' }),
          h('h1', { class: 'ah-title', tabindex: '-1' }, 'Welcome to Drama'),
          h('p', { class: 'ah-lead' }, 'Bought on drama.com? Sign in with the email you paid with.')),
        h('div', { class: 'ah-actions' },
          order,
          restore,
          h('p', { class: 'ah-terms' }, 'By continuing, you agree to the ',
            h('a', { class: 'ah-link', href: '#/legal/terms' }, 'Terms'), ' and the ',
            h('a', { class: 'ah-link', href: '#/legal/privacy' }, 'Privacy Policy'), '.')));
    },

    signing() {
      return S('ah-opening',
        spinner(),
        h('p', { class: 'ah-opening__text', role: 'status' }, c.method === 'google' ? 'Signing in with Google' : 'Signing in with Apple'));
    },

    restoring() {
      return S('ah-opening',
        spinner(),
        h('p', { class: 'ah-opening__text', role: 'status' }, c.store === 'android' ? 'Looking for purchases on Google Play' : 'Looking for purchases on the App Store'));
    },

    // Restore finds store purchases only; a web buyer is sent to the email path.
    'none-restore'() {
      const storeName = c.store === 'android' ? 'Google Play' : 'the App Store';
      return S('ah-none',
        nav(() => show('signin')),
        h('span', { class: 'ah-art-clip' }, art('bag')),
        h('h1', { class: 'ah-title ah-title--2', tabindex: '-1' }, 'Nothing to restore'),
        h('p', { class: 'ah-lead' }, `We found no MAX bought on ${storeName} for this account.`),
        h('p', { class: 'ah-lead' }, 'Bought on drama.com? Sign in with the email you paid with.'),
        h('div', { class: 'ah-bottom' },
          h('button', { class: 'btn btn--primary btn--l btn--block', type: 'button', 'data-focus': '', onclick: () => { c.userMoved = true; c.email = ''; show('email'); } }, 'Continue with email')));
    },

    email() {
      const value = c.typed != null ? c.typed : (c.email || prefillEmail());
      c.typed = null;
      const errId = 'ah-email-error';
      const err = h('p', { class: 'ah-error', id: errId, role: 'alert', hidden: true });
      const suggest = h('button', { class: 'ah-suggest', type: 'button', hidden: true, onclick: () => {
        input.value = c.baseEmail;
        updateSuggest();
        input.focus();
      } });
      const input = h('input', {
        class: 'ah-input', id: 'ah-email', name: 'email', type: 'email', inputmode: 'email', autocomplete: 'email',
        autocapitalize: 'none', spellcheck: 'false', value, 'aria-describedby': 'ah-email-hint',
        oninput: () => { clearError(); updateSuggest(); },
      });
      c.emailInput = input;
      function updateSuggest() {
        const typo = typoOf(c.baseEmail);
        const visible = sameEmail(input.value, typo) && c.screen === 'email' && !!c.triedTypo;
        suggest.hidden = !visible;
        suggest.replaceChildren('Did you mean ', h('strong', null, c.baseEmail), '?');
      }
      function clearError() {
        if (input.getAttribute('aria-invalid') === 'true') {
          input.removeAttribute('aria-invalid');
          input.setAttribute('aria-describedby', 'ah-email-hint');
          err.hidden = true;
        }
      }
      const form = h('form', { class: 'ah-form', novalidate: true, onsubmit: (e) => {
        e.preventDefault();
        const v = input.value.trim();
        const problem = emailProblem(v, 'Enter the email you paid with.');
        if (problem) {
          err.textContent = problem;
          err.hidden = false;
          input.setAttribute('aria-invalid', 'true');
          input.setAttribute('aria-describedby', `ah-email-hint ${errId}`);
          input.focus();
          return;
        }
        c.email = v;
        c.userMoved = true;
        show('code');
      } },
      h('div', { class: 'ah-field' },
        h('label', { class: 'ah-label', for: 'ah-email' }, 'Email'),
        input,
        h('p', { class: 'ah-hint', id: 'ah-email-hint' }, 'Use the email you paid with on drama.com.'),
        err,
        suggest),
      h('div', { class: 'ah-bottom' },
        h('button', { class: 'btn btn--primary btn--l btn--block', type: 'submit' }, 'Send code')));
      const node = S('ah-formscr',
        nav(() => show(c.viaApple ? 'none-apple' : 'signin')),
        h('h1', { class: 'ah-title ah-title--2', tabindex: '-1' }, 'Continue with email'),
        h('p', { class: 'ah-lead' }, c.viaApple ? 'Add the email you paid with. We link it to your Apple sign-in.' : 'We send a 6-digit code to this address.'),
        form);
      updateSuggest();
      return node;
    },

    code() {
      const email = c.email || prefillEmail();
      c.email = email;
      const boxes = Array.from({ length: 6 }, () => h('span', { class: 'ah-code__box' }));
      const input = h('input', {
        class: 'ah-code__input', id: 'ah-code', name: 'code', type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code',
        pattern: '[0-9]*', maxlength: '6', 'aria-describedby': 'ah-code-note', 'data-focus': '',
        oninput: () => paint(),
        onfocus: () => paint(), onblur: () => paint(),
      });
      const go = h('button', { class: 'btn btn--primary btn--l btn--block', type: 'submit', disabled: true }, 'Continue');
      let done = false;
      function paint() {
        const v = digits(input.value);
        if (v !== input.value) input.value = v;
        const focused = document.activeElement === input;
        boxes.forEach((b, i) => {
          b.textContent = v[i] || '';
          b.classList.toggle('is-filled', !!v[i]);
          b.classList.toggle('is-active', focused && i === Math.min(v.length, 5));
        });
        go.disabled = v.length !== 6;
        if (v.length === 6 && !done) { done = true; later(submit, 250); }
        if (v.length < 6) done = false;
      }
      function submit() {
        if (digits(input.value).length !== 6) return;
        c.userMoved = true;
        show('checking');
      }
      const resend = h('p', { class: 'ah-resend', 'aria-live': 'polite' });
      let left = RESEND_SECONDS;
      const paintResend = () => {
        if (left > 0) resend.replaceChildren(`Resend code in 0:${String(left).padStart(2, '0')}`);
        else resend.replaceChildren(h('button', { class: 'ah-textbtn', type: 'button', onclick: () => { left = RESEND_SECONDS; paintResend(); } }, 'Resend code'));
      };
      paintResend();
      const node = S('ah-formscr',
        nav(() => show('email')),
        h('h1', { class: 'ah-title ah-title--2', tabindex: '-1' }, 'Enter the code'),
        h('p', { class: 'ah-lead' }, 'We sent a 6-digit code to ', h('strong', { class: 'ah-strong' }, email), '. ',
          h('button', { class: 'ah-textbtn ah-textbtn--inline', type: 'button', onclick: () => { c.userMoved = true; show('email'); } }, 'Change')),
        h('form', { class: 'ah-form', novalidate: true, onsubmit: (e) => { e.preventDefault(); submit(); } },
          h('div', { class: 'ah-field' },
            h('label', { class: 'ah-label', for: 'ah-code' }, 'Code'),
            h('div', { class: 'ah-code' }, input, h('div', { class: 'ah-code__boxes', 'aria-hidden': 'true' }, boxes)),
            h('p', { class: 'ah-hint', id: 'ah-code-note' }, 'Prototype: any 6 digits work.')),
          resend,
          h('div', { class: 'ah-bottom' }, go)));
      node._onShown = () => {
        every(() => { if (left > 0) { left -= 1; paintResend(); } }, 1000);
        if (c.userMoved) input.focus({ preventScroll: true });
        paint();
      };
      return node;
    },

    checking() {
      const node = S('ah-opening', spinner(), h('p', { class: 'ah-opening__text', role: 'status' }, 'Looking for your MAX plan'));
      node._onShown = () => later(() => {
        const typo = typoOf(c.baseEmail);
        if (c.edgeTypo && sameEmail(c.email, typo)) { c.triedTypo = true; show('none-typo'); return; }
        c.method = 'email';
        show('active');
      }, 700);
      return node;
    },

    'none-apple'() {
      return S('ah-none',
        art('person'),
        h('h1', { class: 'ah-title ah-title--2', tabindex: '-1' }, 'No MAX on this Apple account yet'),
        h('p', { class: 'ah-lead' }, 'Apple can hide your email from apps, so we could not find your MAX plan.'),
        h('p', { class: 'ah-lead' }, 'Bought on drama.com? Add the email you paid with, and Apple sign-in opens that account from then on.'),
        h('div', { class: 'ah-bottom' },
          h('button', { class: 'btn btn--primary btn--l btn--block', type: 'button', 'data-focus': '', onclick: () => { c.userMoved = true; c.viaApple = true; c.email = ''; show('email'); } }, 'Use the email you paid with')));
    },

    'none-typo'() {
      return S('ah-none',
        art('envelope'),
        h('h1', { class: 'ah-title ah-title--2', tabindex: '-1' }, 'No MAX for this email'),
        h('p', { class: 'ah-lead' }, 'We found no MAX plan for ', h('strong', { class: 'ah-strong' }, c.email), '. Check the spelling and send a new code.'),
        h('div', { class: 'ah-bottom' },
          h('button', { class: 'btn btn--primary btn--l btn--block', type: 'button', 'data-focus': '', onclick: () => { c.userMoved = true; show('email'); } }, 'Fix the email')));
    },

    active() {
      const s = c.target.series;
      const who = c.method === 'apple' && !c.viaApple ? ['Signed in with Apple.']
        : c.method === 'google' ? ['Signed in with Google.']
          : ['Signed in as ', h('strong', { class: 'ah-strong' }, c.email || c.baseEmail), '.'];
      return S('ah-active',
        h('div', { class: 'ah-active__top' },
          art('logo-d', 120),
          h('span', { class: 'badge-max badge-max--l' }, 'MAX'),
          h('h1', { class: 'ah-title', tabindex: '-1' }, 'MAX is active'),
          h('p', { class: 'ah-lead' }, ...who)),
        h('div', { class: 'ah-plan' },
          h('p', { class: 'ah-plan__name' }, `MAX ${c.plan.label}`),
          h('p', { class: 'ah-plan__line' }, c.plan.summary),
          h('p', { class: 'ah-plan__src' }, 'Bought on drama.com. ', h('a', { class: 'ah-link', href: '#' + ACCOUNT_PATH }, 'Manage or cancel it there'), '.')),
        c.viaApple ? h('p', { class: 'ah-lead ah-linked' }, icon('check'), 'Apple sign-in now opens this account too.') : null,
        h('div', { class: 'ah-bottom' },
          h('button', { class: 'btn btn--primary btn--l btn--block', type: 'button', 'data-focus': '', onclick: () => { c.userMoved = true; show('player'); } },
            icon('play'), s ? `Continue episode ${c.target.ep}` : 'Start watching')));
    },

    player() {
      const s = c.target.series;
      const ep = c.target.ep;
      const clip = clipFor(s, ep);
      // No loop: the episode can end. It starts at the second the web saved (resumeStart), once the length is known.
      const video = h('video', { class: 'ah-video', poster: clip.poster, muted: true, autoplay: true, playsinline: true, preload: 'auto', 'aria-label': s ? `${s.title}, episode ${ep}` : 'Episode' });
      video.muted = true;
      video.playsInline = true;
      if (clip.src && c.target.pos > 0) {
        // A seek needs a seekable source, and the static server ignores Range requests: play the clip from memory, as the web player does.
        fetch(clip.src)
          .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(`HTTP ${r.status}`))))
          .then((b) => {
            if (!screenEl.contains(video)) return; // the screen moved on
            if (blobUrl) URL.revokeObjectURL(blobUrl);
            blobUrl = URL.createObjectURL(b);
            video.src = blobUrl;
            const p = video.play();
            if (p && p.catch) p.catch(() => { /* autoplay refused: the poster frame stays */ });
          })
          .catch(() => { if (screenEl.contains(video)) video.src = clip.src; });
      } else if (clip.src) {
        video.src = clip.src;
      }
      const fill = h('span', { class: 'ah-prog__fill' });
      const thumb = h('span', { class: 'ah-prog__thumb' });
      const tNow = h('span', { class: 'ah-prog__t' }, '00:00');
      const tAll = h('span', { class: 'ah-prog__t' }, '00:00');
      video.addEventListener('timeupdate', () => {
        const d = video.duration || 0;
        const p = d ? video.currentTime / d : 0;
        fill.style.width = (p * 100).toFixed(2) + '%';
        thumb.style.left = (p * 100).toFixed(2) + '%';
        tNow.textContent = mmss(video.currentTime);
        tAll.textContent = mmss(d);
      });
      video.addEventListener('loadedmetadata', () => {
        tAll.textContent = mmss(video.duration);
        const at = resumeStart(c.target.pos, video.duration);
        if (at > 0) { try { video.currentTime = at; } catch { /* not seekable yet: it starts at 0 */ } }
        if (at !== c.target.pos) toastSub.textContent = resumeLine(s, ep, at); // the saved second was the clip's end: it starts over
      }, { once: true });

      const soundPill = h('button', { class: 'ah-sound', type: 'button', onclick: () => setSound(true) }, icon('mute'), 'Sound off');
      const muteBtn = h('button', { class: 'ah-rail__btn', type: 'button', 'aria-label': 'Sound off. Turn sound on', onclick: () => setSound(video.muted) }, icon('mute'));
      function setSound(on) {
        video.muted = !on;
        soundPill.hidden = on;
        muteBtn.replaceChildren(icon(on ? 'volume' : 'mute'));
        muteBtn.setAttribute('aria-label', on ? 'Sound on. Turn sound off' : 'Sound off. Turn sound on');
        if (on) { const p = video.play(); if (p && p.catch) p.catch(() => {}); }
      }
      // The heart with its count under it, as the Figma player and the web player show it (likeCount: views / 40).
      const likes = s ? likeCount(s) : 0;
      const likeNum = h('span', { class: 'ah-rail__count', 'aria-hidden': 'true' });
      const like = h('button', { class: 'ah-rail__btn', type: 'button', onclick: () => paintLike(like.getAttribute('aria-pressed') !== 'true') });
      function paintLike(onNow) {
        const n = formatViews(likes + (onNow ? 1 : 0));
        like.setAttribute('aria-pressed', String(onNow));
        like.setAttribute('aria-label', `${onNow ? 'Liked' : 'Like'}, ${n} likes`);
        like.replaceChildren(icon(onNow ? 'heart-fill' : 'heart'));
        likeNum.textContent = n;
      }
      paintLike(!!(s && (ctx.state.get().liked || {})[s.id]));
      const toastSub = h('span', { class: 'ah-toast__sub' }, resumeLine(s, ep, c.target.pos));
      const note = h('div', { class: 'ah-toast', role: 'status' },
        h('span', { class: 'ah-toast__icon', 'aria-hidden': 'true' }, icon('check')),
        h('span', { class: 'ah-toast__text' },
          h('span', { class: 'ah-toast__title' }, 'Picked up where you left off'),
          toastSub));

      const node = S('ah-player',
        video,
        h('div', { class: 'ah-player__scrim', 'aria-hidden': 'true' }),
        h('div', { class: 'ah-player__top', 'aria-hidden': 'true' },
          h('span', { class: 'ah-glass' }, icon('back')),
          h('span', { class: 'ah-player__topright' }, h('span', { class: 'ah-glass' }, icon('download')), h('span', { class: 'ah-glass' }, icon('share')))),
        soundPill,
        note,
        h('div', { class: 'ah-rail' },
          h('div', { class: 'ah-rail__item' }, like, likeNum),
          h('div', { class: 'ah-rail__item' }, muteBtn),
          h('div', { class: 'ah-rail__item', 'aria-hidden': 'true' }, h('span', { class: 'ah-rail__deco' }, icon('episodes'))),
          h('div', { class: 'ah-rail__item', 'aria-hidden': 'true' }, h('span', { class: 'ah-rail__deco' }, icon('more')))),
        h('div', { class: 'ah-player__bottom' },
          h('p', { class: 'ah-player__ep' }, `Episode ${ep}`),
          h('h1', { class: 'ah-player__title', tabindex: '-1' }, s ? s.title : 'Drama'),
          h('div', { class: 'ah-prog', 'aria-hidden': 'true' }, tNow, h('span', { class: 'ah-prog__track' }, fill, thumb), tAll)));
      node._onShown = () => later(() => note.classList.add('is-gone'), 4200);
      return node;
    },
  };

  function restorePurchases() {
    c.userMoved = true;
    show('restoring');
    later(() => show('none-restore'), 900);
  }

  function signInWith(method) {
    c.userMoved = true;
    c.method = method;
    show('signing');
    later(() => {
      if (method === 'apple' && c.edgeApple) show('none-apple');
      else show('active');
    }, 900);
  }

  // ---------- fit the phone frame ----------

  function fit() {
    if (!isDesktop()) {
      phone.style.transform = '';
      device.style.width = '';
      device.style.height = '';
      return;
    }
    const bar = el.querySelector('.handoff__bar');
    const barH = bar ? bar.getBoundingClientRect().height : 64;
    const outerW = FRAME_W + BEZEL * 2;
    const outerH = FRAME_H + BEZEL * 2;
    const availH = window.innerHeight - barH - 48;
    const stage = el.querySelector('.handoff__stage');
    const asideW = aside.offsetParent ? aside.getBoundingClientRect().width + 48 : 0;
    const availW = (stage ? stage.clientWidth : window.innerWidth) - asideW;
    const s = Math.max(0.5, Math.min(1, availH / outerH, availW / outerW));
    phone.style.transform = `scale(${s.toFixed(4)})`;
    device.style.width = `${Math.round(outerW * s)}px`;
    device.style.height = `${Math.round(outerH * s)}px`;
  }

  // Build the first screen now (no side effects); start() runs them once the screen is in the document.
  show(c.screen === 'store' ? 'opening' : c.screen, { focus: false });

  return {
    el,
    start() {
      if (c.started) return;
      c.started = true;
      // Fit now, on the next frame, and again once this screen's stylesheet has loaded (before that the aside has no width rules).
      fit();
      const raf = requestAnimationFrame(() => fit());
      c.cleanups.push(() => cancelAnimationFrame(raf));
      const onResize = () => fit();
      window.addEventListener('resize', onResize);
      c.cleanups.push(() => window.removeEventListener('resize', onResize));
      if (cssLink && !cssLink.sheet) {
        cssLink.addEventListener('load', onResize, { once: true });
        c.cleanups.push(() => cssLink.removeEventListener('load', onResize));
      }
      onShown(c.screen, screenEl.firstElementChild);
    },
    destroy() {
      // The router moves the address before it unmounts a screen it leaves, so an unchanged address means a redraw in place.
      kept = leftAppEmail({ screen: c.screen, shownHash: c.shownHash, hashNow: hashNow(), value: c.emailInput ? c.emailInput.value : undefined });
      clearTimers();
      stopVideo();
      for (const fn of c.cleanups) { try { fn(); } catch { /* ignore */ } }
      c.cleanups = [];
      if (sheetOpen) sheet.close('route');
    },
  };
}
