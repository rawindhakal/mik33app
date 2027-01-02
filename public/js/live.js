// Live video. Cameras connect device-to-device (WebRTC); the server only introduces people and
// passes chat, likes and gifts along. Nothing is recorded.
import { api } from './api.js';
import { State } from './app.js';
import { el, esc, avatarHtml, giftIconHtml, toast, nameClass } from './ui.js';
import { icon } from './icons.js';
import { bottomSheet } from './social-ui.js';
import { openShareGift } from './shared-post.js';

let session = null; // the live this tab is in
let lives = [];
const listeners = new Set();

const emit = (event, data) => new Promise((done) => {
  if (!State.socket?.connected) return done({ error: 'You are offline' });
  State.socket.timeout(8000).emit(event, data || {}, (err, res) => done(err ? { error: 'No answer from the server' } : res || {}));
});

export const onLives = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export const currentLives = () => lives;
export async function refreshLives() {
  const r = await emit('live:list');
  if (r.lives) { lives = r.lives; listeners.forEach((fn) => fn(lives)); }
}

export function initLive(socket) {
  socket.on('live:changed', refreshLives);
  socket.on('connect', () => { refreshLives(); rejoin(); });
  socket.on('live:state', (live) => { if (session?.live.id === live.id) { session.live = live; paint(); } });
  socket.on('live:peer-join', ({ sid }) => session?.stream && publishTo(sid));
  socket.on('live:peer-left', ({ sid }) => { closePeer(session?.out, sid); closePeer(session?.in, sid); session?.streams.delete(sid); paint(); });
  socket.on('live:signal', onSignal);
  socket.on('live:chat', (m) => session?.live.id === m.liveId && addLine(m));
  socket.on('live:like', ({ liveId, likes }) => { if (session?.live.id === liveId) { session.live.likes = likes; floatUp('❤️'); paint(); } });
  socket.on('live:gift', (g) => session?.live.id === g.liveId && playGift(g));
  socket.on('live:request', ({ user }) => { if (session) { session.requests.set(user.userId, user); addLine({ kind: 'guest', from: user, text: 'wants to join as a guest' }); paint(); } });
  socket.on('live:invited', inviteSheet);
  socket.on('live:declined', () => toast('The host said not now'));
  socket.on('live:promoted', ({ peers }) => startGuest(peers));
  socket.on('live:demoted', () => { if (session) { stopPublishing(); session.role = 'viewer'; toast('You left the guest seat'); paint(); } });
  socket.on('live:ended', ({ id, reason }) => {
    if (session?.live.id !== id) return;
    const why = { removed: 'The host removed you from this live', moderator: 'A moderator ended this live', moved: 'You opened this live on another device' };
    toast(why[reason] || 'The live has ended');
    close(false);
  });
}

// --- WebRTC ----------------------------------------------------------------------------------
// Every connection carries one person's camera one way: `out` sends mine, `in` receives theirs.
function peer(map, sid, pub) {
  const pc = new RTCPeerConnection({ iceServers: session.iceServers });
  pc.queue = Promise.resolve();
  pc.onicecandidate = (e) => e.candidate && State.socket.emit('live:signal', { to: sid, pub, data: { ice: e.candidate.toJSON() } });
  map.set(sid, pc);
  return pc;
}
const closePeer = (map, sid) => { map?.get(sid)?.close(); map?.delete(sid); };

async function publishTo(sid) {
  closePeer(session.out, sid);
  const pc = peer(session.out, sid, State.socket.id);
  for (const track of session.stream.getTracks()) {
    const sender = pc.addTrack(track, session.stream);
    if (track.kind === 'video') {
      // Kept modest: the publisher uploads one copy per person watching.
      const p = sender.getParameters();
      const { width = 0, height = 0 } = track.getSettings();
      p.encodings = [{ ...(p.encodings?.[0] || {}), maxBitrate: 1_000_000, maxFramerate: 24, scaleResolutionDownBy: Math.max(1, Math.max(width, height) / 960) }];
      sender.setParameters(p).catch(() => {});
    }
  }
  await pc.setLocalDescription(await pc.createOffer());
  State.socket.emit('live:signal', { to: sid, pub: State.socket.id, data: { sdp: pc.localDescription.toJSON() } });
}

