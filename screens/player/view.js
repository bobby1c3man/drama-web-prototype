// The player controller: builds one of four layouts (immersive, page, split, or column) and drives everything in it: playback episode by episode (resuming a saved position, held behind the welcome sheet after paying), the lock gate with the paywall it owns, input (gestures, keys, and the wheel), the episodes, More, and Share sheets, progress with events, and the after-purchase banner or QR card.
import { h, icon, formatViews, prefersReducedMotion, moment } from '../../core/ui.js';
import { Playback, sharedVideo, preloadNext, soundWanted, setSoundWanted, currentClip } from './media.js';
import * as L from './logic.js';
import * as P from './parts.js';
import { episodeGrid, episodeStrip } from '../episodes.js';

const HIDE_AFTER = 3000;
const SAVE_EVERY = 5000;
const BANNER_OFF_KEY = 'drama-proto-banner-off'; // the entitlement "since" the banner was closed for
const QR_SEEN_KEY = 'drama-proto-qr-seen'; // the entitlement "since" qr_view was sent for
const QR_FOLD_KEY = 'drama-proto-qr-folded';
const SPEEDS = [1, 1.5, 2];
let sessionRate = 1; // playback speed chosen in the More sheet, kept for the visit

function sget(k) { try { return sessionStorage.getItem(k); } catch { return null; } }
function sset(k, v) { try { sessionStorage.setItem(k, v); } catch { /* ignore */ } }

/** Copy text: the Clipboard API, else a hidden textarea; true only when one of them worked. */
async function copyText(text) {
  try { if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(text); return true; } } catch { /* blocked: try the fallback */ }
  const ta = h('textarea', { class: 'vh', readonly: true });
  ta.value = text;
  document.body.append(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  ta.remove();
  return !!ok;
}

/** "52 episodes with MAX" with "with MAX" kept on one line, so a narrow card breaks before "with", never before "MAX" alone. */
function unlockLine(text) {
  const m = /^(.*) (with MAX)$/.exec(text);
  return m ? [`${m[1]} `, h('span', { class: 'pl-nowrap' }, m[2])] : [text];
}

function fallbackHeader(transparent) {
  return h('header', { class: ['pl-hdr', transparent && 'pl-hdr--clear'] },
    h('a', { class: 'pl-hdr__logo', href: '#/', 'aria-label': 'Drama, home' }, h('img', { src: 'assets/brand/logo.svg', alt: '', width: '77', height: '28' })),
    h('a', { class: 'btn btn--text btn--m pl-hdr__signin', href: '#/signin' }, 'Sign in'));
}

export class PlayerView {
  /** Build the DOM only; mount() starts playback and listeners. handoff carries playback over a rebuild of the same episode. */
  constructor(ctx, { mode, sig, chrome = {}, handoff = null }) {
    this.ctx = ctx;
    this.ui = ctx.ui;
    this.mode = mode;
    this.sig = sig;
    this.chrome = chrome || {};
    this.layout = L.layoutOf(ctx);
    this.series = ctx.data.series(ctx.params.id);
    this.id = this.series.id;
    this.total = ctx.data.totalEpisodes(this.series);
    this.ep = Number(ctx.params.ep);
    this.handoff = handoff && handoff.seriesId === this.id && handoff.ep === this.ep ? handoff : null;
    this.desktop = mode === 'split' || mode === 'column';
    this.slides = mode === 'immersive' || mode === 'column';
    this.tone = ctx.variant && ctx.variant.id === 'marquee' ? 'lilac' : 'red';
    this.rate = sessionRate;
    const st = this.snapshot();
    this.entitled = !!(st.entitlement && st.entitlement.planId);
    this.since = st.entitlement ? String(st.entitlement.since || '') : '';
    // Right after paying (?welcome=1) the welcome sheet comes first and the episode waits at its first frame; the banner and the QR card follow when it closes. Only a member gets it.
    this.holdAfterPurchase = L.welcomeAction(ctx.query, st.entitlement) === 'open';
    if (this.handoff && this.handoff.welcome) { // rebuilt while the welcome sheet is open (the 768 px band changed): keep holding and take over its close
      this.holdAfterPurchase = !!this.handoff.held;
      this.welcomeHook = this.handoff.welcome;
      this.welcomeHook.view = this;
      this.welcomeDone = true;
    }
    this.unlockedKey = JSON.stringify(((st.unlocked || {})[this.id]) || []);
    this.liked = !!((st.liked || {})[this.id]);
    this.demo = st.demoEpisodeSeconds;
    this.r = { likes: [] };
    this.epTok = 0;
    this.destroyed = false;
    this.mounted = false;
    this.started = false;
    this.completed = false;
    this.gated = false;
    this.playing = false;
    this.ac = new AbortController();
    this.el = this.build();
  }

  snapshot() { try { return this.ctx.state.get(); } catch { return {}; } }
  track(name, props) { try { this.ctx.track(name, { series: this.id, ep: this.ep, ...props }); } catch (e) { console.warn(e); } }
  isLocked(ep, st) { return this.ctx.data.isLocked(this.series, ep, st || this.snapshot()); }
  length() { return L.episodeLength(this.pb ? this.pb.duration : NaN, this.demo); }

  // ---------- DOM ----------

  build() {
    if (this.mode === 'page') return this.buildPage();
    if (this.mode === 'split') return this.buildSplit();
    if (this.mode === 'column') return this.buildColumn();
    return this.buildImmersive();
  }

  header(transparent, back = null) {
    const fn = this.chrome.header;
    if (typeof fn === 'function') {
      try {
        const el = fn(this.ctx, { transparent, back });
        if (el instanceof Node) return el;
      } catch (e) { console.warn('[player] header() failed, using a plain one:', e); }
    }
    return fallbackHeader(transparent);
  }

  footer() {
    const fn = this.chrome.footer;
    if (typeof fn !== 'function') return null;
    try { const el = fn(this.ctx); return el instanceof Node ? el : null; } catch (e) { console.warn('[player] footer() failed:', e); return null; }
  }

  seriesHref() { return `#/series/${encodeURIComponent(this.id)}`; }

  buildStage() {
    const media = h('div', { class: 'pl-media' });
    const incoming = h('img', { class: 'pl-incoming', alt: '', hidden: true, decoding: 'async' });
    const gate = P.lockGate({
      tone: this.tone,
      onUnlock: () => this.openPaywall('locked'),
      appHref: this.layout.appAtLock ? L.appLink('lock', this.id, this.ep) : null,
      onApp: () => this.track('app_banner_click', { placement: 'lock_gate' }),
    });
    const end = P.endCard(this.seriesHref());
    // Split has its own play button in the control row, so the overlay button stays a pointer target only (one keyboard stop for play).
    const center = P.centerButton(() => { this.togglePlay(); this.showControls(); }, { keyboard: this.mode !== 'split' });
    const twoX = P.twoXPill();
    const stage = h('div', { class: 'pl-stage' },
      media, incoming,
      h('div', { class: 'pl-scrim pl-scrim--top', 'aria-hidden': 'true' }),
      h('div', { class: 'pl-scrim pl-scrim--bottom', 'aria-hidden': 'true' }),
      center.el, twoX, gate.el, end);
    Object.assign(this.r, { stage, media, incoming, gate, end, center, twoX });
    return stage;
  }

  likeRowButton() {
    const ic = h('span', { class: 'pl-act__icon' }, icon('heart'));
    const count = h('span', { class: 'pl-act__label t-num' }, '');
    const b = h('button', { class: 'pl-act pl-act--like', type: 'button', 'aria-pressed': 'false', onclick: () => this.toggleLike() }, ic, count);
    this.r.likes.push({ btn: b, ic, count });
    return b;
  }

  actionButton(label, glyphEl, onClick, cls = '') {
    return h('button', { class: ['pl-act', cls], type: 'button', onclick: onClick }, h('span', { class: 'pl-act__icon' }, glyphEl), h('span', { class: 'pl-act__label' }, label));
  }

  makeRail() {
    const rail = P.rail({
      onLike: () => this.toggleLike(),
      onMute: () => this.toggleMute(),
      onEpisodes: () => this.openEpisodes(),
      onMore: () => this.openMore(),
    });
    this.r.likes.push({ btn: rail.like, ic: rail.likeIcon, count: rail.likeCount });
    this.r.rail = rail;
    return rail;
  }

