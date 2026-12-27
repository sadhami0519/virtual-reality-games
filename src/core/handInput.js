// src/handInput.js
/**
 * Hand input module – connects to a WebSocket that streams hand data.
 * It parses messages, applies optional mirroring, calibration, smoothing
 * (One Euro filter), and forwards the positions to the game via
 * `window.setHandPosition(hand, nx, ny)`.
 *
 * It also handles command messages (pause, resume, stop, recenter)
 * by dispatching the same DOM events the UI already listens for.
 *
 * Connection status ("connecting", "connected", "disconnected") is stored
 * in `window.__handStatus` for the UI to display.
 */
import { getFlag } from './params.js';
import { isTestMode } from './mode.js';

// ----- One Euro filter implementation (lightweight) -----
class OneEuroFilter {
  constructor(freq = 60, minCutoff = 1.0, beta = 0.0, dcutoff = 1.0) {
    this.freq = freq;
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dcutoff = dcutoff;
    this.xPrev = null;
    this.dxPrev = null;
    this.lastTime = null;
  }
  alpha(cutoff) {
    const te = 1.0 / this.freq;
    const tau = 1.0 / (2 * Math.PI * cutoff);
    return 1.0 / (1.0 + tau / te);
  }
  filter(value, timestamp) {
    if (this.lastTime === null) {
      this.lastTime = timestamp;
      this.xPrev = value;
      this.dxPrev = 0;
      return value;
    }

    // ms → s, clamped so we never divide by zero and a long
    // pause (tab switch, etc.) doesn't blow up the frequency estimate.
    const dt = Math.max(1e-3, (timestamp - this.lastTime) / 1000);
    this.freq = 1 / dt;
    this.lastTime = timestamp;

    // Estimate the derivative of the signal.
    const dx = (value - this.xPrev) * this.freq;
    const alphaD = this.alpha(this.dcutoff);
    const dxHat = this.dxPrev + alphaD * (dx - this.dxPrev);

    // Compute the cutoff frequency.
    const cutoff = this.minCutoff + this.beta * Math.abs(dxHat);
    const alpha = this.alpha(cutoff);

    const xHat = this.xPrev + alpha * (value - this.xPrev);
    this.xPrev = xHat;
    this.dxPrev = dxHat;
    return xHat;
  }
}

// ----- Configuration constants -----
const CONFIG = {
  // WebSocket URL – may be overridden by ?ws= parameter.
  getWsUrl() {
    const params = new URLSearchParams(window.location.search);
    if (params.has('ws')) return params.get('ws');
    const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
    return `${proto}://${window.location.host}/ws`;
  },
  mirrorX: false, // flip X axis if true
  // Calibration ranges – raw hand data normalised to 0‑1 after stretching.
  calibrate: {
    xMin: 0.15,
    xMax: 0.85,
    yMin: 0.20,
    yMax: 0.80,
  },
  // One Euro filter params per hand (defaults give gentle smoothing).
  filter: {
    minCutoff: 1.0,
    beta: 0.1,
  },
  // Time thresholds (ms)
  timeouts: {
    fade: 300,
    autoPause: 1000,
  },
};

// ----- State -----
// One filter per hand AND per axis. Sharing one filter between X and Y
// corrupts the filter state (xPrev / dxPrev / lastTime).
function createHandFilters() {
  return {
    x: new OneEuroFilter(60, CONFIG.filter.minCutoff, CONFIG.filter.beta),
    y: new OneEuroFilter(60, CONFIG.filter.minCutoff, CONFIG.filter.beta),
  };
}

const filters = {
  L: createHandFilters(),
  R: createHandFilters(),
};

let socket = null;
let backoff = 1000; // start at 1 s
let reconnectTimer = null;

// Hand-sink registry (replaces direct window.__game / window.setHandPosition coupling)
const handLast = { L: 0, R: 0 };
let handSink = null;

export function registerHandSink(sink) {
  handSink = sink || null;
}

export function getHandLast() {
  return handLast;
}

export function sendMessage(obj) {
  if (socket && socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify(obj));
  }
}

export function getHandInputFlags() {
  return {
    mirror: getFlag('mirror') || CONFIG.mirrorX,
    swap: getFlag('swap'),
    hasSink: Boolean(handSink),
  };
}

function updateStatus(status) {
  window.__handStatus = status; // UI polls this value
}

function computeCalibrated(v, min, max) {
  // stretch raw range to 0‑1 and clamp.
  const stretched = (v - min) / (max - min);
  return Math.min(1, Math.max(0, stretched));
}

