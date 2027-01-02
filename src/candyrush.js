// Candy Rush: 7x7 cluster-pays tumble slot played with mivooCredit.
// - Clusters of 5+ identical candies touching up/down/left/right pay and explode; the rest fall and new ones drop in
//   (tumble) until nothing wins.
// - Multiplier spots: a cell's 1st explosion only marks it, the 2nd makes it x2, then x4 ... up to x128. A cluster pays
//   base x max(1, SUM of the active spot multipliers under it). Spots update AFTER the payout of that tumble.
// - Scatters never explode; once the tumble chain ends, 3+ scatters on the grid start free spins (retriggers too).
//   Spots reset after every base spin and also when the free spins begin, then persist through the whole bonus.
// - Win cap 5,000x the bet. Everything is decided on the server; the client only plays the sequence back.
import crypto from 'crypto';

export const SIZE = 7;
export const SCATTER = 7;
export const MAX_MULT = 128;
export const MAX_SPOT_LEVEL = 8;           // hit 8 = x128
export const WIN_CAP_X = 5000;             // total win per round is capped at this many bets
export const MAX_FREE_SPINS = 120;         // safety net against endless retriggers

// 0 star, 1 heart, 2 lollipop, 3 bean, 4 red bear, 5 orange bear, 6 purple bear, 7 scatter (rocket).
// High pays: lollipop, heart, bean. Low pays: star and the three gummy bears.
const WEIGHTS = [22, 11, 9, 13, 22, 22, 22];
const FS_WEIGHTS = (process.env.CR_FSW ? JSON.parse(process.env.CR_FSW) : [26, 10, 8, 0, 26, 26, 26]);   // bonus: 6 symbols, so clusters and spots build faster
const SCATTER_P = process.env.CR_SP ? Number(process.env.CR_SP) : 0.0025;   // chance a drawn cell is a scatter
const WEIGHT_SUM = WEIGHTS.reduce((a, b) => a + b, 0);

export const MIN_CLUSTER = 5;
// Pay table (x bet) by cluster size bucket: 5, 6, 7-8, 9-10, 11-12, 13-15, 16-19, 20+
const BUCKETS = [5, 6, 7, 9, 11, 13, 16, 20];
export const PAY = [
  [0.05, 0.09, 0.15, 0.3, 0.6, 1.2, 2.5, 6],        // star
  [0.2, 0.4, 0.8, 1.7, 3.4, 8, 20, 50],             // heart (high)
  [0.3, 0.6, 1.2, 2.6, 5.5, 14, 32, 90],            // lollipop (high, best)
  [0.15, 0.3, 0.6, 1.2, 2.6, 5.5, 14, 32],          // bean (high)
  [0.05, 0.09, 0.15, 0.3, 0.6, 1.2, 2.5, 6],        // red bear
  [0.06, 0.1, 0.17, 0.34, 0.7, 1.4, 3, 7],          // orange bear
  [0.07, 0.12, 0.2, 0.4, 0.8, 1.6, 3.5, 8],         // purple bear
];
const PAY_SCALE = process.env.CR_SCALE ? Number(process.env.CR_SCALE) : 5.8;   // base spins
const FS_SCALE = process.env.CR_FSS ? Number(process.env.CR_FSS) : 1.12;       // free spins (multiplier spots persist, so each hit pays much more)
// 3..7 scatters -> free spins (same table for the trigger and for retriggers).
const SPIN_TABLE = { 3: 10, 4: 12, 5: 15, 6: 20, 7: 30 };
const spinsFor = (n) => (n >= 3 ? SPIN_TABLE[Math.min(7, n)] : 0);
export const BUY_PRICE_X = process.env.CR_BUY ? Number(process.env.CR_BUY) : 21;
export const BUY_SPINS = 10;               // label only: a bought bonus lands 3-7 scatters (10-30 spins)

// hits: 0 untouched, 1 marked (no multiplier), 2 = x2, 3 = x4 ... 8+ = x128.
const spotMult = (hits) => (hits < 2 ? 0 : Math.min(2 ** (hits - 1), MAX_MULT));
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

/** Drops exactly `n` scatters on random cells of a fresh grid (pity / bonus buy). */
function plantScatters(grid, n, rng) {
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (grid[y][x] === SCATTER) grid[y][x] = 0;
  let put = 0;
  while (put < n) { const y = Math.floor(rng() * SIZE); const x = Math.floor(rng() * SIZE); if (grid[y][x] !== SCATTER) { grid[y][x] = SCATTER; put++; } }
}

