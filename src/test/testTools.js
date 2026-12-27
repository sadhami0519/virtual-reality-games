// src/test/testTools.js
import { getActiveGame } from '../core/gameRegistry.js';
import { getHandLast } from '../core/handInput.js';
import { isSimulated, isCalibrated } from '../core/lean.js';
import { initInstruments } from './instruments.js';

export function initTestTools() {
  if (typeof window === 'undefined') return;
  if (window.__bqTestToolsInitialized) return;
  window.__bqTestToolsInitialized = true;
  initInstruments();
  if (typeof window !== 'undefined' && window.location) {
    const p = new URLSearchParams(window.location.search);
    if (p.get('phonecheck') === '1' || p.get('audit') === '1') {
      import('./phoneCheck.js').then((m) => m.initPhoneCheck());
    }
  }

  window.__bqFault = {
    hands: false,
    lean: false,
    socket: false,
    slow: false,
  };

  let fps = 0;
  let frameCount = 0;
  let lastFpsMs = performance.now();
  function countFrame() {
    frameCount += 1;
    const now = performance.now();
    if (now - lastFpsMs >= 500) {
      fps = Math.round((frameCount * 1000) / (now - lastFpsMs));
      frameCount = 0;
      lastFpsMs = now;
    }
    requestAnimationFrame(countFrame);
  }
  requestAnimationFrame(countFrame);

  const panel = document.createElement('div');
  panel.id = 'bqTestPanel';
  panel.style.cssText = 'position:fixed;top:24px;left:8px;z-index:1001;background:rgba(15,23,30,0.88);color:#F4F1EA;font:12px/1.4 monospace;padding:8px 10px;border:1px solid #3FB8AF;border-radius:6px;max-width:340px;display:none;pointer-events:none;white-space:pre-wrap;';
  document.body.appendChild(panel);

  let panelVisible = false;

  function updatePanel() {
    if (!panelVisible) return;
    const now = performance.now();
    const game = getActiveGame();
    const st = game && typeof game.getState === 'function' ? game.getState() : null;
    const handLast = getHandLast();
    const secL = handLast && handLast.L ? ((now - handLast.L) / 1000).toFixed(1) : '—';
    const secR = handLast && handLast.R ? ((now - handLast.R) / 1000).toFixed(1) : '—';
    const faults = Object.entries(window.__bqFault || {})
      .filter(([, v]) => v)
      .map(([k]) => k);

    panel.textContent = [
      `Game: ${game ? game.id : 'none'} | Lvl: ${st?.level ?? '—'} | FPS: ${fps}`,
      `State: score=${st?.score ?? 0} rem=${typeof st?.remaining === 'number' ? st.remaining.toFixed(1) : '—'} paused=${Boolean(st?.paused || window.__gamePaused)}`,
      `Hands: ${window.__handStatus || 'unknown'} | L:${secL}s R:${secR}s | Ignored:${window.__handIgnored || 0}`,
      `Lean: ${isSimulated() ? 'simulated' : 'sensor'} | Calib:${isCalibrated()}`,
      `Faults: ${faults.length ? faults.join(', ') : 'none'}`,
      'Keys: [T]Panel [H]Hands [G]Lean [W]WS [F]Slow [N]SkipCD [Y]Report',
      'Z: run the tour (starts every game by itself)',
      '?displaycheck=1: phone display report',
      '?phonecheck=1: 12-step phone check',
      'U: run everything (or ?runall=1)',
      'window.__bqInst: picture check, census, audit',
    ].join('\n');
  }

  setInterval(updatePanel, 250);

  function buildAndCopyReport() {
    const base = window.__bq && typeof window.__bq.selfCheck === 'function'
      ? window.__bq.selfCheck()
      : {};
    const report = {
      ...JSON.parse(JSON.stringify(base)),
      errors: Array.isArray(window.__bqErrors) ? window.__bqErrors.slice(-20) : [],
      url: window.location ? window.location.href : '',
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
    };
    const json = JSON.stringify(report, null, 2);
    console.log('[testTools] report:', json);
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(json).catch(() => {});
    }
  }

  window.addEventListener('keydown', (e) => {
    const tag = (e.target && e.target.tagName ? e.target.tagName : '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    const k = (e.key || '').toUpperCase();
    if (k === 'T') {
      panelVisible = !panelVisible;
      panel.style.display = panelVisible ? 'block' : 'none';
      if (panelVisible) updatePanel();
    } else if (k === 'H') {
      window.__bqFault.hands = !window.__bqFault.hands;
      updatePanel();
    } else if (k === 'G') {
      window.__bqFault.lean = !window.__bqFault.lean;
      updatePanel();
    } else if (k === 'W') {
      window.__bqFault.socket = !window.__bqFault.socket;
      updatePanel();
    } else if (k === 'F') {
      window.__bqFault.slow = !window.__bqFault.slow;
      updatePanel();
    } else if (k === 'N') {
      window.__countdown = 0;
      const cd = document.getElementById('countdownOverlay');
      if (cd && cd.style.display !== 'none') cd.style.display = 'none';
    } else if (k === 'Y') {
      buildAndCopyReport();
    } else if (k === 'Z') {
      import('./tour.js').then((m) => m.startTour());
    } else if (k === 'U') {
      import('./runAll.js').then((m) => m.startRunAll());
    }
  });
}
