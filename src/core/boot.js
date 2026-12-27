// src/core/boot.js
import { filterSearch } from './modeLogic.js';

const isClinic = Boolean(import.meta.env && import.meta.env.VITE_CLINIC);

let testMode = false;
if (typeof window !== 'undefined' && window.location) {
  const params = new URLSearchParams(window.location.search);
  const testParam = params.get('test');
  if (testParam === '0') {
    try { sessionStorage.removeItem('bqTest'); } catch (e) {}
  }
  let stored = false;
  try {
    stored = sessionStorage.getItem('bqTest') === '1';
  } catch (e) {}

  testMode = !isClinic && (testParam === '1' || stored);
  try {
    if (testMode) sessionStorage.setItem('bqTest', '1');
    else sessionStorage.removeItem('bqTest');
  } catch (e) {}

  window.__bqTestMode = testMode;

  if (!import.meta.env.VITE_CLINIC && testMode) {
    const listeners = { window: {}, document: {}, body: {}, documentElement: {} };
    window.__bqListeners = listeners;
    const origAdd = EventTarget.prototype.addEventListener;
    const origRemove = EventTarget.prototype.removeEventListener;
    const bucketFor = (t) => {
      if (t === window) return 'window';
      if (t === document) return 'document';
      if (typeof document !== 'undefined') {
        if (t === document.body) return 'body';
        if (t === document.documentElement) return 'documentElement';
      }
      return null;
    };

    EventTarget.prototype.addEventListener = function wrappedAdd(type, fn, opts) {
      const key = bucketFor(this);
      if (key) {
        const b = listeners[key];
        b[type] = (b[type] || 0) + 1;
      }
      return origAdd.call(this, type, fn, opts);
    };
    EventTarget.prototype.removeEventListener = function wrappedRemove(type, fn, opts) {
      const key = bucketFor(this);
      if (key) {
        const b = listeners[key];
        if (b[type]) b[type] = Math.max(0, b[type] - 1);
      }
      return origRemove.call(this, type, fn, opts);
    };

    const intervals = new Set();
    window.__bqIntervals = intervals;
    const origSetInterval = window.setInterval;
    const origClearInterval = window.clearInterval;
    window.setInterval = function wrappedSetInterval(...args) {
      const id = origSetInterval.apply(window, args);
      intervals.add(id);
      return id;
    };
    window.clearInterval = function wrappedClearInterval(id) {
      intervals.delete(id);
      return origClearInterval.call(window, id);
    };
  }

  if (!testMode && window.history && typeof window.history.replaceState === 'function') {
    const filtered = filterSearch(window.location.search, false);
    if (filtered !== window.location.search) {
      window.history.replaceState(null, '', window.location.pathname + filtered + window.location.hash);
    }
  }
}
