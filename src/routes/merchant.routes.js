import { Router } from 'express';
import { db } from '../db.js';
import { authRequired } from '../middleware.js';
import { unlocksFor, grantAchievement, addCoins, awardXp, addCredit } from '../leveling.js';
import { publicUser } from '../auth.js';
import { isAdmin } from '../perms.js';
import { io, isOnline } from '../realtime.js';

export const merchantRouter = Router();

// Become a merchant once the level requirement is met.
merchantRouter.post('/apply', authRequired, (req, res) => {
  if (req.user.is_merchant) return res.json({ ok: true, alreadyMerchant: true });
  if (!unlocksFor(req.user).canApplyMerchant) {
    return res.status(403).json({ error: 'You have not reached the required level yet' });
  }
  db.prepare('UPDATE users SET is_merchant = 1 WHERE id = ?').run(req.user.id);
  grantAchievement(req.user.id, 'merchant');
  res.json({ ok: true });
});

// Directory of merchants — users browse these to buy mikCredit (via DM).
merchantRouter.get('/list', authRequired, (req, res) => {
  const rows = db
    .prepare("SELECT * FROM users WHERE is_merchant = 1 AND is_banned = 0 ORDER BY level DESC")
    .all()
    .map((u) => ({ ...publicUser(u), online: isOnline(u.id) }));
  res.json({ merchants: rows });
});

// The whole marketplace (active items across all merchants).
merchantRouter.get('/market', authRequired, (req, res) => {
  const items = db
    .prepare(
      `SELECT i.*, u.username, u.display_name, u.level, u.avatar
       FROM merchant_items i JOIN users u ON u.id = i.merchant_id
       WHERE i.is_active = 1 ORDER BY i.created_at DESC`
    )
    .all()
    .map((i) => ({
      id: i.id,
      title: i.title,
      description: i.description,
      price: i.price,
      icon: i.icon,
      stock: i.stock,
      merchant: publicUser({ ...i, id: i.merchant_id }),
    }));
  res.json({ items });
});

merchantRouter.post('/items', authRequired, (req, res) => {
  if (!req.user.is_merchant) return res.status(403).json({ error: 'You are not a merchant' });
  const { title, description, price, icon, stock } = req.body || {};
  if (!title || title.trim().length < 2) return res.status(400).json({ error: 'Title required' });
  const p = Math.max(0, Math.floor(Number(price) || 0));
  const info = db
    .prepare(
      `INSERT INTO merchant_items (merchant_id, title, description, price, icon, stock)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(req.user.id, title.trim().slice(0, 60), (description || '').slice(0, 300), p, icon || '📦', stock ?? -1);
  res.json({ item: db.prepare('SELECT * FROM merchant_items WHERE id = ?').get(info.lastInsertRowid) });
});

merchantRouter.delete('/items/:id', authRequired, (req, res) => {
  const item = db.prepare('SELECT * FROM merchant_items WHERE id = ?').get(req.params.id);
  if (!item) return res.status(404).json({ error: 'Item not found' });
  if (item.merchant_id !== req.user.id && !isAdmin(req.user)) {
    return res.status(403).json({ error: 'Not allowed' });
  }
  db.prepare('UPDATE merchant_items SET is_active = 0 WHERE id = ?').run(item.id);
  res.json({ ok: true });
});

// Buy an item: transfer mikCredit buyer -> seller, record the transaction.
merchantRouter.post('/items/:id/buy', authRequired, (req, res) => {
  const item = db.prepare('SELECT * FROM merchant_items WHERE id = ? AND is_active = 1').get(req.params.id);
  if (!item) return res.status(404).json({ error: 'Item not available' });
  if (item.merchant_id === req.user.id) return res.status(400).json({ error: 'You cannot buy your own item' });
  if (item.stock === 0) return res.status(400).json({ error: 'Out of stock' });

  const buyer = db.prepare('SELECT mik_credit FROM users WHERE id = ?').get(req.user.id);
  if (buyer.mik_credit < item.price) return res.status(400).json({ error: 'Not enough mivooCredit' });

  const txn = db.transaction(() => {
    addCredit(req.user.id, -item.price, `bought "${item.title}"`);
    addCredit(item.merchant_id, item.price, `sold "${item.title}"`);
    if (item.stock > 0) {
      db.prepare('UPDATE merchant_items SET stock = stock - 1 WHERE id = ?').run(item.id);
    }
    db.prepare(
      `INSERT INTO transactions (buyer_id, seller_id, item_id, title, amount)
       VALUES (?, ?, ?, ?, ?)`
    ).run(req.user.id, item.merchant_id, item.id, item.title, item.price);
  });
  txn();

  awardXp(item.merchant_id, 5, 'item sold');
  io?.to(`user:${item.merchant_id}`).emit('sale', { title: item.title, amount: item.price });
  const fresh = db.prepare('SELECT mik_credit FROM users WHERE id = ?').get(req.user.id);
  res.json({ ok: true, mikCredit: fresh.mik_credit });
});

// Purchase history for the current user.
merchantRouter.get('/transactions', authRequired, (req, res) => {
  const rows = db
    .prepare(
      `SELECT * FROM transactions WHERE buyer_id = ? OR seller_id = ?
       ORDER BY created_at DESC LIMIT 50`
    )
    .all(req.user.id, req.user.id);
  res.json({ transactions: rows });
});
