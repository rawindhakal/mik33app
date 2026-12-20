// Chatroom menu (⋮): room info, people, favourites, moderation, chat appearance, game display, auto-translate, exit.
import { $, $$, el, esc, toast, modal } from './ui.js';
import { api } from './api.js';
import { State } from './app.js';
import { viewUser } from './views/usermodal.js';
import { openTransferModal } from './views/transfer.js';
import { THEMES, chatTheme, loadChatTheme, saveChatTheme } from './chat-extras.js';

const get = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch { return d; } };
const set = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };

export const BACKGROUNDS = {
  classic: ['Classic', '#ffffff', false], beige: ['Beige', '#f1e7d8', false], mint: ['Mint', '#e2f3e7', false],
  sky: ['Sky', '#dce9f7', false], lavender: ['Lavender', '#e9e4f7', false], charcoal: ['Charcoal', '#1f262e', true],
  slate: ['Slate', '#0c1a26', true], midnight: ['Midnight', '#150f28', true], ocean: ['Ocean', '#06222e', true],
  forest: ['Forest', '#0b1a10', true], paper: ['Paper', '#f2e8d0', false],
};
const LANGS = [['auto', 'Automatic', 'From your country'], ['en', 'English', ''], ['ne', 'नेपाली', ''], ['hi', 'हिन्दी', '']];

export const prefs = {
  get style() { return get('mig33_chat_style', 'normal'); },
  get bg() { return get('mig33_chat_bg', 'classic'); },
  get game() { return get('mig33_chat_game', 'full'); },
  get auto() { return get('mig33_chat_auto', '0') === '1'; },
  get to() { return get('mik_tr_to', 'auto'); },
  get hideGame() { return get('mig33_ga_chat_msgs', '1') === '0'; },
  get feedback() {
    if (get('mig33_ga_sounds', '1') !== '0') return 'sound';
    return get('mig33_vibrate', '1') !== '0' ? 'vibrate' : 'off';
  },
};

export function translateLang() {
  if (prefs.to !== 'auto') return prefs.to;
  const c = String(State.me?.country || '').toUpperCase();
  return c === 'NP' || c === 'NEPAL' ? 'ne' : c === 'IN' || c === 'INDIA' ? 'hi' : 'en';
}

const langLabel = () => (LANGS.find((l) => l[0] === (prefs.to === 'auto' ? translateLang() : prefs.to)) || LANGS[1])[1];

/** Paints style / background / game display onto every open room. */
export function applyChatPrefs(root) {
  const r = root.querySelector?.('.room-view') || root;
  const bg = BACKGROUNDS[prefs.bg] || BACKGROUNDS.classic;
  r.dataset.cstyle = prefs.style;
  // Classic follows the light/dark theme: the attributes must be gone, since even an empty one matches [data-cbg].
  if (BACKGROUNDS[prefs.bg] && prefs.bg !== 'classic') { r.dataset.cbg = prefs.bg; r.dataset.cdark = bg[2] ? '1' : '0'; }
  else { delete r.dataset.cbg; delete r.dataset.cdark; }
  r.dataset.cgame = prefs.game;
  r.style.setProperty('--cbg', bg[1]);
}

