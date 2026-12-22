// First-launch welcome: three looks at the app, then the location and analytics choices.
import { setAnalytics } from './api.js';

const KEY = 'mig33_onboarding_v2';

const SLIDES = [
  {
    tone: 'violet', title: 'Meet your mig33 buddy',
    text: 'It hatches today and grows with you every time you chat, post and play.',
    art: `<div class="ob-egg"><img src="/levels/m0.png" alt=""/><img src="/levels/m1.png" alt=""/><img src="/levels/m2.png" alt=""/></div>
      <span class="ob-chip c1">💬</span><span class="ob-chip c2">🎁</span><span class="ob-chip c3">⭐</span><span class="ob-chip c4">🎮</span>`,
  },
  {
    tone: 'rose', title: 'Share your moments',
    text: 'Post photos and thoughts, check in at places, double tap to like and follow back your people.',
    art: `<div class="ob-note n1">Momo in Birtamode 🥟<small>❤️ 128</small></div>
      <div class="ob-note n2">Pokhara trip ⛰️<small>❤️ 86</small></div>
      <div class="ob-follow">＋ Follow back</div><div class="ob-heart">❤️</div>`,
  },
  {
    tone: 'sky', title: 'Chat, play, level up',
    text: 'Live rooms, private messages, gifts and games. Stay as long as you like.',
    art: `<div class="ob-bubble b1">Lobby 🏠 · anyone for LowCard?</div><div class="ob-bubble b2">Me! Deal me in 🃏</div>
      <div class="ob-bubble b3">🎁 sent a Big Hug</div>
      <div class="ob-family"><img src="/levels/m3.png" alt=""/><img src="/levels/m7.png" alt=""/><img src="/levels/m11.png" alt=""/></div>`,
  },
  {
    tone: 'teal', title: 'Turn on location', ask: 'location',
    text: 'See people and places around you.',
    art: '<div class="ob-radar"><i></i><i></i><i></i><span>📍</span></div>',
    points: [['🧭', 'BuzzBeam and Nearby find people around you'], ['🏪', 'Check in at real shops and places'], ['🔒', 'Your exact spot is never shown to others']],
    yes: 'Allow location', no: 'Not now',
  },
  {
    tone: 'amber', title: 'Help us improve mig33?', ask: 'analytics',
    text: 'Share a little about how the app runs for you. It is your choice.',
    art: '<div class="ob-bars"><i></i><i></i><i></i><i></i><span>📈</span></div>',
    points: [['📱', 'Screen size, language, time zone, how you found us and approximate city'], ['🚫', 'Never your messages, contacts or passwords'], ['🛡️', 'Sign-in security records are kept either way']],
    yes: 'Allow analytics', no: 'No thanks',
  },
];

const askLocation = () => new Promise((done) => {
  if (!navigator.geolocation) return done(false);
  navigator.geolocation.getCurrentPosition(() => done(true), () => done(false), { timeout: 15000, maximumAge: 600000 });
});

/** Resolves when the person has been through the welcome (at once on later launches). */
export function showOnboarding() {
  if (localStorage.getItem(KEY) || new URLSearchParams(location.search).has('embed')) return Promise.resolve();
  return new Promise((resolve) => {
    const box = document.createElement('div');
    box.className = 'ob';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-label', 'Welcome to mig33');
    document.body.appendChild(box);
    let at = 0;

    const finish = () => { localStorage.setItem(KEY, '1'); box.classList.add('out'); setTimeout(() => box.remove(), 300); resolve(); };
    const go = (i) => { if (i >= SLIDES.length) return finish(); at = i; paint(); };
    const paint = () => {
      const s = SLIDES[at];
      box.dataset.tone = s.tone;
      box.innerHTML = `
        <div class="ob-card">
          <div class="ob-top">
            <div class="ob-progress" aria-label="Step ${at + 1} of ${SLIDES.length}">${SLIDES.map((_, i) => `<i class="${i <= at ? 'on' : ''}"></i>`).join('')}</div>
            ${s.ask ? '' : '<button type="button" class="ob-skip" data-skip>Skip</button>'}
          </div>
          <div class="ob-art" aria-hidden="true">${s.art}</div>
          <div class="ob-copy">
            <h1>${s.title}</h1>
            <p>${s.text}</p>
            ${s.points ? `<ul>${s.points.map(([i, t]) => `<li><span aria-hidden="true">${i}</span>${t}</li>`).join('')}</ul>` : ''}
          </div>
          <div class="ob-actions">
            <button type="button" class="ob-main" data-yes>${s.yes || 'Continue'}</button>
            ${s.no ? `<button type="button" class="ob-no" data-no>${s.no}</button>` : ''}
          </div>
        </div>`;
      const yes = box.querySelector('[data-yes]');
      yes.onclick = async () => {
        if (s.ask === 'location') { yes.disabled = true; yes.textContent = 'Waiting for your browser…'; await askLocation(); }
        if (s.ask === 'analytics') setAnalytics(true);
        go(at + 1);
      };
      box.querySelector('[data-no]')?.addEventListener('click', () => { if (s.ask === 'analytics') setAnalytics(false); go(at + 1); });
      // Skipping the tour still lands on the two choices.
      box.querySelector('[data-skip]')?.addEventListener('click', () => go(SLIDES.findIndex((x) => x.ask)));
      yes.focus({ preventScroll: true });
    };
    paint();
  });
}
