// src/core/calibLogic.js

export const CALIB = {
  neutralSeconds: 4,     // seconds to sit still for neutral pose
  prepareSeconds: 1.5,   // cue time before each lean measurement
  maxLeanSeconds: 6,     // max seconds to measure one direction
  holdSeconds: 1.2,      // hold duration for early completion
  holdFraction: 0.85,    // fraction of peak required during hold
  minDeg: 4,             // minimum valid lean range (degrees)
  tooSmallDeg: 3,        // below this triggers a retry / default
  maxDeg: 20,            // maximum clamped lean range (degrees)
  capDeg: 25,            // safety cap during measurement (degrees)
  defaultDeg: 8,         // fallback range when lean is too small
  neutralStdMax: 1.5,    // max std dev (degrees) for stable neutral
};

export const STEPS = [
  { id: 'neutral' },
  { id: 'left' },
  { id: 'right' },
  { id: 'forward' },
  { id: 'back' },
];

export function meanStd(values) {
  if (!Array.isArray(values) || values.length === 0) {
    return { mean: 0, std: 0 };
  }
  const n = values.length;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += values[i];
  const mean = sum / n;
  let sq = 0;
  for (let i = 0; i < n; i++) {
    const d = values[i] - mean;
    sq += d * d;
  }
  return { mean, std: Math.sqrt(sq / n) };
}

export function bestWindowMean(samples, windowSec) {
  if (!Array.isArray(samples) || samples.length < 3) return null;
  let best = null;
  for (let i = 0; i < samples.length; i++) {
    const tStart = samples[i][0];
    const tEnd = tStart + windowSec;
    let sum = 0;
    let count = 0;
    for (let j = i; j < samples.length; j++) {
      const t = samples[j][0];
      if (t > tEnd) break;
      if (t >= tStart) {
        sum += samples[j][1];
        count += 1;
      }
    }
    if (count >= 3) {
      const m = sum / count;
      if (best === null || m > best) best = m;
    }
  }
  return best;
}

export function holdDetected(
  samples,
  nowT,
  best,
  holdSec = CALIB.holdSeconds,
  frac = CALIB.holdFraction,
  minDeg = CALIB.minDeg
) {
  if (!Array.isArray(samples) || !Number.isFinite(best) || best < minDeg) return false;
  const cutoff = nowT - holdSec;
  const recent = [];
  for (let i = 0; i < samples.length; i++) {
    if (samples[i][0] >= cutoff) recent.push(samples[i]);
  }
  if (recent.length < 3) return false;
  const span = recent[recent.length - 1][0] - recent[0][0];
  if (span < 0.8 * holdSec) return false;
  const threshold = frac * best;
  for (let i = 0; i < recent.length; i++) {
    if (recent[i][1] < threshold) return false;
  }
  return true;
}

export function finaliseRange(peak) {
  if (peak === null || peak === undefined || Number.isNaN(peak) || peak < CALIB.tooSmallDeg) {
    return { value: CALIB.defaultDeg, flagged: true };
  }
  const clamped = Math.max(CALIB.minDeg, Math.min(CALIB.maxDeg, peak));
  return { value: clamped, flagged: false };
}

export function neutralFromSamples(samples) {
  if (!Array.isArray(samples) || samples.length === 0) {
    return { roll: 0, pitch: 0, stable: false };
  }
  const lastT = samples[samples.length - 1][0];
  const cutoff = lastT - 2.0;
  const rolls = [];
  const pitches = [];
  for (let i = 0; i < samples.length; i++) {
    if (samples[i][0] > cutoff) {
      rolls.push(samples[i][1]);
      pitches.push(samples[i][2]);
    }
  }
  if (rolls.length === 0) {
    return { roll: 0, pitch: 0, stable: false };
  }
  const r = meanStd(rolls);
  const p = meanStd(pitches);
  return {
    roll: r.mean,
    pitch: p.mean,
    stable: r.std < CALIB.neutralStdMax && p.std < CALIB.neutralStdMax,
  };
}

export function buildCalibration({
  neutralRoll,
  neutralPitch,
  left,
  right,
  forward,
  back,
  participantId,
  createdAt,
  flags,
}) {
  return {
    version: 2,
    participantId,
    createdAt,
    neutralRoll,
    neutralPitch,
    left,
    right,
    forward,
    back,
    flags: Array.isArray(flags) ? [...flags] : [],
  };
}
