import { randomBytes } from 'node:crypto';
import { rename, unlink } from 'node:fs/promises';
import path from 'node:path';
import { PLANS, EXTRA_ARTIST_PRICE } from '../config.js';
import { get, all, run, now, UPLOAD_DIR } from '../db.js';
import { route, html, money, day, field, HttpError } from '../lib/web.js';
import { isActive, planOf, usage, artistLimit, monthlyPrice, requestPlan } from '../lib/billing.js';
import { csrf, badge, options } from '../views.js';

const user = { auth: 'user' };

// Every lookup is scoped to the signed-in user so nobody can touch another account's data.
const ownLabel = (ctx, id) => get('SELECT * FROM labels WHERE id=? AND user_id=?', id, ctx.user.id)
  ?? fail(404, 'Label not found.');
const ownArtist = (ctx, id) => get(`SELECT a.* FROM artists a JOIN labels l ON l.id=a.label_id
  WHERE a.id=? AND l.user_id=?`, id, ctx.user.id) ?? fail(404, 'Artist not found.');
const ownRelease = (ctx, id) => get(`SELECT r.*, a.name artist FROM releases r JOIN artists a ON a.id=r.artist_id
  JOIN labels l ON l.id=a.label_id WHERE r.id=? AND l.user_id=?`, id, ctx.user.id) ?? fail(404, 'Release not found.');
const fail = (status, message) => { throw new HttpError(status, message); };
const needActive = (ctx) => isActive(ctx.user) || fail(403, 'You need an active subscription to do that.');

route('GET', '/dashboard', user, (ctx) => {
  const u = ctx.user;
  const plan = planOf(u);
  const used = usage(u.id);
  const labels = all('SELECT * FROM labels WHERE user_id=? ORDER BY id', u.id);
  const artists = all(`SELECT a.* FROM artists a JOIN labels l ON l.id=a.label_id WHERE l.user_id=? ORDER BY a.name`, u.id);
  const releases = all(`SELECT r.*, a.label_id, a.name artist FROM releases r JOIN artists a ON a.id=r.artist_id
    JOIN labels l ON l.id=a.label_id WHERE l.user_id=? ORDER BY r.id DESC`, u.id);
  const earned = get(`SELECT COALESCE(SUM(s.payout_cents),0) total FROM statements s JOIN releases r ON r.id=s.release_id
    JOIN artists a ON a.id=r.artist_id JOIN labels l ON l.id=a.label_id WHERE l.user_id=?`, u.id).total;
  const contracts = all('SELECT * FROM contracts WHERE user_id=? ORDER BY id DESC', u.id);
  const canAddArtist = isActive(u) && used.artists < artistLimit(u);

  ctx.page('Dashboard', html`
  <div class="row between"><h1>Hi, ${u.name}</h1>
    ${isActive(u) && artists.length > 0 && html`<a class="button" href="/releases/new">New release</a>`}</div>
  <div class="grid stats">
    <div class="card"><span class="muted">Plan</span><strong>${plan ? plan.name : 'None'}</strong>
      ${badge(u.sub_status)} <a href="/billing">Manage</a></div>
    <div class="card"><span class="muted">Artists</span><strong>${used.artists}${plan && html` / ${artistLimit(u) === Infinity ? '∞' : artistLimit(u)}`}</strong></div>
    <div class="card"><span class="muted">Royalties earned</span><strong>${money(earned)}</strong><a href="/royalties">Statements</a></div>
  </div>
  ${!isActive(u) && html`<p class="notice">${u.requested_plan
    ? 'Your plan is waiting for an admin to confirm payment.' : html`<a href="/billing">Choose a plan</a> to add artists and releases.`}</p>`}

  ${labels.map((label) => html`
  <section class="card">
    <div class="row between"><h2>${label.name}</h2>
      ${isActive(u) && plan.customLabel && html`<form class="row" method="post" action="/labels/${label.id}">${csrf(ctx)}
        <input name="name" value="${label.name}" maxlength="80" required aria-label="Label name"><button>Rename</button></form>`}</div>
    ${artists.filter((a) => a.label_id === label.id).map((a) => html`
      <div class="artist">
        <div class="row between"><h3>${a.name}</h3>
          ${!releases.some((r) => r.artist_id === a.id) && html`<form method="post" action="/artists/${a.id}/delete">${csrf(ctx)}
            <button class="link">Remove artist</button></form>`}</div>
        <table><tbody>${releases.filter((r) => r.artist_id === a.id).map((r) => html`
          <tr><td><a href="/releases/${r.id}">${r.title}</a></td><td>${r.release_date}</td><td>${badge(r.status)}</td></tr>`)}
        </tbody></table>
      </div>`)}
    ${canAddArtist && html`<form class="row" method="post" action="/artists">${csrf(ctx)}
      <input type="hidden" name="label_id" value="${label.id}">
      <input name="name" placeholder="Artist name" maxlength="80" required aria-label="Artist name"><button>Add artist</button></form>`}
  </section>`)}
  ${isActive(u) && used.labels < plan.labels && html`<form class="row card" method="post" action="/labels">${csrf(ctx)}
    <input name="name" placeholder="New label name" maxlength="80" required aria-label="New label name"><button>Add label</button></form>`}
  ${contracts.length > 0 && html`<section class="card"><h2>Contracts</h2><ul>${contracts.map((c) =>
    html`<li><a href="/contracts/${c.id}">${c.title}</a> ${badge(c.status)}</li>`)}</ul></section>`}`);
});

