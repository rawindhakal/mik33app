// Game Lounge: games, season pass, lucky draw, clans, achievements, referrals and streaks in one place.
import { api } from '../api.js';
import { State, openTab, refreshMe } from '../app.js';
import { Tabs } from '../tabs.js';
import { $, $$, esc, modal, avatarHtml, toast, nameClass } from '../ui.js';
import * as G from '../lounge-games.js';
import { openHowTo } from '../howto.js';
import { mountCandyRush } from '../candyrush.js';
import { viewUser } from './usermodal.js';
import { postCardHtml, bindPostCards } from '../buzz-card.js';

const fmt = (n) => Number(n || 0).toLocaleString();
const GAMES = [
  ['candyrush', '🍭', 'Candy Rush', '7×7 tumble · multipliers · free spins', 'new', '#ec4899', '#7c3aed'],
  ['crash', '🚀', 'Live Crash', 'Shared rocket — cash out in time', 'hot', '#7c3aed', '#2563eb'],
  ['mines', '💎', 'Mines', 'Gems vs bombs', '', '#059669', '#0891b2'],
  ['duels', '⚔️', 'Duels', 'Tic-Tac-Toe · Connect 4 · Ludo · more', 'pvp', '#e11d48', '#f97316'],
  ['wordle', '🔤', 'Daily Word', 'One word a day', 'new', '#16a34a', '#84cc16'],
  ['trivia', '🧠', 'Trivia Blitz', 'Nepal & world quiz', 'new', '#2563eb', '#06b6d4'],
  ['reaction', '⚡', 'Reaction Race', 'How fast are you?', 'new', '#f59e0b', '#ef4444'],
  ['coin', '🪙', 'Heads or Tails', '1.95× instant', '', '#ca8a04', '#f59e0b'],
  ['plinko', '🔻', 'Plinko', 'Up to 16×', '', '#db2777', '#7c3aed'],
  ['limbo', '🎯', 'Limbo', 'Pick your multiplier', '', '#0ea5e9', '#6366f1'],
  ['keno', '🔢', 'Keno', 'Pick up to 8 numbers', '', '#a855f7', '#ec4899'],
  ['blackjack', '🃏', 'Blackjack', 'Beat the dealer', '', '#15803d', '#064e3b'],
];
const CATS = [['all', '✨ All'], ['live', '🔴 Live & PvP'], ['brain', '🧠 Brain'], ['luck', '🎲 Luck']];
const CAT = { crash: 'live', duels: 'live', wordle: 'brain', trivia: 'brain', reaction: 'brain', mines: 'luck', coin: 'luck', plinko: 'luck', limbo: 'luck', keno: 'luck', blackjack: 'luck', candyrush: 'luck' };
const MOUNT = { candyrush: mountCandyRush, crash: G.mountCrash, mines: G.mountMines, wordle: G.mountWordle, trivia: G.mountTrivia, reaction: G.mountReaction, coin: G.mountCoin, plinko: G.mountPlinko, limbo: G.mountLimbo, keno: G.mountKeno, blackjack: G.mountBlackjack };

let host = null, page = 'home', cleanup = null, summary = null;

export async function renderLounge(root) {
  host = root; page = page === 'home' ? 'home' : page;
  paint();
}
// In the Android WebView the Lounge is the whole screen, so Back closes the WebView.
function leaveLounge() {
  if (document.body.classList.contains('embed') && window.Embed) window.Embed.postMessage('close');
  else Tabs.goBack();
}
function leave() { try { cleanup?.(); } catch {} cleanup = null; }
function go(p) { leave(); page = p; paint(); }
const bar = (title, back = true, help = false) => `<div class="ui-bar">${back ? '<button type="button" data-back aria-label="Back">←</button>' : ''}<h2>${title}</h2>${help ? '<button type="button" class="ht-btn" data-help>❓ How to play</button>' : ''}<span class="lg-bal">💳 <b data-bal>${fmt(State.me?.mikCredit)}</b></span></div>`;

