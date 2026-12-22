// The site's company, legal, and support pages (/legal/:doc): Terms of Service, Privacy, Cookie, and Refund Policy (each says its Drama text is being written, with the facts still to be set), and About, Pricing, FAQ, How to cancel, and Contact support, between the shared header and footer.
import { h, ensureStyle } from '../core/ui.js';
import { chromeParts } from './handoff/chrome.js';
import { legalDoc, legalFacts, illustrationSrc, isMember, ACCOUNT_PATH } from './handoff/logic.js';
import { faqItems, faqList, freeEpisodes, planCards, pricingOf } from './home/marketing.js';
import { paywallTerms, coinsLine } from './pricing-math.js';

const TITLES = {
  about: 'About', pricing: 'Pricing', faq: 'FAQ', 'how-to-cancel': 'How to cancel', contact: 'Contact support',
  terms: 'Terms of Service', privacy: 'Privacy Policy', cookies: 'Cookie Policy', refund: 'Refund Policy',
};
const GROUPS = [['terms', 'privacy', 'cookies', 'refund'], ['how-to-cancel', 'contact', 'faq', 'pricing', 'about']];

/** The page's name, the same as its footer link, or null when there is no such page. */
export function pageTitle(id) {
  return Object.prototype.hasOwnProperty.call(TITLES, id) ? TITLES[id] : null;
}

const link = (text, path) => h('a', { class: 'link help-link', href: '#' + path }, text);
const button = (text, path, kind = 'primary') => h('a', { class: `btn btn--${kind} btn--l help-btn`, href: '#' + path }, text);
const lead = (text) => h('p', { class: 'help-lead' }, text);
const art = (name) => h('img', {
  class: 'help-art', src: illustrationSrc(name, typeof document !== 'undefined' ? document.documentElement.dataset.variant : null),
  alt: '', width: 160, height: 160, decoding: 'async',
});
const facts = (rows) => h('dl', { class: 'legal__facts' }, rows.map((f) => h('div', { class: 'legal__fact' },
  h('dt', null, f.k), h('dd', null, f.href ? h('a', { class: 'link legal__link', href: '#' + f.href }, f.v) : f.v))));

/* ---------- Pages with their own content: each returns the nodes under the title ---------- */

