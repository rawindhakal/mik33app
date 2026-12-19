// Candy Rush: 7x7 cluster-pays tumble slot played with migCredit.
// - Clusters of 5+ matching candies (touching up/down/left/right) pay and are removed; candies above fall and
//   new ones drop in (tumble) until nothing wins.
// - Every winning cell marks a multiplier spot. Winning on a marked spot again doubles it (x2, x4 ... x128),
//   and a cluster pays times the sum of the spots it covers.
// - 3+ gumball-jar scatters on the first drop start free spins; spots stay for the whole bonus.
// Everything is decided on the server; the client only plays the sequence back.
import crypto from 'crypto';

export const SIZE = 7;
export const SCATTER = 7;
export const MAX_SPOT_LEVEL = 8;           // level 8 = x128
export const WIN_CAP_X = 2000;             // total win per spin is capped at this many bets
export const MAX_FREE_SPINS = 60;

// 0..3 = low candies (star, heart, lolly, bean), 4..6 = gummy bears (red, orange, purple), 7 = scatter.
const WEIGHTS = [20, 20, 20, 20, 12, 10, 8];
// The bonus uses fewer candy types so clusters (and multiplier spots) build up faster.
const FS_WEIGHTS = (process.env.CR_FSW ? JSON.parse(process.env.CR_FSW) : [25, 25, 12, 0, 14, 12, 10]);
const SCATTER_P = process.env.CR_SP ? Number(process.env.CR_SP) : 0.002;                  // chance a cell lands as a scatter
const WEIGHT_SUM = WEIGHTS.reduce((a, b) => a + b, 0);

export const MIN_CLUSTER = 4;
// Pay table (x bet) by cluster size bucket: 4, 5, 6, 7-8, 9-10, 11-12, 13-15, 16-19, 20+
const BUCKETS = [4, 5, 6, 7, 9, 11, 13, 16, 20];
export const PAY = [
  [0.02, 0.04, 0.07, 0.12, 0.22, 0.4, 0.8, 1.6, 4],
  [0.025, 0.05, 0.09, 0.16, 0.3, 0.55, 1.1, 2.4, 6],
  [0.03, 0.06, 0.11, 0.2, 0.4, 0.75, 1.5, 3.2, 8],
  [0.04, 0.08, 0.15, 0.28, 0.55, 1.0, 2.2, 4.8, 12],
  [0.07, 0.14, 0.28, 0.55, 1.1, 2.2, 5, 12, 30],
  [0.1, 0.2, 0.4, 0.8, 1.7, 3.4, 8, 20, 50],
  [0.15, 0.3, 0.6, 1.2, 2.6, 5.5, 14, 32, 90],
];
const PAY_SCALE = process.env.CR_SCALE ? Number(process.env.CR_SCALE) : 0.74;     // base spins
const FS_SCALE = process.env.CR_FSS ? Number(process.env.CR_FSS) : 0.044;       // free spins (spots stay, so they pay much more per hit)
export const BUY_SPINS = 10;
export const BUY_PRICE_X = process.env.CR_BUY ? Number(process.env.CR_BUY) : 24;
const TRIGGER_SPINS = { 3: 8, 4: 10, 5: 12, 6: 15, 7: 20 };
const RETRIGGER_SPINS = { 3: 3, 4: 5, 5: 8, 6: 10, 7: 15 };

const spotMult = (level) => (level >= 2 ? 2 ** (level - 1) : 0);
const bucketOf = (size) => {
  let b = 0;
  for (let i = 0; i < BUCKETS.length; i++) if (size >= BUCKETS[i]) b = i;
  return b;
};

export function makeRng() {
  return () => crypto.randomInt(0, 2 ** 31) / 2 ** 31;
}

let mode = WEIGHTS;
function drawSymbol(rng) {
  if (rng() < SCATTER_P) return SCATTER;
  const w = mode;
  let r = rng() * (w === WEIGHTS ? WEIGHT_SUM : w.reduce((a, b) => a + b, 0));
  for (let i = 0; i < w.length; i++) {
    r -= w[i];
    if (r < 0) return i;
  }
  return 0;
}

const newGrid = (rng) => Array.from({ length: SIZE }, () => Array.from({ length: SIZE }, () => drawSymbol(rng)));
const copyGrid = (g) => g.map((r) => r.slice());

function findClusters(grid) {
  const seen = Array.from({ length: SIZE }, () => Array(SIZE).fill(false));
  const out = [];
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const sym = grid[r][c];
      if (seen[r][c] || sym === SCATTER || sym < 0) continue;
      const cells = [];
      const stack = [[r, c]];
      seen[r][c] = true;
      while (stack.length) {
        const [y, x] = stack.pop();
        cells.push([y, x]);
        for (const [dy, dx] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const ny = y + dy;
          const nx = x + dx;
          if (ny < 0 || nx < 0 || ny >= SIZE || nx >= SIZE || seen[ny][nx] || grid[ny][nx] !== sym) continue;
          seen[ny][nx] = true;
          stack.push([ny, nx]);
        }
      }
      if (cells.length >= MIN_CLUSTER) out.push({ sym, cells });
    }
  }
  return out;
}

