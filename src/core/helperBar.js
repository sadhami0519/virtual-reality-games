// src/core/helperBar.js
import { getActiveGame } from './gameRegistry.js';

export function initHelperBar() {
  if (typeof document === 'undefined' || document.getElementById('helperBar')) return;

  const bar = document.createElement('div');
  bar.id = 'helperBar';
  bar.style.cssText = [
    'position:fixed',
    'top:12px',
    'left:50%',
    'transform:translateX(-50%)',
    'z-index:2000',
    'display:none',
    'gap:12px',
    'align-items:center',
    'justify-content:center',
    'padding:8px 12px',
    'background:rgba(31,42,51,0.92)',
    'border:2px solid #F4F1EA',
    'border-radius:12px',
  ].join(';');

  const btnCss = [
    'min-height:64px',
    'font-size:22px',
    'font-weight:bold',
    'padding:0 20px',
    'border:none',
    'border-radius:8px',
    'cursor:pointer',
    'background:#F4F1EA',
    'color:#1F2A33',
  ].join(';');

  const pauseBtn = document.createElement('button');
  pauseBtn.id = 'hbPauseBtn';
  pauseBtn.textContent = 'Pause';
  pauseBtn.style.cssText = btnCss;

  const recenterBtn = document.createElement('button');
  recenterBtn.id = 'hbRecenterBtn';
  recenterBtn.textContent = 'Recenter';
  recenterBtn.style.cssText = btnCss;

  const backBtn = document.createElement('button');
  backBtn.id = 'hbBackBtn';
  backBtn.textContent = 'Back to games';
  backBtn.style.cssText = `${btnCss};background:#E0525C;color:#F4F1EA;`;

  bar.append(pauseBtn, recenterBtn, backBtn);
  document.body.appendChild(bar);

  let hideTimer = null;
  let leaveTimer = null;
  let awaitingLeave = false;

  function resetLeaveState() {
    awaitingLeave = false;
    backBtn.textContent = 'Back to games';
    if (leaveTimer) {
      clearTimeout(leaveTimer);
      leaveTimer = null;
    }
  }

  function hideBar() {
    bar.style.display = 'none';
    resetLeaveState();
    if (hideTimer) {
      clearTimeout(hideTimer);
      hideTimer = null;
    }
  }

  function syncPauseLabel() {
    pauseBtn.textContent = window.__gamePaused ? 'Resume' : 'Pause';
  }

  function showBar() {
    syncPauseLabel();
    bar.style.display = 'flex';
    if (hideTimer) clearTimeout(hideTimer);
    hideTimer = setTimeout(hideBar, 5000);
  }

  function isInPlayAfterGrace() {
    if (window.__calibrating) return false;
    if (typeof window.__countdown === 'number') return false;
    const home = document.getElementById('homeScreen');
    const start = document.getElementById('startScreen');
    const results = document.getElementById('resultsScreen');
    if (home && home.style.display !== 'none') return false;
    if (start && start.parentNode && start.style.display !== 'none') return false;
    if (results && results.style.display !== 'none') return false;

    const st = getActiveGame()?.getState?.();
    if (!st || !st.startTime) return false;
    const elapsedSec = performance.now() / 1000 - st.startTime;
    return elapsedSec >= 2.0;
  }

  pauseBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'p' }));
    syncPauseLabel();
    showBar();
  });

  recenterBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'r' }));
    showBar();
  });

  backBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!awaitingLeave) {
      awaitingLeave = true;
      backBtn.textContent = 'Tap again to leave';
      if (leaveTimer) clearTimeout(leaveTimer);
      leaveTimer = setTimeout(resetLeaveState, 4000);
      showBar();
      return;
    }
    hideBar();
    if (typeof window.__abortToHome === 'function') {
      window.__abortToHome();
    }
  });

  document.addEventListener('pointerdown', (e) => {
    const visible = bar.style.display !== 'none';
    if (visible) {
      if (!bar.contains(e.target)) {
        hideBar();
      }
      return;
    }
    const target = e.target;
    if (target && target.tagName === 'CANVAS' && isInPlayAfterGrace()) {
      showBar();
    }
  });
}
