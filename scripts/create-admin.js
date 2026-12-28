// Creates an admin, or promotes an existing account.  Usage: npm run admin
import { createInterface } from 'node:readline/promises';
import { get, run, now } from '../db.js';
import { hashPassword } from '../lib/web.js';
import { ensureLabel } from '../lib/billing.js';

const rl = createInterface({ input: process.stdin, output: process.stdout });
const email = (await rl.question('Admin email: ')).trim().toLowerCase();
const existing = get('SELECT id FROM users WHERE email=?', email);
if (existing) {
  run("UPDATE users SET role='admin' WHERE id=?", existing.id);
  console.log('Account promoted to admin.');
} else {
  const password = await rl.question('Password (10+ characters, visible as you type): ');
  if (password.length < 10) { console.error('Too short.'); process.exit(1); }
  const id = run("INSERT INTO users (email,name,pass,role,created) VALUES (?,?,?,'admin',?)",
    email, 'Admin', await hashPassword(password), now()).lastInsertRowid;
  ensureLabel(Number(id));
  console.log('Admin created.');
}
rl.close();