route('POST', '/labels', user, (ctx) => {
  needActive(ctx);
  if (usage(ctx.user.id).labels >= planOf(ctx.user).labels) fail(403, 'Your plan has no more label slots.');
  run('INSERT INTO labels (user_id,name) VALUES (?,?)', ctx.user.id, field(ctx.form, 'name', { max: 80 }));
  ctx.redirect('/dashboard', 'Label added.');
});
route('POST', '/labels/:id', user, (ctx) => {
  needActive(ctx);
  if (!planOf(ctx.user).customLabel) fail(403, 'Custom label names start on the Label plan.');
  const label = ownLabel(ctx, ctx.params.id);
  run('UPDATE labels SET name=? WHERE id=?', field(ctx.form, 'name', { max: 80 }), label.id);
  ctx.redirect('/dashboard', 'Label renamed.');
});
route('POST', '/artists', user, (ctx) => {
  needActive(ctx);
  const label = ownLabel(ctx, field(ctx.form, 'label_id'));
  if (usage(ctx.user.id).artists >= artistLimit(ctx.user)) fail(403, 'You have reached your artist limit.');
  run('INSERT INTO artists (label_id,name) VALUES (?,?)', label.id, field(ctx.form, 'name', { max: 80 }));
  ctx.redirect('/dashboard', 'Artist added.');
});
route('POST', '/artists/:id/delete', user, (ctx) => {
  const a = ownArtist(ctx, ctx.params.id);
  if (get('SELECT 1 x FROM releases WHERE artist_id=?', a.id)) fail(400, 'Artists with releases cannot be removed.');
  run('DELETE FROM artists WHERE id=?', a.id);
  ctx.redirect('/dashboard', 'Artist removed.');
});

/* ---------- releases ---------- */
route('GET', '/releases/new', user, (ctx) => {
  needActive(ctx);
  const artists = all(`SELECT a.id, a.name, l.name label FROM artists a JOIN labels l ON l.id=a.label_id
    WHERE l.user_id=? ORDER BY a.name`, ctx.user.id);
  ctx.page('New release', html`<section class="narrow card"><h1>New release</h1>
    <form method="post" action="/releases" enctype="multipart/form-data">${csrf(ctx)}
      <label>Artist <select name="artist_id" required>${options(artists.map((a) => [a.id, `${a.name} (${a.label})`]))}</select></label>
      <label>Song title <input name="title" required maxlength="120"></label>
      <label>Genre <input name="genre" required maxlength="60"></label>
      <label>Release date <input type="date" name="release_date" required></label>
      <label>Cover art (JPG or PNG, max 10 MB) <input type="file" name="cover" accept=".jpg,.jpeg,.png" required></label>
      <label>Audio (WAV, FLAC or MP3, max 100 MB) <input type="file" name="audio" accept=".wav,.flac,.mp3" required></label>
      <button class="button">Submit for review</button>
    </form></section>`);
});

// Check the file's first bytes rather than trusting its name.
export function sniff(buf, kind) {
  const at = (i, s) => buf.subarray(i, i + s.length).equals(Buffer.from(s, 'latin1'));
  if (kind === 'cover') return at(0, '\xFF\xD8\xFF') ? '.jpg' : at(0, '\x89PNG') ? '.png' : null;
  if (at(0, 'RIFF') && at(8, 'WAVE')) return '.wav';
  if (at(0, 'fLaC')) return '.flac';
  return at(0, 'ID3') || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0 && buf[1] !== 0xd8) ? '.mp3' : null;
}

function checkUpload(ctx, name) {
  const file = ctx.form.get(name);
  if (!file || typeof file === 'string' || !file.size) fail(400, `Choose a ${name} file.`);
  const ext = sniff(file.head, name) ?? fail(400, `That ${name} file is not a supported format.`);
  return { from: file.path, name: `${randomBytes(16).toString('hex')}${ext}` };
}