  /** The synopsis: in full on desktop (it fits); on the phone page its first sentence, with More for the rest (never an ellipsis). */
  makeSynopsis(cls) {
    const full = this.series.synopsis || '';
    const text = h('p', { class: `${cls}__synopsis`, id: `pl-syn-${this.id}` }, full);
    const cut = L.firstSentence(full);
    if (this.desktop || !cut.rest) return h('div', { class: `${cls}__syn` }, text);
    text.textContent = cut.first;
    const more = h('button', { class: 'pl-more-link', type: 'button', 'aria-expanded': 'false', 'aria-controls': text.id, onclick: () => {
      const open = more.getAttribute('aria-expanded') !== 'true';
      more.setAttribute('aria-expanded', String(open));
      text.textContent = open ? full : cut.first;
      more.textContent = open ? 'Less' : 'More';
    } }, 'More');
    return h('div', { class: `${cls}__syn` }, text, more);
  }

  chips() {
    return h('ul', { class: 'pl-chips', 'aria-label': 'Genres' }, (this.series.genres || []).map((g) => h('li', { class: 'chip chip--solid' }, g)));
  }

  buildImmersive() {
    const s = this.series;
    const stage = this.buildStage();
    const top = h('div', { class: 'pl-top' },
      P.glassButton({ label: `Back to ${s.title}`, name: 'back', href: this.seriesHref(), className: 'pl-top__back' }),
      h('div', { class: 'pl-top__end' },
        P.glassButton({ label: 'Download', name: 'download', onClick: () => this.download() }),
        P.glassButton({ label: 'Share', name: 'share', onClick: () => this.share() })));
    const rail = this.makeRail();
    const scrub = P.scrubber();
    const epLabel = h('p', { class: 'pl-bottom__ep' }, '');
    const title = h('p', { class: 'pl-bottom__title' }, s.title);
    const upgrade = P.upgradePill(() => this.openPaywall('upgrade'));
    const bottom = h('div', { class: 'pl-bottom' }, epLabel, title, scrub.el, h('div', { class: 'pl-bottom__cta' }, upgrade));
    const ui = h('div', { class: 'pl-ui' }, top, h('div', { class: 'pl-dock' }, rail.el, bottom));
    const sound = P.soundPill(() => this.unmute());
    const banner = P.appBanner({ onOpen: () => this.bannerOpen(), onClose: () => this.bannerClose(), href: L.appLink('banner', this.id, this.ep) });
    const heading = h('h1', { class: 'vh' }, '');
    const live = h('p', { class: 'vh', 'aria-live': 'polite' }, '');
    const root = h('main', { class: 'player player--immersive', 'data-mode': 'immersive' }, heading, stage, ui, sound, banner, live);
    Object.assign(this.r, { root, scrub, epLabel, upgrade, ui, sound, banner, heading, live, gestureEl: root });
    return root;
  }

  buildPage() {
    const s = this.series;
    const stage = this.buildStage();
    const scrub = P.scrubber();
    const upgrade = P.upgradePill(() => this.openPaywall('upgrade'));
    const sound = P.soundPill(() => this.unmute());
    const ui = h('div', { class: 'pl-ui' }, h('div', { class: 'pl-fbottom' }, h('div', { class: 'pl-bottom__cta' }, upgrade), scrub.el));
    const box = h('div', { class: 'pl-box' }, stage, ui, sound);
    const frame = h('div', { class: 'pl-frame' }, box);
    const heading = h('h1', { class: 'pl-page__title' }, s.title);
    const epLine = h('p', { class: 'pl-page__ep' }, '');
    const strip = episodeStrip(this.ctx, { series: s, currentEp: this.ep, onPick: (ep) => this.pick(ep) });
    const all = h('button', { class: 'pl-page__all', type: 'button', 'aria-haspopup': 'dialog', onclick: () => this.openEpisodes() }, 'All episodes', icon('chevron-right'));
    const actions = h('div', { class: 'pl-actions' },
      this.likeRowButton(),
      this.actionButton('Save', P.bookmarkGlyph(), () => this.save()),
      this.actionButton('Share', icon('share'), () => this.share()));
    const info = h('section', { class: 'pl-page__info', 'aria-label': 'This episode' },
      heading, epLine,
      h('div', { class: 'pl-page__epshead' }, h('h2', { class: 'pl-page__h2' }, 'Episodes'), all),
      strip, actions, this.makeSynopsis('pl-page'));
    const banner = P.appBanner({ onOpen: () => this.bannerOpen(), onClose: () => this.bannerClose(), href: L.appLink('banner', this.id, this.ep) });
    const live = h('p', { class: 'vh', 'aria-live': 'polite' }, '');
    const hdr = this.header(false, this.seriesHref());
    const root = h('div', { class: 'player player--page', 'data-mode': 'page' },
      hdr, banner, h('main', { class: 'pl-page__main' }, frame, info), this.footer(), live);
    Object.assign(this.r, { root, hdr, scrub, upgrade, sound, ui, box, heading, epLine, strip, banner, live, gestureEl: box });
    return root;
  }

  buildSplit() {
    const s = this.series;
    const stage = this.buildStage();
    const scrub = P.scrubber();
    const upgrade = P.upgradePill(() => this.openPaywall('upgrade'));
    const sound = P.soundPill(() => this.unmute());
    const volBtn = P.glassButton({ label: 'Turn sound off', name: 'volume', onClick: () => this.toggleMute(), className: 'pl-vol' });
    const playBtn = h('button', { class: 'pl-ctl pl-ctl--play', type: 'button', 'aria-label': 'Play', onclick: () => { this.togglePlay(); this.showControls(); } }, icon('play'));
    const nextBtn = h('button', { class: 'pl-ctl pl-ctl--next', type: 'button', 'aria-label': 'Next episode', onclick: () => this.step(1, { trigger: 'button' }) }, icon('chevron-right'));
    // Tab order follows the screen: Back (top left), then Sound off or the volume button (top right), then the bottom controls.
    const back = h('div', { class: 'pl-ui pl-ui--top' }, P.glassButton({ label: `Back to ${s.title}`, name: 'back', href: this.seriesHref(), className: 'pl-fback' }));
    const ui = h('div', { class: 'pl-ui' },
      h('div', { class: 'pl-fbottom' }, h('div', { class: 'pl-bottom__cta' }, upgrade), h('div', { class: 'pl-ctlrow' }, playBtn, scrub.el, nextBtn)));
    const box = h('div', { class: 'pl-box' }, stage, back, sound, volBtn, ui);
    const grid = episodeGrid(this.ctx, { series: s, currentEp: this.ep, onPick: (ep) => this.pick(ep) });
    const heading = h('h1', { class: 'pl-panel__title' }, s.title);
    const epLine = h('p', { class: 'pl-panel__ep' }, '');
    const panel = h('section', { class: 'pl-panel', 'aria-label': 'Series and episodes' },
      heading, epLine, this.chips(), this.makeSynopsis('pl-panel'),
      h('div', { class: 'pl-actions pl-actions--panel' }, this.likeRowButton(), this.actionButton('Share', icon('share'), () => this.share())),
      h('h2', { class: 'pl-panel__h2' }, 'Episodes'), grid);
    const qr = P.qrCard({ onClose: () => this.qrFold(true), onOpen: () => this.qrFold(false) });
    const live = h('p', { class: 'vh', 'aria-live': 'polite' }, '');
    const hdr = this.header(false);
    const root = h('div', { class: 'player player--split', 'data-mode': 'split' },
      hdr, h('main', { class: 'pl-split' }, h('div', { class: 'pl-frame' }, box), panel), qr.card, qr.pill, live);
    Object.assign(this.r, { root, hdr, scrub, upgrade, sound, volBtn, playBtn, nextBtn, ui, uiTop: back, box, heading, epLine, grid, panel, qr, live, gestureEl: box });
    return root;
  }

