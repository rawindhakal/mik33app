// Confetti and a banner for the big moments: a Super Admin arriving, a Double Run or Tirel.
import { el, esc } from './ui.js';

const COLORS = {
  royal: ['#2ff924', '#facc15', '#ffffff', '#16a34a'],
  jackpot: ['#f43f5e', '#facc15', '#38bdf8', '#a855f7', '#22c55e'],
};

export function celebrate(kind, title, subtitle) {
  document.querySelector('.fx-party')?.remove();
  const colors = COLORS[kind] || COLORS.jackpot;
  const confetti = Array.from({ length: 70 }, (_v, i) =>
    `<i style="left:${Math.random() * 100}%;background:${colors[i % colors.length]};--d:${(Math.random() * 0.9).toFixed(2)}s;--t:${(1.8 + Math.random() * 1.4).toFixed(2)}s;--r:${Math.round(Math.random() * 900 - 450)}deg"></i>`).join('');
  const node = el(`<div class="fx-party fx-${kind}" role="status">${confetti}<div class="fx-card"><b>${esc(title)}</b><span>${esc(subtitle)}</span></div></div>`);
  document.body.appendChild(node);
  setTimeout(() => node.remove(), 4100);
}
