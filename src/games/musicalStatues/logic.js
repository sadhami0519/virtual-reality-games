// src/games/musicalStatues/logic.js

// Editable difficulty levels (index 0 = level 1).
// threshold is hand speed in normalised screen units per second.
export const LEVELS = [
  // Level 1: 10s music, 3s freeze, generous stillness threshold
  { musicSeconds: 10, freezeSeconds: 3, threshold: 0.20, maxStopSeconds: 2.5 },
  // Level 2: 10s music, 4s freeze
  { musicSeconds: 10, freezeSeconds: 4, threshold: 0.17, maxStopSeconds: 2.0 },
  // Level 3: 9s music, 5s freeze
  { musicSeconds: 9, freezeSeconds: 5, threshold: 0.14, maxStopSeconds: 1.8 },
  // Level 4: 9s music, 6s freeze, tightest stillness threshold
  { musicSeconds: 9, freezeSeconds: 6, threshold: 0.12, maxStopSeconds: 1.5 },
];

export function lowPass(prev, value, alpha) {
  return prev + alpha * (value - prev);
}

export function speed(x0, y0, x1, y1, dt) {
  if (!dt || dt <= 0) return 0;
  return Math.hypot(x1 - x0, y1 - y0) / dt;
}

export function nextPhase(phase, elapsed, musicSeconds, freezeSeconds) {
  if (phase === 'music' && elapsed >= musicSeconds) return 'freeze';
  if (phase === 'freeze' && elapsed >= freezeSeconds) return 'music';
  return phase;
}

export function evaluateFreeze(samples, cfg) {
  if (!Array.isArray(samples) || samples.length === 0) {
    return {
      stopLatency: null,
      movingFraction: 1,
      meanSpeedAfterStop: null,
      peakAfterStop: null,
      success: false,
    };
  }

  const { threshold, stableSeconds, maxStopSeconds, allowedMovingFraction } = cfg;
  let runStartIdx = null;
  let stopLatency = null;
  let stopIdx = -1;

  for (let i = 0; i < samples.length; i++) {
    const [t, spd] = samples[i];
    if (spd <= threshold) {
      if (runStartIdx === null) runStartIdx = i;
      if (t - samples[runStartIdx][0] >= stableSeconds) {
        stopLatency = samples[runStartIdx][0];
        stopIdx = runStartIdx;
        break;
      }
    } else {
      runStartIdx = null;
    }
  }

  if (stopLatency === null || stopIdx < 0) {
    return {
      stopLatency: null,
      movingFraction: 1,
      meanSpeedAfterStop: null,
      peakAfterStop: null,
      success: false,
    };
  }

  const tail = samples.slice(stopIdx);
  let movingCount = 0;
  let sum = 0;
  let peak = 0;

  for (let i = 0; i < tail.length; i++) {
    const spd = tail[i][1];
    if (spd > threshold) movingCount++;
    sum += spd;
    if (spd > peak) peak = spd;
  }

  const movingFraction = tail.length > 0 ? movingCount / tail.length : 1;
  const meanSpeedAfterStop = tail.length > 0 ? sum / tail.length : null;
  const peakAfterStop = tail.length > 0 ? peak : null;
  const success = stopLatency <= maxStopSeconds && movingFraction <= allowedMovingFraction;

  return {
    stopLatency,
    movingFraction,
    meanSpeedAfterStop,
    peakAfterStop,
    success,
  };
}

export function summarise(rounds = []) {
  const freezesTotal = rounds.length;
  const freezesPassed = rounds.filter((r) => Boolean(r.success)).length;

  const mean = (arr) => (arr.length > 0 ? arr.reduce((a, b) => a + b, 0) / arr.length : null);

  const stopLatencies = [];
  const handMoving = [];
  const headMoving = [];
  const musicHand = [];
  const musicHead = [];
  const handsVis = [];

  for (const r of rounds) {
    const lat = r.stopLatency != null
      ? r.stopLatency
      : (r.handStopLatency != null ? r.handStopLatency : r.headStopLatency);
    if (typeof lat === 'number') stopLatencies.push(lat);

    if (typeof r.handMovingFraction === 'number') handMoving.push(r.handMovingFraction);
    if (typeof r.headMovingFraction === 'number') headMoving.push(r.headMovingFraction);
    if (typeof r.musicActivityHand === 'number') musicHand.push(r.musicActivityHand);
    if (typeof r.musicActivityHead === 'number') musicHead.push(r.musicActivityHead);
    if (typeof r.handsVisible === 'number') handsVis.push(r.handsVisible);
  }

  return {
    freezesPassed,
    freezesTotal,
    meanStopLatency: mean(stopLatencies),
    meanHandMovingFraction: mean(handMoving),
    meanHeadMovingFraction: mean(headMoving),
    meanMusicActivityHand: mean(musicHand),
    meanMusicActivityHead: mean(musicHead),
    handsVisibleFraction: mean(handsVis),
  };
}