function onSignal({ from, pub, data }) {
  if (!session) return;
  const mine = pub === State.socket.id;
  let pc = (mine ? session.out : session.in).get(from);
  if (!mine && data.sdp?.type === 'offer') {
    closePeer(session.in, from);
    pc = peer(session.in, from, from);
    pc.ontrack = (e) => { session.streams.set(from, e.streams[0]); paint(); };
  }
  if (!pc) return;
  // One step at a time per connection, so a candidate never arrives before its offer is applied.
  pc.queue = pc.queue.then(async () => {
    if (data.sdp) {
      await pc.setRemoteDescription(data.sdp);
      if (data.sdp.type === 'offer') {
        await pc.setLocalDescription(await pc.createAnswer());
        State.socket.emit('live:signal', { to: from, pub, data: { sdp: pc.localDescription.toJSON() } });
      }
    } else if (data.ice) await pc.addIceCandidate(data.ice);
  }).catch((e) => console.warn('live signal', e.message));
}

// Ask in the sensor's own shape (4:3, long side first; the browser turns it upright on a phone).
// A portrait size here makes the browser cut the sides off the sensor, which looks zoomed in.
const videoWanted = (facing) => ({ facingMode: facing, width: { ideal: 1280 }, height: { ideal: 960 }, frameRate: { ideal: 24 }, resizeMode: { ideal: 'none' } });

async function camera(facing = 'user') {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser cannot use the camera');
  try {
    return await navigator.mediaDevices.getUserMedia({
      video: videoWanted(facing),
      audio: { echoCancellation: true, noiseSuppression: true },
    });
  } catch (e) {
    throw new Error(e.name === 'NotAllowedError' ? 'Allow the camera and microphone to go live' : 'No camera or microphone found');
  }
}

function stopPublishing() {
  session.stream?.getTracks().forEach((t) => t.stop());
  session.stream = null;
  session.out.forEach((pc) => pc.close());
  session.out.clear();
}

async function startGuest(peers) {
  if (!session) return;
  try { session.stream = await camera(); } catch (e) { State.socket.emit('live:unguest', {}); return toast(e.message, 'err'); }
  session.role = 'guest';
  paint();
  peers.forEach(publishTo);
}

async function flip() {
  const facing = session.facing === 'user' ? 'environment' : 'user';
  try {
    const next = await navigator.mediaDevices.getUserMedia({ video: videoWanted(facing) });
    const track = next.getVideoTracks()[0];
    const old = session.stream.getVideoTracks()[0];
    session.stream.removeTrack(old);
    old.stop();
    session.stream.addTrack(track);
    session.facing = facing;
    session.out.forEach((pc) => pc.getSenders().find((s) => s.track?.kind === 'video' || s.track === null)?.replaceTrack(track));
    paint();
  } catch { toast('No other camera', 'err'); }
}

// --- Starting, watching, leaving --------------------------------------------------------------
export async function goLive() {
  if (session) return;
  bottomSheet(`<h3 class="xs-title">Go live</h3>
    <input class="xs-input" data-title maxlength="60" placeholder="What is your live about? (optional)"/>
    <p class="muted lv-note">Up to 2 guests can join you. Nothing is recorded or saved.</p>
    <button type="button" class="xs-cta" data-go>Start live</button>`, (bg, closeSheet) => {
    bg.querySelector('[data-go]').onclick = async (e) => {
      e.target.disabled = true;
      let stream;
      try { stream = await camera(); } catch (err) { e.target.disabled = false; return toast(err.message, 'err'); }
      const r = await emit('live:start', { title: bg.querySelector('[data-title]').value });
      if (r.error) { stream.getTracks().forEach((t) => t.stop()); e.target.disabled = false; return toast(r.error, 'err'); }
      closeSheet();
      open(r, 'host', stream);
    };
  });
}

