// Candy Rush (Game Lounge): 7x7 cluster-pays tumble slot. The server plays the whole round
// (tumbles, multiplier spots, free spins); this file only animates what it is told.
import { api } from './api.js';
import { State } from './app.js';
import { $, $$, modal } from './ui.js';

const N = 7;
const fmt = (n) => Number(n || 0).toLocaleString();
const BETS = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000];
const SCATTER = 7;
let BUY_X = 21;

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

// ── Sound: everything is synthesised with Web Audio, so there are no audio files to load.
const MUTE_KEY = 'mig33_cr_mute';
function makeSfx() {
  let ac = null; let muted = localStorage.getItem(MUTE_KEY) === '1';
  const ctx = () => { if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; } } if (ac.state === 'suspended') ac.resume(); return ac; };
  function tone(f, dur = 0.15, type = 'sine', vol = 0.18, delay = 0, slideTo = 0) {
    if (muted) return; const a = ctx(); if (!a) return;
    const t = a.currentTime + delay; const o = a.createOscillator(); const g = a.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.03);
  }
  const PENTA = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.5, 1567.98];
  return {
    get muted() { return muted; },
    toggle() { muted = !muted; localStorage.setItem(MUTE_KEY, muted ? '1' : '0'); if (!muted) { ctx(); this.click(); } return muted; },
    unlock() { ctx(); },
    click() { tone(660, 0.07, 'triangle', 0.12); },
    spin() { tone(220, 0.25, 'sawtooth', 0.07, 0, 520); tone(330, 0.2, 'triangle', 0.08, 0.06, 760); },
    drop() { tone(150, 0.14, 'sine', 0.22, 0, 55); tone(95, 0.12, 'triangle', 0.12, 0.05, 50); },
    land(n = 1) { tone(880 * (1 + n * 0.22), 0.4, 'sine', 0.18); tone(1320 * (1 + n * 0.22), 0.5, 'triangle', 0.1, 0.07); },
    roll() { for (let n = 0; n < 16; n++) tone(180 + n * 26, 0.09, 'square', 0.035, n * 0.085); },
    win(step = 0, size = 5) { const i = Math.min(step, 5); [0, 2, 4].forEach((k, n) => tone(PENTA[Math.min(8, i + k)], 0.22, 'triangle', 0.16, n * 0.055)); if (size >= 10) tone(PENTA[8], 0.3, 'sine', 0.12, 0.2); },
    pop() { tone(900, 0.09, 'square', 0.06, 0, 300); },
    spot(level = 1) { tone(1200 + level * 90, 0.16, 'sine', 0.12); tone(1800 + level * 120, 0.2, 'sine', 0.08, 0.06); },
    mult(level = 2) { const b = 330 * (1 + level * 0.12); [0, 1, 2].forEach((n) => tone(b * [1, 1.25, 1.5][n], 0.28, 'sawtooth', 0.09, n * 0.07)); },
    scatter() { tone(1568, 0.5, 'sine', 0.15); tone(2093, 0.6, 'sine', 0.1, 0.08); tone(2637, 0.7, 'sine', 0.07, 0.16); },
    bonus() { [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, n) => tone(f, 0.32, 'triangle', 0.16, n * 0.11)); tone(262, 0.9, 'sawtooth', 0.06, 0); },
    big() { for (let n = 0; n < 9; n++) tone(PENTA[n], 0.25, 'triangle', 0.15, n * 0.07); tone(130, 1.1, 'sawtooth', 0.07, 0.1); tone(1046, 0.9, 'sine', 0.12, 0.65); },
    lose() { tone(196, 0.3, 'sine', 0.07, 0, 150); },
  };
}

