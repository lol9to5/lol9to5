import { SITE_NAME } from './config.js';
import { html } from './lib/web.js';

export function layout(ctx, title, body, page = 'app') {
  const { user } = ctx;
  return html`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · ${SITE_NAME}</title><link rel="icon" type="image/png" href="/favicon.png"><link rel="stylesheet" href="/lenis.css"><link rel="stylesheet" href="/style.css">
<script src="/gsap.js" defer></script><script src="/ScrollTrigger.js" defer></script>
<script src="/lenis.js" defer></script><script src="/scroll.js" defer></script><script src="/animations.js" defer></script><script src="/field.js" defer></script><script src="/reel.js" defer></script></head>
<body class="${page}">
<div class="progress" aria-hidden="true"></div>
<header><a class="brand" href="/"><span class="logo" role="img" aria-label="${SITE_NAME}"></span></a>
<nav>
  <a href="/#pricing">Pricing</a>
  <a href="/support">Support</a>
  ${user ? html`<a href="/dashboard">Dashboard</a>
    ${user.role === 'admin' && html`<a href="/admin">Admin</a>`}
    <form method="post" action="/logout">${csrf(ctx)}<button class="link">Log out</button></form>`
    : html`<a href="/login">Log in</a><a class="button" href="/signup">Sign up</a>`}
</nav></header>
<main>
${ctx.notice && html`<p class="notice" role="status">${ctx.notice}</p>`}
${ctx.error && html`<p class="notice error" role="alert">${ctx.error}</p>`}
${body}
</main>
<footer>© ${new Date().getFullYear()} ${SITE_NAME}</footer>
</body></html>`;
}

export const csrf = (ctx) => (ctx.csrf ? html`<input type="hidden" name="csrf" value="${ctx.csrf}">` : '');
export const badge = (status) => html`<span class="badge ${status}">${status.replaceAll('_', ' ')}</span>`;
export const options = (list, selected) =>
  list.map(([value, label]) => html`<option value="${value}" ${String(value) === String(selected) && 'selected'}>${label}</option>`);
