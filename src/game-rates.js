// Per-game Admin Win-Rate Controls across all 5 mig33 games:
// royalebattle (Game Arena), lowcard, dice, teenpatti, cricket.
// Rate = 50 means pure fair random; >50 favors human players; <50 favors house/bots.
import { getSetting, setSetting } from './db.js';

export const GAME_RATE_KEYS = ['royalebattle', 'lowcard', 'dice', 'teenpatti', 'cricket'];
const DEFAULT_RATES = {
  royalebattle: 50,
  lowcard: 50,
  dice: 50,
  teenpatti: 50,
  cricket: 50,
};

export function getAllWinRates() {
  try {
    const raw = getSetting('game_win_rates', '');
    if (raw) {
      const parsed = JSON.parse(raw);
      const out = { ...DEFAULT_RATES };
      for (const k of GAME_RATE_KEYS) {
        const n = Number(parsed?.[k]);
        if (Number.isFinite(n)) out[k] = Math.max(5, Math.min(95, Math.round(n)));
      }
      return out;
    }
  } catch {}
  return { ...DEFAULT_RATES };
}

export function setAllWinRates(patch = {}) {
  const cur = getAllWinRates();
  const next = { ...cur };
  for (const k of GAME_RATE_KEYS) {
    if (patch?.[k] !== undefined && patch?.[k] !== null && patch?.[k] !== '') {
      const n = Number(patch[k]);
      if (Number.isFinite(n)) next[k] = Math.max(5, Math.min(95, Math.round(n)));
    }
  }
  setSetting('game_win_rates', JSON.stringify(next));
  return next;
}

export function getWinRate(gameKey) {
  const all = getAllWinRates();
  return all[gameKey] ?? 50;
}

// Returns true when human players should be favored for this round (undefined when neutral 50%)
export function rollHumanFavor(gameKey) {
  const rate = getWinRate(gameKey);
  if (rate === 50) return null;
  return Math.random() * 100 < rate;
}
