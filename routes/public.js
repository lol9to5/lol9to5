import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PLANS, SITE_NAME } from '../config.js';
import { get, run, now } from '../db.js';
import { route, html, money, field, hashPassword, checkPassword, startSession, endSession, HttpError, clientIp } from '../lib/web.js';
import { ensureLabel } from '../lib/billing.js';
import { layout, csrf } from '../views.js';

// Save a video as public/hero.mp4 and it takes over the top of the home page.
export const HERO_VIDEO = fileURLToPath(new URL('../public/hero.mp4', import.meta.url));
const stage = () => (existsSync(HERO_VIDEO)
  ? html`<div class="reel"><video src="/hero.mp4" muted loop playsinline preload="auto" aria-hidden="true"></video>
      <button type="button">Play video</button></div>`
  : html`<canvas class="field" aria-hidden="true"></canvas>
    <p class="strip"><span>Music distribution</span><span>From ${money(PLANS.artist.price)} a month</span></p>
    <div class="wordmark" role="img" aria-label="${SITE_NAME}"></div>`);

const roster = (p) => (p.artists === Infinity ? 'Unlimited artists' : `${p.artists} artists`);
const summary = {
  artist: (p) => `${roster(p)}. Songs come down if you stop paying.`,
  label: (p) => `Your own label name and ${roster(p)}, plus more at $1 each a month. Songs stay up.`,
  business: (p) => `${p.labels} labels, each with its own roster. ${roster(p)}. Songs stay up.`,
  max: () => 'Unlimited labels and artists, presave links and custom contracts. Songs stay up.',
};

route('GET', '/', {}, (ctx) => ctx.send(layout(ctx, 'Music distribution', html`
<section class="hero">
  ${stage()}
  <div class="intro">
    <h1><span class="line">Your music,</span> <span class="line">on your own label.</span></h1>
    <p>Send us your songs. Keep your artists, releases and royalties in one place.</p>
  </div>
  <a class="bar" href="${ctx.user ? '/dashboard' : '/signup'}">${ctx.user ? 'Open dashboard' : 'Start releasing'} <span aria-hidden="true">↗</span></a>
</section>

<section class="steps">
  <h2 class="lede">Pick a plan, upload your song, and we take it from there.</h2>
  <ol>
    <li><h3>Pick a plan</h3><p>Create an account and choose one. We confirm your payment.</p></li>
    <li><h3>Upload the song</h3><p>Add the artist, the audio, the cover art and a release date.</p></li>
    <li><h3>Follow it out</h3><p>We review it and send it out. Its status shows on your dashboard.</p></li>
  </ol>
</section>

<section id="pricing">
  <h2>Plans</h2>
  <ul class="plans">
  ${Object.entries(PLANS).map(([key, p]) => html`
    <li class="plan">
      <h3>${p.name}</h3>
      <p class="price">${money(p.price)}<small> a month</small></p>
      <p class="share"><strong>${p.royalty}%</strong> of royalties</p>
      <p class="what">${summary[key](p)}</p>
      <a class="button" href="${ctx.user ? `/billing?plan=${key}` : '/signup'}">Choose ${p.name}</a>
    </li>`)}
  </ul>
</section>`, 'home')));

const authForm = (ctx, mode, email = '', name = '') => layout(ctx, mode === 'signup' ? 'Sign up' : 'Log in', html`
<section class="narrow card">
  <h1>${mode === 'signup' ? 'Create your account' : 'Log in'}</h1>
  <form method="post" action="/${mode}">
    ${mode === 'signup' && html`<label>Your name <input name="name" value="${name}" required maxlength="80" autocomplete="name"></label>`}
    <label>Email <input type="email" name="email" value="${email}" required maxlength="200" autocomplete="email"></label>
    <label>Password <input type="password" name="password" required minlength="${mode === 'signup' ? 10 : 1}" maxlength="200"
      autocomplete="${mode === 'signup' ? 'new-password' : 'current-password'}"></label>
    <button class="button">${mode === 'signup' ? 'Sign up' : 'Log in'}</button>
  </form>
  <p class="muted">${mode === 'signup' ? html`Have an account? <a href="/login">Log in</a>`
    : html`New here? <a href="/signup">Sign up</a> · Locked out? <a href="/support">Contact support</a>`}</p>
</section>`);

route('GET', '/signup', {}, (ctx) => ctx.send(authForm(ctx, 'signup')));
route('GET', '/login', {}, (ctx) => ctx.send(authForm(ctx, 'login')));

