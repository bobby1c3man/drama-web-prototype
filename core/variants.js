// The four design variants (velvet, premiere, midnight, marquee) with their default layouts, and resolveLayout, which builds ctx.layout from a variant, the panel overrides (phone player, desktop player, lock mark, app option at the lock, app prompts, and motion), and the window width.

export const WIDE_FROM = 768;
export const DEFAULT_VARIANT = 'velvet';

// Defaults per PLAN.md 7.15. home is per width band (narrow under 768 px, wide from 768 px).
export const VARIANTS = [
  { id: 'velvet', label: 'Velvet', blurb: 'App-faithful', stylesheet: 'themes/velvet.css', home: { narrow: 'rows', wide: 'rows' }, phonePlayer: 'immersive', deskPlayer: 'split' },
  { id: 'premiere', label: 'Premiere', blurb: 'Spectacle: glow and motion', stylesheet: 'themes/premiere.css', home: { narrow: 'rows', wide: 'rows' }, phonePlayer: 'immersive', deskPlayer: 'column' },
  { id: 'midnight', label: 'Midnight', blurb: 'Editorial poster wall', stylesheet: 'themes/midnight.css', home: { narrow: 'feed', wide: 'wall' }, phonePlayer: 'page', deskPlayer: 'split' },
  { id: 'marquee', label: 'Marquee', blurb: 'Billboard-first', stylesheet: 'themes/marquee.css', home: { narrow: 'billboard', wide: 'billboard' }, phonePlayer: 'immersive', deskPlayer: 'column' },
];

// What the prototype panel may override, and the allowed values (null phonePlayer or deskPlayer = the look's default).
export const OVERRIDE_CHOICES = {
  phonePlayer: [null, 'immersive', 'page'],
  lockMark: ['max', 'padlock'],
  appAtLock: [false, true],
  deskPlayer: [null, 'split', 'column'],
  appPromo: [true, false], // app download prompts before purchase: the QR card, the header QR, and the phone bar
  motion: ['full', 'calm'],
};
export const DEFAULT_OVERRIDES = Object.freeze({ phonePlayer: null, lockMark: 'padlock', appAtLock: false, appPromo: true, motion: 'full' });
// Added after the first three: a saved state or a flow link may lack it, and absent means the look default, as null does.
const OPTIONAL_OVERRIDES = ['deskPlayer'];

for (const v of VARIANTS) {
  // Old callers: homeLayout and homeLayouts read the same table.
  Object.defineProperty(v, 'homeLayouts', { enumerable: false, value: v.home });
  Object.defineProperty(v, 'homeLayout', {
    enumerable: false,
    get() { return layoutFor(v.id, globalThis.innerWidth || 1440); },
  });
}

export function getVariant(id) {
  return VARIANTS.find((v) => v.id === id) || VARIANTS.find((v) => v.id === DEFAULT_VARIANT);
}

export function isVariant(id) {
  return VARIANTS.some((v) => v.id === id);
}

/** True when value is an allowed value for the override key. */
export function isOverrideValue(key, value) {
  return Object.prototype.hasOwnProperty.call(OVERRIDE_CHOICES, key) && OVERRIDE_CHOICES[key].includes(value);
}

/**
 * A full, valid overrides object from a partial or stale one (unknown keys and values fall back to the defaults).
 * deskPlayer is kept only when given with an allowed value; absent and null both mean the look's default.
 */
export function normalizeOverrides(o) {
  const out = { ...DEFAULT_OVERRIDES };
  if (o && typeof o === 'object') {
    for (const k of Object.keys(out)) if (isOverrideValue(k, o[k])) out[k] = o[k];
    for (const k of OPTIONAL_OVERRIDES) if (k in o && isOverrideValue(k, o[k])) out[k] = o[k];
  }
  return out;
}

/** The home layout for a variant at a viewport width (kept for old callers). */
export function layoutFor(id, width) {
  const v = getVariant(id);
  return width >= WIDE_FROM ? v.home.wide : v.home.narrow;
}

/** ctx.layout: {home, phonePlayer, deskPlayer, lockMark, appAtLock, appPromo, motion} for a variant, a width, and the panel overrides. */
export function resolveLayout(id, width, overrides) {
  const v = getVariant(id);
  const o = normalizeOverrides(overrides);
  return {
    home: layoutFor(v.id, width),
    phonePlayer: o.phonePlayer || v.phonePlayer,
    deskPlayer: o.deskPlayer || v.deskPlayer,
    lockMark: o.lockMark,
    appAtLock: o.appAtLock,
    appPromo: o.appPromo,
    motion: o.motion,
  };
}

/** A string that changes only when what the screens lay out by changes: the variant, an override, or the 768 px band. */
export function layoutKey(state, width) {
  const st = state || {};
  const o = normalizeOverrides(st.overrides);
  return JSON.stringify([getVariant(st.variant).id, width >= WIDE_FROM ? 'wide' : 'narrow', { ...o, deskPlayer: o.deskPlayer || null }]);
}
