// Story decorations: effects, frames and stickers. The Android app draws the same set
// (mobile_app/lib/screens/story_art.dart). Everything is drawn on a W x H canvas, so the
// preview and the shared picture are identical.

export const EFFECTS = ['None', 'Snow', 'Confetti', 'Sparkle', 'Hearts', 'Lights', 'Fireworks'];
export const FRAMES = ['None', 'Xmas lights', 'Snowy', 'New Year 2027', 'Polaroid'];
export const EMOJI = ['🎄', '🎅', '🤶', '⛄', '❄️', '🎁', '🔔', '🦌', '🕯️', '🍪', '🎆', '🎇', '🥂', '🍾', '🎉', '✨', '🌟', '❤️', '🔥', '😂', '😍', '🥳', '😎', '🙏'];
export const LABELS = [
  ['Merry Christmas 🎄', '#b91c1c', '#fff'],
  ['Happy New Year 2027 🎆', '#111827', '#fbbf24'],
  ['Cheers to 2027 🥂', '#7c3aed', '#fff'],
  ['Let it snow ❄️', '#e0f2fe', '#075985'],
  ['Santa vibes 🎅', '#dc2626', '#fff'],
  ['Jingle all the way 🔔', '#166534', '#fef9c3'],
  ['नयाँ वर्षको शुभकामना 🎊', '#ff2e63', '#fff'],
  ['Bye bye 2026 👋', '#fff', '#111827'],
];
export const COLORS = ['#ffffff', '#111827', '#ff2e63', '#f59e0b', '#22c55e', '#38bdf8', '#8b5cf6', '#fde047'];
export const BACKGROUNDS = [['#ff2e63', '#8b5cf6'], ['#0f766e', '#0b1220'], ['#b91c1c', '#14532d'], ['#1e3a8a', '#7dd3fc'], ['#f59e0b', '#ff2e63'], ['#111827', '#374151']];

const rnd = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
const PARTY = ['#ff2e63', '#fbbf24', '#22c55e', '#38bdf8', '#a78bfa', '#ffffff'];

