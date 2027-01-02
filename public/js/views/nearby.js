import { api } from '../api.js';
import { State, openRoomTab } from '../app.js';
import { Tabs } from '../tabs.js';
import { $, esc, avatarHtml, roleBadge, toast } from '../ui.js';
import { countryLabel } from '../countries.js';

let container = null;
let locating = false;

const GENDER_LABEL = { male: 'Male', female: 'Female', other: 'Other', prefer_not: '' };

export async function renderNearby(root) {
  container = root;
  root.innerHTML = `
    <div class="view-head"><button class="v2-inline-back" id="nb-back" aria-label="Back">←</button><h2>🌍 mivooWorld · Find Nearby</h2><div class="sub">Meet a random person near you</div></div>
    <div class="view-body" style="display:flex;flex-direction:column;align-items:center;gap:16px">
      <div id="nearby-card" style="width:100%;max-width:380px"></div>
      <button class="btn-primary" id="nearby-find">Find someone</button>
      <p class="muted" style="font-size:12px;text-align:center;max-width:340px">
        We'll use your location to find people nearby. If location is off, we'll surface a random online member instead.</p>
    </div>`;
  $('#nb-back', container).onclick = () => Tabs.goBack();
  $('#nearby-find', container).onclick = find;
}

async function ensureLocation() {
  if (!('geolocation' in navigator)) return;
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try { await api.post('/users/me/location', { lat: pos.coords.latitude, lng: pos.coords.longitude }); } catch {}
        resolve();
      },
      () => resolve(),               // denied/failed → server falls back to random
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 600000 }
    );
  });
}

async function find() {
  if (locating) return;
  locating = true;
  const btn = $('#nearby-find', container);
  const card = $('#nearby-card', container);
  btn.disabled = true; btn.textContent = 'Locating…';
  card.innerHTML = `<div class="muted" style="text-align:center;padding:20px">Searching…</div>`;
  try {
    await ensureLocation();
    const { user, distanceKm, source } = await api.get('/users/discover/nearby');
    paintCard(user, distanceKm, source);
  } catch (e) {
    card.innerHTML = `<div class="muted">${esc(e.message)}</div>`;
  } finally {
    locating = false;
    btn.disabled = false; btn.textContent = 'Find another';
  }
}

function paintCard(u, distanceKm, source) {
  const card = $('#nearby-card', container);
  if (!u) { card.innerHTML = `<div class="card"><div class="muted">No one to show yet — check back soon!</div></div>`; return; }

  const meta = [
    u.age != null ? `${u.age} yrs` : null,
    GENDER_LABEL[u.gender] || null,
    u.country ? esc(countryLabel(u.country)) : null,
    source === 'nearby' && distanceKm != null ? `📍 ${distanceKm} km away` : null,
  ].filter(Boolean).join(' · ');

  card.innerHTML = `
    <div class="card" style="text-align:center">
      <div style="display:flex;justify-content:center;margin-bottom:10px;position:relative">
        ${avatarHtml(u.avatar, u.username, 'lg')}
        <span class="st-dot ${u.online ? 'online' : 'offline'}" style="position:absolute;right:calc(50% - 38px);bottom:2px;border:2px solid #ffffff"></span>
      </div>
      <div class="flex" style="justify-content:center;gap:6px"><h2 class="clickable" data-viewuser="${u.id}">@${esc(u.username)}</h2>${roleBadge(u)}</div>
      <div class="muted">mivoo Level ${u.level}</div>
      <div class="muted" style="margin-top:6px">${meta || (source === 'random' ? 'a random member' : '')}</div>
      ${u.statusMessage ? `<div style="margin-top:6px;font-style:italic">"${esc(u.statusMessage)}"</div>` : ''}
      <div class="row" style="margin-top:14px">
        <button class="btn-primary" id="nb-msg" style="flex:1">Message</button>
        <button class="btn-ghost" id="nb-add" style="flex:1">＋ Follow</button>
      </div>
    </div>`;

  $('#nb-msg', card).onclick = async () => {
    try { const { room } = await api.post('/rooms/dm', { userId: u.id }); openRoomTab(room); }
    catch (e) { toast(e.message, 'err'); }
  };
  $('#nb-add', card).onclick = async () => {
    try { const r = await api.post(`/social/follow/${u.id}`); toast(r.relation.friend ? `You and @${u.username} are friends now 🎉` : `Following @${u.username}`, 'ok'); $('#nb-add', card).textContent = r.relation.friend ? '🤝 Friends' : '✓ Following'; }
    catch (e) { toast(e.message, 'err'); }
  };
}
