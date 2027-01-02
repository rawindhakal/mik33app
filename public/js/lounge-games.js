// Lounge games (web): live Crash, Mines, Wordle, Trivia, Reaction, Coin, Limbo, Plinko, Keno, Blackjack, Duels.
import { openHowTo } from './howto.js';
import { api } from './api.js';
import { State } from './app.js';
import { $, $$, esc, modal } from './ui.js';

const fmt = (n) => Number(n || 0).toLocaleString();
const bal = () => fmt(State.me?.mikCredit);
export const setBal = (v) => { if (State.me && v != null) State.me.mikCredit = v; const b = document.querySelector('[data-bal]'); if (b) b.textContent = bal(); };
const msg = (root, text, bad = false) => { const m = $('[data-msg]', root); if (m) { m.textContent = text || ''; m.className = `lg-msg ${bad ? 'bad' : 'ok'}`; } };
const betBox = (v = 100) => `<div class="gx-bet"><span class="gx-bet-l">BET</span><div class="gx-bet-row"><button type="button" data-bs="half" aria-label="Half">½</button><input type="number" min="10" step="10" value="${v}" data-bet inputmode="numeric"/><button type="button" data-bs="dbl" aria-label="Double">2×</button></div><div class="gx-chips">${[50, 100, 500, 1000].map((n) => `<button type="button" data-chip="${n}">${n >= 1000 ? n / 1000 + 'k' : n}</button>`).join('')}<button type="button" data-chip="max">MAX</button></div></div>`;
if (typeof document !== 'undefined' && !window.__gxChips) {
  window.__gxChips = true;
  document.addEventListener('click', (e) => {
    const c = e.target.closest?.('[data-chip],[data-bs]'); if (!c) return;
    const box = c.closest('.gx-bet'); const inp = box?.querySelector('[data-bet]'); if (!inp) return;
    const cur = Number(inp.value) || 0, have = Number(State.me?.mikCredit) || 0;
    if (c.dataset.chip) inp.value = c.dataset.chip === 'max' ? Math.max(10, have) : c.dataset.chip;
    else inp.value = c.dataset.bs === 'half' ? Math.max(10, Math.floor(cur / 2)) : Math.min(Math.max(have, 10), Math.max(10, cur * 2));
    box.querySelectorAll('[data-chip]').forEach((b) => b.classList.toggle('on', b.dataset.chip === inp.value));
  });
}
const getBet = (root) => Math.max(1, Math.floor(Number($('[data-bet]', root)?.value) || 0));
const head = (title, sub = '') => { const [ic, ...rest] = String(title).split(' '); const emoji = /^\p{Extended_Pictographic}/u.test(ic); return `<div class="gx-head"><span class="gx-ic">${emoji ? ic : '🎮'}</span><div><b>${emoji ? rest.join(' ') : title}</b><small>${sub}</small></div><em data-bal-wrap>💳 <b data-bal>${bal()}</b></em></div>`; };
const stage = (root, id) => { root.classList.add('gx', `gx-${id}`); };
async function play(root, path, body) {
  try { const r = await api.post(path, body); setBal(r.mikCredit); return r; }
  catch (e) { msg(root, e.message, true); return null; }
}

