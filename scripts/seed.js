// Demo accounts for trying the site on your own computer. Refuses to touch a database with users in it.
import { get, run, now, DATA_DIR } from '../db.js';
import { hashPassword } from '../lib/web.js';
import { ensureLabel, requestPlan } from '../lib/billing.js';

if (process.env.NODE_ENV === 'production' || get('SELECT 1 x FROM users')) {
  console.error(`Not seeding: ${DATA_DIR} already has users, or this is production.`);
  process.exit(1);
}
export const DEMO_PASSWORD = 'demo-password-123';
for (const [email, name, role] of [['admin@example.test', 'Demo Admin', 'admin'], ['artist@example.test', 'Demo Artist', 'user']]) {
  const id = Number(run('INSERT INTO users (email,name,pass,role,created) VALUES (?,?,?,?,?)',
    email, name, await hashPassword(DEMO_PASSWORD), role, now()).lastInsertRowid);
  ensureLabel(id);
  if (role === 'user') requestPlan(id, 'max', 0);
}
console.log(`Demo accounts: admin@example.test and artist@example.test, password ${DEMO_PASSWORD}`);