export async function watchLive(id) {
  if (session?.live.id === id) return;
  if (session) close(true);
  const known = lives.find((l) => l.id === id);
  const mine = known && known.host.userId === State.me.id;
  let stream = null;
  if (mine) { try { stream = await camera(); } catch (e) { return toast(e.message, 'err'); } }
  // The screen is ready before joining, so no offer can arrive with nowhere to go.
  session = { live: known || { id, publishers: [], host: {} }, role: mine ? 'host' : 'viewer', stream, out: new Map(), in: new Map(), streams: new Map(), requests: new Map(), iceServers: [], facing: 'user' };
  const r = await emit('live:join', { id });
  if (r.error) { stream?.getTracks().forEach((t) => t.stop()); session = null; refreshLives(); return toast(r.error, 'err'); }
  open(r, session.role, stream);
}

async function rejoin() {
  if (!session) return;
  session.in.forEach((pc) => pc.close()); session.in.clear(); session.streams.clear();
  session.out.forEach((pc) => pc.close()); session.out.clear();
  if (session.role === 'guest') { stopPublishing(); session.role = 'viewer'; }
  const r = await emit('live:join', { id: session.live.id });
  if (r.error) { toast(r.error, 'err'); return close(false); }
  session.live = r.live;
  paint();
}

function close(tell) {
  if (!session) return;
  if (tell) State.socket?.emit(session.role === 'host' ? 'live:end' : 'live:leave', {});
  stopPublishing();
  session.in.forEach((pc) => pc.close());
  session.box?.remove();
  session = null;
  refreshLives();
}

// --- The live screen --------------------------------------------------------------------------
function open(r, role, stream) {
  session ||= { out: new Map(), in: new Map(), streams: new Map(), requests: new Map(), facing: 'user' };
  Object.assign(session, { live: r.live, role, stream, iceServers: r.iceServers });
  // "modal-bg" lets the back button reach this screen; data-close is what it presses.
  const box = el(`<div class="modal-bg lv" role="dialog" aria-label="Live video">
    <div class="lv-stage" data-stage></div>
    <div class="lv-fx" data-fx></div>
    <header class="lv-top">
      <div class="lv-host" data-host></div>
      <span class="lv-badge">LIVE</span><button type="button" class="lv-pill" data-viewers></button><span class="lv-pill" data-coins></span>
      <button type="button" class="lv-x" data-close aria-label="Close live">✕</button>
    </header>
    <div class="lv-bottom">
      <div class="lv-requests" data-requests></div>
      <div class="lv-chat" data-chat aria-live="polite"></div>
      <button type="button" class="lv-unmute hidden" data-unmute>🔈 Tap for sound</button>
      <div class="lv-bar" data-bar></div>
    </div>
  </div>`);
  document.body.appendChild(box);
  session.box = box;
  box.querySelector('[data-close]').onclick = () => {
    if (session.role === 'host' && !confirm('End your live?')) return;
    close(true);
  };
  box.querySelector('[data-viewers]').onclick = viewersSheet;
  box.querySelector('[data-unmute]').onclick = (e) => { box.querySelectorAll('video').forEach((v) => v.play().catch(() => {})); e.target.classList.add('hidden'); };
  addLine({ kind: 'sys', text: role === 'host' ? 'You are live. Nothing is recorded.' : 'Be kind. You can leave any time.' });
  paint();
}

const barKey = () => `${session.role}:${session.live.publishers.length}`;

