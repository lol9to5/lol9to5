import { PLANS } from '../config.js';
import { get, all, run, now } from '../db.js';
import { route, html, money, day, field, HttpError } from '../lib/web.js';
import { recordPayment, endSubscription, monthlyPrice, planOf, isActive } from '../lib/billing.js';
import { csrf, badge, options } from '../views.js';
import { addMessage, thread } from './support.js';

const admin = { auth: 'admin' };
export const STATUSES = ['submitted', 'in_review', 'changes_needed', 'approved', 'delivered', 'live',
  'rejected', 'takedown_pending', 'taken_down'];
const TICKET_STATUSES = ['open', 'answered', 'closed'];

const log = (ctx, action) => run('INSERT INTO activity (admin_id,action,created) VALUES (?,?,?)', ctx.user.id, action, now());
const find = (table, id) => {
  const row = get(`SELECT * FROM ${table} WHERE id=?`, id); // table names are fixed strings below
  if (!row) throw new HttpError(404, 'Not found.');
  return row;
};
const nav = html`<nav class="tabs"><a href="/admin">Overview</a><a href="/admin/releases">Releases</a>
  <a href="/admin/users">Users</a><a href="/admin/tickets">Support</a></nav>`;

route('GET', '/admin', admin, (ctx) => {
  const count = (sql) => get(sql).n;
  const stats = [
    ['Payments to confirm', count('SELECT COUNT(*) n FROM users WHERE requested_plan IS NOT NULL'), '/admin/users'],
    ['Releases to review', count("SELECT COUNT(*) n FROM releases WHERE status IN ('submitted','in_review')"), '/admin/releases'],
    ['Takedowns to do', count("SELECT COUNT(*) n FROM releases WHERE status='takedown_pending'"), '/admin/releases?status=takedown_pending'],
    ['Open tickets', count("SELECT COUNT(*) n FROM tickets WHERE status='open'"), '/admin/tickets'],
  ];
  const activity = all('SELECT x.*, u.name FROM activity x JOIN users u ON u.id=x.admin_id ORDER BY x.id DESC LIMIT 20');
  ctx.page('Admin', html`<h1>Admin</h1>${nav}
    <div class="grid stats">${stats.map(([label, n, href]) => html`<a class="card" href="${href}">
      <span class="muted">${label}</span><strong>${n}</strong></a>`)}</div>
    <section class="card"><h2>Recent admin activity</h2><ul>${activity.map((a) =>
      html`<li>${day(a.created)} · ${a.name}: ${a.action}</li>`)}</ul></section>`);
});

route('GET', '/admin/releases', admin, (ctx) => {
  const status = ctx.url.searchParams.get('status');
  const rows = all(`SELECT r.*, a.name artist, l.name label, u.email, u.id user_id FROM releases r
    JOIN artists a ON a.id=r.artist_id JOIN labels l ON l.id=a.label_id JOIN users u ON u.id=l.user_id
    ${STATUSES.includes(status) ? 'WHERE r.status=?' : ''} ORDER BY r.id DESC`, ...(STATUSES.includes(status) ? [status] : []));
  ctx.page('Admin · Releases', html`<h1>Releases</h1>${nav}
    <p class="filters"><a href="/admin/releases">all</a> ${STATUSES.map((s) => html`<a href="/admin/releases?status=${s}">${s.replaceAll('_', ' ')}</a> `)}</p>
    ${rows.map((r) => html`<article class="card">
      <div class="row between"><h2>${r.title}</h2>${badge(r.status)}</div>
      <p>${r.artist} · ${r.label} · <a href="/admin/users/${r.user_id}">${r.email}</a><br>
        <span class="muted">${r.genre} · releases ${r.release_date} · <a href="/releases/${r.id}/cover">cover</a> ·
        <a href="/releases/${r.id}/audio">audio</a></span></p>
      <form class="row" method="post" action="/admin/releases/${r.id}">${csrf(ctx)}
        <select name="status" aria-label="Status">${options(STATUSES.map((s) => [s, s.replaceAll('_', ' ')]), r.status)}</select>
        <input name="admin_note" value="${r.admin_note}" maxlength="500" placeholder="Note the artist will see" aria-label="Note">
        <button>Save</button></form>
      <form class="row" method="post" action="/admin/releases/${r.id}/statement">${csrf(ctx)}
        <input type="month" name="period" required aria-label="Month">
        <input type="number" name="gross" min="0" step="0.01" required placeholder="Total earned ($)" aria-label="Total earned in dollars">
        <button>Add royalty statement</button></form>
    </article>`)}
    ${!rows.length && html`<p class="muted">Nothing here.</p>`}`);
});

