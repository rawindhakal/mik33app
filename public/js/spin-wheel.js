// Visual prize wheel for the Free Daily Lucky Spin.
const COLORS = ['#f59e0b', '#ef4444', '#22c55e', '#3b82f6', '#a855f7', '#ec4899', '#14b8a6', '#f97316'];

export function wheelHtml(prizes, hitIdx = -1) {
  const n = Math.max(1, prizes.length);
  const seg = 360 / n;
  const stops = prizes.map((_, i) => `${COLORS[i % COLORS.length]} ${i * seg}deg ${(i + 1) * seg}deg`).join(', ');
  const labels = prizes.map((p, i) => `<span class="sw-lbl ${i === hitIdx ? 'hit' : ''}" style="transform:rotate(${(i + 0.5) * seg}deg) translateY(-92px)"><b>${String(p.label).replace(/</g, '&lt;')}</b></span>`).join('');
  const rot = hitIdx >= 0 ? -((hitIdx + 0.5) * seg) : 0;
  return `<div class="sw-wrap"><div class="sw-pointer"></div>
    <div class="sw-wheel" id="sw-wheel" style="background:conic-gradient(${stops});transform:rotate(${rot}deg)">${labels}</div>
    <div class="sw-hub">🎡</div></div>`;
}

// Spin the wheel so prize `idx` lands under the pointer. Resolves when the animation ends.
export function spinTo(root, idx, n) {
  const el = root.querySelector('#sw-wheel');
  const seg = 360 / n;
  const target = 360 * 6 - (idx + 0.5) * seg + (Math.random() - 0.5) * seg * 0.6;
  return new Promise((resolve) => {
    if (!el) return resolve();
    el.style.transition = 'transform 4.2s cubic-bezier(.12,.72,.1,1)';
    requestAnimationFrame(() => { el.style.transform = `rotate(${target}deg)`; });
    setTimeout(resolve, 4400);
  });
}