function paint() {
  const s = session;
  if (!s?.box) return;
  const { live, box } = s;
  const q = (sel) => box.querySelector(sel);
  q('[data-host]').innerHTML = `${avatarHtml(live.host.avatar, live.host.username, 'sm', live.host.activeFrame)}<span><b class="${nameClass(live.host)}">${esc(live.host.username || '')}</b><small>${esc(live.title || '❤️ ' + (live.likes || 0))}</small></span>`;
  q('[data-viewers]').textContent = `👁 ${live.viewers || 0}`;
  q('[data-coins]').textContent = `🎁 ${(live.coins || 0).toLocaleString('en-US')}`;

  // One tile per camera, kept between repaints so video never restarts.
  const stage = q('[data-stage]');
  const want = new Set(live.publishers.map((p) => p.sid));
  stage.querySelectorAll('.lv-tile').forEach((t) => { if (!want.has(t.dataset.sid)) t.remove(); });
  live.publishers.forEach((p) => {
    const me = p.userId === State.me.id && s.stream;
    let tile = stage.querySelector(`.lv-tile[data-sid="${CSS.escape(p.sid)}"]`);
    if (!tile) {
      tile = el(`<div class="lv-tile ${p.role}"><video playsinline autoplay></video><div class="lv-wait">${avatarHtml(p.avatar, p.username, 'lg')}<span>Connecting…</span></div><b></b></div>`);
      tile.dataset.sid = p.sid;
      stage.appendChild(tile);
    }
    tile.classList.toggle('mirror', !!me && s.facing === 'user');
    tile.querySelector('b').textContent = p.role === 'host' ? '' : p.username;
    tile.querySelector('b').className = nameClass({ userId: p.userId, username: p.username });
    const video = tile.querySelector('video');
    const stream = me ? s.stream : s.streams.get(p.sid);
    video.muted = !!me;
    if (stream && video.srcObject !== stream) {
      video.srcObject = stream;
      video.play().catch(() => q('[data-unmute]').classList.remove('hidden'));
    }
    tile.querySelector('.lv-wait').hidden = !!stream;
    tile.onclick = () => { if (s.role === 'host' && p.role === 'guest') guestSheet(p); };
  });
  stage.dataset.n = live.publishers.length;

  q('[data-requests]').innerHTML = s.role === 'host'
    ? [...s.requests.values()].map((u) => `<div class="lv-req"><b class="${nameClass(u)}">@${esc(u.username)}</b><span>wants to join</span><button type="button" data-ok="${u.userId}">Accept</button><button type="button" data-no="${u.userId}">✕</button></div>`).join('')
    : '';
  box.querySelectorAll('[data-ok],[data-no]').forEach((b) => (b.onclick = async () => {
    const id = Number(b.dataset.ok || b.dataset.no);
    s.requests.delete(id);
    const r = await emit('live:answer', { userId: id, accept: !!b.dataset.ok });
    if (r.error) toast(r.error, 'err');
    paint();
  }));
  if (q('[data-bar]').dataset.key !== barKey()) paintBar();
}

function paintBar() {
  const s = session;
  const bar = s.box.querySelector('[data-bar]');
  const typed = bar.querySelector('input')?.value || '';
  const publishing = s.role !== 'viewer';
  const btn = (act, ic, label) => `<button type="button" class="lv-btn" data-act="${act}" aria-label="${label}" title="${label}">${ic}</button>`;
  const seats = s.live.publishers.length - 1 < 2;
  bar.dataset.key = barKey();
  bar.innerHTML = `
    <input class="lv-input" maxlength="200" placeholder="Say something…" aria-label="Live chat message"/>
    ${publishing ? btn('mic', '🎙️', 'Microphone') + btn('cam', '📷', 'Camera') + btn('flip', '🔄', 'Flip camera') : ''}
    ${s.role === 'viewer' && seats ? btn('join', '🙋', 'Ask to join as a guest') : ''}
    ${s.role === 'guest' ? btn('down', '🚪', 'Leave the guest seat') : ''}
    ${s.role === 'host' && s.live.publishers.length === 1 ? '' : btn('gift', '🎁', 'Send a gift')}
    ${btn('like', '❤️', 'Like')}
    ${s.role === 'host' ? '' : btn('report', '🚩', 'Report this live')}`;
  const input = bar.querySelector('input');
  input.value = typed;
  input.onkeydown = async (e) => {
    if (e.key !== 'Enter' || !input.value.trim()) return;
    const text = input.value;
    input.value = '';
    const r = await emit('live:chat', { text });
    if (r.error) toast(r.error, 'err');
  };
  const toggle = (kind, b) => {
    const t = s.stream?.getTracks().find((x) => x.kind === kind);
    if (t) { t.enabled = !t.enabled; b.classList.toggle('off', !t.enabled); }
  };
  const acts = {
    mic: (b) => toggle('audio', b),
    cam: (b) => toggle('video', b),
    flip,
    gift: giftSheet,
    like: () => { floatUp('❤️'); State.socket.emit('live:like', { n: 1 }); },
    join: async () => { const r = await emit('live:request'); toast(r.error || 'Asked the host', r.error ? 'err' : 'ok'); },
    down: () => State.socket.emit('live:unguest', {}),
    report: async () => {
      if (!confirm('Report this live to the mivoo team?')) return;
      const r = await emit('live:report', {});
      toast(r.error || 'Reported. Thank you.', r.error ? 'err' : 'ok');
    },
  };
  bar.querySelectorAll('[data-act]').forEach((b) => (b.onclick = () => acts[b.dataset.act](b)));
}