  buildColumn() {
    const s = this.series;
    const stage = this.buildStage();
    const scrub = P.scrubber();
    const upgrade = P.upgradePill(() => this.openPaywall('upgrade'));
    const sound = P.soundPill(() => this.unmute());
    const back = h('div', { class: 'pl-ui pl-ui--top' }, P.glassButton({ label: `Back to ${s.title}`, name: 'back', href: this.seriesHref(), className: 'pl-fback' }));
    const ui = h('div', { class: 'pl-ui' }, h('div', { class: 'pl-fbottom' }, scrub.el));
    const box = h('div', { class: 'pl-box' }, stage, back, sound, ui);
    const rail = this.makeRail();
    const epLabel = h('p', { class: 'pl-info__ep' }, '');
    const heading = h('h1', { class: 'pl-info__title' }, s.title);
    const info = h('section', { class: 'pl-info', 'aria-label': 'This episode' },
      epLabel, heading, h('div', { class: 'pl-bottom__cta' }, upgrade), this.makeSynopsis('pl-info'), this.chips());
    const up = h('button', { class: 'pl-nav__btn', type: 'button', 'aria-label': 'Previous episode', onclick: () => this.step(-1, { trigger: 'button' }) }, P.upGlyph());
    const down = h('button', { class: 'pl-nav__btn', type: 'button', 'aria-label': 'Next episode', onclick: () => this.step(1, { trigger: 'button' }) }, P.downGlyph());
    const nav = h('div', { class: 'pl-nav' }, up, down);
    const backdrop = h('img', { class: 'pl-backdrop', alt: '', decoding: 'async', 'aria-hidden': 'true' });
    const side = h('div', { class: 'pl-side' }, nav, rail.el); // the arrows above the rail: one group of episode controls beside the video
    const col = h('div', { class: 'pl-col' }, h('div', { class: 'pl-frame' }, box), side);
    const qr = P.qrCard({ onClose: () => this.qrFold(true), onOpen: () => this.qrFold(false) });
    const live = h('p', { class: 'vh', 'aria-live': 'polite' }, '');
    const hdr = this.header(true);
    const main = h('main', { class: 'pl-colwrap' }, info, col);
    const root = h('div', { class: 'player player--column', 'data-mode': 'column' }, backdrop, hdr, main, qr.card, qr.pill, live);
    Object.assign(this.r, { root, hdr, scrub, upgrade, sound, ui, uiTop: back, box, epLabel, heading, info, main, up, down, backdrop, qr, live, gestureEl: box });
    return root;
  }

  // ---------- lifecycle ----------

  /** First mount starts everything; a later mount (the same player kept across an episode change) applies the route. */
  mount(ctx) {
    this.ctx = ctx;
    if (this.destroyed) return;
    if (!this.mounted) {
      this.mounted = true;
      this.attach();
      this.start();
    } else {
      this.restoreFocus();
      this.applyRoute();
      if (this.leftWelcome) { this.leftWelcome = false; if (this.ep === Number(ctx.params.ep) && !this.gated) { this.applyEntitled(); this.playHeld(); } }
    }
    this.maybeWelcome();
  }

  /** The router replaced the outlet's children; remember focus so a kept player can put it back. */
  beforeDetach() {
    const a = document.activeElement;
    this.savedFocus = a && this.el.contains(a) ? a : null;
  }

  restoreFocus() {
    const f = this.savedFocus;
    this.savedFocus = null;
    if (!f || !f.isConnected || document.documentElement.classList.contains('has-sheet')) return;
    const a = document.activeElement;
    if (!a || a === document.body) { try { f.focus({ preventScroll: true }); } catch { /* ignore */ } }
  }

  /** Called when render reuses this player for a new route (same series and layout). */
  reuse(ctx) { this.ctx = ctx; }

  applyRoute() {
    const target = Number(this.ctx.params.ep);
    const p = this.pending;
    this.pending = null;
    if (p && p.ep === target) { this.showEpisode(target, p); return; }
    if (target !== this.ep) this.showEpisode(target, { trigger: 'direct', resumeAt: this.savedPoint(target) });
  }

