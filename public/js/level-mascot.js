// Level mascots: an egg that hatches and a little creature that evolves as you climb from 1 to 1000.
// Shown beside the level in profiles, lists and the sidebar (never inside chatrooms).
const STARTS = [1, 5, 10, 25, 50, 100, 200, 350, 500, 700, 900, 1000];

export const mascotTier = (level) => {
  let t = 0;
  const lv = Math.max(1, Math.min(1000, Number(level) || 1));
  for (let i = 0; i < STARTS.length; i++) if (lv >= STARTS[i]) t = i;
  return t;
};

export const mascotName = (level) =>
  ['Egg', 'Hatching', 'Sunny', 'Ember', 'Ruby', 'Leafy', 'Skyler', 'Violet', 'Blossom', 'Golden', 'Shadow', 'Legend'][mascotTier(level)];

// size = pixel width; the level number sits on a small badge at the top of its head.
export function mascotHtml(level, size = 28) {
  const lv = Math.max(1, Math.min(1000, Number(level) || 1));
  const t = mascotTier(lv);
  const showBadge = t >= 2;
  const fs = Math.max(8, Math.round(size * (lv >= 100 ? 0.2 : 0.26)));
  return `<span class="lm" style="--lm:${size}px" title="Level ${lv} · ${mascotName(lv)}"><img src="/levels/m${t}.png" alt="" loading="lazy"/>${showBadge ? `<b style="font-size:${fs}px">${lv}</b>` : ''}</span>`;
}

// The next form, shown as a silhouette ("?"), and the level it is reached at.
export function nextForm(level) {
  const t = mascotTier(level);
  return t >= STARTS.length - 1 ? null : { level: STARTS[t + 1], img: '/levels/locked.png' };
}
