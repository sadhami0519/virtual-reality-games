// src/games/leanLight/game.js
import * as THREE from 'three';
import { getParam, getFlag } from '../../core/params.js';
import { getLean, getStoredLeanCalibration } from '../../core/lean.js';
import { nextLevel } from '../../core/adapt.js';
import { playHit } from '../../core/audio.js';
import logger from '../../core/logger.js';
import {
  LEVELS,
  DIRS,
  targetPosition,
  isInside,
  holdStep,
  pickDirection,
  summarise,
} from './logic.js';

const HAND_Z = -1.2;

const CONFIG = {
  planeHalfWidth: getParam('ll_w', 0.55, 0.2, 1.2),
  planeHalfHeight: getParam('ll_h', 0.32, 0.15, 0.8),
  padRadius: getParam('ll_pad', 0.12, 0.05, 0.3),
  centreTolerance: getParam('ll_ctol', 0.20, 0.05, 0.5),
  centreHoldSeconds: getParam('ll_chold', 0.6, 0.1, 3.0),
  maxWaitSeconds: getParam('ll_wait', 15, 3, 60),
  startLevel: Math.round(getParam('startlevel', 2, 1, LEVELS.length)),
  warmupTrials: Math.round(getParam('ll_warmup', 1, 0, 5)),
};

function drawPromptBadge(canvas, ctx, tex, text, lastRef) {
  if (lastRef.text === text) return;
  lastRef.text = text;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  if (!text) {
    tex.needsUpdate = true;
    return;
  }

  ctx.font = 'bold 48px system-ui, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const metrics = ctx.measureText(text);
  const pillW = Math.min(w - 16, metrics.width + 88);
  const pillH = 104;
  const x = (w - pillW) / 2;
  const y = (h - pillH) / 2;
  const r = 28;

  ctx.fillStyle = 'rgba(31, 42, 51, 0.92)';
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + pillW - r, y);
  ctx.quadraticCurveTo(x + pillW, y, x + pillW, y + r);
  ctx.lineTo(x + pillW, y + pillH - r);
  ctx.quadraticCurveTo(x + pillW, y + pillH, x + pillW - r, y + pillH);
  ctx.lineTo(x + r, y + pillH);
  ctx.quadraticCurveTo(x, y + pillH, x, y + pillH - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#F4F1EA';
  ctx.fillText(text, w / 2, h / 2);
  tex.needsUpdate = true;
}

