// src/core/diagnostics.js
import * as THREE from 'three';
import { getActiveGame } from './gameRegistry.js';
import { isSimulated, isCalibrated, getFlipFlags, getOrientationStats } from './lean.js';
import { getHandLast, getHandInputFlags, sendMessage } from './handInput.js';
import { getAlign } from './alignment.js';
import { getFlag } from './params.js';
import logger from './logger.js';
import { getLifecycleState, resetAll, restart } from './lifecycle.js';

function testLocalStorage() {
  try {
    const key = '__bq_ls_check__';
    localStorage.setItem(key, '1');
    const val = localStorage.getItem(key);
    localStorage.removeItem(key);
    return val === '1';
  } catch (e) {
    return false;
  }
}

export function initDiagnostics(deps = {}) {
  const { renderer = null } = deps;

  function selfCheck() {
    const now = performance.now();
    const game = getActiveGame();
    const st = game && typeof game.getState === 'function' ? game.getState() : null;
    const orient = getOrientationStats();
    const flips = getFlipFlags();
    const handLast = getHandLast();
    const handFlags = getHandInputFlags();

    const report = {
      threeRevision: `r${THREE.REVISION}`,
      outputColorSpace: renderer ? renderer.outputColorSpace : 'unknown',
      hasWebGL: Boolean(renderer && typeof renderer.getContext === 'function' && renderer.getContext()),
      activeGameId: game ? game.id : 'none',
      score: st ? st.score : null,
      remaining: st && typeof st.remaining === 'number' ? Number(st.remaining.toFixed(1)) : null,
      paused: Boolean(st?.paused || window.__gamePaused || window.__autoPaused),
      orientationCount: orient.count,
      secSinceOrientation: orient.lastMs ? Number(((now - orient.lastMs) / 1000).toFixed(2)) : null,
      leanMode: isSimulated() ? 'simulated' : 'sensor',
      leanCalibrated: isCalibrated(),
      flipx: flips.flipx,
      flipy: flips.flipy,
      handStatus: window.__handStatus || 'unknown',
      secSinceHandL: handLast.L ? Number(((now - handLast.L) / 1000).toFixed(2)) : null,
      secSinceHandR: handLast.R ? Number(((now - handLast.R) / 1000).toFixed(2)) : null,
      handSinkRegistered: handFlags.hasSink ? 'yes' : 'no',
      mirror: handFlags.mirror,
      swap: handFlags.swap,
      alignment: JSON.stringify(getAlign()),
      localStorageOk: testLocalStorage(),
      loggingActive: Boolean(logger.getSessionData()),
      lifecycle: getLifecycleState(),
    };

    console.table(report);
    return report;
  }

  if (typeof window !== 'undefined') {
    window.__bq = { selfCheck, resetAll, restart };
    window.addEventListener('hand-cmd', (e) => {
      if (e.detail && e.detail.cmd === 'report') {
        const result = selfCheck();
        const safe = JSON.parse(JSON.stringify(result));
        safe.errors = Array.isArray(window.__bqErrors) ? window.__bqErrors.slice(-20) : [];
        safe.url = window.location ? window.location.href : '';
        safe.userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : '';
        sendMessage({ type: 'report', data: safe });
      }
    });
    if (getFlag('debug')) {
      window.addEventListener('keydown', (e) => {
        if (e.key === 'F9') {
          selfCheck();
        }
      });
    }
  }

  return { selfCheck };
}
