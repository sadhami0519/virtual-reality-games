// src/alignment.js

const STORAGE_KEY = 'fruitSliceAlign';

const DEFAULTS = {
  eyeDistance: 0,       // pixels, range -200 to 200
  horizontalShift: 0,   // pixels, range -200 to 200
  verticalShift: 0,     // pixels, range -200 to 200
  viewSize: 1.0,        // zoom, range 0.7 to 1.1
  swapEyes: false,
};

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function clampSettings(s) {
  return {
    eyeDistance: clamp(typeof s.eyeDistance === 'number' ? s.eyeDistance : DEFAULTS.eyeDistance, -200, 200),
    horizontalShift: clamp(typeof s.horizontalShift === 'number' ? s.horizontalShift : DEFAULTS.horizontalShift, -200, 200),
    verticalShift: clamp(typeof s.verticalShift === 'number' ? s.verticalShift : DEFAULTS.verticalShift, -200, 200),
    viewSize: Math.round(clamp(typeof s.viewSize === 'number' ? s.viewSize : DEFAULTS.viewSize, 0.7, 1.1) * 100) / 100,
    swapEyes: Boolean(s.swapEyes),
  };
}

let currentSettings = loadSettings();

function loadSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULTS };
    const parsed = JSON.parse(raw);
    return clampSettings(parsed);
  } catch (e) {
    return { ...DEFAULTS };
  }
}

function persistSettings() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(currentSettings));
  } catch (e) {}
}

export function getAlign() {
  return { ...currentSettings };
}

export function setAlign(partial) {
  currentSettings = clampSettings({ ...currentSettings, ...partial });
  persistSettings();
  return getAlign();
}

export function resetAlign() {
  currentSettings = { ...DEFAULTS };
  persistSettings();
  return getAlign();
}

export function adjustAlign(name, delta) {
  if (name === 'swapEyes') {
    currentSettings.swapEyes = !currentSettings.swapEyes;
  } else if (name in currentSettings) {
    currentSettings[name] += delta;
  }
  currentSettings = clampSettings(currentSettings);
  persistSettings();
  return getAlign();
}
