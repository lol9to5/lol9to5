import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import net from 'node:net';

process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), 'label-test-'));
const { createServer } = await import('../server.js');
const db = await import('../db.js');
const billing = await import('../lib/billing.js');

let server, base;
before(async () => {
  server = createServer();
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); server.closeAllConnections(); rmSync(process.env.DATA_DIR, { recursive: true, force: true }); });

// A minimal browser: keeps the session cookie and sends the CSRF token.
function client() {
  let cookie = '', token = '';
  const call = async (url, data) => {
    let body;
    if (data) {
      body = data instanceof FormData ? data : new URLSearchParams(data);
      if (token) body.set('csrf', token);
    }
    const res = await fetch(base + url, { method: data ? 'POST' : 'GET', body, redirect: 'manual', headers: { cookie } });
    const set = res.headers.get('set-cookie');
    if (set) { cookie = set.split(';')[0]; token = ''; }
    const text = await res.text();
    token = /name="csrf" value="(\w+)"/.exec(text)?.[1] ?? token;
    return { status: res.status, text, location: res.headers.get('location') };
  };
  return call;
}
async function signup(email) {
  const c = client();
  assert.equal((await c('/signup', { name: 'T', email, password: 'test-password-1' })).status, 303);
  await c('/dashboard');
  return { c, id: db.get('SELECT id FROM users WHERE email=?', email).id };
}
const activate = (id, plan, extra = 0) => {
  assert.equal(billing.requestPlan(id, plan, extra), null);
  assert.equal(billing.recordPayment(id), null);
};
const labelOf = (id) => db.get('SELECT id FROM labels WHERE user_id=?', id).id;
const statusOf = (userId) => db.get(`SELECT r.status FROM releases r JOIN artists a ON a.id=r.artist_id
  JOIN labels l ON l.id=a.label_id WHERE l.user_id=?`, userId).status;

function releaseForm(artistId, audio = 'RIFF0000WAVEdata') {
  const f = new FormData();
  for (const [k, v] of Object.entries({ artist_id: artistId, title: '<script>x</script>', genre: 'Pop', release_date: '2027-02-01' })) f.set(k, v);
  f.set('cover', new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2])]), 'c.png');
  f.set('audio', new Blob([audio]), 'a.wav');
  return f;
}

test('pricing page shows all four plans', async () => {
  const { text } = await client()('/');
  for (const price of ['$2.19', '$3.49', '$6.99', '$10.75', '90%', '95%', 'Songs come down']) assert.ok(text.includes(price), price);
});

test('smooth scroll files are served', async () => {
  for (const url of ['/lenis.js', '/lenis.css', '/scroll.js', '/gsap.js', '/ScrollTrigger.js', '/animations.js', '/logo.png', '/field.js', '/reel.js', '/favicon.png', '/jost-latin.woff2', '/jost-latin-ext.woff2']) assert.equal((await client()(url)).status, 200, url);
});

test('no features without a confirmed payment', async () => {
  const { c, id } = await signup('free@example.test');
  assert.equal((await c('/artists', { label_id: labelOf(id), name: 'A' })).status, 403);
  await c('/billing', { plan: 'max', extra: '0' });
  assert.equal((await c('/artists', { label_id: labelOf(id), name: 'A' })).status, 403);
});

test('artist plan: 3 artists, fixed label name', async () => {
  const { c, id } = await signup('solo@example.test');
  activate(id, 'artist');
  for (const name of ['a', 'b', 'c']) assert.equal((await c('/artists', { label_id: labelOf(id), name })).status, 303);
  assert.equal((await c('/artists', { label_id: labelOf(id), name: 'd' })).status, 403);
  assert.equal((await c(`/labels/${labelOf(id)}`, { name: 'Mine' })).status, 403);
  assert.equal((await c('/labels', { name: 'Two' })).status, 403);
});

test('label extra slots and business label limit', async () => {
  const { c, id } = await signup('lab@example.test');
  activate(id, 'label', 2);
  assert.equal(billing.artistLimit(db.get('SELECT * FROM users WHERE id=?', id)), 17);
  assert.equal(billing.monthlyPrice('label', 2), 549);
  activate(id, 'business');
  assert.equal((await c('/labels', { name: 'Two' })).status, 303);
  assert.equal((await c('/labels', { name: 'Three' })).status, 303);
  assert.equal((await c('/labels', { name: 'Four' })).status, 403);
  assert.match(billing.requestPlan(id, 'label', 0), /3 labels/);
});