export function createLeanLightGame() {
  let rootGroup = null;
  let dimPads = {};
  let centreDimPad = null;
  let targetPad = null;
  let targetMat = null;
  let targetEdgeLightMat = null;
  let targetEdgeDarkMat = null;
  let progressSegs = [];
  let leanDot = null;
  let leanGlow = null;
  let promptSprite = null;
  let promptCanvas = null;
  let promptCtx = null;
  let promptTex = null;
  const lastPrompt = { text: null };

  function resolveDifficultyConfig() {
    const fixedLvlParam = getParam('level', 0, 1, LEVELS.length);
    const adaptDisabled = getFlag('adapt') === false && new URLSearchParams(window.location.search).get('adapt') === '0';
    let fixedLevel = fixedLvlParam >= 1 ? Math.round(fixedLvlParam) : null;
    if (fixedLevel === null && window.__difficultyChoice && window.__difficultyChoice !== 'auto') {
      const uiLvl = parseInt(window.__difficultyChoice, 10);
      if (!Number.isNaN(uiLvl) && uiLvl >= 1 && uiLvl <= LEVELS.length) {
        fixedLevel = uiLvl;
      }
    }
    const canAdapt = fixedLevel === null && !adaptDisabled;
    return { fixedLevel, canAdapt, startLevel: fixedLevel || CONFIG.startLevel };
  }

  let diffCfg = resolveDifficultyConfig();

  const state = {
    score: 0,
    reached: 0,
    timeouts: 0,
    duration: 300,
    remaining: 300,
    isWarmup: true,
    startTime: null,
    paused: false,
    level: diffCfg.startLevel,
  };

  let sessionStarted = false;
  let sessionEnded = false;
  let warmupDone = 0;
  let nextKind = 'out';
  let lastDir = null;
  let dirCounts = {};
  let trials = [];
  let recentOutcomes = [];
  let sinceLevelChange = 0;
  let streak = 0;

  // Trial lifecycle state
  let phase = 'idle'; // 'active' | 'fade' | 'wait' | 'idle'
  let phaseTimer = 0;
  let pulseTimer = 0;
  let holdProgress = 0;
  let trialElapsed = 0;
  let trialMeta = null;
  let prevDot = null;
  let wasSensorPaused = false;
  let wasManualPaused = false;
  let pauseWallStart = 0;
  let lastFinishedSession = null;

  function resolveDuration() {
    const urlDur = getParam('duration', 0, 10, 600);
    if (urlDur >= 10) return urlDur;
    const uiDur = typeof window.__sessionDuration === 'number' ? window.__sessionDuration : 300;
    return Math.max(10, Math.min(600, uiDur));
  }

  function updateDimPadsForLevel() {
    const lvl = LEVELS[state.level - 1];
    for (const dir of Object.keys(DIRS)) {
      const mesh = dimPads[dir];
      if (!mesh) continue;
      if (lvl.directions.includes(dir)) {
        const pos = targetPosition(dir, lvl.targetFraction);
        mesh.position.set(pos.x * CONFIG.planeHalfWidth, pos.y * CONFIG.planeHalfHeight, HAND_Z - 0.01);
        mesh.visible = true;
      } else {
        mesh.visible = false;
      }
    }
  }

  function startNextTrial() {
    const isWarm = warmupDone < CONFIG.warmupTrials;
    state.isWarmup = isWarm;
    const lvl = LEVELS[state.level - 1];

    let kind = 'out';
    let dir = 'R';
    let frac = lvl.targetFraction;
    let tol = lvl.tolerance;
    let holdSec = lvl.holdSeconds;

    if (!isWarm && nextKind === 'return') {
      kind = 'return';
      dir = 'C';
      frac = 0;
      tol = CONFIG.centreTolerance;
      holdSec = CONFIG.centreHoldSeconds;
    } else {
      kind = 'out';
      dir = pickDirection(lvl.directions, lastDir, dirCounts, Math.random());
      lastDir = dir;
      if (!isWarm) dirCounts[dir] = (dirCounts[dir] || 0) + 1;
    }

    const pos = kind === 'return' ? { x: 0, y: 0 } : targetPosition(dir, frac);
    const wx = pos.x * CONFIG.planeHalfWidth;
    const wy = pos.y * CONFIG.planeHalfHeight;

    targetPad.position.set(wx, wy, HAND_Z);
    targetPad.scale.setScalar(1);
    targetMat.color.setHex(0xF2A03D);
    targetMat.opacity = 1;
    targetEdgeLightMat.opacity = 1;
    targetEdgeDarkMat.opacity = 1;
    targetPad.visible = true;

    for (const seg of progressSegs) {
      seg.position.set(wx, wy, HAND_Z + 0.005);
      seg.visible = false;
    }

    const lean = getLean();
    phase = 'active';
    phaseTimer = 0;
    pulseTimer = 0;
    holdProgress = 0;
    trialElapsed = 0;
    trialMeta = {
      trialIndex: isWarm ? 0 : trials.length + 1,
      isWarmup: isWarm,
      kind,
      direction: dir,
      level: state.level,
      targetFraction: frac,
      tolerance: tol,
      holdSeconds: holdSec,
      targetX: pos.x,
      targetY: pos.y,
      startLeanX: lean.x,
      startLeanY: lean.y,
      onsetMs: null,
      reachMs: null,
      peakFraction: 0,
      holdErrSum: 0,
      holdErrCount: 0,
      holdPathLength: 0,
      prevHoldX: null,
      prevHoldY: null,
    };
  }

  function finishTrial(outcome) {
    const m = trialMeta;
    if (!m) return;

    if (m.isWarmup) {
      warmupDone += 1;
      if (warmupDone >= CONFIG.warmupTrials && !sessionStarted) {
        sessionStarted = true;
        logger.startSession({
          gameId: 'leanLight',
          participantId: window.__participantId || 'P001',
          config: { ...CONFIG },
          levelMode: diffCfg.canAdapt ? 'auto' : 'fixed',
          startLevel: state.level,
          leanCalibration: getStoredLeanCalibration(),
        });
      }
    } else {
      const record = {
        type: 'trial',
        trialIndex: m.trialIndex,
        kind: m.kind,
        direction: m.direction,
        level: m.level,
        targetFraction: m.targetFraction,
        tolerance: m.tolerance,
        holdSeconds: m.holdSeconds,
        outcome,
        onsetMs: m.onsetMs,
        reachMs: m.reachMs,
        totalMs: Math.round(trialElapsed * 1000),
        peakFraction: Number(m.peakFraction.toFixed(3)),
        holdMeanError: m.holdErrCount > 0 ? Number((m.holdErrSum / m.holdErrCount).toFixed(3)) : null,
        holdPathLength: Number(m.holdPathLength.toFixed(3)),
      };
      trials.push(record);
      logger.addEvent(record);

      if (m.kind === 'out') {
        if (outcome === 'reached') {
          state.reached += 1;
          state.score += 10;
          streak += 1;
        } else {
          state.timeouts += 1;
          streak = 0;
        }

        if (diffCfg.canAdapt) {
          recentOutcomes.push(outcome === 'reached' ? 'hit' : 'miss');
          if (recentOutcomes.length > 10) recentOutcomes.shift();
          sinceLevelChange += 1;
          if (sinceLevelChange >= 10 && recentOutcomes.length >= 10) {
            const prev = state.level;
            const next = nextLevel(prev, recentOutcomes, LEVELS.length);
            sinceLevelChange = 0;
            if (next !== prev) {
              state.level = next;
              updateDimPadsForLevel();
              logger.addEvent({ type: 'levelChange', from: prev, to: next, atTrial: trials.length });
            }
          }
        }
        nextKind = 'return';
      } else {
        nextKind = 'out';
      }
    }

    if (outcome === 'reached') {
      targetMat.color.setHex(0x7BC043);
      playHit(streak);
    }
    for (const seg of progressSegs) seg.visible = false;
    phase = 'fade';
    phaseTimer = 0;
  }

  function init(scene) {
    rootGroup = new THREE.Group();
    rootGroup.visible = false;
    scene.add(rootGroup);

    const padGeom = new THREE.CircleGeometry(CONFIG.padRadius, 24);
    const dimMat = new THREE.MeshBasicMaterial({ color: 0xDCE6EA, transparent: true, opacity: 0.30 });
    const dimRingGeom = new THREE.RingGeometry(CONFIG.padRadius, CONFIG.padRadius + 0.008, 24);
    const dimRingMat = new THREE.MeshBasicMaterial({
      color: 0xF4F1EA,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
    });
    for (const dir of Object.keys(DIRS)) {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(padGeom, dimMat), new THREE.Mesh(dimRingGeom, dimRingMat));
      g.visible = false;
      rootGroup.add(g);
      dimPads[dir] = g;
    }

    centreDimPad = new THREE.Group();
    centreDimPad.add(new THREE.Mesh(padGeom, dimMat), new THREE.Mesh(dimRingGeom, dimRingMat));
    centreDimPad.position.set(0, 0, HAND_Z - 0.01);
    rootGroup.add(centreDimPad);

    targetPad = new THREE.Group();
    targetMat = new THREE.MeshBasicMaterial({ color: 0xF2A03D, transparent: true, opacity: 1 });
    targetEdgeLightMat = new THREE.MeshBasicMaterial({
      color: 0xF4F1EA,
      transparent: true,
      opacity: 1,
      side: THREE.DoubleSide,
    });
    targetEdgeDarkMat = new THREE.MeshBasicMaterial({
      color: 0x1F2A33,
      transparent: true,
      opacity: 1,
      side: THREE.DoubleSide,
    });
    const targetDisc = new THREE.Mesh(new THREE.CircleGeometry(CONFIG.padRadius, 28), targetMat);
    const targetEdgeLight = new THREE.Mesh(
      new THREE.RingGeometry(CONFIG.padRadius, CONFIG.padRadius + 0.010, 28),
      targetEdgeLightMat
    );
    targetEdgeLight.position.z = 0.001;
    const targetEdgeDark = new THREE.Mesh(
      new THREE.RingGeometry(CONFIG.padRadius + 0.010, CONFIG.padRadius + 0.022, 28),
      targetEdgeDarkMat
    );
    targetEdgeDark.position.z = 0.001;
    targetPad.add(targetDisc, targetEdgeLight, targetEdgeDark);
    targetPad.visible = false;
    rootGroup.add(targetPad);

    const segCount = 24;
    const step = (Math.PI * 2) / segCount;
    const segMat = new THREE.MeshBasicMaterial({ color: 0xF4F1EA, side: THREE.DoubleSide });
    for (let i = 0; i < segCount; i++) {
      const g = new THREE.RingGeometry(CONFIG.padRadius + 0.024, CONFIG.padRadius + 0.044, 3, 1, i * step, step * 0.85);
      const seg = new THREE.Mesh(g, segMat);
      seg.visible = false;
      rootGroup.add(seg);
      progressSegs.push(seg);
    }

    leanDot = new THREE.Group();
    const dotDisc = new THREE.Mesh(
      new THREE.CircleGeometry(0.05, 20),
      new THREE.MeshBasicMaterial({ color: 0x3FB8AF })
    );
    const dotEdgeLight = new THREE.Mesh(
      new THREE.RingGeometry(0.05, 0.060, 24),
      new THREE.MeshBasicMaterial({ color: 0xF4F1EA, side: THREE.DoubleSide })
    );
    dotEdgeLight.position.z = 0.001;
    const dotEdgeDark = new THREE.Mesh(
      new THREE.RingGeometry(0.060, 0.072, 24),
      new THREE.MeshBasicMaterial({ color: 0x1F2A33, side: THREE.DoubleSide })
    );
    dotEdgeDark.position.z = 0.001;
    leanDot.add(dotDisc, dotEdgeLight, dotEdgeDark);
    leanDot.position.set(0, 0, HAND_Z + 0.01);
    rootGroup.add(leanDot);

    leanGlow = new THREE.Mesh(
      new THREE.RingGeometry(0.05, 0.085, 24),
      new THREE.MeshBasicMaterial({ color: 0x3FB8AF, transparent: true, opacity: 0.35, side: THREE.DoubleSide })
    );
    leanGlow.position.set(0, 0, HAND_Z + 0.008);
    rootGroup.add(leanGlow);

    promptCanvas = document.createElement('canvas');
    promptCanvas.width = 1024;
    promptCanvas.height = 144;
    promptCtx = promptCanvas.getContext('2d');
    promptTex = new THREE.CanvasTexture(promptCanvas);
    promptTex.minFilter = THREE.LinearFilter;
    promptTex.magFilter = THREE.LinearFilter;

    promptSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: promptTex, transparent: true, depthTest: false })
    );
    promptSprite.scale.set(1.25, 0.175, 1);
    promptSprite.position.set(0, -0.52, HAND_Z + 0.02);
    rootGroup.add(promptSprite);

    updateDimPadsForLevel();
  }

  function onStop() {
    if (sessionEnded) return lastFinishedSession;
    sessionEnded = true;
    state.startTime = null;
    if (rootGroup) rootGroup.visible = false;
    if (sessionStarted) {
      logger.addEvent({ type: 'gameSummary', ...summarise(trials) });
      lastFinishedSession = logger.endSession();
    } else {
      lastFinishedSession = null;
    }
    return lastFinishedSession;
  }

  function onStart() {
    diffCfg = resolveDifficultyConfig();
    state.duration = resolveDuration();
    state.remaining = state.duration;
    state.score = 0;
    state.reached = 0;
    state.timeouts = 0;
    state.level = diffCfg.startLevel;
    state.isWarmup = CONFIG.warmupTrials > 0;
    state.startTime = performance.now() / 1000;
    state.paused = false;

    sessionStarted = false;
    sessionEnded = false;
    lastFinishedSession = null;
    warmupDone = 0;
    nextKind = 'out';
    lastDir = null;
    dirCounts = {};
    trials = [];
    recentOutcomes = [];
    sinceLevelChange = 0;
    streak = 0;
    prevDot = null;
    wasSensorPaused = false;
    wasManualPaused = false;

    if (rootGroup) rootGroup.visible = true;
    updateDimPadsForLevel();

    if (CONFIG.warmupTrials === 0) {
      sessionStarted = true;
      logger.startSession({
        gameId: 'leanLight',
        participantId: window.__participantId || 'P001',
        config: { ...CONFIG },
        levelMode: diffCfg.canAdapt ? 'auto' : 'fixed',
        startLevel: state.level,
        leanCalibration: getStoredLeanCalibration(),
      });
    }
    startNextTrial();
  }

  function update(dt) {
    if (!state.startTime || sessionEnded) return;
    const step = typeof dt === 'number' ? dt : 1 / 60;
    const lean = getLean();
    const leanOk = Boolean(lean && lean.active);
    const manualPaused = Boolean(window.__gamePaused);
    const isPaused = manualPaused || !leanOk;
    state.paused = isPaused;

    // Log pause/resume transitions
    if (sessionStarted) {
      if (manualPaused !== wasManualPaused) {
        const wNow = Date.now();
        if (manualPaused) {
          pauseWallStart = wNow;
          logger.addEvent({ type: 'pause', reason: 'manual', t: wNow });
        } else {
          logger.addEvent({ type: 'resume', reason: 'manual', t: wNow, duration: wNow - pauseWallStart });
        }
        wasManualPaused = manualPaused;
      }
      if (!leanOk !== wasSensorPaused) {
        const wNow = Date.now();
        if (!leanOk) {
          pauseWallStart = wNow;
          logger.addEvent({ type: 'pause', reason: 'leanInactive', t: wNow });
        } else {
          logger.addEvent({ type: 'resume', reason: 'leanInactive', t: wNow, duration: wNow - pauseWallStart });
        }
        wasSensorPaused = !leanOk;
      }
      if (leanOk) {
        logger.sampleHead(lean.rawRoll, lean.rawPitch, 0, performance.now());
      }
    }

    if (leanOk) {
      const dx = lean.x * CONFIG.planeHalfWidth;
      const dy = lean.y * CONFIG.planeHalfHeight;
      leanDot.position.set(dx, dy, HAND_Z + 0.01);
      leanGlow.position.set(dx, dy, HAND_Z + 0.008);
    }

    if (isPaused) {
      drawPromptBadge(
        promptCanvas,
        promptCtx,
        promptTex,
        !leanOk ? 'Please sit back and relax' : '',
        lastPrompt
      );
      return;
    }

    state.remaining = Math.max(0, state.remaining - step);
    if (state.remaining <= 0) {
      const finished = onStop();
      window.dispatchEvent(new CustomEvent('gameover', {
        detail: { score: state.score, reached: state.reached, timeouts: state.timeouts, session: finished },
      }));
      return;
    }

    if (phase === 'active' && trialMeta) {
      trialElapsed += step;
      pulseTimer += step;
      const pulse = 1 + 0.03 * (1 - Math.cos((2 * Math.PI * pulseTimer) / 1.6));
      targetPad.scale.setScalar(pulse);

      if (trialMeta.onsetMs === null && Math.hypot(lean.x - trialMeta.startLeanX, lean.y - trialMeta.startLeanY) >= 0.1) {
        trialMeta.onsetMs = Math.round(trialElapsed * 1000);
      }

      if (trialMeta.kind === 'out') {
        const dVec = DIRS[trialMeta.direction];
        const proj = lean.x * dVec.x + lean.y * dVec.y;
        if (proj > trialMeta.peakFraction) trialMeta.peakFraction = proj;
      }

      const inside = isInside(lean.x, lean.y, trialMeta.targetX, trialMeta.targetY, trialMeta.tolerance);
      if (inside && trialMeta.reachMs === null) {
        trialMeta.reachMs = Math.round(trialElapsed * 1000);
      }

      holdProgress = holdStep(holdProgress, inside, step, trialMeta.holdSeconds);
      const litSegs = Math.floor(holdProgress * progressSegs.length);
      for (let i = 0; i < progressSegs.length; i++) {
        progressSegs[i].visible = i < litSegs;
      }

      if (inside) {
        const err = Math.hypot(lean.x - trialMeta.targetX, lean.y - trialMeta.targetY);
        trialMeta.holdErrSum += err;
        trialMeta.holdErrCount += 1;
        if (trialMeta.prevHoldX !== null) {
          trialMeta.holdPathLength += Math.hypot(lean.x - trialMeta.prevHoldX, lean.y - trialMeta.prevHoldY);
        }
        trialMeta.prevHoldX = lean.x;
        trialMeta.prevHoldY = lean.y;
      } else {
        trialMeta.prevHoldX = null;
        trialMeta.prevHoldY = null;
      }

      const promptText = inside
        ? 'Hold steady'
        : (trialMeta.kind === 'return' ? 'Now come back to the middle' : 'Lean toward the glowing circle');
      drawPromptBadge(promptCanvas, promptCtx, promptTex, promptText, lastPrompt);

      if (holdProgress >= 1) {
        finishTrial('reached');
      } else if (trialMeta.kind === 'out' && !trialMeta.isWarmup && trialElapsed >= CONFIG.maxWaitSeconds) {
        finishTrial('timeout');
      }
    } else if (phase === 'fade') {
      phaseTimer += step;
      const t = Math.min(1, phaseTimer / 0.5);
      targetMat.opacity = 1 - t;
      targetEdgeLightMat.opacity = 1 - t;
      targetEdgeDarkMat.opacity = 1 - t;
      if (t >= 1) {
        targetPad.visible = false;
        phase = 'wait';
        phaseTimer = 0;
      }
    } else if (phase === 'wait') {
      phaseTimer += step;
      if (phaseTimer >= 0.8) {
        startNextTrial();
      }
    }
    prevDot = { x: lean.x, y: lean.y };
    void prevDot;
  }

  function getState() {
    return { ...state };
  }

  function getHudText() {
    return {
      left: `Reached: ${state.reached}`,
      right: `Time: ${Math.max(0, Math.ceil(state.remaining))}`,
    };
  }

  function getResultsSummary() {
    const s = summarise(trials);
    const meanReachSec = s.meanReachMs != null ? `${(s.meanReachMs / 1000).toFixed(2)} s` : '—';
    const rows = [
      { label: 'Reached', value: s.reachedCount },
      { label: 'Timeouts', value: s.timeoutCount },
      { label: 'Mean Time to Reach', value: meanReachSec },
      { label: 'Mean Hold Steadiness (err)', value: s.meanHoldError != null ? s.meanHoldError : '—' },
      { label: 'Final Level', value: state.level },
    ];
    for (const [dir, frac] of Object.entries(s.meanPeakFraction)) {
      rows.push({ label: `Peak Lean (${dir})`, value: `${Math.round(frac * 100)}%` });
    }
    return { title: 'Lean to the Light', rows };
  }

  return {
    init,
    update,
    getState,
    getHudText,
    reset: onStart,
    onStart,
    onStop,
    getResultsSummary,
  };
}
