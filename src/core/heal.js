// src/core/heal.js
import { isTestMode } from './mode.js';
import { getActiveGame } from './gameRegistry.js';
import { getLifecycleState, enterGame } from './lifecycle.js';

const EXPLANATIONS = [
  ['screen.picture', 'The 3D scene rendered blank or too dark; check WebGL context, clear colour, and camera aspect.'],
  ['cycle.listeners', 'An event listener was attached more than once across runs; guard listeners behind a one-time flag or remove them in onStop.'],
  ['cycle.canvas', 'More than one WebGL canvas exists in the page; ensure initRenderer runs once through ensureAppBuilt().'],
  ['cycle.loopRatio', 'Multiple requestAnimationFrame render loops are running at once; keep a single loop inside lifecycle.js.'],
  ['cycle.countdown', 'The countdown overlay stayed visible after the game started; check clearCountdownTimer and countdownOverlay display.'],
  ['cycle.updates', 'The game update loop ran too few frames; check if the game is paused, blocked by portrait guard, or throwing in update().'],
  ['cycle.errors', 'A runtime JavaScript error occurred during the cycle; inspect window.__bqErrors for the stack trace.'],
  ['results.hidden', 'The results screen is covered by the 3D canvas or another overlay; raise resultsScreen z-index above the canvas.'],
  ['results.nan', 'A result row rendered NaN, undefined, or null; check division-by-zero or missing summary fields in getResultsSummary().'],
  ['results.downloads', 'A downloaded JSON or CSV file was missing required fields or rows; check logger.startSession and targetsToCSV/summaryToCSV.'],
  ['fault.hands', 'The game did not pause or show the hand-loss message when hand data stopped; check __handLast and __autoPaused.'],
  ['fault.lean', 'The lean game did not pause when orientation sensors went inactive; check getLean().active handling.'],
  ['fault.socket', 'The WebSocket tracker connection did not recover cleanly after dropping; check reconnectTimer in handInput.js.'],
  ['screen.theme', 'The scenery theme did not match the active game; check setTheme(def.theme) in enterGame().'],
  ['nav.abort', 'The navigation or two-press Back abort flow did not return cleanly to home or log aborted.'],
];

export const KNOWN_FAILURES = EXPLANATIONS.map(([id]) => id);

export function explain(checkIdPrefix) {
  const key = String(checkIdPrefix || '');
  for (const [prefix, msg] of EXPLANATIONS) {
    if (key === prefix || key.startsWith(prefix) || prefix.startsWith(key)) {
      return msg;
    }
  }
  return 'An unexpected check failed; open the test panel or report JSON for details.';
}

let healerStarted = false;

export function startHealer() {
  if (healerStarted || typeof window === 'undefined' || typeof document === 'undefined') return;
  healerStarted = true;

  const warn = (...args) => {
    if (isTestMode()) console.warn('[heal]', ...args);
  };

  setInterval(() => {
    const active = getActiveGame();
    const st = active && typeof active.getState === 'function' ? active.getState() : null;
    const sessionRunning = Boolean(st && st.startTime);
    const countdownActive = typeof window.__countdown === 'number';

    // (a) Hide stray play overlays when no session or countdown is active
    if (!sessionRunning && !countdownActive) {
      for (const id of ['pauseOverlay', 'handMsg', 'helperBar', 'countdownOverlay']) {
        const el = document.getElementById(id);
        if (el && el.style.display !== 'none') {
          el.style.display = 'none';
          warn('hid stray overlay:', id);
        }
      }
    }

    // (b) Ensure visible results screen sits above canvas at screen centre
    const results = document.getElementById('resultsScreen');
    if (results && results.style.display !== 'none') {
      const topEl = document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2);
      if (topEl && !results.contains(topEl)) {
        results.style.zIndex = '4000';
        warn('raised resultsScreen z-index to 4000');
      }
    }

    // (c) Remove duplicate canvases and reload
    const canvases = document.querySelectorAll('canvas');
    if (canvases.length > 1) {
      for (let i = 0; i < canvases.length - 1; i++) {
        canvases[i].remove();
      }
      warn('removed duplicate canvas, reloading');
      window.location.reload();
      return;
    }

    // (d) Show active game holder if hidden while a session runs
    if (sessionRunning && active) {
      const lc = getLifecycleState();
      if (lc.holderVisible && lc.holderVisible[active.id] === false) {
        enterGame(active.id);
        warn('restored hidden holder for', active.id);
      }
    }
  }, 2000);
}
