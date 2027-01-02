// The public profile page: someone signed in goes straight to the profile in the app;
// a visitor can look around for ten seconds and is then asked to log in.
import { avatarHtml } from './ui.js';

const page = document.querySelector('.pub');
const username = page.dataset.username;
const into = (extra = '') => `/?u=${encodeURIComponent(username)}${extra}`;

if (localStorage.getItem('mig33_token') || sessionStorage.getItem('mig33_token')) {
  location.replace(into());
} else {
  const box = page.querySelector('[data-avatar]');
  try { box.outerHTML = avatarHtml(JSON.parse(box.dataset.avatar), username, 'pub-avatar'); } catch { /* the initials stay */ }
  setTimeout(() => {
    const wall = document.createElement('div');
    wall.className = 'pub-wall';
    wall.setAttribute('role', 'dialog');
    wall.setAttribute('aria-modal', 'true');
    wall.setAttribute('aria-label', 'Log in to continue');
    wall.innerHTML = `<div><h2>Join mivoo to see more</h2><p></p>
      <a class="pub-btn" href="${into()}">Log in</a><a class="pub-btn ghost" href="${into('&register=1')}">Create account</a></div>`;
    wall.querySelector('p').textContent = `Log in to follow @${username}, chat and see everything they share.`;
    document.body.appendChild(wall);
    page.inert = true;
    wall.querySelector('a').focus();
  }, 10000);
}
