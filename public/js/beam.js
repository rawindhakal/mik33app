// BuzzBeam: a live radar of people around you. Buzz someone; once they accept, chat.
import { api } from './api.js';
import { State, openRoomTab } from './app.js';
import { el, esc, avatarHtml, toast, nameClass } from './ui.js';
import { icon } from './icons.js';

const RANGES = [1, 5, 25, 100];

const where = () => new Promise((resolve) => {
  if (!navigator.geolocation) return resolve(null);
  navigator.geolocation.getCurrentPosition(
    (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
    () => resolve(null),
    { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 },
  );
});

export function openBeam() {
  if (document.querySelector('.bm')) return;
  let range = Number(localStorage.getItem('mig33_beam_range')) || 5;
  let people = [];
  let picked = null;
  let timer = null;
  let live = false;

  const box = el(`<div class="bm" role="dialog" aria-modal="true" aria-label="BuzzBeam">
    <header class="bm-head"><button type="button" data-x aria-label="Back">←</button><div><b>⚡ BuzzBeam</b><small data-sub>Find nearby friends</small></div><button type="button" class="bm-off hidden" data-off>Go invisible</button></header>
    <div class="bm-intro">
      <div class="bm-pulse">${icon('radar', 44)}</div>
      <h3>Find Nearby Friends</h3>
      <p>See who is around you, send a ⚡ Buzz, and chat when they accept.</p>
      <ul><li>📍 Uses your exact location, only while you are here</li><li>🙈 Others see a rough distance, never your spot</li><li>⏱️ You disappear 10 minutes after you leave. 18+ only</li></ul>
      <button type="button" class="bm-go" data-go>Allow location &amp; start</button>
    </div>
    <div class="bm-live hidden">
      <div class="bm-ranges">${RANGES.map((r) => `<button type="button" data-range="${r}">${r} km</button>`).join('')}</div>
      <div class="bm-incoming"></div>
      <div class="bm-scope"><i></i><span class="bm-me">${avatarHtml(State.me.avatar, State.me.username, 'sm', State.me.activeFrame)}</span></div>
      <ul class="bm-list"></ul>
    </div>
    <div class="bm-card hidden"></div>
  </div>`);
  document.body.appendChild(box);
  const q = (s) => box.querySelector(s);

  const close = () => { clearInterval(timer); box.remove(); };
  q('[data-x]').onclick = close;
  q('[data-off]').onclick = async () => { try { await api.post('/beam/off', {}); toast('You are invisible now', 'ok'); } catch {} close(); };
  q('[data-go]').onclick = start;
  box.querySelectorAll('[data-range]').forEach((b) => (b.onclick = () => { range = Number(b.dataset.range); localStorage.setItem('mig33_beam_range', range); scan(); }));

  async function start() {
    const btn = q('[data-go]');
    btn.disabled = true; btn.textContent = 'Finding you…';
    if (await scan()) {
      live = true;
      q('.bm-intro').classList.add('hidden');
      q('.bm-live').classList.remove('hidden');
      q('[data-off]').classList.remove('hidden');
      paint();
      timer = setInterval(() => { if (!box.isConnected) return clearInterval(timer); if (!document.hidden) scan(); }, 15000);
    } else { btn.disabled = false; btn.textContent = 'Try again'; }
  }

  async function scan() {
    const me = await where();
    if (!box.isConnected) return false;
    if (!me) { toast('Allow location access to use BuzzBeam', 'err'); return false; }
    try {
      const r = await api.post('/beam/scan', { ...me, radiusKm: range });
      people = r.people;
      q('[data-sub]').textContent = people.length ? `${people.length} nearby · within ${r.radiusKm} km` : 'No one in range yet. Try a wider circle.';
      paintIncoming(r.incoming);
      if (live) paint();
      return true;
    } catch (e) { toast(e.message, 'err'); return false; }
  }

  function paint() {
    box.querySelectorAll('[data-range]').forEach((b) => b.classList.toggle('on', Number(b.dataset.range) === range));
    const scope = q('.bm-scope');
    scope.querySelectorAll('.bm-blip').forEach((x) => x.remove());
    const list = q('.bm-list');
    list.innerHTML = '';
    for (const p of people) {
      const d = 14 + 32 * Math.min(1, Math.log1p(p.distanceKm) / Math.log1p(range));
      const a = (p.bearing * Math.PI) / 180;
      const pin = el(`<button type="button" class="bm-blip ${p.state}" title="${esc(p.username)}">${avatarHtml(p.avatar, p.username, 'sm', p.activeFrame)}</button>`);
      pin.style.left = `${50 + d * Math.sin(a)}%`;
      pin.style.top = `${50 - d * Math.cos(a)}%`;
      pin.onclick = () => show(p);
      scope.appendChild(pin);
      const row = el(`<li><button type="button">${avatarHtml(p.avatar, p.username, 'sm', p.activeFrame)}<span><b class="${nameClass(p)}">${esc(p.displayName)}</b><small>${esc(p.distance)} · Lv ${p.level}</small></span><em class="${p.state}">${{ none: '⚡ Buzz', sent: 'Sent', incoming: 'Accept', accepted: 'Chat' }[p.state]}</em></button></li>`);
      row.querySelector('button').onclick = () => show(p);
      list.appendChild(row);
    }
    if (picked) { const p = people.find((x) => x.id === picked); if (p) show(p); else hide(); }
  }

  const hide = () => { picked = null; q('.bm-card').classList.add('hidden'); };

  function show(p) {
    picked = p.id;
    const card = q('.bm-card');
    const action = {
      none: '<button type="button" class="bm-go" data-buzz>⚡ Buzz them</button>',
      sent: '<button type="button" class="bm-go" disabled>Buzz sent · waiting</button>',
      incoming: '<div class="bm-two"><button type="button" class="bm-no" data-no>Ignore</button><button type="button" class="bm-go" data-yes>Accept Buzz</button></div>',
      accepted: '<button type="button" class="bm-go" data-chat>Chat now</button>',
    }[p.state];
    card.innerHTML = `<button type="button" class="bm-x" data-hide aria-label="Close">${icon('close', 18)}</button>
      ${avatarHtml(p.avatar, p.username, 'lg', p.activeFrame)}
      <b class="${nameClass(p)}">${esc(p.displayName)}</b><small>@${esc(p.username)}${p.age ? ` · ${p.age}` : ''} · Level ${p.level}</small>
      <span class="bm-dist">📍 ${esc(p.distance)}</span>
      ${p.statusMessage ? `<p>“${esc(p.statusMessage)}”</p>` : ''}${action}`;
    card.classList.remove('hidden');
    card.querySelector('[data-hide]').onclick = hide;
    const on = (sel, fn) => { const b = card.querySelector(sel); if (b) b.onclick = async () => { b.disabled = true; try { await fn(); } catch (e) { toast(e.message, 'err'); b.disabled = false; } }; };
    on('[data-buzz]', async () => { await api.post('/beam/buzz', { userId: p.id }); toast(`⚡ Buzz sent to @${p.username}`, 'ok'); await scan(); });
    on('[data-yes]', () => respond(p.buzzId, p, true));
    on('[data-no]', async () => { await respond(p.buzzId, p, false); hide(); });
    on('[data-chat]', () => chat(p.id));
  }

  async function chat(userId) {
    const { room } = await api.post('/rooms/dm', { userId });
    close();
    openRoomTab(room);
  }

  async function respond(buzzId, from, accept) {
    await api.post(`/beam/buzz/${buzzId}/respond`, { accept });
    if (accept) return chat(from.id);
    paintIncoming((await api.get('/beam/buzzes')).incoming);
    if (live) await scan();
  }

  // Buzzes waiting for an answer, shown even before the radar is switched on.
  function paintIncoming(items) {
    let host = q('.bm-waiting');
    if (!host) { host = el('<div class="bm-waiting"></div>'); q('.bm-head').after(host); }
    host.innerHTML = '';
    for (const it of items) {
      const row = el(`<div class="bm-req">${avatarHtml(it.from.avatar, it.from.username, 'sm', it.from.activeFrame)}<span><b class="${nameClass(it.from)}">@${esc(it.from.username)}</b><small>⚡ buzzed you</small></span><button type="button" class="bm-no">Ignore</button><button type="button" class="bm-yes">Accept</button></div>`);
      const run = (accept) => respond(it.buzzId, it.from, accept).catch((e) => toast(e.message, 'err'));
      row.querySelector('.bm-no').onclick = () => run(false);
      row.querySelector('.bm-yes').onclick = () => run(true);
      host.appendChild(row);
    }
  }

  api.get('/beam/buzzes').then((r) => { if (box.isConnected) paintIncoming(r.incoming); }).catch(() => {});
}
