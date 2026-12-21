// Shared social widgets: follow strip on profiles, people lists, who-reacted, report and tip dialogs.
import { api } from './api.js';
import { State } from './app.js';
import { $, $$, el, esc, avatarHtml, roleBadge, roleColorClass, toast, giftIconHtml } from './ui.js';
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
    <div class="v2-fr-mid"><div class="v2-fr-name uname ${roleColorClass({ id: u.id, role: u.role })}">${roleBadge({ role: u.role })} ${esc(u.username)}</div></div>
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

const REASONS = [['spam', 'Spam or fake'], ['abuse', 'Harassment or hate'], ['adult', 'Adult or violent content'], ['scam', 'Scam or fraud'], ['other', 'Something else']];

/** Report a post or a comment. */
export function openReport(kind, id) {
  sheet(`<h3>Report ${kind === 'comment' ? 'comment' : 'post'}</h3>
    <div class="bz-reasons">${REASONS.map(([k, l], i) => `<label class="bz-reason"><input type="radio" name="rr" value="${k}" ${i === 0 ? 'checked' : ''}/> ${l}</label>`).join('')}</div>
    <div class="field"><label>Details (optional)</label><input id="rr-note" maxlength="200" placeholder="Tell the moderators more"/></div>
    <div class="row"><button class="btn-ghost" data-close style="flex:1">Cancel</button><button class="btn-primary" id="rr-go" style="flex:1">Send report</button></div>`, (bg, close) => {
    $('#rr-go', bg).onclick = async () => {
      const reason = bg.querySelector('input[name="rr"]:checked')?.value;
      try {
        const r = await api.post(kind === 'comment' ? `/buzz/comments/${id}/report` : `/buzz/${id}/report`, { reason, note: $('#rr-note', bg).value });
        toast(r.already ? 'You already reported this.' : 'Thanks — our moderators will take a look.', 'ok');
        close();
      } catch (e) { toast(e.message, 'err'); }
    };
  });
}

/** Tip the author of a post with a gift. */
export async function openTip(buzzId, onDone) {
  let cat;
  try { cat = await api.get('/store/catalog'); } catch (e) { return toast(e.message, 'err'); }
  const regions = new Intl.DisplayNames(['en'], { type: 'region' });
  const cats = ['All', ...new Set(cat.gifts.map((g) => g.category).filter(Boolean))];
  let sel = cat.gifts[0]?.code;
  let tab = 'All';
  let query = '';
  // Search matches the gift name, its category and, for country gifts, the country.
  const haystack = new Map(cat.gifts.map((g) => [g.code, `${g.name} ${g.category || ''} ${g.country ? regions.of(g.country) : ''}`.toLowerCase()]));
  sheet(`<h3>Send a gift to the author (💳 ${cat.mikCredit.toLocaleString()})</h3>
    <input type="search" class="tp-search" id="tp-q" placeholder="Search ${cat.gifts.length} gifts" autocomplete="off"/>
    <div class="tp-tabs" id="tp-tabs"></div>
    <div class="gm-grid tp-grid" id="tp-grid"></div>
    <div class="row"><button class="btn-ghost" data-close style="flex:1">Cancel</button><button class="btn-primary" id="tp-go" style="flex:1">Send gift</button></div>`, (bg, close) => {
    const paint = () => {
      const list = cat.gifts.filter((g) => (query ? haystack.get(g.code).includes(query) : tab === 'All' || g.category === tab));
      $('#tp-tabs', bg).innerHTML = cats.map((c) => `<button type="button" class="${!query && c === tab ? 'on' : ''}" data-tab="${esc(c)}">${esc(c)}</button>`).join('');
      $('#tp-grid', bg).innerHTML = list.map((g) => `
        <button class="gm-item gift-tile ${g.code === sel ? 'active' : ''}" style="--ga:${esc(g.color || '#dc2626')}" data-gc="${g.code}">
          <span style="display:inline-flex;align-items:center;justify-content:center;height:32px">${giftIconHtml(g.icon, 30)}</span>
          <b>${esc(g.name)}</b><small class="gift-cost">💳 ${g.price.toLocaleString('en-US')}</small></button>`).join('')
        || '<div class="muted tp-none">No gift matches that.</div>';
      const chosen = cat.gifts.find((g) => g.code === sel);
      $('#tp-go', bg).textContent = chosen ? `Send ${chosen.name} · ${chosen.price.toLocaleString('en-US')}` : 'Send gift';
      $$('[data-tab]', bg).forEach((b) => (b.onclick = () => { tab = b.dataset.tab; query = ''; $('#tp-q', bg).value = ''; paint(); }));
      $$('[data-gc]', bg).forEach((b) => (b.onclick = () => {
        sel = b.dataset.gc;
        const top = $('#tp-grid', bg).scrollTop;
        paint();
        $('#tp-grid', bg).scrollTop = top;
      }));
    };
    $('#tp-q', bg).oninput = (e) => { query = e.target.value.trim().toLowerCase(); paint(); };
    paint();
    $('#tp-go', bg).onclick = async () => {
      try {
        const r = await api.post(`/buzz/${buzzId}/tip`, { code: sel });
        State.me.mikCredit = r.mikCredit;
        toast('Gift sent! 🎁', 'ok');
        close();
        onDone?.(r.tips);
      } catch (e) { toast(e.message, 'err'); }
    };
  });
}

/** Who sent gifts on a post. */
export async function openTippers(buzzId) {
  let tips;
  try { tips = (await api.get(`/buzz/${buzzId}/tips`)).tips; } catch (e) { return toast(e.message, 'err'); }
  sheet(`<h3>Gifts on this post · ${tips.length}</h3>
    <div class="bz-people">${tips.map((t) => `<div class="tp-row" data-pv="${t.userId}">${avatarHtml(t.avatar, t.username, 'sm', t.activeFrame)}
      <span><b>@${esc(t.username)}</b><small>sent ${esc(t.gift)}</small></span><i>${giftIconHtml(t.icon, 30)}</i></div>`).join('') || '<div class="muted" style="padding:10px">No gifts yet.</div>'}</div>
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
      $('#pp-list', bg).innerHTML = users.map((u) => personRow(u, u.isMe ? '' : `<button class="v2-pill-btn ${u.following ? '' : 'primary'}" data-fw="${u.id}">${u.following ? 'Following' : 'Follow'}</button>`)).join('')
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
