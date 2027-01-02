// Shared social widgets: follow strip on profiles, people lists, who-reacted, report and tip dialogs.
import { api } from './api.js';
import { State } from './app.js';
import { $, $$, el, esc, avatarHtml, roleBadge, roleColorClass, toast, giftIconHtml, nameClass } from './ui.js';
import { viewUser } from './views/usermodal.js';

export const REACTIONS = ['❤️', '👍', '😂', '😮', '😢', '🔥'];

/** Post / comment text with @mentions and #hashtags made tappable. */
export function linkify(text) {
  return esc(text || '')
    .replace(/(^|[^\w&])@([A-Za-z0-9_]{2,24})/g, '$1<a class="bz-mention" data-mention="$2">@$2</a>')
    .replace(/(^|[^\w&])#([\p{L}\p{M}\p{N}_]{2,30})/gu, '$1<a class="bz-tag" data-tag="$2">#$2</a>');
}

/** Wire up the @mention / #tag links under `host`. `onTag(tag)` shows that hashtag's feed. */
export function bindLinks(host, { onTag } = {}) {
  $$('[data-mention]', host).forEach((a) => (a.onclick = async (e) => {
    e.preventDefault(); e.stopPropagation();
    try {
      const { users } = await api.get(`/friends/search?q=${encodeURIComponent(a.dataset.mention)}`);
      const hit = users.find((u) => u.username.toLowerCase() === a.dataset.mention.toLowerCase());
      if (hit) viewUser(hit.id); else toast('User not found', 'err');
    } catch (err) { toast(err.message, 'err'); }
  }));
  $$('[data-tag]', host).forEach((a) => (a.onclick = (e) => {
    e.preventDefault(); e.stopPropagation();
    if (onTag) onTag(a.dataset.tag);
    else document.dispatchEvent(new CustomEvent('mik:open-tag', { detail: a.dataset.tag }));
  }));
}

function sheet(html, onMount) {
  const bg = el(`<div class="modal-bg"><div class="modal" style="max-width:440px">${html}</div></div>`);
  $('#modal-root').appendChild(bg);
  const close = () => bg.remove();
  bg.addEventListener('click', (e) => { if (e.target === bg) close(); });
  $$('[data-close]', bg).forEach((b) => (b.onclick = close));
  onMount?.(bg, close);
  return close;
}

const personRow = (u, extra = '') => `
  <div class="v2-fr-row" data-pv="${u.id}">
    <div class="v2-fr-ava">${avatarHtml(u.avatar, u.username, 'sm', u.activeFrame)}</div>
    <div class="v2-fr-mid"><div class="v2-fr-name uname ${roleColorClass({ id: u.id, role: u.role })}">${roleBadge({ id: u.id, role: u.role })} ${esc(u.username)}</div></div>
    ${extra}
  </div>`;

/** Who reacted to a post, grouped by reaction. */
export async function openReactors(buzzId) {
  let list;
  try { list = (await api.get(`/buzz/${buzzId}/reactions`)).reactions; }
  catch (e) { return toast(e.message, 'err'); }
  const counts = {};
  list.forEach((r) => { counts[r.emoji] = (counts[r.emoji] || 0) + 1; });
  let tab = 'all';
  sheet(`<h3>Reactions · ${list.length}</h3>
    <div class="pill-row bz-rtabs" id="rx-tabs"></div>
    <div id="rx-list" class="bz-people"></div>
    <div class="row"><button class="btn-ghost" data-close style="flex:1">Close</button></div>`, (bg, close) => {
    const paint = () => {
      $('#rx-tabs', bg).innerHTML = [['all', `All ${list.length}`], ...Object.entries(counts).map(([e, c]) => [e, `${e} ${c}`])]
        .map(([k, l]) => `<button class="btn-ghost btn-sm ${tab === k ? 'active' : ''}" data-rt="${esc(k)}">${l}</button>`).join('');
      $('#rx-list', bg).innerHTML = list.filter((r) => tab === 'all' || r.emoji === tab)
        .map((r) => personRow({ id: r.userId, username: r.username, role: r.role, avatar: r.avatar, activeFrame: r.activeFrame }, `<span class="bz-rx-e">${r.emoji}</span>`)).join('')
        || '<div class="muted" style="padding:10px">No reactions yet.</div>';
      $$('[data-rt]', bg).forEach((b) => (b.onclick = () => { tab = b.dataset.rt; paint(); }));
      $$('[data-pv]', bg).forEach((r) => (r.onclick = () => { close(); viewUser(Number(r.dataset.pv)); }));
    };
    paint();
  });
}

/** Who reacted to a chat message (tap a reaction under it). Lets you add or remove your own reaction too. */
export async function openMessageReactors(msg, roomId, emoji) {
  let groups;
  try {
    const q = msg.id < 0
      ? `?userIds=${((msg.reactions || []).find((r) => r.emoji === emoji)?.users || []).join(',')}&emoji=${encodeURIComponent(emoji)}`
      : '';
    groups = (await api.get(`/messages/${msg.id}/reactors${q}`)).reactions;
  } catch (e) { return toast(e.message, 'err'); }
  const mine = (msg.reactions || []).some((r) => r.emoji === emoji && r.users.includes(State.me.id));
  sheet(`<h3>${esc(emoji)} Reactions</h3>
    <div class="bz-people">${groups.map((g) => g.users.map((u) => personRow(u, `<span class="bz-rx-e">${esc(g.emoji)}</span>`)).join('')).join('') || '<div class="muted" style="padding:10px">No one yet.</div>'}</div>
    <div class="row">
      <button class="btn-ghost" data-close style="flex:1">Close</button>
      <button class="btn-primary" id="mr-toggle" style="flex:1">${mine ? `Remove my ${esc(emoji)}` : `React ${esc(emoji)}`}</button>
    </div>`, (bg, close) => {
    $$('[data-pv]', bg).forEach((r) => (r.onclick = () => { close(); viewUser(Number(r.dataset.pv)); }));
    $('#mr-toggle', bg).onclick = () => { State.socket.emit('message:react', { messageId: msg.id, roomId, emoji }); close(); };
  });
}

const REASONS = [['spam', 'Spam or fake'], ['abuse', 'Harassment or hate'], ['adult', 'Adult or violent content'], ['scam', 'Scam or fraud'], ['minor_safety', 'A child is at risk'], ['other', 'Something else']];

/** A bottom sheet. `close()` removes it. */
export function bottomSheet(html, onMount) {
  const bg = el(`<div class="modal-bg xs-bg"><div class="modal xs"><i class="xs-grip"></i>${html}</div></div>`);
  $('#modal-root').appendChild(bg);
  const close = () => bg.remove();
  bg.addEventListener('click', (e) => { if (e.target === bg) close(); });
  $$('[data-close]', bg).forEach((b) => (b.onclick = close));
  onMount?.(bg, close);
  return close;
}

/** Swap a sheet's content for a big "it worked" tick, then close it. */
export function sheetDone(bg, close, icon, title, sub = '') {
  const box = bg.querySelector('.modal');
  box.innerHTML = `<div class="xs-done"><div class="xs-burst">${icon}</div><h3>${esc(title)}</h3>${sub ? `<p>${esc(sub)}</p>` : ''}</div>`;
  setTimeout(close, 1500);
}

/** Report a post or a comment: one tap on a reason, then a clear confirmation. */
export function openReport(kind, id) {
  const what = kind === 'comment' ? 'comment' : 'post';
  bottomSheet(`<h3 class="xs-title">Report this ${what}</h3><p class="xs-sub">Why? The author won’t know it was you.</p>
    ${REASONS.map(([k, l]) => `<button type="button" class="xs-row" data-reason="${k}">${l}<em>›</em></button>`).join('')}
    <input class="xs-input" id="rr-note" maxlength="200" placeholder="Add details (optional)"/>
    <p class="xs-err" data-err></p>`, (bg, close) => {
    $$('[data-reason]', bg).forEach((b) => (b.onclick = async () => {
      $$('[data-reason]', bg).forEach((x) => (x.disabled = true));
      try {
        const r = await api.post(kind === 'comment' ? `/buzz/comments/${id}/report` : `/buzz/${id}/report`, { reason: b.dataset.reason, note: $('#rr-note', bg).value });
        sheetDone(bg, close, '✓', r.already ? 'Already reported' : 'Report sent', r.already ? 'Our moderators have it.' : 'Thanks — our moderators will take a look.');
      } catch (e) {
        $('[data-err]', bg).textContent = e.message;
        $$('[data-reason]', bg).forEach((x) => (x.disabled = false));
      }
    }));
  });
}

/** Repost with an optional comment, or undo one. `onDone(reposted)` updates the card. */
export function openRepost(post, onDone) {
  const id = post.id;
  if (post.repostedByMe) {
    return bottomSheet(`<h3 class="xs-title">You reposted this</h3><p class="xs-sub">It shows on your profile.</p>
      <button type="button" class="xs-row danger" data-undo>Remove repost</button><button type="button" class="xs-row" data-close>Cancel</button><p class="xs-err" data-err></p>`, (bg, close) => {
      $('[data-undo]', bg).onclick = async () => {
        try { await api.del(`/buzz/${id}/repost`); close(); toast('Repost removed', 'ok'); onDone?.(false); }
        catch (e) { $('[data-err]', bg).textContent = e.message; }
      };
    });
  }
  return bottomSheet(`<h3 class="xs-title">Repost</h3><p class="xs-sub">Your followers will see it on your profile and in their feed.</p>
    <textarea class="xs-input" id="rp-text" rows="3" maxlength="500" placeholder="Add your thoughts (optional)"></textarea>
    <button type="button" class="xs-cta" data-go>🔁 Repost now</button><p class="xs-err" data-err></p>`, (bg, close) => {
    const go = $('[data-go]', bg);
    go.onclick = async () => {
      go.disabled = true;
      try {
        await api.post(`/buzz/${id}/repost`, { text: $('#rp-text', bg).value });
        sheetDone(bg, close, '🔁', 'Reposted!', 'It’s on your profile now.');
        onDone?.(true);
      } catch (e) { $('[data-err]', bg).textContent = e.message; go.disabled = false; }
    };
  });
}

/** Send the author of a post a gift. */
export async function openTip(post, onDone) {
  const buzzId = post.id;
  let cat;
  try { cat = await api.get('/store/catalog'); } catch (e) { return toast(e.message, 'err'); }
  const regions = new Intl.DisplayNames(['en'], { type: 'region' });
  const cats = ['All', ...new Set(cat.gifts.map((g) => g.category).filter(Boolean))];
  const name = post.actorName || 'the author';
  let sel = cat.gifts[0]?.code;
  let tab = 'All';
  let query = '';
  let balance = cat.mikCredit;
  // Search matches the gift name, its category and, for country gifts, the country.
  const haystack = new Map(cat.gifts.map((g) => [g.code, `${g.name} ${g.category || ''} ${g.country ? regions.of(g.country) : ''}`.toLowerCase()]));
  const money = (n) => n.toLocaleString('en-US');
  bottomSheet(`
    <div class="gf-head">${avatarHtml(post.actorAvatar, name, 'sm', post.actorFrame)}<div><b>Send a gift</b><small>to @${esc(name)}</small></div><span class="gf-bal">💳 <b data-bal>${money(balance)}</b></span></div>
    <input type="search" class="xs-input" id="tp-q" placeholder="🔍 Search ${cat.gifts.length} gifts" autocomplete="off"/>
    <div class="gf-tabs" data-tabs></div>
    <div class="gf-grid" data-grid></div>
    <div class="gf-bar"><span class="gf-pick" data-pick></span><button type="button" class="xs-cta" data-send>Send</button></div>
    <p class="xs-err" data-err></p>`, (bg, close) => {
    const chosen = () => cat.gifts.find((g) => g.code === sel);
    const bar = () => {
      const g = chosen();
      const short = g && g.price > balance;
      $('[data-pick]', bg).innerHTML = g ? `${giftIconHtml(g.icon, 34)}<span><b>${esc(g.name)}</b><small>💳 ${money(g.price)}</small></span>` : '';
      const send = $('[data-send]', bg);
      send.disabled = !g || short;
      send.textContent = short ? 'Not enough credit' : 'Send 🎁';
    };
    const paint = () => {
      const list = cat.gifts.filter((g) => (query ? haystack.get(g.code).includes(query) : tab === 'All' || g.category === tab));
      $('[data-tabs]', bg).innerHTML = cats.map((c) => `<button type="button" class="${!query && c === tab ? 'on' : ''}" data-tab="${esc(c)}">${esc(c)}</button>`).join('');
      $('[data-grid]', bg).innerHTML = list.map((g) => `
        <button type="button" class="gf-item ${g.code === sel ? 'on' : ''}" style="--ga:${esc(g.color || '#dc2626')}" data-gc="${g.code}">
          <i>${giftIconHtml(g.icon, 38)}</i><b>${esc(g.name)}</b><small>💳 ${money(g.price)}</small></button>`).join('')
        || '<div class="muted gf-none">No gift matches that.</div>';
      $$('[data-tab]', bg).forEach((b) => (b.onclick = () => { tab = b.dataset.tab; query = ''; $('#tp-q', bg).value = ''; paint(); }));
      $$('[data-gc]', bg).forEach((b) => (b.onclick = () => {
        sel = b.dataset.gc;
        $$('[data-gc]', bg).forEach((x) => x.classList.toggle('on', x === b));
        bar();
      }));
      bar();
    };
    $('#tp-q', bg).oninput = (e) => { query = e.target.value.trim().toLowerCase(); paint(); };
    paint();
    const send = $('[data-send]', bg);
    send.onclick = async () => {
      const g = chosen();
      send.disabled = true;
      try {
        const r = await api.post(`/buzz/${buzzId}/tip`, { code: sel });
        State.me.mikCredit = r.mikCredit;
        balance = r.mikCredit;
        sheetDone(bg, close, giftIconHtml(g.icon, 72), 'Gift sent!', `${g.name} → @${name}`);
        onDone?.(r.tips);
      } catch (e) { $('[data-err]', bg).textContent = e.message; send.disabled = false; }
    };
  });
}

/** Who sent gifts on a post. */
export async function openTippers(buzzId) {
  let tips;
  try { tips = (await api.get(`/buzz/${buzzId}/tips`)).tips; } catch (e) { return toast(e.message, 'err'); }
  sheet(`<h3>Gifts on this post · ${tips.length}</h3>
    <div class="bz-people">${tips.map((t) => `<div class="tp-row" data-pv="${t.userId}">${avatarHtml(t.avatar, t.username, 'sm', t.activeFrame)}
      <span><b class="${nameClass(t)}">@${esc(t.username)}</b><small>sent ${esc(t.gift)}</small></span><i>${giftIconHtml(t.icon, 30)}</i></div>`).join('') || '<div class="muted" style="padding:10px">No gifts yet.</div>'}</div>
    <div class="row"><button class="btn-ghost" data-close style="flex:1">Close</button></div>`, (bg, close) => {
    $$('[data-pv]', bg).forEach((r) => (r.onclick = () => { close(); viewUser(Number(r.dataset.pv)); }));
  });
}

/** Followers / Following list with follow buttons. */
export async function openPeople(userId, kind) {
  let users;
  try { users = (await api.get(`/social/${kind}/${userId}`)).users; } catch (e) { return toast(e.message, 'err'); }
  sheet(`<h3>${kind === 'followers' ? 'Followers' : 'Following'} · ${users.length}</h3>
    <div class="bz-people" id="pp-list"></div>
    <div class="row"><button class="btn-ghost" data-close style="flex:1">Close</button></div>`, (bg, close) => {
    const paint = () => {
      $('#pp-list', bg).innerHTML = users.map((u) => personRow(u, u.isMe ? '' : `<button class="v2-pill-btn ${u.following ? '' : 'primary'}" data-fw="${u.id}">${u.following ? 'Following' : kind === 'followers' && userId === State.me?.id ? 'Follow back' : 'Follow'}</button>`)).join('')
        || '<div class="muted" style="padding:10px">Nobody yet.</div>';
      $$('[data-pv]', bg).forEach((r) => (r.onclick = (e) => { if (e.target.closest('[data-fw]')) return; close(); viewUser(Number(r.dataset.pv)); }));
      $$('[data-fw]', bg).forEach((b) => (b.onclick = async () => {
        const u = users.find((x) => x.id === Number(b.dataset.fw));
        try {
          if (u.following) await api.del(`/social/follow/${u.id}`); else await api.post(`/social/follow/${u.id}`);
          u.following = !u.following; paint();
        } catch (e) { toast(e.message, 'err'); }
      }));
    };
    paint();
  });
}

/** Counts + Follow / Mute for a profile. `scope` holds a [data-social] box. */
export async function loadSocialStrip(scope, userId, own) {
  const box = scope.querySelector('[data-social]');
  if (!box) return;
  const paint = (d) => {
    const r = d.relation;
    box.innerHTML = `
      <div class="pf-social-counts">
        <div><b>${d.posts}</b><span>Posts</span></div>
        <button type="button" data-pl="followers"><b>${d.followers}</b><span>Followers</span></button>
        <button type="button" data-pl="following"><b>${d.following}</b><span>Following</span></button>
        <div><b>${d.friends}</b><span>Friends</span></div>
      </div>
      ${own ? '' : `<div class="pf-social-actions">
        <button class="btn-${r.following ? 'ghost' : 'primary'} btn-sm" data-follow ${r.official ? 'disabled' : ''}>${r.following ? (r.official ? '✓ Following (official)' : '✓ Following') : '＋ Follow'}</button>
        <button class="btn-ghost btn-sm" data-mute ${r.official ? 'disabled' : ''}>${r.muted ? '🔔 Unmute posts' : '🔕 Mute posts'}</button>
      </div>`}`;
    $$('[data-pl]', box).forEach((b) => (b.onclick = () => openPeople(userId, b.dataset.pl)));
    const f = $('[data-follow]', box);
    if (f) f.onclick = async () => {
      try { paint({ ...d, ...(r.following ? await api.del(`/social/follow/${userId}`) : await api.post(`/social/follow/${userId}`)), posts: d.posts }); }
      catch (e) { toast(e.message, 'err'); }
    };
    const m = $('[data-mute]', box);
    if (m) m.onclick = async () => {
      try {
        const res = r.muted ? await api.del(`/social/mute/${userId}`) : await api.post(`/social/mute/${userId}`);
        toast(res.relation.muted ? 'Posts muted — they won’t see this' : 'Unmuted', 'ok');
        paint({ ...d, relation: res.relation });
      } catch (e) { toast(e.message, 'err'); }
    };
  };
  try { paint(await api.get(`/social/profile/${userId}`)); } catch { box.innerHTML = ''; }
}
