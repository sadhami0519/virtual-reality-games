// src/core/lifecycle.js
import * as THREE from 'three';
import { initRenderer, isPortraitBlocked } from './renderer.js';
import { initHead } from './head.js';
import { initHandInput, registerHandSink } from './handInput.js';
import { initLean } from './lean.js';
import { initDiagnostics } from './diagnostics.js';
import { getActiveGame, setActiveGame } from './gameRegistry.js';
import { initStereo, renderStereo } from './stereo.js';
import { getAlign } from './alignment.js';
import { initHud3D, updateHud3D } from './hud3d.js';
import { initScenery, updateScenery, setTheme } from './scenery.js';
import { isTestMode } from './mode.js';
import { guardGame, showFatal, isFatalShown } from './bootGuard.js';
import { initPerf, tickPerf } from './perf.js';

let built = false;
let buildingPromise = null;
let rendererRef = null;
let sceneRef = null;
let leftCamRef = null;
let rightCamRef = null;
let leanInited = false;
let rafStarted = false;
let watchdogTimer = null;
let watchdogRunId = 0;

function clearWatchdog() {
  if (watchdogTimer) {
    clearTimeout(watchdogTimer);
    watchdogTimer = null;
  }
}

const initialisedGames = new Set();
const gameHolders = new Map();
let uiCallbacks = {};

export function registerLifecycleUI(cbs = {}) {
  uiCallbacks = { ...uiCallbacks, ...cbs };
}

function pushBqError(text) {
  if (typeof window === 'undefined') return;
  if (!Array.isArray(window.__bqErrors)) window.__bqErrors = [];
  window.__bqErrors.push(text);
  if (window.__bqErrors.length > 20) window.__bqErrors.shift();
}

export function requestFullscreenAndLandscape() {
  if (typeof document === 'undefined') return;
  const el = document.documentElement;
  const req = el.requestFullscreen || el.webkitRequestFullscreen || el.webkitRequestFullScreen;
  if (typeof req === 'function') {
    try {
      const res = req.call(el);
      if (res && typeof res.catch === 'function') res.catch(() => {});
    } catch (e) {}
  }
  if (window.screen && window.screen.orientation && typeof window.screen.orientation.lock === 'function') {
    try {
      window.screen.orientation.lock('landscape').catch(() => {});
    } catch (e) {}
  }
}

export function showFullscreenFallbackButton() {
  if (typeof document === 'undefined') return;
  const supported = Boolean(document.fullscreenEnabled || document.webkitFullscreenEnabled);
  const active = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
  if (!supported || active || document.getElementById('bqFullscreenBtn')) return;
  const btn = document.createElement('button');
  btn.id = 'bqFullscreenBtn';
  btn.textContent = 'Tap for full screen';
  btn.style.cssText = 'position:fixed;bottom:110px;left:50%;transform:translateX(-50%);z-index:2500;min-height:64px;padding:0 28px;font-size:22px;font-weight:bold;cursor:pointer;background:#3FB8AF;color:#1F2A33;border:2px solid #F4F1EA;border-radius:12px;';
  document.body.appendChild(btn);

    const onFs = () => {
    if (document.fullscreenElement || document.webkitFullscreenElement) cleanup();
  };
  const cleanup = () => {
    document.removeEventListener('fullscreenchange', onFs);
    document.removeEventListener('webkitfullscreenchange', onFs);
    if (btn.parentNode) btn.parentNode.removeChild(btn);
  };
  document.addEventListener('fullscreenchange', onFs);
  document.addEventListener('webkitfullscreenchange', onFs);
  btn.addEventListener('click', () => {
    requestFullscreenAndLandscape();
    cleanup();
  });
  setTimeout(cleanup, 8000);
}

