import './core/boot.js';
console.log('Fruit Slice loaded');

import { initUI } from './ui.js';
import { initHelperBar } from './core/helperBar.js';
import './games/fruitSlice/index.js';
import './games/leanLight/index.js';
import './games/runner/index.js';
import './games/musicalStatues/index.js';
import { isTestMode } from './core/mode.js';
import { ensureAppBuilt } from './core/lifecycle.js';
import { startHealer } from './core/heal.js';
import { getHeadDebug } from './core/head.js';

if (!import.meta.env.VITE_CLINIC && isTestMode()) {
    let instrumentsMod = null;
  import('./test/instruments.js').then((m) => { instrumentsMod = m; });
  import('./test/testTools.js').then((m) => m.initTestTools());
  window.__bqFrames = 0;
  window.__bqAfterRender = (renderer, scene, camera) => {
    window.__bqRenderer = renderer;
    window.__bqScene = scene;
    window.__bqCamera = camera;
    window.__bqFrames = (window.__bqFrames || 0) + 1;
    if (typeof window.__bqFrameRequest === 'function' && instrumentsMod) {
      const resolve = window.__bqFrameRequest;
      window.__bqFrameRequest = null;
      resolve(instrumentsMod.sampleStereoPixels(renderer));
    }
  };
  try {
    if (sessionStorage.getItem('bqTour')) import('./test/tour.js').then((m) => m.resumeTour());
    if (sessionStorage.getItem('bqRunAll') || new URLSearchParams(window.location.search).get('runall') === '1') {
      import('./test/runAll.js').then((m) => m.resumeRunAll());
    }
  } catch (e) {}
}

// Debug overlay (shown when ?debug=1)
let debugOverlay = null;
if (new URLSearchParams(window.location.search).has('debug')) {
  debugOverlay = document.createElement('div');
  debugOverlay.id = 'debugOverlay';
  debugOverlay.style.position = 'fixed';
  debugOverlay.style.bottom = '0';
  debugOverlay.style.left = '0';
  debugOverlay.style.background = 'rgba(0,0,0,0.7)';
  debugOverlay.style.color = '#0f0';
  debugOverlay.style.fontSize = '0.7rem';
  debugOverlay.style.padding = '2px';
  debugOverlay.style.zIndex = '999';
  document.body.appendChild(debugOverlay);
  new MutationObserver(() => {
    const txt = debugOverlay.textContent || '';
    if (txt && !txt.includes('orient:')) debugOverlay.textContent = `${txt} | ${getHeadDebug()}`;
  }).observe(debugOverlay, { childList: true, characterData: true, subtree: true });
}

// Global error display (always visible, small text at top)
const errorOverlay = document.createElement('div');
errorOverlay.id = 'errorOverlay';
errorOverlay.style.position = 'fixed';
errorOverlay.style.top = '0';
errorOverlay.style.left = '0';
errorOverlay.style.width = '100%';
errorOverlay.style.background = 'rgba(255,0,0,0.8)';
errorOverlay.style.color = '#fff';
errorOverlay.style.fontSize = '0.8rem';
errorOverlay.style.padding = '2px';
errorOverlay.style.zIndex = '1000';
errorOverlay.style.display = 'none';
document.body.appendChild(errorOverlay);

window.__bqErrors = [];
const loadingEl = document.getElementById('loading');
if (loadingEl) {
  setTimeout(() => {
    const el = document.getElementById('loading');
    if (el) el.textContent = 'Still loading... please wait';
  }, 8000);
}
function pushBqError(text) {
  window.__bqErrors.push(text);
  if (window.__bqErrors.length > 20) window.__bqErrors.shift();
}

window.onerror = function(msg, src, line, col, err) {
  const text = `Error: ${msg} (${src}:${line}:${col})`;
  pushBqError(text);
  errorOverlay.textContent = text;
  errorOverlay.style.display = 'block';
};
window.addEventListener('unhandledrejection', e => {
  const text = `Unhandled Promise Rejection: ${e.reason} | ${(e.reason && e.reason.stack ? e.reason.stack : '').split('\n').slice(0, 4).join(' | ')}`;
  pushBqError(text);
  errorOverlay.textContent = text;
  errorOverlay.style.display = 'block';
});

// Timing diagnostics (?debug=1)
const timingDebug = new URLSearchParams(window.location.search).get('debug') === '1';
let timingStartMs = null;
const timingLogged = new Set();
window.__logTiming = function logTiming(label) {
  if (!timingDebug) return;
  if (timingStartMs === null) timingStartMs = performance.now();
  if (timingLogged.has(label)) return;
  timingLogged.add(label);
  console.log(`[timing] ${label} +${(performance.now() - timingStartMs).toFixed(1)} ms`);
};

async function start() {
  const res = await ensureAppBuilt();
  startHealer();
  return res;
}

window.addEventListener('load', () => {
  initUI();
  initHelperBar();
  start();
});
window.addEventListener('load', () => {
  setTimeout(() => {
    const el = document.getElementById('loading');
    if (el) el.remove();
  }, 300);
});