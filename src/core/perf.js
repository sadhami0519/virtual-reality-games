// src/core/perf.js
import { setLite } from './scenery.js';
import logger from './logger.js';
import { isTestMode } from './mode.js';

let rendererRef = null;
let warmupMs = 0;
let windowMs = 0;
let frameCount = 0;
let perfStep = 0;

export function initPerf(renderer) {
  rendererRef = renderer || null;
  warmupMs = 0;
  windowMs = 0;
  frameCount = 0;
  perfStep = 0;
}

export function tickPerf(dtMs) {
  if (!rendererRef || typeof dtMs !== 'number' || dtMs <= 0) return;
  const clampedDt = Math.min(dtMs, 200);

  if (warmupMs < 2000) {
    warmupMs += clampedDt;
    return;
  }

  windowMs += clampedDt;
  frameCount += 1;

  if (windowMs < 3000) return;

  const avgMs = frameCount > 0 ? windowMs / frameCount : 0;
  windowMs = 0;
  frameCount = 0;

  if (avgMs > 22 && perfStep < 3) {
    perfStep += 1;
    if (perfStep === 1) {
      rendererRef.setPixelRatio(1.0);
    } else if (perfStep === 2) {
      rendererRef.setPixelRatio(0.75);
    } else if (perfStep === 3) {
      setLite(true);
    }

    if (logger.getSessionData()) {
      logger.addEvent({ type: 'perfStep', step: perfStep, avgMs: Number(avgMs.toFixed(1)) });
    }
    if (isTestMode()) {
      console.info('[perf] perfStep', perfStep, 'avgMs=', avgMs.toFixed(1));
    }
  }
}