function glyph(ctx, char, x, y, size) {
  ctx.font = `${size}px serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(char, x, y);
}

export function drawEffect(ctx, name, W, H, t) {
  const u = W / 100;
  ctx.save();
  const fall = (i, speed) => ((rnd(i, 2) + t * speed * (0.6 + rnd(i, 3))) % 1) * (H + 10 * u) - 5 * u;
  if (name === 'Snow') {
    ctx.fillStyle = 'rgba(255,255,255,.88)';
    for (let i = 0; i < 90; i++) {
      ctx.beginPath();
      ctx.arc(rnd(i, 1) * W + Math.sin(t * 1.5 + i) * 2 * u, fall(i, 0.08), (0.35 + rnd(i, 4) * 0.9) * u, 0, 7);
      ctx.fill();
    }
  } else if (name === 'Confetti') {
    for (let i = 0; i < 80; i++) {
      ctx.save();
      ctx.translate(rnd(i, 1) * W, fall(i, 0.14));
      ctx.rotate(t * 3 + i);
      ctx.fillStyle = PARTY[i % PARTY.length];
      ctx.fillRect(-u, -0.45 * u, 2 * u, 0.9 * u);
      ctx.restore();
    }
  } else if (name === 'Sparkle') {
    for (let i = 0; i < 26; i++) {
      ctx.globalAlpha = 0.35 + 0.65 * Math.abs(Math.sin(t * 2 + i * 1.7));
      glyph(ctx, '✨', rnd(i, 1) * W, rnd(i, 2) * H, (3 + rnd(i, 3) * 5) * u);
    }
  } else if (name === 'Hearts') {
    for (let i = 0; i < 24; i++) glyph(ctx, '❤️', rnd(i, 1) * W, H - fall(i, 0.07), (3 + rnd(i, 3) * 5) * u);
  } else if (name === 'Lights') {
    for (let i = 0; i < 34; i++) {
      const x = rnd(i, 1) * W, y = rnd(i, 2) * H, r = (4 + rnd(i, 3) * 9) * u;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `${PARTY[i % 5]}aa`);
      g.addColorStop(1, `${PARTY[i % 5]}00`);
      ctx.globalAlpha = 0.4 + 0.5 * Math.abs(Math.sin(t + i));
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
  } else if (name === 'Fireworks') {
    ctx.lineWidth = 0.6 * u;
    ctx.lineCap = 'round';
    for (let b = 0; b < 5; b++) {
      const life = (t * 0.45 + b * 0.21) % 1;
      const x = (0.15 + rnd(b, 1) * 0.7) * W, y = (0.08 + rnd(b, 2) * 0.4) * H, r = (6 + 16 * life) * u;
      ctx.globalAlpha = 1 - life * 0.75;
      ctx.strokeStyle = PARTY[b % 5];
      for (let k = 0; k < 18; k++) {
        const a = (k / 18) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(x + Math.cos(a) * r * 0.6, y + Math.sin(a) * r * 0.6);
        ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}

export function drawFrame(ctx, name, W, H) {
  const u = W / 100;
  ctx.save();
  if (name === 'Xmas lights') {
    ctx.strokeStyle = '#14532d';
    ctx.lineWidth = 1.2 * u;
    ctx.strokeRect(3 * u, 3 * u, W - 6 * u, H - 6 * u);
    const spots = [];
    for (let x = 6; x <= 94; x += 8) spots.push([x * u, 3 * u], [x * u, H - 3 * u]);
    for (let y = 12 * u; y < H - 8 * u; y += 9 * u) spots.push([3 * u, y], [W - 3 * u, y]);
    spots.forEach(([x, y], i) => {
      ctx.fillStyle = PARTY[i % 5];
      ctx.shadowColor = PARTY[i % 5];
      ctx.shadowBlur = 3 * u;
      ctx.beginPath();
      ctx.arc(x, y, 1.8 * u, 0, 7);
      ctx.fill();
    });
  } else if (name === 'Snowy') {
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    for (let x = 0; x <= 100; x += 7) {
      ctx.moveTo(x * u, 0);
      ctx.arc(x * u, 0, (4 + rnd(x, 1) * 4) * u, 0, 7);
      ctx.moveTo(x * u, H);
      ctx.arc(x * u, H, (7 + rnd(x, 2) * 5) * u, 0, 7);
    }
    ctx.fill();
    glyph(ctx, '⛄', 12 * u, H - 15 * u, 16 * u);
    glyph(ctx, '🎄', 88 * u, H - 16 * u, 18 * u);
  } else if (name === 'New Year 2027') {
    const g = ctx.createLinearGradient(0, H - 46 * u, 0, H);
    g.addColorStop(0, 'rgba(10,10,30,0)');
    g.addColorStop(1, 'rgba(10,10,30,.88)');
    ctx.fillStyle = g;
    ctx.fillRect(0, H - 46 * u, W, 46 * u);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.font = `700 ${6 * u}px sans-serif`;
    ctx.fillText('HAPPY NEW YEAR', W / 2, H - 25 * u);
    ctx.fillStyle = '#fbbf24';
    ctx.font = `900 ${18 * u}px sans-serif`;
    ctx.fillText('2027', W / 2, H - 8 * u);
    glyph(ctx, '🎆', 14 * u, H - 14 * u, 11 * u);
    glyph(ctx, '🥂', 86 * u, H - 14 * u, 11 * u);
  } else if (name === 'Polaroid') {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, W, 5 * u);
    ctx.fillRect(0, 0, 5 * u, H);
    ctx.fillRect(W - 5 * u, 0, 5 * u, H);
    ctx.fillRect(0, H - 24 * u, W, 24 * u);
    ctx.fillStyle = '#111827';
    ctx.textAlign = 'center';
    ctx.font = `italic 700 ${5.5 * u}px cursive`;
    ctx.fillText('mig33 moments', W / 2, H - 10 * u);
  }
  ctx.restore();
}

const words = (text) => String(text).split('\n');

/** Draws one sticker and records its box (in canvas pixels) for dragging. */
export function drawItem(ctx, item, W, H) {
  const u = W / 100;
  ctx.save();
  ctx.translate(item.x * W, item.y * H);
  ctx.rotate(item.rot || 0);
  ctx.scale(item.scale || 1, item.scale || 1);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let w = 0, h = 0;
  if (item.type === 'emoji') {
    w = h = 20 * u;
    glyph(ctx, item.text, 0, 0, 17 * u);
  } else if (item.type === 'card') {
    w = 70 * u; h = 30 * u;
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.roundRect(-w / 2, -h / 2, w, h, 4 * u);
    ctx.fill();
    ctx.fillStyle = '#111827';
    ctx.font = `800 ${4.6 * u}px sans-serif`;
    ctx.fillText(item.text.slice(0, 34), 0, -7 * u);
    ctx.fillStyle = '#e5e7eb';
    ctx.beginPath();
    ctx.roundRect(-30 * u, 0, 60 * u, 10 * u, 5 * u);
    ctx.fill();
    ctx.fillStyle = '#6b7280';
    ctx.font = `700 ${4 * u}px sans-serif`;
    ctx.fillText(item.hint, 0, 5 * u);
  } else {
    const size = (item.type === 'label' ? 5.4 : 7) * u;
    ctx.font = `800 ${size}px "Plus Jakarta Sans", sans-serif`;
    const lines = words(item.text);
    w = Math.max(...lines.map((l) => ctx.measureText(l).width)) + 7 * u;
    h = lines.length * size * 1.35 + 3.5 * u;
    if (item.bg) {
      ctx.fillStyle = item.bg;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, Math.min(h / 2, 5 * u));
      ctx.fill();
    } else {
      ctx.shadowColor = 'rgba(0,0,0,.55)';
      ctx.shadowBlur = 1.6 * u;
    }
    ctx.fillStyle = item.color;
    lines.forEach((l, i) => ctx.fillText(l, 0, (i - (lines.length - 1) / 2) * size * 1.35));
  }
  ctx.restore();
  item.w = w * (item.scale || 1);
  item.h = h * (item.scale || 1);
}

export function drawStrokes(ctx, strokes, W, H) {
  ctx.save();
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const s of strokes) {
    ctx.strokeStyle = s.color;
    ctx.lineWidth = 0.012 * W;
    ctx.beginPath();
    s.points.forEach(([x, y], i) => (i ? ctx.lineTo(x * W, y * H) : ctx.moveTo(x * W, y * H)));
    if (s.points.length === 1) ctx.lineTo(s.points[0][0] * W + 0.1, s.points[0][1] * H);
    ctx.stroke();
  }
  ctx.restore();
}
