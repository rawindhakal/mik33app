import { newUserProblem } from '../roles.js';
import { Router } from 'express';
import { db, getSetting } from '../db.js';
import { can } from '../perms.js';
import { authRequired } from '../middleware.js';
import { hashPassword, verifyPassword } from '../auth.js';
import { sendCredit, getCredit, LedgerError } from '../leveling.js';
import { pushAlert } from '../alerts.js';
import { writeLimiter } from '../security.js';

export const creditsRouter = Router();

const PIN_RE = /^\d{4,6}$/;

// Daily send cap keeps mivooCredit a gifting currency and stops it being traded for cash off-platform.
// 0 disables P2P transfers entirely. Admin-editable via PATCH /api/admin/settings (p2p_daily_limit).
export function p2pDailyLimit() {
  const raw = String(getSetting('p2p_daily_limit', '5000')).trim();
  const n = raw === '' ? NaN : Math.floor(Number(raw)); // blank means default, not "disabled"
  return Number.isFinite(n) && n >= 0 ? n : 5000;
}

function sentTodayBy(userId) {
  return db
    .prepare(
      `SELECT COALESCE(SUM(amount),0) AS s FROM transactions
       WHERE buyer_id = ? AND title = 'mikCredit transfer' AND date(created_at) = date('now')`
    )
    .get(userId).s;
}

// --- Transfer PIN (MPIN) Protection status & management ---------------------
creditsRouter.get('/pin', authRequired, (req, res) => {
  res.json({ hasPin: Boolean(req.user.transfer_pin) });
});

creditsRouter.post('/pin', authRequired, writeLimiter, (req, res) => {
  const { pin, currentPin, currentPassword, disable } = req.body || {};
  const hasExisting = Boolean(req.user.transfer_pin);

  // Verify identity when changing or disabling an existing PIN, or setting a new PIN.
  if (hasExisting) {
    const okPin = currentPin && verifyPassword(String(currentPin), req.user.transfer_pin);
    const okPass = currentPassword && verifyPassword(String(currentPassword), req.user.password_hash);
    if (!okPin && !okPass) {
      return res.status(403).json({ error: 'Enter your current MPIN or account password to confirm.' });
    }
  } else if (currentPassword && !verifyPassword(String(currentPassword), req.user.password_hash)) {
    return res.status(403).json({ error: 'Account password is incorrect.' });
  }

  if (disable) {
    db.prepare("UPDATE users SET transfer_pin = '' WHERE id = ?").run(req.user.id);
    return res.json({ ok: true, hasPin: false });
  }

  const cleanPin = String(pin || '').trim();
  if (!PIN_RE.test(cleanPin)) {
    return res.status(400).json({ error: 'MPIN must be 4 to 6 digits (numbers only).' });
  }

  db.prepare('UPDATE users SET transfer_pin = ? WHERE id = ?').run(hashPassword(cleanPin), req.user.id);
  res.json({ ok: true, hasPin: true });
});

// --- Daily-capped Peer-to-Peer mivooCredit transfer (mandatory MPIN safety) ------
creditsRouter.post('/transfer', authRequired, writeLimiter, (req, res) => {
  let { to, username, amount, pin } = req.body || {};
  const recipientKey = to ?? username;
  amount = Math.floor(Number(amount) || 0);
  if (amount <= 0) return res.status(400).json({ error: 'Amount must be positive' });
  const tooNew = newUserProblem(req.user, 'transfer');
  if (tooNew) return res.status(403).json({ error: tooNew, code: 'NEW_USER' });

  // Mandatory MPIN check for user-to-user safety
  if (!req.user.transfer_pin) {
    return res.status(403).json({
      error: 'Please set your 4–6 digit MPIN first to transfer credits safely.',
      pinSetupRequired: true,
    });
  }
  const supplied = String(pin || '').trim();
  if (!supplied) {
    return res.status(403).json({ error: 'Enter your MPIN to confirm this credit transfer.', pinRequired: true });
  }
  if (!verifyPassword(supplied, req.user.transfer_pin)) {
    return res.status(403).json({ error: 'Incorrect MPIN', pinRequired: true });
  }

  const cleanName = String(recipientKey || '').trim().replace(/^@/, '');
  const target = db
    .prepare('SELECT * FROM users WHERE id = ? OR username = ? COLLATE NOCASE OR display_name = ? COLLATE NOCASE')
    .get(typeof recipientKey === 'number' ? recipientKey : -1, cleanName, cleanName);
  if (!target) return res.status(404).json({ error: 'Recipient not found' });
  if (target.id === req.user.id) return res.status(400).json({ error: "You can't send to yourself" });
  if (target.is_bot) return res.status(400).json({ error: "You can't send to a bot" });
  if (getCredit(req.user.id) < amount) return res.status(400).json({ error: 'Not enough mivooCredit' });

  const cap = p2pDailyLimit();
  const already = sentTodayBy(req.user.id);
  if (!can(req.user, 'credits.unlimited') && already + amount > cap) {
    return res.status(429).json({
      error: cap === 0
        ? 'Credit transfers are disabled.'
        : `Daily transfer limit is ${cap.toLocaleString()} mivooCredit (you can still send ${Math.max(0, cap - already).toLocaleString()} today).`,
      dailyLimit: cap,
      sentToday: already,
    });
  }

  const from = req.user.username;
  try {
    sendCredit(req.user.id, target.id, amount, from, target.username);
    db.prepare(
      `INSERT INTO transactions (buyer_id, seller_id, item_id, title, amount)
       VALUES (?, ?, NULL, ?, ?)`
    ).run(req.user.id, target.id, 'mikCredit transfer', amount);
  } catch (e) {
    if (e instanceof LedgerError) return res.status(400).json({ error: e.message });
    throw e;
  }

  pushAlert(target.id, 'credit', {
    fromId: req.user.id,
    fromName: from,
    amount,
    message: `💳 @${from} sent you ${amount.toLocaleString()} mivooCredit!`,
  });
  res.json({ ok: true, mikCredit: getCredit(req.user.id) });
});

// Current user's transfer allowance (daily limit + MPIN status).
creditsRouter.get('/limit', authRequired, (req, res) => {
  res.json({
    unlimited: false,
    dailyLimit: p2pDailyLimit(),
    sentToday: sentTodayBy(req.user.id),
    hasPin: Boolean(req.user.transfer_pin),
  });
});

// Own mivooCredit ledger, newest first. Pass the returned nextBefore to get the following page.
creditsRouter.get('/history', authRequired, (req, res) => {
  const limit = Math.min(50, Math.max(1, Math.floor(Number(req.query.limit)) || 30));
  const before = Math.floor(Number(req.query.before)) || Number.MAX_SAFE_INTEGER;
  const sign = { in: 'AND amount > 0', out: 'AND amount < 0' }[req.query.type] || '';
  const history = db
    .prepare(`SELECT id, amount, reason, created_at FROM credit_log WHERE user_id = ? AND id < ? ${sign} ORDER BY id DESC LIMIT ?`)
    .all(req.user.id, before, limit);
  const totals = db
    .prepare(
      `SELECT COALESCE(SUM(CASE WHEN amount > 0 THEN amount END), 0) AS received,
              COALESCE(-SUM(CASE WHEN amount < 0 THEN amount END), 0) AS spent
       FROM credit_log WHERE user_id = ? AND created_at > datetime('now','-30 days')`
    )
    .get(req.user.id);
  res.json({
    history,
    nextBefore: history.length === limit ? history[history.length - 1].id : null,
    balance: getCredit(req.user.id),
    month: totals,
  });
});
