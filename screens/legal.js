// Legal and help placeholders (/legal/terms, /legal/privacy, /legal/refund, /legal/contact): the site header and footer, tabs named as the footer names them, the title, a line saying the Drama text is being written, and the facts still to be set (company, US address, support, and how to cancel).
import { h, ensureStyle } from '../core/ui.js';
import { chromeParts } from './handoff/chrome.js';
import { legalDoc, legalTab, legalFacts, LEGAL_ORDER } from './handoff/logic.js';

export default {
  pattern: '/legal/:doc',
  async render(ctx) {
    ensureStyle('styles/screens/legal.css');
    const doc = legalDoc(ctx.params.doc);
    if (!doc) {
      ctx.navigate('/legal/terms', { replace: true });
      return h('div');
    }
    const { header, footer } = await chromeParts(ctx, {});
    document.title = `${doc.title} | Drama`;
    const facts = legalFacts(doc.id);
    return h('div', { class: 'legal' },
      header,
      h('main', { class: 'legal__main container', id: 'main' },
        h('nav', { class: 'legal__tabs', 'aria-label': 'Legal and help pages' },
          LEGAL_ORDER.map((id) => {
            const current = id === doc.id;
            return h('a', { class: ['legal__tab', current && 'is-current'], href: `#/legal/${id}`, 'aria-current': current ? 'page' : null }, legalTab(id));
          })),
        h('article', { class: 'legal__doc' },
          h('h1', { class: 't-title-1 legal__title' }, doc.title),
          h('div', { class: 'legal__body t-body t-prose' },
            h('p', null, doc.lead),
            doc.id === 'contact' ? null : h('p', null, 'This page will hold the full text.')),
          facts.length ? h('dl', { class: 'legal__facts' },
            facts.map((f) => h('div', { class: 'legal__fact' },
              h('dt', null, f.k),
              h('dd', null, f.href ? h('a', { class: 'link legal__link', href: '#' + f.href }, f.v) : f.v)))) : null)),
      footer);
  },
  unmount() {
    document.title = 'Drama';
  },
};
