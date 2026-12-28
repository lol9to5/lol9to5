// Subscription rules. No web code in here, so a future API can reuse it.
import { PLANS, EXTRA_ARTIST_PRICE, GRACE_DAYS, SITE_NAME } from '../config.js';
import { get, all, run } from '../db.js';

export const isActive = (u) => u.sub_status === 'active';
export const planOf = (u) => PLANS[u.plan] ?? null;
export const monthlyPrice = (plan, extra = 0) => PLANS[plan].price + extra * EXTRA_ARTIST_PRICE;

export const usage = (userId) => ({
  labels: get('SELECT COUNT(*) n FROM labels WHERE user_id=?', userId).n,
  artists: get('SELECT COUNT(*) n FROM artists a JOIN labels l ON l.id=a.label_id WHERE l.user_id=?', userId).n,
});

export const artistLimit = (u) => (planOf(u) ? planOf(u).artists + (planOf(u).extraArtists ? u.extra_artists : 0) : 0);

/** Why this account can't move to a plan, or null if it can. */
export function planProblem(userId, plan, extra) {
  const p = PLANS[plan];
  if (!p) return 'Pick a plan.';
  if (!Number.isInteger(extra) || extra < 0 || extra > 1000) return 'Extra artists must be between 0 and 1000.';
  const used = usage(userId);
  const limit = p.artists + (p.extraArtists ? extra : 0);
  if (used.artists > limit) return `You have ${used.artists} artists; ${p.name} would allow ${limit}. Remove some or add extra slots.`;
  if (used.labels > p.labels) return `You have ${used.labels} labels; ${p.name} allows ${p.labels}.`;
  return null;
}

export function ensureLabel(userId) {
  if (!get('SELECT id FROM labels WHERE user_id=?', userId)) {
    run('INSERT INTO labels (user_id, name) VALUES (?,?)', userId, SITE_NAME);
  }
}

export function requestPlan(userId, plan, extra) {
  const slots = PLANS[plan]?.extraArtists ? extra : 0;
  const problem = planProblem(userId, plan, slots);
  if (problem) return problem;
  run(`UPDATE users SET requested_plan=?, requested_extra=?,
       sub_status=CASE WHEN sub_status='none' THEN 'pending' ELSE sub_status END WHERE id=?`, plan, slots, userId);
  return null;
}

const addMonth = (from) => {
  const d = new Date(from);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + 1);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d.toISOString();
};

/** Admin confirms payment: applies any requested plan and pays one more month. */
export function recordPayment(userId, at = new Date()) {
  const u = get('SELECT * FROM users WHERE id=?', userId);
  const changing = Boolean(u.requested_plan);
  const plan = u.requested_plan || u.plan;
  const extra = changing ? u.requested_extra : u.extra_artists;
  const problem = planProblem(userId, plan, extra);
  if (problem) return problem;
  // A renewal stacks on the time already paid for; a plan change starts a fresh month.
  const stack = !changing && isActive(u) && u.paid_until > at.toISOString();
  run(`UPDATE users SET plan=?, extra_artists=?, sub_status='active', paid_until=?,
       requested_plan=NULL, requested_extra=0, cancel_at_end=0 WHERE id=?`,
    plan, extra, addMonth(stack ? u.paid_until : at), userId);
  // Coming back (or upgrading) cancels removals that haven't happened yet.
  run(`UPDATE releases SET status=prev_status, prev_status=NULL WHERE status='takedown_pending' AND prev_status IS NOT NULL
       AND artist_id IN (SELECT a.id FROM artists a JOIN labels l ON l.id=a.label_id WHERE l.user_id=?)`, userId);
  return null;
}

export function endSubscription(userId) {
  const u = get('SELECT * FROM users WHERE id=?', userId);
  if (!isActive(u)) return;
  run("UPDATE users SET sub_status='ended', cancel_at_end=0 WHERE id=?", userId);
  if (planOf(u).keepsSongs) return;
  run(`UPDATE releases SET prev_status=status, status='takedown_pending'
       WHERE status NOT IN ('rejected','taken_down','takedown_pending')
       AND artist_id IN (SELECT a.id FROM artists a JOIN labels l ON l.id=a.label_id WHERE l.user_id=?)`, userId);
}

export function expireSubscriptions(at = new Date()) {
  const grace = new Date(at.getTime() - GRACE_DAYS * 864e5).toISOString();
  const due = all(`SELECT id FROM users WHERE sub_status='active'
    AND paid_until < CASE WHEN cancel_at_end=1 THEN ? ELSE ? END`, at.toISOString(), grace);
  for (const u of due) endSubscription(u.id);
  return due.length;
}
