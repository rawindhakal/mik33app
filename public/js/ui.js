// Small DOM/UI helpers shared across views.
import { ROLE_LIST, GLOBAL_ROLE_KEYS, roleKey, roleName } from './roles-list.js';
import { renderAvatarSvg } from './avatar-svg.js';

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );
}

export function el(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

export function $(sel, root = document) { return root.querySelector(sel); }
export function $$(sel, root = document) { return [...root.querySelectorAll(sel)]; }

// Classic mivoo cute robot mascot SVG (head/full variants, matching reference screenshots).
export function mikbotSvg(cls = 'mig-mascot-svg') {
  return `<svg viewBox="0 0 84 90" class="${cls}" aria-hidden="true">
    <defs>
      <linearGradient id="mb-head" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#ffffff"/>
        <stop offset="100%" stop-color="#d7e4ec"/>
      </linearGradient>
      <linearGradient id="mb-org" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#ff9b36"/>
        <stop offset="100%" stop-color="#e35f06"/>
      </linearGradient>
    </defs>
    <!-- shadow -->
    <ellipse cx="42" cy="84" rx="22" ry="4" fill="rgba(7,52,77,.24)"/>
    <!-- body -->
    <rect x="24" y="54" width="36" height="24" rx="11" fill="url(#mb-head)" stroke="#688091" stroke-width="2"/>
    <circle cx="42" cy="66" r="6" fill="#23aad7" stroke="#0e688e" stroke-width="1.6"/>
    <!-- arms -->
    <path d="M24 60 C16 62 15 70 21 73" fill="none" stroke="#c8d8e2" stroke-width="6" stroke-linecap="round"/>
    <path d="M60 60 C68 62 69 70 63 73" fill="none" stroke="#c8d8e2" stroke-width="6" stroke-linecap="round"/>
    <!-- feet -->
    <ellipse cx="32" cy="80" rx="7" ry="4.5" fill="#d3e0e8" stroke="#688091" stroke-width="1.8"/>
    <ellipse cx="52" cy="80" rx="7" ry="4.5" fill="#d3e0e8" stroke="#688091" stroke-width="1.8"/>
    <!-- ear muffs -->
    <rect x="10" y="25" width="8" height="16" rx="4" fill="url(#mb-org)" stroke="#b34903" stroke-width="1.5"/>
    <rect x="66" y="25" width="8" height="16" rx="4" fill="url(#mb-org)" stroke="#b34903" stroke-width="1.5"/>
    <!-- head -->
    <rect x="16" y="10" width="52" height="46" rx="22" fill="url(#mb-head)" stroke="#688091" stroke-width="2"/>
    <!-- orange badge on the forehead with the logo m -->
    <circle cx="42" cy="21" r="10.5" fill="url(#mb-org)"/>
    <circle cx="38.6" cy="17" r="1.6" fill="#ffffff"/>
    <circle cx="45.6" cy="16" r="1.6" fill="#ffffff"/>
    <path d="M36.2 26.5V23.4a2.9 3 0 0 1 5.8 0v1.4M42 23.4a2.9 3.6 0 0 1 5.8 0v3.1" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
    <!-- eyes + smile -->
    <circle cx="31" cy="37" r="3.1" fill="#243746"/>
    <circle cx="53" cy="37" r="3.1" fill="#243746"/>
    <circle cx="32" cy="36" r="1" fill="#fff"/>
    <circle cx="54" cy="36" r="1" fill="#fff"/>
    <path d="M36 44 Q42 49 48 44" fill="none" stroke="#243746" stroke-width="2.2" stroke-linecap="round"/>
  </svg>`;
}

// Classic mivoo level egg icon SVG (from Image 2 orange banner).
export function eggSvg() {
  return `<svg viewBox="0 0 22 28" aria-hidden="true">
    <defs>
      <radialGradient id="mig-egg" cx="38%" cy="30%" r="65%">
        <stop offset="0%" stop-color="#ffffff"/>
        <stop offset="65%" stop-color="#fff4d6"/>
        <stop offset="100%" stop-color="#f3d48c"/>
      </radialGradient>
    </defs>
    <path d="M11 1.5C6.5 1.5 2 10.5 2 17.5C2 23 6 26.5 11 26.5C16 26.5 20 23 20 17.5C20 10.5 15.5 1.5 11 1.5Z" fill="url(#mig-egg)" stroke="#d99a32" stroke-width="1.3"/>
  </svg>`;
}

// Render an avatar object {type, value, bg, ...} into HTML, with optional permanent frame.
export function avatarHtml(avatar = {}, name = '?', cls = '', frame = '') {
  const fCls = frame ? ` has-frame frame-${esc(frame)}` : '';
  if (avatar?.type === 'persona' || avatar?.type === 'chibi') {
    return `<div class="avatar ${cls}${fCls}" style="padding:0">${renderAvatarSvg(avatar)}</div>`;
  }
  if (avatar?.type === 'image' && avatar.value) {
    return `<div class="avatar ${cls}${fCls}"><img src="${esc(avatar.value)}" alt=""/></div>`;
  }
  if (avatar?.type === 'mascot') {
    return `<div class="avatar ${cls}${fCls}" style="background:${esc(avatar.bg || '#ffffff')}">${mikbotSvg('')}</div>`;
  }
  if (avatar?.type === 'emoji' && avatar.value) {
    return `<div class="avatar ${cls}${fCls}" style="background:${esc(avatar.bg || '#189bd0')}">${esc(avatar.value)}</div>`;
  }
  const init = (avatar?.value || name || '?').slice(0, 2).toUpperCase();
  return `<div class="avatar ${cls}${fCls}" style="background:${esc(avatar?.bg || '#189bd0')}">${esc(init)}</div>`;
}

export function isGiftImageUrl(icon) {
  const s = String(icon || '').trim();
  return /^\/uploads\/gifts\/[a-zA-Z0-9._-]{4,120}$/.test(s) || /^https?:\/\//i.test(s);
}

export function giftIconHtml(icon, size = 24) {
  const s = String(icon || '🎁').trim();
  if (isGiftImageUrl(s)) {
    return `<img class="gift-img" src="${esc(s)}" alt="gift" style="width:${size}px;height:${size}px;object-fit:contain;vertical-align:middle;border-radius:6px"/>`;
  }
  return `<span style="font-size:${size}px;line-height:1;vertical-align:middle">${esc(s || '🎁')}</span>`;
}

/** Tier class (t5 / t20 / t60 / t200) for a gift price or a gift colour hex. */
export function giftTierClass(priceOrHex) {
  const h = String(priceOrHex || '').replace('#', '').toLowerCase();
  if (h === '111827') return 't5';
  if (h === '16a34a') return 't20';
  if (h === 'ec4899') return 't60';
  if (h === 'dc2626') return 't200';
  const p = Number(priceOrHex) || 0;
  return p <= 5 ? 't5' : p <= 20 ? 't20' : p <= 60 ? 't60' : 't200';
}

export function renderGiftTokensHtml(safeHtml, size = 22) {
  // [gc:RRGGBB|Name] -> coloured gift-name pill (colour follows the gift's price tier)
  const coloured = String(safeHtml || '').replace(/\[gc:([0-9a-fA-F]{6})\|([^\]|]{1,40})\]/g, (_m, hex, name) =>
    `<b class="gift-name">${name}</b>`
  );
  return coloured.replace(/\[gimg:(\/uploads\/gifts\/[a-zA-Z0-9._-]{4,120})\]/g, (_m, url) =>
    `<img class="gift-inline-img" src="${esc(url)}" alt="gift" style="width:${size}px;height:${size}px"/>`
  );
}

