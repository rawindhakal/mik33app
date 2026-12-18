// Candy Rush (Game Lounge): 7x7 cluster-pays tumble slot. The server plays the whole round
// (tumbles, multiplier spots, free spins); this file only animates what it is told.
import { api } from './api.js';
import { State } from './app.js';
import { $, $$, modal } from './ui.js';

const N = 7;
const fmt = (n) => Number(n || 0).toLocaleString();
const BETS = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000];
const SCATTER = 7;

const GRAD = {
  0: ['#bbf7d0', '#16a34a'], 1: ['#fed7aa', '#ea580c'], 2: ['#fbcfe8', '#db2777'], 3: ['#f5d0fe', '#a21caf'],
  4: ['#fecaca', '#dc2626'], 5: ['#fde68a', '#d97706'], 6: ['#ddd6fe', '#6d28d9'], 7: ['#e0f2fe', '#7dd3fc'],
};
const DEFS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>${Object.entries(GRAD).map(([k, [a, b]]) => `<linearGradient id="crg${k}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`).join('')}</defs></svg>`;

const star = (() => { const pts = []; for (let i = 0; i < 10; i++) { const r = i % 2 ? 20 : 45; const a = (Math.PI / 5) * i - Math.PI / 2; pts.push(`${(50 + r * Math.cos(a)).toFixed(1)},${(53 + r * Math.sin(a)).toFixed(1)}`); } return pts.join(' '); })();
const gloss = '<ellipse cx="38" cy="30" rx="16" ry="8" fill="#fff" opacity=".45" transform="rotate(-25 38 30)"/>';
const bear = (id, ear) => `<circle cx="28" cy="24" r="10" fill="url(#crg${id})"/><circle cx="72" cy="24" r="10" fill="url(#crg${id})"/><circle cx="28" cy="24" r="5" fill="${ear}" opacity=".5"/><circle cx="72" cy="24" r="5" fill="${ear}" opacity=".5"/>
  <ellipse cx="50" cy="80" rx="23" ry="16" fill="url(#crg${id})"/><circle cx="50" cy="46" r="28" fill="url(#crg${id})"/><ellipse cx="50" cy="55" rx="13" ry="9.5" fill="#fff" opacity=".55"/><ellipse cx="50" cy="51" rx="5" ry="3.5" fill="#3b1d2b"/>
  <circle cx="39" cy="40" r="3.6" fill="#2b1420"/><circle cx="61" cy="40" r="3.6" fill="#2b1420"/><circle cx="40" cy="39" r="1.2" fill="#fff"/><circle cx="62" cy="39" r="1.2" fill="#fff"/>${gloss}`;
const SYM = [
  `<polygon points="${star}" fill="url(#crg0)" stroke="#15803d" stroke-width="2" stroke-linejoin="round"/>${gloss}`,
  `<path d="M50 90C6 60 4 28 27 19c12-4 20 3 23 10 3-7 11-14 23-10 23 9 21 41-23 71z" fill="url(#crg1)" stroke="#c2410c" stroke-width="2"/>${gloss}`,
  `<circle cx="50" cy="50" r="41" fill="url(#crg2)" stroke="#be185d" stroke-width="2"/><path d="M50 50m-28 0a28 28 0 1 1 28 28" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".85"/><path d="M50 50m-12 0a12 12 0 1 1 12 12" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".85"/>${gloss}`,
  `<rect x="10" y="30" width="80" height="40" rx="20" fill="url(#crg3)" stroke="#86198f" stroke-width="2" transform="rotate(-32 50 50)"/><ellipse cx="36" cy="38" rx="15" ry="6" fill="#fff" opacity=".5" transform="rotate(-32 36 38)"/>`,
  bear(4, '#7f1d1d'), bear(5, '#78350f'), bear(6, '#3b0764'),
  `<rect x="36" y="6" width="28" height="12" rx="5" fill="#f472b6"/><path d="M50 14c-24 0-34 22-34 42 0 20 14 34 34 34s34-14 34-34c0-20-10-42-34-42z" fill="url(#crg7)" stroke="#38bdf8" stroke-width="2.5"/>
   ${[[36, 48, '#ef4444'], [52, 40, '#fbbf24'], [64, 54, '#22c55e'], [42, 66, '#a855f7'], [58, 72, '#f97316'], [30, 62, '#3b82f6'], [50, 56, '#ec4899']].map(([x, y, c]) => `<circle cx="${x}" cy="${y}" r="7" fill="${c}" stroke="#fff" stroke-width="1.5"/>`).join('')}
   <ellipse cx="34" cy="34" rx="7" ry="13" fill="#fff" opacity=".55" transform="rotate(20 34 34)"/>`,
];
const symSvg = (s) => `<svg viewBox="0 0 100 100" aria-hidden="true">${SYM[s] || ''}</svg>`;
const lvText = (lv) => (lv >= 2 ? `×${2 ** (lv - 1)}` : '');

export function mountCandyRush(root) {
  let dead = false, busy = false, turbo = false, auto = 0, betIdx = 3, level = Array.from({ length: N }, () => Array(N).fill(0)), grid = null;
  root.classList.add('gx', 'gx-candyrush');
  const cells = [];
  root.innerHTML = `${DEFS}<div class="cr">
    <div class="cr-logo"><span>Candy</span><b>RUSH</b></div>
    <div class="cr-fs hidden" data-fs><span data-fstext>FREE SPINS</span><em data-fstotal></em></div>
    <div class="cr-frame"><div class="cr-board" data-board>${Array.from({ length: N * N }, (_, i) => `<div class="cr-cell" data-i="${i}"><i class="cr-sp"></i><div class="cr-sym"></div></div>`).join('')}<div class="cr-pops" data-pops></div><div class="cr-banner hidden" data-banner></div></div></div>
    <div class="cr-win"><small>WIN</small><b data-win>0</b><i data-x></i></div>
    <div class="cr-msg" data-msg>Match 5+ candies that touch. Winning spots grow multipliers!</div>
    <div class="cr-ctl">
      <div class="cr-bet"><button type="button" data-bm aria-label="Lower bet">−</button><div><small>BET</small><b data-bet>${fmt(BETS[betIdx])}</b></div><button type="button" data-bp aria-label="Raise bet">+</button></div>
      <button type="button" class="cr-spin" data-spin><span>SPIN</span></button>
      <div class="cr-side"><button type="button" data-turbo class="cr-mini">⚡ Turbo</button><button type="button" data-auto class="cr-mini">⟳ Auto</button><button type="button" data-info class="cr-mini">ⓘ Rules</button></div>
    </div></div>`;
  const board = $('[data-board]', root);
  $$('.cr-cell', root).forEach((c) => cells.push(c));
  const wait = (ms) => new Promise((r) => setTimeout(r, dead ? 0 : turbo ? ms * 0.4 : ms));
  const bet = () => BETS[betIdx];
  const setWin = (v) => { $('[data-win]', root).textContent = fmt(Math.floor(v)); };
  const say = (t, bad = false) => { const m = $('[data-msg]', root); m.textContent = t; m.className = `cr-msg${bad ? ' bad' : ''}`; };
  const idx = (y, x) => y * N + x;

  function paintSpots(lv, pulse = null) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const sp = cells[idx(y, x)].firstElementChild; const l = lv[y][x];
      sp.className = `cr-sp${l ? ` on l${Math.min(l, 8)}` : ''}${pulse && pulse.has(idx(y, x)) ? ' pulse' : ''}`;
      sp.textContent = lvText(l);
    }
    level = lv;
  }
  function paintGrid(g, dropAll = false) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const c = cells[idx(y, x)]; const sym = $('.cr-sym', c); const s = g[y][x];
      const changed = dropAll || !grid || grid[y][x] !== s || c.classList.contains('gone');
      c.classList.remove('win', 'gone', 'scat');
      if (changed) {
        sym.innerHTML = symSvg(s);
        sym.style.setProperty('--d', `${(dropAll ? x * 45 + y * 18 : (N - y) * 12 + x * 8) * (turbo ? 0.4 : 1)}ms`);
        sym.classList.remove('drop'); void sym.offsetWidth; sym.classList.add('drop');
      }
    }
    grid = g.map((r) => r.slice());
  }
  function pop(cl, text) {
    const mx = cl.cells.reduce((a, [, x]) => a + x, 0) / cl.cells.length; const my = cl.cells.reduce((a, [y]) => a + y, 0) / cl.cells.length;
    const p = document.createElement('div'); p.className = 'cr-pop'; p.textContent = text;
    p.style.left = `${((mx + 0.5) / N) * 100}%`; p.style.top = `${((my + 0.5) / N) * 100}%`;
    $('[data-pops]', root).appendChild(p); setTimeout(() => p.remove(), turbo ? 500 : 1100);
  }
  const banner = async (html, ms = 1600) => { const b = $('[data-banner]', root); b.innerHTML = html; b.classList.remove('hidden'); await wait(ms); b.classList.add('hidden'); };

  async function animate(res) {
    const b = res.bet; let shown = 0;
    const fsBox = $('[data-fs]', root); let fsTotal = 0;
    for (let si = 0; si < res.spins.length && !dead; si++) {
      const sp = res.spins[si];
      if (sp.type === 'free' && si === 1) {
        await banner(`<h3>FREE SPINS!</h3><p>${res.freeSpinsAwarded} spins · multiplier spots stay</p>`, 2000);
        fsBox.classList.remove('hidden');
      }
      if (sp.type === 'free') {
        $('[data-fstext]', root).textContent = sp.left === 0 ? 'LAST FREE SPIN' : `FREE SPINS LEFT: ${sp.left}`;
        if (sp.retrigger) say(`+${sp.retrigger} free spins!`);
      }
      if (sp.type === 'base') paintSpots(Array.from({ length: N }, () => Array(N).fill(0)));
      paintGrid(sp.first, true);
      await wait(620);
      const sc = sp.scatters;
      if (sc > 0) { sp.first.forEach((row, y) => row.forEach((s, x) => { if (s === SCATTER) cells[idx(y, x)].classList.add('scat'); })); }
      if (sp.type === 'base' && sc >= 3) { await banner(`<h3>${sc} SCATTERS</h3><p>${res.freeSpinsAwarded} free spins!</p>`, 1500); }
      else if (sp.type === 'free' && sp.retrigger) await banner(`<h3>${sc} SCATTERS</h3><p>+${sp.retrigger} free spins</p>`, 1300);
      let spinWin = 0;
      for (const st of sp.steps) {
        if (dead) return;
        const hit = new Set();
        for (const cl of st.clusters) {
          cl.cells.forEach(([y, x]) => { cells[idx(y, x)].classList.add('win'); hit.add(idx(y, x)); });
          pop(cl, `+${fmt(Math.max(1, Math.floor(cl.win * b)))}${cl.mult > 1 ? ` ×${cl.mult}` : ''}`);
        }
        paintSpots(st.spots, hit);
        spinWin += st.win; shown += st.win; setWin(shown * b);
        say(`Cluster win! ${fmt(Math.floor(spinWin * b))}`);
        await wait(760);
        cells.forEach((c) => { if (c.classList.contains('win')) { c.classList.remove('win'); c.classList.add('gone'); $('.cr-sym', c).classList.remove('drop'); } });
        await wait(260);
        paintGrid(st.grid);
        await wait(520);
      }
      if (sp.type === 'free') { fsTotal += sp.win; $('[data-fstotal]', root).textContent = `Bonus ${fmt(Math.floor(fsTotal * b))}`; }
    }
    fsBox.classList.add('hidden');
    return shown;
  }

  async function spin() {
    if (busy || dead) return;
    const amount = bet();
    const bal = Number(State.me?.mikCredit) || 0;
    if (bal < amount) { say('Not enough migCredit', true); auto = 0; syncBtns(); return; }
    busy = true; syncBtns(); setWin(0); $('[data-x]', root).textContent = ''; $('[data-fs]', root).classList.add('hidden');
    say('Good luck…');
    if (State.me) State.me.mikCredit = bal - amount; const bl = document.querySelector('[data-bal]'); if (bl) bl.textContent = fmt(bal - amount);
    let res;
    try { res = await api.post('/funzone/candyrush', { bet: amount }); }
    catch (e) {
      if (State.me) State.me.mikCredit = bal; if (bl) bl.textContent = fmt(bal);
      say(e.message || 'Could not spin', true); busy = false; auto = 0; syncBtns(); return;
    }
    // Start from a clean board for each new round.
    cells.forEach((c) => c.classList.remove('win', 'gone', 'scat'));
    await animate(res);
    if (dead) return;
    setWin(res.payout);
    if (State.me) State.me.mikCredit = res.mikCredit; if (bl) bl.textContent = fmt(res.mikCredit);
    if (res.payout > 0) {
      $('[data-x]', root).textContent = `${res.mult}×`;
      say(res.capped ? `🏆 MAX WIN! +${fmt(res.payout)}` : res.payout >= amount ? `✅ You won ${fmt(res.payout)}!` : `Won ${fmt(res.payout)}`);
      $('.cr-win', root).classList.remove('boom'); void $('.cr-win', root).offsetWidth; if (res.payout >= amount * 5) $('.cr-win', root).classList.add('boom');
    } else say('No win this time. Spin again!');
    busy = false;
    if (auto > 0 && !res.triggered && res.mult < 50) { auto--; syncBtns(); if (auto > 0) { await wait(500); return spin(); } }
    else auto = 0;
    syncBtns();
  }
  function syncBtns() {
    $('[data-spin]', root).disabled = busy;
    $('[data-spin] span', root).textContent = busy ? '…' : 'SPIN';
    $('[data-bet]', root).textContent = fmt(bet());
    $('[data-turbo]', root).classList.toggle('on', turbo);
    const a = $('[data-auto]', root); a.classList.toggle('on', auto > 0); a.textContent = auto > 0 ? `⟳ ${auto} left` : '⟳ Auto';
    [$('[data-bm]', root), $('[data-bp]', root)].forEach((b) => { b.disabled = busy; });
  }

  // First paint: an idle board.
  const idle = Array.from({ length: N }, (_, y) => Array.from({ length: N }, (_, x) => (y * 3 + x * 2 + (y > 3 ? 1 : 0)) % 7));
  paintGrid(idle, true); paintSpots(level);
  syncBtns();

  $('[data-spin]', root).onclick = () => spin();
  $('[data-bm]', root).onclick = () => { betIdx = Math.max(0, betIdx - 1); syncBtns(); };
  $('[data-bp]', root).onclick = () => { betIdx = Math.min(BETS.length - 1, betIdx + 1); syncBtns(); };
  $('[data-turbo]', root).onclick = () => { turbo = !turbo; syncBtns(); };
  $('[data-auto]', root).onclick = () => { if (auto > 0) auto = 0; else { auto = 10; if (!busy) spin(); } syncBtns(); };
  $('[data-info]', root).onclick = () => modal('Candy Rush rules', `<div class="cr-rules">
    <p><b>Win:</b> land 5 or more of the same candy touching up, down, left or right. Winning candies pop and new ones tumble in until nothing wins.</p>
    <p><b>Multiplier spots:</b> every winning cell marks a spot. Win on a marked spot again and it becomes ×2, then ×4, ×8 … up to ×128. A cluster pays times the total of the spots it covers.</p>
    <p><b>Free spins:</b> 3 or more 🫙 scatters on the first drop start 8–20 free spins. Spots are kept for the whole bonus, and more scatters add spins.</p>
    <p><b>Bears</b> pay the most, then the star, heart, lolly and bean candies. Bigger clusters pay more.</p>
    <p><b>Max win:</b> ${fmt(2000)}× your bet per spin. Bets ${fmt(BETS[0])}–${fmt(BETS[BETS.length - 1])} migCredit. Bonus buy is not available.</p>
    <p class="muted">Every spin is decided on the server. Play for fun and keep it in balance.</p></div>`);

  return () => { dead = true; };
}