// ───────────── Live Crash ─────────────
export function mountCrash(root) {
  stage(root, 'crash');
  root.innerHTML = `${head('🚀 Live Crash', 'Everyone shares one rocket')}
    <div class="lg-crash"><div class="lg-crash-screen" data-screen><i class="gx-stars"></i><svg class="gx-curve" viewBox="0 0 100 60" preserveAspectRatio="none"><defs><linearGradient id="gxg" x1="0" x2="1"><stop offset="0" stop-color="#22d3ee"/><stop offset="1" stop-color="#a3e635"/></linearGradient></defs><polyline data-curve fill="none" stroke="url(#gxg)" stroke-width="1.6" stroke-linecap="round" points=""/></svg><div class="lg-crash-mult" data-mult>1.00×</div><div class="lg-rocket" data-rocket>🚀</div><div class="lg-crash-note" data-note>Connecting…</div></div>
    <div class="lg-hist" data-hist></div>
    <div class="lg-crash-ctl">${betBox(100)}<label class="lg-bet">Auto cash-out <input type="number" min="1.1" step="0.1" placeholder="off" data-auto inputmode="decimal"/> <small>×</small></label>
      <button class="btn-primary" data-act>Place bet</button></div>
    <div class="lg-msg" data-msg></div><div class="lg-players" data-players></div></div>`;
  const s = State.socket;
  let st = null, offset = 0, raf = 0, myBet = false, cashed = false;
  const mult = (ms) => Math.floor(Math.exp(st.growth * (ms / 1000)) * 100) / 100;
  let pts = [];
  const $curve = $('[data-curve]', root);
  const $m = $('[data-mult]', root), $n = $('[data-note]', root), $a = $('[data-act]', root), $scr = $('[data-screen]', root), $r = $('[data-rocket]', root);
  const hist = () => { $('[data-hist]', root).innerHTML = (st?.history || []).slice().reverse().map((h) => `<i class="${h >= 2 ? 'hi' : 'lo'}">${h.toFixed(2)}×</i>`).join(''); };
  const players = (list) => { $('[data-players]', root).innerHTML = (list || []).map((p) => `<div class="${p.at ? 'won' : ''}"><span>${esc(p.name)}</span><b>${fmt(p.bet)}</b><em>${p.at ? `${p.at.toFixed(2)}× · +${fmt(p.payout)}` : ''}</em></div>`).join('') || '<div class="muted">No bets yet</div>'; };
  function paintBtn() {
    if (!st) return;
    if (st.phase === 'bet') { $a.textContent = myBet ? '✔ Bet placed' : 'Place bet'; $a.disabled = myBet; }
    else if (st.phase === 'fly') { $a.textContent = myBet && !cashed ? 'Cash out' : 'Round in progress'; $a.disabled = !(myBet && !cashed); }
    else { $a.textContent = 'Next round…'; $a.disabled = true; }
  }
  function frame() {
    if (!root.isConnected) return cancelAnimationFrame(raf);
    if (st?.phase === 'bet') { const left = Math.max(0, (st.betEnd - (Date.now() + offset)) / 1000); $n.textContent = `Betting closes in ${left.toFixed(1)}s`; }
    if (st?.phase === 'fly') {
      const m = mult(Date.now() + offset - st.startAt);
      $m.textContent = `${m.toFixed(2)}×`; $scr.dataset.state = 'fly';
      const px = Math.min(88, 4 + Math.log(m) * 30), py = Math.min(54, 4 + Math.log(m) * 26);
      if (!pts.length || pts[pts.length - 1][2] !== px) pts.push([px, 60 - py, px]);
      $curve.setAttribute('points', pts.map((q) => `${q[0].toFixed(1)},${q[1].toFixed(1)}`).join(' '));
      $r.style.left = `${px}%`; $r.style.bottom = `${(py / 60) * 100}%`; $r.style.transform = 'translate(-50%, 50%) rotate(-35deg)';
      $scr.style.setProperty('--heat', Math.min(1, Math.log(m) / 2.5));
      $n.textContent = myBet && !cashed ? `Cash out for ${fmt(Math.floor(Number($('[data-bet]', root).dataset.placed || 0) * m))}` : 'Flying…';
    }
    raf = requestAnimationFrame(frame);
  }
  const onState = (d) => {
    st = d; offset = d.now - Date.now();
    if (d.phase === 'bet') { myBet = false; cashed = false; $m.textContent = '1.00×'; $scr.dataset.state = 'bet'; $r.style.transform = ''; $r.style.left = ''; $r.style.bottom = ''; pts = []; $curve.setAttribute('points', ''); msg(root, ''); }
    hist(); players(d.players); paintBtn();
  };
  const onCrashed = (d) => { st = d; $m.textContent = `${d.at.toFixed(2)}×`; $scr.dataset.state = 'crashed'; $n.textContent = '💥 Crashed!'; $r.textContent = '💥'; setTimeout(() => ($r.textContent = '🚀'), 1500); hist(); players(d.players); paintBtn(); };
  const onCashed = (d) => { cashed = true; setBal(d.mikCredit); msg(root, `✅ Cashed out at ${d.m.toFixed(2)}× · +${fmt(d.payout)}`); paintBtn(); };
  s.on('crash:state', onState); s.on('crash:crashed', onCrashed); s.on('crash:cashed', onCashed); s.on('crash:players', players);
  s.emit('crash:join', {}, (r) => { if (r?.ok) onState(r); else $n.textContent = r?.error || 'Unavailable'; });
  $a.onclick = () => {
    if (st.phase === 'bet' && !myBet) {
      const bet = getBet(root), auto = Number($('[data-auto]', root).value) || 0;
      s.emit('crash:bet', { bet, auto }, (r) => { if (r?.error) return msg(root, r.error, true); myBet = true; $('[data-bet]', root).dataset.placed = bet; setBal(r.mikCredit); paintBtn(); });
    } else if (st.phase === 'fly') s.emit('crash:cashout', {}, (r) => { if (r?.error) msg(root, r.error, true); });
  };
  raf = requestAnimationFrame(frame);
  return () => { cancelAnimationFrame(raf); s.emit('crash:leave'); s.off('crash:state', onState); s.off('crash:crashed', onCrashed); s.off('crash:cashed', onCashed); s.off('crash:players', players); };
}