function paint() {
  if (!host?.isConnected) return;
  if (page === 'home') return paintHome();
  host.innerHTML = `<div class="v2-page lg-page">${bar(({ pass: 'Season Pass', draw: 'Lucky Draw', clans: 'Clans', ach: 'Achievements', refer: 'Invite friends', streaks: 'Friend streaks', duels: 'Duels', challenge: 'Photo challenge', confess: 'Confessions', market: 'Collectibles' })[page] || (GAMES.find((g) => g[0] === page)?.[2] || ''), true, !!MOUNT[page] || page === 'duels')}<div class="lg-body" data-body></div></div>`;
  $('[data-back]', host).onclick = () => (page === 'home' ? leaveLounge() : go('home'));
  $('[data-help]', host)?.addEventListener('click', () => (page === 'duels' ? openHowTo('', 'Duels (1 v 1)') : openHowTo(page)));
  const body = $('[data-body]', host);
  if (MOUNT[page]) { const me = page; Promise.resolve(MOUNT[page](body)).then((c) => { if (typeof c !== 'function') return; if (page === me && host.isConnected) cleanup = c; else c(); }); return; }
  ({ pass: paintPass, draw: paintDraw, clans: paintClans, ach: paintAch, refer: paintRefer, streaks: paintStreaks, duels: paintDuels, challenge: paintChallenge, confess: paintConfess, market: paintMarket }[page] || (() => {}))(body);
}

async function paintHome() {
  host.innerHTML = `<div class="v2-page lg-page">${bar('Game Lounge', true, true)}<div class="lg-body">
    <div class="lg-tiles" data-tiles><div class="v2-empty">Loading…</div></div>
    <div class="gx-hero"><div><small>GAME LOUNGE</small><h2>Play. Win. Level up.</h2><p>${GAMES.length} games · live rooms · 1v1 duels</p></div><span class="gx-hero-ic">🎮</span></div>
    <div class="gx-cats" data-cats>${CATS.map(([k, n], i) => `<button class="${i ? '' : 'on'}" data-cat="${k}">${n}</button>`).join('')}</div>
    <div class="lg-games gx-cards">${GAMES.map(([id, ic, n, d, tag, c1, c2], i) => `<button class="lg-game gx-card" data-go="${id}" data-c="${CAT[id]}" style="--a:${c1};--b:${c2};--i:${i}"><span class="ic">${ic}</span><b>${n}</b><small>${d}</small>${tag ? `<em class="${tag}">${tag}</em>` : ''}</button>`).join('')}</div>
    <div class="v2-eyebrow-row"><span class="v2-eyebrow">PROGRESS & SOCIAL</span></div>
    <div class="lg-games">${[['pass', '🎟️', 'Season Pass', 'Monthly rewards'], ['draw', '🎰', 'Lucky Draw', 'Hourly jackpot'], ['clans', '🛡️', 'Clans', 'Team up & compete'], ['ach', '🏅', 'Achievements', 'Badge collection'], ['streaks', '🔥', 'Friend streaks', 'Chat daily'], ['refer', '🤝', 'Invite friends', 'Earn credits'], ['challenge', '📸', 'Photo challenge', 'Daily theme · win credits'], ['confess', '🤫', 'Confessions', 'Anonymous & kind'], ['market', '🏷️', 'Collectibles', 'Mint, trade & collect']]
      .map(([id, ic, n, d]) => `<button class="lg-game" data-go="${id}"><span class="ic">${ic}</span><b>${n}</b><small>${d}</small></button>`).join('')}</div></div></div>`;
  $('[data-back]', host).onclick = () => leaveLounge();
  $('[data-help]', host).onclick = () => openHowTo();
  $$('[data-go]', host).forEach((b) => (b.onclick = () => go(b.dataset.go)));
  $$('[data-cat]', host).forEach((c) => (c.onclick = () => { $$('[data-cat]', host).forEach((x) => x.classList.toggle('on', x === c)); $$('.gx-card', host).forEach((g) => (g.hidden = c.dataset.cat !== 'all' && g.dataset.c !== c.dataset.cat)); }));
  try {
    summary = await api.get('/engage/summary');
    const p = summary.pass, d = summary.draw;
    $('[data-tiles]', host).innerHTML = `
      <button class="lg-tile" data-go="pass"><b>🎟️ Season ${esc(p.season)}</b><div class="lg-prog"><i style="width:${Math.round(((p.xp % p.perTier) / p.perTier) * 100)}%"></i></div><small>Tier ${p.tier}/30 ${p.premium ? '· ⭐ Premium' : ''}</small></button>
      <button class="lg-tile" data-go="draw"><b>🎰 Jackpot ${fmt(d.pot)}</b><small>${d.mine ? `You hold ${d.mine} ticket${d.mine > 1 ? 's' : ''}` : 'Buy a ticket'} · ends ${new Date(d.endsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</small></button>
      ${summary.streaks.length ? `<button class="lg-tile" data-go="streaks"><b>🔥 ${summary.streaks[0].streak}-day streak</b><small>with ${esc(summary.streaks[0].name)}${summary.streaks[0].atRisk ? ' · say hi today!' : ''}</small></button>` : ''}`;
    $$('[data-go]', $('[data-tiles]', host)).forEach((b) => (b.onclick = () => go(b.dataset.go)));
  } catch (e) { $('[data-tiles]', host).innerHTML = `<div class="v2-empty">${esc(e.message)}</div>`; }
}

