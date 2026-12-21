// DOM parts the four player layouts share: glass buttons, the right rail (with the Figma's filled heart and slashed mute glyph), the scrubber with its times, the Sound off, Upgrade MAX, and 2X pills, the center play button with its loading spinner, the lock gate, the end card, the app banner, and the floating QR card.
import { h, icon } from '../../core/ui.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** A small inline SVG from path data (for glyphs the sprite does not have). */
export function glyph(paths, { viewBox = '0 0 24 24', className = 'icon', fill = 'currentColor', stroke = null } = {}) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', viewBox);
  svg.setAttribute('class', className);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  for (const d of paths) {
    const p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', d);
    if (stroke) {
      p.setAttribute('fill', 'none');
      p.setAttribute('stroke', stroke);
      p.setAttribute('stroke-width', '2');
      p.setAttribute('stroke-linecap', 'round');
      p.setAttribute('stroke-linejoin', 'round');
    } else p.setAttribute('fill', fill);
    svg.append(p);
  }
  return svg;
}

let maskSeq = 0;
/** The Figma's rail mute glyph: the speaker with its sound waves, crossed by a slash that cuts a gap through them. */
export function railMuteGlyph() {
  const id = `pl-mute-mask-${++maskSeq}`;
  const el = (tag, attrs) => { const n = document.createElementNS(SVG_NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); return n; };
  const svg = el('svg', { viewBox: '0 0 24 24', class: 'icon', 'aria-hidden': 'true', focusable: 'false' });
  const mask = el('mask', { id, maskUnits: 'userSpaceOnUse', x: '0', y: '0', width: '24', height: '24' });
  mask.append(el('rect', { x: '0', y: '0', width: '24', height: '24', fill: '#fff' }), el('path', { d: 'M3.2 3.2l17.6 17.6', stroke: '#000', 'stroke-width': '5', 'stroke-linecap': 'round' }));
  const g = el('g', { mask: `url(#${id})` });
  g.append(
    el('path', { d: 'M2.5 9.6c0-.6.4-1 1-1h3.1l4.2-3.7c.6-.5 1.5-.1 1.5.7v12.8c0 .8-.9 1.2-1.5.7l-4.2-3.7H3.5c-.6 0-1-.4-1-1z', fill: 'currentColor' }),
    el('path', { d: 'M15.4 9a4.2 4.2 0 0 1 0 6M18.4 6.2a8 8 0 0 1 0 11.6', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round' }));
  svg.append(el('defs', {}), g, el('path', { d: 'M3.2 3.2l17.6 17.6', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round' }));
  svg.firstChild.append(mask);
  return svg;
}

export const bookmarkGlyph = () => glyph(['M7 3.5h10a1.5 1.5 0 0 1 1.5 1.5v15.2a.6.6 0 0 1-.95.5L12 17l-5.55 3.7a.6.6 0 0 1-.95-.5V5A1.5 1.5 0 0 1 7 3.5z'], { stroke: 'currentColor' });
export const upGlyph = () => glyph(['M6 14.5l6-6 6 6'], { stroke: 'currentColor' });
export const downGlyph = () => glyph(['M6 9.5l6 6 6-6'], { stroke: 'currentColor' });

/** A 44 px button holding a 38 px glass circle (the Figma's top buttons). */
export function glassButton({ label, name, onClick, className = '', href = null }) {
  const inner = h('span', { class: 'pl-glass' }, icon(name));
  const attrs = { class: ['pl-gbtn', className], 'aria-label': label };
  if (href) return h('a', { ...attrs, href, onclick: onClick || null }, inner);
  return h('button', { ...attrs, type: 'button', onclick: onClick }, inner);
}

/** The right rail: like with its count, mute, episodes, and more. */
export function rail({ onLike, onMute, onEpisodes, onMore }) {
  const likeIcon = h('span', { class: 'pl-rail__icon' }, icon('heart-fill')); // the Figma's rail heart is filled: white, red when liked
  const likeCount = h('span', { class: 'pl-rail__count t-num' }, '');
  const like = h('button', { class: 'pl-rail__btn pl-rail__like', type: 'button', 'aria-pressed': 'false', onclick: onLike }, likeIcon, likeCount);
  const muteIcon = h('span', { class: 'pl-rail__icon' }, railMuteGlyph());
  const mute = h('button', { class: 'pl-rail__btn pl-rail__mute', type: 'button', 'aria-label': 'Turn sound on', onclick: onMute }, muteIcon);
  const eps = h('button', { class: 'pl-rail__btn pl-rail__eps', type: 'button', 'aria-label': 'Episodes', 'aria-haspopup': 'dialog', onclick: onEpisodes }, h('span', { class: 'pl-rail__icon' }, icon('episodes')));
  const more = h('button', { class: 'pl-rail__btn pl-rail__more', type: 'button', 'aria-label': 'More: playback speed and about this series', 'aria-haspopup': 'dialog', onclick: onMore }, h('span', { class: 'pl-rail__icon' }, icon('more')));
  const el = h('div', { class: 'pl-rail' }, like, mute, eps, more);
  return { el, like, likeIcon, likeCount, mute, muteIcon, eps, more };
}

/** The scrubber row: elapsed time, a bar with a draggable thumb (role slider), and the length. */
export function scrubber() {
  const cur = h('span', { class: 'pl-time pl-time--cur t-num', 'aria-hidden': 'true' }, '00:00');
  const dur = h('span', { class: 'pl-time pl-time--dur t-num', 'aria-hidden': 'true' }, '00:00');
  const buf = h('span', { class: 'pl-bar__buf' });
  const played = h('span', { class: 'pl-bar__played' });
  const thumb = h('span', { class: 'pl-bar__thumb' });
  const bar = h('div', {
    class: 'pl-bar', role: 'slider', tabindex: '0', 'aria-label': 'Position in the episode',
    'aria-valuemin': '0', 'aria-valuemax': '0', 'aria-valuenow': '0', 'aria-valuetext': '0 seconds',
  }, h('span', { class: 'pl-bar__track' }, buf, played), thumb);
  const el = h('div', { class: 'pl-scrub' }, cur, bar, dur);
  return { el, cur, dur, bar, buf, played, thumb };
}

/** "Sound off": the unmute prompt shown while the episode plays muted. */
export function soundPill(onClick) {
  return h('button', { class: 'pl-sound', type: 'button', 'aria-label': 'Sound off, turn sound on', onclick: onClick },
    h('span', { class: 'pl-sound__in' }, icon('mute'), h('span', null, 'Sound off')));
}

/** The Figma's "Upgrade" pill with the gold MAX badge. */
export function upgradePill(onClick) {
  return h('button', { class: 'pl-upgrade', type: 'button', onclick: onClick },
    h('span', { class: 'pl-upgrade__in' }, h('span', { class: 'pl-upgrade__label' }, 'Upgrade'), h('span', { class: 'pl-upgrade__max' }, 'MAX')));
}

/** The 2X pill shown while the video is held down. */
export function twoXPill() {
  return h('div', { class: 'pl-2x', 'aria-hidden': 'true' }, icon('speed'), h('span', null, '2X Faster'));
}

/** The centered glass play and pause button (also the loading spinner while a clip loads). keyboard: false leaves it out of the Tab order where another play button exists. */
export function centerButton(onClick, { keyboard = true } = {}) {
  const ic = h('span', { class: 'pl-center__in' }, icon('play'));
  const el = h('button', { class: 'pl-center', type: 'button', 'aria-label': 'Play', tabindex: keyboard ? null : '-1', onclick: onClick }, ic, h('span', { class: 'pl-center__spin', 'aria-hidden': 'true' }));
  return { el, ic };
}

let gateSeq = 0;
/**
 * The lock gate inside the video frame: the blurred still, a glass illustration, the line, and the actions. The art has no src
 * until the gate first shows (artSrc), so the ad entry does not download it; the unlock button is described by the title and line.
 */
export function lockGate({ tone = 'red', onUnlock, appHref = null, onApp = null }) {
  const uid = `pl-gate-${++gateSeq}`;
  const bg = h('img', { class: 'pl-gate__bg', alt: '', decoding: 'async' });
  const title = h('h2', { class: 'pl-gate__title', id: `${uid}-t`, tabindex: '-1' }, '');
  const sub = h('p', { class: 'pl-gate__sub', id: `${uid}-s` }, 'MAX unlocks every episode of every series.');
  const unlock = h('button', { class: 'btn btn--primary btn--l pl-gate__unlock', type: 'button', 'aria-describedby': `${uid}-t ${uid}-s`, onclick: onUnlock }, 'Unlock with MAX');
  const app = appHref ? h('a', { class: 'btn btn--tertiary btn--l pl-gate__app', href: appHref, onclick: onApp }, icon('phone'), 'Watch in the app') : null;
  const art = h('img', { class: 'pl-gate__art', alt: '', width: '160', height: '160', decoding: 'async' });
  const el = h('div', { class: 'pl-gate', hidden: true },
    bg,
    h('div', { class: 'pl-gate__shade' }),
    h('div', { class: 'pl-gate__body' },
      art,
      title,
      sub,
      h('div', { class: 'pl-gate__actions' }, unlock, app)));
  return { el, bg, art, artSrc: `assets/illustrations/star-${tone}.webp`, title, sub, unlock, app };
}

/** The card after the last episode. */
export function endCard(seriesHref) {
  return h('div', { class: 'pl-end', hidden: true },
    h('div', { class: 'pl-end__body' },
      h('p', { class: 'pl-end__title' }, 'That was the last episode'),
      h('a', { class: 'btn btn--secondary btn--m', href: seriesHref }, 'Back to the series')));
}

/** After purchase on phones: "Continue watching in the app", dismissible. */
export function appBanner({ onOpen, onClose, href = '#/app?from=banner' }) {
  const main = h('a', { class: 'pl-banner__main', href, onclick: onOpen },
      h('span', { class: 'pl-banner__mark', 'aria-hidden': 'true' }, h('img', { src: 'assets/brand/logo-mark.svg', alt: '', width: '28', height: '24' })),
      h('span', { class: 'pl-banner__text' }, 'Continue watching in the app'),
      h('span', { class: 'pl-banner__open', 'aria-hidden': 'true' }, 'Open'));
  const el = h('div', { class: 'pl-banner', role: 'region', 'aria-label': 'Get the app', hidden: true },
    main,
    h('button', { class: 'pl-banner__close', type: 'button', 'aria-label': 'Close the app banner', onclick: onClose }, h('span', { class: 'x-mark', 'aria-hidden': 'true' })));
  el.main = main;
  return el;
}

/** After purchase on desktop: a floating QR card bottom-right that folds into a small pill. */
export function qrCard({ onClose, onOpen }) {
  const card = h('aside', { class: 'pl-qr', 'aria-label': 'Get the app on your phone', hidden: true },
    h('button', { class: 'pl-qr__close', type: 'button', 'aria-label': 'Hide the QR code', onclick: onClose }, h('span', { class: 'x-mark', 'aria-hidden': 'true' })),
    h('div', { class: 'qr pl-qr__code' }, h('img', { src: 'assets/qr/app-link.svg', alt: 'QR code that opens the Drama app', width: '120', height: '120' })),
    h('p', { class: 'pl-qr__text' }, 'Scan to keep watching on your phone'));
  const pill = h('button', { class: 'pl-qr-pill', type: 'button', hidden: true, onclick: onOpen }, icon('qr'), h('span', null, 'Get the app'));
  return { card, pill };
}