test('releases, takedowns, privacy, royalties and escaping', async () => {
  const owner = await signup('rel@example.test');
  activate(owner.id, 'artist');
  await owner.c('/artists', { label_id: labelOf(owner.id), name: 'Singer' });
  const artist = db.get('SELECT id FROM artists WHERE name=?', 'Singer').id;
  assert.equal((await owner.c('/releases', releaseForm(artist, 'not audio'))).status, 400);
  assert.equal((await owner.c('/releases', releaseForm(artist))).status, 303);
  const rel = db.get('SELECT id FROM releases').id;

  const page = (await owner.c('/dashboard')).text;
  assert.ok(!page.includes('<script>x'));

  const other = await signup('nosy@example.test');
  activate(other.id, 'max');
  for (const url of [`/releases/${rel}`, `/releases/${rel}/audio`]) assert.equal((await other.c(url)).status, 404);
  assert.equal((await other.c('/releases', releaseForm(artist))).status, 404);
  assert.equal((await other.c('/admin')).status, 403);
  assert.equal((await other.c(`/admin/releases/${rel}`, { status: 'live' })).status, 403);

  const boss = await signup('boss@example.test');
  db.run("UPDATE users SET role='admin' WHERE id=?", boss.id);
  await boss.c('/admin');
  assert.equal((await boss.c(`/admin/releases/${rel}`, { status: 'live', admin_note: '' })).status, 303);
  assert.equal((await boss.c(`/admin/releases/${rel}/statement`, { period: '2027-03', gross: '10.00' })).status, 303);
  assert.ok((await owner.c('/royalties')).text.includes('$9.00'));

  billing.endSubscription(owner.id);
  assert.equal(statusOf(owner.id), 'takedown_pending');
  activate(owner.id, 'label');
  assert.equal(statusOf(owner.id), 'live');
  billing.endSubscription(owner.id);
  assert.equal(statusOf(owner.id), 'live', 'Label plan songs stay up');
});

test('uploads are stored intact, and rejected ones leave nothing behind', async () => {
  const { c, id } = await signup('files@example.test');
  activate(id, 'label');
  await c('/artists', { label_id: labelOf(id), name: 'F' });
  const artist = db.get('SELECT id FROM artists WHERE name=?', 'F').id;
  const audio = 'RIFF0000WAVE' + 'x'.repeat(3 * 1024 * 1024);
  assert.equal((await c('/releases', releaseForm(artist, audio))).status, 303);
  const saved = db.get('SELECT audio_file f FROM releases WHERE artist_id=?', artist).f;
  assert.equal(readFileSync(path.join(db.UPLOAD_DIR, saved), 'utf8'), audio);
  const before = readdirSync(db.UPLOAD_DIR).length;
  assert.equal((await c('/releases', releaseForm(artist, 'not audio'))).status, 400);
  const big = releaseForm(artist);
  big.set('cover', new Blob([new Uint8Array(11 * 1024 * 1024)]), 'c.png');
  assert.equal((await c('/releases', big)).status, 413);
  assert.equal(readdirSync(db.UPLOAD_DIR).length, before);
  assert.deepEqual(readdirSync(path.join(process.env.DATA_DIR, 'tmp')), []);
});

test('presave links are Max only', async () => {
  const { c, id } = await signup('presave@example.test');
  activate(id, 'business');
  await c('/artists', { label_id: labelOf(id), name: 'P' });
  await c('/releases', releaseForm(db.get('SELECT id FROM artists WHERE name=?', 'P').id));
  const rel = db.get('SELECT MAX(id) id FROM releases').id;
  assert.equal((await c(`/releases/${rel}/presave`, { spotify_url: '' })).status, 403);
  activate(id, 'max');
  assert.equal((await c(`/releases/${rel}/presave`, { spotify_url: 'javascript:alert(1)' })).status, 400);
  assert.equal((await c(`/releases/${rel}/presave`, { spotify_url: '' })).status, 303);
  const slug = db.get('SELECT presave_slug s FROM releases WHERE id=?', rel).s;
  assert.equal((await client()(`/p/${slug}`)).status, 404, 'hidden until approved');
  db.run("UPDATE releases SET status='approved' WHERE id=?", rel);
  const fan = client();
  assert.equal((await fan(`/p/${slug}`)).status, 200);
  assert.equal((await fan(`/p/${slug}`, { email: 'fan@example.test' })).status, 303);
});

