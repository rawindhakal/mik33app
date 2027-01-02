// The parts of a profile shared by the "Me" tab and other people's profile popup.
import { esc, avatarHtml, giftIconHtml, nameClass } from './ui.js';
import { countryLabel } from './countries.js';

const GENDER = { male: '♂ Male', female: '♀ Female', other: 'Other' };
const GAME = { lowcard: '🃏 LowCard', dice: '🎲 Dice', teenpatti: '♠ Teen Patti', cricket: '🏏 Cricket', gamearena: '🕹 Game Arena', royalebattle: '⚔ Royale Battle', baccarat: '🎴 Baccarat' };

export const compact = (n) => Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n || 0);

/** A cover gradient that is always the same for the same person. */
export function coverStyle(username) {
  const hue = [...String(username || '')].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  return `background:linear-gradient(135deg,hsl(${hue} 72% 46%),hsl(${(hue + 55) % 360} 78% 58%) 55%,hsl(${(hue + 110) % 360} 80% 52%))`;
}

function since(createdAt) {
  const date = new Date(`${String(createdAt || '').replace(' ', 'T')}Z`);
  if (Number.isNaN(date.getTime())) return null;
  const days = Math.max(1, Math.floor((Date.now() - date.getTime()) / 86400000));
  return { label: date.toLocaleDateString('en', { month: 'short', year: 'numeric' }), days };
}

export function chips(u) {
  const joined = since(u.createdAt);
  return [
    u.age != null ? `🎂 ${u.age} yrs` : null,
    GENDER[u.gender] || null,
    u.country ? esc(countryLabel(u.country)) : null,
    u.locationName ? `📍 ${esc(u.locationName)}` : null,
    joined ? `🗓 Since ${joined.label}` : null,
  ].filter(Boolean).map((c) => `<span>${c}</span>`).join('');
}

import { mascotHtml } from './level-mascot.js';

export function levelBar(u) {
  const p = u.progress || { level: u.level, percent: 0, intoLevel: 0, neededForNext: 0 };
  const toGo = Math.max(0, (p.neededForNext || 0) - (p.intoLevel || 0));
  return `<div class="pf-level">${mascotHtml(p.level, 40)}<b>Level ${p.level}</b><i><em style="width:${Math.max(3, p.percent || 0)}%"></em></i><small>${toGo.toLocaleString('en-US')} XP to go</small></div>`;
}

const tile = (value, label, attr = '') => `<${attr ? 'button type="button"' : 'div'} class="pf-tile" ${attr}><b>${value}</b><span>${label}</span></${attr ? 'button' : 'div'}>`;
const card = (title, body, side = '') => `<section class="pf-card"><h4>${title}<small>${side}</small></h4>${body}</section>`;

/** Everything below the header: numbers, game record, badges, gifts and mutual friends. */
/** Placeholder for the person's posts; filled by loadProfilePosts(). */
export const postsSection = (own) => `<section class="pf-card pf-posts"><div class="pf-social" data-social></div><h4>${own ? 'My posts' : 'Posts'}<small data-pcount></small></h4><div data-posts><p class="pf-empty">Loading posts…</p></div></section>`;

export function profileSections(data, { own = false, posts = true } = {}) {
  const u = data.user;
  const s = data.stats;
  if (!s) return '';
  const joined = since(u.createdAt);
  const rate = s.games.played ? Math.round((s.games.wins / s.games.played) * 100) : 0;
  const tiles = [
    tile(compact(s.friends), 'Friends', own ? 'data-go="home"' : ''),
    own ? tile(compact(u.footprints), 'Visitors', 'data-go="visitors"') : tile(compact(s.mutualCount), 'Mutual'),
    tile(compact(u.giftsReceived), 'Gifts got'),
    tile(compact(s.giftsSent), 'Gifts sent'),
    tile(`#${compact(s.rank)}`, 'Level rank'),
    tile(compact(s.messages), 'Messages'),
    tile(compact(s.posts), 'Buzz posts'),
    tile(`🔥 ${u.loginStreak || 0}`, 'Day streak'),
  ].join('');

  const games = s.games.played
    ? `<div class="pf-win"><div class="pf-ring" style="--rate:${rate}"><b>${rate}%</b><span>win rate</span></div>
         <div class="pf-games">${s.games.list.map((g) => `<div><span>${GAME[g.game] || esc(g.game)}</span><small>${compact(g.wins)} won of ${compact(g.games)}</small></div>`).join('')}</div></div>`
    : '<p class="pf-empty">No games played yet.</p>';

  const badges = data.achievements?.length
    ? `<div class="pf-badges">${data.achievements.map((a) => `<div title="${esc(a.name)}"><i>${a.icon}</i><span>${esc(a.name)}</span></div>`).join('')}</div>`
    : '<p class="pf-empty">No badges yet.</p>';

  const gifts = data.gifts?.length
    ? `<div class="pf-gifts">${data.gifts.map((g) => `<div title="${esc(g.name)}">${giftIconHtml(g.icon, 30)}<span>×${g.c}</span></div>`).join('')}</div>`
      + (s.topFan ? `<p class="pf-fan">👑 Top supporter: <b class="${nameClass(s.topFan)}">@${esc(s.topFan.username)}</b> · ${s.topFan.count} gift${s.topFan.count > 1 ? 's' : ''}</p>` : '')
    : '<p class="pf-empty">No gifts yet.</p>';

  const mutual = !own && s.mutual.length
    ? card('Mutual friends', `<div class="pf-people">${s.mutual.map((m) => `<button type="button" data-person="${m.id}">${avatarHtml(m.avatar, m.username, 'md', m.activeFrame)}<span>${esc(m.username)}</span></button>`).join('')}</div>`, `${s.mutualCount}`)
    : '';

  return `
    <div class="pf-tiles">${tiles}</div>
    ${posts ? postsSection(own) : ''}
    ${card('Game record', games, s.games.played ? `${compact(s.games.played)} played` : '')}
    ${card('Badges', badges, data.achievements?.length ? `${data.achievements.length}` : '')}
    ${card('Gift showcase', gifts)}
    ${mutual}
    ${joined ? `<p class="pf-foot">On mivoo for ${joined.days.toLocaleString('en-US')} day${joined.days > 1 ? 's' : ''} · ${compact(u.xp)} XP</p>` : ''}`;
}
