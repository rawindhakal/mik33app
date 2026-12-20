import { icon } from '../icons.js';
// Home Tab (1st primary pill tab) — Modern social feed + Shoutout Composer + Quick Access + Android Beta Download.
import { pickPhotoLocal, uploadPhoto, progressRing, isPhotoUrl } from '../photo.js';
import { postCardHtml, bindPostCards } from '../buzz-card.js';
import { renderStoryRail } from '../stories.js';
import { timeLeft } from './tournament.js';
import { api } from '../api.js';
import { State, openTab, openRoomTab } from '../app.js';
import { $, $$, esc, avatarHtml, giftIconHtml, roleBadge, roleColorClass, timeAgo, toast } from '../ui.js';
import { viewUser } from './usermodal.js';

let container = null;
let feedFilter = 'all';
let feedItems = [];
let bound = false;

let draftPhotos = [];
let feedTag = '';

export async function renderHub(root) {
  container = root;
  const u = State.me;
  const rel = State.release;

  root.innerHTML = `
    <div class="v2-page">
      <div class="nx-stories" id="hm-stories" aria-label="Stories"></div>
      <div class="nx-daily">
        <button class="v2-card nx-d-card nx-d-streak" id="hm-streak">${dailyCard('flame', 'Daily streak', 'Loading…')}</button>
        <button class="v2-card nx-d-card nx-d-tour" id="hm-tour">${dailyCard('trophy', 'Room vs Room', 'Loading…')}</button>
        <button class="v2-card nx-d-card nx-d-lounge" id="hm-lounge">${dailyCard('game', 'Game Lounge', 'Crash · Duels', 'Season Pass · Clans')}</button>
      </div>
      <!-- Social Post / Buzz Composer Card (matching background of Screenshot 1) -->
      <div class="v2-card v2-composer-card nx-comp">
        <div class="nx-comp-row">
          ${avatarHtml(u.avatar, u.username, 'sm', u.activeFrame)}
          <textarea id="hm-post-in" class="v2-comp-input v2-comp-area" rows="2" maxlength="20000" placeholder="What's on your mind?"></textarea>
        </div>
        <div class="bz-draft hidden" id="hm-draft"></div>
        <div class="nx-comp-bar">
          <button type="button" class="nx-comp-tool" id="hm-photo" title="Add photos"><i>🖼️</i><span>Photo</span></button>
          <label class="nx-comp-tool nx-aud-wrap" title="Who can see this">
            <select class="nx-aud" id="hm-audience" aria-label="Who can see this">
              <option value="public">🌍 Public</option><option value="followers">👥 Followers</option><option value="friends">🤝 Friends</option><option value="private">🔒 Only me</option>
            </select>
          </label>
          <button class="v2-comp-post-btn nx-post" id="hm-post-btn" title="Post to mig33 feed" disabled>Post</button>
        </div>
      </div>

      <!-- Feed Filter Chips -->
      <div class="v2-chip-scroll">
        ${[['all', 'For you'], ['following', 'Following'], ['friends', 'Friends'], ['photos', 'Photos']].map(([k, lbl]) => `
          <button class="v2-fchip ${feedFilter === k && !feedTag ? 'active' : ''}" data-hf="${k}">${lbl}</button>`).join('')}
        ${feedTag ? `<button class="v2-fchip active" id="hm-tagchip">#${esc(feedTag)} ✕</button>` : ''}
      </div>

      <div id="hm-feed" class="v2-feed-stack"><div class="v2-empty">Loading community feed…</div></div>
    </div>
  `;


  const submitPost = async () => {
    const inp = $('#hm-post-in', root);
    const text = inp.value.trim();
    if (draftPhotos.some((d) => d.error)) return toast('A photo failed to upload — tap it to retry or remove it', 'err');
    if (draftPhotos.some((d) => !d.url)) return toast('Wait for the photo to finish uploading…', 'err');
    if (!draftPhotos.length && text.length < 2) return toast('Write something or add a photo', 'err');
    const btn = $('#hm-post-btn', root);
    btn.disabled = true;
    try {
      await api.post('/buzz', { text, images: draftPhotos.map((d) => d.url), audience: $('#hm-audience', root).value });
      inp.value = ''; inp.style.height = '';
      draftPhotos = [];
      paintDraft();
      refreshPost();
      toast('Posted to mig33 Home!', 'ok');
      await loadFeed();
    } catch (e) { toast(e.message, 'err'); }
    finally { refreshPost(); }
  };
  const startUpload = (d) => {
    d.error = false;
    d.pct = 0;
    d.ring?.reset();
    uploadPhoto(d.local, (p) => { d.pct = p; d.ring?.set(p); })
      .then((url) => { d.url = url; d.ring?.done(); })
      .catch((e) => { d.error = true; d.ring?.fail(() => startUpload(d)); toast(e.message || 'Upload failed', 'err'); });
  };
  const refreshPost = () => {
    const btn = $('#hm-post-btn', root), inp = $('#hm-post-in', root);
    if (btn && inp) btn.disabled = !(inp.value.trim().length >= 2 || draftPhotos.length);
  };
  const paintDraft = () => {
    const box = $('#hm-draft', root);
    box.classList.toggle('hidden', !draftPhotos.length);
    box.innerHTML = draftPhotos.map((d, i) => `<span class="bz-draft-it" data-di="${i}"><img src="${esc(d.local)}" alt="Photo ${i + 1}"/><button type="button" data-rm="${i}" aria-label="Remove photo">✕</button></span>`).join('');
    $$('[data-rm]', box).forEach((b) => (b.onclick = () => { draftPhotos.splice(Number(b.dataset.rm), 1); paintDraft(); }));
    // Photos still going up (or failed) get their progress ring back after a repaint.
    $$('[data-di]', box).forEach((w) => {
      const d = draftPhotos[Number(w.dataset.di)];
      if (d.url) { d.ring = null; return; }
      d.ring = progressRing(w);
      if (d.error) d.ring.fail(() => startUpload(d)); else d.ring.set(d.pct || 0);
    });
    $('#hm-photo span', root).textContent = draftPhotos.length ? `Photo ${draftPhotos.length}/10` : 'Photo';
    refreshPost();
  };
  paintDraft();
  $('#hm-photo', root).onclick = async () => {
    if (draftPhotos.length >= 10) return toast('You can add up to 10 photos', 'err');
    const local = await pickPhotoLocal();
    if (!local) return;
    const d = { local, url: '', pct: 0, error: false, ring: null };
    draftPhotos.push(d);
    paintDraft();
    startUpload(d);
  };
  $('#hm-post-btn', root).onclick = submitPost;
  const area = $('#hm-post-in', root);
  const grow = () => { area.style.height = 'auto'; area.style.height = Math.min(area.scrollHeight, 220) + 'px'; };
  area.addEventListener('input', () => { grow(); refreshPost(); });
  area.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); submitPost(); } });

  $$('[data-hf]', root).forEach((b) => (b.onclick = () => {
    feedFilter = b.dataset.hf;
    feedTag = '';
    renderHub(root);
  }));
  const tagChip = $('#hm-tagchip', root);
  if (tagChip) tagChip.onclick = () => { feedTag = ''; renderHub(root); };

  $('#hm-streak', root).onclick = () => { openTab('rewards'); };
  $('#hm-tour', root).onclick = () => openTab('tournament');
  $('#hm-lounge', root).onclick = () => openTab('lounge');
  renderStoryRail($('#hm-stories', root));
  loadDaily(root);

  bindEvents();
  await loadFeed();
}

// One daily card: coloured icon, title, up to two lines, and an optional extra (claim pill, progress bar).
function dailyCard(ic, title, line, meta = '', extra = '') {
  return `<span class="nx-d-ic">${icon(ic, 20)}</span><span class="nx-d-text"><b>${title}</b><small>${line}</small>${meta ? `<small>${meta}</small>` : ''}</span>${extra}`;
}

async function loadDaily(root) {
  try {
    const r = await api.get('/store/rewards');
    const done = r.missions.filter((m) => m.claimed || m.ready).length;
    const total = r.missions.length;
    $('#hm-streak', root).innerHTML = dailyCard('flame', `${r.streak.days}-day streak`, `${done} of ${total} missions done`, '',
      `${r.readyCount ? `<span class="nx-d-claim">Claim ${r.readyCount}</span>` : '<span class="nx-d-go">›</span>'}<span class="nx-d-bar"><i style="width:${total ? Math.round((done / total) * 100) : 0}%"></i></span>`);
  } catch {}
  try {
    const t = await api.get('/community/tournament');
    const top = t.rooms[0];
    $('#hm-tour', root).innerHTML = dailyCard('trophy', 'Room vs Room', top ? `🥇 ${esc(top.name)}` : 'No leader yet', `${top ? `${top.points} pts · ` : ''}${esc(timeLeft(t.endsAt))}`);
  } catch {}
}

async function loadFeed() {
  if (!container?.isConnected) return;
  try {
    const data = await api.get(`/buzz?filter=${encodeURIComponent(feedFilter)}&limit=40${feedTag ? `&tag=${encodeURIComponent(feedTag)}` : ''}`);
    feedItems = data.items || [];
    paintFeed();
  } catch (e) {
    const host = $('#hm-feed', container);
    if (host) host.innerHTML = `<div class="v2-empty">${esc(e.message)}</div>`;
  }
}

function paintFeed() {
  const host = $('#hm-feed', container);
  if (!host) return;
  if (!feedItems.length) {
    host.innerHTML = '<div class="v2-card v2-empty">No posts yet — be the first to share something!</div>';
    return;
  }
  host.innerHTML = feedItems.map((it) => postCardHtml(it)).join('');
  bindPostCards(host, feedItems, {
    onDeleted: (id) => { feedItems = feedItems.filter((x) => x.id !== id); paintFeed(); },
    onChanged: () => loadFeed(),
    onTag: (tag) => { feedTag = tag; renderHub(container); },
  });
}

function bindEvents() {
  if (bound) return;
  bound = true;
  document.addEventListener('mik:buzz:new', (e) => {
    const item = e.detail;
    if (!item || !container?.isConnected) return;
    if (feedTag) return;
    if (feedFilter === 'friends' || feedFilter === 'following') return loadFeed();
    if (feedFilter === 'photos' && !item.imageUrl) return;
    feedItems = [item, ...feedItems.filter((x) => x.id !== item.id)].slice(0, 50);
    paintFeed();
  });
  document.addEventListener('mik:open-tag', (e) => {
    feedTag = e.detail || '';
    document.querySelectorAll('#modal-root .modal-bg').forEach((m) => m.remove());
    openTab('hub');
    if (container?.isConnected) renderHub(container);
  });
  document.addEventListener('mik:buzz:edit', () => { if (container?.isConnected) loadFeed(); });
  document.addEventListener('mik:buzz:delete', (e) => {
    if (!container?.isConnected) return;
    feedItems = feedItems.filter((x) => x.id !== e.detail?.id);
    paintFeed();
  });
}