test('expiry: grace period for late payment, none after cancelling', async () => {
  const { id } = await signup('exp@example.test');
  activate(id, 'artist');
  const set = (days, cancel) => db.run('UPDATE users SET paid_until=?, cancel_at_end=? WHERE id=?',
    new Date(Date.now() - days * 864e5).toISOString(), cancel, id);
  const status = () => db.get('SELECT sub_status s FROM users WHERE id=?', id).s;
  set(2, 0); billing.expireSubscriptions(); assert.equal(status(), 'active');
  set(2, 1); billing.expireSubscriptions(); assert.equal(status(), 'ended');
});

test('support tickets and cross-site posts', async () => {
  const { c } = await signup('help@example.test');
  await c('/support');
  const sent = await c('/support', { subject: 'Help', body: 'Please' });
  assert.match(sent.location, /^\/support\/\d+/);
  const other = await signup('other@example.test');
  assert.equal((await other.c(sent.location.split('?')[0])).status, 404);
  const res = await fetch(`${base}/support`, { method: 'POST', headers: { origin: 'https://evil.example' },
    body: new URLSearchParams({ email: 'a@b.co', subject: 's', body: 'b' }) });
  assert.equal(res.status, 403);
});

// Send bytes exactly as written, then hang up our side.
const raw = (text) => new Promise((done) => {
  let reply = '';
  const socket = net.connect(server.address().port, '127.0.0.1', () => socket.end(text));
  socket.on('data', (d) => { reply += d; });
  socket.on('error', () => {});
  socket.on('close', () => done(reply));
});

test('bad requests do not take the server down', async () => {
  assert.match(await raw('GET // HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n'), /^HTTP\/1.1 400/);
  await signup('cut@example.test');
  const login = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual',
    body: new URLSearchParams({ email: 'cut@example.test', password: 'test-password-1' }) });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const part = '--XX\r\nContent-Disposition: form-data; name="foo"; filename="a"\r\n\r\nabc';
  await raw(`POST /releases HTTP/1.1\r\nHost: x\r\nCookie: ${cookie}\r\nContent-Type: multipart/form-data; boundary=XX\r\n`
    + `Content-Length: ${part.length}\r\nConnection: close\r\n\r\n${part}`);
  await new Promise((r) => setTimeout(r, 200));
  assert.equal((await client()('/')).status, 200);
});

test('the upload route refuses bodies it would have to hold in memory', async () => {
  const { c, id } = await signup('plain@example.test');
  activate(id, 'artist');
  assert.equal((await c('/releases', { title: 'x' })).status, 415);
});

test('a payment does not undo a takedown an admin set by hand', async () => {
  const { c, id } = await signup('claim@example.test');
  activate(id, 'label');
  await c('/artists', { label_id: labelOf(id), name: 'Claimed' });
  await c('/releases', releaseForm(db.get('SELECT id FROM artists WHERE name=?', 'Claimed').id));
  const rel = db.get('SELECT MAX(id) id FROM releases').id;
  const boss = await signup('boss2@example.test');
  db.run("UPDATE users SET role='admin' WHERE id=?", boss.id);
  await boss.c('/admin');
  await boss.c(`/admin/releases/${rel}`, { status: 'live', admin_note: '' });
  await boss.c(`/admin/releases/${rel}`, { status: 'takedown_pending', admin_note: 'claim' });
  activate(id, 'label');
  assert.equal(db.get('SELECT status FROM releases WHERE id=?', rel).status, 'takedown_pending');

  const login = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual',
    body: new URLSearchParams({ email: 'claim@example.test', password: 'test-password-1' }) });
  const res = await fetch(`${base}/releases/${rel}/audio`, {
    headers: { cookie: login.headers.get('set-cookie').split(';')[0], range: 'bytes=0-3' } });
  assert.equal(res.status, 206);
  assert.equal(await res.text(), 'RIFF');
});
