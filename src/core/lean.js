// src/core/lean.js
import { getHeadAngles } from './head.js';
import { getFlag } from './params.js';
import { isTestMode } from './mode.js';

const STORAGE_KEY = 'balanceQuestLean';
const FLIP_STORAGE_KEY = 'balanceQuestLeanFlip';
const DEFAULT_CALIB = {
  neutralRoll: 0,
  neutralPitch: 0,
  left: 10,
  right: 10,
  forward: 10,
  back: 10,
};

const ALPHA = 0.2;
const EMERGENCY_DEG = 30;

// Deprecated: old DOM-based calibration routine (kept for reference only)
const CALIB_STEPS = [
  { key: 'neutral', label: 'Hold upright neutral', durationSec: 3 },
  { key: 'left', label: 'Lean comfortable LEFT', durationSec: 2 },
  { key: 'right', label: 'Lean comfortable RIGHT', durationSec: 2 },
  { key: 'forward', label: 'Lean comfortable FORWARD', durationSec: 2 },
  { key: 'back', label: 'Lean comfortable BACK', durationSec: 2 },
];

let calib = loadCalibration();
let flipFlags = loadFlipFlags();
let smoothX = 0;
let smoothY = 0;
let readyCallbacks = [];

let leanInitMs = null;
let orientationCount = 0;
let lastOrientationMs = 0;
let simForced = false;
let simX = 0;
let simY = 0;
let lastSimMs = null;
const simKeys = { left: false, right: false, forward: false, back: false };
let listenersAttached = false;

function loadFlipFlags() {
  let saved = { flipx: false, flipy: false };
  try {
    const raw = localStorage.getItem(FLIP_STORAGE_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      saved = { flipx: Boolean(p.flipx), flipy: Boolean(p.flipy) };
    }
  } catch (e) {}

  if (typeof window !== 'undefined' && window.location) {
    const params = new URLSearchParams(window.location.search);
    let changed = false;
    if (params.has('flipx')) {
      saved.flipx = params.get('flipx') === '1' || params.get('flipx') === 'true';
      changed = true;
    }
    if (params.has('flipy')) {
      saved.flipy = params.get('flipy') === '1' || params.get('flipy') === 'true';
      changed = true;
    }
    if (changed) {
      try { localStorage.setItem(FLIP_STORAGE_KEY, JSON.stringify(saved)); } catch (e) {}
    }
  }
  return saved;
}

let calibState = {
  active: false,
  step: 0,
  label: '',
  secondsLeft: 0,
  done: false,
  stepStartMs: 0,
  samplesRoll: [],
  samplesPitch: [],
  draft: { ...DEFAULT_CALIB },
  rafId: null,
};

function clampRange(deg) {
  const n = Number(deg);
  if (!Number.isFinite(n)) return 10;
  return Math.max(4, Math.min(20, n));
}

function loadCalibration() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CALIB };
    const p = JSON.parse(raw);
    const base = {
      neutralRoll: Number.isFinite(p.neutralRoll) ? p.neutralRoll : 0,
      neutralPitch: Number.isFinite(p.neutralPitch) ? p.neutralPitch : 0,
      left: clampRange(p.left),
      right: clampRange(p.right),
      forward: clampRange(p.forward),
      back: clampRange(p.back),
    };
    if (p && p.version === 2) {
      return {
        version: 2,
        participantId: p.participantId || 'P001',
        createdAt: p.createdAt || '',
        ...base,
        flags: Array.isArray(p.flags) ? [...p.flags] : [],
      };
    }
    return base;
  } catch (e) {
    return { ...DEFAULT_CALIB };
  }
}

export function saveCalibration(obj) {
  if (!obj || typeof obj !== 'object' || obj.version !== 2) return false;
  const nums = ['neutralRoll', 'neutralPitch', 'left', 'right', 'forward', 'back'];
  for (const k of nums) {
    if (typeof obj[k] !== 'number' || !Number.isFinite(obj[k])) return false;
  }
  if (obj.left <= 0 || obj.right <= 0 || obj.forward <= 0 || obj.back <= 0) return false;
  const stored = {
    ...obj,
    neutralRoll: obj.neutralRoll,
    neutralPitch: obj.neutralPitch,
    left: clampRange(obj.left),
    right: clampRange(obj.right),
    forward: clampRange(obj.forward),
    back: clampRange(obj.back),
  };
  calib = stored;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
    return true;
  } catch (e) {
    return false;
  }
}