function addLine(m) {
  const chat = session?.box?.querySelector('[data-chat]');
  if (!chat) return;
  const row = el(`<p class="lv-line ${m.kind}">${m.from ? `<b class="${nameClass(m.from)}">${esc(m.from.username)}</b> ` : ''}${esc(m.text)}</p>`);
  chat.appendChild(row);
  while (chat.children.length > 40) chat.firstChild.remove();
  chat.scrollTop = chat.scrollHeight;
}

// --- People ------------------------------------------------------------------------------------
async function viewersSheet() {
  const { viewers = [] } = await emit('live:viewers');
  const host = session?.role === 'host';
  bottomSheet(`<h3 class="xs-title">Watching · ${viewers.length}</h3>
    <div class="lv-list">${viewers.map((v) => `<div class="lv-person">${avatarHtml(v.avatar, v.username, 'sm', v.activeFrame)}<b class="${nameClass(v)}">@${esc(v.username)}</b>
      ${host ? `${v.guest ? '<em>Guest</em>' : `<button type="button" data-invite="${v.userId}">Invite</button>`}<button type="button" data-kick="${v.userId}">Remove</button>` : ''}</div>`).join('') || '<p class="muted">No one yet.</p>'}</div>`, (bg, closeSheet) => {
    bg.querySelectorAll('[data-invite]').forEach((b) => (b.onclick = async () => { const r = await emit('live:invite', { userId: Number(b.dataset.invite) }); toast(r.error || 'Invite sent', r.error ? 'err' : 'ok'); closeSheet(); }));
    bg.querySelectorAll('[data-kick]').forEach((b) => (b.onclick = () => { State.socket.emit('live:kick', { userId: Number(b.dataset.kick) }); closeSheet(); }));
  });
}

function guestSheet(p) {
  bottomSheet(`<h3 class="xs-title">@${esc(p.username)}</h3><button type="button" class="xs-cta" data-down>Remove from guest seat</button>`, (bg, closeSheet) => {
    bg.querySelector('[data-down]').onclick = () => { State.socket.emit('live:unguest', { userId: p.userId }); closeSheet(); };
  });
}

function inviteSheet() {
  if (!session) return;
  bottomSheet(`<h3 class="xs-title">Join the live?</h3><p class="muted lv-note">The host invited you. Your camera and microphone will be on for everyone watching.</p>
    <button type="button" class="xs-cta" data-yes>Join with camera</button>`, (bg, closeSheet) => {
    bg.querySelector('[data-yes]').onclick = async () => { closeSheet(); const r = await emit('live:accept'); if (r.error) toast(r.error, 'err'); };
  });
}

