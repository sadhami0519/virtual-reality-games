// src/games/leanLight/logic.js

// Editable level progression (index 0 = level 1).
// targetFraction is a share of the player's own comfortable calibrated range (max 0.9).
export const LEVELS = [
  // Level 1: gentle sideways lean
  { targetFraction: 0.50, holdSeconds: 1.0, tolerance: 0.22, directions: ['L', 'R'] },
  // Level 2: add forward lean
  { targetFraction: 0.60, holdSeconds: 1.0, tolerance: 0.20, directions: ['L', 'R', 'F'] },
  // Level 3: add backward lean
  { targetFraction: 0.70, holdSeconds: 1.2, tolerance: 0.18, directions: ['L', 'R', 'F', 'B'] },
  // Level 4: all 8 directions including diagonals
  { targetFraction: 0.80, holdSeconds: 1.4, tolerance: 0.16, directions: ['L', 'R', 'F', 'B', 'FL', 'FR', 'BL', 'BR'] },
  // Level 5: near comfortable maximum with tighter hold
  { targetFraction: 0.90, holdSeconds: 1.6, tolerance: 0.14, directions: ['L', 'R', 'F', 'B', 'FL', 'FR', 'BL', 'BR'] },
];

export const DIRS = {
  L:  { x: -1, y: 0 },
  R:  { x: 1, y: 0 },
  F:  { x: 0, y: 1 },
  B:  { x: 0, y: -1 },
  FL: { x: -0.7071, y: 0.7071 },
  FR: { x: 0.7071, y: 0.7071 },
  BL: { x: -0.7071, y: -0.7071 },
  BR: { x: 0.7071, y: -0.7071 },
};

export function targetPosition(dir, fraction) {
  const vec = DIRS[dir] || { x: 0, y: 0 };
  return { x: vec.x * fraction, y: vec.y * fraction };
}

export function isInside(leanX, leanY, targetX, targetY, tolerance) {
  return Math.hypot(leanX - targetX, leanY - targetY) <= tolerance;
}

export function holdStep(progress, inside, dt, holdSeconds) {
  if (!holdSeconds || holdSeconds <= 0 || !dt || dt <= 0) return progress;
  if (inside) {
    return Math.min(1, progress + dt / holdSeconds);
  }
  return Math.max(0, progress - (1.5 * dt) / holdSeconds);
}

export function pickDirection(dirs, lastDir, counts = {}, randomValue = 0.5) {
  if (!Array.isArray(dirs) || dirs.length === 0) return 'L';
  if (dirs.length === 1) return dirs[0];
  const allowed = dirs.filter((d) => d !== lastDir);
  let minCount = Infinity;
  for (const d of allowed) {
    const c = counts[d] || 0;
    if (c < minCount) minCount = c;
  }
  const tied = allowed.filter((d) => (counts[d] || 0) === minCount);
  const idx = Math.min(tied.length - 1, Math.max(0, Math.floor(randomValue * tied.length)));
  return tied[idx];
}

export function summarise(trials = []) {
  const outer = trials.filter((t) => t.kind === 'out');
  const reached = outer.filter((t) => t.outcome === 'reached');
  const timeouts = outer.filter((t) => t.outcome === 'timeout');

  const reachVals = reached.map((t) => t.reachMs).filter((v) => typeof v === 'number');
  const totalVals = outer.map((t) => t.totalMs).filter((v) => typeof v === 'number');
  const errVals = reached.map((t) => t.holdMeanError).filter((v) => typeof v === 'number');
  const pathVals = reached.map((t) => t.holdPathLength).filter((v) => typeof v === 'number');

  const mean = (arr) => (arr.length ? Number((arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(2)) : null);

  const dirPeaks = {};
  for (const t of outer) {
    if (!t.direction || typeof t.peakFraction !== 'number') continue;
    if (!dirPeaks[t.direction]) dirPeaks[t.direction] = [];
    dirPeaks[t.direction].push(t.peakFraction);
  }
  const meanPeakFraction = {};
  for (const [dir, vals] of Object.entries(dirPeaks)) {
    meanPeakFraction[dir] = Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(3));
  }

  return {
    reachedCount: reached.length,
    timeoutCount: timeouts.length,
    meanReachMs: mean(reachVals),
    meanTotalMs: mean(totalVals),
    meanPeakFraction,
    meanHoldError: mean(errVals),
    meanHoldPath: mean(pathVals),
  };
}