// Removed cells become -1, the rest fall down, empty cells at the top get new candies.
function tumble(grid, removed, rng) {
  const g = copyGrid(grid);
  for (const [y, x] of removed) g[y][x] = -1;
  for (let x = 0; x < SIZE; x++) {
    const col = [];
    for (let y = SIZE - 1; y >= 0; y--) if (g[y][x] !== -1) col.push(g[y][x]);
    for (let y = SIZE - 1, i = 0; y >= 0; y--, i++) g[y][x] = i < col.length ? col[i] : drawSymbol(rng);
  }
  return g;
}

/** One paid spin (base or free): plays every tumble. `spots` is mutated (it persists through free spins). */
function playOne(rng, spots, withSteps, free = false, preMult = false, forceScatter = false) {
  mode = free ? FS_WEIGHTS : WEIGHTS;
  let grid = newGrid(rng);
  if (forceScatter) {
    // Pity scatter: drop exactly 3 jars on random cells (clear any others first so the count is 3).
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (grid[y][x] === SCATTER) grid[y][x] = 0;
    let put = 0;
    while (put < 3) { const y = Math.floor(rng() * SIZE); const x = Math.floor(rng() * SIZE); if (grid[y][x] !== SCATTER) { grid[y][x] = SCATTER; put++; } }
  }
  const first = copyGrid(grid);
  const scatters = grid.flat().filter((s) => s === SCATTER).length;
  const steps = [];
  let win = 0;
  for (let guard = 0; guard < 60; guard++) {
    const clusters = findClusters(grid);
    if (!clusters.length) break;
    const removed = [];
    const info = [];
    let stepWin = 0;
    for (const cl of clusters) {
      let m = 1;
      for (const [y, x] of cl.cells) {
        // Bonus-buy spots start at x2 and pay that x2 on their very first win; otherwise a spot pays its new level.
        const before = spots[y][x];
        spots[y][x] = Math.min(MAX_SPOT_LEVEL, before + 1);
        const sm = spotMult(preMult && before >= 2 ? before : spots[y][x]);
        if (sm > 1) m = Math.min(m * sm, 256);   // every multiplier spot in the cluster multiplies the win
        removed.push([y, x]);
      }
      const mult = m;
      const pay = PAY[cl.sym][bucketOf(cl.cells.length)] * (free ? FS_SCALE : PAY_SCALE) * mult;
      stepWin += pay;
      if (withSteps) info.push({ sym: cl.sym, cells: cl.cells, size: cl.cells.length, mult, win: pay, base: pay / mult });
    }
    win += stepWin;
    grid = tumble(grid, removed, rng);
    if (withSteps) steps.push({ clusters: info, win: stepWin, grid: copyGrid(grid), spots: copyGrid(spots) });
  }
  return { first, scatters, steps, win, spotsAfter: copyGrid(spots) };
}

const freshSpots = (level = 0) => Array.from({ length: SIZE }, () => Array(SIZE).fill(level));
const BUY_START_LEVEL = 2;               // every spot of a bought bonus starts at x2

/**
 * Plays one full bet. Returns the total win in bets and, when `withSteps`, the sequence to animate.
 */
export function playRound(rng = makeRng(), withSteps = true, buy = false, forceScatter = false) {
  const spots = freshSpots(buy ? BUY_START_LEVEL : 0);
  // Buying the bonus skips the base spin and goes straight to 10 free spins.
  const base = buy ? { first: null, scatters: 3, steps: [], win: 0, spotsAfter: copyGrid(spots) } : playOne(rng, spots, withSteps, false, false, forceScatter);
  const spins = buy ? [] : [{ type: 'base', first: base.first, scatters: base.scatters, steps: base.steps, win: base.win, spots: base.spotsAfter }];
  let total = base.win;
  let freeSpins = 0;
  let awarded = 0;
  let capped = false;
  if (base.scatters >= 3) {
    freeSpins = buy ? BUY_SPINS : TRIGGER_SPINS[Math.min(7, base.scatters)];
    awarded = freeSpins;
    let played = 0;
    while (freeSpins > 0 && played < MAX_FREE_SPINS) {
      freeSpins--;
      played++;
      const s = playOne(rng, spots, withSteps, true, buy);
      total += s.win;
      spins.push({ type: 'free', first: s.first, scatters: s.scatters, steps: s.steps, win: s.win, spots: s.spotsAfter, left: freeSpins });
      if (s.scatters >= 3) {
        const extra = RETRIGGER_SPINS[Math.min(7, s.scatters)];
        freeSpins += extra;
        awarded += extra;
        spins[spins.length - 1].retrigger = extra;
      }
      if (total >= WIN_CAP_X) break;
    }
  }
  if (total >= WIN_CAP_X) { total = WIN_CAP_X; capped = true; }
  return { totalX: total, startSpots: buy ? freshSpots(BUY_START_LEVEL) : undefined, freeSpinsAwarded: awarded, triggered: base.scatters >= 3, capped, spins: withSteps ? spins : undefined };
}