function handleHandMessage(msg) {
  if (window.__bqFault?.hands) return;
  const source = msg.source === 'tracker' ? 'tracker' : (msg.source === 'mock' ? 'mock' : 'none');
  if (!isTestMode() && source !== 'tracker') {
    window.__handIgnored = (window.__handIgnored || 0) + 1;
    return;
  }

  const { hand, x, y, mirrorX = CONFIG.mirrorX } = msg;
  if (!hand || typeof x !== 'number' || typeof y !== 'number') return; // malformed
  if (hand !== 'L' && hand !== 'R') return; // unknown hand — don't crash on filters[hand]
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  window.__lastHandSource = source;

  // Apply optional mirroring (?mirror=1 or CONFIG.mirrorX) and ?swap=1.
  const effectiveMirror = getFlag('mirror') || mirrorX;
  const effectiveHand = getFlag('swap') ? (hand === 'L' ? 'R' : 'L') : hand;
  const mx = effectiveMirror ? 1 - x : x;
  // Calibration & clamping.
  const cx = computeCalibrated(mx, CONFIG.calibrate.xMin, CONFIG.calibrate.xMax);
  const cy = computeCalibrated(y, CONFIG.calibrate.yMin, CONFIG.calibrate.yMax);

  // Smoothing — use ONE timestamp for both axes.
  const now = performance.now();
  const fx = filters[effectiveHand].x.filter(cx, now);
  const fy = filters[effectiveHand].y.filter(cy, now);

  // Forward to registered hand sink (and keep compatibility aliases).
  handLast[effectiveHand] = performance.now();
  window.__handLast = handLast;
  if (handSink && typeof handSink.setHandPosition === 'function') {
    handSink.setHandPosition(effectiveHand, fx, fy);
  } else if (typeof window.setHandPosition === 'function') {
    window.setHandPosition(effectiveHand, fx, fy);
  }
}

function handleCmdMessage(msg) {
  const { cmd } = msg;
  if (!cmd) return;
  const allowed = ['pause', 'resume', 'stop', 'recenter', 'back', 'report'];
  if (!allowed.includes(cmd)) return;
  const ev = new CustomEvent('hand-cmd', { detail: { cmd } });
  window.dispatchEvent(ev);
}

function parseMessage(data) {
  try {
    const obj = JSON.parse(data);
    if (obj.type === 'hand') {
      handleHandMessage(obj);
    } else if (obj.type === 'cmd') {
      handleCmdMessage(obj);
    }
    // ignore unknown types silently.
  } catch (e) {
    // malformed JSON – ignore, but don't swallow programming errors silently
    // in development. Uncomment if you want to see bad payloads:
    // console.warn('[handInput] malformed message', e);
  }
}

function connect() {
  if (window.__bqFault?.socket) return;
  // Don't stack up sockets / timers if connect() is called twice.
  if (socket && (socket.readyState === WebSocket.CONNECTING || socket.readyState === WebSocket.OPEN)) {
    return;
  }
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }

  updateStatus('connecting');
  const url = CONFIG.getWsUrl();
  socket = new WebSocket(url);

  socket.addEventListener('open', () => {
    backoff = 1000; // reset backoff on success
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    updateStatus('connected');
  });

  socket.addEventListener('message', (e) => parseMessage(e.data));

  socket.addEventListener('close', () => {
    updateStatus('disconnected');
    socket = null;
    if (window.__bqFault?.socket) return;
    // schedule reconnect with exponential back‑off (capped at 5 s)
    const delay = Math.min(backoff, 5000);
    backoff *= 2;
    if (reconnectTimer) clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(connect, delay);
  });

  socket.addEventListener('error', () => {
    // error leads to close event – no extra handling needed.
  });
}

export function initHandInput() {
  // Avoid double‑initialisation if called multiple times.
  if (window.__handInputInitialized) return;
  window.__handInputInitialized = true;
  connect();
  setInterval(() => { if (window.__bqFault?.socket && socket) socket.close(); else if (!window.__bqFault?.socket && !socket && !reconnectTimer) connect(); }, 300);

  // Respond to command events by invoking the existing UI functions.
  window.addEventListener('hand-cmd', (e) => {
    const { cmd } = e.detail;
    const overlay = document.getElementById('pauseOverlay');

    if (cmd === 'pause') {
      // Toggle pause flag (same as pressing P)
      window.__gamePaused = true;
      if (overlay) overlay.style.display = 'flex';
    } else if (cmd === 'resume') {
      window.__gamePaused = false;
      if (overlay) overlay.style.display = 'none';
    } else if (cmd === 'stop') {
      const state = (handSink && typeof handSink.getState === 'function' ? handSink.getState() : null) ?? {};
      const ev = new CustomEvent('gameover', {
        detail: {
          score: state.score ?? 0,
          hits: state.hits ?? 0,
          missed: state.missed ?? 0,
        },
      });
      window.dispatchEvent(ev);
    } else if (cmd === 'recenter') {
      if (typeof window.recenterHead === 'function') window.recenterHead();
    }
  });
}

// Export helpers for unit testing (no runtime impact).
export { OneEuroFilter, CONFIG, computeCalibrated, handleHandMessage, handleCmdMessage, parseMessage, connect };