route('POST', '/releases', { auth: 'user', limit: 115 * 1024 * 1024, files: { cover: 10, audio: 100 } }, async (ctx) => {
  needActive(ctx);
  const artist = ownArtist(ctx, field(ctx.form, 'artist_id'));
  const title = field(ctx.form, 'title', { max: 120 });
  const genre = field(ctx.form, 'genre', { max: 60 });
  const date = field(ctx.form, 'release_date', { max: 10 });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) fail(400, 'Enter a valid release date.');
  const cover = checkUpload(ctx, 'cover');
  const audio = checkUpload(ctx, 'audio');
  try {
    for (const f of [cover, audio]) await rename(f.from, path.join(UPLOAD_DIR, f.name));
    run(`INSERT INTO releases (artist_id,title,genre,release_date,cover_file,audio_file,created) VALUES (?,?,?,?,?,?,?)`,
      artist.id, title, genre, date, cover.name, audio.name, now());
  } catch (err) {
    for (const f of [cover, audio]) await unlink(path.join(UPLOAD_DIR, f.name)).catch(() => {});
    throw err;
  }
  ctx.redirect('/dashboard', 'Release submitted for review.');
});

route('GET', '/releases/:id', user, (ctx) => {
  const r = ownRelease(ctx, ctx.params.id);
  const canPresave = isActive(ctx.user) && planOf(ctx.user).presave;
  const signups = get('SELECT COUNT(*) n FROM presaves WHERE release_id=?', r.id).n;
  ctx.page(r.title, html`<section class="narrow card">
    <img class="cover" src="/releases/${r.id}/cover" alt="Cover art">
    <h1>${r.title}</h1><p>${r.artist} · ${r.genre} · ${r.release_date}</p><p>${badge(r.status)}</p>
    ${r.admin_note && html`<p class="notice">Note from our team: ${r.admin_note}</p>`}
    <audio controls preload="none" src="/releases/${r.id}/audio"></audio>
    ${canPresave ? html`<h2>Presave link</h2>
      <form method="post" action="/releases/${r.id}/presave">${csrf(ctx)}
        <label>Spotify link (optional) <input type="url" name="spotify_url" value="${r.spotify_url}" maxlength="300"></label>
        <label>Apple Music link (optional) <input type="url" name="apple_url" value="${r.apple_url}" maxlength="300"></label>
        <button>${r.presave_slug ? 'Update' : 'Create'} presave link</button>
      </form>
      ${r.presave_slug && html`<p><a href="/p/${r.presave_slug}">/p/${r.presave_slug}</a> · ${signups} sign-ups.
        The page goes public once the release is approved.</p>`}`
      : html`<p class="muted">Presave links are included in the Max plan.</p>`}
  </section>`);
});
for (const kind of ['cover', 'audio']) {
  route('GET', `/releases/:id/${kind}`, user, (ctx) => {
    const r = ctx.user.role === 'admin'
      ? get('SELECT * FROM releases WHERE id=?', ctx.params.id) ?? fail(404, 'Release not found.')
      : ownRelease(ctx, ctx.params.id);
    ctx.file(r[`${kind}_file`]);
  });
}
route('POST', '/releases/:id/presave', user, (ctx) => {
  needActive(ctx);
  if (!planOf(ctx.user).presave) fail(403, 'Presave links are included in the Max plan.');
  const r = ownRelease(ctx, ctx.params.id);
  const link = (name) => {
    const v = field(ctx.form, name, { max: 300, required: false });
    if (v && !/^https:\/\//i.test(v)) fail(400, 'Links must start with https://');
    return v;
  };
  const slug = r.presave_slug || randomBytes(6).toString('hex');
  run('UPDATE releases SET presave_slug=?, spotify_url=?, apple_url=? WHERE id=?',
    slug, link('spotify_url'), link('apple_url'), r.id);
  ctx.redirect(`/releases/${r.id}`, 'Presave link saved.');
});

/* ---------- billing ---------- */
route('GET', '/billing', user, (ctx) => {
  const u = ctx.user;
  const chosen = ctx.url.searchParams.get('plan') || u.requested_plan || u.plan || 'artist';
  ctx.page('Billing', html`<section class="narrow card"><h1>Your plan</h1>
    <p>${u.plan ? html`${PLANS[u.plan].name} · ${money(monthlyPrice(u.plan, u.extra_artists))}/month · ${badge(u.sub_status)}
      ${isActive(u) && html`<br><span class="muted">${u.cancel_at_end ? 'Ends' : 'Paid until'} ${day(u.paid_until)}</span>`}`
      : 'You do not have a plan yet.'}</p>
    ${u.requested_plan && html`<p class="notice">Requested: ${PLANS[u.requested_plan].name}
      (${money(monthlyPrice(u.requested_plan, u.requested_extra))}/month). We'll switch you over once payment is confirmed.</p>`}
    <form method="post" action="/billing">${csrf(ctx)}
      <label>Plan <select name="plan">${options(Object.entries(PLANS).map(([k, p]) => [k, `${p.name}: ${money(p.price)}/month`]), chosen)}</select></label>
      <label>Extra artists (Label plan only, ${money(EXTRA_ARTIST_PRICE)} each per month)
        <input type="number" name="extra" min="0" max="1000" value="${u.requested_plan ? u.requested_extra : u.extra_artists}"></label>
      <button class="button">Request this plan</button>
    </form>
    <p class="muted">Online card payment isn't switched on yet. After you request a plan our team will contact you to arrange payment.</p>
    ${isActive(u) && !u.cancel_at_end && html`<hr><h2>Cancel</h2>
      <p>${planOf(u).keepsSongs ? 'Your songs stay up after your subscription ends.'
        : 'On the Artist plan your songs are taken down when the subscription ends. Upgrade first to keep them up.'}</p>
      <form method="post" action="/billing/cancel">${csrf(ctx)}
        <label class="check"><input type="checkbox" name="confirm" required> I understand. Cancel on ${day(u.paid_until)}.</label>
        <button class="danger">Cancel subscription</button></form>`}
  </section>`);
});
route('POST', '/billing', user, (ctx) => {
  const problem = requestPlan(ctx.user.id, field(ctx.form, 'plan'), Number(ctx.form.get('extra') || 0));
  if (problem) return ctx.redirect('/billing', problem, 'error');
  ctx.redirect('/billing', 'Plan requested.');
});
route('POST', '/billing/cancel', user, (ctx) => {
  if (!ctx.form.get('confirm')) fail(400, 'Tick the box to confirm.');
  run("UPDATE users SET cancel_at_end=1, requested_plan=NULL, requested_extra=0 WHERE id=? AND sub_status='active'", ctx.user.id);
  ctx.redirect('/billing', 'Your subscription will not renew.');
});

/* ---------- royalties & contracts ---------- */
route('GET', '/royalties', user, (ctx) => {
  const rows = all(`SELECT s.*, r.title, a.name artist FROM statements s JOIN releases r ON r.id=s.release_id
    JOIN artists a ON a.id=r.artist_id JOIN labels l ON l.id=a.label_id WHERE l.user_id=? ORDER BY s.period DESC, s.id DESC`, ctx.user.id);
  ctx.page('Royalties', html`<section class="card"><h1>Royalty statements</h1>
    ${rows.length ? html`<table><thead><tr><th>Month</th><th>Song</th><th>Artist</th><th>Earned</th><th>Your rate</th><th>Your share</th></tr></thead>
    <tbody>${rows.map((s) => html`<tr><td>${s.period}</td><td>${s.title}</td><td>${s.artist}</td>
      <td>${money(s.gross_cents)}</td><td>${s.rate}%</td><td>${money(s.payout_cents)}</td></tr>`)}</tbody></table>`
    : html`<p class="muted">No statements yet.</p>`}</section>`);
});

const ownContract = (ctx) => get('SELECT * FROM contracts WHERE id=? AND user_id=?', ctx.params.id, ctx.user.id)
  ?? fail(404, 'Contract not found.');
route('GET', '/contracts/:id', user, (ctx) => {
  const c = ownContract(ctx);
  ctx.page(c.title, html`<section class="narrow card"><h1>${c.title}</h1><p>${badge(c.status)} sent ${day(c.created)}</p>
    <div class="prose">${c.body}</div>
    ${c.status === 'sent' ? html`<form class="row" method="post" action="/contracts/${c.id}">${csrf(ctx)}
      <button class="button" name="answer" value="accepted">Accept</button>
      <button name="answer" value="declined">Decline</button></form>` : html`<p class="muted">Answered ${day(c.responded)}</p>`}
  </section>`);
});
route('POST', '/contracts/:id', user, (ctx) => {
  const c = ownContract(ctx);
  const answer = ctx.form.get('answer');
  if (!['accepted', 'declined'].includes(answer)) fail(400, 'Choose accept or decline.');
  run("UPDATE contracts SET status=?, responded=? WHERE id=? AND status='sent'", answer, now(), c.id);
  ctx.redirect(`/contracts/${c.id}`, 'Answer recorded.');
});
