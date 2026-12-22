// The access email (/email) as the buyer sees it in a mail app: a phone mail view or a desktop reading pane, holding the resume card, "Open in the app", the QR, the manual steps, and the order block with its example order number.
import { h, icon, ensureStyle } from '../core/ui.js';
import { resumeTarget, planLines, subjectFor, isMember, DEMO_EMAIL, ACCOUNT_PATH, SUPPORT_PLACEHOLDER } from './handoff/logic.js';
import { EXAMPLE_ORDER_ID } from './welcome-sheet.js';

export default {
  pattern: '/email',
  render(ctx) {
    ensureStyle('styles/screens/email.css');
    const st = ctx.state.get();
    const { series: s, ep, total } = resumeTarget(ctx.data, st, ctx.query);
    const ent = st.entitlement && st.entitlement.planId ? st.entitlement : null;
    const planId = ent ? ent.planId : (ctx.query.plan || 'weekly');
    const plan = planLines(ctx.data, planId);
    const hasIntro = ctx.data.introPrice(plan.id) != null;
    const to = st.email || DEMO_EMAIL;
    const subject = subjectFor(s);
    const preheader = `Open the app, sign in with this email, and pick up at episode ${ep}.`;
    const seriesQ = s ? `&series=${encodeURIComponent(s.id)}&ep=${ep}` : '';
    const appPath = `/app?step=store&from=email${seriesQ}`;
    const webPath = s ? `/watch/${s.id}/${ep}` : '/';

    // Every link in the email reports email_link_open with its placement (the same props as the sign-in link), then opens its target.
    const go = (placement, path) => (e) => {
      e.preventDefault();
      ctx.track('email_link_open', { placement, series: s ? s.id : null, ep, member: isMember(ctx.state.get()) });
      ctx.navigate(path);
    };
    const link = (placement, path, attrs, ...children) => h('a', { href: '#' + path, onclick: go(placement, path), ...attrs }, ...children);

    const resume = s ? link('email_resume', appPath, { class: 'em-resume', 'aria-label': `Continue ${s.title}, episode ${ep}, in the app` },
      h('img', { class: 'em-resume__poster', src: s.poster, alt: '', width: '96', height: '151', loading: 'lazy' }),
      h('span', { class: 'em-resume__text' },
        h('span', { class: 'em-resume__title' }, s.title),
        h('span', { class: 'em-resume__ep t-num' }, `Episode ${ep} of ${total}`),
        h('span', { class: 'em-resume__bar', 'aria-hidden': 'true' }, h('span', { style: { width: `${Math.max(4, Math.round((ep / Math.max(1, total)) * 100))}%` } })),
        h('span', { class: 'em-resume__cta' }, `Continue episode ${ep}`, icon('chevron-right')))) : null;

    const body = h('div', { class: 'em-body' },
      h('img', { class: 'em-logo', src: 'assets/brand/logo.svg', alt: 'Drama', width: '112', height: '40' }),
      h('p', { class: 'em-status' }, h('span', { class: 'em-status__dot', 'aria-hidden': 'true' }), 'MAX active'),
      h('h2', { class: 'em-headline' }, 'Your series is waiting in the app.'),
      h('p', { class: 'em-lead' }, 'Open the app, sign in with this email, and pick up where you stopped.'),
      resume,
      link('email_button', appPath, { class: 'btn btn--primary btn--l btn--block em-cta' }, 'Open in the app'),
      h('div', { class: 'em-qr' },
        h('div', { class: 'qr em-qr__code' }, h('img', { src: 'assets/qr/email-link.svg', alt: 'QR code that opens the Drama app link', width: '160', height: '160' })),
        h('div', { class: 'em-qr__text' },
          h('p', { class: 'em-qr__title' }, 'On a computer? Scan this with your phone.'),
          h('p', { class: 'em-small' }, 'It opens the app, or the store when the app is not installed yet.'))),
      h('div', { class: 'em-stores' },
        link('email_badge_ios', `/app?step=store&store=ios&from=email${seriesQ}`, { class: 'em-store' },
          h('img', { src: 'assets/brand/app-store-black.png', alt: 'Download on the App Store', width: '122', height: '42' })),
        link('email_badge_android', `/app?step=store&store=android&from=email${seriesQ}`, { class: 'em-store' },
          h('img', { src: 'assets/brand/google-play-black.png', alt: 'Get it on Google Play', width: '137', height: '42' }))),
      h('section', { class: 'em-section', 'aria-labelledby': 'em-steps' },
        h('h3', { class: 'em-h3', id: 'em-steps' }, 'Or sign in yourself'),
        h('ol', { class: 'em-steps' },
          h('li', null, h('span', { class: 'em-steps__n', 'aria-hidden': 'true' }, '1'), h('span', null, 'Get the Drama app from the App Store or Google Play.')),
          h('li', null, h('span', { class: 'em-steps__n', 'aria-hidden': 'true' }, '2'), h('span', null, 'Open it and choose "Continue with email."')),
          h('li', null, h('span', { class: 'em-steps__n', 'aria-hidden': 'true' }, '3'), h('span', null, 'Enter ', h('strong', { class: 'em-strong' }, to), ' and the code we send you.'))),
        h('p', { class: 'em-small' }, 'Use this same email: another one will not find your MAX plan. Signed in with Apple? Add this email when the app asks.')),
      h('p', { class: 'em-web' }, 'Prefer the web? ', link('email_web', webPath, { class: 'link em-link' }, s ? `Keep watching episode ${ep} on drama.com` : 'Keep watching on drama.com')),
      h('section', { class: 'em-section em-order', 'aria-labelledby': 'em-order' },
        h('h3', { class: 'em-h3', id: 'em-order' }, 'Your order'),
        h('dl', { class: 'em-order__list' },
          h('div', null, h('dt', null, 'Order'), h('dd', { class: 'em-order__idline' }, h('span', { class: 'em-order__id t-num' }, EXAMPLE_ORDER_ID), h('span', { class: 'em-order__example' }, 'Example'))),
          h('div', null, h('dt', null, 'Plan'), h('dd', null, `MAX ${plan.label}`)),
          h('div', null, h('dt', null, 'Paid today'), h('dd', { class: 't-num' }, plan.today, hasIntro ? h('span', { class: 'em-order__note' }, `Introductory price for the first ${(ctx.data.plan(plan.id).intro || {}).period || 'week'}`) : null)),
          h('div', null, h('dt', null, 'Renewal'), h('dd', { class: 't-num' }, plan.renewal)),
          h('div', null, h('dt', null, 'Manage or cancel'), h('dd', null, link('email_manage', ACCOUNT_PATH, { class: 'link em-link' }, 'Your account on drama.com'))))),
      h('section', { class: 'em-section', 'aria-labelledby': 'em-help' },
        h('h3', { class: 'em-h3', id: 'em-help' }, 'Need help?'),
        h('p', { class: 'em-small' }, 'If something looks wrong, write to us first and we will fix it.'),
        h('p', { class: 'em-small' }, `${SUPPORT_PLACEHOLDER}.`)),
      h('footer', { class: 'em-footer' },
        h('p', null, 'You got this email because you bought MAX on drama.com.'),
        h('p', null, 'Drama. Legal entity and address to be set.'),
        h('p', { class: 'em-footer__links' },
          link('email_privacy', '/legal/privacy', { class: 'link em-link' }, 'Privacy Policy'),
          link('email_terms', '/legal/terms', { class: 'link em-link' }, 'Terms of Service'))));

    const from = h('div', { class: 'mail__from' },
      h('span', { class: 'mail__avatar', 'aria-hidden': 'true' }, h('img', { src: 'assets/brand/logo-mark.svg', alt: '', width: '24', height: '20' })),
      h('div', { class: 'mail__fromtext' },
        h('p', { class: 'mail__sender' }, 'Drama'),
        h('p', { class: 'mail__to' }, 'to ', h('span', { class: 'mail__addr' }, to))));

    const note = ent ? null : h('p', { class: 'mail__note' },
      h('span', { class: 'mail__note-dot', 'aria-hidden': 'true' }),
      `Example: no purchase in this visit, so the order shows the ${plan.label} plan.`);

    return h('div', { class: 'mail' },
      h('div', { class: 'mail__bar' },
        h('a', { class: 'mail__back', href: '#' + webPath, 'aria-label': 'Back to Drama' }, h('span', { class: 'mail__chev', 'aria-hidden': 'true' }), 'Back'),
        h('span', { class: 'mail__app' }, 'Mail'),
        h('span', { class: 'mail__spacer', 'aria-hidden': 'true' })),
      h('main', { class: 'mail__page', id: 'main' },
        h('div', { class: 'mail__intro' },
          h('a', { class: 'link mail__backlink', href: '#' + webPath }, 'Back to Drama'),
          h('p', { class: 'mail__caption' }, 'The access email, as the buyer sees it right after paying.')),
        note,
        h('div', { class: 'mail__window' },
          h('section', { class: 'mail__list', 'aria-label': 'Inbox' },
            h('p', { class: 'mail__list-title' }, 'Inbox'),
            h('div', { class: 'mail__row is-selected' },
              h('p', { class: 'mail__row-top' }, h('span', { class: 'mail__row-sender' }, 'Drama'), h('span', { class: 'mail__row-dot', role: 'img', 'aria-label': 'Unread' })),
              h('p', { class: 'mail__row-subject' }, subject),
              h('p', { class: 'mail__row-pre' }, preheader)),
            [1, 2, 3].map((i) => h('div', { class: 'mail__row mail__row--ghost', 'aria-hidden': 'true' },
              h('span', { class: 'mail__ghost', style: { width: `${40 + i * 8}%` } }),
              h('span', { class: 'mail__ghost', style: { width: `${88 - i * 6}%` } }),
              h('span', { class: 'mail__ghost', style: { width: `${70 - i * 4}%` } })))),
          h('article', { class: 'mail__pane', 'aria-labelledby': 'mail-subject' },
            h('header', { class: 'mail__head' },
              h('h1', { class: 'mail__subject', id: 'mail-subject' }, subject),
              h('p', { class: 'vh' }, preheader),
              from),
            body))));
  },
};