  attach() {
    const sig = { signal: this.ac.signal };
    this.pb = new Playback({
      onTime: (t) => this.onTime(t),
      onEnded: () => this.complete(),
      onPlaying: () => this.onPlaying(),
      onPause: () => this.onPause(),
      onMeta: () => { this.checkResume(); this.renderTime(); },
      onVolume: () => this.updateSound(),
      onVirtual: () => { this.el.classList.add('is-virtual'); this.r.incoming.hidden = true; },
    });
    this.pb.setRate(this.rate);
    document.addEventListener('keydown', (e) => this.onKey(e), sig);
    document.addEventListener('visibilitychange', () => this.onVisibility(), sig);
    window.addEventListener('pagehide', () => this.saveNow(), sig); // a reload or leaving the site keeps the second reached
    const g = this.r.gestureEl;
    g.addEventListener('pointerdown', (e) => this.onDown(e), sig);
    g.addEventListener('pointermove', (e) => this.onMove(e), sig);
    g.addEventListener('pointerup', (e) => this.onUp(e), sig);
    g.addEventListener('pointercancel', (e) => this.onCancel(e), sig);
    g.addEventListener('click', (e) => this.onClick(e), sig);
    g.addEventListener('contextmenu', (e) => { if (!this.isControl(e.target)) e.preventDefault(); }, sig);
    if (this.desktop) g.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && !this.gesture) this.showControls(); }, sig);
    if (this.mode === 'column') this.el.addEventListener('wheel', (e) => this.onWheel(e), { ...sig, passive: false });
    this.el.addEventListener('focusin', (e) => { if (this.inControls(e.target)) this.showControls(true); }, sig);
    this.el.addEventListener('focusout', () => setTimeout(() => this.scheduleHide(), 0), sig);
    this.wireScrub();
    this.unsub = this.ctx.state.subscribe((st, meta) => this.onState(st, meta));
    this.iv = setInterval(() => this.onInterval(), 1000);
    if (typeof ResizeObserver === 'function') {
      this.ro = new ResizeObserver(() => this.onResize());
      this.ro.observe(this.el);
      if (this.r.hdr) this.ro.observe(this.r.hdr);
      if (this.r.strip) this.ro.observe(this.r.strip);
    }
  }

  start() {
    const v = sharedVideo();
    this.r.media.append(v);
    this.applyEntitled();
    this.updateLike();
    this.updateSound();
    this.onResize();
    const hf = this.handoff;
    this.handoff = null;
    if (hf) { this.adopt(hf); return; }
    this.showEpisode(this.ep, { trigger: this.ctx.query && this.ctx.query.src === 'ad' ? 'ad' : 'direct', first: true, resumeAt: this.savedPoint(this.ep) });
  }

  /** The saved position of this episode, to resume at (0 to start over). */
  savedPoint(ep) { return L.resumePoint(this.snapshot().progress, this.id, ep, this.length()); }

  /** Once the clip's length is known: a resume point within a second of the end starts the episode over instead. */
  checkResume() {
    const at = this.resumeFrom;
    if (!at) return;
    const len = this.length();
    if (!len) return;
    this.resumeFrom = 0;
    if (at >= len - 1 && this.pb.currentTime >= len - 1) this.pb.seek(0);
  }

  /** The gate was rebuilt: play the lock in the look now on show. A new look brings its paywall too; a new width only when it was open. */
  async relight(hf) {
    const look = this.ctx.variant && this.ctx.variant.id;
    const engine = globalThis.drama && globalThis.drama.motion;
    if (engine && typeof engine.loadLook === 'function') { try { await engine.loadLook(look); } catch { /* the gate stands without it */ } }
    if (this.destroyed || !this.gated) return;
    moment('lock', this.r.gate.el, { trigger: 'look', ep: this.ep });
    if (hf.paywall || hf.look !== look) this.openPaywall('locked');
  }

  /** Carry on from the player this one replaced (a layout change): no new events, same position. */
  adopt(hf) {
    this.lastTrigger = hf.trigger || undefined;
    this.started = hf.started;
    this.completed = hf.completed;
    this.updateTexts({ announce: false });
    this.syncLists();
    if (hf.gated) { this.enterGate({ silent: true }); this.relight(hf); return; }
    if (hf.virtual || currentClip() !== L.clipFor(this.series, this.ep)) {
      this.showEpisode(this.ep, { resumeAt: hf.time, silentStart: hf.started, first: true });
      return;
    }
    this.renderTime();
    if (hf.paused) { this.setPlayingUi(false); return; }
    if (this.pb.paused) this.pb.play({ wantSound: !this.pb.muted });
    else this.onPlaying();
  }

  /** What a rebuild of the same episode needs to carry on. */
  handoffState() {
    return {
      seriesId: this.id, ep: this.ep, time: this.pb ? this.pb.currentTime : 0, paused: !this.playing,
      started: this.started, completed: this.completed, gated: this.gated, virtual: !!(this.pb && this.pb.isVirtual),
      held: !!this.holdAfterPurchase, welcome: this.welcomeHook || null, trigger: this.lastTrigger || null,
      look: this.ctx.variant && this.ctx.variant.id, paywall: !!this.paywall,
    };
  }

  destroy({ keepMedia = false } = {}) {
    if (this.destroyed) return;
    if (this.pb && this.started && !this.gated && !keepMedia) this.saveProgress(this.pb.currentTime);
    this.destroyed = true;
    this.ac.abort();
    if (this.unsub) this.unsub();
    clearInterval(this.iv);
    clearTimeout(this.hideTimer);
    clearTimeout(this.holdTimer);
    clearTimeout(this.advanceTimer);
    clearTimeout(this.relockTimer);
    cancelAnimationFrame(this.raf);
    if (this.ro) this.ro.disconnect();
    if (this.mySheet) { try { this.ui.sheet.close('leave'); } catch { /* ignore */ } }
    this.dropPaywall(); // Back or Forward with the paywall open: it must not stay over the next screen
    if (this.holding && this.pb) this.pb.setRate(this.rate);
    if (this.pb) this.pb.destroy({ keepMedia });
  }

  // ---------- episodes ----------

  /** Change the episode through the router (the URL stays the source of truth); the kept player applies it in mount. */
  go(ep, opts = {}) {
    const n = Number(ep);
    if (!(n >= 1 && n <= this.total)) return;
    clearTimeout(this.advanceTimer);
    this.pending = { ...opts, ep: n };
    this.ctx.navigate(L.epPath(this.id, n), { replace: true });
  }

  step(delta, { trigger = 'step' } = {}) {
    if (delta > 0 && this.gated) { this.nudge(); return; } // the free run ends at the gate
    const target = this.ep + delta;
    if (target < 1 || target > this.total) { this.nudge(); return; }
    this.go(target, { direction: delta > 0 ? 'next' : 'prev', trigger });
  }

  pick(ep) {
    const n = Number(ep);
    if (n === this.ep) {
      if (this.gated) this.openPaywall('locked');
      else if (this.completed) this.showEpisode(n, { trigger: 'pick' });
      else if (!this.playing) this.pb.play({ wantSound: !this.pb.muted });
      return;
    }
    this.go(n, { direction: null, trigger: 'pick' });
  }

  async showEpisode(ep, { direction = null, trigger = 'direct', resumeAt = 0, silentStart = false, first = false } = {}) {
    const tok = ++this.epTok;
    this.ep = Number(ep);
    this.lastTrigger = trigger;
    this.started = !!silentStart;
    this.completed = false;
    clearTimeout(this.advanceTimer);
    this.hideEnd();
    this.updateTexts({ announce: !first });
    this.syncLists();
    const locked = this.isLocked(this.ep);
    if (!first) await this.transition(direction, L.posterFrameFor(this.series, this.ep));
    if (tok !== this.epTok || this.destroyed) return;
    if (locked) { this.enterGate({ trigger }); return; }
    this.leaveGate();
    this.setPlayingUi(false);
    preloadNext(null); // the next clip's preload waits until this one is in (or has played 4 s), so it never takes the connection from it
    this.preloaded = false;
    // Behind the welcome sheet the paid episode waits at its first frame; closing the sheet plays it from the start.
    const hold = !!this.holdAfterPurchase;
    this.resumeFrom = resumeAt > 0 ? resumeAt : 0;
    this.setLoading(!hold);
    this.clipLoading = tok;
    const res = await this.pb.load({
      clip: L.clipFor(this.series, this.ep),
      poster: L.posterFrameFor(this.series, this.ep),
      startAt: resumeAt,
      autoplay: !hold,
      wantSound: soundWanted(),
    });
    if (this.clipLoading === tok) this.clipLoading = 0;
    if (tok !== this.epTok || this.destroyed || (res && res.stale)) return;
    this.renderTime();
    this.updateSound();
    if (hold && !this.holdAfterPurchase && !this.playing) { this.pb.play({ wantSound: soundWanted() }); return; } // the sheet closed while the clip loaded
    if (!res || !res.ok || hold) this.setLoading(false);
    if (res && !res.ok && res.blocked) { this.r.incoming.hidden = true; this.setPlayingUi(false); this.showControls(true); }
  }

  /** The wait between the still and the first frame: a spinner in the center button (labelled Loading) and no 00:00 length yet. */
  setLoading(on) {
    this.loading = !!on;
    this.el.classList.toggle('is-loading', this.loading);
    const st = this.r.stage;
    if (st) { if (this.loading) st.setAttribute('aria-busy', 'true'); else st.removeAttribute('aria-busy'); }
    const c = this.r.center;
    if (c) c.el.setAttribute('aria-label', this.loading ? 'Loading' : (this.playing ? 'Pause' : 'Play'));
  }

  /** Once this episode plays: the next free episode's clip, or before a lock the paywall's styles and art, so the paywall opens complete. */
  preloadAfter() {
    const after = L.afterEpisode(this.ctx.data, this.series, this.ep, this.snapshot());
    preloadNext(after.kind === 'next' ? L.clipFor(this.series, after.ep) : null);
    if (after.kind === 'lock') import('../paywall-sheet.js').then((m) => { if (typeof m.preloadPaywall === 'function') m.preloadPaywall(); }).catch(() => {});
  }

  /** Slide (immersive and column) or fade (other layouts and reduced motion) to the next episode's still. */
  transition(direction, poster) {
    const inc = this.r.incoming;
    const media = this.r.media;
    if (!poster || !this.el.isConnected || typeof inc.animate !== 'function') { inc.hidden = true; return Promise.resolve(); }
    inc.src = poster;
    inc.hidden = false;
    const reduce = prefersReducedMotion();
    let anims;
    if (direction && this.slides && !reduce) {
      const d = direction === 'next' ? 1 : -1;
      const opts = { duration: 320, easing: 'cubic-bezier(.2,.8,.2,1)' };
      anims = [
        inc.animate([{ transform: `translateY(${d * 100}%)` }, { transform: 'translateY(0)' }], opts),
        media.animate([{ transform: 'translateY(0)' }, { transform: `translateY(${-d * 100}%)` }], opts),
      ];
    } else {
      anims = reduce ? [] : [inc.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' })]; // reduced motion: the still shows at once
    }
    const done = Promise.all(anims.map((a) => a.finished.catch(() => {})));
    const cap = new Promise((r) => setTimeout(r, 700));
    return Promise.race([done, cap]).then(() => {
      if (typeof media.getAnimations === 'function') for (const a of media.getAnimations()) a.cancel();
    });
  }

  nudge() {
    const m = this.r.media;
    if (prefersReducedMotion() || typeof m.animate !== 'function') return;
    m.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(-12px)' }, { transform: 'translateY(0)' }], { duration: 260, easing: 'ease-out' });
  }

  complete() {
    if (this.completed || this.gated || !this.started || this.holdAfterPurchase) return;
    this.completed = true;
    const len = this.length();
    this.pb.pause();
    this.track('episode_complete', {});
    this.saveProgress(len || this.pb.currentTime);
    const next = L.afterEpisode(this.ctx.data, this.series, this.ep, this.snapshot());
    if (next.kind === 'end') { this.showEnd(); return; }
    this.advanceTimer = setTimeout(() => {
      if (!this.destroyed && this.completed) this.go(next.ep, { direction: 'next', trigger: 'auto' });
    }, 400);
  }

  enterGate({ trigger = 'direct', silent = false } = {}) {
    this.gated = true;
    this.pb.pause();
    this.el.classList.add('is-gated');
    const g = this.r.gate;
    g.bg.src = L.posterFrameFor(this.series, this.ep);
    g.title.textContent = `Episode ${this.ep} is part of MAX`;
    if (!g.art.getAttribute('src')) g.art.src = g.artSrc; // loaded only once a gate shows
    if (g.app) g.app.setAttribute('href', L.appLink('lock', this.id, this.ep));
    g.el.hidden = false;
    this.setLoading(false);
    this.r.incoming.hidden = true;
    preloadNext(null);
    this.setPlayingUi(false);
    this.showControls(true);
    this.renderTime(0);
    this.updateSound();
    this.updateNav();
    if (!silent) moment('lock', g.el, { trigger, ep: this.ep });
    if (silent) return;
    if (this.r.live) this.r.live.textContent = `Episode ${this.ep} is part of MAX`;
    this.track('episode_locked_view', { trigger });
    if (!document.documentElement.classList.contains('has-sheet')) {
      try { g.title.focus({ preventScroll: true }); } catch { /* ignore */ }
    }
    this.openPaywall('locked');
  }

  leaveGate() {
    if (!this.gated) return;
    this.gated = false;
    this.dropPaywall(); // the gate's paywall goes with it (a new route, a reset, or Back)
    this.el.classList.remove('is-gated');
    this.r.gate.el.hidden = true;
    moment('lock-end', this.r.gate.el);
    this.updateSound();
    this.updateNav();
  }

  showEnd() { this.r.end.hidden = false; this.el.classList.add('is-ended'); this.showControls(true); this.updateNav(); }
  hideEnd() { this.r.end.hidden = true; this.el.classList.remove('is-ended'); }

  // ---------- playback events ----------

  onPlaying() {
    if (this.destroyed) return;
    this.r.incoming.hidden = true;
    if (this.loading) this.setLoading(false);
    this.setPlayingUi(true);
    if (!this.started) {
      this.started = true;
      this.track('episode_start', { trigger: this.lastTrigger || undefined, muted: this.pb.muted });
      this.saveProgress(this.pb.currentTime, { watched: true });
      this.showControls();
    }
    this.startRaf();
  }

  onPause() {
    if (this.destroyed) return;
    this.setPlayingUi(false);
    cancelAnimationFrame(this.raf);
    this.renderTime();
    if (this.started && !this.gated && !this.completed) this.saveProgress(this.pb.currentTime);
  }

  onTime(t) {
    if (this.destroyed) return;
    if (!this.dragging) this.renderTime(t);
    const len = this.length();
    if (len && t >= len - 0.05 && this.started && !this.completed && !this.dragging) this.complete();
  }

  startRaf() {
    cancelAnimationFrame(this.raf);
    const tick = () => {
      if (this.destroyed || !this.playing) return;
      this.onTime(this.pb.currentTime);
      if (this.playing) this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  renderTime(t) {
    const sc = this.r.scrub;
    if (!sc || !this.pb) return;
    const len = this.length();
    const now = t == null ? this.pb.currentTime : t;
    const shown = len ? Math.min(now, len) : now;
    const ratio = len ? Math.min(1, Math.max(0, shown / len)) : 0;
    sc.played.style.transform = `scaleX(${ratio})`;
    sc.thumb.style.left = `${ratio * 100}%`;
    const clip = this.pb.duration;
    const bufSec = this.pb.bufferedRatio() * (clip > 0 ? clip : 0);
    sc.buf.style.transform = `scaleX(${len ? Math.min(1, bufSec / len) : 0})`;
    const a = L.formatClock(shown);
    const b = L.formatClock(len);
    if (sc.cur.textContent !== a) sc.cur.textContent = a;
    if (sc.dur.textContent !== b) sc.dur.textContent = b;
    const sec = String(Math.floor(shown));
    if (sc.bar.getAttribute('aria-valuenow') !== sec || sc.bar.getAttribute('aria-valuemax') !== String(Math.floor(len || 0))) {
      sc.bar.setAttribute('aria-valuenow', sec);
      sc.bar.setAttribute('aria-valuemax', String(Math.floor(len || 0)));
      sc.bar.setAttribute('aria-valuetext', L.scrubValueText(shown, len));
    }
  }

  // ---------- controls ----------

  togglePlay() {
    if (this.gated) { this.openPaywall('locked'); return; }
    if (this.completed) { this.showEpisode(this.ep, { trigger: 'replay', first: true }); return; }
    if (this.pb.paused) this.pb.play({ wantSound: !this.pb.muted });
    else this.pb.pause();
  }

  /** Sound on from the pill or a key: inside the press, so phones allow it, and kept for the session. */
  unmute() {
    this.pb.setMuted(false);
    setSoundWanted(true);
    if (this.pb.paused && !this.gated && !this.completed) this.pb.play({ wantSound: true });
    this.updateSound();
  }

  toggleMute() {
    if (this.pb.muted) { this.unmute(); return; }
    this.pb.setMuted(true);
    setSoundWanted(false);
    this.updateSound();
  }

  setRate(r) {
    this.rate = r;
    sessionRate = r;
    if (!this.holding) this.pb.setRate(r);
  }

  setPlayingUi(playing) {
    this.playing = playing;
    this.el.classList.toggle('is-playing', playing);
    this.el.classList.toggle('is-paused', !playing);
    const name = playing ? 'pause' : 'play';
    const label = playing ? 'Pause' : 'Play';
    const c = this.r.center;
    if (c && c.el.dataset.icon !== name) {
      c.el.dataset.icon = name;
      c.ic.replaceChildren(icon(name));
    }
    if (c) c.el.setAttribute('aria-label', this.loading ? 'Loading' : label);
    const pbtn = this.r.playBtn;
    if (pbtn && pbtn.dataset.icon !== name) {
      pbtn.dataset.icon = name;
      pbtn.replaceChildren(icon(name));
      pbtn.setAttribute('aria-label', label);
    }
    if (!playing) this.showControls(true);
    else this.scheduleHide();
  }

  showControls(stay = false) {
    this.el.classList.add('is-ui');
    clearTimeout(this.hideTimer);
    if (!stay) this.scheduleHide();
  }

  /** Inside the auto-hiding controls (the bottom ui, or the top row in the desktop frames). */
  inControls(el) { return !!(el && ((this.r.ui && this.r.ui.contains(el)) || (this.r.uiTop && this.r.uiTop.contains(el)))); }

  scheduleHide() {
    clearTimeout(this.hideTimer);
    if (!this.playing || this.gated) return;
    this.hideTimer = setTimeout(() => {
      if (this.destroyed || !this.playing || this.dragging || this.gated) return;
      const a = document.activeElement;
      if (a && this.inControls(a) && a.matches(':focus-visible')) return;
      this.el.classList.remove('is-ui');
    }, HIDE_AFTER);
  }

  updateSound() {
    if (!this.pb) return;
    const muted = this.pb.muted;
    this.el.classList.toggle('is-muted', muted);
    if (this.r.sound) this.r.sound.hidden = !muted || this.gated || !!this.r.end && !this.r.end.hidden;
    const rail = this.r.rail;
    if (rail && rail.mute.dataset.icon !== (muted ? 'mute' : 'volume')) {
      rail.mute.dataset.icon = muted ? 'mute' : 'volume';
      rail.muteIcon.replaceChildren(muted ? P.railMuteGlyph() : icon('volume'));
      rail.mute.setAttribute('aria-label', muted ? 'Turn sound on' : 'Turn sound off');
    }
    if (this.r.volBtn) this.r.volBtn.hidden = muted || this.gated;
  }

  updateLike() {
    const n = L.likeCount(this.series) + (this.liked ? 1 : 0);
    for (const x of this.r.likes) {
      x.btn.setAttribute('aria-pressed', String(this.liked));
      x.btn.setAttribute('aria-label', `${this.liked ? 'Liked' : 'Like'}, ${formatViews(n)} likes`);
      x.ic.replaceChildren(icon(this.liked || x.btn.classList.contains('pl-rail__btn') ? 'heart-fill' : 'heart')); // the rail's heart is always filled, as drawn
      x.count.textContent = formatViews(n);
    }
  }

  toggleLike() {
    const id = this.id;
    const next = !this.liked;
    if (next) moment('like', (this.r.likes.find((x) => x.btn.contains(document.activeElement)) || this.r.likes[0] || {}).ic);
    this.ctx.state.update((s) => ({ liked: { ...(s.liked || {}), [id]: next } }));
  }

  updateTexts({ announce = true } = {}) {
    const s = this.series;
    const ep = this.ep;
    const r = this.r;
    if (this.mode === 'immersive' && r.heading) r.heading.textContent = `${s.title}, episode ${ep}`;
    if (r.epLabel) r.epLabel.textContent = `Episode ${ep}`;
    if (r.epLine) r.epLine.textContent = `Episode ${ep} of ${this.total}`;
    const v = this.pb ? this.pb.video : null;
    if (v) v.setAttribute('aria-label', `${s.title}, episode ${ep}`);
    if (announce && r.live) r.live.textContent = `Episode ${ep}`;
    if (r.backdrop) r.backdrop.src = L.posterFrameFor(s, ep);
    if (r.banner && r.banner.main) r.banner.main.setAttribute('href', L.appLink('banner', this.id, ep));
    this.updateNav();
  }

  updateNav() {
    const r = this.r;
    if (r.up) r.up.disabled = this.ep <= 1;
    if (r.down) r.down.disabled = this.ep >= this.total || this.gated;
    if (r.nextBtn) r.nextBtn.disabled = this.ep >= this.total || this.gated;
  }

  syncLists(refresh = false) {
    for (const list of [this.r.grid, this.r.strip, this.sheetGrid]) {
      if (!list) continue;
      if (refresh && list.refresh) list.refresh();
      list.setCurrent(this.ep);
    }
    if (this.r.grid && this.r.grid.isConnected) {
      const c = this.r.grid.cellFor(this.ep);
      if (c && this.r.panel) {
        const p = this.r.panel.getBoundingClientRect();
        const b = c.getBoundingClientRect();
        if (b.top < p.top || b.bottom > p.bottom) this.r.panel.scrollTop += b.top - p.top - p.height / 2;
      }
    }
  }

  applyEntitled() {
    const ent = this.entitled;
    this.el.classList.toggle('is-entitled', ent);
    if (this.r.upgrade) this.r.upgrade.hidden = ent;
    const ui = L.afterPurchaseUi({
      entitled: ent, held: !!this.holdAfterPurchase,
      bannerOff: sget(BANNER_OFF_KEY) === this.since, qrFolded: sget(QR_FOLD_KEY) === this.since, qrSeen: sget(QR_SEEN_KEY) === this.since,
    });
    if (this.r.banner) this.r.banner.hidden = !ui.banner;
    const qr = this.r.qr;
    if (qr) {
      qr.card.hidden = !ui.card;
      qr.pill.hidden = !ui.pill;
      if (ui.qrView) {
        sset(QR_SEEN_KEY, this.since);
        this.track('qr_view', { placement: 'player_float' });
      }
    }
  }

  /** The welcome sheet closed (or never opened): the banner or the QR card may show now, unless the visitor is leaving. */
  releaseAfterPurchase(why) {
    if (!this.holdAfterPurchase) return;
    this.holdAfterPurchase = false;
    if (!this.destroyed && why !== 'navigate') this.applyEntitled();
  }

  bannerOpen() {
    this.track('app_banner_click', { placement: 'player_banner' }); // the link itself goes to #/app?from=banner
  }

  bannerClose() {
    sset(BANNER_OFF_KEY, this.since);
    if (this.r.banner) this.r.banner.hidden = true;
  }

  qrFold(fold) {
    sset(QR_FOLD_KEY, fold ? this.since : '');
    this.applyEntitled();
    const target = fold ? this.r.qr.pill : this.r.qr.card.querySelector('.pl-qr__close');
    if (target) { try { target.focus({ preventScroll: true }); } catch { /* ignore */ } }
  }

  // ---------- sheets and actions ----------

  /** Open the paywall for this episode. The player owns it: leaving the gate or the route closes it, and one asked for at a gate the player has left never opens. */
  async openPaywall(reason) {
    const askedEp = this.ep;
    let mod = null;
    try { mod = await import('../paywall-sheet.js'); } catch (e) { console.warn('[player] paywall-sheet.js did not load:', e.message); }
    if (!L.paywallStillWanted({ destroyed: this.destroyed, gated: this.gated, ep: this.ep, askedEp, reason })) return;
    if (mod && typeof mod.openPaywall === 'function') {
      const me = { ep: askedEp, root: null, closed: false, stale: false, before: new Set(document.querySelectorAll('.sheet--paywall')) };
      this.dropPaywall();
      this.paywall = me;
      // Closing the paywall leaves the gate; keyboard focus lands on its unlock button.
      const onClose = (why) => {
        me.closed = true;
        if (this.paywall === me) this.paywall = null;
        if (this.destroyed || !this.gated || why === 'navigate' || why === 'replaced' || why === 'stale') return;
        const a = document.activeElement;
        if (!a || a === document.body || a === this.r.gate.title) { try { this.r.gate.unlock.focus({ preventScroll: true }); } catch { /* ignore */ } }
      };
      try { mod.openPaywall(this.ctx, { seriesId: this.id, ep: askedEp, reason, onClose }); this.watchPaywall(me); return; } catch (e) { console.warn('[player] openPaywall failed:', e); }
      this.paywall = null;
    }
    this.ui.toast('Plans could not open. Try again.');
  }

  /** The paywall module opens its sheet once its styles load: note the sheet when it appears, and close it if the player moved on meanwhile. */
  watchPaywall(me) {
    const t0 = performance.now();
    const look = () => {
      if (me.closed) return;
      const panel = [...document.querySelectorAll('.sheet-root .sheet--paywall')].find((x) => !me.before.has(x)) || null; // a closing one may still be on its way out
      if (panel) {
        me.root = panel.closest('.sheet-root');
        if (me.stale) { me.closed = true; try { this.ui.sheet.close('stale'); } catch { /* ignore */ } }
        return;
      }
      if (performance.now() - t0 < 2000) requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  }

  /** Close the paywall this player opened (or stop it from opening). */
  dropPaywall() {
    const me = this.paywall;
    if (!me) return;
    this.paywall = null;
    me.stale = true;
    if (me.root && !me.closed && me.root.isConnected) { me.closed = true; try { this.ui.sheet.close('stale'); } catch { /* ignore */ } }
  }

  async maybeWelcome() {
    const action = L.welcomeAction(this.ctx.query, this.snapshot().entitlement);
    if (!action || this.welcomeDone) return;
    this.welcomeDone = true;
    if (action === 'strip') { // no purchase: no "MAX is active" (the gate and its paywall stand), just a clean address
      this.releaseAfterPurchase('none');
      this.ctx.navigate(L.epPath(this.id, this.ep), { replace: true });
      return;
    }
    const held = !!this.holdAfterPurchase;
    moment('unlock', this.r.stage, { ep: this.ep, poster: L.posterFrameFor(this.series, this.ep) });
    let mod = null;
    try { mod = await import('../welcome-sheet.js'); } catch (e) { console.warn('[player] welcome-sheet.js did not load:', e.message); }
    if (this.destroyed) return;
    let opened = false;
    if (mod && typeof mod.openWelcome === 'function') {
      // The hook follows the player, so a rebuild while the sheet is open hands its close to the new one.
      const hook = { view: this, held };
      this.welcomeHook = hook;
      const onClose = (why) => { const v = hook.view; if (v && !v.destroyed) v.welcomeClosed(why, hook.held); };
      try { opened = mod.openWelcome(this.ctx, { seriesId: this.id, ep: this.ep, onClose, returnFocus: () => this.playControl() }) !== false; } catch (e) { console.warn('[player] openWelcome failed:', e); }
      if (!opened) this.welcomeHook = null;
    }
    if (!opened) { this.releaseAfterPurchase('none'); if (held) this.playHeld(); this.ui.toast('MAX is active. Keep watching.'); }
    this.ctx.navigate(L.epPath(this.id, this.ep), { replace: true });
  }

  /**
   * The welcome sheet closed. Any close (Keep watching, the close button, Escape, or the backdrop) brings in the banner or the QR card,
   * puts focus on the play control, and plays the paid episode from its start, inside that press, with sound if chosen earlier in the visit.
   */
  welcomeClosed(why, held) {
    this.welcomeHook = null;
    this.leftWelcome = held && why === 'navigate'; // Back lands on this same episode when the visitor came to checkout from it: mount() then plays it
    this.releaseAfterPurchase(why);
    if (this.destroyed || why === 'navigate' || this.gated || this.completed) return;
    if (why === 'replaced') { if (held) this.playHeld(); return; } // the presenter's panel took the sheet's place: the episode goes on behind it
    this.focusPlay();
    if (held) this.playHeld();
    else if (why === 'keep-watching' && !this.playing) this.pb.play({ wantSound: soundWanted() });
  }

  /** The play and pause control: the button in the split's control row, else the center button. */
  playControl() { return this.r.playBtn || (this.r.center && this.r.center.el) || null; }

  /** After the welcome sheet: focus the play control when the sheet left focus on the screen's heading or on nothing. */
  focusPlay() {
    const a = document.activeElement;
    if (a && a !== document.body && !a.hasAttribute('data-route-focus') && a !== this.r.heading) return;
    const c = this.playControl();
    if (c && c.isConnected) { try { c.focus({ preventScroll: true }); } catch { /* ignore */ } }
  }

  /** The welcome sheet closed: play the paid episode from its first frame (showEpisode does it if the clip is still loading). */
  playHeld() {
    if (this.clipLoading || this.loading || this.playing || this.gated || this.completed) return;
    this.setLoading(true);
    this.pb.seek(0);
    this.pb.play({ wantSound: soundWanted() }).then((res) => { if (!this.destroyed && (!res || !res.ok)) this.setLoading(false); });
  }

  openSheet(content, label, extra = '') {
    this.mySheet = true;
    this.ui.sheet.open(content, {
      label,
      className: ['pl-sheet-panel', extra].filter(Boolean).join(' '),
      onClose: () => { this.mySheet = false; this.sheetGrid = null; },
    });
  }

  openEpisodes() {
    const s = this.series;
    const grid = episodeGrid(this.ctx, { series: s, currentEp: this.ep, onPick: (ep) => { this.ui.sheet.close('pick'); this.pick(ep); } });
    const free = Number(s.freeEpisodes) || 0;
    const cur = grid.cellFor(this.ep);
    if (cur) cur.setAttribute('data-autofocus', ''); // ui.sheet focuses it on open
    const locked = L.lockedCountText(this.total, free);
    // Before purchase the unlock card is pinned at the top while the grid scrolls: the free run, the count MAX unlocks, and the action.
    const unlock = !this.entitled && locked ? h('div', { class: 'pl-sheet__unlock' },
      h('p', { class: 'pl-sheet__unlock-text' }, h('strong', null, ...unlockLine(locked)), free ? h('span', null, `Episodes 1 to ${free} are free.`) : null),
      h('button', { class: 'btn btn--primary btn--m', type: 'button', onclick: () => { this.ui.sheet.close('unlock'); this.openPaywall(this.gated ? 'locked' : 'upgrade'); } }, 'Unlock with MAX')) : null;
    const content = h('div', { class: 'pl-sheet pl-sheet--episodes' },
      h('h2', { class: 'pl-sheet__title' }, s.title),
      h('p', { class: 'pl-sheet__sub' }, `${this.total} episodes`),
      unlock,
      grid);
    this.openSheet(content, `Episodes of ${s.title}`, 'pl-sheet-panel--episodes');
    this.sheetGrid = grid;
    requestAnimationFrame(() => { if (cur && cur.isConnected) cur.scrollIntoView({ block: 'center' }); });
  }

  openMore() {
    const seg = h('div', { class: 'pl-speed', role: 'group', 'aria-label': 'Playback speed' },
      SPEEDS.map((r) => h('button', {
        class: 'pl-speed__btn t-num', type: 'button', 'aria-pressed': String(this.rate === r),
        onclick: () => {
          this.setRate(r);
          seg.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', String(SPEEDS[i] === r)));
        },
      }, `${r}x`)));
    const about = h('button', { class: 'pl-sheet__row', type: 'button', onclick: () => this.openAbout() },
      h('span', null, 'About this series'), icon('chevron-right'));
    const content = h('div', { class: 'pl-sheet pl-sheet--more' },
      h('h2', { class: 'pl-sheet__title' }, 'More'),
      h('h3', { class: 'pl-sheet__h3' }, 'Playback speed'), seg, about);
    this.openSheet(content, 'More options');
  }

  openAbout() {
    const s = this.series;
    const content = h('div', { class: 'pl-sheet pl-sheet--about' },
      h('h2', { class: 'pl-sheet__title' }, s.title),
      h('p', { class: 'pl-sheet__sub' }, `${this.total} episodes`),
      this.chips(),
      h('p', { class: 'pl-sheet__text' }, s.synopsis || ''),
      h('a', { class: 'btn btn--secondary btn--m', href: this.seriesHref(), onclick: () => this.ui.sheet.close('nav') }, 'Open the series page'));
    this.openSheet(content, `About ${s.title}`);
  }

  // Before purchase these name MAX, not the app (no app prompts before purchase); members hear where the feature lives.
  download() { this.ui.toast(this.entitled ? 'Downloads come with the app.' : 'Downloads are part of MAX.'); }

  save() { this.ui.toast(this.entitled ? 'My List comes with the app.' : 'My List is not part of the web player.'); }

  /** Share: a sheet with the episode's public link as text; Copy says "Link copied" only when the copy worked. */
  share() {
    const url = L.publicLink(this.id, this.ep);
    const shown = url.replace(/^https:\/\//, '');
    const link = h('p', { class: 'pl-share__link t-num', id: `pl-share-${this.id}` }, shown);
    const copy = h('button', { class: 'btn btn--secondary btn--m', type: 'button', 'aria-describedby': link.id, onclick: async () => {
      const ok = await copyText(url);
      if (ok) { this.ui.toast('Link copied'); return; }
      const sel = window.getSelection();
      if (sel) { const r = document.createRange(); r.selectNodeContents(link); sel.removeAllRanges(); sel.addRange(r); }
      this.ui.toast('Copy did not work here. The link is selected.');
    } }, 'Copy link');
    const content = h('div', { class: 'pl-sheet pl-sheet--share' },
      h('h2', { class: 'pl-sheet__title' }, 'Share this episode'),
      h('p', { class: 'pl-sheet__sub' }, `${this.series.title}, episode ${this.ep}`),
      link,
      h('p', { class: 'pl-sheet__text' }, 'Sharing works on the live site.'),
      copy);
    this.openSheet(content, 'Share this episode');
  }

  // ---------- input ----------

  isControl(t) {
    return !!(t && t.closest && t.closest('button, a, input, select, textarea, [role="slider"], .pl-banner, .pl-qr'));
  }

  onDown(e) {
    if (this.destroyed || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if (this.isControl(e.target) || this.gesture) return;
    this.gesture = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), type: e.pointerType, moved: false, holding: false };
    clearTimeout(this.holdTimer);
    this.holdTimer = setTimeout(() => this.beginHold(), 380);
    try { this.r.gestureEl.setPointerCapture(e.pointerId); } catch { /* ignore */ }
  }

  onMove(e) {
    const g = this.gesture;
    if (!g || e.pointerId !== g.id) return;
    if (!g.moved && Math.hypot(e.clientX - g.x, e.clientY - g.y) > 10) {
      g.moved = true;
      if (!g.holding) clearTimeout(this.holdTimer);
    }
  }

  /** A tap is handled on the click that follows (so controls shown by it cannot catch that same press); holds and swipes swallow it. */
  onUp(e) {
    const g = this.gesture;
    if (!g || e.pointerId !== g.id) return;
    this.gesture = null;
    clearTimeout(this.holdTimer);
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    const dt = performance.now() - g.t;
    this.tapPending = !g.holding && L.isTap({ dx, dy, dt });
    if (g.holding) { this.endHold(); return; }
    if (this.mode === 'immersive' && g.type !== 'mouse') {
      const s = L.classifySwipe({ dx, dy, dt });
      if (s) this.step(s === 'next' ? 1 : -1, { trigger: 'swipe' });
    }
  }

  onCancel(e) {
    const g = this.gesture;
    if (!g || e.pointerId !== g.id) return;
    this.gesture = null;
    this.tapPending = false;
    clearTimeout(this.holdTimer);
    if (g.holding) this.endHold();
  }

  onClick(e) {
    if (this.isControl(e.target)) return;
    const tap = this.tapPending;
    this.tapPending = false;
    if (tap) this.onTap();
  }

  onTap() {
    if (this.gated || !this.r.end.hidden) return;
    if (this.desktop) { this.togglePlay(); this.showControls(); return; }
    if (this.el.classList.contains('is-ui') && this.playing) {
      clearTimeout(this.hideTimer);
      this.el.classList.remove('is-ui');
    } else this.showControls();
  }

  beginHold() {
    const g = this.gesture;
    if (!g || g.moved || this.gated || !this.playing) return;
    g.holding = true;
    this.holding = true;
    this.pb.setRate(2);
    this.el.classList.add('is-2x');
  }

  endHold() {
    this.holding = false;
    this.pb.setRate(this.rate);
    this.el.classList.remove('is-2x');
  }

  onKey(e) {
    if (this.destroyed || e.defaultPrevented) return;
    if (document.documentElement.classList.contains('has-sheet')) return;
    const t = e.target;
    const inside = (sel) => !!(t && t.closest && t.closest(sel));
    if (inside('input, textarea, select, [contenteditable="true"], [contenteditable=""]')) return;
    const a = L.keyAction(e);
    if (!a) return;
    const space = e.key === ' ' || e.key === 'Spacebar' || e.code === 'Space';
    if (a === 'toggle' && space && inside('button, a')) return; // Space presses the focused button; K still toggles play
    if (a !== 'toggle' && a !== 'mute' && inside('.ep-grid, .ep-strip, [role="slider"]')) return; // the grids and the scrubber use arrows themselves; the split panel's heading and text do not
    e.preventDefault();
    if (a === 'toggle') { this.togglePlay(); this.showControls(); }
    else if (a === 'mute') this.toggleMute();
    else if (a === 'next') this.step(1, { trigger: 'key' });
    else if (a === 'prev') this.step(-1, { trigger: 'key' });
    else if (!this.gated) {
      this.pb.seek(L.seekTarget(this.pb.currentTime, a === 'back' ? -5 : 5, this.length()));
      this.renderTime();
      this.showControls();
    }
  }

  onWheel(e) {
    if (this.destroyed || document.documentElement.classList.contains('has-sheet')) return;
    if (e.target && e.target.closest && e.target.closest('.pl-info__syn')) return; // let a long synopsis scroll
    e.preventDefault();
    const r = L.wheelStep(this.wheel, e.deltaY, performance.now());
    this.wheel = r.st;
    if (r.action) this.step(r.action === 'next' ? 1 : -1, { trigger: 'wheel' });
  }

  wireScrub() {
    const sc = this.r.scrub;
    if (!sc) return;
    const sig = { signal: this.ac.signal };
    const bar = sc.bar;
    const at = (x) => {
      const rect = bar.querySelector('.pl-bar__track').getBoundingClientRect();
      return L.ratioFromPointer(x, rect.left, rect.width);
    };
    const preview = (ratio) => {
      const len = this.length() || 0;
      sc.played.style.transform = `scaleX(${ratio})`;
      sc.thumb.style.left = `${ratio * 100}%`;
      sc.cur.textContent = L.formatClock(ratio * len);
    };
    bar.addEventListener('pointerdown', (e) => {
      if (this.gated || (e.pointerType === 'mouse' && e.button !== 0)) return;
      e.preventDefault();
      this.dragging = { id: e.pointerId, ratio: at(e.clientX) };
      this.el.classList.add('is-scrubbing');
      try { bar.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      preview(this.dragging.ratio);
      this.showControls(true);
    }, sig);
    bar.addEventListener('pointermove', (e) => {
      if (!this.dragging || e.pointerId !== this.dragging.id) return;
      this.dragging.ratio = at(e.clientX);
      preview(this.dragging.ratio);
    }, sig);
    const finish = (e, commit) => {
      if (!this.dragging || e.pointerId !== this.dragging.id) return;
      const ratio = this.dragging.ratio;
      this.dragging = null;
      this.el.classList.remove('is-scrubbing');
      const len = this.length();
      if (commit && len) {
        const t = Math.min(ratio * len, len - 0.1);
        this.pb.seek(t);
        this.renderTime(t);
      } else this.renderTime();
      this.showControls();
    };
    bar.addEventListener('pointerup', (e) => finish(e, true), sig);
    bar.addEventListener('pointercancel', (e) => finish(e, false), sig);
    bar.addEventListener('keydown', (e) => {
      const len = this.length();
      if (!len || this.gated) return;
      const now = this.pb.currentTime;
      let t = null;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') t = now - 1;
      else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') t = now + 1;
      else if (e.key === 'PageDown') t = now - len / 10;
      else if (e.key === 'PageUp') t = now + len / 10;
      else if (e.key === 'Home') t = 0;
      else if (e.key === 'End') t = len - 0.1;
      if (t == null) return;
      e.preventDefault();
      e.stopPropagation();
      const target = L.seekTarget(t, 0, len - 0.1);
      this.pb.seek(target);
      this.renderTime(target);
      this.showControls();
    }, sig);
  }

  // ---------- page events ----------

  onState(st, meta) {
    if (this.destroyed) return;
    this.demo = st.demoEpisodeSeconds;
    const liked = !!((st.liked || {})[this.id]);
    if (liked !== this.liked) { this.liked = liked; this.updateLike(); }
    const ent = !!(st.entitlement && st.entitlement.planId);
    const since = st.entitlement ? String(st.entitlement.since || '') : '';
    const unlockedKey = JSON.stringify(((st.unlocked || {})[this.id]) || []);
    if (ent === this.entitled && since === this.since && unlockedKey === this.unlockedKey) return;
    this.entitled = ent;
    this.since = since;
    this.unlockedKey = unlockedKey;
    this.applyEntitled();
    this.syncLists(true);
    const lockedNow = this.isLocked(this.ep, st);
    if (this.gated && !lockedNow) { this.leaveGate(); this.showEpisode(this.ep, { trigger: 'unlock', first: true }); }
    else if (!this.gated && lockedNow) {
      // Relock after the current task: a reset that goes straight on to another episode ("Start as ad visitor") never shows this gate or its paywall.
      // After the panel's Reset the gate stands quietly: the fresh log starts empty, and "Unlock with MAX" opens the paywall.
      const quiet = !!(meta && meta.reset);
      clearTimeout(this.relockTimer);
      this.relockTimer = setTimeout(() => {
        if (this.destroyed || this.gated || !this.isLocked(this.ep)) return;
        this.enterGate({ trigger: 'relock', silent: quiet });
      }, 0);
    }
  }

  onInterval() {
    if (this.destroyed) return;
    if (!this.el.isConnected) {
      this.offTicks = (this.offTicks || 0) + 1;
      if (this.offTicks >= 2) this.destroy(); // a render that never mounted left us behind
      return;
    }
    this.offTicks = 0;
    if (this.playing && this.started && Date.now() - (this.lastSave || 0) >= SAVE_EVERY) this.saveProgress(this.pb.currentTime);
    if (this.playing && this.started && !this.preloaded && (this.pb.bufferedRatio() >= 0.98 || this.pb.currentTime >= 4)) { this.preloaded = true; this.preloadAfter(); }
  }

  onVisibility() {
    if (this.destroyed) return;
    if (document.visibilityState === 'hidden') {
      this.saveNow();
      if (this.playing) { this.resumeOnShow = true; this.pb.pause(); }
    } else if (this.resumeOnShow) {
      this.resumeOnShow = false;
      if (!this.gated && !this.completed) this.pb.play({ wantSound: !this.pb.muted });
    }
  }

  onResize() {
    const r = this.r;
    if (r.hdr && r.hdr.isConnected) {
      this.el.style.setProperty('--pl-hdr', `${Math.round(r.hdr.getBoundingClientRect().height)}px`);
      const pos = getComputedStyle(r.hdr).position;
      this.el.classList.toggle('has-float-hdr', pos === 'fixed' || pos === 'absolute'); // a header over the page takes no room, so the layout makes it
    }
    if (this.mode === 'column' && r.info && r.box && r.box.isConnected) {
      // The info needs 200 px between the prototype pill's corner (152 px) and 40 px left of the column; with less it rides over the column's bottom.
      const box = r.box.getBoundingClientRect();
      const narrow = box.left - 40 - 152 < 200;
      if (narrow !== this.el.classList.contains('is-narrow')) {
        this.el.classList.toggle('is-narrow', narrow);
        if (narrow) r.box.append(r.info); else r.main.prepend(r.info);
      }
    }
    if (this.desktop) this.alignHeader();
    // Bring the current episode to the start of the strip once it can scroll (its styles may land after the first frame).
    if (r.strip && r.strip.isConnected && !this.stripPlaced && r.strip.scrollWidth > r.strip.clientWidth) {
      this.stripPlaced = true;
      r.strip.scrollToCurrent();
    }
  }

  /** Save the position now (the page is hiding or going away), unless the episode has not started, is at the gate, or ended. */
  /**
   * Desktop: line the header's logo and Sign in up with the player group (split: the video's left edge to the panel's right edge;
   * column: the info's left edge, or the video's when the info sits inside it, to the arrows and rail). player.css reads the two insets.
   */
  alignHeader() {
    const r = this.r;
    if (!r.hdr || !r.hdr.isConnected || !r.box || !r.box.isConnected) return;
    const right = this.mode === 'split' ? r.panel : (r.root.querySelector('.pl-side') || r.box);
    const left = this.mode === 'column' && r.info && r.main.contains(r.info) && !r.box.contains(r.info) ? r.info : r.box;
    const w = document.documentElement.clientWidth;
    const l = Math.max(16, Math.round(left.getBoundingClientRect().left));
    const rr = Math.max(16, Math.round(w - right.getBoundingClientRect().right));
    this.el.style.setProperty('--pl-group-l', `${l}px`);
    this.el.style.setProperty('--pl-group-r', `${rr}px`);
  }

  saveNow() {
    if (this.destroyed || !this.pb || !this.started || this.gated || this.completed) return;
    this.saveProgress(this.pb.currentTime);
  }

  saveProgress(pos, { watched = false } = {}) {
    const id = this.id;
    const ep = this.ep;
    this.lastSave = Date.now();
    try {
      this.ctx.state.update((s) => {
        const patch = { progress: L.withProgress(s.progress, id, ep, pos, Date.now()) };
        if (watched) patch.watched = L.withWatched(s.watched, id, ep);
        return patch;
      });
    } catch (e) { console.warn('[player] progress not saved:', e); }
  }
}
