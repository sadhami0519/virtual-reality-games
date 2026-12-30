// src/audio.js

const PENTATONIC_HZ = [523.25, 587.33, 659.25, 783.99, 880.00, 1046.50];
const MAX_SOUNDS_PER_SEC = 6;

let audioCtx = null;
let masterGain = null;
let volume = 0.25;
let initialized = false;
const soundTimestamps = [];

function clampVol(v) {
  return Math.max(0, Math.min(1, v));
}

function canPlayNow() {
  if (!audioCtx || audioCtx.state !== 'running') return false;
  const now = performance.now();
  while (soundTimestamps.length > 0 && now - soundTimestamps[0] > 1000) {
    soundTimestamps.shift();
  }
  if (soundTimestamps.length >= MAX_SOUNDS_PER_SEC) return false;
  soundTimestamps.push(now);
  return true;
}

function playPluck(freq, startTime) {
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, startTime);

  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.linearRampToValueAtTime(0.5, startTime + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.35);

  osc.connect(gain);
  gain.connect(masterGain);

  osc.start(startTime);
  osc.stop(startTime + 0.36);
}

export function initAudio() {
  if (initialized) return;
  initialized = true;

  if (typeof window === 'undefined') return;
  const params = new URLSearchParams(window.location.search);
  const volParam = parseFloat(params.get('vol'));
  if (!Number.isNaN(volParam)) {
    volume = clampVol(volParam);
  }

  function unlock() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) {
      if (!audioCtx) {
        audioCtx = new AudioCtx();
        masterGain = audioCtx.createGain();
        masterGain.gain.value = volume;
        masterGain.connect(audioCtx.destination);
      }
      if (audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
      }
    }
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  }

  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);
}

export function setVolume(v) {
  if (typeof v !== 'number' || Number.isNaN(v)) return;
  volume = clampVol(v);
  if (masterGain && audioCtx) {
    masterGain.gain.setValueAtTime(volume, audioCtx.currentTime);
  }
}

export function playHit(streak = 0) {
  if (!canPlayNow()) return;
  const idx = Math.min(Math.max(0, Math.floor(streak)), 5);
  playPluck(PENTATONIC_HZ[idx], audioCtx.currentTime);
}

export function playMilestone() {
  if (!canPlayNow()) return;
  const now = audioCtx.currentTime;
  playPluck(783.99, now);        // G5
  playPluck(1046.50, now + 0.12); // C6
}

export function playCue(freqHz = 520, seconds = 0.12) {
  if (!audioCtx || audioCtx.state !== 'running' || !masterGain) return;
  const now = audioCtx.currentTime;
  const dur = Math.max(0.03, Number(seconds) || 0.12);
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freqHz, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(0.08, now + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  osc.connect(gain);
  gain.connect(masterGain);
  osc.start(now);
  osc.stop(now + dur + 0.01);
}
