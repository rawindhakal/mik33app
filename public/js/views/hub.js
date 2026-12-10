// Home Tab (1st primary pill tab) — Modern social feed + Shoutout Composer + Quick Access + Android Beta Download.
import { pickPhoto, isPhotoUrl } from '../photo.js';
import { bindComments } from '../comments.js';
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

const KIND_META = {
  gift:  { label: 'GIFT',     cls: 'bz-gift' },
  game:  { label: 'BIG WIN',  cls: 'bz-game' },
  level: { label: 'LEVEL UP', cls: 'bz-level' },
  post:  { label: 'POST',     cls: 'bz-post' },
};

let draftPhoto = '';

export async function renderHub(root) {
  container = root;
  const u = State.me;
  const rel = State.release;

  root.innerHTML = `
    <div class="v2-page">
      <div class="nx-stories" id="hm-stories" aria-label="Stories"></div>
      <div class="nx-daily">
        <button class="v2-card nx-streak" id="hm-streak"><b>🔥 Daily streak</b><small>Loading…</small></button>
        <button class="v2-card nx-tour-mini" id="hm-tour"><b>🏟️ Room vs Room</b><small>Loading…</small></button>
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
          <button class="v2-comp-chip" id="hm-photo">📷 Photo</button>
          <select class="v2-comp-chip nx-aud" id="hm-audience" aria-label="Who can see this"><option value="friends">👥 Friends</option><option value="public">🌍 Everyone</option></select>
          <button class="v2-comp-chip" id="hm-go-rewards">🎁 Daily Rewards</button>
          <button class="v2-comp-chip" id="hm-go-leaders">🏆 Leaders</button>
          <button class="v2-comp-chip" id="hm-go-announcements">📢 Announcements</button>
          <button class="v2-comp-chip" id="hm-go-peoples">👥 Peoples</button>
        </div>
      </div>

      <!-- Compact Android Beta APK Download Banner -->
      <div class="v2-card v2-dl-banner">
        <div class="v2-dl-left">
          <div class="v2-dl-title">📱 mig33 Android App <span class="v2-chip accent">${rel?.isBeta === false ? 'RELEASE' : 'BETA'} v${esc(rel?.version || '1.0.0-beta.4')}</span></div>
          <div class="v2-dl-sub">${rel?.apkSizeMb ? `${rel.apkSizeMb} MB · ` : ''}Direct APK download · Auto-updated on every build</div>
        </div>
        <a class="v2-pill-btn primary" href="/api/releases/download/latest" download style="text-decoration:none">⬇️ APK</a>
      </div>

      <!-- Feed Filter Chips -->
      <div class="v2-chip-scroll">
        ${[['all', '⚡ All Feed'], ['post', '📣 Posts'], ['gift', '🎁 Gifts'], ['level', '⭐ Levels']].map(([k, lbl]) => `
          <button class="v2-fchip ${feedFilter === k ? 'active' : ''}" data-hf="${k}">${lbl}</button>`).join('')}
      </div>

      <div id="hm-feed" class="v2-feed-stack"><div class="v2-empty">Loading community feed…</div></div>
    </div>
  `;

  $('#hm-go-rewards', root).onclick = () => { focusStoreRewardsTab(); openTab('market'); };
  $('#hm-go-leaders', root).onclick = () => openTab('leaderboard');
  $('#hm-go-announcements', root).onclick = () => openTab('announcements');
  $('#hm-go-peoples', root).onclick = () => openTab('peoples');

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
    $('#hm-tour', root).innerHTML = `<b>🏟️ Room vs Room</b><small>${top ? `🥇 ${esc(top.name)} · ${top.points} pts` : 'No leader yet'} · ${esc(timeLeft(t.endsAt))}</small>`;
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
    host.innerHTML = '<div class="v2-card v2-empty">No posts yet — share a shoutout, send a gift, or win a game!</div>';
    return;
  }
  host.innerHTML = feedItems.map((it) => {
    const meta = KIND_META[it.kind] || KIND_META.post;
    return `
      <article class="v2-card v2-post-card">
        <div class="v2-post-head">
          <div class="v2-post-ava clickable" data-view="${it.actorId || ''}">
            ${avatarHtml(it.actorAvatar, it.actorName, 'sm', it.actorFrame)}
          </div>
          <div class="v2-post-meta">
            <div class="v2-post-author">
              ${roleBadge({ role: it.actorRole })}
              <b class="clickable uname ${roleColorClass({ id: it.actorId, role: it.actorRole })}" data-view="${it.actorId || ''}">@${esc(it.actorName)}</b>
              <span class="v2-post-tag ${meta.cls}">${meta.label}</span>
            </div>
            <div class="v2-post-time">${esc(timeAgo(it.createdAt))}${it.roomName ? ` · in #${esc(it.roomName)}` : ''}</div>
          </div>
        </div>
        <div class="v2-post-body">
          <span class="v2-post-ic">${giftIconHtml(it.icon, 22)}</span>
          <span>${esc(it.headline)}</span>
        </div>
        ${it.detail ? `<div class="v2-post-detail">${esc(it.detail)}</div>` : ''}
        ${isPhotoUrl(it.imageUrl) ? `<img class="nx-bz-photo" data-photo src="${esc(it.imageUrl)}" alt="Photo by ${esc(it.actorName)}" loading="lazy"/>` : ''}
        <div class="v2-post-foot">
          <button class="v2-post-act ${it.likedByMe ? 'liked' : ''}" data-like="${it.id}">
            ${it.likedByMe ? '❤️' : '🤍'} <span data-lcnt="${it.id}">${it.likes || 0}</span>
          </button>
          <button class="v2-post-act" data-cmt="${it.id}">💬 <span data-ccnt="${it.id}">${it.comments || 0}</span></button>
          ${it.amount ? `<span class="v2-chip amber">💳 ${Number(it.amount).toLocaleString()}</span>` : '<span></span>'}
          <button class="v2-post-act" data-share="${esc(it.headline)}">↗ Share</button>
        </div>
        <div class="nx-comments hidden" data-cbox="${it.id}"></div>
      </article>`;
  }).join('');

  bindComments(host);
  $$('[data-view]', host).forEach((b) => (b.onclick = () => {
    const id = Number(b.dataset.view);
    if (id) viewUser(id);
  }));
  $$('[data-like]', host).forEach((b) => (b.onclick = async () => {
    try {
      const r = await api.post(`/buzz/${b.dataset.like}/like`);
      const item = feedItems.find((x) => x.id === r.id);
      if (item) { item.likes = r.likes; item.likedByMe = r.likedByMe; }
      b.classList.toggle('liked', r.likedByMe);
      b.innerHTML = `${r.likedByMe ? '❤️' : '🤍'} <span data-lcnt="${r.id}">${r.likes}</span>`;
    } catch (e) { toast(e.message, 'err'); }
  }));
  $$('[data-share]', host).forEach((b) => (b.onclick = async () => {
    try { await navigator.clipboard.writeText(`${b.dataset.share} — on mig33 (${location.origin})`); toast('Copied to share!', 'ok'); }
    catch { toast('Link ready to share!', 'ok'); }
  }));
}

function bindEvents() {
  if (bound) return;
  bound = true;
  document.addEventListener('mik:buzz:new', (e) => {
    const item = e.detail;
    if (!item || !container?.isConnected) return;
    if (feedFilter !== 'all' && item.kind !== feedFilter) return;
    feedItems = [item, ...feedItems.filter((x) => x.id !== item.id)].slice(0, 50);
    paintFeed();
  });
}
