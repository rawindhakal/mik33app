// Chat extras: themes, translate, entry & gift effects, sticker maker.
import { api } from './api.js';
import { $, $$, esc, modal } from './ui.js';

// ── Themes
export const THEMES = [['', 'Classic'], ['sunset', 'Sunset'], ['ocean', 'Ocean'], ['forest', 'Forest'], ['neon', 'Neon'], ['rose', 'Rose'], ['midnight', 'Midnight'], ['gold', 'Gold']];
let theme = '';
export const chatTheme = () => theme;
export function applyChatTheme(t) { theme = t || ''; if (t) document.body.dataset.chatTheme = t; else delete document.body.dataset.chatTheme; }
export async function saveChatTheme(t) { await api.put('/extras/theme', { theme: t }); applyChatTheme(t); }
let themeLoaded = false;
export async function loadChatTheme() {
  if (themeLoaded) return;
  themeLoaded = true;
  try { applyChatTheme((await api.get('/extras/theme')).theme); } catch { themeLoaded = false; }
}

// ── Particles
const FX = {
  sparkle: ['✨', '⭐', '💫'], confetti: ['🎉', '🎊', '✨', '🎈'], fire: ['🔥', '🔥', '✨'], snow: ['❄️', '❄️', '⛄'],
  royal: ['👑', '💎', '✨'], galaxy: ['🌌', '⭐', '🪐', '💫'], dragon: ['🐉', '🔥', '⚡'],
};
function burst(host, list, n, { rise = false } = {}) {
  const layer = document.createElement('div');
  layer.className = `fx-layer ${rise ? 'rise' : 'fall'}`;
  for (let i = 0; i < n; i++) {
    const s = document.createElement('span');
    s.textContent = list[i % list.length];
    s.style.left = `${Math.random() * 96}%`;
    s.style.animationDelay = `${Math.random() * 0.9}s`;
    s.style.fontSize = `${16 + Math.random() * 20}px`;
    layer.appendChild(s);
  }
  host.appendChild(layer);
  setTimeout(() => layer.remove(), 3200);
}
export function playEntryFx(view, { fx, name }) {
  const list = FX[fx];
  if (!list || !view?.root?.isConnected) return;
  const host = $('.mx-stage', view.root) || view.root;
  burst(host, list, fx === 'dragon' || fx === 'galaxy' ? 30 : 20, { rise: fx === 'fire' });
  const b = document.createElement('div');
  b.className = `fx-banner fx-${fx}`;
  b.textContent = `${list[0]} ${name} has arrived`;
  host.appendChild(b);
  setTimeout(() => b.remove(), 2600);
}
export function playGiftFx(view, tier) {
  if (!view?.root?.isConnected || tier === 't5') return;
  const host = $('.mx-stage', view.root) || view.root;
  if (tier === 't20') return burst(host, ['🎁', '✨'], 8);
  if (tier === 't60') return burst(host, ['🎁', '💖', '✨', '🎉'], 18);
  burst(host, ['🎁', '💎', '👑', '🎆', '✨', '💖'], 36);
  const f = document.createElement('div');
  f.className = 'fx-flash';
  host.appendChild(f);
  setTimeout(() => f.remove(), 900);
}

// ── Translate one message
export async function translateInto(node, m) {
  const box = node?.querySelector('.msg-text');
  if (!box) return;
  let out = node.querySelector('.msg-tr');
  if (!out) { out = document.createElement('div'); out.className = 'msg-tr'; box.after(out); }
  out.textContent = '🌐 Translating…';
  try {
    const r = await api.post('/extras/translate', { text: m.content, to: localStorage.getItem('mik_tr_to') || 'en' });
    out.textContent = `🌐 ${r.text}`;
  } catch (e) { out.textContent = `🌐 ${e.message}`; }
}

// ── Sticker maker: photo -> 256px rounded sticker with a white outline and optional caption
export function stickerMaker(onDone) {
  const inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = 'image/*';
  inp.onchange = () => {
    const f = inp.files?.[0];
    if (!f) return;
    const img = new Image();
    img.onload = () => {
      modal('🎭 Make a sticker', `<canvas data-cv width="256" height="256" style="width:200px;height:200px;border-radius:12px;background:repeating-conic-gradient(#8884 0 25%,#0000 0 50%) 0 0/16px 16px;display:block;margin:0 auto"></canvas>
        <input class="lg-search" data-cap maxlength="16" placeholder="Caption (optional)" style="margin-top:10px"/>
        <div class="lg-ctl" style="margin-top:10px"><button class="btn-primary" data-save>Save sticker</button></div><div class="lg-msg" data-msg></div>`, (bg, close) => {
        const cv = $('[data-cv]', bg);
        const cx = cv.getContext('2d');
        const draw = () => {
          cx.clearRect(0, 0, 256, 256);
          const s = Math.min(img.width, img.height);
          cx.save();
          cx.beginPath(); cx.roundRect(8, 8, 240, 240, 36); cx.clip();
          cx.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 8, 8, 240, 240);
          cx.restore();
          cx.lineWidth = 8; cx.strokeStyle = '#fff';
          cx.beginPath(); cx.roundRect(8, 8, 240, 240, 36); cx.stroke();
          const t = $('[data-cap]', bg).value.trim();
          if (t) {
            cx.font = '900 34px system-ui, sans-serif'; cx.textAlign = 'center'; cx.lineJoin = 'round';
            cx.lineWidth = 8; cx.strokeStyle = '#000'; cx.fillStyle = '#fff';
            cx.strokeText(t, 128, 222); cx.fillText(t, 128, 222);
          }
        };
        draw();
        $('[data-cap]', bg).oninput = draw;
        $('[data-save]', bg).onclick = async () => {
          try {
            const r = await api.post('/extras/stickers', { image: cv.toDataURL('image/webp', 0.9) });
            close();
            onDone?.(r);
          } catch (e) { const m = $('[data-msg]', bg); m.className = 'lg-msg bad'; m.textContent = e.message; }
        };
      });
    };
    img.src = URL.createObjectURL(f);
  };
  inp.click();
}