const PAGES = {
  about: () => [
    h('div', { class: 'help-about' },
      h('p', null, 'Drama is a home for short series, told in vertical episodes made for the phone in your hand.'),
      h('p', null, 'You can watch here on the web or in the Drama app, with one account for both.'),
      h('p', null, 'The first episodes of every series are free, and MAX opens the rest.')),
    h('p', { class: 'help-actions' }, button('Browse the series', '/')),
    facts([{ k: 'Company', v: 'To be set' }, { k: 'US address', v: 'To be set' }, { k: 'Support', v: 'Contact support', href: '/legal/contact' }]),
  ],

  pricing: (ctx) => {
    const n = freeEpisodes(ctx.data);
    const pricing = pricingOf(ctx.data);
    return [
      lead(n ? `Episodes 1 to ${n.free} of every series are free. MAX opens every episode from ${n.first} on, in every series.` : 'The first episodes of every series are free. MAX opens the rest, in every series.'),
      planCards(ctx, { cls: 'mk-plans__cards help-plans' }),
      h('section', { class: 'help-block' },
        h('h2', { class: 'help-h2' }, 'How renewal works'),
        h('p', null, paywallTerms(pricing)),
        h('p', null, 'You can cancel online from your account. ', link('How to cancel', '/legal/how-to-cancel'))),
      h('section', { class: 'help-block help-coins' },
        h('img', { src: illustrationSrc('coins', document.documentElement.dataset.variant), alt: '', width: 72, height: 72, decoding: 'async' }),
        h('div', null,
          h('h2', { class: 'help-h2' }, 'Coins'),
          h('p', null, `Unlock single episodes instead of a plan. ${coinsLine(pricing)}.`))),
    ];
  },

  faq: (ctx) => [
    faqList(faqItems(ctx.data), { open: ['free'], cls: 'mk-faq__list help-faq' }),
    h('p', { class: 'help-actions' }, button('Contact support', '/legal/contact', 'tertiary')),
  ],

  'how-to-cancel': (ctx) => {
    const member = isMember(ctx.state.get());
    const step = (title, line) => h('li', { class: 'help-step' }, h('div', null, h('h2', { class: 'help-step__title' }, title), h('p', null, line)));
    return [
      lead('Cancel MAX online whenever you like. It takes four short steps.'),
      h('p', { class: 'help-actions' }, button(member ? 'Go to your account' : 'Sign in to your account', ACCOUNT_PATH)),
      h('ol', { class: 'help-steps' },
        step('Sign in', member ? 'You are signed in on this device, so skip to the next step.' : 'Enter the email you paid with, then open the link we email you. There is no password.'),
        step('Open your account', 'It shows your plan, its price, and its renewal.'),
        step('Choose "Cancel MAX"', 'It is the last button on the page.'),
        step('Confirm', 'Choose "Cancel MAX" once more. The page then says "MAX is cancelled".')),
      h('section', { class: 'help-block' },
        h('h2', { class: 'help-h2' }, 'What happens next'),
        h('ul', { class: 'help-list' },
          h('li', null, 'MAX stops renewing, and you are not charged again.'),
          h('li', null, 'The free episodes of every series stay open to you.'),
          h('li', null, 'The day your MAX access ends: to be set in the Terms.')),
        h('p', null, 'Bought MAX inside the app? Cancel it in the subscription settings of the store you used.')),
      h('p', null, 'Something not working? ', link('Contact support', '/legal/contact')),
    ];
  },

  contact: () => {
    const topic = (name, title, line, ...links) => h('li', { class: 'help-topic' },
      h('img', { src: illustrationSrc(name, document.documentElement.dataset.variant), alt: '', width: 72, height: 72, decoding: 'async' }),
      h('h2', { class: 'help-topic__title' }, title), h('p', null, line), h('p', { class: 'help-topic__links' }, links));
    return [
      lead('Most questions have an answer right here.'),
      h('ul', { class: 'help-topics' },
        topic('door', 'Cancel MAX', 'Sign in, open your account, and choose "Cancel MAX".', link('See the steps', '/legal/how-to-cancel')),
        topic('coins', 'Billing', 'Your account shows your plan, its price, and its renewal.', link('Manage subscription', ACCOUNT_PATH), link('Refund Policy', '/legal/refund')),
        topic('person', 'Access in the app', 'Sign in to the app with the email you paid with. No link in your inbox? Check spam, or ask for a new one.', link('Email me a sign-in link', '/signin'))),
      h('section', { class: 'help-block' },
        h('h2', { class: 'help-h2' }, 'Contact details'),
        h('p', null, 'Please include the email you paid with and your order number.'),
        facts([{ k: 'Support email', v: 'To be set' }, { k: 'Support phone', v: 'To be set' }, { k: 'Company', v: 'To be set' }, { k: 'US address', v: 'To be set' }])),
    ];
  },
};
const ART = { about: 'logo-d', 'how-to-cancel': 'door', contact: 'envelope' };

/** A legal text that is still being written: what it will be, and the facts still to be set. */
function draftDoc(id) {
  const doc = legalDoc(id);
  const rows = legalFacts(id === 'cookies' ? 'terms' : id).map((f) => (f.k === 'How to cancel' ? { k: f.k, v: 'See the steps', href: '/legal/how-to-cancel' } : f));
  return [
    h('div', { class: 'legal__body t-body t-prose' },
      h('p', null, doc && id !== 'terms' ? doc.lead : `The Drama ${TITLES[id]} text is being written.`),
      h('p', null, 'This page will hold the full text.')),
    facts(rows),
  ];
}

export default {
  pattern: '/legal/:doc',
  async render(ctx) {
    ensureStyle('styles/screens/legal.css');
    ensureStyle('styles/screens/marketing.css');
    ensureStyle('styles/screens/help.css');
    const id = ctx.params.doc;
    const title = pageTitle(id);
    if (!title) {
      ctx.navigate('/legal/terms', { replace: true });
      return h('div');
    }
    const { header, footer } = await chromeParts(ctx, {});
    document.title = `${title} | Drama`;
    const group = GROUPS.find((g) => g.includes(id));
    return h('div', { class: ['legal', PAGES[id] && 'legal--help'], dataset: { doc: id } },
      header,
      h('main', { class: 'legal__main container', id: 'main' },
        h('nav', { class: 'legal__tabs', 'aria-label': group === GROUPS[0] ? 'Legal pages' : 'Help pages' },
          group.map((x) => h('a', { class: ['legal__tab', x === id && 'is-current'], href: `#/legal/${x}`, 'aria-current': x === id ? 'page' : null }, TITLES[x]))),
        h('article', { class: 'legal__doc' },
          ART[id] ? art(ART[id]) : null,
          h('h1', { class: ['t-title-1 legal__title', PAGES[id] && 'help-title'] }, title),
          PAGES[id] ? PAGES[id](ctx) : draftDoc(id))),
      footer);
  },
  unmount() {
    document.title = 'Drama';
  },
};
