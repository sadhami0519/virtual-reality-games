// src/core/bootGuard.js
import { isTestMode } from './mode.js';
import { explain } from './heal.js';
import { leaveToSetup } from './lifecycle.js';

let fatalShown = false;

export function isFatalShown() {
  return fatalShown;
}

function pushError(err) {
  if (typeof window === 'undefined') return;
  if (!Array.isArray(window.__bqErrors)) window.__bqErrors = [];
  const msg = err && err.message ? err.message : String(err);
  window.__bqErrors.push(msg);
  if (window.__bqErrors.length > 20) window.__bqErrors.shift();
}

export function showFatal(gameId, error) {
  if (fatalShown || typeof document === 'undefined') return;
  fatalShown = true;
  window.__bqFatal = true;
  pushError(error);

  const errMsg = error && error.message ? error.message : String(error || 'Unknown error');
  const stackLines = error && error.stack ? String(error.stack).split('\n').slice(0, 8).join('\n') : '';
  const detailsText = `Game: ${gameId || 'unknown'}\nError: ${errMsg}${stackLines ? `\n${stackLines}` : ''}`;

  let overlay = document.getElementById('bqFatalOverlay');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'bqFatalOverlay';
    overlay.style.cssText = [
      'position:fixed',
      'top:0',
      'left:0',
      'width:100%',
      'height:100%',
      'z-index:3000',
      'background:#1F2A33',
      'color:#F4F1EA',
      'font-family:system-ui,sans-serif',
      'font-size:28px',
      'display:flex',
      'flex-direction:column',
      'align-items:center',
      'justify-content:center',
      'text-align:center',
      'padding:24px',
      'box-sizing:border-box',
      'gap:18px',
    ].join(';');
    document.body.appendChild(overlay);
  }

  const copyBtnHtml = isTestMode()
    ? `<button id="bqFatalCopyBtn" style="font-size:22px;padding:12px 24px;cursor:pointer;background:#3FB8AF;color:#1F2A33;border:none;border-radius:8px;font-weight:bold;">Copy error details</button>`
    : '';
  const explainHtml = isTestMode()
    ? `<div style="font-size:18px;opacity:0.9;max-width:600px;">${explain(errMsg)}</div>`
    : '';

  overlay.innerHTML = `<div style="font-size:36px;font-weight:bold;">Something went wrong</div>
    <div>Nothing has been lost. Please tell the supervising physiotherapist.</div>
    ${explainHtml}
    <div style="display:flex;gap:16px;flex-wrap:wrap;justify-content:center;margin-top:12px;">
      <button id="bqFatalRetryBtn" style="font-size:24px;padding:14px 28px;cursor:pointer;background:#3FB8AF;color:#1F2A33;border:none;border-radius:8px;font-weight:bold;">Try again</button>
      <button id="bqFatalBackBtn" style="font-size:24px;padding:14px 28px;cursor:pointer;background:#F4F1EA;color:#1F2A33;border:none;border-radius:8px;font-weight:bold;">Back to games</button>
      <button id="bqFatalRestartBtn" style="font-size:24px;padding:14px 28px;cursor:pointer;background:#F4F1EA;color:#1F2A33;border:none;border-radius:8px;font-weight:bold;">Restart the program</button>
      ${copyBtnHtml}
    </div>`;
  overlay.style.display = 'flex';

  const retryBtn = document.getElementById('bqFatalRetryBtn');
  if (retryBtn) {
    retryBtn.addEventListener('click', () => {
      overlay.style.display = 'none';
      fatalShown = false;
      window.__bqFatal = false;
      leaveToSetup('fatalRetry');
    });
  }

  const backBtn = document.getElementById('bqFatalBackBtn');
  if (backBtn) {
    backBtn.addEventListener('click', () => {
      overlay.style.display = 'none';
      fatalShown = false;
      window.__bqFatal = false;
      if (window.__bq && typeof window.__bq.resetAll === 'function') {
        window.__bq.resetAll();
      } else {
        const home = document.getElementById('homeScreen');
        if (home) home.style.display = 'flex';
      }
    });
  }

  const restartBtn = document.getElementById('bqFatalRestartBtn');
  if (restartBtn) {
    restartBtn.addEventListener('click', () => {
      if (window.__bq && typeof window.__bq.restart === 'function') {
        window.__bq.restart();
      } else if (window.location) {
        window.location.reload();
      }
    });
  }

  const copyBtn = document.getElementById('bqFatalCopyBtn');
  if (copyBtn) {
    copyBtn.addEventListener('click', () => {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard.writeText(detailsText).catch(() => {});
      }
      console.error('[bootGuard] error details:\n' + detailsText);
    });
  }
}

export function guardGame(game) {
  if (!game || game.__guarded) return game;
  const origInit = game.init;
  const origOnStart = game.onStart;

  game.__guarded = true;
  if (typeof origInit === 'function') {
    game.init = function guardedInit(scene, camera, ctx) {
      try {
        return origInit.call(game, scene, camera, ctx);
      } catch (err) {
        pushError(err);
        showFatal(game.id, err);
      }
    };
  }
  if (typeof origOnStart === 'function') {
    game.onStart = function guardedOnStart() {
      try {
        return origOnStart.call(game);
      } catch (err) {
        pushError(err);
        showFatal(game.id, err);
      }
    };
  }
  return game;
}