export async function ensureAppBuilt() {
  if (built) return { renderer: rendererRef, scene: sceneRef, leftCamera: leftCamRef, rightCamera: rightCamRef };
  if (buildingPromise) return buildingPromise;

  buildingPromise = (async () => {
    const { renderer, scene, leftCamera, rightCamera } = initRenderer();
    rendererRef = renderer;
    sceneRef = scene;
    leftCamRef = leftCamera;
    rightCamRef = rightCamera;

    initPerf(renderer);
    if (!import.meta.env.VITE_CLINIC && isTestMode() && new URLSearchParams(window.location.search).get('displaycheck') === '1') {
      import('../test/displayCheck.js').then((m) => m.initDisplayCheck(renderer));
    }
    if (typeof window.__logTiming === 'function') window.__logTiming('initRenderer done');

    initScenery(scene);
    setTheme(getActiveGame()?.theme);
    initStereo(leftCamera, rightCamera);
    initHud3D();
    initHead(leftCamera, rightCamera);
    if (!leanInited) {
      initLean();
      leanInited = true;
    }
    initHandInput();
    initDiagnostics({ renderer, camera: leftCamera });
    if (typeof window.__logTiming === 'function') window.__logTiming('initGame done');

    const ld = document.getElementById('loading');
    if (ld && ld.parentNode) ld.parentNode.removeChild(ld);

    built = true;

    if (!rafStarted) {
      rafStarted = true;
      let lastSceneryTime = null;
      let updateCount = 0;
      let sawCountdown = false;
      let countdownRunId = 0;
      let lastUpdateErrMsg = null;
      let updateErrStreak = 0;

      window.__bqRenderStats = {
        get updates() { return updateCount; },
        get calls() { return renderer.info.render.calls; },
        get triangles() { return renderer.info.render.triangles; },
      };

      const debugOverlay = document.getElementById('debugOverlay');
      const errorOverlay = document.getElementById('errorOverlay');
      const reportedErrors = new Set();

      function runSafe(fn) {
        try {
          fn();
        } catch (err) {
          const msg = err && err.message ? err.message : String(err);
          if (!reportedErrors.has(msg)) {
            reportedErrors.add(msg);
            console.error(err);
            if (errorOverlay) {
              const loc = err && err.stack ? (err.stack.split('\n')[1] || '').trim() : '';
              errorOverlay.textContent = loc ? `Recovered error: ${msg} (${loc})` : `Recovered error: ${msg}`;
              errorOverlay.style.display = 'block';
            }
          }
        }
      }

      function animate() {
        if (window.__bqFault?.slow) {
          const tEnd = performance.now() + 40;
          while (performance.now() < tEnd) {}
        }
        const nowScenery = performance.now();
        const rawDtMs = lastSceneryTime === null ? 16.67 : Math.max(0, nowScenery - lastSceneryTime);
        const sceneryDt = lastSceneryTime === null ? 1 / 60 : Math.min(0.05, rawDtMs / 1000);
        lastSceneryTime = nowScenery;

        if (isPortraitBlocked()) {
          requestAnimationFrame(animate);
          return;
        }
        tickPerf(rawDtMs);
        runSafe(() => updateScenery(sceneryDt));

        const game = getActiveGame();
        const gameReady = Boolean(game && initialisedGames.has(game.id));
        if (gameReady && !isFatalShown() && game.update) {
          try {
            game.update(sceneryDt);
            updateCount += 1;
            updateErrStreak = 0;
            lastUpdateErrMsg = null;
          } catch (err) {
            const msg = err && err.message ? err.message : String(err);
            updateErrStreak = msg === lastUpdateErrMsg ? updateErrStreak + 1 : 1;
            lastUpdateErrMsg = msg;
            pushBqError(msg);
            if (updateErrStreak >= 30) {
              showFatal(game.id, err);
            }
          }
        }

        if (typeof window.__countdown === 'number') {
          if (!sawCountdown) {
            sawCountdown = true;
            watchdogRunId += 1;
            countdownRunId = watchdogRunId;
            clearWatchdog();
          }
        } else if (sawCountdown) {
          sawCountdown = false;
          const expectedRunId = countdownRunId;
          const expectedGameId = game ? game.id : null;
          const updatesAtEnd = updateCount;
          clearWatchdog();
          watchdogTimer = setTimeout(() => {
            watchdogTimer = null;
            if (expectedRunId !== watchdogRunId || isFatalShown()) return;
            const cur = getActiveGame();
            if (!cur || cur.id !== expectedGameId) return;
            const st = typeof cur.getState === 'function' ? cur.getState() : null;
            if (!st || !st.startTime || updateCount - updatesAtEnd < 30) {
              showFatal(cur.id, new Error('The game did not start (watchdog)'));
            }
          }, 3000);
        }

        runSafe(() => updateHud3D());
        if (window.__stereo) {
          renderStereo(renderer, scene);
        } else {
          renderer.render(scene, leftCamera);
        }
        if (!import.meta.env.VITE_CLINIC && isTestMode() && typeof window.__bqAfterRender === 'function') {
          window.__bqAfterRender(renderer, scene, leftCamera);
        }
        if (typeof window.__logTiming === 'function') window.__logTiming('first rendered frame');

        if (debugOverlay) {
          const now = performance.now();
          const fps = Math.round(1000 / Math.max(1, now - (debugOverlay._lastTime || now)));
          debugOverlay._lastTime = now;
          const st = game?.getState?.();
          const fruitAlive = st && st.fruitAlive ? 1 : 0;
          const pausedReason = window.__autoPaused ? 'hand-loss' : (window.__gamePaused ? 'manual' : 'none');
          const spawned = st && st.spawnCounts
            ? `${st.spawnCounts.slow}/${st.spawnCounts.medium}/${st.spawnCounts.fast}`
            : '0/0/0';
          const camPos = leftCamera.position.toArray().map((v) => v.toFixed(2)).join(',');
          const camRot = [leftCamera.rotation.x, leftCamera.rotation.y, leftCamera.rotation.z].map((v) => v.toFixed(2)).join(',');
          const stateLabel = st ? (st.startTime ? (window.__gamePaused ? 'paused' : 'running') : 'waiting') : 'none';
          const w = window.innerWidth;
          const h = window.innerHeight;
          const dpr = window.devicePixelRatio;
          const al = getAlign();
          const alignStr = `dist:${al.eyeDistance} hShift:${al.horizontalShift} vShift:${al.verticalShift} zoom:${al.viewSize} swap:${al.swapEyes}`;
          const lvl = st && st.level ? st.level : 0;
          debugOverlay.textContent = `State:${stateLabel} Lvl:${lvl} PausedBy:${pausedReason} FruitsAlive:${fruitAlive} Spawned:${spawned} CamPos:${camPos} CamRot:${camRot} FPS:${fps} | Size:${w}x${h} dpr:${dpr} | Align:${alignStr}`;
        }

        requestAnimationFrame(animate);
      }
      animate();
    }

    return { renderer, scene, leftCamera, rightCamera };
  })();

  return buildingPromise;
}