// Names and colours come from the one role list. An admin can still recolour any (Badges & Colours).
const ROLES = Object.fromEntries(ROLE_LIST.map(([, key, name, color]) => [key, [color, name]]));
const GLOBAL_ROLES = GLOBAL_ROLE_KEYS.filter((k) => k !== 'user');

// Founder, membership, merchant and new-user badges, by user id (the server lists only those who have one).
let roleMembers = {};
let roleNames = {};
export function setRoleMembers(members, names) { roleMembers = members || {}; roleNames = names || {}; }

// One badge per person: staff role first, then their place in this room, then what they hold.
export function resolveRoleTier(user = {}) {
  if (user.isBot || user.is_bot) return 'bot';
  const role = roleKey(user.role || user.global_role || user.authorRole || 'user');
  const held = roleMembers[user.id ?? user.userId] || roleNames[String(user.username || '').toLowerCase()];
  if (held === 'founder' || held === 'bot') return held;
  if (GLOBAL_ROLES.includes(role)) return role;
  if (GLOBAL_ROLES.includes(held)) return held;
  const rr = user.roomRole || user.room_role;
  if (rr === 'admin') return 'room_owner';
  if (rr === 'mod') return 'room_mod';
  return held || 'user';
}

// The colour class for a username. One role has one colour on every screen, your own name included.
export function roleColorClass(user = {}) {
  const tier = resolveRoleTier(user);
  if (tier === 'super_admin') return 'un-super';
  if (tier === 'platform_admin') return 'un-padmin';
  if (tier === 'moderator') return 'un-mod';
  if (tier === 'room_mod') return 'un-mod un-rmod';
  return `un-${tier}`;
}
/** Classes for a name when only some of { id, username, role } are known. */
export const nameClass = (user) => `uname ${roleColorClass(user)}`;