// ── Season pass
async function paintPass(body) {
  body.innerHTML = '<div class="v2-empty">Loading…</div>';
  const draw = (p) => {
    body.innerHTML = `<div class="v2-card lg-hero"><b>Season ${esc(p.season)}</b><div class="lg-prog big"><i style="width:${p.tier >= 30 ? 100 : Math.round((p.xpIntoTier / p.perTier) * 100)}%"></i></div>
      <small>Tier <b>${p.tier}</b> / 30 · ${p.tier >= 30 ? 'Maxed!' : `${p.perTier - p.xpIntoTier} XP to next`} · earn XP by chatting, playing and levelling up</small>
      ${p.premium ? '<span class="lg-badge">⭐ Premium unlocked</span>' : `<button class="btn-primary" data-prem>Unlock Premium · ${fmt(p.price)} 💳</button>`}</div>
      <div class="lg-pass">${p.tiers.map((t) => `<div class="lg-tier ${t.unlocked ? 'on' : ''}"><span class="n">${t.tier}</span>
        ${['free', 'premium'].map((k) => `<button data-c="${t.tier}:${k[0]}" class="${t[k].claimed ? 'done' : ''} ${k}" ${!t.unlocked || t[k].claimed || (k === 'premium' && !p.premium) ? 'disabled' : ''}>${k === 'premium' ? '⭐' : '🎁'} ${esc(t[k].label)}${t[k].claimed ? ' ✓' : ''}</button>`).join('')}</div>`).join('')}</div><div class="lg-msg" data-msg></div>`;
    $('[data-prem]', body)?.addEventListener('click', async () => { try { draw(await api.post('/engage/pass/premium')); G.setBal((State.me.mikCredit -= p.price)); } catch (e) { $('[data-msg]', body).textContent = e.message; } });
    $$('[data-c]', body).forEach((b) => (b.onclick = async () => { const [tier, track] = b.dataset.c.split(':'); try { const r = await api.post('/engage/pass/claim', { tier: Number(tier), track }); G.setBal((State.me.mikCredit += r.credits)); draw(r); } catch (e) { $('[data-msg]', body).textContent = e.message; } }));
  };
  try { draw(await api.get('/engage/pass')); } catch (e) { body.innerHTML = `<div class="v2-empty">${esc(e.message)}</div>`; }
}