/**
 * One paid spin (base or free): resolves the whole tumble chain. `spots` (hit counters) is mutated and persists through
 * free spins. `room` is how many bets may still be won before the 5,000x cap.
 */
function playOne(rng, spots, withSteps, free, plant, room) {
  mode = free ? FS_WEIGHTS : WEIGHTS;
  let grid = newGrid(rng);
  if (plant) plantScatters(grid, plant, rng);
  const first = copyGrid(grid);
  const steps = [];
  let win = 0;
  let capped = false;
  for (let guard = 0; guard < 80; guard++) {
    const clusters = findClusters(grid);
    if (!clusters.length) break;
    const removed = [];
    const info = [];
    let stepWin = 0;
    // 1. pay every cluster using the spot state BEFORE this tumble's explosions
    for (const cl of clusters) {
      let sum = 0;
      for (const [y, x] of cl.cells) { sum += spotMult(spots[y][x]); removed.push([y, x]); }
      const mult = Math.max(1, sum);
      const pay = PAY[cl.sym][bucketOf(cl.cells.length)] * (free ? FS_SCALE : PAY_SCALE) * mult;
      stepWin += pay;
      if (withSteps) info.push({ sym: cl.sym, cells: cl.cells, size: cl.cells.length, mult, win: pay, base: pay / mult });
    }
    if (win + stepWin >= room) { stepWin = room - win; capped = true; }
    win += stepWin;
    // 2. then update the multiplier spots
    for (const [y, x] of removed) spots[y][x] = Math.min(MAX_SPOT_LEVEL, spots[y][x] + 1);
    grid = tumble(grid, removed, rng);
    if (withSteps) steps.push({ clusters: info, win: stepWin, grid: copyGrid(grid), spots: copyGrid(spots) });
    if (capped) break;
  }
  // scatters never explode, so they are counted once the chain is over
  const scatters = grid.flat().filter((v) => v === SCATTER).length;
  return { first, last: copyGrid(grid), scatters, steps, win, capped, spotsAfter: copyGrid(spots) };
}

const freshSpots = () => Array.from({ length: SIZE }, () => Array(SIZE).fill(0));

/** Plays one full bet. Returns the total win in bets and, when `withSteps`, the sequence to animate. */
export function playRound(rng = makeRng(), withSteps = true, buy = false, forceScatter = false) {
  let spots = freshSpots();
  // Bonus buy guarantees a base spin that lands 3-7 scatters; the pity spin lands exactly 3.
  let plant = 0;
  if (buy) { const r = rng(); plant = r < 0.7 ? 3 : r < 0.88 ? 4 : r < 0.96 ? 5 : r < 0.99 ? 6 : 7; } else if (forceScatter) plant = 3;
  const base = playOne(rng, spots, withSteps, false, plant, WIN_CAP_X);
  const spins = [{ type: 'base', first: base.first, last: base.last, scatters: base.scatters, steps: base.steps, win: base.win, spots: base.spotsAfter }];
  let total = base.win;
  let freeSpins = 0;
  let awarded = 0;
  let capped = base.capped;
  if (!capped && base.scatters >= 3) {
    freeSpins = spinsFor(base.scatters);
    awarded = freeSpins;
    spots = freshSpots();                    // the bonus starts with a clean multiplier grid
    spins[0].resetSpots = true;
    let played = 0;
    while (freeSpins > 0 && played < MAX_FREE_SPINS && !capped) {
      freeSpins--;
      played++;
      const s = playOne(rng, spots, withSteps, true, 0, WIN_CAP_X - total);
      total += s.win;
      capped = s.capped || total >= WIN_CAP_X;
      spins.push({ type: 'free', first: s.first, last: s.last, scatters: s.scatters, steps: s.steps, win: s.win, spots: s.spotsAfter, left: freeSpins });
      if (s.scatters >= 3 && !capped) {
        const extra = spinsFor(s.scatters);
        freeSpins += extra;
        awarded += extra;
        spins[spins.length - 1].retrigger = extra;
      }
    }
  }
  if (total >= WIN_CAP_X) { total = WIN_CAP_X; capped = true; }
  return { totalX: total, freeSpinsAwarded: awarded, triggered: awarded > 0, capped, spins: withSteps ? spins : undefined };
}
