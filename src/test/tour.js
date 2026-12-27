// src/test/tour.js
import { listGames, getActiveGame } from '../core/gameRegistry.js';
import { handleHandMessage } from '../core/handInput.js';
import { isFatalShown } from '../core/bootGuard.js';

const TOUR_KEY = 'bqTour';

function buildTourUrl(gameId) {
  return `?test=1&game=${encodeURIComponent(gameId)}&autostart=1&countdown=1&duration=25&sim=1&tour=1`;
}

function showTourReport(results) {
  const overlay = document.createElement('div');
  overlay.id = 'bqTourReport';
  overlay.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;z-index:3500;background:#1F2A33;color:#F4F1EA;font-family:system-ui,sans-serif;padding:24px;box-sizing:border-box;overflow:auto;display:flex;flex-direction:column;align-items:center;gap:16px;';

  const rowsHtml = results.map((r) => {
    const color = r.pass ? '#5FA052' : '#E0525C';
    return `<tr>
      <td style="padding:8px 12px;border:1px solid #4E5C7E;">${r.id}</td>
      <td style="padding:8px 12px;border:1px solid #4E5C7E;font-weight:bold;color:${color};">${r.pass ? 'PASS' : 'FAIL'}</td>
      <td style="padding:8px 12px;border:1px solid #4E5C7E;">${r.updates}</td>
      <td style="padding:8px 12px;border:1px solid #4E5C7E;">${r.errors}</td>
      <td style="padding:8px 12px;border:1px solid #4E5C7E;">${r.fps}</td>
      <td style="padding:8px 12px;border:1px solid #4E5C7E;">${r.triangles}</td>
      <td style="padding:8px 12px;border:1px solid #4E5C7E;">${r.firstError || '—'}</td>
    </tr>`;
  }).join('');

  overlay.innerHTML = `<h2 style="margin:0;">Tour Report</h2>
    <table style="border-collapse:collapse;font-size:15px;">
      <thead>
        <tr style="background:#2F4858;">
          <th style="padding:8px 12px;border:1px solid #4E5C7E;">Game</th>
          <th style="padding:8px 12px;border:1px solid #4E5C7E;">Result</th>
          <th style="padding:8px 12px;border:1px solid #4E5C7E;">Updates</th>
          <th style="padding:8px 12px;border:1px solid #4E5C7E;">Errors</th>
          <th style="padding:8px 12px;border:1px solid #4E5C7E;">FPS</th>
          <th style="padding:8px 12px;border:1px solid #4E5C7E;">Triangles</th>
          <th style="padding:8px 12px;border:1px solid #4E5C7E;">First Error</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>
    <div style="display:flex;gap:12px;">
      <button id="tourCopyBtn" style="font-size:18px;padding:10px 20px;cursor:pointer;background:#3FB8AF;color:#1F2A33;border:none;border-radius:8px;font-weight:bold;">Copy table</button>
      <button id="tourBackBtn" style="font-size:18px;padding:10px 20px;cursor:pointer;background:#F4F1EA;color:#1F2A33;border:none;border-radius:8px;font-weight:bold;">Back</button>
    </div>`;

  document.body.appendChild(overlay);

  const copyBtn = document.getElementById('tourCopyBtn');
  if (copyBtn) {
    copyBtn.addEventListener('click', () => {
      const header = 'Game\tResult\tUpdates\tErrors\tFPS\tTriangles\tFirst Error';
      const lines = results.map((r) => `${r.id}\t${r.pass ? 'PASS' : 'FAIL'}\t${r.updates}\t${r.errors}\t${r.fps}\t${r.triangles}\t${r.firstError || ''}`);
      const tsv = [header, ...lines].join('\n');
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard.writeText(tsv).catch(() => {});
      }
      console.log('[tour] results:\n' + tsv);
    });
  }

  const backBtn = document.getElementById('tourBackBtn');
  if (backBtn) {
    backBtn.addEventListener('click', () => {
      try { sessionStorage.removeItem(TOUR_KEY); } catch (e) {}
      window.location.href = '?test=1';
    });
  }
}

export function startTour() {
  const ids = listGames().map((g) => g.id);
  if (ids.length === 0) return;
  const state = { ids, index: 0, results: [] };
  try { sessionStorage.setItem(TOUR_KEY, JSON.stringify(state)); } catch (e) {}
  window.location.href = buildTourUrl(ids[0]);
}