route('POST', '/signup', {}, async (ctx) => {
  const name = field(ctx.form, 'name', { max: 80 });
  const email = field(ctx.form, 'email').toLowerCase();
  const password = String(ctx.form.get('password') || '');
  ctx.error = !/^\S+@\S+\.\S+$/.test(email) ? 'Enter a valid email.'
    : password.length < 10 || password.length > 200 ? 'Password must be at least 10 characters.'
    : get('SELECT id FROM users WHERE email=?', email) ? 'That email already has an account.' : '';
  if (ctx.error) return ctx.send(authForm(ctx, 'signup', email, name), 400);
  const id = Number(run('INSERT INTO users (email,name,pass,created) VALUES (?,?,?,?)',
    email, name, await hashPassword(password), now()).lastInsertRowid);
  ensureLabel(id);
  startSession(ctx.res, id);
  ctx.redirect('/billing', 'Account created. Pick a plan to start releasing.');
});

const failures = new Map(); // ip+email -> { n, until }
route('POST', '/login', {}, async (ctx) => {
  const email = field(ctx.form, 'email').toLowerCase();
  const key = `${clientIp(ctx.req)} ${email}`;
  const f = failures.get(key);
  // The per-account cap still holds if someone fakes their address.
  const all = failures.get(email);
  if ((f && f.n >= 8 && f.until > Date.now()) || (all && all.n >= 30 && all.until > Date.now())) throw new HttpError(429, 'Too many attempts. Try again in 15 minutes.');
  const user = get('SELECT * FROM users WHERE email=?', email);
  if (!user || !(await checkPassword(String(ctx.form.get('password') || '').slice(0, 200), user.pass))) {
    for (const k of [key, email]) {
      const seen = failures.get(k);
      failures.set(k, { n: (seen && seen.until > Date.now() ? seen.n : 0) + 1, until: Date.now() + 9e5 });
    }
    ctx.error = 'Wrong email or password.';
    return ctx.send(authForm(ctx, 'login', email), 401);
  }
  failures.delete(key);
  startSession(ctx.res, user.id);
  ctx.redirect(user.role === 'admin' ? '/admin' : '/dashboard');
});

route('POST', '/logout', {}, (ctx) => { endSession(ctx.req, ctx.res); ctx.redirect('/'); });

// Presave landing pages (Max plan). Only live while the owner's Max plan is active.
export const presaveRelease = (slug) => get(`SELECT r.*, a.name artist FROM releases r
  JOIN artists a ON a.id=r.artist_id JOIN labels l ON l.id=a.label_id JOIN users u ON u.id=l.user_id
  WHERE r.presave_slug=? AND u.plan='max' AND u.sub_status='active'
  AND r.status IN ('approved','delivered','live')`, slug);

route('GET', '/p/:slug', {}, (ctx) => {
  const r = presaveRelease(ctx.params.slug);
  if (!r) throw new HttpError(404, 'This link is not available.');
  ctx.page(r.title, html`
  <section class="narrow card presave">
    <img src="/p/${r.presave_slug}/cover" alt="Cover art for ${r.title}">
    <h1>${r.title}</h1><p>${r.artist} · out ${r.release_date}</p>
    ${r.spotify_url && html`<a class="button" href="${r.spotify_url}" rel="noopener noreferrer">Spotify</a>`}
    ${r.apple_url && html`<a class="button" href="${r.apple_url}" rel="noopener noreferrer">Apple Music</a>`}
    <form method="post" action="/p/${r.presave_slug}">${csrf(ctx)}
      <label>Email me when it drops <input type="email" name="email" required maxlength="200"></label>
      <button class="button">Remind me</button>
    </form>
  </section>`);
});
route('GET', '/p/:slug/cover', {}, (ctx) => {
  const r = presaveRelease(ctx.params.slug);
  if (!r) throw new HttpError(404, 'Not found.');
  ctx.file(r.cover_file);
});
route('POST', '/p/:slug', {}, (ctx) => {
  const r = presaveRelease(ctx.params.slug);
  if (!r) throw new HttpError(404, 'This link is not available.');
  const email = field(ctx.form, 'email').toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new HttpError(400, 'Enter a valid email.');
  run('INSERT OR IGNORE INTO presaves VALUES (?,?,?)', r.id, email, now());
  ctx.redirect(`/p/${r.presave_slug}`, "You're on the list.");
});