export function mountCandyRush(root) {
  const sfx = makeSfx();
  let dead = false, busy = false, turbo = false, auto = 0, betIdx = 3, level = Array.from({ length: N }, () => Array(N).fill(0)), grid = null;
  root.classList.add('gx', 'gx-candyrush');
  const cells = [];
  root.innerHTML = `${DEFS}<div class="cr">
    <div class="cr-logo"><span>Candy</span><b>RUSH</b></div>
    <div class="cr-fs hidden" data-fs><span data-fstext>FREE SPINS</span><em data-fstotal></em></div>
    <div class="cr-frame"><div class="cr-board" data-board>${Array.from({ length: N * N }, (_, i) => `<div class="cr-cell" data-i="${i}"><i class="cr-sp"></i><div class="cr-sym"></div></div>`).join('')}<div class="cr-pops" data-pops></div><div class="cr-banner hidden" data-banner></div></div></div>
    <div class="cr-meter" data-meter><span>🫙 <em data-metertext>Free spins guaranteed within 20 spins</em></span><u><i data-meterbar></i></u></div>
    <div class="cr-win"><small>WIN</small><b data-win>0</b><i data-x></i></div>
    <div class="cr-msg" data-msg>Match 5+ candies that touch. Winning spots grow multipliers!</div>
    <div class="cr-ctl">
      <div class="cr-bet"><button type="button" data-bm aria-label="Lower bet">−</button><div><small>BET</small><b data-bet>${fmt(BETS[betIdx])}</b></div><button type="button" data-bp aria-label="Raise bet">+</button></div>
      <button type="button" class="cr-spin" data-spin><span>SPIN</span></button>
      <div class="cr-side"><button type="button" data-turbo class="cr-mini">⚡ Turbo</button><button type="button" data-auto class="cr-mini">⟳ Auto</button><button type="button" data-snd class="cr-mini"></button><button type="button" data-info class="cr-mini">ⓘ Rules</button></div>
    </div>
    <button type="button" class="cr-buy" data-buy><span>BUY FREE SPINS</span><b data-buycost></b></button></div>`;
  const board = $('[data-board]', root);
  $$('.cr-cell', root).forEach((c) => cells.push(c));
  const wait = (ms) => new Promise((r) => setTimeout(r, dead ? 0 : turbo ? ms * 0.35 : ms * 2.0));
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
  // Candies fall column by column, bottom row first. Returns how long the whole fall takes.
  function paintGrid(g, dropAll = false) {
    const k = turbo ? 0.25 : 1;
    const dur = turbo ? 320 : 900;
    let seen = 0; let held = 0; let last = 0;
    for (let x = 0; x < N; x++) {
      // Two scatters already down: the columns still to come arrive one by one.
      const tease = dropAll && !turbo && seen >= 2;
      if (tease) held += 620;
      for (let y = N - 1; y >= 0; y--) {
        const c = cells[idx(y, x)]; const sym = $('.cr-sym', c); const s = g[y][x];
        const changed = dropAll || !grid || grid[y][x] !== s || c.classList.contains('gone');
        c.classList.remove('win', 'gone', 'scat', 'tease');
        if (!changed) continue;
        const delay = (dropAll ? x * 110 + (N - 1 - y) * 55 : (N - 1 - y) * 60 + x * 30) * k + held;
        last = Math.max(last, delay);
        sym.innerHTML = symSvg(s);
        sym.style.setProperty('--d', `${delay}ms`);
        sym.style.setProperty('--dur', `${dur}ms`);
        sym.classList.remove('drop'); void sym.offsetWidth; sym.classList.add('drop');
        if (tease) { c.classList.add('tease'); later(delay + dur, () => c.classList.remove('tease')); }
        if (s === SCATTER) {
          const n = dropAll ? ++seen : 1;
          later(delay + dur * 0.7, () => { sfx.land(n); burst(x, y); });
        }
      }
      if (tease) later((x * 110) * k + held - 500, () => { sfx.roll(); say('🫙🫙 One more scatter…'); });
    }
    grid = g.map((r) => r.slice());
    return last + dur;
  }
  const later = (ms, fn) => setTimeout(() => { if (!dead) fn(); }, Math.max(0, ms));
  // A scatter touching down: shockwave ring and a spray of stars.
  function burst(x, y) {
    const host = $('[data-pops]', root); const left = `${((x + 0.5) / N) * 100}%`; const top = `${((y + 0.5) / N) * 100}%`;
    const add = (el, ms) => { el.style.left = left; el.style.top = top; host.appendChild(el); setTimeout(() => el.remove(), ms); };
    const ring = document.createElement('i'); ring.className = 'cr-ring'; add(ring, 1300);
    for (let i = 0; i < 10; i++) {
      const p = document.createElement('i'); p.className = 'cr-spark'; p.textContent = ['✦', '✧', '★'][i % 3];
      p.style.setProperty('--dx', `${Math.cos(i * 0.63) * 62}px`); p.style.setProperty('--dy', `${Math.sin(i * 0.63) * 62}px`); add(p, 1000);
    }
  }
  // Wait for a fall to finish (wait() stretches its argument, so this one is in real time).
  const settle = (ms) => new Promise((r) => setTimeout(r, dead ? 0 : ms + 120));
  function pop(cl, text, big = false) {
    const mx = cl.cells.reduce((a, [, x]) => a + x, 0) / cl.cells.length; const my = cl.cells.reduce((a, [y]) => a + y, 0) / cl.cells.length;
    const p = document.createElement('div'); p.className = `cr-pop${big ? ' mult' : ''}`; p.textContent = text;
    p.style.left = `${((mx + 0.5) / N) * 100}%`; p.style.top = `${((my + 0.5) / N) * 100}%`;
    $('[data-pops]', root).appendChild(p); setTimeout(() => p.remove(), turbo ? 500 : 1500);
    for (let i = 0; i < 7; i++) { const k = document.createElement('i'); k.className = 'cr-spark'; k.textContent = ['✦', '✧', '★'][i % 3]; k.style.left = p.style.left; k.style.top = p.style.top; k.style.setProperty('--dx', `${Math.cos(i * 0.9) * (30 + i * 6)}px`); k.style.setProperty('--dy', `${Math.sin(i * 0.9) * (30 + i * 6)}px`); $('[data-pops]', root).appendChild(k); setTimeout(() => k.remove(), 1000); }
  }
  // 3+ scatters: the jars leap off the board into the middle, blow up, and the free spins count up.
  async function scatterShow(count, g, spins) {
    const show = document.createElement('div'); show.className = 'cr-show';
    const rain = Array.from({ length: 40 }, (_, i) => `<s style="--x:${(i * 41) % 100}%;--d:${1100 + (i % 10) * 130}ms;--r:${(i % 2 ? 1 : -1) * (180 + (i % 5) * 90)}deg">${['🍬', '🍭', '🫙', '⭐'][i % 4]}</s>`).join('');
    show.innerHTML = `<div class="cr-rays"></div><i class="cr-wave"></i><i class="cr-wave two"></i>${rain}
      <div class="cr-show-title"><small>${count} SCATTERS</small><b>FREE SPINS</b><em data-n>0</em></div>`;
    const from = [];
    g.forEach((row, y) => row.forEach((s, x) => { if (s === SCATTER) from.push(cells[idx(y, x)].getBoundingClientRect()); }));
    from.slice(0, 7).forEach((r, i) => {
      const jar = document.createElement('u'); jar.innerHTML = symSvg(SCATTER);
      jar.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;--tx:${window.innerWidth / 2 - r.left - r.width / 2}px;--ty:${window.innerHeight * 0.42 - r.top - r.height / 2}px;--i:${i * 90}ms`;
      show.appendChild(jar);
    });
    document.body.appendChild(show);
    sfx.scatter(); sfx.roll();
    try { navigator.vibrate?.([60, 40, 60, 40, 200]); } catch {}
    later(1100, () => { sfx.bonus(); root.classList.remove('cr-shake'); void root.offsetWidth; root.classList.add('cr-shake'); later(1000, () => root.classList.remove('cr-shake')); });
    later(1300, () => {
      const n = $('[data-n]', show); const t0 = performance.now();
      const tick = (t) => { const k = Math.min(1, (t - t0) / 1200); n.textContent = Math.round(spins * k); if (k < 1 && n.isConnected) requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    });
    await new Promise((r) => setTimeout(r, turbo ? 1900 : 4200));
    show.remove();
  }
  // Win popup with a count-up, tiered by how many bets were won.
  function winPopup(payout, bet, mult, extra = '') {
    return new Promise((resolve) => {
      const tier = mult >= 100 ? ['EPIC WIN', 'epic'] : mult >= 25 ? ['MEGA WIN', 'mega'] : mult >= 8 ? ['BIG WIN', 'big'] : mult >= 1 ? ['NICE WIN', 'nice'] : ['YOU WON', 'small'];
      const pop = document.createElement('div'); pop.className = `cr-winpop ${tier[1]}`;
      const coins = tier[1] === 'small' ? 0 : tier[1] === 'nice' ? 14 : 28;
      pop.innerHTML = `<div class="cr-wp-card"><div class="cr-wp-rays"></div><small>${tier[0]}</small><b data-n>0</b><span>mivooCredit</span><div class="cr-wp-meta"><em>${fmt(bet)} bet</em><em>${mult >= 1 ? `${Number(mult).toFixed(mult >= 10 ? 0 : 1)}×` : `${Number(mult).toFixed(2)}×`}</em></div>${extra ? `<p>${extra}</p>` : ''}<button type="button">Collect</button>${Array.from({ length: coins }, (_, i) => `<i style="--x:${(i * 37) % 100}%;--d:${(i % 9) * 120}ms;--s:${0.7 + (i % 4) * 0.2}"></i>`).join('')}</div>`;
      document.body.appendChild(pop);
      const n = $('[data-n]', pop); const dur = turbo ? 500 : Math.min(2600, 900 + mult * 25); const t0 = performance.now();
      const tick = (t) => { const k = Math.min(1, (t - t0) / dur); n.textContent = fmt(Math.floor(payout * (1 - (1 - k) ** 3))); if (k < 1 && pop.isConnected) requestAnimationFrame(tick); else n.textContent = fmt(payout); };
      requestAnimationFrame(tick);
      let done = false; const close = () => { if (done) return; done = true; pop.classList.add('out'); setTimeout(() => { pop.remove(); resolve(); }, 220); };
      $('button', pop).onclick = close; pop.onclick = (e) => { if (e.target === pop) close(); };
      setTimeout(close, auto > 0 || turbo ? 1800 : (tier[1] === 'small' || tier[1] === 'nice') ? 3200 : 7000);
    });
  }
  // Chain reaction badge: grows with every tumble in the same spin.
  function combo(n) {
    const p = document.createElement('div'); p.className = 'cr-combo'; p.textContent = `COMBO ×${n}`;
    p.style.fontSize = `${Math.min(46, 22 + n * 5)}px`;
    $('[data-pops]', root).appendChild(p); setTimeout(() => p.remove(), 1300);
  }
  // The server guarantees a bonus within 20 paid spins; show how close it is.
  function paintMeter(left, every = 20) {
    const m = $('[data-meter]', root);
    $('[data-metertext]', root).textContent = left <= 1 ? 'NEXT SPIN: FREE SPINS GUARANTEED!' : `Free spins guaranteed within ${left} spins`;
    $('[data-meterbar]', root).style.width = `${((every - left) / every) * 100}%`;
    m.classList.toggle('hot', left <= 5);
  }
  const banner = async (html, ms = 1600) => { const b = $('[data-banner]', root); b.innerHTML = html; b.classList.remove('hidden'); await wait(ms); b.classList.add('hidden'); };

  async function animate(res) {
    const b = res.bet; let shown = 0;
    const fsBox = $('[data-fs]', root); let fsTotal = 0;
    const firstFree = res.spins.findIndex((x) => x.type === 'free');
    for (let si = 0; si < res.spins.length && !dead; si++) {
      const sp = res.spins[si];
      if (sp.type === 'free' && si === firstFree) {
        await banner(`<h3>FREE SPINS!</h3><p>Multiplier spots stay</p>`, 700);
        fsBox.classList.remove('hidden');
        paintSpots(Array.from({ length: N }, () => Array(N).fill(0)));
      }
      if (sp.type === 'free') {
        $('[data-fstext]', root).textContent = sp.left === 0 ? 'LAST FREE SPIN' : `FREE SPINS LEFT: ${sp.left}`;
        if (sp.retrigger) say(`+${sp.retrigger} free spins!`);
      }
      if (sp.type === 'base') paintSpots(Array.from({ length: N }, () => Array(N).fill(0)));
      const fall = paintGrid(sp.first, true);
      for (let x = 0; x < N; x++) later(x * (turbo ? 28 : 110) + (turbo ? 200 : 620), () => sfx.drop());
      await settle(fall);
      let spinWin = 0; let stepNo = 0;
      for (const st of sp.steps) {
        if (dead) return;
        const hit = new Set();
        for (const cl of st.clusters) {
          cl.cells.forEach(([y, x]) => { cells[idx(y, x)].classList.add('win'); hit.add(idx(y, x)); });
          pop(cl, cl.mult > 1 ? `${fmt(Math.max(1, Math.floor(cl.base * b)))} ×${cl.mult} = ${fmt(Math.max(1, Math.floor(cl.win * b)))}` : `+${fmt(Math.max(1, Math.floor(cl.win * b)))}`, cl.mult > 1);
        }
        const topMult = Math.max(...st.clusters.map((c) => c.mult));
        const biggest = Math.max(...st.clusters.map((c) => c.size));
        sfx.win(stepNo, biggest);
        if (topMult > 1) setTimeout(() => sfx.mult(Math.log2(topMult) + 1), 140); else setTimeout(() => sfx.spot(stepNo), 140);
        stepNo++;
        if (stepNo >= 2) combo(stepNo);
        paintSpots(st.spots, hit);
        spinWin += st.win; shown += st.win; setWin(shown * b);
        say(`Cluster win! ${fmt(Math.floor(spinWin * b))}`);
        await wait(900);
        cells.forEach((c) => { if (c.classList.contains('win')) { c.classList.remove('win'); c.classList.add('gone'); $('.cr-sym', c).classList.remove('drop'); } });
        sfx.pop();
        await wait(260);
        const refill = paintGrid(st.grid);
        later(refill * 0.6, () => sfx.drop());
        await settle(refill);
      }
      const sc = sp.scatters;
      if (sc > 0) { (sp.last || sp.first).forEach((row, y) => row.forEach((s, x) => { if (s === SCATTER) cells[idx(y, x)].classList.add('scat'); })); }
      if (sp.type === 'base' && sc >= 3) { await wait(350); await scatterShow(sc, sp.last || sp.first, res.freeSpinsAwarded); }
      else if (sc === 2) say('🫙🫙 So close — 2 scatters');
      else if (sp.type === 'free' && sp.retrigger) await banner(`<h3>${sc} SCATTERS</h3><p>+${sp.retrigger} free spins</p>`, 1300);
      if (sp.type === 'free') { fsTotal += sp.win; $('[data-fstotal]', root).textContent = `Bonus ${fmt(Math.floor(fsTotal * b))}`; }
    }
    fsBox.classList.add('hidden');
    return shown;
  }

  async function spin(buy = false) {
    if (busy || dead) return;
    sfx.unlock();
    const unit = bet();
    const amount = buy ? unit * BUY_X : unit;
    const bal = Number(State.me?.mikCredit) || 0;
    if (bal < amount) { say('Not enough mivooCredit', true); auto = 0; syncBtns(); return; }
    busy = true; syncBtns(); setWin(0); $('[data-x]', root).textContent = ''; $('[data-fs]', root).classList.add('hidden');
    say('Good luck…');
    if (State.me) State.me.mikCredit = bal - amount; const bl = document.querySelector('[data-bal]'); if (bl) bl.textContent = fmt(bal - amount);
    let res;
    sfx.spin();
    try { res = await api.post('/funzone/candyrush', { bet: unit, buy }); }
    catch (e) {
      if (State.me) State.me.mikCredit = bal; if (bl) bl.textContent = fmt(bal);
      say(e.message || 'Could not spin', true); busy = false; auto = 0; syncBtns(); return;
    }
    // Start from a clean board for each new round.
    cells.forEach((c) => c.classList.remove('win', 'gone', 'scat'));
    if (res.buyX) { BUY_X = res.buyX; }
    await animate(res);
    if (dead) return;
    setWin(res.payout);
    if (res.bonusWithin) paintMeter(res.bonusWithin, res.bonusEvery);
    if (State.me) State.me.mikCredit = res.mikCredit; if (bl) bl.textContent = fmt(res.mikCredit);
    if (res.payout > 0) {
      $('[data-x]', root).textContent = `${res.mult}×`;
      say(res.capped ? `🏆 MAX WIN! +${fmt(res.payout)}` : res.payout >= amount ? `✅ You won ${fmt(res.payout)}!` : `Won ${fmt(res.payout)}`);
      $('.cr-win', root).classList.remove('boom'); void $('.cr-win', root).offsetWidth;
      if (res.payout >= amount * 5) { $('.cr-win', root).classList.add('boom'); sfx.big(); } else if (res.payout >= amount) sfx.win(2, 6);
      await winPopup(res.payout, amount, res.payout / amount, res.triggered ? `🎁 Free spins ${res.buy ? 'bonus' : 'round'} total` : '');
    } else { say('No win this time. Spin again!'); sfx.lose(); }
    busy = false;
    if (!buy && auto > 0 && !res.triggered && res.mult < 50) { auto--; syncBtns(); if (auto > 0) { await wait(500); return spin(); } }
    else auto = 0;
    syncBtns();
  }
  function syncBtns() {
    $('[data-spin]', root).disabled = busy;
    $('[data-spin] span', root).textContent = busy ? '…' : 'SPIN';
    $('[data-bet]', root).textContent = fmt(bet());
    const bb = $('[data-buy]', root); bb.disabled = busy; $('[data-buycost]', root).textContent = fmt(bet() * BUY_X);
    $('[data-snd]', root).textContent = sfx.muted ? '🔇 Sound' : '🔊 Sound';
    $('[data-turbo]', root).classList.toggle('on', turbo);
    const a = $('[data-auto]', root); a.classList.toggle('on', auto > 0); a.textContent = auto > 0 ? `⟳ ${auto} left` : '⟳ Auto';
    [$('[data-bm]', root), $('[data-bp]', root)].forEach((b) => { b.disabled = busy; });
  }

  // First paint: an idle board.
  const idle = Array.from({ length: N }, (_, y) => Array.from({ length: N }, (_, x) => (y * 3 + x * 2 + (y > 3 ? 1 : 0)) % 7));
  paintGrid(idle, true); paintSpots(level);
  syncBtns();

  $('[data-spin]', root).onclick = () => spin();
  let buyArmed = 0;
  $('[data-buy]', root).onclick = (e) => {
    if (busy) return;
    sfx.click();
    if (!buyArmed) {
      buyArmed = setTimeout(() => { buyArmed = 0; $('[data-buy] span', root).textContent = 'BUY FREE SPINS'; }, 3500);
      $('[data-buy] span', root).textContent = 'TAP AGAIN TO CONFIRM';
      return;
    }
    clearTimeout(buyArmed); buyArmed = 0; $('[data-buy] span', root).textContent = 'BUY FREE SPINS';
    spin(true);
  };
  $('[data-snd]', root).onclick = () => { sfx.toggle(); syncBtns(); };
  $('[data-bm]', root).onclick = () => { sfx.click(); betIdx = Math.max(0, betIdx - 1); syncBtns(); };
  $('[data-bp]', root).onclick = () => { sfx.click(); betIdx = Math.min(BETS.length - 1, betIdx + 1); syncBtns(); };
  $('[data-turbo]', root).onclick = () => { turbo = !turbo; syncBtns(); };
  $('[data-auto]', root).onclick = () => { if (auto > 0) auto = 0; else { auto = 10; if (!busy) spin(); } syncBtns(); };
  $('[data-info]', root).onclick = () => modal('Candy Rush rules', `<div class="cr-rules">
    <p><b>Win:</b> land 5 or more of the same candy touching up, down, left or right. Winning candies pop and new ones tumble in until nothing wins.</p>
    <p><b>Multiplier spots:</b> every winning cell marks a spot. The first win only marks a spot; win on it again and it becomes ×2, then ×4, ×8 … up to ×128. A cluster pays times the sum of the spots it covers (×2 and ×8 = ×10).</p>
    <p><b>Free spins:</b> 3 or more 🫙 scatters on the grid when the spin finishes start 10–30 free spins. Spots are kept for the whole bonus, and more scatters add spins.</p>
    <p><b>Bears</b> pay the most, then the star, heart, lolly and bean candies. Bigger clusters pay more.</p>
    <p><b>Buy bonus:</b> pay ${BUY_X}× your bet to land 3–7 scatters and start the free spins. Return is about the same as normal play.</p>
    <p><b>Max win:</b> ${fmt(5000)}× your bet per spin. Bets ${fmt(BETS[0])}–${fmt(BETS[BETS.length - 1])} mivooCredit. </p>
    <p class="muted">Every spin is decided on the server. Play for fun and keep it in balance.</p></div>`);

  return () => { dead = true; if (buyArmed) clearTimeout(buyArmed); };
}
