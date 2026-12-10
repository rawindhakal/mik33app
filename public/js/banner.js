// Top-of-screen DM notice. Never switches tabs on its own — the user decides.
import { el, esc } from './ui.js';
import { fx } from './fx.js';

let node = null;
let timer = null;

export function dmBanner({ from, text, onOpen }) {
  node?.remove();
  clearTimeout(timer);
  const initial = String(from || '?').slice(0, 1).toUpperCase();
  node = el(`<div class="nx-banner" role="status">
    <button class="nx-banner-main">
      <span class="nx-banner-ava">${esc(initial)}</span>
      <span class="nx-banner-txt"><b>@${esc(from)}</b><span>${esc(text || 'Photo')}</span></span>
      <span class="nx-banner-cta">Reply</span>
    </button>
    <button class="nx-banner-x" aria-label="Dismiss">✕</button>
  </div>`);
  const current = node;
  current.querySelector('.nx-banner-main').onclick = () => { current.remove(); onOpen?.(); };
  current.querySelector('.nx-banner-x').onclick = () => current.remove();
  document.body.appendChild(current);
  fx('notify');
  timer = setTimeout(() => current.remove(), 6000);
}
