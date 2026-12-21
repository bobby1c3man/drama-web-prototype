// The /welcome page: the post-purchase welcome (MAX is active, Keep watching, Get the app, the access-link line, and the desktop QR) as a page for the flow page and for visitors who paid without a series; a visitor without MAX is sent to the episode instead.
import { h, isDesktop } from '../core/ui.js';
import { styleReady } from './paywall-sheet.js';
import { pageHeader } from './checkout.js';
import { welcomeContent, welcomeFallback } from './welcome-sheet.js';

const CSS = 'styles/screens/welcome.css';

/** The series and episode to show: ?series=&ep= when valid, else the latest progress, else none. */
function pick(ctx) {
  const data = ctx.data;
  const q = ctx.query || {};
  if (q.series && data && typeof data.series === 'function' && data.series(q.series)) {
    return { seriesId: q.series, ep: Number(q.ep) || null };
  }
  const latest = data && typeof data.inProgress === 'function' ? data.inProgress()[0] : null;
  return latest ? { seriesId: latest.series.id, ep: Number(latest.ep) || null } : { seriesId: null, ep: null };
}

export default {
  pattern: '/welcome',

  async render(ctx) {
    // No purchase, no "MAX is active": a pasted address goes to its episode, where the gate and the paywall are.
    const away = welcomeFallback(ctx.state.get(), ctx.query, ctx.data);
    if (away) { ctx.navigate(away, { replace: true }); return h('div'); }
    await styleReady(CSS);
    const { seriesId, ep } = pick(ctx);
    const header = await pageHeader(ctx, {});
    let footer = null;
    try {
      const m = await import('./chrome.js');
      if (m && typeof m.footer === 'function') footer = m.footer(ctx);
    } catch { /* footer is optional */ }
    const content = welcomeContent(ctx, {
      seriesId, ep, mode: 'page',
      onKeepWatching: () => ctx.navigate(seriesId ? `/watch/${seriesId}/${ep || 1}` : '/'),
    });
    return h('div', { class: 'welcome-page' }, header, h('main', { class: 'welcome-page__main', id: 'main' }, content), footer);
  },

  mount(el, ctx) {
    if (!isDesktop() || !el.querySelector('.wl-qr') || welcomeFallback(ctx.state.get(), ctx.query, ctx.data)) return;
    const { seriesId, ep } = pick(ctx);
    ctx.track('qr_view', { placement: 'welcome_page', series: seriesId, ep });
  },
};