// ── Lucky draw
async function paintDraw(body) {
  const draw = (d) => {
    body.innerHTML = `<div class="v2-card lg-hero"><div class="lg-jack">${fmt(Math.floor(d.pot * 0.9))}</div><small>Jackpot (90% of the pot) · ${d.players} player${d.players === 1 ? '' : 's'} · ${d.tickets} tickets</small>
      <div data-left class="lg-left"></div>
      <p>You hold <b>${d.mine}</b> ticket${d.mine === 1 ? '' : 's'} · ${fmt(d.price)} 💳 each (max ${d.maxTickets})</p>
      <div class="lg-ctl"><button class="btn-ghost" data-n="1">+1</button><button class="btn-ghost" data-n="5">+5</button><button class="btn-primary" data-n="20">+20</button></div><div class="lg-msg" data-msg></div></div>
      ${d.last ? `<div class="v2-card">Last winner: <b>${esc(d.last.winner)}</b> · ${fmt(d.last.prize)} 💳${d.last.you ? ' 🎉 that was you!' : ''}</div>` : ''}
      <div class="v2-card muted">One winner every hour, chosen by ticket. More tickets = better odds. Needs at least 2 players, otherwise the pot rolls over.</div>`;
    const tick = () => { const l = $('[data-left]', body); if (!l) return clearInterval(t); const s = Math.max(0, Math.floor((d.endsAt - Date.now()) / 1000)); l.textContent = `⏳ ${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
    const t = setInterval(tick, 1000); tick(); cleanup = () => clearInterval(t);
    $$('[data-n]', body).forEach((b) => (b.onclick = async () => { try { clearInterval(t); const r = await api.post('/engage/draw/buy', { count: Number(b.dataset.n) }); State.me.mikCredit -= d.price * Number(b.dataset.n); G.setBal(State.me.mikCredit); draw(r); } catch (e) { $('[data-msg]', body).textContent = e.message; } }));
  };
  try { draw(await api.get('/engage/draw')); } catch (e) { body.innerHTML = `<div class="v2-empty">${esc(e.message)}</div>`; }
}

// ── Achievements
async function paintAch(body) {
  try {
    const r = await api.get('/engage/achievements');
    body.innerHTML = `<div class="v2-card lg-hero"><b>${r.earned} / ${r.total} badges</b><div class="lg-prog big"><i style="width:${Math.round((r.earned / r.total) * 100)}%"></i></div></div>
      <div class="lg-badges">${r.badges.map((b) => `<div class="${b.earned ? 'on' : ''}"><span>${b.earned ? b.icon : '🔒'}</span><b>${esc(b.name)}</b></div>`).join('')}</div>`;
  } catch (e) { body.innerHTML = `<div class="v2-empty">${esc(e.message)}</div>`; }
}

// ── Referral
async function paintRefer(body) {
  try {
    const r = await api.get('/engage/referral');
    const link = `${location.origin}/?ref=${r.code}`;
    body.innerHTML = `<div class="v2-card lg-hero"><small>Your invite code</small><div class="lg-jack">${esc(r.code)}</div>
      <p>You and your friend each get <b>${fmt(r.bonus)}</b> 💳 when they sign up with your code.</p>
      <div class="lg-ctl"><button class="btn-primary" data-copy>Copy invite link</button>${navigator.share ? '<button class="btn-ghost" data-share>Share</button>' : ''}</div><div class="lg-msg" data-msg></div></div>
      ${r.redeemed ? '' : `<div class="v2-card"><b>🎟 Have a friend's invite code?</b><p class="muted" style="margin:4px 0 8px">Enter it to become friends and get <b>${fmt(r.bonus)}</b> 💳 — you both win.</p><div class="pf-moodedit"><input data-rc maxlength="16" placeholder="Invite code" style="text-transform:uppercase"/><button class="btn-primary btn-sm" data-redeem>Apply</button></div></div>`}
      <div class="v2-card"><b>${r.count} friend${r.count === 1 ? '' : 's'} joined · ${fmt(r.earned)} 💳 earned</b>${r.invited.map((i) => `<div class="lg-row"><span>👤</span><span class="${nameClass(i)}">@${esc(i.username)}</span></div>`).join('')}</div>`;
    $('[data-copy]', body).onclick = async () => { try { await navigator.clipboard.writeText(`Join me on mivoo! ${link}`); $('[data-msg]', body).textContent = 'Copied!'; } catch { $('[data-msg]', body).textContent = link; } };
    $('[data-redeem]', body)?.addEventListener('click', async () => {
      try { const x = await api.post('/engage/referral/redeem', { code: $('[data-rc]', body).value }); toast(`🎁 You and @${x.from} are now friends · +${fmt(x.bonus)} 💳`, 'ok'); await refreshMe(); paintRefer(body); } catch (e) { toast(e.message, 'err'); }
    });
    $('[data-share]', body)?.addEventListener('click', () => navigator.share({ title: 'mivoo', text: 'Join me on mivoo!', url: link }).catch(() => {}));
  } catch (e) { body.innerHTML = `<div class="v2-empty">${esc(e.message)}</div>`; }
}

// ── Streaks
async function paintStreaks(body) {
  try {
    const { streaks } = await api.get('/engage/streaks');
    body.innerHTML = `<div class="v2-card muted">Message a friend in a private chat every day — when you both do, your 🔥 streak grows. Miss a day and it resets.</div>`
      + (streaks.map((s) => `<div class="v2-card lg-row big"><span>🔥 <b>${s.streak}</b></span><span>${esc(s.name)}<small>${s.doneToday ? ' ✅ done today' : s.atRisk ? ' ⚠️ talk today to keep it' : ' waiting for them'} · best ${s.best}</small></span></div>`).join('') || '<div class="v2-card v2-empty">No streaks yet — start chatting with a friend!</div>');
  } catch (e) { body.innerHTML = `<div class="v2-empty">${esc(e.message)}</div>`; }
}

// ── Duels
function paintDuels(body) {
  body.innerHTML = `<div class="v2-card"><b>Challenge anyone</b><p class="muted">Search a player, pick a game, optionally stake mivooCredit. Winner takes the pot (5% fee).</p>
    <input class="lg-search" data-q placeholder="Search @username…" autocomplete="off"/><div data-res></div></div>
    <div class="v2-card muted">You can also open any profile and tap <b>⚔️ Challenge</b>.</div>`;
  let timer = 0;
  $('[data-q]', body).oninput = (e) => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const q = e.target.value.trim(); if (q.length < 2) return ($('[data-res]', body).innerHTML = '');
      try {
        const r = await api.get(`/friends/search?q=${encodeURIComponent(q)}`);
        const list = (r.users || []).filter((u) => u.id !== State.me.id && !u.isBot).slice(0, 8);
        $('[data-res]', body).innerHTML = list.map((u) => `<div class="lg-row"><span>${avatarHtml(u.avatar, u.displayName || u.username, 'sm')}</span><span>${esc(u.displayName || u.username)}<small> @${esc(u.username)}</small></span><button class="btn-primary btn-sm" data-ch="${u.id}">⚔️</button></div>`).join('') || '<div class="muted">No players found</div>';
        $$('[data-ch]', body).forEach((b) => (b.onclick = () => G.openChallenge(list.find((u) => u.id === Number(b.dataset.ch)))));
      } catch (er) { $('[data-res]', body).innerHTML = `<div class="muted">${esc(er.message)}</div>`; }
    }, 300);
  };
}

// ── Clans
async function paintClans(body) {
  body.innerHTML = '<div class="v2-empty">Loading…</div>';
  try {
    const r = await api.get('/engage/clans');
    const card = (c) => `<div class="v2-card lg-clan" data-open="${c.id}"><span class="em">${esc(c.emblem)}</span><div><b>[${esc(c.tag)}] ${esc(c.name)}</b><small>${c.members}/${c.max} members · ${fmt(c.weekPoints)} pts this week</small></div>${c.mine ? '<em>YOURS</em>' : ''}</div>`;
    body.innerHTML = `${r.mine ? `<div class="v2-eyebrow-row"><span class="v2-eyebrow">YOUR CLAN</span></div>${card(r.mine)}` : `<div class="v2-card"><b>Start your own clan</b><p class="muted">Costs ${fmt(20000)} 💳. Every game your members play earns weekly clan points.</p><button class="btn-primary" data-new>Create clan</button></div>`}
      <div class="v2-eyebrow-row"><span class="v2-eyebrow">WEEKLY LEADERBOARD</span></div>${r.clans.map((c, i) => card(c).replace('<span class="em">', `<span class="em" data-rank="${i + 1}">`)).join('') || '<div class="v2-card v2-empty">No clans yet — be the first!</div>'}`;
    $$('[data-open]', body).forEach((el) => (el.onclick = () => openClan(Number(el.dataset.open), () => paintClans(body))));
    $('[data-new]', body)?.addEventListener('click', () => modal('Create clan', `<input data-nm placeholder="Clan name" maxlength="24"/><input data-tg placeholder="TAG (2–4)" maxlength="4"/><input data-em placeholder="Emblem emoji" value="🛡️" maxlength="4"/><input data-ds placeholder="Short description" maxlength="140"/><div class="lg-msg" data-msg></div><div class="row"><button class="btn-ghost" data-close style="flex:1">Cancel</button><button class="btn-primary" data-ok2 style="flex:1">Create</button></div>`, (bg, close) => {
      $('[data-ok2]', bg).onclick = async () => { try { await api.post('/engage/clans', { name: $('[data-nm]', bg).value, tag: $('[data-tg]', bg).value, emblem: $('[data-em]', bg).value, description: $('[data-ds]', bg).value }); State.me.mikCredit -= 20000; close(); paintClans(body); } catch (e) { $('[data-msg]', bg).textContent = e.message; } };
    }));
  } catch (e) { body.innerHTML = `<div class="v2-empty">${esc(e.message)}</div>`; }
}
async function openClan(id, refresh) {
  try {
    const c = await api.get(`/engage/clans/${id}`);
    modal(`${c.emblem} [${c.tag}] ${c.name}`, `<p class="muted">${esc(c.description || '')}</p><small>${c.members}/${c.max} members · ${fmt(c.weekPoints)} pts this week · ${fmt(c.totalPoints)} all-time</small>
      <div class="lg-roster">${c.roster.map((u) => `<div class="lg-row" data-u="${u.id}"><span>${avatarHtml(u.avatar, u.displayName || u.username, 'sm')}</span><span>${esc(u.displayName || u.username)}<small> Lv ${u.level}${u.clanRole === 'owner' ? ' · 👑 leader' : ''}</small></span></div>`).join('')}</div><div class="lg-msg" data-msg></div>
      <div class="row"><button class="btn-ghost" data-close style="flex:1">Close</button>${c.mine ? '<button class="btn-ghost" data-leave style="flex:1">Leave clan</button>' : '<button class="btn-primary" data-join style="flex:1">Join clan</button>'}</div>`, (bg, close) => {
      $$('[data-u]', bg).forEach((r) => (r.onclick = () => { close(); viewUser(Number(r.dataset.u)); }));
      $('[data-join]', bg)?.addEventListener('click', async () => { try { await api.post(`/engage/clans/${id}/join`); close(); refresh(); } catch (e) { $('[data-msg]', bg).textContent = e.message; } });
      $('[data-leave]', bg)?.addEventListener('click', async () => { try { await api.post('/engage/clans/leave'); close(); refresh(); } catch (e) { $('[data-msg]', bg).textContent = e.message; } });
    });
  } catch {}
}

// ── Photo challenge
async function paintChallenge(body) {
  body.innerHTML = '<div class="v2-empty">Loading…</div>';
  try {
    const c = await api.get('/engage/challenge');
    body.innerHTML = `<div class="v2-card lg-hero"><small>Today’s theme</small><div class="lg-jack">#${esc(c.tag)}</div>
      <p>Post a photo with <b>#${esc(c.tag)}</b>. The most-loved photo at midnight (UTC) wins <b>${fmt(c.prize)}</b> 💳.</p>
      <button class="btn-primary" data-join>📸 Post my photo</button>
      ${c.yesterday ? `<small>Yesterday’s winner: <b>${esc(c.yesterday.winner)}</b> (#${esc(c.yesterday.tag)}) · ${c.yesterday.reactions} reactions</small>` : ''}</div>
      <div class="v2-eyebrow-row"><span class="v2-eyebrow">TODAY’S ENTRIES</span></div><div data-entries></div>`;
    $('[data-join]', body).onclick = () => {
      openTab('hub');
      setTimeout(() => import('../composer.js').then((m) => m.openComposer({ text: `#${c.tag} ` })), 400);
    };
    const host = $('[data-entries]', body);
    host.innerHTML = c.items.map((it) => postCardHtml(it)).join('') || '<div class="v2-card v2-empty">No entries yet — be the first!</div>';
    bindPostCards(host, c.items, { onChanged: () => paintChallenge(body), onDeleted: () => paintChallenge(body) });
  } catch (e) { body.innerHTML = `<div class="v2-empty">${esc(e.message)}</div>`; }
}