export function getCalibrationAngles() {
  if (isSimulated()) {
    stepSim(performance.now());
    return { roll: simX * 12, pitch: simY * 12 };
  }
  const { roll, pitch } = getHeadAngles();
  return { roll, pitch };
}

export function hasValidCalibration() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return false;
    const p = JSON.parse(raw);
    return Boolean(p && p.version === 2 && Number.isFinite(p.left) && Number.isFinite(p.right) && Number.isFinite(p.forward) && Number.isFinite(p.back));
  } catch (e) {
    return calib && calib.version === 2;
  }
}

export function isSimulated() {
  if (!isTestMode()) return false;
  if (simForced || getFlag('sim')) return true;
  if (leanInitMs === null) return false;
  return orientationCount === 0 && performance.now() - leanInitMs >= 1500;
}

export function isSensorMissing() {
  if (isTestMode()) return false;
  if (leanInitMs === null) return false;
  return orientationCount === 0 && performance.now() - leanInitMs >= 3000;
}

export function isCalibrated() {
  if (isSimulated()) return true;
  try {
    return Boolean(localStorage.getItem(STORAGE_KEY)) || calibState.done;
  } catch (e) {
    return calibState.done;
  }
}

export function isLeanCalibrated() {
  return isCalibrated();
}

export function getFlipFlags() {
  return { ...flipFlags };
}

export function getOrientationStats() {
  return { count: orientationCount, lastMs: lastOrientationMs };
}

export function getRawStats() {
  return getOrientationStats();
}

export function getStoredLeanCalibration() {
  return { ...calib };
}

function stepSim(now) {
  const dt = lastSimMs === null ? 0 : Math.min(0.1, Math.max(0, (now - lastSimMs) / 1000));
  lastSimMs = now;
  const targetX = (simKeys.right ? 1 : 0) - (simKeys.left ? 1 : 0);
  const targetY = (simKeys.forward ? 1 : 0) - (simKeys.back ? 1 : 0);
  const rate = 2 * dt;

  if (simX < targetX) simX = Math.min(targetX, simX + rate);
  else if (simX > targetX) simX = Math.max(targetX, simX - rate);

  if (simY < targetY) simY = Math.min(targetY, simY + rate);
  else if (simY > targetY) simY = Math.max(targetY, simY - rate);
}

export function initLean() {
  calib = loadCalibration();
  flipFlags = loadFlipFlags();
  simForced = getFlag('sim');
  leanInitMs = performance.now();
  smoothX = 0;
  smoothY = 0;
  simX = 0;
  simY = 0;
  lastSimMs = null;

  if (!listenersAttached && typeof window !== 'undefined') {
    listenersAttached = true;
    window.addEventListener('deviceorientation', (e) => {
      if (typeof e.beta !== 'number' || typeof e.gamma !== 'number') return;
      orientationCount += 1;
      lastOrientationMs = performance.now();
    }, true);

    const onKey = (down) => (e) => {
      if (!isTestMode()) return;
      const k = (e.key || '').toLowerCase();
      if (k === 'j') simKeys.left = down;
      else if (k === 'l') simKeys.right = down;
      else if (k === 'i') simKeys.forward = down;
      else if (k === 'k') simKeys.back = down;
    };
    window.addEventListener('keydown', onKey(true));
    window.addEventListener('keyup', onKey(false));
  }
}

export function setLeanRange(rangeObj = {}) {
  calib = {
    ...calib,
    left: rangeObj.left !== undefined ? clampRange(rangeObj.left) : calib.left,
    right: rangeObj.right !== undefined ? clampRange(rangeObj.right) : calib.right,
    forward: rangeObj.forward !== undefined ? clampRange(rangeObj.forward) : calib.forward,
    back: rangeObj.back !== undefined ? clampRange(rangeObj.back) : calib.back,
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(calib));
  } catch (e) {}
  return { ...calib };
}

