import http from 'node:http';
import { pipeline } from 'node:stream';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { UPLOAD_DIR } from './db.js';
import { match, loadSession, readForm, sameOrigin, html, HttpError } from './lib/web.js';
import { expireSubscriptions } from './lib/billing.js';
import { readUpload } from './lib/upload.js';
import { layout } from './views.js';
import { HERO_VIDEO } from './routes/public.js';
import './routes/dashboard.js';
import './routes/support.js';
import './routes/admin.js';

const read = (file) => readFileSync(new URL(file, import.meta.url));
const ASSETS = {
  '/style.css': ['text/css', read('./public/style.css')],
  '/gsap.js': ['text/javascript', read('./node_modules/gsap/dist/gsap.min.js')],
  '/ScrollTrigger.js': ['text/javascript', read('./node_modules/gsap/dist/ScrollTrigger.min.js')],
  '/animations.js': ['text/javascript', read('./public/animations.js')],
  '/jost-latin.woff2': ['font/woff2', read('./node_modules/@fontsource/jost/files/jost-latin-700-normal.woff2')],
  '/jost-latin-ext.woff2': ['font/woff2', read('./node_modules/@fontsource/jost/files/jost-latin-ext-700-normal.woff2')],
  '/logo.png': ['image/png', read('./public/logo.png')],
  '/reel.js': ['text/javascript', read('./public/reel.js')],
  '/field.js': ['text/javascript', read('./public/field.js')],
  '/favicon.png': ['image/png', read('./public/favicon.png')],
  '/scroll.js': ['text/javascript', read('./public/scroll.js')],
  '/lenis.js': ['text/javascript', read('./node_modules/lenis/dist/lenis.min.js')],
  '/lenis.css': ['text/css', read('./node_modules/lenis/dist/lenis.css')],
};
const TYPES = { '.jpg': 'image/jpeg', '.png': 'image/png', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.flac': 'audio/flac' };

// Browsers (Safari especially) fetch audio and video in pieces, so honour Range requests.
function sendFile(req, res, file, type) {
  const { size } = statSync(file);
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  let start = 0, end = size - 1, status = 200;
  if (range && (range[1] || range[2])) {
    start = range[1] ? Number(range[1]) : Math.max(size - Number(range[2]), 0);
    if (range[1] && range[2]) end = Math.min(Number(range[2]), size - 1);
    if (start > end) return res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end();
    res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
    status = 206;
  }
  res.writeHead(status, { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1 });
  pipeline(createReadStream(file, { start, end }), res, () => {}); // closes the file if the visitor leaves
}

async function handle(req, res) {
  let url;
  try { url = new URL(req.url, 'http://local'); } catch { return res.writeHead(400).end('Bad request'); }
  res.setHeader('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'");
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  if (url.pathname === '/hero.mp4' && existsSync(HERO_VIDEO)) return sendFile(req, res, HERO_VIDEO, 'video/mp4');
  if (Object.hasOwn(ASSETS, url.pathname)) {
    const [type, body] = ASSETS[url.pathname];
    return res.writeHead(200, { 'Content-Type': type }).end(body);
  }

  const ctx = {
    req, res, url, ...loadSession(req),
    notice: url.searchParams.get('notice')?.slice(0, 200),
    error: url.searchParams.get('error')?.slice(0, 200),
    send: (page, status = 200) => res.writeHead(status, {
      'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }).end(String(page)),
    page: (title, body) => ctx.send(layout(ctx, title, body)),
    redirect: (to, notice, kind = 'notice') => {
      const next = notice ? `${to}${to.includes('?') ? '&' : '?'}${kind}=${encodeURIComponent(notice)}` : to;
      res.writeHead(303, { Location: next }).end();
    },
    file: (name) => {
      const file = path.join(UPLOAD_DIR, path.basename(name));
      if (!existsSync(file)) throw new HttpError(404, 'File not found.');
      sendFile(req, res, file, TYPES[path.extname(file)]);
    },
  };

  try {
    const r = match(req.method === 'HEAD' ? 'GET' : req.method, url.pathname);
    if (!r) throw new HttpError(404, 'Page not found.');
    if (r.opts.auth && !ctx.user) return ctx.redirect('/login', 'Please log in first.');
    if (r.opts.auth === 'admin' && ctx.user.role !== 'admin') throw new HttpError(403, 'Admins only.');
    ctx.params = r.params;
    if (req.method === 'POST') {
      if (!sameOrigin(req)) throw new HttpError(403, 'Request blocked.');
      const limit = r.opts.limit ?? 64 * 1024;
      // Upload routes accept nothing else: any other body would be held in memory.
      if (r.opts.files && !/^multipart\/form-data\b/i.test(req.headers['content-type'] || '')) {
        throw new HttpError(415, 'Please send this from the upload form.');
      }
      ctx.form = r.opts.files ? await readUpload(req, limit, r.opts.files) : await readForm(req, limit);
      if (ctx.user && ctx.form.get('csrf') !== ctx.csrf) throw new HttpError(403, 'Your session expired. Reload and try again.');
    }
    await r.handler(ctx);
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 500;
    if (status === 500) console.error(err);
    if (res.headersSent) return res.end();
    ctx.send(layout(ctx, 'Oops', html`<section class="narrow card"><h1>${status}</h1>
      <p>${status === 500 ? 'Something went wrong on our side.' : err.message}</p>
      <p><a href="/">Back to the home page</a></p></section>`), status);
  } finally {
    await ctx.form?.cleanup?.(); // removes any uploaded file that wasn't kept
  }
}

export function createServer() {
  expireSubscriptions();
  const timer = setInterval(expireSubscriptions, 60 * 60 * 1000);
  timer.unref();
  // Last line of defence: one bad request must never take the whole site down.
  const safely = (req, res) => handle(req, res).catch((err) => {
    console.error(err);
    if (!res.headersSent) res.writeHead(500);
    res.end();
  });
  return http.createServer(safely).on('close', () => clearInterval(timer));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 3000;
  createServer().listen(port, process.env.HOST || '127.0.0.1', () => console.log(`http://localhost:${port}`));
}