// --- Gifts ---------------------------------------------------------------------------------------
async function giftSheet() {
  let cat;
  try { cat = await api.get('/store/catalog'); } catch (e) { return toast(e.message, 'err'); }
  const people = session.live.publishers.filter((p) => p.userId !== State.me.id);
  if (!people.length) return;
  let to = people[0].userId;
  bottomSheet(`<h3 class="xs-title">Send a gift <small class="muted" data-credit>${(State.me.mikCredit || 0).toLocaleString('en-US')} mivooCredit</small></h3>
    <div class="lv-to">${people.map((p) => `<button type="button" data-to="${p.userId}" aria-pressed="${p.userId === to}">@${esc(p.username)}</button>`).join('')}</div>
    <div class="lv-gifts">${cat.gifts.map((g) => `<button type="button" data-code="${esc(g.code)}">${giftIconHtml(g.icon, 30)}<span>${esc(g.name)}</span><small>${g.price.toLocaleString('en-US')}</small></button>`).join('')}</div>`, (bg) => {
    bg.querySelectorAll('[data-to]').forEach((b) => (b.onclick = () => {
      to = Number(b.dataset.to);
      bg.querySelectorAll('[data-to]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    }));
    bg.querySelectorAll('[data-code]').forEach((b) => (b.onclick = async () => {
      const r = await emit('live:gift', { code: b.dataset.code, to });
      if (r.error) return toast(r.error, 'err');
      State.me.mikCredit = r.mikCredit;
      bg.querySelector('[data-credit]').textContent = `${r.mikCredit.toLocaleString('en-US')} mivooCredit`;
    }));
  });
}

function floatUp(glyph, html = false) {
  const fx = session?.box?.querySelector('[data-fx]');
  if (!fx || fx.children.length > 60) return;
  const n = el('<i class="lv-float"></i>');
  if (html) n.innerHTML = glyph; else n.textContent = glyph;
  n.style.right = `${12 + Math.random() * 70}px`;
  fx.appendChild(n);
  setTimeout(() => n.remove(), 2200);
}

function playGift(g) {
  const fx = session.box.querySelector('[data-fx]');
  const art = giftIconHtml(g.icon, 34);
  const scatter = (cls, count) => {
    for (let i = 0; i < count; i++) {
      const n = el(`<i class="${cls}">${art}</i>`);
      n.style.left = `${Math.random() * 92}%`;
      n.style.setProperty('--dx', `${Math.random() * 320 - 160}px`);
      n.style.setProperty('--dy', `${Math.random() * 320 - 160}px`);
      n.style.animationDelay = `${Math.random() * (cls === 'lv-rain' ? 1.2 : 0.2)}s`;
      fx.appendChild(n);
      setTimeout(() => n.remove(), 3600);
    }
  };
  if (g.effect === 'burst') scatter('lv-burst', 14);
  else if (g.effect === 'rain') scatter('lv-rain', 26);
  else if (g.effect === 'royal') {
    scatter('lv-rain', 30);
    const big = el(`<div class="lv-royal">${giftIconHtml(g.icon, 150)}<b>${esc(g.name)}</b></div>`);
    fx.appendChild(big);
    setTimeout(() => big.remove(), 3600);
  } else floatUp(art, true);

  const involved = g.from.userId === State.me.id || g.to.userId === State.me.id;
  const banner = el(`<div class="lv-banner" style="--gc:${esc(g.color || '#ec4899')}">${art}<span><b class="${nameClass(g.from)}">${esc(g.from.username)}</b> sent ${esc(g.name)} to <b class="${nameClass(g.to)}">${esc(g.to.username)}</b></span>${involved ? '<button type="button">Share</button>' : ''}</div>`);
  const share = banner.querySelector('button');
  if (share) share.onclick = () => openShareGift({ id: g.giftId, name: g.name, icon: g.icon, from: g.from.username, to: g.to.username });
  fx.appendChild(banner);
  setTimeout(() => banner.remove(), share ? 6000 : 3500);
  addLine({ kind: 'gift', from: g.from, text: `sent ${g.name} to ${g.to.username}` });
}
