// src/games/runner/logic.js

export const MAX_SPEED = 0.9;

// Editable difficulty levels (index 0 = level 1).
// speed in m/s (<= MAX_SPEED); threshold is share of comfortable lean range (<= 0.6).
export const LEVELS = [
  // Level 1: gentle speed, wide interval, no rocks
  { speed: 0.45, interval: 5.0, threshold: 0.40, edgeShare: 0.5, rocks: 0 },
  // Level 2: slightly faster, still no rocks
  { speed: 0.55, interval: 4.5, threshold: 0.45, edgeShare: 0.6, rocks: 0 },
  // Level 3: introduce 1 rock per wave
  { speed: 0.65, interval: 4.0, threshold: 0.50, edgeShare: 0.7, rocks: 1 },
  // Level 4: 2 rocks (all non-star lanes)
  { speed: 0.75, interval: 3.5, threshold: 0.55, edgeShare: 0.8, rocks: 2 },
  // Level 5: fastest calm pace, 2 rocks, 0.60 threshold
  { speed: 0.85, interval: 3.0, threshold: 0.60, edgeShare: 0.8, rocks: 2 },
];

export function laneFromLean(x, currentLane, threshold, hysteresis) {
  if (currentLane === 1) {
    if (x <= -threshold) return 0;
    if (x >= threshold) return 2;
    return 1;
  }
  if (currentLane === 0) {
    if (x >= threshold) return 2;
    if (x > -(threshold - hysteresis)) return 1;
    return 0;
  }
  if (currentLane === 2) {
    if (x <= -threshold) return 0;
    if (x < threshold - hysteresis) return 1;
    return 2;
  }
  return 1;
}

export function pickStarLane(lastLane, edgeShare, r1, r2) {
  const pickOuter = () => {
    if (lastLane === 0) return 2;
    if (lastLane === 2) return 0;
    return r2 < 0.5 ? 0 : 2;
  };
  if (r1 < edgeShare) {
    return pickOuter();
  }
  if (lastLane === 1) {
    return pickOuter();
  }
  return 1;
}

export function pickRockLanes(starLane, count, r = 0.5) {
  const others = [0, 1, 2].filter((l) => l !== starLane);
  if (count <= 0) return [];
  if (count === 1) return [others[r < 0.5 ? 0 : 1]];
  return others;
}

export function resolveWave(playerLane, starLane, rockLanes = []) {
  if (playerLane === starLane) return 'collected';
  if (Array.isArray(rockLanes) && rockLanes.includes(playerLane)) return 'bumped';
  return 'missed';
}

export function firstStableLane(samples, targetLane, stableMs) {
  if (!Array.isArray(samples) || samples.length === 0) return null;
  let runStart = null;
  for (const [tMs, lane] of samples) {
    if (lane === targetLane) {
      if (runStart === null) runStart = tMs;
      if (tMs - runStart >= stableMs) return runStart;
    } else {
      runStart = null;
    }
  }
  return null;
}

export function summarise(waves = []) {
  const reachedCount = waves.filter((w) => w.outcome === 'collected').length;
  const bumpedCount = waves.filter((w) => w.outcome === 'bumped').length;
  const missedCount = waves.filter((w) => w.outcome === 'missed').length;

  const decisionVals = waves.map((w) => w.decisionMs).filter((v) => typeof v === 'number');
  const leftPeaks = waves.filter((w) => w.starLane === 0 && typeof w.peakLean === 'number').map((w) => w.peakLean);
  const rightPeaks = waves.filter((w) => w.starLane === 2 && typeof w.peakLean === 'number').map((w) => w.peakLean);
  const changeVals = waves.map((w) => w.laneChanges).filter((v) => typeof v === 'number');

  const mean = (arr, decimals = 2) =>
    arr.length ? Number((arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(decimals)) : null;

  return {
    reachedCount,
    bumpedCount,
    missedCount,
    meanDecisionMs: mean(decisionVals, 1),
    meanPeakLeanLeft: mean(leftPeaks, 3),
    meanPeakLeanRight: mean(rightPeaks, 3),
    meanLaneChangesPerWave: mean(changeVals, 2),
  };
}
