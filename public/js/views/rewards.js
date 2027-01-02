// Daily Rewards: an interactive page (ring progress, 7-day streak path, missions, milestones)
// plus the "Lucky Spin" popup that greets players on login while today's spin is unused.
import { api } from '../api.js';
import { State, refreshMe, openTab } from '../app.js';
import { Tabs } from '../tabs.js';
import { $, $$, esc, toast } from '../ui.js';
import { wheelHtml, spinTo } from '../spin-wheel.js';
import { isOff } from '../features.js';

const fmtK = (n) => (n >= 1000000 ? `${(n / 1000000).toFixed(1).replace(/\.0$/, '')}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : String(n));
const num = (n) => Number(n || 0).toLocaleString('en-US');

function ring(pct, label, sub) {
  const r = 46, c = 2 * Math.PI * r, off = c * (1 - Math.min(1, pct / 100));
  return `<div class="rw2-ring"><svg viewBox="0 0 110 110"><defs><linearGradient id="rwg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fde047"/><stop offset="1" stop-color="#f97316"/></linearGradient></defs>
    <circle cx="55" cy="55" r="${r}" fill="none" stroke="rgba(255,255,255,.25)" stroke-width="10"/>
    <circle class="rw2-arc" cx="55" cy="55" r="${r}" fill="none" stroke="url(#rwg)" stroke-width="10" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c}" data-off="${off}" transform="rotate(-90 55 55)"/></svg>
    <div class="rw2-ring-in"><b>${label}</b><small>${sub}</small></div></div>`;
}

function burst(el) {
  const r = el.getBoundingClientRect();
  const emo = ['✨', '🪙', '⭐', '🎉', '💎'];
  for (let i = 0; i < 14; i++) {
    const p = document.createElement('span');
    p.className = 'rw2-p'; p.textContent = emo[i % emo.length];
    p.style.cssText = `left:${r.left + r.width / 2}px;top:${r.top + r.height / 2}px;--dx:${(Math.random() - 0.5) * 220}px;--dy:${-60 - Math.random() * 160}px;`;
    document.body.appendChild(p);
    setTimeout(() => p.remove(), 1100);
  }
}

const animateRing = (root) => requestAnimationFrame(() => requestAnimationFrame(() => $$('.rw2-arc', root).forEach((a) => { a.style.strokeDashoffset = a.dataset.off; })));

// ------------------------------------------------------------------ page
export async function renderRewards(main) {
  main.innerHTML = `
    <div class="view-head">
      <button class="v2-inline-back" id="rw-back" aria-label="Back">←</button>
      <h2>🎁 Daily Rewards</h2><span class="spacer"></span>
      <div class="sub"><b id="rw-bal">💳 ${num(State.me.mikCredit)}</b></div>
    </div>
    <div class="view-body" id="rw-body"><div class="muted">Loading…</div></div>`;
  $('#rw-back', main).onclick = () => Tabs.goBack();
  await paintPage($('#rw-body', main));
}

async function paintPage(body) {
  let d;
  try { d = await api.get('/store/rewards'); } catch (e) { body.innerHTML = `<div class="muted">${esc(e.message)}</div>`; return; }
  const pct = Math.round(((d.dailyClaimed || 0) / Math.max(1, d.dailyMax || 1)) * 100);
  const ready = (d.missions || []).filter((m) => m.ready).length + (d.streak && !d.streak.claimed ? 1 : 0) + (d.milestones || []).filter((m) => m.ready).length;
  const sp = d.spin || {};
  const cur = d.streak?.dayInCycle || 1;

  const card = (m, locked) => {
    const p = Math.min(100, Math.round((m.progress / Math.max(1, m.target)) * 100));
    return `<div class="rw2-card ${m.ready ? 'ready' : ''} ${m.claimed ? 'done' : ''}">
      <div class="rw2-ic">${m.icon}</div>
      <div class="rw2-mid"><b>${esc(m.title)}</b><small>${esc(m.desc)} · +${m.xp} XP</small>
        <div class="rw2-bar"><i style="width:${p}%"></i></div><small class="rw2-n">${m.progress} / ${m.target}</small></div>
      <div class="rw2-act">${m.claimed ? '<span class="rw2-ok">✓</span>' : m.ready ? `<button class="rw2-claim" data-claim="${m.code}">+${fmtK(m.reward)}</button>` : `<span class="rw2-lock">${locked ? '🔒' : '+' + fmtK(m.reward)}</span>`}</div></div>`;
  };

  body.innerHTML = `
    <section class="rw2-hero">
      <div class="rw2-hero-txt">
        <small>${esc(d.today)}</small>
        <h3>Earn up to ${num(d.dailyMax)} coins today</h3>
        <p>🔥 ${d.streak?.days || 1}-day streak · ${num(d.dailyClaimed)} claimed</p>
        ${ready ? `<button class="rw2-all" id="rw-all">Claim all ready (${ready})</button>` : '<span class="rw2-hint">Play, chat and send gifts to fill the bar</span>'}
      </div>
      ${ring(pct, pct + '%', 'today')}
    </section>

    <section class="rw2-spin ${sp.claimed ? 'used' : ''}">
      <div class="rw2-wheelico">🎡</div>
      <div class="rw2-mid"><b>Lucky Spin</b><small>${sp.claimed ? `You won ${num(sp.lastWin)} coins today — come back tomorrow` : 'Spin free once a day: 500 – 10,000 coins'}</small></div>
      <button class="${sp.claimed ? 'rw2-ghost' : 'rw2-claim big'}" id="rw-spin">${sp.claimed ? 'View' : 'Spin now'}</button>
    </section>

    <h4 class="rw2-h">7-day login streak <small>Day ${cur} of 7</small></h4>
    <section class="rw2-path">
      ${(d.streak?.ladder || []).map((amt, i) => {
        const day = i + 1; const st = day < cur || (day === cur && d.streak?.claimed) ? 'done' : day === cur ? 'today' : '';
        return `<div class="rw2-node ${st}"><span>${st === 'done' ? '✓' : day === 7 ? '🏆' : '🪙'}</span><b>${fmtK(amt)}</b><small>D${day}</small></div>`;
      }).join('')}
    </section>
    <button class="${d.streak?.claimed ? 'rw2-ghost' : 'rw2-claim big'} rw2-wide" data-claim="streak_bonus" ${d.streak?.claimed ? 'disabled' : ''}>
      ${d.streak?.claimed ? 'Streak bonus claimed ✓' : `Claim day ${cur} · +${num(d.streak?.reward)} 💳`}</button>

    <h4 class="rw2-h">Today's missions</h4>
    <div class="rw2-list">${(d.missions || []).map((m) => card(m)).join('')}</div>

    <h4 class="rw2-h">Milestones <small>one-time bonuses</small></h4>
    <div class="rw2-list">${(d.milestones || []).map((m) => card(m, true)).join('')}</div>`;
  animateRing(body);

  const refresh = async () => { await refreshMe().catch(() => {}); const b = $('#rw-bal'); if (b) b.textContent = `💳 ${num(State.me.mikCredit)}`; paintPage(body); };
  const claim = async (btn, code) => {
    btn.disabled = true;
    try { const r = await api.post('/store/rewards/claim', { code }); State.me.mikCredit = r.mikCredit; burst(btn); setTimeout(refresh, 650); }
    catch (e) { toast(e.message, 'err'); btn.disabled = false; }
  };
  $$('[data-claim]', body).forEach((b) => (b.onclick = () => claim(b, b.dataset.claim)));
  const all = $('#rw-all', body); if (all) all.onclick = () => claim(all, 'claim_all');
  $('#rw-spin', body).onclick = () => openSpinPopup({ onDone: refresh });
}

// ------------------------------------------------------------------ spin popup
let shownThisSession = false;

/** Called after login: shows the popup only while today's free spin is still unused. */
export async function maybeSpinPopup() {
  if (shownThisSession) return;
  shownThisSession = true;
  try {
    const d = await api.get('/store/rewards');
    if (!d.spin?.claimed) setTimeout(() => { if (!isOff('rewards') && !document.querySelector(".st")) openSpinPopup({ data: d }); }, 900);
  } catch {}
}

export async function openSpinPopup({ data, onDone } = {}) {
  if ($('.spp-pop')) return;
  let d = data;
  if (!d) { try { d = await api.get('/store/rewards'); } catch (e) { return toast(e.message, 'err'); } }
  const prizes = d.spin?.prizes || [];
  const root = document.createElement('div');
  root.className = 'spp-pop';
  document.body.appendChild(root);
  const close = () => { root.classList.add('out'); setTimeout(() => { root.remove(); onDone?.(); }, 220); };

  const progressView = (won, rewards) => {
    const dd = rewards;
    const pct = Math.round(((dd.dailyClaimed || 0) / Math.max(1, dd.dailyMax || 1)) * 100);
    const open = (dd.missions || []).filter((m) => !m.claimed).sort((a, b) => b.progress / b.target - a.progress / a.target).slice(0, 3);
    const cur = dd.streak?.dayInCycle || 1;
    root.innerHTML = `<div class="spp-card"><button class="spp-x" aria-label="Close">✕</button>
      ${won ? `<div class="spp-won">🎉 +${num(won)} coins</div>` : '<div class="spp-won sm">Your daily progress</div>'}
      <div class="spp-row">${ring(pct, pct + '%', 'daily goal')}
        <div class="spp-streak"><b>🔥 ${dd.streak?.days || 1}-day streak</b><div class="spp-dots">${Array.from({ length: 7 }, (_, i) => `<i class="${i + 1 < cur || (i + 1 === cur && dd.streak?.claimed) ? 'on' : i + 1 === cur ? 'now' : ''}"></i>`).join('')}</div>
        <small>${dd.streak?.claimed ? 'Today\'s streak bonus claimed' : `Day ${cur} bonus is ready to claim`}</small></div></div>
      <div class="spp-miss">${open.map((m) => `<div><span>${m.icon}</span><em>${esc(m.title)}</em><div class="rw2-bar"><i style="width:${Math.min(100, Math.round((m.progress / Math.max(1, m.target)) * 100))}%"></i></div><small>${m.progress}/${m.target}</small></div>`).join('')}</div>
      <button class="rw2-claim big rw2-wide" id="sp-open">Open Daily Rewards</button>
      <button class="rw2-ghost rw2-wide" id="sp-later">Later</button></div>`;
    animateRing(root);
    $('.spp-x', root).onclick = close; $('#sp-later', root).onclick = close;
    $('#sp-open', root).onclick = () => { root.remove(); openTab('rewards'); };
  };

  if (d.spin?.claimed) return progressView(0, d);
  root.innerHTML = `<div class="spp-card"><button class="spp-x" aria-label="Close">✕</button>
    <div class="spp-title">🎡 Daily Lucky Spin</div><div class="spp-sub">One free spin every day — win up to 10,000 coins!</div>
    <div id="sp-wheel">${wheelHtml(prizes)}</div>
    <button class="rw2-claim big rw2-wide" id="sp-go">SPIN NOW — FREE</button></div>`;
  $('.spp-x', root).onclick = close;
  const go = $('#sp-go', root);
  go.onclick = async () => {
    go.disabled = true; go.textContent = 'Spinning…';
    try {
      const res = await api.post('/store/rewards/spin', {});
      const idx = Math.max(0, prizes.findIndex((p) => p.amount === res.reward));
      await spinTo($('#sp-wheel', root), idx, prizes.length);
      State.me.mikCredit = res.mikCredit; burst(go);
      refreshMe().catch(() => {});
      const fresh = await api.get('/store/rewards').catch(() => res);
      setTimeout(() => progressView(res.reward, fresh), 900);
    } catch (e) { toast(e.message, 'err'); go.disabled = false; go.textContent = 'SPIN NOW — FREE'; }
  };
}