// ── Confessions
async function paintConfess(body) {
  const draw = async () => {
    const { confessions } = await api.get('/engage/confessions');
    body.innerHTML = `<div class="v2-card"><b>🤫 Say it anonymously</b><p class="muted">Nobody sees who wrote it. Be kind — abusive posts are blocked and 3 reports hide a post.</p>
      <textarea class="lg-search" data-t rows="3" maxlength="400" placeholder="I have a confession…"></textarea><div class="lg-ctl"><button class="btn-primary" data-post>Post anonymously</button></div><div class="lg-msg" data-msg></div></div>
      ${confessions.map((c) => `<div class="v2-card lg-conf" data-id="${c.id}"><p>${esc(c.text)}</p><div class="lg-ctl"><button class="btn-ghost btn-sm ${c.hearted ? 'on' : ''}" data-heart>${c.hearted ? '❤️' : '🤍'} ${c.hearts}</button>
        ${c.mine ? '<button class="btn-ghost btn-sm" data-del>Delete</button>' : '<button class="btn-ghost btn-sm" data-rep>⚑ Report</button>'}<small class="muted">${esc(new Date(c.createdAt + 'Z').toLocaleString())}</small></div></div>`).join('') || '<div class="v2-card v2-empty">No confessions yet.</div>'}`;
    $('[data-post]', body).onclick = async () => { try { await api.post('/engage/confessions', { text: $('[data-t]', body).value }); await draw(); } catch (e) { const m = $('[data-msg]', body); m.className = 'lg-msg bad'; m.textContent = e.message; } };
    $$('[data-id]', body).forEach((el) => {
      const id = el.dataset.id;
      $('[data-heart]', el)?.addEventListener('click', async () => { try { const r = await api.post(`/engage/confessions/${id}/heart`); $('[data-heart]', el).textContent = `${r.hearted ? '❤️' : '🤍'} ${r.hearts}`; } catch {} });
      $('[data-rep]', el)?.addEventListener('click', async () => { await api.post(`/engage/confessions/${id}/report`); el.remove(); });
      $('[data-del]', el)?.addEventListener('click', async () => { await api.del(`/engage/confessions/${id}`); el.remove(); });
    });
  };
  try { await draw(); } catch (e) { body.innerHTML = `<div class="v2-empty">${esc(e.message)}</div>`; }
}