// ── auto-translate (only messages written in another script than the language you read)
function scriptOf(raw) {
  const t = String(raw || '').replace(/:[a-z]{2}_[a-z]+:|\([a-z0-9_]+\)|\[[a-z]+:[^\]]*\]|https?:\/\/\S+|@\w+/g, ' ');
  const n = {};
  for (const ch of t) {
    const r = ch.codePointAt(0);
    const k = (r >= 0x41 && r <= 0x5a) || (r >= 0x61 && r <= 0x7a) || (r >= 0xc0 && r <= 0x24f) ? 'latin'
      : r >= 0x900 && r <= 0x97f ? 'deva'
      : (r >= 0x600 && r <= 0x6ff) ? 'arabic'
      : (r >= 0x4e00 && r <= 0x9fff) || (r >= 0x3040 && r <= 0x30ff) || (r >= 0xac00 && r <= 0xd7af) ? 'cjk'
      : r >= 0x400 && r <= 0x4ff ? 'other' : null;
    if (k) n[k] = (n[k] || 0) + 1;
  }
  const best = Object.entries(n).sort((a, b) => b[1] - a[1])[0];
  return best && best[1] >= 3 ? best[0] : null;
}
const trCache = new Map();
export async function autoTranslateNode(node, m) {
  if (!prefs.auto || !node || m.userId === State.me?.id || m.isBot || m.isAction || m.isDeleted || !m.content || m.content.length < 4) return;
  if (/^\[st:/.test(m.content)) return;
  const to = translateLang();
  const s = scriptOf(m.content);
  if (!s || s === (to === 'en' ? 'latin' : 'deva')) return;
  const key = `${to}:${m.content}`;
  let out = trCache.get(key);
  if (!out) {
    try { out = (await api.post('/extras/translate', { text: m.content, to })).text; } catch { return; }
    if (!out) return;
    trCache.set(key, out);
  }
  if (!node.isConnected && !node.parentNode) return;
  node.querySelector('.msg-auto-tr')?.remove();
  const line = el(`<div class="msg-auto-tr">🌐 ${esc(out)}</div>`);
  const rx = node.querySelector('.reactions');
  rx ? node.insertBefore(line, rx) : node.appendChild(line);
}

export function autoTranslateExisting(view) {
  if (!prefs.auto) return;
  // Re-run for lines already on screen (their data is not kept, so read it back from the DOM).
  $$('.msg:not(.mine):not(.is-bot):not(.is-action)', view.messagesEl).slice(-40).forEach((n) => {
    const text = n.querySelector('.msg-text')?.textContent || '';
    autoTranslateNode(n, { userId: -1, content: text });
  });
}

// ── sheet helpers
function sheet(html, onMount) {
  document.querySelector('.rm-bg')?.remove();
  const bg = el(`<div class="rm-bg"><div class="rm-sheet"><div class="rm-grab"></div>${html}</div></div>`);
  document.body.appendChild(bg);
  requestAnimationFrame(() => bg.classList.add('on'));
  const close = () => { bg.classList.remove('on'); setTimeout(() => bg.remove(), 180); };
  bg.addEventListener('click', (e) => { if (e.target === bg) close(); });
  onMount?.(bg, close);
  return { bg, close };
}
const row = (icon, title, sub = '', attrs = '', trailing = '', cls = '') =>
  `<button type="button" class="rm-row ${cls}" ${attrs}><span class="rm-ic">${icon}</span><span class="rm-tx"><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</span>${trailing}</button>`;
const sw = (on) => `<span class="rm-sw ${on ? 'on' : ''}"><i></i></span>`;

async function ask(title, { initial = '', hint = '', number = false } = {}) {
  return new Promise((resolve) => {
    modal(title, `<input class="rm-input" data-v ${number ? 'type="number" min="0"' : ''} value="${esc(initial)}" placeholder="${esc(hint)}"/>
      <div class="lg-ctl" style="margin-top:12px"><button class="btn-ghost" data-close>Cancel</button><button class="btn-primary" data-go>OK</button></div>`, (bg) => {
      const inp = $('[data-v]', bg); inp.focus();
      const done = (v) => { bg.remove(); resolve(v); };
      $('[data-go]', bg).onclick = () => done(inp.value.trim());
      inp.onkeydown = (e) => { if (e.key === 'Enter') done(inp.value.trim()); };
      $$('[data-close]', bg).forEach((b) => (b.onclick = () => done(null)));
    });
  });
}

function pickUser(view, title) {
  const people = (view.participants || []).filter((p) => p.id > 0 && p.id !== State.me.id && p.username !== view.room?.ownerName);
  return new Promise((resolve) => {
    modal(title, `<div class="rm-people">${people.length ? people.map((p) => `<button class="rm-row" data-u="${esc(p.username)}"><span class="rm-tx"><b>@${esc(p.username)}</b></span></button>`).join('') : '<p class="muted">Nobody else is here.</p>'}</div>
      <div class="lg-ctl" style="margin-top:10px"><button class="btn-ghost" data-close>Cancel</button></div>`, (bg) => {
      $$('[data-u]', bg).forEach((b) => (b.onclick = () => { bg.remove(); resolve(b.dataset.u); }));
      $$('[data-close]', bg).forEach((b) => (b.onclick = () => { bg.remove(); resolve(null); }));
    });
  });
}

// ── main menu
export async function openRoomMenu(view, { send, onParticipants, onExit, onGift }) {
  if (view.room.isDm) return openDmMenu(view, { onExit, onGift });
  const room = view.room;
  let info = { fav: false, canModerate: false };
  try { info = await api.get(`/rooms/${room.id}/info`); } catch { /* menu still opens */ }
  const dm = !!room.isDm;

  const draw = () => {
    const fav = !!info.fav;
    return `
      <div class="rm-card">
        ${row('ⓘ', 'Room info', '', 'data-a="info"')}
        ${dm ? '' : row('👥', 'Participants', `${view.participants?.length || 0} in the room`, 'data-a="parts"')}
        ${dm ? '' : row(fav ? '★' : '☆', fav ? 'Remove from favourites' : 'Add to favourites', '', 'data-a="fav"', fav ? '<span class="rm-star">★</span>' : '')}
        ${!dm && info.canModerate ? row('🛡️', 'Moderation tools', 'Lock, silence, announce, kick, ban', 'data-a="mod"') : ''}
        ${row('🪙', 'Check coins', '', 'data-a="coins"')}
      </div>
      <div class="rm-card">
        ${row('🎨', 'Chat appearance', 'Chat style, background and bubbles', 'data-a="look"')}
        ${dm ? '' : row('🎮', 'Game display', prefs.game === 'full' ? 'Full game panel' : 'Text only', 'data-a="gdisp"', sw(prefs.game === 'full'))}
        ${row('🌐', `Auto-translate: ${prefs.auto ? 'On' : 'Off'}`, 'Messages in other languages show in yours', 'data-a="auto"', sw(prefs.auto))}
        ${row('🔤', `Translate to: ${esc(langLabel())}`, prefs.to === 'auto' ? 'Automatic, from your country' : 'Tap to change', 'data-a="lang"')}
      </div>
      <div class="rm-card">${row('⎋', 'Exit room', '', 'data-a="exit"', '', 'danger')}</div>`;
  };

  const { bg, close } = sheet(`<div data-body>${draw()}</div>`, (bg, close) => {
    const body = $('[data-body]', bg);
    const rerender = () => { body.innerHTML = draw(); bind(); };
    const bind = () => $$('[data-a]', body).forEach((b) => (b.onclick = async () => {
      const a = b.dataset.a;
      if (a === 'info') { close(); roomInfo(view, info); }
      else if (a === 'parts') { close(); onParticipants?.(); }
      else if (a === 'fav') {
        info.fav = !info.fav; rerender();
        try { await api.post(`/rooms/${room.id}/fav`, { on: info.fav }); } catch (e) { info.fav = !info.fav; rerender(); toast(e.message, 'err'); }
      } else if (a === 'mod') { close(); moderation(view, send); }
      else if (a === 'coins') { close(); toast(`💳 ${Number(State.me?.mikCredit ?? 0).toLocaleString()} migCredit`); }
      else if (a === 'look') { close(); appearance(view); }
      else if (a === 'gdisp') { set('mig33_chat_game', prefs.game === 'full' ? 'text' : 'full'); applyAll(); rerender(); }
      else if (a === 'auto') { set('mig33_chat_auto', prefs.auto ? '0' : '1'); rerender(); if (prefs.auto) autoTranslateExisting(view); }
      else if (a === 'lang') { close(); languagePicker(view); }
      else if (a === 'exit') { close(); onExit?.(); }
    }));
    bind();
  });
  return { bg, close };
}

function applyAll() {
  $$('.room-view').forEach((r) => applyChatPrefs(r));
}

function languagePicker(view) {
  sheet(`<div class="rm-card">${LANGS.map(([k, n, s]) => row(prefs.to === k ? '◉' : '○', esc(n), s, `data-l="${k}"`, '', prefs.to === k ? 'on' : '')).join('')}</div>`, (bg, close) => {
    $$('[data-l]', bg).forEach((b) => (b.onclick = () => { set('mik_tr_to', b.dataset.l); close(); if (prefs.auto) autoTranslateExisting(view); }));
  });
}

async function roomInfo(view, info) {
  const room = view.room;
  let i = info;
  try { i = await api.get(`/rooms/${room.id}/info`); } catch { /* keep what we have */ }
  sheet(`<div class="rm-pad"><h3>${esc(room.icon || '💬')} ${esc(i.name || room.name)}</h3>
    ${i.description ? `<p class="muted">${esc(i.description)}</p>` : ''}
    <p>Admin: <b>@${esc(i.owner || '—')}</b></p>
    <p>Moderators: ${(i.mods || []).length ? (i.mods || []).map((m) => `<b>@${esc(m.username)}</b>`).join(', ') : '<b>None yet</b>'}</p>
    <p>In the room: <b>${view.participants?.length || 0}/${i.capacity || room.capacity}</b></p>
    <p>Minimum level: <b>${i.minLevel ? `Level ${i.minLevel}` : 'Anyone can join'}</b></p>
    <p>Status: <b>${i.isLocked ? '🔒 Locked' : '🔓 Open'}</b></p>
    ${i.announcement ? `<p>Announcement: <b>${esc(i.announcement)}</b></p>` : ''}</div>`);
}

async function moderation(view, send) {
  let i = {};
  try { i = await api.get(`/rooms/${view.room.id}/info`); } catch { /* ignore */ }
  const locked = !!i.isLocked; const silenced = !!i.silencedUntil;
  const banned = i.banned || [];
  sheet(`<div class="rm-pad"><h3>Moderation</h3><p class="muted">Each action posts in the room, just like typing its command.</p></div>
    <div class="rm-card">
      ${row(locked ? '🔓' : '🔒', locked ? 'Unlock room' : 'Lock room', locked ? 'Let new people join again' : "New people can't join while it's locked", 'data-m="lock"')}
      ${row(silenced ? '🔔' : '🔕', silenced ? 'Unsilence room' : 'Silence room', silenced ? 'Everyone can chat again' : 'Nobody can chat for a while', 'data-m="silence"')}
      ${row('📢', 'Set announcement', '', 'data-m="ann"')}
    </div>
    ${i.isOwner ? `<div class="rm-card">
      ${row('🛡️', 'Appoint a moderator', 'Anyone — they do not need to be in the room', 'data-m="addmod"')}
      ${(i.mods || []).length ? row('↩️', 'Remove a moderator', (i.mods || []).map((b) => '@' + esc(b.username)).join(', '), 'data-m="rmmod"') : ''}
    </div>` : ''}
    <div class="rm-card">
      ${row('👢', 'Kick someone', '', 'data-m="kick"')}
      ${row('🚫', 'Ban someone', '', 'data-m="ban"', '', 'danger')}
      ${banned.length ? row('↩️', 'Unban', banned.map((b) => '@' + esc(b.username)).join(', '), 'data-m="unban"') : ''}
    </div>
    <div class="rm-card">
      ${row('✏️', 'Edit description', '', 'data-m="desc"')}
      ${row('🎖️', 'Minimum level to join', i.minLevel ? `Level ${i.minLevel}` : 'Anyone can join', 'data-m="lvl"')}
    </div>`, (bg, close) => {
    $$('[data-m]', bg).forEach((b) => (b.onclick = async () => {
      const a = b.dataset.m; close();
      if (a === 'lock') send(locked ? '/unlock' : '/lock');
      else if (a === 'silence') {
        if (silenced) return send('/unsilence');
        const m = await ask('Silence for how many minutes?', { initial: '5', number: true });
        if (m) send(`/silence ${parseInt(m, 10) || 5}`);
      } else if (a === 'ann') {
        const t = await ask('Announcement', { initial: i.announcement || '', hint: 'Leave empty to clear' });
        if (t !== null) send(`/announcement ${t || 'off'}`);
      } else if (a === 'addmod') {
        const u = await ask('Username to make moderator', { hint: 'e.g. john123' });
        if (u) send(`/promote @${u.replace(/^@/, '')}`);
      } else if (a === 'rmmod') {
        const u = await new Promise((res) => modal('Remove which moderator?', `<div class="rm-people">${(i.mods || []).map((x) => `<button class="rm-row" data-u="${esc(x.username)}"><span class="rm-tx"><b>@${esc(x.username)}</b></span></button>`).join('')}</div><div class="lg-ctl" style="margin-top:10px"><button class="btn-ghost" data-close>Cancel</button></div>`, (m2) => {
          $$('[data-u]', m2).forEach((x) => (x.onclick = () => { m2.remove(); res(x.dataset.u); }));
          $$('[data-close]', m2).forEach((x) => (x.onclick = () => { m2.remove(); res(null); }));
        }));
        if (u) send(`/demote @${u}`);
      } else if (a === 'kick') { const u = await pickUser(view, 'Kick who?'); if (u) send(`/kick @${u}`); }
      else if (a === 'ban') { const u = await pickUser(view, 'Ban who?'); if (u) send(`/ban @${u}`); }
      else if (a === 'unban') {
        const u = await new Promise((res) => modal('Unban who?', `<div class="rm-people">${banned.map((x) => `<button class="rm-row" data-u="${esc(x.username)}"><span class="rm-tx"><b>@${esc(x.username)}</b></span></button>`).join('')}</div><div class="lg-ctl" style="margin-top:10px"><button class="btn-ghost" data-close>Cancel</button></div>`, (m2) => {
          $$('[data-u]', m2).forEach((x) => (x.onclick = () => { m2.remove(); res(x.dataset.u); }));
          $$('[data-close]', m2).forEach((x) => (x.onclick = () => { m2.remove(); res(null); }));
        }));
        if (u) send(`/unban @${u}`);
      } else if (a === 'desc') { const t = await ask('Room description', { initial: i.description || '' }); if (t !== null) send(`/topic ${t}`); }
      else if (a === 'lvl') { const t = await ask('Minimum level (0 = anyone)', { initial: String(i.minLevel || 0), number: true }); if (t !== null && t !== '') send(`/minlevel ${parseInt(t, 10) || 0}`); }
    }));
  });
}

async function appearance(view) {
  await loadChatTheme();
  const draw = () => `
    <h3 class="rm-h">Chat Appearance</h3>
    <div class="rm-lab">CHAT STYLE</div>
    <div class="rm-two">
      ${[['normal', 'Normal', 'Plain inline text', '☰'], ['bubbles', 'Bubbles', 'Messenger-style', '💬']].map(([k, t, s, ic]) => `<button class="rm-style ${prefs.style === k ? 'on' : ''}" data-st="${k}"><span>${ic}</span><span><b>${t}</b><small>${s}</small></span></button>`).join('')}
    </div>
    <div class="rm-lab">THEME</div>
    <div class="ct-row">${THEMES.map(([k, t]) => `<button class="ct-sw ${chatTheme() === k ? 'on' : ''}" data-theme="${k}">${t}</button>`).join('')}</div>
    <div class="rm-lab">BACKGROUND</div><p class="rm-note">The message bar adapts to match your background.</p>
    <div class="rm-bgs">${Object.entries(BACKGROUNDS).map(([k, [n, c]]) => `<button class="rm-bg-sw ${prefs.bg === k ? 'on' : ''}" data-bg="${k}"><i style="background:${c}"></i><small>${n}</small></button>`).join('')}</div>
    ${view.room.isDm ? '' : `    <div class="rm-lab">ROOM OPTIONS</div>
    <b class="rm-opt">Game display</b>
    <div class="rm-seg"><button class="\${prefs.game === 'full' ? 'on' : ''}" data-gd="full">Full panel</button><button class="\${prefs.game === 'text' ? 'on' : ''}" data-gd="text">Text only</button></div>
    <p class="rm-note">Keep the interactive game interface above the message box.</p>
    <div class="rm-tog"><span><b class="rm-opt">Hide game messages</b><small class="rm-note">Game-bot lines leave the chat — the game panel still shows everything. Applies to every game.</small></span><button class="rm-sw \${prefs.hideGame ? 'on' : ''}" data-hg><i></i></button></div>
    <b class="rm-opt">Game feedback</b><p class="rm-note">Your-turn ding, card snap, win fanfare and vibration.</p>
    <div class="rm-seg three">\${[['sound', 'Sound'], ['vibrate', 'Vibrate'], ['off', 'Off']].map(([k, t]) => \`<button class="\${prefs.feedback === k ? 'on' : ''}" data-fb="\${k}">\${t}</button>\`).join('')}</div>`}`;
  sheet(`<div class="rm-pad" data-ap>${draw()}</div>`, (bg) => {
    const host = $('[data-ap]', bg);
    const bind = () => {
      $$('[data-st]', host).forEach((b) => (b.onclick = () => { set('mig33_chat_style', b.dataset.st); applyAll(); host.innerHTML = draw(); bind(); }));
      // a theme and a plain background cover the same space, so picking one clears the other
      $$('[data-theme]', host).forEach((b) => (b.onclick = async () => {
        try { await saveChatTheme(b.dataset.theme); if (b.dataset.theme) { set('mig33_chat_bg', 'classic'); applyAll(); } host.innerHTML = draw(); bind(); } catch (e) { toast(e.message, 'err'); }
      }));
      $$('[data-bg]', host).forEach((b) => (b.onclick = async () => {
        set('mig33_chat_bg', b.dataset.bg); applyAll();
        if (chatTheme()) await saveChatTheme('').catch((e) => toast(e.message, 'err'));
        host.innerHTML = draw(); bind();
      }));
      $$('[data-gd]', host).forEach((b) => (b.onclick = () => { set('mig33_chat_game', b.dataset.gd); applyAll(); host.innerHTML = draw(); bind(); }));
      const hg = $('[data-hg]', host); if (hg) hg.onclick = () => { set('mig33_ga_chat_msgs', prefs.hideGame ? '1' : '0'); view.refreshGamePrefs?.(); host.innerHTML = draw(); bind(); };
      $$('[data-fb]', host).forEach((b) => (b.onclick = () => {
        const k = b.dataset.fb;
        set('mig33_ga_sounds', k === 'sound' ? '1' : '0'); set('mig33_vibrate', k === 'off' ? '0' : '1');
        host.innerHTML = draw(); bind();
      }));
    };
    bind();
  });
}

// ── Direct-message menu (⋮ inside a private chat): person-focused, no room tools.
async function openDmMenu(view, { onExit, onGift }) {
  const room = view.room;
  const peerId = room.peerId;
  const peer = String(room.name || room.title || '').replace(/^@/, '');
  let prof = {};
  try { if (peerId) prof = await api.get(`/users/${peerId}`); } catch { /* menu still opens */ }
  let blocked = !!prof.isBlocked;
  const isFriend = prof.friendship?.status === 'accepted' || prof.isFriend;
  const draw = () => `
    <div class="rm-pad"><h3>✉️ @${esc(peer)}</h3><p class="muted">${esc(prof.user?.statusMessage || prof.user?.bio || 'Private chat')}</p></div>
    <div class="rm-card">
      ${row('👤', 'View profile', 'Level, badges and details', 'data-a="profile"')}
      ${row('🎁', 'Send a gift', 'They also get a credit bonus', 'data-a="gift"')}
      ${row('💳', 'Send migCredit', '', 'data-a="credit"')}
    </div>
    <div class="rm-card">
      ${row('🎨', 'Chat appearance', 'Chat style and background', 'data-a="look"')}
      ${row('🌐', `Auto-translate: ${prefs.auto ? 'On' : 'Off'}`, 'Messages in other languages show in yours', 'data-a="auto"', sw(prefs.auto))}
      ${row('🔤', `Translate to: ${esc(langLabel())}`, '', 'data-a="lang"')}
    </div>
    <div class="rm-card">
      ${row(blocked ? '✅' : '⛔', blocked ? `Unblock @${esc(peer)}` : `Block @${esc(peer)}`, blocked ? 'They can message you again' : "They won't be able to message you", 'data-a="block"', '', blocked ? '' : 'danger')}
      ${row('✕', 'Close chat', 'Your messages stay saved', 'data-a="exit"')}
    </div>`;
  return sheet(`<div data-body>${draw()}</div>`, (bg, close) => {
    const body = $('[data-body]', bg);
    const rerender = () => { body.innerHTML = draw(); bind(); };
    const bind = () => $$('[data-a]', body).forEach((b) => (b.onclick = async () => {
      const a = b.dataset.a;
      if (a === 'profile') { close(); if (peerId) viewUser(peerId); }
      else if (a === 'gift') { close(); onGift?.(); }
      else if (a === 'credit') { close(); openTransferModal(peer); }
      else if (a === 'look') { close(); appearance(view); }
      else if (a === 'auto') { set('mig33_chat_auto', prefs.auto ? '0' : '1'); rerender(); if (prefs.auto) autoTranslateExisting(view); }
      else if (a === 'lang') { close(); languagePicker(view); }
      else if (a === 'block') {
        try {
          if (blocked) await api.del(`/community/blocks/${peerId}`); else await api.post('/community/blocks', { userId: peerId });
          blocked = !blocked; toast(blocked ? `Blocked @${peer}` : `Unblocked @${peer}`, 'ok'); rerender();
        } catch (e) { toast(e.message, 'err'); }
      } else if (a === 'exit') { close(); onExit?.(); }
    }));
    bind();
  });
}
