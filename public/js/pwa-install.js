// Invites people on a normal browser tab to install mig33 as an app (home screen / desktop).
// Chrome, Edge, Samsung Internet: the real install prompt. iPhone Safari: a short "Add to Home Screen" guide.
const KEY = 'mig33_pwa_prompt';           // { until: timestamp when we may ask again, done: 1 }
const WAIT_MS = 20_000;                    // let them look around first
const SNOOZE = 7 * 24 * 3600 * 1000;       // "Not now" hides it for a week

const standalone = () =>
  matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches || navigator.standalone === true;
const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } };
const write = (o) => { try { localStorage.setItem(KEY, JSON.stringify({ ...read(), ...o })); } catch {} };

const ua = navigator.userAgent;
const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isIOSSafari = isIOS && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);

let deferred = null;
let shown = false;

function remove() { document.querySelector('.pwa-banner')?.remove(); shown = false; }

function show(mode) {
  if (shown || standalone()) return;
  const st = read();
  if (st.done || (st.until && Date.now() < st.until)) return;
  shown = true;
  const el = document.createElement('div');
  el.className = 'pwa-banner';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Install mig33');
  el.innerHTML = `
    <img class="pwa-ic" src="/icons/icon-192.png" alt="" width="44" height="44" />
    <div class="pwa-tx">
      <b>Get the mig33 app</b>
      <span>${mode === 'ios'
        ? 'Tap <b>Share</b> <span class="pwa-share">⎙</span> then <b>Add to Home Screen</b> for a full-screen, app-like experience.'
        : 'Install it for a full-screen, faster, app-like experience. No store needed.'}</span>
    </div>
    <div class="pwa-act">
      ${mode === 'ios' ? '' : '<button class="pwa-go" type="button">Install</button>'}
      <button class="pwa-no" type="button" aria-label="Not now">${mode === 'ios' ? 'Got it' : 'Not now'}</button>
    </div>`;
  el.querySelector('.pwa-no').onclick = () => { write({ until: Date.now() + SNOOZE }); remove(); };
  const go = el.querySelector('.pwa-go');
  if (go) go.onclick = async () => {
    if (!deferred) return remove();
    const ev = deferred; deferred = null;
    remove();
    try {
      ev.prompt();
      const { outcome } = await ev.userChoice;
      write(outcome === 'accepted' ? { done: 1 } : { until: Date.now() + SNOOZE });
    } catch {}
  };
  document.body.appendChild(el);
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();               // we show our own, nicer prompt
  deferred = e;
  setTimeout(() => show('native'), WAIT_MS);
});
window.addEventListener('appinstalled', () => { write({ done: 1 }); deferred = null; remove(); });

if (isIOSSafari && !standalone()) setTimeout(() => show('ios'), WAIT_MS);
