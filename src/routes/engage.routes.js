import { Router } from 'express';
import { db } from '../db.js';
import { authRequired } from '../middleware.js';
import { writeLimiter } from '../security.js';
import { publicUser } from '../auth.js';
import { grantAchievement } from '../leveling.js';
import {
  passState, passBuyPremium, passClaim, achievementWall, drawState, drawBuy, referralState, redeemReferral,
  friendStreaks, seriesState, mintCollectible, myCollectibles, marketListings, listCollectible, buyCollectible, challengeState, listConfessions, postConfession, heartConfession, reportConfession, askQuestion, createClan, joinClan, leaveClan, clanOf, clanCard, addPassXp, weekKeyPublic,
} from '../engage.js';

export const engageRouter = Router();
const bad = (res, r) => res.status(400).json({ error: r.error });

// Everything the Lounge home needs in one request.
engageRouter.get('/summary', authRequired, (req, res) => {
  const id = req.user.id;
  const pass = passState(id);
  const draw = drawState(id);
  res.json({
    pass: { tier: pass.tier, xp: pass.xp, perTier: pass.perTier, premium: pass.premium, endsAt: pass.endsAt, season: pass.season },
    draw: { endsAt: draw.endsAt, pot: draw.pot, mine: draw.mine },
    streaks: friendStreaks(id).slice(0, 5),
    clan: clanOf(id) ? clanCard(db.prepare('SELECT * FROM clans WHERE id = ?').get(clanOf(id)), id) : null,
    unansweredQuestions: db.prepare("SELECT COUNT(*) c FROM qa_questions WHERE to_id = ? AND answer = ''").get(id).c,
  });
});

// ── Season Pass
engageRouter.get('/pass', authRequired, (req, res) => res.json(passState(req.user.id)));
engageRouter.post('/pass/premium', authRequired, writeLimiter, (req, res) => {
  const r = passBuyPremium(req.user.id);
  if (r.error) return bad(res, r);
  res.json({ ok: true, ...passState(req.user.id) });
});
engageRouter.post('/pass/claim', authRequired, writeLimiter, (req, res) => {
  const r = passClaim(req.user.id, req.body?.tier, req.body?.track);
  if (r.error) return bad(res, r);
  res.json({ ok: true, credits: r.credits, ...passState(req.user.id) });
});

// ── Achievements wall
engageRouter.get('/achievements', authRequired, (req, res) => {
  const id = Number(req.query.userId) || req.user.id;
  const wall = achievementWall(id);
  res.json({ badges: wall, earned: wall.filter((b) => b.earned).length, total: wall.length });
});

// ── Lucky Draw
engageRouter.get('/draw', authRequired, (req, res) => res.json(drawState(req.user.id)));
engageRouter.post('/draw/buy', authRequired, writeLimiter, (req, res) => {
  const r = drawBuy(req.user.id, req.body?.count);
  if (r.error) return bad(res, r);
  res.json({ ok: true, ...drawState(req.user.id) });
});

// ── Referral
engageRouter.get('/referral', authRequired, (req, res) => res.json(referralState(req.user.id)));
engageRouter.post('/referral/redeem', authRequired, writeLimiter, (req, res) => {
  try { res.json(redeemReferral(req.user.id, req.body?.code)); }
  catch (e) { res.status(e.status || 500).json({ error: e.status ? e.message : 'Could not apply that code' }); }
});

// ── Friend streaks
engageRouter.get('/streaks', authRequired, (req, res) => res.json({ streaks: friendStreaks(req.user.id) }));

// ── Mood status
engageRouter.put('/mood', authRequired, writeLimiter, (req, res) => {
  const mood = String(req.body?.mood || '').trim().slice(0, 60);
  db.prepare('UPDATE users SET mood = ? WHERE id = ?').run(mood, req.user.id);
  res.json({ ok: true, mood });
});

// ── Ask me anything
engageRouter.get('/qa/:userId', authRequired, (req, res) => {
  const to = Number(req.params.userId);
  const mine = to === req.user.id;
  const rows = db.prepare(mine
    ? 'SELECT * FROM qa_questions WHERE to_id = ? ORDER BY (answer = \'\') DESC, id DESC LIMIT 60'
    : "SELECT * FROM qa_questions WHERE to_id = ? AND answer != '' ORDER BY id DESC LIMIT 40").all(to);
  res.json({
    mine,
    questions: rows.map((q) => ({
      id: q.id, question: q.question, answer: q.answer, createdAt: q.created_at, answeredAt: q.answered_at,
      // The owner sees who asked only when the asker chose to be named.
      from: !q.anonymous && q.from_id ? (db.prepare('SELECT username FROM users WHERE id = ?').get(q.from_id)?.username || '') : '',
    })),
  });
});
engageRouter.post('/qa/:userId', authRequired, writeLimiter, (req, res) => {
  const to = Number(req.params.userId);
  if (!db.prepare('SELECT 1 FROM users WHERE id = ? AND is_banned = 0').get(to)) return res.status(404).json({ error: 'User not found' });
  const r = askQuestion(req.user.id, to, req.body?.question, req.body?.anonymous !== false);
  if (r.error) return bad(res, r);
  res.json(r);
});
engageRouter.post('/qa/answer/:id', authRequired, writeLimiter, (req, res) => {
  const q = db.prepare('SELECT * FROM qa_questions WHERE id = ? AND to_id = ?').get(Number(req.params.id), req.user.id);
  if (!q) return res.status(404).json({ error: 'Question not found' });
  const answer = String(req.body?.answer || '').trim().slice(0, 500);
  if (!answer) return res.status(400).json({ error: 'Write an answer first.' });
  db.prepare("UPDATE qa_questions SET answer = ?, answered_at = datetime('now') WHERE id = ?").run(answer, q.id);
  grantAchievement(req.user.id, 'asked_answered');
  addPassXp(req.user.id, 5);
  res.json({ ok: true });
});
engageRouter.delete('/qa/:id', authRequired, writeLimiter, (req, res) => {
  db.prepare('DELETE FROM qa_questions WHERE id = ? AND to_id = ?').run(Number(req.params.id), req.user.id);
  res.json({ ok: true });
});