export async function enterGame(id) {
  await ensureAppBuilt();
  const rawDef = setActiveGame(id);
  const def = guardGame(rawDef);
  if (!def || !sceneRef) return null;

  if (!initialisedGames.has(def.id)) {
    const before = new Set(sceneRef.children);
    if (typeof def.init === 'function') {
      def.init(sceneRef, leftCamRef, {});
    }
    let holder = def.root || null;
    if (!holder) {
      holder = new THREE.Group();
      holder.name = `holder_${def.id}`;
      const added = sceneRef.children.filter((obj) => !before.has(obj));
      for (const obj of added) {
        holder.add(obj);
      }
      sceneRef.add(holder);
    }
    initialisedGames.add(def.id);
    gameHolders.set(def.id, holder);
  }

  for (const [gid, h] of gameHolders.entries()) {
    if (h) h.visible = gid === def.id;
  }

  setTheme(def.theme);
  if (def.needsHands !== false) {
    registerHandSink(def);
  } else {
    registerHandSink(null);
  }
  if (def.needsLean && !leanInited) {
    initLean();
    leanInited = true;
  }
  return def;
}

export function resetShared() {
  if (typeof window === 'undefined') return;
  window.__gamePaused = false;
  window.__autoPaused = false;
  window.__countdown = null;
  window.__hint = null;
  window.__bqSimLean = null;

  if (typeof uiCallbacks.clearTimers === 'function') uiCallbacks.clearTimers();

  const idsToHide = ['pauseOverlay', 'resultsScreen', 'hud', 'handMsg', 'helperBar', 'countdownOverlay', 'countdownCancel'];
  for (const id of idsToHide) {
    const el = document.getElementById(id);
    if (el) el.style.display = 'none';
  }
}

function exitTo(target, reason) {
  if (isTestMode() && reason) {
    console.info('[lifecycle]', reason);
  }
  watchdogRunId += 1;
  clearWatchdog();
  if (typeof uiCallbacks.clearCountdown === 'function') uiCallbacks.clearCountdown();

  const active = getActiveGame();
  const st = active && typeof active.getState === 'function' ? active.getState() : null;
  if (active && st && st.startTime && typeof active.onStop === 'function') {
    try {
      active.onStop();
    } catch (err) {
      console.error('[lifecycle] onStop error', err);
    }
  }

  resetShared();

  for (const h of gameHolders.values()) {
    if (h) h.visible = false;
  }

  if (typeof document !== 'undefined') {
    const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
    if (fsEl) {
      const exitFn = document.exitFullscreen || document.webkitExitFullscreen;
      if (typeof exitFn === 'function') {
        try {
          const p = exitFn.call(document);
          if (p && typeof p.catch === 'function') p.catch(() => {});
        } catch (e) {}
      }
    }
  }

  if (target === 'home') {
    if (typeof uiCallbacks.showHome === 'function') {
      uiCallbacks.showHome();
    } else {
      const home = document.getElementById('homeScreen');
      const start = document.getElementById('startScreen');
      if (start) start.style.display = 'none';
      if (home) home.style.display = 'flex';
    }
  } else {
    if (typeof uiCallbacks.showSetup === 'function') {
      uiCallbacks.showSetup();
    } else {
      const home = document.getElementById('homeScreen');
      const start = document.getElementById('startScreen');
      if (home) home.style.display = 'none';
      if (start) start.style.display = 'flex';
    }
  }
}

export function leaveToHome(reason = 'leaveToHome') {
  exitTo('home', reason);
}

export function leaveToSetup(reason = 'leaveToSetup') {
  exitTo('setup', reason);
}

export function resetAll() {
  leaveToHome('resetAll');
}

export function restart() {
  if (typeof window === 'undefined' || !window.location) return;
  const params = new URLSearchParams(window.location.search);
  params.delete('autostart');
  params.delete('game');
  params.delete('tour');
  const qs = params.toString();
  window.location.href = window.location.pathname + (qs ? `?${qs}` : '');
}

export function getLifecycleState() {
  const active = getActiveGame();
  const st = active && typeof active.getState === 'function' ? active.getState() : null;
  const holderVisible = {};
  for (const [gid, h] of gameHolders.entries()) {
    holderVisible[gid] = Boolean(h && h.visible);
  }
  return {
    built,
    initialised: Array.from(initialisedGames),
    active: active ? active.id : null,
    sessionRunning: Boolean(st && st.startTime),
    holderVisible,
  };
}