route('POST', '/admin/releases/:id', admin, (ctx) => {
  const r = find('releases', ctx.params.id);
  const status = field(ctx.form, 'status');
  if (!STATUSES.includes(status)) throw new HttpError(400, 'Unknown status.');
  run('UPDATE releases SET status=?, admin_note=?, prev_status=? WHERE id=?', status,
    field(ctx.form, 'admin_note', { max: 500, required: false }),
    // A takedown set by hand has no previous status, so a later payment won't undo it.
    status === 'takedown_pending' && r.status === 'takedown_pending' ? r.prev_status : null, r.id);
  log(ctx, `set "${r.title}" to ${status}`);
  ctx.redirect('/admin/releases', 'Release updated.');
});

route('POST', '/admin/releases/:id/statement', admin, (ctx) => {
  const r = find('releases', ctx.params.id);
  const owner = get(`SELECT u.* FROM users u JOIN labels l ON l.user_id=u.id JOIN artists a ON a.label_id=l.id
    WHERE a.id=?`, r.artist_id);
  const period = field(ctx.form, 'period', { max: 7 });
  const gross = Math.round(Number(field(ctx.form, 'gross', { max: 12 })) * 100);
  if (!/^\d{4}-\d{2}$/.test(period) || !Number.isSafeInteger(gross) || gross < 0) throw new HttpError(400, 'Check the month and amount.');
  if (!planOf(owner)) throw new HttpError(400, 'This user has never had a plan.');
  const rate = planOf(owner).royalty;
  run('INSERT INTO statements (release_id,period,gross_cents,rate,payout_cents,created) VALUES (?,?,?,?,?,?)',
    r.id, period, gross, rate, Math.floor(gross * rate / 100), now());
  log(ctx, `added ${money(gross)} statement for "${r.title}" (${period})`);
  ctx.redirect('/admin/releases', 'Statement added.');
});

route('GET', '/admin/users', admin, (ctx) => {
  const rows = all('SELECT * FROM users ORDER BY requested_plan IS NULL, id DESC');
  ctx.page('Admin · Users', html`<h1>Users</h1>${nav}<section class="card"><table>
    <thead><tr><th>Name</th><th>Email</th><th>Plan</th><th>Status</th><th>Requested</th></tr></thead>
    <tbody>${rows.map((u) => html`<tr><td><a href="/admin/users/${u.id}">${u.name}</a></td><td>${u.email}</td>
      <td>${u.plan ? PLANS[u.plan].name : '—'}</td><td>${badge(u.sub_status)}</td>
      <td>${u.requested_plan && PLANS[u.requested_plan].name}</td></tr>`)}</tbody></table></section>`);
});

route('GET', '/admin/users/:id', admin, (ctx) => {
  const u = find('users', ctx.params.id);
  const roster = all(`SELECT l.name label, a.name artist FROM labels l LEFT JOIN artists a ON a.label_id=l.id
    WHERE l.user_id=? ORDER BY l.id, a.name`, u.id);
  const contracts = all('SELECT * FROM contracts WHERE user_id=? ORDER BY id DESC', u.id);
  const next = u.requested_plan || u.plan;
  const nextExtra = u.requested_plan ? u.requested_extra : u.extra_artists;
  ctx.page(`Admin · ${u.name}`, html`<h1>${u.name}</h1>${nav}
    <section class="card"><p>${u.email} · joined ${day(u.created)}</p>
      <p>Current: ${u.plan ? PLANS[u.plan].name : 'none'} ${badge(u.sub_status)} ${u.paid_until && html`paid until ${day(u.paid_until)}`}
        ${u.cancel_at_end ? ' (cancelling)' : ''}</p>
      ${next ? html`<form method="post" action="/admin/users/${u.id}/payment">${csrf(ctx)}
        <button class="button">Payment received: ${PLANS[next].name}, ${money(monthlyPrice(next, nextExtra))}, 1 month</button></form>`
        : html`<p class="muted">No plan requested yet.</p>`}
      ${isActive(u) && html`<form method="post" action="/admin/users/${u.id}/end">${csrf(ctx)}
        <label class="check"><input type="checkbox" name="confirm" required> End now${!planOf(u).keepsSongs && ' (queues their songs for takedown)'}</label>
        <button class="danger">End subscription</button></form>`}
    </section>
    <section class="card"><h2>Roster</h2><ul>${roster.map((x) => html`<li>${x.label}: ${x.artist ?? 'no artists'}</li>`)}</ul></section>
    <section class="card"><h2>Contracts</h2><ul>${contracts.map((c) => html`<li>${c.title} ${badge(c.status)}</li>`)}</ul>
      ${planOf(u)?.contracts && isActive(u) ? html`<form method="post" action="/admin/users/${u.id}/contract">${csrf(ctx)}
        <label>Title <input name="title" required maxlength="150"></label>
        <label>Contract text <textarea name="body" required maxlength="30000" rows="10"></textarea></label>
        <button>Send contract</button></form>` : html`<p class="muted">Custom contracts need an active Max plan.</p>`}
    </section>`);
});

