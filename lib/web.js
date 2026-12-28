// Tiny web helpers: safe HTML, sessions, passwords, forms and routing.
import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { Readable } from 'node:stream';
import { get, run } from '../db.js';

const scryptAsync = promisify(scrypt);

/** html`` escapes every value unless it is itself the result of html``. */
class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
const esc = (v) => {
  if (v instanceof Safe) return v.s;
  if (Array.isArray(v)) return v.map(esc).join('');
  if (v === null || v === undefined || v === false) return '';
  return String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
};
export const html = (strings, ...values) =>
  new Safe(strings.reduce((out, s, i) => out + s + (i < values.length ? esc(values[i]) : ''), ''));

export const money = (cents) => `$${(cents / 100).toFixed(2)}`;
export const day = (iso) => (iso ? iso.slice(0, 10) : '—');

export async function hashPassword(password) {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${(await scryptAsync(password, salt, 64)).toString('hex')}`;
}
export async function checkPassword(password, stored) {
  const [salt, hash] = stored.split(':');
  return timingSafeEqual(await scryptAsync(password, Buffer.from(salt, 'hex'), 64), Buffer.from(hash, 'hex'));
}

const sha = (s) => createHash('sha256').update(s).digest('hex');
const cookieFlags = `Path=/; HttpOnly; SameSite=Lax${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`;
const sessionToken = (req) => /(?:^|;\s*)sid=([a-f0-9]{64})/.exec(req.headers.cookie || '')?.[1];

export function loadSession(req) {
  const token = sessionToken(req);
  if (!token) return {};
  const s = get('SELECT * FROM sessions WHERE token=? AND expires>?', sha(token), Date.now());
  return s ? { user: get('SELECT * FROM users WHERE id=?', s.user_id), csrf: s.csrf } : {};
}
export function startSession(res, userId) {
  const token = randomBytes(32).toString('hex');
  run('DELETE FROM sessions WHERE expires<?', Date.now());
  run('INSERT INTO sessions VALUES (?,?,?,?)', sha(token), userId, randomBytes(24).toString('hex'), Date.now() + 14 * 864e5);
  res.setHeader('Set-Cookie', `sid=${token}; Max-Age=${14 * 86400}; ${cookieFlags}`);
}
export function endSession(req, res) {
  const token = sessionToken(req);
  if (token) run('DELETE FROM sessions WHERE token=?', sha(token));
  res.setHeader('Set-Cookie', `sid=; Max-Age=0; ${cookieFlags}`);
}

// Behind a host's proxy every connection looks the same, so read the visitor's address from the header.
export const clientIp = (req) =>
  (process.env.TRUST_PROXY && req.headers['x-forwarded-for']?.split(',')[0].trim()) || req.socket.remoteAddress;

export class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }

export function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return req.headers['sec-fetch-site'] !== 'cross-site';
  try { return new URL(origin).host === req.headers.host; } catch { return false; }
}

export async function readForm(req, limit) {
  const chunks = [];
  let size = 0;
  if (Number(req.headers['content-length']) > limit) throw new HttpError(413, 'That upload is too large.');
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new HttpError(413, 'That upload is too large.');
    chunks.push(chunk);
  }
  try {
    return await new Request('http://local/', {
      method: 'POST', headers: { 'content-type': req.headers['content-type'] || '' },
      body: Readable.toWeb(Readable.from(chunks)), duplex: 'half',
    }).formData();
  } catch { throw new HttpError(400, 'Could not read that form.'); }
}

/** Read a trimmed text field, enforcing a maximum length. */
export function field(form, name, { max = 200, required = true } = {}) {
  const raw = form.get(name);
  const value = typeof raw === 'string' ? raw.trim() : '';
  if (required && !value) throw new HttpError(400, `Please fill in "${name.replaceAll('_', ' ')}".`);
  if (value.length > max) throw new HttpError(400, `"${name.replaceAll('_', ' ')}" is too long.`);
  return value;
}

const routes = [];
/** opts: auth: 'user' | 'admin', limit: max body bytes */
export function route(method, pattern, opts, handler) {
  const regex = new RegExp(`^${pattern.replace(/:(\w+)/g, '(?<$1>[\\w-]+)')}$`);
  routes.push({ method, regex, opts, handler });
}
export function match(method, pathname) {
  for (const r of routes) {
    if (r.method !== method) continue;
    const m = r.regex.exec(pathname);
    if (m) return { ...r, params: m.groups || {} };
  }
  return null;
}