// ── Clans
engageRouter.get('/clans', authRequired, (req, res) => {
  const q = String(req.query.q || '').trim();
  const rows = q
    ? db.prepare('SELECT * FROM clans WHERE name LIKE ? OR tag LIKE ? LIMIT 50').all(`%${q}%`, `%${q}%`)
    : db.prepare('SELECT * FROM clans').all();
  const cards = rows.map((c) => clanCard(c, req.user.id)).sort((a, b) => b.weekPoints - a.weekPoints || b.members - a.members).slice(0, 50);
  const mine = clanOf(req.user.id);
  res.json({ clans: cards, mine: mine ? clanCard(db.prepare('SELECT * FROM clans WHERE id = ?').get(mine), req.user.id) : null, week: weekKeyPublic() });
});
engageRouter.get('/clans/:id', authRequired, (req, res) => {
  const c = db.prepare('SELECT * FROM clans WHERE id = ?').get(Number(req.params.id));
  if (!c) return res.status(404).json({ error: 'Clan not found' });
  const members = db.prepare(`SELECT u.*, m.role AS clan_role FROM clan_members m JOIN users u ON u.id = m.user_id WHERE m.clan_id = ?
                              ORDER BY (m.role = 'owner') DESC, u.level DESC`).all(c.id);
  res.json({ ...clanCard(c, req.user.id), roster: members.map((u) => ({ ...publicUser(u), clanRole: u.clan_role })) });
});
engageRouter.post('/clans', authRequired, writeLimiter, (req, res) => {
  const r = createClan(req.user.id, req.body || {});
  if (r.error) return bad(res, r);
  res.json(r);
});
engageRouter.post('/clans/:id/join', authRequired, writeLimiter, (req, res) => {
  const r = joinClan(req.user.id, Number(req.params.id));
  if (r.error) return bad(res, r);
  res.json(r);
});
engageRouter.post('/clans/leave', authRequired, writeLimiter, (req, res) => {
  const r = leaveClan(req.user.id);
  if (r.error) return bad(res, r);
  res.json(r);
});

// ── Photo challenge
engageRouter.get('/challenge', authRequired, (req, res) => res.json(challengeState(req.user.id)));

// ── Confessions (anonymous)
engageRouter.get('/confessions', authRequired, (req, res) => res.json({ confessions: listConfessions(req.user.id) }));
engageRouter.post('/confessions', authRequired, writeLimiter, (req, res) => {
  const r = postConfession(req.user.id, req.body?.text);
  if (r.error) return bad(res, r);
  res.json(r);
});
engageRouter.post('/confessions/:id/heart', authRequired, writeLimiter, (req, res) => {
  const r = heartConfession(req.user.id, Number(req.params.id));
  if (r.error) return bad(res, r);
  res.json(r);
});
engageRouter.post('/confessions/:id/report', authRequired, writeLimiter, (req, res) => res.json(reportConfession(req.user.id, Number(req.params.id))));
engageRouter.delete('/confessions/:id', authRequired, writeLimiter, (req, res) => {
  db.prepare("UPDATE confessions SET status = 'removed' WHERE id = ? AND author_id = ?").run(Number(req.params.id), req.user.id);
  res.json({ ok: true });
});

// ── Collectibles & marketplace
engageRouter.get('/collectibles/series', authRequired, (req, res) => res.json({ series: seriesState() }));
engageRouter.post('/collectibles/mint', authRequired, writeLimiter, (req, res) => {
  const r = mintCollectible(req.user.id, String(req.body?.series || ''));
  if (r.error) return bad(res, r);
  res.json(r);
});
engageRouter.get('/collectibles/user/:id', authRequired, (req, res) => res.json({ items: myCollectibles(Number(req.params.id), req.user.id).slice(0, 60) }));
engageRouter.get('/collectibles/market', authRequired, (req, res) => res.json({ items: marketListings(req.user.id, { series: String(req.query.series || ''), sort: String(req.query.sort || 'cheap') }) }));
engageRouter.post('/collectibles/:id/list', authRequired, writeLimiter, (req, res) => {
  const r = listCollectible(req.user.id, Number(req.params.id), req.body?.price);
  if (r.error) return bad(res, r);
  res.json(r);
});
engageRouter.post('/collectibles/:id/buy', authRequired, writeLimiter, (req, res) => {
  const r = buyCollectible(req.user.id, Number(req.params.id));
  if (r.error) return bad(res, r);
  res.json(r);
});
