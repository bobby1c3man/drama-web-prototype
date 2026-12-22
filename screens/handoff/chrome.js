// Loads the shared site header and footer from screens/chrome.js, with a minimal stand-in when that module is missing or incomplete, so sign-in and legal pages never crash.
import { h } from '../../core/ui.js';

function fallbackHeader(ctx) {
  const st = ctx.state.get();
  const member = !!(st.entitlement && st.entitlement.planId);
  return h('header', { class: 'hf-header' },
    h('a', { class: 'hf-header__logo', href: '#/', 'aria-label': 'Drama, home' },
      h('img', { src: 'assets/brand/logo.svg', alt: '', width: '96', height: '34' })),
    member
      ? h('span', { class: 'hf-header__status' }, h('span', { class: 'badge-max' }, 'MAX'), h('span', null, 'Active'))
      : h('a', { class: 'btn btn--text btn--m', href: '#/signin' }, 'Sign in'));
}

function fallbackFooter() {
  return h('footer', { class: 'hf-footer' },
    h('nav', { class: 'hf-footer__links', 'aria-label': 'Legal' },
      h('a', { class: 'link', href: '#/legal/terms' }, 'Terms of Service'),
      h('a', { class: 'link', href: '#/legal/privacy' }, 'Privacy Policy'),
      h('a', { class: 'link', href: '#/legal/refund' }, 'Refund Policy')),
    h('div', { class: 'hf-footer__stores' },
      h('img', { src: 'assets/brand/app-store-black.png', alt: 'Download on the App Store', width: '122', height: '42' }),
      h('img', { src: 'assets/brand/google-play-black.png', alt: 'Get it on Google Play', width: '137', height: '42' })),
    h('p', { class: 't-footnote hf-footer__name' }, 'Drama'));
}

const FALLBACK_CSS = `
.hf-header { display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); min-height: 64px; padding: var(--safe-top) var(--gutter) 0; border-bottom: 1px solid var(--hairline); }
.hf-header__logo { display: inline-flex; align-items: center; min-height: var(--tap); }
.hf-header__logo img { width: 96px; height: auto; }
.hf-header__status { display: inline-flex; align-items: center; gap: var(--space-2); font-size: var(--fs-footnote); color: var(--text-2); }
.hf-footer { display: grid; gap: var(--space-3); padding: var(--space-5) var(--gutter) calc(var(--space-7) + var(--safe-bottom)); border-top: 1px solid var(--hairline); }
.hf-footer__links { display: flex; flex-wrap: wrap; gap: var(--space-4); }
.hf-footer__links a { display: inline-flex; align-items: center; min-height: var(--tap); }
.hf-footer__stores { display: flex; flex-wrap: wrap; gap: var(--space-2); }
.hf-footer__name { color: var(--text-3); }
`;

function injectFallbackCss() {
  if (typeof document === 'undefined' || document.getElementById('hf-fallback-css')) return;
  const style = document.createElement('style');
  style.id = 'hf-fallback-css';
  style.textContent = FALLBACK_CSS;
  document.head.append(style);
}

const FALLBACK = {
  header: (ctx, o) => { injectFallbackCss(); return fallbackHeader(ctx, o); },
  footer: (ctx) => { injectFallbackCss(); return fallbackFooter(ctx); },
  fallback: true,
};
let loading = null;

/** Resolve to {header(ctx, opts), footer(ctx)}: the shared chrome when it loads, the stand-in otherwise. */
export function loadChrome() {
  if (!loading) {
    loading = import('../chrome.js')
      .then((m) => (m && typeof m.header === 'function' && typeof m.footer === 'function' ? m : FALLBACK))
      .catch(() => FALLBACK);
  }
  return loading;
}

/** Build header and footer elements, falling back per call if the shared one throws. */
export async function chromeParts(ctx, headerOpts = {}) {
  const c = await loadChrome();
  let header;
  let footer;
  try { header = c.header(ctx, headerOpts); } catch (e) { console.warn('[handoff] chrome header failed, using the stand-in:', e.message); header = FALLBACK.header(ctx); }
  try { footer = c.footer(ctx); } catch (e) { console.warn('[handoff] chrome footer failed, using the stand-in:', e.message); footer = FALLBACK.footer(ctx); }
  return { header, footer, shared: !c.fallback };
}