export function resumeTour() {
  let state = null;
  try {
    const raw = sessionStorage.getItem(TOUR_KEY);
    if (raw) state = JSON.parse(raw);
  } catch (e) {}
  if (!state || !Array.isArray(state.ids)) return;

  if (state.index >= state.ids.length) {
    showTourReport(state.results || []);
    return;
  }

  const gameId = state.ids[state.index];
  const initialErrCount = Array.isArray(window.__bqErrors) ? window.__bqErrors.length : 0;
  let started = false;
  let driveStartMs = 0;
  let frames = 0;
  let rafId = null;
  let driveTimer = null;

  function finishGameRun() {
    if (driveTimer) { clearInterval(driveTimer); driveTimer = null; }
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    window.__bqSimLean = null;

    const active = getActiveGame();
    const st = active && typeof active.getState === 'function' ? active.getState() : null;
    const stats = window.__bqRenderStats || { updates: 0, calls: 0, triangles: 0 };
    const allErrors = Array.isArray(window.__bqErrors) ? window.__bqErrors : [];
    const newErrors = allErrors.slice(initialErrCount);
    const fatal = isFatalShown();
    const startTimeSet = Boolean(st && st.startTime);
    const elapsedSec = Math.max(0.1, (performance.now() - driveStartMs) / 1000);
    const avgFps = Math.round(frames / elapsedSec);

    const pass = !fatal && newErrors.length === 0 && stats.updates >= 300 && startTimeSet && stats.calls > 3;
    let firstError = '';
    if (!pass) {
      if (newErrors.length > 0) firstError = newErrors[0];
      else if (fatal) firstError = 'Fatal screen shown';
      else if (!startTimeSet) firstError = 'startTime not set';
      else if (stats.updates < 300) firstError = `updates ${stats.updates} < 300`;
      else if (stats.calls <= 3) firstError = `render calls ${stats.calls} <= 3`;
    }

    if (active && typeof active.onStop === 'function') {
      try { active.onStop(); } catch (e) {}
    }

    state.results.push({
      id: gameId,
      pass,
      updates: stats.updates,
      score: st?.score ?? 0,
      level: st?.level ?? 0,
      errors: newErrors.length,
      fps: avgFps,
      triangles: stats.triangles,
      firstError,
    });
    state.index += 1;
    try { sessionStorage.setItem(TOUR_KEY, JSON.stringify(state)); } catch (e) {}

    if (state.index < state.ids.length) {
      window.location.href = buildTourUrl(state.ids[state.index]);
    } else {
      showTourReport(state.results);
    }
  }

  function startDriving() {
    if (started) return;
    started = true;
    driveStartMs = performance.now();

    function countFrame() {
      frames += 1;
      rafId = requestAnimationFrame(countFrame);
    }
    rafId = requestAnimationFrame(countFrame);

    let angle = 0;
    let lastLx = 0.75;
    let lastLy = 0.5;
    let lastRx = 0.25;
    let lastRy = 0.5;

    driveTimer = setInterval(() => {
      const elapsedSec = (performance.now() - driveStartMs) / 1000;
      if (elapsedSec >= 15 || isFatalShown()) {
        finishGameRun();
        return;
      }

      const active = getActiveGame();
      if (active && active.needsLean) {
        window.__bqSimLean = {
          x: 0.8 * Math.sin(elapsedSec * 0.8),
          y: 0.8 * Math.sin(elapsedSec * 1.6),
        };
      }
      if (!active || active.needsHands !== false) {
        const moving = Math.floor(elapsedSec / 2) % 2 === 0;
        if (moving) {
          angle += 0.12;
          lastLx = 0.5 + 0.25 * Math.cos(angle);
          lastLy = 0.5 + 0.25 * Math.sin(angle);
          lastRx = 0.5 + 0.25 * Math.cos(angle + Math.PI);
          lastRy = 0.5 + 0.25 * Math.sin(angle + Math.PI);
        }
        const now = Date.now();
        handleHandMessage({ type: 'hand', hand: 'L', x: lastLx, y: lastLy, pinch: false, t: now, source: 'mock' });
        handleHandMessage({ type: 'hand', hand: 'R', x: lastRx, y: lastRy, pinch: false, t: now, source: 'mock' });
      }
    }, 33);
  }

  const waitStartMs = performance.now();
  const waitTimer = setInterval(() => {
    const active = getActiveGame();
    const st = active && typeof active.getState === 'function' ? active.getState() : null;
    if (isFatalShown() || (st && st.startTime && typeof window.__countdown !== 'number')) {
      clearInterval(waitTimer);
      startDriving();
    } else if (performance.now() - waitStartMs > 8000) {
      clearInterval(waitTimer);
      startDriving();
    }
  }, 100);
}