// ── Collectibles & marketplace
let marketTab = 'mint';
async function paintMarket(body) {
  const RAR = { Common: '#64748b', Rare: '#2563eb', Epic: '#9333ea', Legendary: '#f59e0b' };
  const tile = (c, actions = '') => `<div class="lg-col" style="--rc:${RAR[c.rarity] || '#64748b'}" data-cid="${c.id || ''}"><span class="ic">${c.icon}</span><b>${esc(c.name)}</b><small>${c.rarity}${c.serial ? ` · #${c.serial}/${c.supply}` : ''}</small>${actions}</div>`;
  const draw = async () => {
    body.innerHTML = `<div class="lg-ctl lg-subtabs">${[['mint', 'Mint'], ['market', 'Marketplace'], ['mine', 'My collection']].map(([k, l]) => `<button class="btn-${marketTab === k ? 'primary' : 'ghost'} btn-sm" data-t="${k}">${l}</button>`).join('')}</div><div data-pane></div><div class="lg-msg" data-msg></div>`;
    $$('[data-t]', body).forEach((b) => (b.onclick = () => { marketTab = b.dataset.t; draw(); }));
    const pane = $('[data-pane]', body), say = (t) => { const m = $('[data-msg]', body); m.className = 'lg-msg bad'; m.textContent = t; };
    try {
      if (marketTab === 'mint') {
        const { series } = await api.get('/engage/collectibles/series');
        pane.innerHTML = `<div class="v2-card muted">Limited editions — every item gets a serial number. Lower serials are rarer to find. Trade them on the marketplace (5% fee).</div><div class="lg-colgrid">${series.map((x) => tile({ ...x, id: '' }, `<small>${x.left}/${x.supply} left${x.floor ? ` · floor ${fmt(x.floor)}` : ''}</small><button class="btn-primary btn-sm" data-mint="${x.code}" ${x.left ? '' : 'disabled'}>${x.left ? `Mint · ${fmt(x.price)}` : 'Sold out'}</button>`)).join('')}</div>`;
        $$('[data-mint]', pane).forEach((b) => (b.onclick = async () => { try { const r = await api.post('/engage/collectibles/mint', { series: b.dataset.mint }); State.me.mikCredit = (await api.get('/auth/me')).user.mikCredit; G.setBal(State.me.mikCredit); marketTab = 'mine'; draw(); } catch (e) { say(e.message); } }));
      } else if (marketTab === 'market') {
        const { items } = await api.get('/engage/collectibles/market');
        pane.innerHTML = `<div class="lg-colgrid">${items.map((c) => tile(c, `<small>by ${esc(c.owner)}</small>${c.mine ? '<small>your listing</small>' : `<button class="btn-primary btn-sm" data-buy="${c.id}">Buy · ${fmt(c.price)}</button>`}`)).join('') || '<div class="v2-card v2-empty">Nothing is listed yet.</div>'}</div>`;
        $$('[data-buy]', pane).forEach((b) => (b.onclick = async () => { try { await api.post(`/engage/collectibles/${b.dataset.buy}/buy`); State.me.mikCredit = (await api.get('/auth/me')).user.mikCredit; G.setBal(State.me.mikCredit); marketTab = 'mine'; draw(); } catch (e) { say(e.message); } }));
      } else {
        const { items } = await api.get(`/engage/collectibles/user/${State.me.id}`);
        pane.innerHTML = `<div class="lg-colgrid">${items.map((c) => tile(c, c.listed ? `<small>Listed ${fmt(c.price)}</small><button class="btn-ghost btn-sm" data-unl="${c.id}">Unlist</button>` : `<button class="btn-ghost btn-sm" data-sell="${c.id}">Sell</button>`)).join('') || '<div class="v2-card v2-empty">Your collection is empty — mint something!</div>'}</div>`;
        $$('[data-unl]', pane).forEach((b) => (b.onclick = async () => { await api.post(`/engage/collectibles/${b.dataset.unl}/list`, { price: 0 }); draw(); }));
        $$('[data-sell]', pane).forEach((b) => (b.onclick = async () => { const v = prompt('Sell for how many mivooCredit?'); if (!v) return; try { await api.post(`/engage/collectibles/${b.dataset.sell}/list`, { price: Number(v) }); draw(); } catch (e) { say(e.message); } }));
      }
    } catch (e) { pane.innerHTML = `<div class="v2-empty">${esc(e.message)}</div>`; }
  };
  draw();
}
