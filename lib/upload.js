// Multipart uploads, streamed to disk so a large song never has to fit in memory.
import { createWriteStream, mkdirSync, rmSync } from 'node:fs';
import { unlink } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import busboy from 'busboy';
import { DATA_DIR } from '../db.js';
import { HttpError } from './web.js';

const TMP = path.join(DATA_DIR, 'tmp'); // same disk as uploads, so finished files can simply be moved
rmSync(TMP, { recursive: true, force: true }); // leftovers from a crash
mkdirSync(TMP, { recursive: true });

/**
 * limits: biggest size in MB for each file field, e.g. { cover: 10, audio: 100 }.
 * Returns { get(name), cleanup() }. Text fields are strings; files are { path, size, head }.
 */
export function readUpload(req, limit, limits) {
  return new Promise((resolve, reject) => {
    const values = new Map(), written = [], writes = [];
    let failed = false, total = 0, parser;

    const cleanup = async () => {
      await Promise.allSettled(writes);
      await Promise.all(written.map((file) => unlink(file).catch(() => {})));
    };
    const fail = (err) => {
      if (failed) return;
      failed = true;
      req.unpipe(parser);
      req.resume(); // discard the rest so the error page can still be sent
      parser?.destroy();
      if (err.code === 'ENOSPC') err = new HttpError(507, 'The server is out of storage. Please contact support.');
      cleanup().then(() => reject(err));
    };
    const tooLarge = () => fail(new HttpError(413, 'That upload is too large.'));

    if (Number(req.headers['content-length']) > limit) return tooLarge();
    try {
      parser = busboy({ headers: req.headers, limits: { fields: 20, fieldSize: 4096, files: Object.keys(limits).length, parts: 30 } });
    } catch { return fail(new HttpError(400, 'Could not read that form.')); }

    parser.on('field', (name, value, info) => {
      if (info.valueTruncated) return tooLarge();
      values.set(name, value);
    });
    parser.on('file', (name, stream) => {
      stream.on('error', () => {}); // a cut-off upload errors every file stream, including ignored ones
      if (failed || !Object.hasOwn(limits, name) || values.has(name)) return stream.resume();
      const file = { path: path.join(TMP, randomBytes(16).toString('hex')), size: 0, head: Buffer.alloc(0) };
      values.set(name, file);
      written.push(file.path);
      stream.on('data', (chunk) => {
        if (file.head.length < 16) file.head = Buffer.concat([file.head, chunk.subarray(0, 16 - file.head.length)]);
        file.size += chunk.length;
        if (file.size > limits[name] * 1024 * 1024) fail(new HttpError(413, `The ${name} file is over ${limits[name]} MB.`));
      });
      writes.push(pipeline(stream, createWriteStream(file.path)).catch(fail));
    });
    for (const event of ['filesLimit', 'fieldsLimit', 'partsLimit']) parser.on(event, tooLarge);
    parser.on('error', () => fail(new HttpError(400, 'Could not read that form.')));
    parser.on('close', async () => {
      await Promise.all(writes);
      if (!failed) resolve({ get: (name) => values.get(name) ?? null, cleanup });
    });

    req.on('data', (chunk) => { total += chunk.length; if (total > limit) tooLarge(); });
    req.on('close', () => { if (!req.complete) fail(new HttpError(400, 'The upload was interrupted.')); });
    req.pipe(parser);
  });
}
