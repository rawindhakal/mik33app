// Home Tab (1st primary pill tab) — Modern social feed + Shoutout Composer + Quick Access + Android Beta Download.
import { pickPhoto, isPhotoUrl } from '../photo.js';
import { postCardHtml, bindPostCards } from '../buzz-card.js';
import { renderStoryRail } from '../stories.js';
import { timeLeft } from './tournament.js';
import { api } from '../api.js';
import { State, openTab, openRoomTab } from '../app.js';
import { $, $$, esc, avatarHtml, giftIconHtml, roleBadge, roleColorClass, timeAgo, toast } from '../ui.js';
import { focusStoreRewardsTab } from './market.js';
import { viewUser } from './usermodal.js';

let container = null;
let feedFilter = 'all';
let feedItems = [];
let bound = false;

let draftPhoto = '';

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
      </div>
      <!-- Social Post / Buzz Composer Card (matching background of Screenshot 1) -->
      <div class="v2-card v2-composer-card">
        <div class="v2-comp-row">
          ${avatarHtml(u.avatar, u.username, 'sm', u.activeFrame)}
          <input id="hm-post-in" class="v2-comp-input" maxlength="160" placeholder="What's on your mind, @${esc(u.username)}?"/>
          <button class="v2-comp-post-btn" id="hm-post-btn" title="Post to mig33 feed">Post</button>
        </div>
        <div class="nx-draft hidden" id="hm-draft"><img alt="Photo to post"/><button class="btn-ghost btn-sm" id="hm-draft-x">Remove photo</button></div>
        <div class="v2-comp-shortcuts">
          <button class="v2-comp-chip" id="hm-photo">Photo</button>
          <select class="v2-comp-chip nx-aud" id="hm-audience" aria-label="Who can see this"><option value="friends">Friends</option><option value="public">Everyone</option></select>
        </div>
      </div>

      <!-- Feed Filter Chips -->
      <div class="v2-chip-scroll">
        ${[['all', 'All'], ['friends', 'Friends'], ['photos', 'Photos']].map(([k, lbl]) => `
          <button class="v2-fchip ${feedFilter === k ? 'active' : ''}" data-hf="${k}">${lbl}</button>`).join('')}
      </div>

      <div id="hm-feed" class="v2-feed-stack"><div class="v2-empty">Loading community feed…</div></div>
    </div>
  `;


  const submitPost = async () => {
    const inp = $('#hm-post-in', root);
    const text = inp.value.trim();
    if (!draftPhoto && text.length < 2) return toast('Write something or add a photo', 'err');
    const btn = $('#hm-post-btn', root);
    btn.disabled = true;
    try {
      await api.post('/buzz', { text, imageUrl: draftPhoto, audience: $('#hm-audience', root).value });
      inp.value = '';
      setDraft('');
      toast('Posted to mig33 Home!', 'ok');
      await loadFeed();
    } catch (e) { toast(e.message, 'err'); }
    finally { btn.disabled = false; }
  };
  const setDraft = (url) => {
    draftPhoto = url;
    $('#hm-draft', root).classList.toggle('hidden', !url);
    if (url) $('#hm-draft img', root).src = url;
  };
  setDraft(draftPhoto);
  $('#hm-photo', root).onclick = async () => { const url = await pickPhoto(); if (url) setDraft(url); };
  $('#hm-draft-x', root).onclick = () => setDraft('');
  $('#hm-post-btn', root).onclick = submitPost;
  $('#hm-post-in', root).addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submitPost(); } });

  $$('[data-hf]', root).forEach((b) => (b.onclick = () => {
    feedFilter = b.dataset.hf;
    $$('[data-hf]', root).forEach((x) => x.classList.toggle('active', x.dataset.hf === feedFilter));
    loadFeed();
  }));

  $('#hm-streak', root).onclick = () => { focusStoreRewardsTab(); openTab('market'); };
  $('#hm-tour', root).onclick = () => openTab('tournament');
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
    const data = await api.get(`/buzz?filter=${encodeURIComponent(feedFilter)}&limit=40`);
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
  });
}

function bindEvents() {
  if (bound) return;
  bound = true;
  document.addEventListener('mik:buzz:new', (e) => {
    const item = e.detail;
    if (!item || !container?.isConnected) return;
    if (feedFilter === 'friends') return loadFeed();
    if (feedFilter === 'photos' && !item.imageUrl) return;
    feedItems = [item, ...feedItems.filter((x) => x.id !== item.id)].slice(0, 50);
    paintFeed();
  });
  document.addEventListener('mik:buzz:delete', (e) => {
    if (!container?.isConnected) return;
    feedItems = feedItems.filter((x) => x.id !== e.detail?.id);
    paintFeed();
  });
}
