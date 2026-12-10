// Sounds and vibration. The WAV files come from scripts/gen-sounds.py.
const BUZZ = {
  bet: 12, card: 10, start: 12, turn: [20, 60, 20], tick: 8,
  win: [30, 60, 30, 60, 90], lose: 30, message: 18, notify: [40, 60, 40],
  dice: [15, 40, 15, 40, 20], bat: 25, six: [40, 50, 80], out: [60, 60, 60],
  jackpot: [60, 60, 60, 60, 60, 80, 200], royal: [80, 80, 80, 80, 250],
};
// Bidding is felt, not heard.
const SILENT = new Set(['bet']);
const PREF = { game: 'mig33_ga_sounds', notify: 'mig33_notify_sound', vibrate: 'mig33_vibrate' };

export function fxEnabled(key) {
  try { return localStorage.getItem(PREF[key]) !== '0'; } catch { return true; }
}
export function setFxEnabled(key, on) {
  try { localStorage.setItem(PREF[key], on ? '1' : '0'); } catch {}
}

const players = {};
const lastPlayed = {};

function player(name) {
  if (!players[name]) {
    players[name] = new Audio(`/sounds/mig_${name}.wav`);
    players[name].preload = 'auto';
  }
  return players[name];
}

export function fx(name) {
  const now = Date.now();
  if (now - (lastPlayed[name] || 0) < 400) return; // one event can arrive twice
  lastPlayed[name] = now;
  const kind = name === 'notify' || name === 'message' ? 'notify' : 'game';
  if (!SILENT.has(name) && fxEnabled(kind)) {
    const audio = player(name);
    audio.currentTime = 0;
    audio.play().catch(() => {}); // browsers block sound until the first tap
  }
  if (fxEnabled('vibrate') && navigator.userActivation?.hasBeenActive !== false) {
    navigator.vibrate?.(BUZZ[name] || 20);
  }
}

// A game bot announcing that this person won.
export function isMyWin(text, username) {
  if (!text || !username) return false;
  const name = username.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`\\*${name}\\*[^\\n]*\\bwins\\b`).test(text);
}
