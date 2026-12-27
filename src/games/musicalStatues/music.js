// src/games/musicalStatues/music.js
// Soft pentatonic Web Audio music loop for Musical Statues.

const PENTATONIC_HZ = [261.63, 293.66, 329.63, 392.00, 440.00, 523.25]; // C4 D4 E4 G4 A4 C5
const DRONE_C3_HZ = 130.81;
const DRONE_G3_HZ = 196.00;
const NOTE_INTERVAL_MS = 600;

let ctx = null;
let masterGain = null;
let musicBus = null;
let droneOsc1 = null;
let droneOsc2 = null;
let droneGain = null;
let noteTimer = null;
let noteIndex = 0;
let playing = false;
let unlocked = false;

function readInitialVolume() {
  if (typeof window === 'undefined') return 0.2;
  const raw = new URLSearchParams(window.location.search).get('vol');
  if (raw === null || raw === '') return 0.2;
  const n = Number(raw);
  if (!Number.isFinite(n)) return 0.2;
  return Math.max(0, Math.min(1, n));
}

let currentVolume = readInitialVolume();

function ensureContext() {
  if (ctx || typeof window === 'undefined') return ctx;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  ctx = new AudioCtx();
  masterGain = ctx.createGain();
  masterGain.gain.value = currentVolume;
  masterGain.connect(ctx.destination);

  musicBus = ctx.createGain();
  musicBus.gain.value = 0;
  musicBus.connect(masterGain);
  return ctx;
}

function unlock() {
  if (unlocked) return;
  const c = ensureContext();
  if (!c) return;
  if (c.state === 'suspended') {
    c.resume().catch(() => {});
  }
  unlocked = true;
}

if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', unlock, { once: true });
  window.addEventListener('keydown', unlock, { once: true });
}

function schedulePluck() {
  if (!ctx || !musicBus || !playing) return;
  const now = ctx.currentTime;
  const freq = PENTATONIC_HZ[noteIndex % PENTATONIC_HZ.length];
  noteIndex = (noteIndex + 1) % PENTATONIC_HZ.length;

  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, now);

  env.gain.setValueAtTime(0.0001, now);
  env.gain.linearRampToValueAtTime(0.35, now + 0.02);
  env.gain.exponentialRampToValueAtTime(0.0001, now + 0.52);

  osc.connect(env);
  env.connect(musicBus);
  osc.start(now);
  osc.stop(now + 0.55);
}

function startDrone() {
  if (!ctx || !musicBus || droneOsc1) return;
  const now = ctx.currentTime;
  droneGain = ctx.createGain();
  droneGain.gain.setValueAtTime(0.12, now);
  droneGain.connect(musicBus);

  droneOsc1 = ctx.createOscillator();
  droneOsc1.type = 'sine';
  droneOsc1.frequency.setValueAtTime(DRONE_C3_HZ, now);
  droneOsc1.connect(droneGain);
  droneOsc1.start(now);

  droneOsc2 = ctx.createOscillator();
  droneOsc2.type = 'sine';
  droneOsc2.frequency.setValueAtTime(DRONE_G3_HZ, now);
  droneOsc2.connect(droneGain);
  droneOsc2.start(now);
}

function stopDroneAt(stopTime) {
  if (droneOsc1) {
    try { droneOsc1.stop(stopTime); } catch (e) {}
    droneOsc1 = null;
  }
  if (droneOsc2) {
    try { droneOsc2.stop(stopTime); } catch (e) {}
    droneOsc2 = null;
  }
  droneGain = null;
}

export function startMusic() {
  const c = ensureContext();
  if (!c) return;
  if (c.state === 'suspended') {
    c.resume().catch(() => {});
  }
  if (playing) return;
  playing = true;
  noteIndex = 0;

  const now = c.currentTime;
  musicBus.gain.cancelScheduledValues(now);
  musicBus.gain.setValueAtTime(Math.max(0.0001, musicBus.gain.value), now);
  musicBus.gain.linearRampToValueAtTime(1.0, now + 0.08);

  startDrone();
  schedulePluck();
  if (noteTimer) clearInterval(noteTimer);
  noteTimer = setInterval(schedulePluck, NOTE_INTERVAL_MS);
}

export function stopMusic() {
  if (noteTimer) {
    clearInterval(noteTimer);
    noteTimer = null;
  }
  playing = false;
  if (!ctx || !musicBus) return;
  const now = ctx.currentTime;
  musicBus.gain.cancelScheduledValues(now);
  musicBus.gain.setValueAtTime(musicBus.gain.value, now);
  musicBus.gain.linearRampToValueAtTime(0.0001, now + 0.15);
  stopDroneAt(now + 0.16);
}

export function playFreezeCue() {
  if (!ctx || !masterGain) return;
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(523.25, now); // C5 soft chime
  env.gain.setValueAtTime(0.0001, now);
  env.gain.linearRampToValueAtTime(0.30, now + 0.015);
  env.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
  osc.connect(env);
  env.connect(masterGain);
  osc.start(now);
  osc.stop(now + 0.48);
}

export function setMusicVolume(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return;
  currentVolume = Math.max(0, Math.min(1, n));
  if (!ctx || !masterGain) return;
  masterGain.gain.setValueAtTime(currentVolume, ctx.currentTime);
}
