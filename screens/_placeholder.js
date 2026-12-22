// Stand-in screens: the reload message shown when a screen module or the data still fails after its retries (never a blank page), and the older "Screen in progress" placeholder.
import { h } from '../core/ui.js';

/** The short "did not load" message with a Reload button, styled by index.html's inline .boot-fail rules so it works without other CSS. */
export function failureView(detail) {
  // The page starts over by itself first (index.html startAgain, once); the message is for when that did not help.
  if (typeof globalThis.startAgain === 'function' && globalThis.startAgain()) return h('main', { class: 'boot-fail', 'aria-busy': 'true', 'aria-label': 'Loading' });
  const box = h('main', { class: 'boot-fail', role: 'alert' },
    h('h1', { tabindex: '-1' }, 'This page did not load'),
    h('p', {}, 'The connection may have dropped. Reload to try again.'),
    h('button', { type: 'button', class: 'boot-reload', onclick: () => location.reload() }, 'Reload'));
  if (detail) box.dataset.error = String(detail);
  return box;
}

/** A screen whose module did not load after its retries: shows failureView. failed: true tells lazyScreen not to keep it, so the next visit tries again. */
export function loadFailed(name, pattern, error) {
  return {
    pattern,
    failed: true,
    render() { return failureView(`${name}: ${error}`); },
  };
}

/** Build a placeholder screen for a route whose module is not there yet. */
export function placeholder(name, pattern, error) {
  return {
    pattern,
    render(ctx) {
      return h('main', { class: 'placeholder', style: { padding: '96px 24px', maxWidth: '560px', margin: '0 auto' } },
        h('p', { class: 't-caption-1', style: { color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '.08em' } }, 'Screen in progress'),
        h('h1', { class: 't-title-1', style: { margin: '8px 0 16px' } }, name),
        h('p', { class: 't-body', style: { color: 'var(--text-2)' } }, `Route ${ctx.path}. This screen is still being built.`),
        error ? h('p', { class: 't-footnote', style: { color: 'var(--text-3)', marginTop: '16px' } }, String(error)) : null,
        h('div', { style: { marginTop: '32px', display: 'flex', gap: '16px', flexWrap: 'wrap' } },
          h('a', { class: 'btn btn--secondary btn--m', href: '#/' }, 'Home'),
          h('a', { class: 'btn btn--primary btn--m', href: '#/watch/kiss-me-never/1' }, 'Watch episode 1')));
    },
  };
}

export default placeholder('Placeholder', '/placeholder');