route('POST', '/admin/users/:id/payment', admin, (ctx) => {
  const u = find('users', ctx.params.id);
  if (!u.requested_plan && !u.plan) throw new HttpError(400, 'No plan requested.');
  const problem = recordPayment(u.id);
  if (problem) return ctx.redirect(`/admin/users/${u.id}`, problem, 'error');
  log(ctx, `recorded payment for ${u.email}`);
  ctx.redirect(`/admin/users/${u.id}`, 'Payment recorded.');
});
route('POST', '/admin/users/:id/end', admin, (ctx) => {
  const u = find('users', ctx.params.id);
  if (!ctx.form.get('confirm')) throw new HttpError(400, 'Tick the box to confirm.');
  endSubscription(u.id);
  log(ctx, `ended subscription for ${u.email}`);
  ctx.redirect(`/admin/users/${u.id}`, 'Subscription ended.');
});
route('POST', '/admin/users/:id/contract', { auth: 'admin', limit: 256 * 1024 }, (ctx) => {
  const u = find('users', ctx.params.id);
  if (!isActive(u) || !planOf(u).contracts) throw new HttpError(400, 'Custom contracts need an active Max plan.');
  const title = field(ctx.form, 'title', { max: 150 });
  run('INSERT INTO contracts (user_id,title,body,created) VALUES (?,?,?,?)', u.id, title,
    field(ctx.form, 'body', { max: 30000 }), now());
  log(ctx, `sent contract "${title}" to ${u.email}`);
  ctx.redirect(`/admin/users/${u.id}`, 'Contract sent.');
});

route('GET', '/admin/tickets', admin, (ctx) => {
  const rows = all("SELECT * FROM tickets ORDER BY status='closed', status='answered', updated DESC");
  ctx.page('Admin · Support', html`<h1>Support</h1>${nav}<section class="card"><table>
    <thead><tr><th>Subject</th><th>From</th><th>Updated</th><th>Status</th></tr></thead>
    <tbody>${rows.map((t) => html`<tr><td><a href="/admin/tickets/${t.id}">${t.subject}</a></td><td>${t.email}</td>
      <td>${day(t.updated)}</td><td>${badge(t.status)}</td></tr>`)}</tbody></table></section>`);
});
route('GET', '/admin/tickets/:id', admin, (ctx) => {
  const t = find('tickets', ctx.params.id);
  ctx.page(`Admin · ${t.subject}`, html`<h1>${t.subject}</h1>${nav}<section class="card">
    <p>${t.email} ${badge(t.status)}</p>
    ${!t.user_id && html`<p class="notice">Sent by a visitor without an account. They can't see replies here, so email them directly.</p>`}
    ${thread(t.id)}
    <form method="post" action="/admin/tickets/${t.id}">${csrf(ctx)}
      <label>Reply <textarea name="body" maxlength="5000" rows="4"></textarea></label>
      <label>Status <select name="status">${options(TICKET_STATUSES.map((s) => [s, s]), t.user_id ? 'answered' : t.status)}</select></label>
      <button class="button">Save</button></form></section>`);
});
route('POST', '/admin/tickets/:id', admin, (ctx) => {
  const t = find('tickets', ctx.params.id);
  const status = field(ctx.form, 'status');
  if (!TICKET_STATUSES.includes(status)) throw new HttpError(400, 'Unknown status.');
  const body = field(ctx.form, 'body', { max: 5000, required: false });
  if (body) addMessage(t.id, body, true);
  run('UPDATE tickets SET status=?, updated=? WHERE id=?', status, now(), t.id);
  log(ctx, `updated ticket "${t.subject}"`);
  ctx.redirect(`/admin/tickets/${t.id}`, 'Ticket updated.');
});