// ───────────── Mines ─────────────
export function mountMines(root) {
  stage(root, 'mines');
  root.innerHTML = `${head('💎 Mines', 'Find gems, avoid bombs')}
    <div class="lg-ctl">${betBox(100)}<label class="lg-bet">Mines <select data-mines>${[1, 3, 5, 8, 12].map((n) => `<option ${n === 3 ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <button class="btn-primary" data-start>Start</button></div>
    <div class="gx-stat" data-stat><span><small>Multiplier</small><b data-mm>1.00×</b></span><span><small>Gems found</small><b data-gm>0</b></span><span><small>Cash out</small><b data-pp>—</b></span></div>
    <div class="lg-grid5" data-grid></div><button class="btn-primary gx-cash" data-cash disabled>💰 Cash out</button><div class="lg-msg" data-msg></div>`;
  const grid = $('[data-grid]', root);
  const draw = (revealed = [], mines = [], boom = -1) => {
    grid.innerHTML = Array.from({ length: 25 }, (_, i) => `<button data-i="${i}" style="--d:${(i % 5) * 40 + Math.floor(i / 5) * 40}ms" class="${mines.includes(i) ? (i === boom ? 'boom' : 'mine') : revealed.includes(i) ? 'gem' : ''}" ${revealed.includes(i) || mines.length ? 'disabled' : ''}>${mines.includes(i) ? '💣' : revealed.includes(i) ? '💎' : ''}</button>`).join('');
  };
  let live = false, revealed = [];
  draw();
  $('[data-start]', root).onclick = async () => {
    const r = await play(root, '/funzone/mines/start', { bet: getBet(root), mines: Number($('[data-mines]', root).value) });
    if (!r) return; live = true; revealed = []; draw(); $('[data-mm]', root).textContent = '1.00×'; $('[data-gm]', root).textContent = '0'; $('[data-pp]', root).textContent = '—'; msg(root, 'Pick a tile'); $('[data-cash]', root).disabled = true;
  };
  grid.onclick = async (e) => {
    const b = e.target.closest('[data-i]'); if (!b || !live) return;
    const r = await play(root, '/funzone/mines/pick', { idx: Number(b.dataset.i) }); if (!r) return;
    if (r.boom) { live = false; draw(revealed, r.mines, r.idx); msg(root, '💥 Boom! You lost this round.', true); $('[data-cash]', root).disabled = true; }
    else { revealed = r.revealed; draw(revealed); $('[data-mm]', root).textContent = `${r.mult.toFixed(2)}×`; $('[data-gm]', root).textContent = revealed.length; $('[data-pp]', root).textContent = fmt(r.currentPayout); msg(root, 'Nice! Keep going or cash out'); $('[data-cash]', root).disabled = false; }
  };
  $('[data-cash]', root).onclick = async () => {
    const r = await play(root, '/funzone/mines/cashout', {}); if (!r) return;
    live = false; draw(revealed, r.mines); msg(root, `✅ Cashed out ${r.mult.toFixed(2)}× · +${fmt(r.payout)}`); $('[data-cash]', root).disabled = true;
  };
}

// ───────────── Quick games (coin / limbo / plinko / keno) ─────────────
export function mountCoin(root) {
  stage(root, 'coin');
  root.innerHTML = `${head('🪙 Heads or Tails', '1.95× on a win')}<div class="lg-ctl">${betBox(100)}</div>
    <div class="gx-coin-wrap"><div class="gx-coin3d" data-coin><b class="f h">H</b><b class="f t">T</b></div><i class="gx-shadow"></i></div><div class="gx-pick"><button data-p="heads"><span>🟡</span>Heads</button><button data-p="tails"><span>⚪</span>Tails</button></div><div class="lg-msg" data-msg></div>`;
  $$('[data-p]', root).forEach((b) => (b.onclick = async () => {
    const c = $('[data-coin]', root);
    const r = await play(root, '/funzone/coinflip', { bet: getBet(root), pick: b.dataset.p });
    if (!r) return;
    c.style.transition = 'none'; c.style.transform = 'rotateY(0deg)'; void c.offsetWidth;
    c.style.transition = 'transform 1.1s cubic-bezier(.2,.7,.2,1)'; c.style.transform = `rotateY(${r.result === 'heads' ? 1800 : 1980}deg)`;
    c.parentElement.classList.add('toss'); setTimeout(() => c.parentElement.classList.remove('toss'), 1100);
    setTimeout(() => msg(root, r.win ? `✅ ${r.result}! +${fmt(r.payout)}` : `❌ It was ${r.result}`, !r.win), 1100);
  }));
}
export function mountLimbo(root) {
  stage(root, 'limbo');
  root.innerHTML = `${head('🎯 Limbo', 'Pick a target — beat it to win')}<div class="lg-ctl">${betBox(100)}<label class="lg-bet">Target <input type="number" min="1.1" max="50" step="0.1" value="2" data-t/> ×</label><button class="btn-primary" data-go>Roll</button></div>
    <div class="gx-lbox" data-lim><b data-r>—</b><small data-tg>Target 2.00×</small><i class="gx-lbar"><u data-lb></u></i></div><div class="lg-msg" data-msg></div>`;
  const tgIn = $('[data-t]', root); tgIn.oninput = () => { $('[data-tg]', root).textContent = `Target ${Number(tgIn.value || 0).toFixed(2)}×`; };
  $('[data-go]', root).onclick = async () => {
    const r = await play(root, '/funzone/limbo', { bet: getBet(root), target: Number($('[data-t]', root).value) }); if (!r) return;
    const el = $('[data-r]', root), lim = $('[data-lim]', root); lim.dataset.state = '';
    const t0 = performance.now(), D = 900;
    await new Promise((res) => { const tick = (n) => { const k = Math.min(1, (n - t0) / D), v = 1 + (r.result - 1) * (1 - Math.pow(1 - k, 3)); el.textContent = `${v.toFixed(2)}×`; $('[data-lb]', root).style.width = `${Math.min(100, (Math.log(v) / Math.log(50)) * 100)}%`; if (k < 1) requestAnimationFrame(tick); else res(); }; requestAnimationFrame(tick); });
    lim.dataset.state = r.win ? 'win' : 'lose'; msg(root, r.win ? `✅ ${r.result}× ≥ ${r.target}× · +${fmt(r.payout)}` : `❌ Needed ${r.target}×`, !r.win);
  };
}
export function mountPlinko(root) {
  stage(root, 'plinko');
  root.innerHTML = `${head('🔻 Plinko', 'Drop the ball')}<div class="lg-ctl">${betBox(100)}<label class="lg-bet">Risk <select data-risk><option value="low">Low</option><option value="med" selected>Medium</option><option value="high">High</option></select></label><button class="btn-primary" data-go>Drop</button></div>
    <div class="gx-pboard" data-pl><div class="gx-pegs" data-pegs></div><i class="gx-ball" data-ball></i></div><div class="lg-plinko" data-b></div><div class="lg-msg" data-msg></div>`;
  $('[data-go]', root).onclick = async () => {
    const btn = $('[data-go]', root); btn.disabled = true;
    const r = await play(root, '/funzone/plinko', { bet: getBet(root), risk: $('[data-risk]', root).value }); if (!r) { btn.disabled = false; return; }
    const n = r.buckets.length, rows = n - 1;
    $('[data-b]', root).innerHTML = r.buckets.map((m) => `<i class="${m >= 2 ? 'hi' : m < 1 ? 'lo' : ''}">${m}×</i>`).join('');
    $('[data-pegs]', root).innerHTML = Array.from({ length: rows }, (_, k) => `<div>${Array.from({ length: k + 2 }, () => '<u></u>').join('')}</div>`).join('');
    // a random left/right path with exactly `slot` rights, so the ball lands where the server said
    const steps = Array.from({ length: rows }, (_, i) => i < r.slot); for (let i = steps.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [steps[i], steps[j]] = [steps[j], steps[i]]; }
    const ball = $('[data-ball]', root), W = $('[data-pl]', root).clientWidth || 300, H = $('[data-pl]', root).clientHeight || 220;
    let rights = 0; ball.style.display = 'block'; ball.style.transition = 'none'; ball.style.left = '50%'; ball.style.top = '0px';
    for (let k = 0; k < rows; k++) {
      await new Promise((res) => setTimeout(res, 150));
      rights += steps[k] ? 1 : 0;
      ball.style.transition = 'left .15s ease-in, top .15s ease-in';
      ball.style.left = `${50 + ((rights - (k + 1) / 2) / (n - 1)) * 92}%`; ball.style.top = `${((k + 1) / (rows + 0.4)) * H}px`;
    }
    await new Promise((res) => setTimeout(res, 160));
    $('[data-b]', root).querySelectorAll('i')[r.slot]?.classList.add('hit'); btn.disabled = false;
    msg(root, `${r.mult}× → ${r.win ? '+' : ''}${fmt(r.payout)}`, !r.win);
  };
}
export function mountKeno(root) {
  stage(root, 'keno');
  const picks = new Set();
  root.innerHTML = `${head('🔢 Keno', 'Pick 1–8 of 30 numbers')}<div class="lg-ctl">${betBox(100)}<button class="btn-primary" data-go>Draw</button></div>
    <div class="gx-stat"><span><small>Picked</small><b data-pk>0/8</b></span><span><small>Hits</small><b data-ht>—</b></span><span><small>Payout</small><b data-pay>—</b></span></div>
    <div class="lg-keno" data-k>${Array.from({ length: 30 }, (_, i) => `<button data-n="${i + 1}">${i + 1}</button>`).join('')}</div><div class="lg-msg" data-msg></div>`;
  $('[data-k]', root).onclick = (e) => { const b = e.target.closest('[data-n]'); if (!b) return; const n = Number(b.dataset.n); if (picks.has(n)) picks.delete(n); else if (picks.size < 8) picks.add(n); b.classList.toggle('on', picks.has(n)); $('[data-pk]', root).textContent = `${picks.size}/8`; };
  $('[data-go]', root).onclick = async () => {
    const r = await play(root, '/funzone/keno', { bet: getBet(root), picks: [...picks] }); if (!r) return;
    $$('[data-n]', root).forEach((b) => b.classList.remove('drawn', 'hit', 'miss'));
    for (const d of r.drawn) { await new Promise((res) => setTimeout(res, 110)); const b = root.querySelector(`[data-n="${d}"]`); if (!b) continue; b.classList.add(picks.has(d) ? 'hit' : 'drawn'); }
    $('[data-ht]', root).textContent = r.hits.length; $('[data-pay]', root).textContent = fmt(r.payout);
    msg(root, `${r.hits.length} hit${r.hits.length === 1 ? '' : 's'} · ${r.mult}× → ${fmt(r.payout)}`, !r.win);
  };
}

// ───────────── Blackjack ─────────────
export function mountBlackjack(root) {
  stage(root, 'bj');
  root.innerHTML = `${head('🃏 Blackjack', 'Beat the dealer · Blackjack pays 3:2')}<div class="lg-ctl">${betBox(100)}<button class="btn-primary" data-deal>Deal</button></div>
    <div class="lg-bj" data-t></div><div class="lg-ctl"><button class="btn-primary" data-a="hit" disabled>Hit</button><button class="btn-ghost" data-a="stand" disabled>Stand</button><button class="btn-ghost" data-a="double" disabled>Double</button></div><div class="lg-msg" data-msg></div>`;
  const card = (c, i = 0) => `<i class="lg-card ${c.rank === '?' ? 'back' : ['♥', '♦'].includes(c.suit) ? 'red' : ''}" style="--i:${i}">${c.rank === '?' ? '' : `<b>${c.rank}</b><span>${c.suit}</span>`}</i>`;
  const paint = (r) => {
    $('[data-t]', root).innerHTML = `<div class="gx-seat"><span class="gx-tag">Dealer${r.done ? ` · ${r.dv}` : ''}</span><div class="gx-hand">${r.dealer.map(card).join('')}</div></div><div class="gx-seat you"><span class="gx-tag">You · ${r.pv}</span><div class="gx-hand">${r.player.map(card).join('')}</div></div>`;
    $$('[data-a]', root).forEach((b) => (b.disabled = r.done)); $('[data-deal]', root).disabled = !r.done;
    if (r.done) msg(root, { blackjack: `🎉 Blackjack! +${fmt(r.payout)}`, win: `✅ You win +${fmt(r.payout)}`, push: '🤝 Push — bet returned', bust: '💥 Bust', lose: '❌ Dealer wins' }[r.outcome] || '', ['bust', 'lose'].includes(r.outcome));
  };
  $('[data-deal]', root).onclick = async () => { const r = await play(root, '/funzone/blackjack/deal', { bet: getBet(root) }); if (r) { msg(root, ''); paint(r); } };
  $$('[data-a]', root).forEach((b) => (b.onclick = async () => { const r = await play(root, '/funzone/blackjack/action', { action: b.dataset.a }); if (r) paint(r); }));
}

// ───────────── Wordle ─────────────
export async function mountWordle(root) {
  stage(root, 'wordle');
  root.innerHTML = `${head('🔤 Daily Word', 'Guess the 5-letter word in 6 tries')}<div class="lg-wordle" data-b></div><div class="lg-msg" data-msg></div>
    <div class="gx-kb" data-kb>${['qwertyuiop', 'asdfghjkl', '⏎zxcvbnm⌫'].map((r) => `<div>${[...r].map((k) => `<button type="button" data-k="${k}" class="${k === '⏎' || k === '⌫' ? 'w' : ''}">${k}</button>`).join('')}</div>`).join('')}</div>
    <input data-w maxlength="5" class="gx-hidden" autocomplete="off" autocapitalize="off"/><button class="gx-hidden" data-go></button>`;
  let typed = '', lastRows = 0;
  const paint = (st) => {
    const rows = [...st.rows]; while (rows.length < 6) rows.push(null);
    const next = st.rows.length;
    $('[data-b]', root).innerHTML = rows.map((r, ri) => `<div>${Array.from({ length: 5 }, (_, i) => `<i class="${r ? r.marks[i] : ''} ${r && ri === next - 1 && next > lastRows ? 'flip' : ''}" style="--d:${i * 130}ms">${r ? r.word[i].toUpperCase() : ri === next && typed[i] ? typed[i].toUpperCase() : ''}</i>`).join('')}</div>`).join('');
    lastRows = next;
    const rank = { g: 3, y: 2, x: 1 }, best = {};
    st.rows.forEach((r) => [...r.word].forEach((ch, i) => { if ((rank[r.marks[i]] || 0) > (rank[best[ch]] || 0)) best[ch] = r.marks[i]; }));
    $$('[data-k]', root).forEach((k) => { k.classList.remove('g', 'y', 'x'); if (best[k.dataset.k]) k.classList.add(best[k.dataset.k]); });
    const done = st.status !== 'playing';
    $('[data-go]', root).disabled = done; $('[data-w]', root).disabled = done;
    if (st.status === 'won') msg(root, `🎉 You got it!${st.reward ? ` +${fmt(st.reward)}` : ''}`);
    else if (st.status === 'lost') msg(root, `The word was “${st.answer}”. Try again tomorrow!`, true);
  };
  try { paint(await api.get('/brain/wordle')); } catch (e) { msg(root, e.message, true); }
  let cur = null;
  const go = async () => {
    try { const r = await api.post('/brain/wordle/guess', { word: typed }); setBal(r.mikCredit); typed = ''; cur = r; paint(r); } catch (e) { msg(root, e.message, true); const rowEls = $$('[data-b] > div', root); rowEls.forEach((d) => d.classList.remove('shake')); }
  };
  const key = (k) => {
    if (cur && cur.status !== 'playing') return;
    if (k === '⏎' || k === 'Enter') return go();
    if (k === '⌫' || k === 'Backspace') typed = typed.slice(0, -1);
    else if (/^[a-z]$/i.test(k) && typed.length < 5) typed += k.toLowerCase(); else return;
    msg(root, ''); if (cur) paint(cur); else api.get('/brain/wordle').then((s) => { cur = s; paint(s); });
  };
  $('[data-kb]', root).onclick = (e) => { const b = e.target.closest('[data-k]'); if (b) key(b.dataset.k); };
  const onKey = (e) => { if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.('input,textarea')) return; key(e.key); };
  document.addEventListener('keydown', onKey);
  setTimeout(async () => { try { cur = await api.get('/brain/wordle'); } catch {} }, 0);
  return () => document.removeEventListener('keydown', onKey);
}

// ───────────── Trivia Blitz ─────────────
export async function mountTrivia(root) {
  let info;
  try { info = await api.get('/brain/trivia'); } catch (e) { root.innerHTML = `<div class="v2-empty">${esc(e.message)}</div>`; return; }
  let timer = 0;
  stage(root, 'trivia');
  const lobby = (info2 = info) => {
    clearInterval(timer);
    root.innerHTML = `${head('🧠 Trivia Blitz', `${info2.left}/${info2.perDay} rounds left today`)}
      <div class="gx-lobby"><span class="big">🧠</span><p>${info2.questions} quick questions — faster answers score more. Earn credits for every point.</p><button class="btn-primary" data-go ${info2.left ? '' : 'disabled'}>Start round</button></div>
      <div class="v2-card"><b>Today’s top</b>${info2.top.map((t, i) => `<div class="lg-row"><span>${['🥇', '🥈', '🥉'][i] || i + 1}</span><span>${esc(t.name)}</span><b>${fmt(t.score)}</b></div>`).join('') || '<div class="muted">No scores yet</div>'}</div><div class="lg-msg" data-msg></div>`;
    $('[data-go]', root).onclick = begin;
  };
  async function begin() { try { question(await api.post('/brain/trivia/start')); } catch (e) { msg(root, e.message, true); } }
  function question(q) {
    clearInterval(timer);
    const t0 = Date.now();
    root.innerHTML = `${head(`Question ${q.n}/${q.of}`, `Score ${q.score}`)}<div class="gx-qdots">${Array.from({ length: q.of }, (_, i) => `<i class="${i < q.n - 1 ? 'done' : i === q.n - 1 ? 'now' : ''}"></i>`).join('')}</div><div class="lg-timer"><i data-bar></i></div><div class="gx-q"><small>${esc(q.category)}</small><h3>${esc(q.question)}</h3></div>
      <div class="lg-opts">${q.options.map((o, i) => `<button data-c="${i}"><span>${'ABCD'[i]}</span>${esc(o)}</button>`).join('')}</div><div class="lg-msg" data-msg></div>`;
    const bar = $('[data-bar]', root);
    let answered = false;
    const answer = async (c) => {
      if (answered) return; answered = true; clearInterval(timer);
      try {
        const r = await api.post('/brain/trivia/answer', { choice: c });
        $$('[data-c]', root).forEach((b) => { const i = Number(b.dataset.c); b.disabled = true; if (i === r.answer) b.classList.add('right'); else if (i === c) b.classList.add('wrong'); });
        msg(root, r.correct ? `✅ +${r.gained}` : '❌ Wrong', !r.correct);
        setTimeout(() => {
          if (!root.isConnected) return;
          if (r.done) { setBal(r.mikCredit); root.innerHTML = `${head('🏁 Round over', '')}<div class="v2-card lg-final"><div class="lg-crash-mult">${r.score}</div><p>${r.correctCount}/10 correct · +${fmt(r.reward)} mivooCredit</p><button class="btn-primary" data-again>Back</button></div>`; $('[data-again]', root).onclick = async () => lobby(await api.get('/brain/trivia')); }
          else question(r.next);
        }, 1300);
      } catch (e) { msg(root, e.message, true); }
    };
    $$('[data-c]', root).forEach((b) => (b.onclick = () => answer(Number(b.dataset.c))));
    timer = setInterval(() => { const p = (Date.now() - t0) / q.ms; bar.style.width = `${Math.max(0, 100 - p * 100)}%`; if (p >= 1) answer(-1); }, 100);
  }
  lobby();
}

// ───────────── Reaction Race ─────────────
export async function mountReaction(root) {
  let info; try { info = await api.get('/brain/reaction'); } catch (e) { root.innerHTML = `<div class="v2-empty">${esc(e.message)}</div>`; return; }
  const paintInfo = () => `<div class="v2-card"><b>Today’s fastest</b>${info.top.map((t, i) => `<div class="lg-row"><span>${['🥇', '🥈', '🥉'][i] || i + 1}</span><span>${esc(t.name)}</span><b>${t.ms} ms</b></div>`).join('') || '<div class="muted">No times yet</div>'}</div>`;
  stage(root, 'react');
  root.innerHTML = `${head('⚡ Reaction Race', `${info.left}/${info.perDay} tries left · best ${info.best ? info.best + ' ms' : '—'}`)}
    <button class="lg-react" data-pad data-state="idle">Tap to start</button><div class="lg-msg" data-msg></div><div data-info>${paintInfo()}</div>`;
  const pad = $('[data-pad]', root); let state = 'idle', t = 0;
  pad.onclick = async () => {
    if (state === 'idle') {
      try { const r = await api.post('/brain/reaction/start'); state = 'wait'; pad.dataset.state = 'wait'; pad.textContent = 'Wait for green…'; msg(root, ''); t = setTimeout(() => { state = 'go'; pad.dataset.state = 'go'; pad.textContent = 'TAP NOW!'; }, r.delay); } catch (e) { msg(root, e.message, true); }
    } else if (state === 'wait') { clearTimeout(t); state = 'idle'; pad.dataset.state = 'idle'; pad.textContent = 'Too early! Tap to retry'; try { await api.post('/brain/reaction/tap'); } catch {} }
    else if (state === 'go') {
      state = 'idle'; pad.dataset.state = 'idle';
      try { const r = await api.post('/brain/reaction/tap'); setBal(r.mikCredit); pad.textContent = `${r.ms} ms — tap to go again`; msg(root, r.reward ? `⚡ +${fmt(r.reward)} mivooCredit` : 'Faster = more credits (under 450 ms)'); info = await api.get('/brain/reaction'); $('[data-info]', root).innerHTML = paintInfo(); } catch (e) { msg(root, e.message, true); }
    }
  };
}

// ───────────── Duels ─────────────
const DUELS = { ttt: ['❌⭕', 'Tic-Tac-Toe', 'Classic 3 in a row'], c4: ['🔴🟡', 'Connect 4', 'Drop discs, link four'], dice: ['🎲', 'Dice Duel', 'Highest roll wins'], rps: ['✊✋✌️', 'Rock Paper Scissors', 'Read your rival'], ludo: ['🎲♟️', 'Ludo', 'Race your tokens home'], bagh: ['🐯🐐', 'Bagh-Chal', 'Tigers vs goats'] };
const DUEL_COL = { ttt: ['#6366f1', '#06b6d4'], c4: ['#ef4444', '#f59e0b'], dice: ['#10b981', '#06b6d4'], rps: ['#ec4899', '#8b5cf6'], ludo: ['#3b82f6', '#22c55e'], bagh: ['#f97316', '#eab308'] };
export function openChallenge(user) {
  modal(`⚔️ Challenge ${user.displayName || user.username}`, `<div class="lg-duel-pick">${Object.entries(DUELS).map(([k, [ic, n, d]], i) => `<label style="--a:${DUEL_COL[k][0]};--b:${DUEL_COL[k][1]}"><input type="radio" name="dg" value="${k}" ${i ? '' : 'checked'}/><span><em>${ic}</em><b>${n}</b><small>${d}</small></span></label>`).join('')}</div>
    <div class="gx-stake"><span>Stake each</span><input type="number" min="0" step="50" value="0" data-st/><div class="gx-chips">${[0, 100, 500, 1000].map((n) => `<button type="button" data-sk="${n}">${n || 'Free'}</button>`).join('')}</div></div><div class="lg-msg" data-msg></div>
    <div class="row"><button class="btn-ghost" data-close style="flex:1">Cancel</button><button class="btn-ghost" data-howto style="flex:1">❓ Rules</button><button class="btn-primary" data-send style="flex:1">Send challenge</button></div>`, (bg, close) => {
    $('[data-howto]', bg).onclick = () => { const k = $('input[name=dg]:checked', bg).value; openHowTo(k === 'dice' ? 'duel-dice' : k, 'Duels (1 v 1)'); };
    bg.querySelectorAll('[data-sk]').forEach((b) => (b.onclick = () => { $('[data-st]', bg).value = b.dataset.sk; }));
    $('[data-send]', bg).onclick = () => State.socket.emit('duel:challenge', { toUserId: user.id, game: $('input[name=dg]:checked', bg).value, stake: Number($('[data-st]', bg).value) || 0 }, (r) => { if (r?.error) msg(bg, r.error, true); else close?.(); });
  });
}

// Ludo board: 52 ring cells on a circle, each player's home column runs toward the centre.
function ludoBoard(d) {
  const L = d.ludo, S = 300, C = S / 2, R = 124, cells = [];
  const ang = (i) => ((i / 52) * 360 - 90) * (Math.PI / 180);
  const SAFE = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
  for (let i = 0; i < 52; i++) cells.push(`<i class="lc ${SAFE.has(i) ? 'safe' : ''}" style="left:${C + R * Math.cos(ang(i))}px;top:${C + R * Math.sin(ang(i))}px"></i>`);
  const pt = (p, pos, tk) => {
    if (pos === -1) { const bx = p === 0 ? 46 : S - 46, by = p === 0 ? 46 : S - 46; return [bx + (tk % 2) * 22 - 11, by + Math.floor(tk / 2) * 22 - 11]; }
    if (pos <= 50) { const a = ang((p * 26 + pos) % 52); return [C + R * Math.cos(a), C + R * Math.sin(a)]; }
    const a = ang((p * 26 + 50) % 52), k = (pos - 50) / 6; // 51..56 toward the centre
    return [C + R * (1 - k) * Math.cos(a), C + R * (1 - k) * Math.sin(a)];
  };
  const col = [0, 1].map((p) => { const a = ang((p * 26 + 50) % 52); return [1, 2, 3, 4, 5].map((k) => `<i class="lc home p${p}" style="left:${C + R * (1 - k / 6) * Math.cos(a)}px;top:${C + R * (1 - k / 6) * Math.sin(a)}px"></i>`).join(''); }).join('');
  const toks = [0, 1].flatMap((p) => L.pos[p].map((pos, tk) => {
    const [x, y] = pt(p, pos, tk);
    const can = d.status === 'live' && d.turn === d.you && p === d.you && L.movable.includes(tk);
    return `<button class="lt p${p} ${can ? 'can' : ''}" ${can ? `data-m="${tk}"` : 'disabled'} style="left:${x}px;top:${y}px">${pos === 56 ? '✓' : ''}</button>`;
  })).join('');
  const home = [0, 1].map((p) => L.pos[p].filter((x) => x === 56).length);
  return `<div class="lg-ludo" style="width:${S}px;height:${S}px">${cells.join('')}${col}<div class="lg-ludo-mid"><b>${home[0]}–${home[1]}</b><small>home</small></div>${toks}</div>`;
}

// Bagh-Chal board (5x5 points; diagonals only through even points).
let baghSel = null;
function baghBoard(d) {
  const S = 280, P = S / 4, you = d.you, B = d.board, G = d.bagh;
  let lines = '';
  for (let i = 0; i < 5; i++) lines += `<line x1="0" y1="${i * P}" x2="${S}" y2="${i * P}"/><line x1="${i * P}" y1="0" x2="${i * P}" y2="${S}"/>`;
  lines += `<line x1="0" y1="0" x2="${S}" y2="${S}"/><line x1="${S}" y1="0" x2="0" y2="${S}"/><line x1="${S / 2}" y1="0" x2="${S}" y2="${S / 2}"/><line x1="${S}" y1="${S / 2}" x2="${S / 2}" y2="${S}"/><line x1="${S / 2}" y1="${S}" x2="0" y2="${S / 2}"/><line x1="0" y1="${S / 2}" x2="${S / 2}" y2="0"/>`;
  const myTurn = d.status === 'live' && d.turn === you;
  const pts = B.map((v, i) => {
    const x = (i % 5) * P, y = Math.floor(i / 5) * P;
    const glyph = v === 'T' ? '🐯' : v === 'G' ? '🐐' : '';
    const sel = baghSel === i;
    return `<button class="bc-pt ${sel ? 'sel' : ''}" data-i="${i}" ${myTurn ? '' : 'disabled'} style="left:${x}px;top:${y}px">${glyph}</button>`;
  }).join('');
  return `<div class="lg-bagh" style="width:${S}px;height:${S}px"><svg width="${S}" height="${S}" stroke="currentColor" stroke-width="1.5" opacity=".5">${lines}</svg>${pts}</div>
    <div class="lg-ludo-ctl"><span>${you === 0 ? '🐐 You are the goats' : '🐯 You are the tigers'}</span><span>🐐 left ${G.goatsLeft} · captured ${G.captured}/5</span></div>`;
}
function baghClick(d, i, send) {
  if (d.you === 0) {
    if (d.bagh.goatsLeft > 0) return send('duel:move', { move: `p${i}` });
  }
  if (baghSel === null) { if (d.board[i] === (d.you === 0 ? 'G' : 'T')) { baghSel = i; paintDuel(d); } return; }
  const from = baghSel; baghSel = null;
  if (from === i) return paintDuel(d);
  send('duel:move', { move: `${from}-${i}` });
  paintDuel(d);
}
let duelBox = null;
const mark = (g, v) => (g === 'ttt' ? [`<b class="xo x">✕</b>`, `<b class="xo o">◯</b>`][v] : [`<b class="dsc r"></b>`, `<b class="dsc y"></b>`][v]);
const pip = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
const dieFace = (n, cls = '') => `<i class="gx-die ${cls}">${Array.from({ length: 9 }, (_, i) => `<u class="${(pip[n] || []).includes(i) ? 'on' : ''}"></u>`).join('')}</i>`;
function paintDuel(d) {
  if (!duelBox) { duelBox = document.createElement('div'); duelBox.className = 'lg-duel'; document.body.appendChild(duelBox); }
  const opp = d.players[1 - Math.max(0, d.you)];
  const foot = d.status === 'done' ? `<div class="lg-duel-res">${d.winner === -1 ? '🤝 ' + esc(d.reason) : d.winner === d.you ? `🏆 You won! ${d.payout ? '+' + fmt(d.payout) : ''}` : '😞 You lost'}<small>${esc(d.reason || '')}</small><button class="btn-primary" data-x>Close</button></div>` : '';
  let body = '';
  if (d.status === 'invite') {
    body = d.you === 1
      ? `<p><b>${esc(d.players[0].name)}</b> challenges you to <b>${esc(d.title)}</b>${d.stake ? ` for <b>${fmt(d.stake)}</b> each` : ''}.</p><div class="row"><button class="btn-ghost" data-no style="flex:1">Decline</button><button class="btn-primary" data-yes style="flex:1">Accept</button></div>`
      : `<p>Waiting for <b>${esc(opp.name)}</b> to accept…</p><button class="btn-ghost" data-no>Cancel</button>`;
  } else if (d.game === 'ttt') body = `<div class="lg-ttt">${d.board.map((c, i) => `<button data-m="${i}" ${c !== null || d.status === 'done' ? 'disabled' : ''}>${c === null ? '' : mark('ttt', c)}</button>`).join('')}</div>`;
  else if (d.game === 'c4') body = `<div class="lg-c4">${Array.from({ length: 7 }, (_, c) => `<button data-m="${c}" ${d.status === 'done' ? 'disabled' : ''}>▼</button>`).join('')}${d.board.map((v) => `<i>${v === null ? '' : mark('c4', v)}</i>`).join('')}</div>`;
  else if (d.game === 'dice') body = `<div class="lg-dice">${d.players.map((p, i) => `<div class="${d.status === 'done' && d.winner === i ? 'win' : ''}"><b>${esc(p.name)}</b><span class="dr">${d.rolls[i] ? `${dieFace(d.rolls[i][0], 'roll')}${dieFace(d.rolls[i][1], 'roll')}` : `${dieFace(0)}${dieFace(0)}`}</span><em>${d.rolls[i] ? d.rolls[i][0] + d.rolls[i][1] : '…'}</em></div>`).join('')}</div>${d.status === 'live' && !d.rolls[d.you] ? '<button class="btn-primary" data-m="roll">🎲 Roll</button>' : ''}`;
  else if (d.game === 'ludo') body = `${ludoBoard(d)}<div class="lg-ludo-ctl"><span>${d.you === 0 ? '🔵 You' : '🔴 You'} · ${d.ludo.die ? `🎲 ${d.ludo.die}` : ''} ${esc(d.ludo.note || '')}</span>${d.status === 'live' && d.turn === d.you && !d.ludo.die ? '<button class="btn-primary" data-m="roll">🎲 Roll</button>' : ''}</div>`;
  else if (d.game === 'bagh') body = baghBoard(d);
  else if (d.game === 'rps') body = `<div class="lg-rps">${['rock', 'paper', 'scissors'].map((m) => `<button data-m="${m}" class="${d.picks[d.you] === m ? 'mine' : ''}" ${d.status !== 'live' || d.picks[d.you] ? 'disabled' : ''}>${{ rock: '✊', paper: '✋', scissors: '✌️' }[m]}<small>${m}</small></button>`).join('')}</div><p>${d.picks.map((p, i) => `${esc(d.players[i].name)}: ${p === 'locked' ? '🔒' : p ? { rock: '✊', paper: '✋', scissors: '✌️' }[p] : '…'}`).join(' · ')}</p>`;
  const turn = d.status === 'live' && d.turn !== null ? (d.turn === d.you ? '<small class="turn you">Your turn</small>' : `<small class="turn">${esc(opp.name)}’s turn</small>`) : '';
  const col = DUEL_COL[d.game] || ['#6366f1', '#06b6d4'];
  const who = (i) => { const p = d.players[i], me = i === d.you, act = d.status === 'live' && d.turn === i; return `<div class="lg-p ${me ? 'me' : ''} ${act ? 'act' : ''} ${d.status === 'done' && d.winner === i ? 'won' : ''}"><span class="av">${esc((p.name || '?').slice(0, 1).toUpperCase())}</span><b>${esc(p.name)}</b>${me ? '<small>you</small>' : ''}</div>`; };
  const pot = d.stake ? `<span class="lg-pot">🏆 ${fmt(d.stake * 2)}</span>` : '';
  duelBox.innerHTML = `<div class="lg-duel-card" style="--a:${col[0]};--b:${col[1]}"><div class="lg-arena"><div class="lg-duel-top"><b>${(DUELS[d.game] || [''])[0]} ${esc(d.title)}</b>${d.status === 'live' ? '<button class="btn-ghost btn-sm" data-resign>Resign</button>' : ''}</div><div class="lg-vs">${who(0)}<div class="vs"><i>VS</i>${pot}</div>${who(1)}</div></div><div class="lg-arena-body">${turn}${d.reason && d.status === 'live' ? `<small>${esc(d.reason)}</small>` : ''}${body}${foot}</div></div>`;
  const send = (ev, extra = {}) => State.socket.emit(ev, { id: d.id, ...extra }, (r) => { if (r?.error) { const m = document.createElement('small'); m.className = 'lg-msg bad'; m.textContent = r.error; duelBox.querySelector('.lg-duel-card').appendChild(m); } });
  $('[data-yes]', duelBox)?.addEventListener('click', () => send('duel:accept'));
  $('[data-no]', duelBox)?.addEventListener('click', () => send('duel:decline'));
  $('[data-resign]', duelBox)?.addEventListener('click', () => send('duel:resign'));
  $('[data-x]', duelBox)?.addEventListener('click', () => { duelBox.remove(); duelBox = null; });
  $$('.bc-pt', duelBox).forEach((b) => (b.onclick = () => baghClick(d, Number(b.dataset.i), send)));
  $$('[data-m]', duelBox).forEach((b) => (b.onclick = () => send('duel:move', { move: d.game === 'dice' ? 0 : isNaN(b.dataset.m) ? b.dataset.m : Number(b.dataset.m) })));
}
export function initDuels(socket) {
  socket.on('duel:state', (d) => { paintDuel(d); if (d.status === 'done' && State.me) socket.emit('session:ping', {}, () => {}); });
  socket.emit('duel:state', {}, (r) => { if (r?.duel) paintDuel(r.duel); });
}
