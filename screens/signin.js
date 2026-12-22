// Web sign-in for returning visitors (/signin): email, then "Check your email" with a demo "Open the sign-in link"; a known member returns to the last episode, anyone else sees "No MAX for this email". A member on this device sees "You are signed in" instead of the form. With ?next=account it opens the web account (plan, email with Change, and "Cancel MAX").
import { h, ensureStyle, toast, sheet } from '../core/ui.js';
import { chromeParts } from './handoff/chrome.js';
import { sameEmail, resumeTarget, emailProblem, illustrationSrc, isMember, accountLines, signinStartView, DEMO_EMAIL, ACCOUNT_PATH } from './handoff/logic.js';

const RESEND_SECONDS = 30;
let timers = [];

function clearTimers() {
  for (const t of timers) { clearTimeout(t); clearInterval(t); }
  timers = [];
}

/** A glass illustration in the look's color (illustrationSrc: the lilac set on marquee, red elsewhere). name: 'envelope', 'person', ... */
function illustration(name, size = 120) {
  const look = typeof document !== 'undefined' ? document.documentElement.dataset.variant : null;
  return h('img', { class: 'signin__art', src: illustrationSrc(name, look), alt: '', width: String(size), height: String(size) });
}

export default {
  pattern: '/signin',
  async render(ctx) {
    ensureStyle('styles/screens/signin.css');
    clearTimers();
    let { header, footer } = await chromeParts(ctx, {});
    const main = h('main', { class: 'signin__main container', id: 'main' });
    let email = ctx.state.get().email || '';
    const toAccount = (ctx.query || {}).next === 'account' || ctx.path === '/account'; // '/account' once core registers it for this screen
    const VIEWS = { sent: sentView, none: noneView, account: accountView, cancelled: cancelledView, member: memberView, form: formView };

    function show(view, { focus = true } = {}) {
      clearTimers();
      const el = (VIEWS[view] || formView)();
      main.replaceChildren(el);
      if (focus) {
        const target = el.querySelector('[data-focus]') || el.querySelector('h1');
        if (target) target.focus({ preventScroll: false });
      }
    }

    function formView() {
      const errId = 'signin-email-error';
      const err = h('p', { class: 'field__error', id: errId, role: 'alert', hidden: true });
      const input = h('input', {
        class: 'input', id: 'signin-email', name: 'email', type: 'email', inputmode: 'email', autocomplete: 'email',
        autocapitalize: 'none', spellcheck: 'false', required: true, placeholder: DEMO_EMAIL, value: email,
        'aria-describedby': 'signin-email-hint',
        oninput: () => { if (input.getAttribute('aria-invalid') === 'true') { input.removeAttribute('aria-invalid'); err.hidden = true; input.setAttribute('aria-describedby', 'signin-email-hint'); } },
      });
      const form = h('form', { class: 'signin__form', novalidate: true, onsubmit: (e) => {
        e.preventDefault();
        const v = input.value.trim();
        const problem = emailProblem(v, 'Enter your email to get a sign-in link.');
        if (problem) {
          err.textContent = problem;
          err.hidden = false;
          input.setAttribute('aria-invalid', 'true');
          input.setAttribute('aria-describedby', `signin-email-hint ${errId}`);
          input.focus();
          return;
        }
        email = v;
        show('sent');
      } },
      h('div', { class: 'field' },
        h('label', { class: 'field__label', for: 'signin-email' }, 'Email'),
        input,
        h('p', { class: 'field__hint', id: 'signin-email-hint' }, 'Use the email you paid with.'),
        err),
      h('button', { class: 'btn btn--primary btn--l btn--block', type: 'submit' }, 'Email me a sign-in link'));

      return h('section', { class: 'signin__panel', 'aria-labelledby': 'signin-title' },
        h('h1', { class: 't-title-1', id: 'signin-title', tabindex: '-1' }, 'Sign in'),
        h('p', { class: 't-body signin__lead' }, toAccount
          ? 'Sign in to manage or cancel MAX. We email you a link, with no password.'
          : 'We email you a link. It signs you in on this device, with no password.'),
        form,
        isMember(ctx.state.get()) ? null : toAccount
          ? h('p', { class: 't-subheadline signin__aside' }, h('a', { class: 'link signin__link', href: '#/legal/how-to-cancel' }, 'How to cancel'))
          : h('p', { class: 't-subheadline signin__aside' }, 'Not a member yet? ', h('a', { class: 'link signin__link', href: '#/' }, 'Start watching free')));
    }

    // A member on this device is signed in already: say so, with Keep watching and the account instead of the form.
    function memberView() {
      const st = ctx.state.get();
      return h('section', { class: 'signin__panel', 'aria-labelledby': 'signin-member-title' },
        illustration('logo-d'),
        h('h1', { class: 't-title-1', id: 'signin-member-title', tabindex: '-1' }, 'You are signed in'),
        h('p', { class: 't-body signin__lead' }, 'MAX is active on this device for ', h('strong', { class: 'signin__email' }, st.email || DEMO_EMAIL), '.'),
        h('div', { class: 'signin__actions' },
          h('a', { class: 'btn btn--primary btn--l btn--block', href: '#' + watchPath() }, 'Keep watching'),
          h('a', { class: 'btn btn--tertiary btn--l btn--block', href: '#' + ACCOUNT_PATH }, 'Your account')));
    }

    function sentView() {
      const resend = h('p', { class: 't-subheadline signin__resend', 'aria-live': 'polite' });
      let left = RESEND_SECONDS;
      const paint = () => {
        if (left > 0) {
          resend.replaceChildren(`You can resend the link in 0:${String(left).padStart(2, '0')}.`);
        } else {
          resend.replaceChildren(h('button', { class: 'btn btn--text btn--m signin__textbtn', type: 'button', onclick: () => {
            toast('Sign-in link sent again');
            left = RESEND_SECONDS;
            paint();
            tick();
          } }, 'Resend the link'));
        }
      };
      const tick = () => {
        const id = setInterval(() => {
          left -= 1;
          if (left <= 0) { clearInterval(id); left = 0; }
          paint();
        }, 1000);
        timers.push(id);
      };
      paint();
      tick();

      return h('section', { class: 'signin__panel', 'aria-labelledby': 'signin-sent-title' },
        illustration('envelope'),
        h('h1', { class: 't-title-1', id: 'signin-sent-title', tabindex: '-1' }, 'Check your email'),
        h('p', { class: 't-body signin__lead' }, 'We sent a sign-in link to ', h('strong', { class: 'signin__email' }, email), '. The link signs you in on this device.'),
        h('div', { class: 'signin__demo' },
          h('p', { class: 't-footnote signin__demo-label' }, 'Prototype'),
          h('p', { class: 't-subheadline' }, 'The link would arrive by email. Open it here to see what happens next.'),
          h('button', { class: 'btn btn--primary btn--l btn--block', type: 'button', 'data-focus': '', onclick: openLink }, 'Open the sign-in link')),
        resend,
        h('button', { class: 'btn btn--text btn--m signin__textbtn', type: 'button', onclick: () => show('form') }, 'Use a different email'));
    }

    function noneView() {
      return h('section', { class: 'signin__panel', 'aria-labelledby': 'signin-none-title' },
        illustration('person'),
        h('h1', { class: 't-title-1', id: 'signin-none-title', tabindex: '-1' }, 'No MAX for this email'),
        h('p', { class: 't-body signin__lead' }, 'We found no MAX plan for ', h('strong', { class: 'signin__email' }, email), '. Check the spelling, or try the email you paid with.'),
        h('div', { class: 'signin__actions' },
          h('button', { class: 'btn btn--primary btn--l btn--block', type: 'button', onclick: () => show('form') }, 'Try another email'),
          toAccount
            ? h('a', { class: 'btn btn--tertiary btn--l btn--block', href: '#/legal/contact' }, 'Contact support')
            : h('button', { class: 'btn btn--secondary btn--l btn--block', type: 'button', onclick: seePlans }, 'See plans')));
    }

    // The account: the plan lines from pricing.json (no date), the email with Change, "Cancel MAX", and help.
    function accountView() {
      const a = accountLines(ctx.data, ctx.state.get());
      if (!a) return formView();
      const row = (k, ...v) => h('div', { class: 'account__row' }, h('dt', null, k), h('dd', null, ...v));
      return h('section', { class: 'signin__panel account', 'aria-labelledby': 'account-title' },
        h('h1', { class: 't-title-1', id: 'account-title', tabindex: '-1' }, 'Your account'),
        h('div', { class: 'account__plan' },
          h('span', { class: 'badge-max badge-max--l' }, 'MAX'),
          h('p', { class: 't-headline' }, `${a.plan} is active`)),
        h('dl', { class: 'account__list' },
          row('Price', h('span', { class: 't-num' }, a.price)),
          row('Renewal', h('span', { class: 't-num' }, a.renewal)),
          row('Email', h('span', { class: 'signin__email' }, a.email), ' ',
            h('button', { class: 'btn btn--text btn--m signin__textbtn account__change', type: 'button', 'aria-label': 'Change the email', onclick: changeEmail }, 'Change')),
          row('Help and support', h('a', { class: 'link signin__link', href: '#/legal/contact' }, 'Contact support'))),
        h('div', { class: 'signin__actions' },
          h('a', { class: 'btn btn--primary btn--l btn--block', href: '#' + watchPath() }, 'Keep watching'),
          h('button', { class: 'btn btn--tertiary btn--l btn--block', type: 'button', onclick: confirmCancel }, 'Cancel MAX')));
    }

    function cancelledView() {
      return h('section', { class: 'signin__panel', 'aria-labelledby': 'cancelled-title' },
        illustration('door'),
        h('h1', { class: 't-title-1', id: 'cancelled-title', tabindex: '-1' }, 'MAX is cancelled'),
        h('p', { class: 't-body signin__lead' }, 'It will not renew, and you will not be charged again. The free episodes of every series stay open to you.'),
        h('p', { class: 't-subheadline signin__aside' }, 'Prototype: cancelling here ends MAX at once. When access ends on the real site is set in the Terms.'),
        h('div', { class: 'signin__actions' },
          h('a', { class: 'btn btn--primary btn--l btn--block', href: '#/' }, 'Back to Drama'),
          h('button', { class: 'btn btn--tertiary btn--l btn--block', type: 'button', onclick: seePlans }, 'See plans')));
    }

    function watchPath() {
      const latest = ctx.data.inProgress(ctx.state.get())[0];
      return latest && latest.series ? `/watch/${latest.series.id}/${latest.ep}` : '/';
    }

    function changeEmail() {
      const errId = 'account-email-error';
      const err = h('p', { class: 'field__error', id: errId, role: 'alert', hidden: true });
      const input = h('input', {
        class: 'input', id: 'account-email', name: 'email', type: 'email', inputmode: 'email', autocomplete: 'email',
        autocapitalize: 'none', spellcheck: 'false', placeholder: DEMO_EMAIL, 'aria-describedby': 'account-email-hint',
      });
      const form = h('form', { class: 'signin__form', novalidate: true, onsubmit: (e) => {
        e.preventDefault();
        const problem = emailProblem(input.value, 'Enter the new email.');
        if (problem) {
          err.textContent = problem;
          err.hidden = false;
          input.setAttribute('aria-invalid', 'true');
          input.setAttribute('aria-describedby', `account-email-hint ${errId}`);
          input.focus();
          return;
        }
        email = input.value.trim();
        ctx.state.set({ email });
        sheet.close('action');
        toast('Email changed');
        show('account');
      } },
      h('div', { class: 'field' },
        h('label', { class: 'field__label', for: 'account-email' }, 'New email'),
        input,
        h('p', { class: 'field__hint', id: 'account-email-hint' }, 'Sign in to the app with this email from now on.'),
        err),
      h('button', { class: 'btn btn--primary btn--l btn--block', type: 'submit' }, 'Save the email'));
      sheet.open(h('div', { class: 'signin-sheet' }, h('h2', { class: 't-title-2' }, 'Change the email'), form), { label: 'Change the email' });
      setTimeout(() => input.focus({ preventScroll: true }), 50);
    }

    function confirmCancel() {
      const body = h('div', { class: 'signin-sheet' },
        h('h2', { class: 't-title-2' }, 'Cancel MAX?'),
        h('p', { class: 't-body signin-sheet__lead' }, 'MAX stops renewing, and you are not charged again.'),
        h('div', { class: 'signin__actions' },
          h('button', { class: 'btn btn--tertiary btn--l btn--block', type: 'button', onclick: () => sheet.close('action') }, 'Keep MAX'),
          h('button', { class: 'btn btn--primary btn--l btn--block', type: 'button', onclick: doCancel }, 'Cancel MAX')));
      sheet.open(body, { label: 'Cancel MAX' });
    }

    function doCancel() {
      const st = ctx.state.get();
      ctx.track('subscription_cancel', { plan: st.entitlement ? st.entitlement.planId : null, placement: 'account' });
      ctx.state.set({ entitlement: null });
      sheet.close('action');
      show('cancelled');
      refreshHeader();
    }

    // The shared header reads MAX from the state when it is built: build it again so the "MAX active" chip goes with MAX.
    async function refreshHeader() {
      const fresh = (await chromeParts(ctx, {})).header;
      if (header && header.isConnected) header.replaceWith(fresh);
      header = fresh;
    }

    function openLink() {
      const st = ctx.state.get();
      const member = isMember(st) && sameEmail(email, st.email);
      const target = ctx.data.inProgress(st)[0];
      ctx.track('email_link_open', { placement: 'signin_link', series: target && target.series ? target.series.id : null, ep: target ? target.ep : null, member });
      if (!member) { show('none'); return; }
      if (toAccount) { show('account'); return; }
      toast('Signed in. MAX is active.');
      ctx.navigate(watchPath());
    }

    async function seePlans() {
      const st = ctx.state.get();
      const latest = ctx.data.inProgress(st)[0];
      if (!latest || !latest.series) { ctx.navigate('/'); return; }
      const target = resumeTarget(ctx.data, st, {});
      try {
        const mod = await import('./paywall-sheet.js');
        if (typeof mod.openPaywall !== 'function') throw new Error('openPaywall missing');
        mod.openPaywall(ctx, { seriesId: target.series.id, ep: target.ep, reason: 'signin' });
      } catch (e) {
        console.warn('[signin] paywall not available, going home:', e.message);
        ctx.navigate('/');
      }
    }

    // A member on this device is already signed in: ?next=account opens the account at once, plain /signin says so.
    show(signinStartView({ member: isMember(ctx.state.get()), toAccount }), { focus: false });
    return h('div', { class: 'signin' }, header, main, footer);
  },
  unmount() {
    clearTimers();
    if (document.querySelector('.signin-sheet')) sheet.close('route');
  },
};