// Admin-chosen colours and badge pictures per role (Admin panel → Badges & Colours).
let roleStyles = {};
const NAME_CLASS = {
  super_admin: '.un-super', platform_admin: '.un-padmin', staff: '.un-staff',
  moderator: '.un-mod:not(.un-rmod)', room_mod: '.un-rmod', user: '.un-user', bot: '.un-bot',
  ...Object.fromEntries(['founder', 'country_admin', 'country_mod', 'support', 'merchant_manager', 'merchant', 'room_owner', 'game_master', 'ambassador', 'vip_plus', 'vip', 'verified', 'new_user'].map((t) => [t, `.un-${t}`])),
};
const bright = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 150;
};

// Every role has its own emblem; a picture uploaded by an admin replaces it.
export const roleArt = (tier) => roleStyles[tier]?.badge || `/badges/${roleKey(tier)}.svg`;
const badgeInner = (tier) => `<img src="${esc(roleArt(tier))}" alt=""/>`;
const badgeClass = (tier) => `rbadge rb-t-${tier}${roleStyles[tier]?.badge ? ' rb-img' : ''}`;

export function applyRoleStyles(styles) {
  roleStyles = styles || {};
  let css = '';
  for (const tier of Object.keys(NAME_CLASS)) {
    const s = { color: roleStyles[tier]?.color || ROLES[tier]?.[0] || '' };
    if (!/^#[0-9a-f]{6}$/.test(s.color)) continue;
    // The two ids that match nothing outrank every theme rule, so no screen can repaint a name.
    css += `:is(html,#_r#_r) body .uname${NAME_CLASS[tier]}:not(.gift-line .msg-action){color:${s.color}!important;text-shadow:none}`;
    // The emblem keeps its own colours; the admin's colour paints the name and the label beside it.
    css += `html body .rbadge-full.rb-t-${tier}>span{background:${s.color};color:${bright(s.color) ? '#0b1b2b' : '#fff'}}`;
  }
  let tag = document.getElementById('role-styles');
  if (!tag) { tag = document.createElement('style'); tag.id = 'role-styles'; document.head.appendChild(tag); }
  tag.textContent = css;
  // Badges already on screen pick up a new picture straight away.
  document.querySelectorAll('.rbadge[data-tier]').forEach((n) => {
    const tier = n.dataset.tier;
    const full = n.classList.contains('rbadge-full');
    n.className = badgeClass(tier) + (full ? ' rbadge-full' : '');
    n.innerHTML = badgeInner(tier) + (full ? `<span>${roleName(tier)}</span>` : '');
  });
}

// The spec colours apply at once; the admin's own colours arrive with /api/role-styles.
if (typeof document !== 'undefined' && document.head) applyRoleStyles({});

// A role's emblem. Use { full: true } for the larger emblem with its name, on profiles.
export function roleBadge(user = {}, { full = false } = {}) {
  const tier = resolveRoleTier(user);
  if (!ROLES[tier]) return '';
  const name = roleName(tier);
  return `<span class="${badgeClass(tier)}${full ? ' rbadge-full' : ''}" data-tier="${tier}" title="${name}">${badgeInner(tier)}${full ? `<span>${name}</span>` : ''}</span>`;
}

export function timeAgo(iso) {
  if (!iso) return '';
  const raw = String(iso);
  const d = new Date(raw.includes('T') ? raw : raw.replace(' ', 'T') + (raw.endsWith('Z') ? '' : 'Z'));
  if (Number.isNaN(d.getTime())) return '';
  const s = Math.floor((Date.now() - d.getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return d.toLocaleDateString();
}

export function clockTime(iso) {
  if (!iso) return '';
  const raw = String(iso);
  const d = new Date(raw.includes('T') ? raw : raw.replace(' ', 'T') + (raw.endsWith('Z') ? '' : 'Z'));
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function fmtDate(iso) {
  if (!iso) return '';
  const raw = String(iso);
  const d = new Date(raw.includes('T') ? raw : raw.replace(' ', 'T') + (raw.endsWith('Z') ? '' : 'Z'));
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleString([], { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

// A short note that says what just happened ("Reposted", "Report sent"). One at a time.
let toastTimer = null;
export function toast(message, type = '') {
  if (!message) return;
  let box = document.getElementById('toasts');
  if (!box) { box = document.createElement('div'); box.id = 'toasts'; document.body.appendChild(box); }
  box.className = 'toasts';
  box.innerHTML = `<div class="toast ${esc(type)}" role="status">${type === 'ok' ? '<i>✓</i>' : type === 'err' ? '<i>!</i>' : ''}<span>${esc(message)}</span></div>`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.innerHTML = ''; }, type === 'err' ? 4200 : 2400);
}

// Modal --------------------------------------------------------------------
// Supports both modal(title, bodyHtml, { okText, onOk, okClass }) AND modal(title, bodyHtml, (bg, close) => ...)
export function modal(title, bodyHtml, optsOrOnMount) {
  return new Promise((resolve) => {
    const root = $('#modal-root');
    const isCallback = typeof optsOrOnMount === 'function';
    const hasCustomButtons = isCallback || (!optsOrOnMount && String(bodyHtml || '').includes('data-close'));
    const opts = (!isCallback && optsOrOnMount && typeof optsOrOnMount === 'object') ? optsOrOnMount : {};
    const { okText = 'Save', onOk, okClass = 'btn-primary' } = opts;

    const bg = el(`
      <div class="modal-bg">
        <div class="modal">
          <h3>${esc(title)}</h3>
          <div class="modal-content">${bodyHtml}</div>
          ${hasCustomButtons ? '' : `
          <div class="row">
            <button class="btn-ghost" data-cancel style="flex:1">Cancel</button>
            <button class="${okClass}" data-ok style="flex:1">${esc(okText)}</button>
          </div>`}
        </div>
      </div>`);
    root.appendChild(bg);
    const close = (val = null) => { bg.remove(); resolve(val); };

    bg.querySelectorAll('[data-close]').forEach((b) => { b.onclick = () => close(null); });
    const cancelBtn = bg.querySelector('[data-cancel]');
    if (cancelBtn) cancelBtn.onclick = () => close(null);
    bg.addEventListener('click', (e) => { if (e.target === bg) close(null); });

    const okBtn = bg.querySelector('[data-ok]');
    if (okBtn) {
      okBtn.onclick = async () => {
        const result = onOk ? await onOk(bg.querySelector('.modal-content')) : true;
        if (result !== false) close(result);
      };
    }

    if (isCallback) {
      try { optsOrOnMount(bg, close); } catch (e) { console.error(e); }
    }

    const first = bg.querySelector('input, textarea, select');
    if (first) first.focus();
  });
}
