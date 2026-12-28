import { get, all, run, now } from '../db.js';
import { route, html, day, field, HttpError, clientIp } from '../lib/web.js';
import { csrf, badge } from '../views.js';

export const addMessage = (ticketId, body, fromAdmin) => {
  run('INSERT INTO messages (ticket_id,from_admin,body,created) VALUES (?,?,?,?)', ticketId, fromAdmin ? 1 : 0, body, now());
  run('UPDATE tickets SET status=?, updated=? WHERE id=?', fromAdmin ? 'answered' : 'open', now(), ticketId);
};

export const thread = (ticketId) => all('SELECT * FROM messages WHERE ticket_id=? ORDER BY id', ticketId).map((m) => html`
  <div class="message ${m.from_admin && 'admin'}"><span class="muted">${m.from_admin ? 'Admin' : 'Customer'} · ${day(m.created)}</span>
    <div class="prose">${m.body}</div></div>`);

route('GET', '/support', {}, (ctx) => {
  const mine = ctx.user ? all('SELECT * FROM tickets WHERE user_id=? ORDER BY updated DESC', ctx.user.id) : [];
  ctx.page('Support', html`<section class="narrow card"><h1>Contact support</h1>
    <form method="post" action="/support">${csrf(ctx)}
      ${!ctx.user && html`<label>Your email <input type="email" name="email" required maxlength="200"></label>`}
      <label>Subject <input name="subject" required maxlength="150"></label>
      <label>How can we help? <textarea name="body" required maxlength="5000" rows="6"></textarea></label>
      <button class="button">Send to admins</button>
    </form></section>
    ${mine.length > 0 && html`<section class="narrow card"><h2>Your tickets</h2><ul>${mine.map((t) =>
      html`<li><a href="/support/${t.id}">${t.subject}</a> ${badge(t.status)}</li>`)}</ul></section>`}`);
});

const guestSends = new Map(); // ip -> timestamps, to slow down spam
route('POST', '/support', {}, (ctx) => {
  if (!ctx.user) {
    const ip = clientIp(ctx.req);
    const recent = (guestSends.get(ip) || []).filter((t) => t > Date.now() - 36e5);
    if (recent.length >= 5) throw new HttpError(429, 'Too many messages. Try again later.');
    guestSends.set(ip, [...recent, Date.now()]);
  }
  const email = ctx.user ? ctx.user.email : field(ctx.form, 'email').toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new HttpError(400, 'Enter a valid email.');
  const subject = field(ctx.form, 'subject', { max: 150 });
  const body = field(ctx.form, 'body', { max: 5000 });
  const id = Number(run('INSERT INTO tickets (user_id,email,subject,created,updated) VALUES (?,?,?,?,?)',
    ctx.user?.id ?? null, email, subject, now(), now()).lastInsertRowid);
  addMessage(id, body, false);
  if (ctx.user) return ctx.redirect(`/support/${id}`, 'Sent. An admin will reply here.');
  ctx.redirect('/support', 'Sent. An admin will reply by email.');
});

const ownTicket = (ctx) => {
  const t = get('SELECT * FROM tickets WHERE id=? AND user_id=?', ctx.params.id, ctx.user.id);
  if (!t) throw new HttpError(404, 'Ticket not found.');
  return t;
};
route('GET', '/support/:id', { auth: 'user' }, (ctx) => {
  const t = ownTicket(ctx);
  ctx.page(t.subject, html`<section class="narrow card"><h1>${t.subject}</h1><p>${badge(t.status)}</p>${thread(t.id)}
    <form method="post" action="/support/${t.id}">${csrf(ctx)}
      <label>Reply <textarea name="body" required maxlength="5000" rows="4"></textarea></label>
      <button class="button">Send reply</button></form></section>`);
});
route('POST', '/support/:id', { auth: 'user' }, (ctx) => {
  const t = ownTicket(ctx);
  addMessage(t.id, field(ctx.form, 'body', { max: 5000 }), false);
  ctx.redirect(`/support/${t.id}`, 'Reply sent.');
});
