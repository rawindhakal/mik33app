import { Router } from 'express';
import { db } from '../db.js';
import { authRequired } from '../middleware.js';
import { hashPassword, verifyPassword } from '../auth.js';
import { addCredit, getCredit } from '../leveling.js';
import { pushAlert } from '../alerts.js';
import { writeLimiter } from '../security.js';

export const creditsRouter = Router();

const PIN_RE = /^\d{4,6}$/;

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

// --- Unlimited Peer-to-Peer migCredit transfer (mandatory MPIN safety) ------
creditsRouter.post('/transfer', authRequired, writeLimiter, (req, res) => {
  let { to, username, amount, pin } = req.body || {};
  const recipientKey = to ?? username;
  amount = Math.floor(Number(amount) || 0);
  if (amount <= 0) return res.status(400).json({ error: 'Amount must be positive' });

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
  if (getCredit(req.user.id) < amount) return res.status(400).json({ error: 'Not enough migCredit' });

  const from = req.user.username;
  const txn = db.transaction(() => {
    addCredit(req.user.id, -amount, `sent to ${target.username}`);
    addCredit(target.id, amount, `received from ${req.user.username}`);
    db.prepare(
      `INSERT INTO transactions (buyer_id, seller_id, item_id, title, amount)
       VALUES (?, ?, NULL, ?, ?)`
    ).run(req.user.id, target.id, 'mikCredit transfer', amount);
  });
  txn();

  pushAlert(target.id, 'credit', {
    fromId: req.user.id,
    fromName: from,
    amount,
    message: `💳 @${from} sent you ${amount.toLocaleString()} migCredit!`,
  });
  res.json({ ok: true, mikCredit: getCredit(req.user.id) });
});

// Current user's transfer allowance (unlimited + MPIN status).
creditsRouter.get('/limit', authRequired, (req, res) => {
  res.json({
    unlimited: true,
    sentToday: sentTodayBy(req.user.id),
    hasPin: Boolean(req.user.transfer_pin),
  });
});

// Own migCredit ledger.
creditsRouter.get('/history', authRequired, (req, res) => {
  const rows = db
    .prepare('SELECT amount, reason, created_at FROM credit_log WHERE user_id = ? ORDER BY id DESC LIMIT 50')
    .all(req.user.id);
  res.json({ history: rows });
});
