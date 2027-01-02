// /u/:username — a profile anyone can open without an account. After a short look the visitor is
// asked to log in. Only what is already public is shown: never location, age, contacts or balance.
import { roleStyles } from './role-styles.js';
import { db } from './db.js';
import { escHtml } from './discover.js';
import { ageFromDob } from './auth.js';
import { ROLE_CATALOG, specialMembers } from './roles.js';
import { roleKey, roleColour } from '../public/js/roles-list.js';


function isPublic(u) {
  if (!u || u.is_bot || u.is_banned) return false;
  const age = ageFromDob(u.dob);
  if (age !== null && age !== undefined && age !== '' && Number(age) < 18) return false; // no public page for minors
  try {
    const row = db.prepare('SELECT privacy_json FROM user_preferences WHERE user_id = ?').get(u.id);
    return JSON.parse(row?.privacy_json || '{}').public_profile !== false;
  } catch { return true; }
}

const shell = (head, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
${head}<link rel="icon" href="/favicon.ico?v=2"><link rel="stylesheet" href="/css/public-profile.css"></head><body>${body}</body></html>`;

export function publicProfilePage(username, origin) {
  const u = db.prepare('SELECT * FROM users WHERE username = ? COLLATE NOCASE').get(String(username || '').slice(0, 40));
  if (!isPublic(u)) {
    return { status: 404, html: shell('<title>Profile not available · mivoo</title><meta name="robots" content="noindex">',
      '<main class="pub"><div class="pub-card"><h1>This profile is not available</h1><a class="pub-btn" href="/">Open mivoo</a></div></main>') };
  }
  const name = u.display_name || u.username;
  const url = `${origin}/u/${encodeURIComponent(u.username)}`;
  const desc = (u.bio || `@${u.username} on mivoo — level ${u.level}.`).replace(/\s+/g, ' ').slice(0, 180);
  let avatar = {};
  try { avatar = JSON.parse(u.avatar || '{}'); } catch {}
  const picture = avatar.type === 'image' && avatar.value ? avatar.value : '';
  const image = picture.startsWith('/') ? `${origin}${picture}` : picture || `${origin}/icons/logo.png`;

  const tier = specialMembers()[u.id] === 'founder' ? 'founder' : (u.role !== 'user' ? roleKey(u.role) : specialMembers()[u.id] || '');
  const role = ROLE_CATALOG.find((r) => r[1] === tier && r[1] !== 'new_user');
  const { badge: art, color } = roleStyles()[tier] || {};
  const nameColour = /^#[0-9a-f]{6}$/i.test(color || '') ? color : roleColour(tier || 'user');
  const count = (sql) => db.prepare(sql).get(u.id).c;
  const followers = count('SELECT COUNT(*) c FROM follows WHERE followee_id = ?');
  const following = count('SELECT COUNT(*) c FROM follows WHERE follower_id = ?');
  const posts = db.prepare(`SELECT id, title, detail, images_json, image_url, cover_index FROM buzz_feed
    WHERE actor_id = ? AND kind = 'post' AND audience IN ('public', '') AND COALESCE(hidden, 0) = 0 ORDER BY id DESC LIMIT 12`).all(u.id);

  const cards = posts.map((p) => {
    let images = [];
    try { images = JSON.parse(p.images_json || '[]'); } catch {}
    const cover = images[p.cover_index || 0] || images[0] || p.image_url || '';
    const text = String(p.title || p.detail || '').replace(/\s+/g, ' ').trim().slice(0, 140);
    return `<a class="pub-post" href="/p/${p.id}">${cover ? `<img src="${escHtml(cover)}" alt="" loading="lazy">` : ''}<span>${escHtml(text || 'Photo')}</span></a>`;
  }).join('');

  const head = `<title>${escHtml(name)} (@${escHtml(u.username)}) · mivoo</title><meta name="description" content="${escHtml(desc)}">
<meta property="og:type" content="profile"><meta property="og:site_name" content="mivoo"><meta property="og:title" content="${escHtml(name)} on mivoo">
<meta property="og:description" content="${escHtml(desc)}"><meta property="og:url" content="${escHtml(url)}"><meta property="og:image" content="${escHtml(image)}"><link rel="canonical" href="${escHtml(url)}">`;
  const body = `<main class="pub" data-username="${escHtml(u.username)}">
<header class="pub-top"><a href="/" aria-label="mivoo home"><img src="/icons/logo-dark.png" alt="mivoo"></a><a class="pub-btn small" href="/?u=${encodeURIComponent(u.username)}">Log in</a></header>
<div class="pub-card">
  <div class="pub-avatar" data-avatar="${escHtml(JSON.stringify(avatar))}">${picture ? `<img src="${escHtml(picture)}" alt="">` : escHtml(u.username.slice(0, 2).toUpperCase())}</div>
  <h1${nameColour ? ` style="color:${nameColour}"` : ''}>${escHtml(name)}</h1>
  <p class="pub-handle">@${escHtml(u.username)}</p>
  ${role ? `<p class="pub-role"><img src="${escHtml(art || `/badges/${tier === 'admin' ? 'platform_admin' : tier}.svg`)}" alt=""><b style="background:${color || role[3] || '#475569'}">${escHtml(role[2])}</b></p>` : ''}
  ${u.bio ? `<p class="pub-bio">${escHtml(u.bio)}</p>` : ''}
  <div class="pub-stats"><span><b>${u.level}</b>Level</span><span><b>${followers}</b>Followers</span><span><b>${following}</b>Following</span></div>
</div>
<section class="pub-posts">${cards || '<p class="pub-empty">No public posts yet.</p>'}</section>
</main><script type="module" src="/js/public-profile.js"></script>`;
  return { status: 200, html: shell(head, body) };
}