export function getLean() {
  if (window.__bqFault?.lean) return { x: 0, y: 0, rawRoll: 0, rawPitch: 0, active: false };
  if (isSimulated()) {
    if (typeof window !== 'undefined' && window.__bqSimLean && typeof window.__bqSimLean === 'object') {
      const sx = Math.max(-1, Math.min(1, Number(window.__bqSimLean.x) || 0));
      const sy = Math.max(-1, Math.min(1, Number(window.__bqSimLean.y) || 0));
      return { x: sx, y: sy, rawRoll: 0, rawPitch: 0, active: true };
    }
    stepSim(performance.now());
    return {
      x: flipFlags.flipx ? -simX : simX,
      y: flipFlags.flipy ? -simY : simY,
      rawRoll: 0,
      rawPitch: 0,
      active: true,
    };
  }

  const { roll, pitch } = getHeadAngles();
  const relRoll = roll - calib.neutralRoll;
  const relPitch = pitch - calib.neutralPitch;

  if (Math.abs(relRoll) > EMERGENCY_DEG || Math.abs(relPitch) > EMERGENCY_DEG) {
    return { x: 0, y: 0, rawRoll: roll, rawPitch: pitch, active: false };
  }

  const rawX = Math.max(-1, Math.min(1, relRoll < 0 ? relRoll / calib.left : relRoll / calib.right));
  const rawY = Math.max(-1, Math.min(1, relPitch < 0 ? relPitch / calib.back : relPitch / calib.forward));

  smoothX += ALPHA * (rawX - smoothX);
  smoothY += ALPHA * (rawY - smoothY);

  return {
    x: flipFlags.flipx ? -smoothX : smoothX,
    y: flipFlags.flipy ? -smoothY : smoothY,
    rawRoll: roll,
    rawPitch: pitch,
    active: true,
  };
}

export function onLeanReady(cb) {
  if (typeof cb === 'function') {
    readyCallbacks.push(cb);
  }
}

function finishStep() {
  const def = CALIB_STEPS[calibState.step - 1];
  const n = calibState.samplesRoll.length || 1;
  const meanRoll = calibState.samplesRoll.reduce((a, b) => a + b, 0) / n;
  const meanPitch = calibState.samplesPitch.reduce((a, b) => a + b, 0) / n;

  if (def.key === 'neutral') {
    calibState.draft.neutralRoll = meanRoll;
    calibState.draft.neutralPitch = meanPitch;
  } else if (def.key === 'left' || def.key === 'right') {
    calibState.draft[def.key] = clampRange(Math.abs(meanRoll - calibState.draft.neutralRoll));
  } else if (def.key === 'forward' || def.key === 'back') {
    calibState.draft[def.key] = clampRange(Math.abs(meanPitch - calibState.draft.neutralPitch));
  }

  if (calibState.step >= CALIB_STEPS.length) {
    calib = { ...calibState.draft };
    saveCalibration(calib);
    calibState.active = false;
    calibState.done = true;
    calibState.secondsLeft = 0;
    calibState.label = 'Calibration complete';
    for (const cb of readyCallbacks) {
      try { cb({ ...calib }); } catch (e) {}
    }
    return;
  }

  calibState.step += 1;
  const nextDef = CALIB_STEPS[calibState.step - 1];
  calibState.label = nextDef.label;
  calibState.secondsLeft = nextDef.durationSec;
  calibState.stepStartMs = performance.now();
  calibState.samplesRoll = [];
  calibState.samplesPitch = [];
}

function tickCalibration() {
  if (!calibState.active) return;
  const def = CALIB_STEPS[calibState.step - 1];
  const elapsedSec = (performance.now() - calibState.stepStartMs) / 1000;
  calibState.secondsLeft = Math.max(0, Math.ceil(def.durationSec - elapsedSec));

  const { roll, pitch } = getHeadAngles();
  calibState.samplesRoll.push(roll);
  calibState.samplesPitch.push(pitch);

  if (elapsedSec >= def.durationSec) {
    finishStep();
  }
  if (calibState.active) {
    calibState.rafId = requestAnimationFrame(tickCalibration);
  }
}

export function startCalibration() {
  cancelCalibration();
  calibState = {
    active: true,
    step: 1,
    label: CALIB_STEPS[0].label,
    secondsLeft: CALIB_STEPS[0].durationSec,
    done: false,
    stepStartMs: performance.now(),
    samplesRoll: [],
    samplesPitch: [],
    draft: { ...DEFAULT_CALIB },
    rafId: null,
  };
  calibState.rafId = requestAnimationFrame(tickCalibration);
  return getCalibration();
}

export function getCalibration() {
  return {
    step: calibState.step,
    label: calibState.label,
    secondsLeft: calibState.secondsLeft,
    done: calibState.done,
  };
}

export function cancelCalibration() {
  if (calibState.rafId !== null) {
    cancelAnimationFrame(calibState.rafId);
    calibState.rafId = null;
  }
  calibState.active = false;
}

export function calibrateLean() {
  return startCalibration();
}
