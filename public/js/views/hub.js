// Home Tab (1st primary pill tab) — Modern social feed + Shoutout Composer + Quick Access + Android Beta Download.
import { pickPhoto, isPhotoUrl } from '../photo.js';
import { pickVideo } from '../video.js';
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
let draftVideo = '';
let feedTag = '';

export async function renderHub(root) {
  container = root;
  const u = State.me;
  const rel = State.release;

  root.innerHTML = `
    <div class="v2-page">
      <div class="nx-stories" id="hm-stories" aria-label="Stories"></div>
      <div class="nx-daily">
        <button class="v2-card nx-streak" id="hm-streak"><b>Daily streak</b><small>Loading…</small></button>
        <button class="v2-card nx-tour-mini" id="hm-tour"><b>Room vs Room</b><small>Loading…</small></button>
        <button class="v2-card nx-tour-mini lg-entry" id="hm-lounge"><b>🎮 Game Lounge</b><small>Crash · Duels · Season Pass · Clans</small></button>
      </div>
      <!-- Social Post / Buzz Composer Card (matching background of Screenshot 1) -->
      <div class="v2-card v2-composer-card">
        <div class="v2-comp-row">
          ${avatarHtml(u.avatar, u.username, 'sm', u.activeFrame)}
          <textarea id="hm-post-in" class="v2-comp-input v2-comp-area" rows="1" maxlength="3000" placeholder="What's on your mind, @${esc(u.username)}?"></textarea>
          <button class="v2-comp-post-btn" id="hm-post-btn" title="Post to mig33 feed">Post</button>
        </div>
        <div class="bz-draft hidden" id="hm-draft"></div>
        <div class="v2-comp-shortcuts">
          <button class="v2-comp-chip" id="hm-photo">Photo</button>
          <button class="v2-comp-chip" id="hm-video">🎬 Video</button>
          <select class="v2-comp-chip nx-aud" id="hm-audience" aria-label="Who can see this">
            <option value="public">🌍 Public</option><option value="followers">👥 Followers</option><option value="friends">🤝 Friends</option><option value="private">🔒 Only me</option>
          </select>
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
    if (!draftPhotos.length && !draftVideo && text.length < 2) return toast('Write something or add a photo', 'err');
    const btn = $('#hm-post-btn', root);
    btn.disabled = true;
    try {
      await api.post('/buzz', { text, images: draftPhotos, videoUrl: draftVideo, audience: $('#hm-audience', root).value });
      inp.value = ''; inp.style.height = '';
      draftPhotos = [];
      draftVideo = '';
      paintDraft();
      toast('Posted to mig33 Home!', 'ok');
      await loadFeed();
    } catch (e) { toast(e.message, 'err'); }
    finally { btn.disabled = false; }
  };
  const paintDraft = () => {
    const box = $('#hm-draft', root);
    box.classList.toggle('hidden', !draftPhotos.length && !draftVideo);
    box.innerHTML = (draftVideo ? `<span class="bz-draft-it"><video src="${esc(draftVideo)}" muted playsinline></video><button type="button" data-rmv aria-label="Remove video">✕</button></span>` : '') + draftPhotos.map((u, i) => `<span class="bz-draft-it"><img src="${esc(u)}" alt="Photo ${i + 1}"/><button type="button" data-rm="${i}" aria-label="Remove photo">✕</button></span>`).join('');
    $('[data-rmv]', box)?.addEventListener('click', () => { draftVideo = ''; paintDraft(); });
    $$('[data-rm]', box).forEach((b) => (b.onclick = () => { draftPhotos.splice(Number(b.dataset.rm), 1); paintDraft(); }));
    $('#hm-photo', root).textContent = draftPhotos.length ? `Photo (${draftPhotos.length}/4)` : 'Photo';
  };
  paintDraft();
  $('#hm-photo', root).onclick = async () => {
    if (draftPhotos.length >= 4) return toast('You can add up to 4 photos', 'err');
    const url = await pickPhoto();
    if (url) { draftPhotos.push(url); paintDraft(); }
  };
  $('#hm-video', root).onclick = async () => { const u = await pickVideo(); if (u) { draftVideo = u; paintDraft(); } };
  $('#hm-post-btn', root).onclick = submitPost;
  const area = $('#hm-post-in', root);
  const grow = () => { area.style.height = 'auto'; area.style.height = Math.min(area.scrollHeight, 220) + 'px'; };
  area.addEventListener('input', grow);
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

async function loadDaily(root) {
  try {
    const r = await api.get('/store/rewards');
    const done = r.missions.filter((m) => m.claimed || m.ready).length;
    $('#hm-streak', root).innerHTML = `<b>🔥 ${r.streak.days}-day streak</b><small>${done}/${r.missions.length} missions done${r.readyCount ? ` · <em>${r.readyCount} to claim</em>` : ''}</small>`;
  } catch {}
  try {
    const t = await api.get('/community/tournament');
    const top = t.rooms[0];
    $('#hm-tour', root).innerHTML = `<b>Room vs Room</b><small>${top ? `🥇 ${esc(top.name)} · ${top.points} pts` : 'No leader yet'} · ${esc(timeLeft(t.endsAt))}</small>`;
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
