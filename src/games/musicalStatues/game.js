// src/games/musicalStatues/game.js
import * as THREE from 'three';
import { getParam, getFlag } from '../../core/params.js';
import { isTestMode } from '../../core/mode.js';
import { getHeadAngles } from '../../core/head.js';
import { getHandLast } from '../../core/handInput.js';
import { nextLevel } from '../../core/adapt.js';
import logger from '../../core/logger.js';
import { LEVELS, lowPass, speed, nextPhase, evaluateFreeze, summarise } from './logic.js';
import { startMusic, stopMusic, playFreezeCue } from './music.js';

const CONFIG = {
  handAlpha: getParam('handAlpha', 0.3, 0.05, 1.0),
  headAlpha: getParam('headAlpha', 0.3, 0.05, 1.0),
  headThreshold: getParam('headThreshold', 8, 1, 60),
  stableSeconds: getParam('stableSeconds', 0.5, 0.1, 2.0),
  allowedMovingFraction: getParam('allowedMovingFraction', 0.10, 0, 0.5),
  minMusicActivity: getParam('minMusicActivity', 0.12, 0.01, 1.0),
  visibleSeconds: getParam('visibleSeconds', 0.5, 0.1, 3.0),
  startLevel: Math.round(getParam('startlevel', 2, 1, LEVELS.length)),
  warmupRounds: Math.round(getParam('warmupRounds', 1, 0, 3)),
  overlayOpacity: getParam('overlayOpacity', 0.35, 0, 0.8),
};

const PLAY_Z = -1.2;
const PLAY_W = 1.6;
const PLAY_H = 1.0;

function drawPromptBadge(canvas, ctx, tex, text, lastTextRef) {
  if (text === lastTextRef.text) return;
  lastTextRef.text = text;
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
  const padX = 48;
  const pillW = Math.min(w - 20, Math.max(260, metrics.width + padX * 2));
  const pillH = 100;
  const x = (w - pillW) / 2;
  const y = (h - pillH) / 2;
  const r = 24;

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

function createPromptSprite(widthPx, heightPx, scaleW, scaleH) {
  const canvas = document.createElement('canvas');
  canvas.width = widthPx;
  canvas.height = heightPx;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(scaleW, scaleH), mat);
  return { canvas, ctx, tex, mesh, lastRef: { text: null } };
}

function createEdgedDisc(radius, fillHex, dashed = false) {
  const group = new THREE.Group();
  const fillMat = new THREE.MeshBasicMaterial({ color: fillHex });
  const fillMesh = new THREE.Mesh(new THREE.CircleGeometry(radius, 36), fillMat);
  const lightMesh = new THREE.Mesh(
    new THREE.RingGeometry(radius, radius + 0.010, 36),
    new THREE.MeshBasicMaterial({ color: 0xF4F1EA, side: THREE.DoubleSide })
  );
  lightMesh.position.z = 0.001;

  if (!dashed) {
    const darkMesh = new THREE.Mesh(
      new THREE.RingGeometry(radius + 0.010, radius + 0.022, 36),
      new THREE.MeshBasicMaterial({ color: 0x1F2A33, side: THREE.DoubleSide })
    );
    darkMesh.position.z = 0.001;
    group.add(fillMesh, lightMesh, darkMesh);
  } else {
    group.add(fillMesh, lightMesh);
    const segs = 10;
    const step = (Math.PI * 2) / segs;
    const dashMat = new THREE.MeshBasicMaterial({ color: 0x1F2A33, side: THREE.DoubleSide });
    for (let i = 0; i < segs; i++) {
      const seg = new THREE.Mesh(
        new THREE.RingGeometry(radius + 0.010, radius + 0.022, 4, 1, i * step, step * 0.55),
        dashMat
      );
      seg.position.z = 0.001;
      group.add(seg);
    }
  }
  return { group, fillMat };
}

export function createMusicalStatuesGame() {
  let rootGroup = null;
  let circleGroup = null;
  let circleFillMat = null;
  let progressSegments = [];
  let overlayMat = null;
  let leftDot = null;
  let rightDot = null;
  let mainPrompt = null;
  let handPrompt = null;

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
    freezesPassed: 0,
    freezesTotal: 0,
    duration: 300,
    remaining: 300,
    level: diffCfg.startLevel,
    isWarmup: CONFIG.warmupRounds > 0,
    startTime: null,
    paused: false,
  };

  let sessionStarted = false;
  let sessionEnded = false;
  let lastFinishedSession = null;
  let phase = 'music';
  let phaseElapsed = 0;
  let roundIndex = 0;
  let roundsLog = [];
  let recentOutcomes = [];
  let sinceLevelChange = 0;
  let wasManualPaused = false;
  let pauseWallStart = 0;
  let overlayAlpha = 0;
  let lastHeadSampleMs = 0;

  // Motion tracking state
  const hands = {
    L: { nx: 0.3, ny: 0.5, prevNx: 0.3, prevNy: 0.5, lastMs: 0, prevMs: 0, lpSpeed: 0, updated: false },
    R: { nx: 0.7, ny: 0.5, prevNx: 0.7, prevNy: 0.5, lastMs: 0, prevMs: 0, lpSpeed: 0, updated: false },
  };
  let prevHeadAngles = null;
  let lpHeadSpeed = 0;

  // Per-round accumulators
  let musicHandSum = 0;
  let musicHandCount = 0;
  let musicHeadSum = 0;
  let musicHeadCount = 0;
  let freezeHandSamples = [];
  let freezeHeadSamples = [];
  let freezeVisibleCount = 0;
  let freezeTotalCount = 0;
  let freezeStillTime = 0;

  // Desktop M-key simulated gentle circular hand movement
  let mSimActive = false;
  let mSimAngle = 0;
  let keyListenerAttached = false;

  function resolveDuration() {
    const urlDur = getParam('duration', 0, 10, 600);
    if (urlDur >= 10) return urlDur;
    const uiDur = typeof window.__sessionDuration === 'number' ? window.__sessionDuration : 300;
    return Math.max(10, Math.min(600, uiDur));
  }

  function setHandPosition(hand, nx, ny) {
    const h = hand === 'L' ? hands.L : hands.R;
    const now = performance.now();
    h.prevNx = h.nx;
    h.prevNy = h.ny;
    h.prevMs = h.lastMs || now;
    h.nx = Math.max(0, Math.min(1, nx));
    h.ny = Math.max(0, Math.min(1, ny));
    h.lastMs = now;
    h.updated = true;

    const dt = (now - h.prevMs) / 1000;
    if (dt > 0.001) {
      const inst = speed(h.prevNx, h.prevNy, h.nx, h.ny, dt);
      h.lpSpeed = lowPass(h.lpSpeed, inst, CONFIG.handAlpha);
    }
  }

  function attachKeyListener() {
    if (keyListenerAttached || typeof window === 'undefined') return;
    keyListenerAttached = true;
    window.addEventListener('keydown', (e) => {
      if ((e.key === 'm' || e.key === 'M') && isTestMode()) {
        mSimActive = !mSimActive;
      }
    });
  }

  function init(scene) {
    attachKeyListener();
    window.setHandPosition = setHandPosition;

    rootGroup = new THREE.Group();
    rootGroup.visible = false;
    scene.add(rootGroup);

    // Translucent dark overlay behind the circle and in front of scenery
    overlayMat = new THREE.MeshBasicMaterial({
      color: 0x1F2A33,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const overlayPlane = new THREE.Mesh(new THREE.PlaneGeometry(8, 6), overlayMat);
    overlayPlane.position.set(0, 0, PLAY_Z - 0.05);
    rootGroup.add(overlayPlane);

    // Central circle (0.28 m) with two-tone edge
    const disc = createEdgedDisc(0.28, 0xF2C14E, false);
    circleGroup = disc.group;
    circleFillMat = disc.fillMat;
    circleGroup.position.set(0, 0, PLAY_Z);
    rootGroup.add(circleGroup);

    // Progress ring around the central circle (36 prebuilt arc segments)
    progressSegments = [];
    const segCount = 36;
    const segStep = (Math.PI * 2) / segCount;
    const progMat = new THREE.MeshBasicMaterial({ color: 0xF4F1EA, side: THREE.DoubleSide });
    for (let i = 0; i < segCount; i++) {
      // Start at top (PI/2) and fill clockwise
      const startAngle = Math.PI / 2 - (i + 1) * segStep;
      const seg = new THREE.Mesh(
        new THREE.RingGeometry(0.31, 0.335, 3, 1, startAngle, segStep * 0.92),
        progMat
      );
      seg.position.set(0, 0, PLAY_Z + 0.002);
      seg.visible = false;
      rootGroup.add(seg);
      progressSegments.push(seg);
    }

    // Small hand dots (left: teal solid, right: orange dashed)
    leftDot = createEdgedDisc(0.035, 0x3FB8AF, false);
    leftDot.group.position.set(-0.3, 0, PLAY_Z + 0.02);
    leftDot.group.visible = false;
    rootGroup.add(leftDot.group);

    rightDot = createEdgedDisc(0.035, 0xF29E4C, true);
    rightDot.group.position.set(0.3, 0, PLAY_Z + 0.02);
    rightDot.group.visible = false;
    rootGroup.add(rightDot.group);

    // Game-owned text sprites
    mainPrompt = createPromptSprite(1024, 160, 1.35, 0.21);
    mainPrompt.mesh.position.set(0, 0.44, PLAY_Z + 0.05);
    rootGroup.add(mainPrompt.mesh);

    handPrompt = createPromptSprite(1280, 160, 1.55, 0.19);
    handPrompt.mesh.position.set(0, -0.44, PLAY_Z + 0.05);
    rootGroup.add(handPrompt.mesh);
  }

  function resetRoundAccumulators() {
    musicHandSum = 0;
    musicHandCount = 0;
    musicHeadSum = 0;
    musicHeadCount = 0;
    freezeHandSamples = [];
    freezeHeadSamples = [];
    freezeVisibleCount = 0;
    freezeTotalCount = 0;
    freezeStillTime = 0;
    for (const seg of progressSegments) seg.visible = false;
  }

  function beginSessionIfNeeded() {
    if (sessionStarted) return;
    sessionStarted = true;
    logger.startSession({
      gameId: 'musicalStatues',
      participantId: window.__participantId || 'P001',
      config: { ...CONFIG },
      levelMode: diffCfg.canAdapt ? 'auto' : 'fixed',
      startLevel: state.level,
    });
  }

  function finishFreezeRound() {
    const lvl = LEVELS[state.level - 1];
    const handEval = evaluateFreeze(freezeHandSamples, {
      threshold: lvl.threshold,
      stableSeconds: CONFIG.stableSeconds,
      maxStopSeconds: lvl.maxStopSeconds,
      allowedMovingFraction: CONFIG.allowedMovingFraction,
    });
    const headEval = evaluateFreeze(freezeHeadSamples, {
      threshold: CONFIG.headThreshold,
      stableSeconds: CONFIG.stableSeconds,
      maxStopSeconds: lvl.maxStopSeconds,
      allowedMovingFraction: CONFIG.allowedMovingFraction,
    });

    const handsVisFrac = freezeTotalCount > 0 ? freezeVisibleCount / freezeTotalCount : 0;
    const handsMostlyVisible = handsVisFrac > 0.5;
    const success = headEval.success && (!handsMostlyVisible || handEval.success);

    if (state.isWarmup) {
      roundIndex += 1;
      if (roundIndex >= CONFIG.warmupRounds) {
        state.isWarmup = false;
        beginSessionIfNeeded();
      }
      return;
    }

    state.freezesTotal += 1;
    if (success) {
      state.freezesPassed += 1;
      state.score += 10;
    }

    const record = {
      type: 'round',
      roundIndex: state.freezesTotal,
      level: state.level,
      musicSeconds: lvl.musicSeconds,
      freezeSeconds: lvl.freezeSeconds,
      handsVisible: Number(handsVisFrac.toFixed(3)),
      handStopLatency: handEval.stopLatency,
      handMovingFraction: Number(handEval.movingFraction.toFixed(3)),
      handMeanSpeedAfterStop: handEval.meanSpeedAfterStop != null ? Number(handEval.meanSpeedAfterStop.toFixed(3)) : null,
      handPeak: handEval.peakAfterStop != null ? Number(handEval.peakAfterStop.toFixed(3)) : null,
      headStopLatency: headEval.stopLatency,
      headMovingFraction: Number(headEval.movingFraction.toFixed(3)),
      headMeanSpeedAfterStop: headEval.meanSpeedAfterStop != null ? Number(headEval.meanSpeedAfterStop.toFixed(3)) : null,
      headPeak: headEval.peakAfterStop != null ? Number(headEval.peakAfterStop.toFixed(3)) : null,
      musicActivityHand: musicHandCount > 0 ? Number((musicHandSum / musicHandCount).toFixed(3)) : null,
      musicActivityHead: musicHeadCount > 0 ? Number((musicHeadSum / musicHeadCount).toFixed(2)) : 0,
      success,
    };
    roundsLog.push(record);
    logger.addEvent(record);

    if (diffCfg.canAdapt) {
      recentOutcomes.push(success ? 'hit' : 'miss');
      if (recentOutcomes.length > 10) recentOutcomes.shift();
      sinceLevelChange += 1;
      if (sinceLevelChange >= 10 && recentOutcomes.length >= 10) {
        const prev = state.level;
        const next = nextLevel(prev, recentOutcomes, LEVELS.length);
        sinceLevelChange = 0;
        if (next !== prev) {
          state.level = next;
          logger.addEvent({ type: 'levelChange', from: prev, to: next, atRound: roundsLog.length });
        }
      }
    }
  }

  function onStart() {
    window.setHandPosition = setHandPosition;
    diffCfg = resolveDifficultyConfig();
    state.duration = resolveDuration();
    state.remaining = state.duration;
    state.score = 0;
    state.freezesPassed = 0;
    state.freezesTotal = 0;
    state.level = diffCfg.startLevel;
    state.isWarmup = CONFIG.warmupRounds > 0;
    state.startTime = performance.now() / 1000;
    state.paused = false;

    sessionStarted = false;
    sessionEnded = false;
    lastFinishedSession = null;
    phase = 'music';
    phaseElapsed = 0;
    roundIndex = 0;
    roundsLog = [];
    recentOutcomes = [];
    sinceLevelChange = 0;
    wasManualPaused = false;
    overlayAlpha = 0;
    lastHeadSampleMs = 0;
    prevHeadAngles = null;
    lpHeadSpeed = 0;
    hands.L.lpSpeed = 0;
    hands.R.lpSpeed = 0;

    resetRoundAccumulators();
    if (overlayMat) overlayMat.opacity = 0;
    if (circleFillMat) circleFillMat.color.setHex(0xF2C14E);
    if (circleGroup) circleGroup.scale.setScalar(1);
    if (rootGroup) rootGroup.visible = true;

    if (CONFIG.warmupRounds === 0) {
      beginSessionIfNeeded();
    }
    startMusic();
  }

  function onStop() {
    stopMusic();
    if (sessionEnded) return lastFinishedSession;
    sessionEnded = true;
    state.startTime = null;
    if (rootGroup) rootGroup.visible = false;
    if (sessionStarted) {
      logger.addEvent({ type: 'gameSummary', ...summarise(roundsLog) });
      lastFinishedSession = logger.endSession();
    } else {
      lastFinishedSession = null;
    }
    return lastFinishedSession;
  }

  function update(dt) {
    if (!state.startTime || sessionEnded) return;
    const step = typeof dt === 'number' && dt > 0 ? dt : 1 / 60;

    const manualPaused = Boolean(window.__gamePaused);
    state.paused = manualPaused;

    if (sessionStarted && manualPaused !== wasManualPaused) {
      const wNow = Date.now();
      if (manualPaused) {
        pauseWallStart = wNow;
        stopMusic();
        logger.addEvent({ type: 'pause', reason: 'manual', t: wNow });
      } else {
        if (phase === 'music') startMusic();
        logger.addEvent({ type: 'resume', reason: 'manual', t: wNow, duration: wNow - pauseWallStart });
      }
      wasManualPaused = manualPaused;
    } else if (manualPaused) {
      stopMusic();
    }

    if (manualPaused) {
      return;
    }

    state.remaining = Math.max(0, state.remaining - step);
    if (state.remaining <= 0) {
      const summary = { score: state.score, hits: state.freezesPassed, missed: state.freezesTotal - state.freezesPassed };
      const finished = onStop();
      window.dispatchEvent(new CustomEvent('gameover', { detail: { ...summary, session: finished } }));
      return;
    }

    // M-key gentle circular motion simulation for desktop testing
    if (mSimActive) {
      mSimAngle += step * 0.6 * Math.PI * 2;
      setHandPosition('R', 0.5 + 0.15 * Math.cos(mSimAngle), 0.5 + 0.15 * Math.sin(mSimAngle));
    }

    const nowMs = performance.now();
    const handLast = getHandLast();
    const visMs = CONFIG.visibleSeconds * 1000;
    const leftLastMs = Math.max(hands.L.lastMs, (handLast && handLast.L) || 0);
    const rightLastMs = Math.max(hands.R.lastMs, (handLast && handLast.R) || 0);
    const leftVisible = leftLastMs > 0 && nowMs - leftLastMs <= visMs;
    const rightVisible = rightLastMs > 0 && nowMs - rightLastMs <= visMs;

    // Decay hand speed toward 0 on frames where no new position arrived
    for (const key of ['L', 'R']) {
      const h = hands[key];
      if (!h.updated) {
        h.lpSpeed = lowPass(h.lpSpeed, 0, CONFIG.handAlpha);
      }
      h.updated = false;
    }

    // Update hand dots in 3D scene
    if (leftDot) {
      leftDot.group.visible = leftVisible;
      if (leftVisible) {
        leftDot.group.position.set((hands.L.nx - 0.5) * PLAY_W, (0.5 - hands.L.ny) * PLAY_H, PLAY_Z + 0.02);
      }
    }
    if (rightDot) {
      rightDot.group.visible = rightVisible;
      if (rightVisible) {
        rightDot.group.position.set((hands.R.nx - 0.5) * PLAY_W, (0.5 - hands.R.ny) * PLAY_H, PLAY_Z + 0.02);
      }
    }

    const handsVisible = leftVisible || rightVisible;
    let handSpeed = 0;
    if (leftVisible && rightVisible) handSpeed = (hands.L.lpSpeed + hands.R.lpSpeed) * 0.5;
    else if (leftVisible) handSpeed = hands.L.lpSpeed;
    else if (rightVisible) handSpeed = hands.R.lpSpeed;

    // Head speed from roll & pitch (ignore yaw)
    const ang = getHeadAngles();
    if (prevHeadAngles) {
      const dRoll = ang.roll - prevHeadAngles.roll;
      const dPitch = ang.pitch - prevHeadAngles.pitch;
      const instHead = Math.hypot(dRoll, dPitch) / step;
      lpHeadSpeed = lowPass(lpHeadSpeed, instHead, CONFIG.headAlpha);
    }
    prevHeadAngles = { roll: ang.roll, pitch: ang.pitch };

    if (sessionStarted && nowMs - lastHeadSampleMs >= 100) {
      lastHeadSampleMs = nowMs;
      logger.sampleHead(ang.roll, ang.pitch, ang.yaw, nowMs);
    }

    // Phase progression & visuals
    const lvl = LEVELS[state.level - 1];
    phaseElapsed += step;
    const next = nextPhase(phase, phaseElapsed, lvl.musicSeconds, lvl.freezeSeconds);

    if (next !== phase) {
      if (phase === 'music' && next === 'freeze') {
        phase = 'freeze';
        phaseElapsed = 0;
        freezeHandSamples = [];
        freezeHeadSamples = [];
        freezeVisibleCount = 0;
        freezeTotalCount = 0;
        freezeStillTime = 0;
        stopMusic();
        playFreezeCue();
      } else if (phase === 'freeze' && next === 'music') {
        finishFreezeRound();
        phase = 'music';
        phaseElapsed = 0;
        resetRoundAccumulators();
        startMusic();
      }
    }

    // Smoothly fade overlay (0.8s)
    const targetOverlay = phase === 'freeze' ? CONFIG.overlayOpacity : 0;
    const overlayRate = CONFIG.overlayOpacity / 0.8;
    if (overlayAlpha < targetOverlay) {
      overlayAlpha = Math.min(targetOverlay, overlayAlpha + overlayRate * step);
    } else if (overlayAlpha > targetOverlay) {
      overlayAlpha = Math.max(targetOverlay, overlayAlpha - overlayRate * step);
    }
    if (overlayMat) overlayMat.opacity = overlayAlpha;

    if (phase === 'music') {
      if (circleFillMat) circleFillMat.color.setHex(0xF2C14E);
      if (circleGroup) {
        const s = 1.04 + 0.04 * Math.sin((phaseElapsed / 1.4) * Math.PI * 2);
        circleGroup.scale.setScalar(s);
      }
      for (const seg of progressSegments) seg.visible = false;

      if (handsVisible) {
        musicHandSum += handSpeed;
        musicHandCount += 1;
      }
      musicHeadSum += lpHeadSpeed;
      musicHeadCount += 1;

      if (mainPrompt) {
        drawPromptBadge(mainPrompt.canvas, mainPrompt.ctx, mainPrompt.tex, 'Move your arms gently to the music', mainPrompt.lastRef);
      }
    } else {
      if (circleFillMat) circleFillMat.color.setHex(0x7FA7D9);
      if (circleGroup) circleGroup.scale.setScalar(1.0);

      freezeTotalCount += 1;
      if (handsVisible) {
        freezeVisibleCount += 1;
        freezeHandSamples.push([phaseElapsed, handSpeed]);
      }
      freezeHeadSamples.push([phaseElapsed, lpHeadSpeed]);

      const currentlyStill = lpHeadSpeed <= CONFIG.headThreshold && (!handsVisible || handSpeed <= lvl.threshold);
      if (currentlyStill) {
        freezeStillTime += step;
      }
      const prog = Math.max(0, Math.min(1, freezeStillTime / lvl.freezeSeconds));
      const litCount = Math.round(prog * progressSegments.length);
      for (let i = 0; i < progressSegments.length; i++) {
        progressSegments[i].visible = i < litCount;
      }

      const promptText = freezeStillTime >= CONFIG.stableSeconds
        ? 'Well done. Keep holding'
        : 'Freeze! Hold still';
      if (mainPrompt) {
        drawPromptBadge(mainPrompt.canvas, mainPrompt.ctx, mainPrompt.tex, promptText, mainPrompt.lastRef);
      }
    }

    if (handPrompt) {
      const noHandText = handsVisible ? '' : "I can't see your hands. Head movement still counts.";
      drawPromptBadge(handPrompt.canvas, handPrompt.ctx, handPrompt.tex, noHandText, handPrompt.lastRef);
    }
  }

  function getState() {
    return { ...state };
  }

  function getHudText() {
    return {
      left: `Freezes: ${state.freezesPassed}`,
      right: `Time: ${Math.max(0, Math.ceil(state.remaining))}`,
    };
  }

  function getResultsSummary() {
    const s = summarise(roundsLog);
    const meanStop = s.meanStopLatency != null ? `${s.meanStopLatency.toFixed(2)} s` : '—';
    const handStill = s.meanHandMovingFraction != null ? `${Math.round((1 - s.meanHandMovingFraction) * 100)}%` : '—';
    const headStill = s.meanHeadMovingFraction != null ? `${Math.round((1 - s.meanHeadMovingFraction) * 100)}%` : '—';
    const musicHand = s.meanMusicActivityHand != null ? `${s.meanMusicActivityHand.toFixed(2)}` : '—';
    const musicHead = s.meanMusicActivityHead != null ? `${s.meanMusicActivityHead.toFixed(1)}°/s` : '—';
    const handsVis = s.handsVisibleFraction != null ? `${Math.round(s.handsVisibleFraction * 100)}%` : '—';

    return {
      title: 'Musical Statues',
      rows: [
        { label: 'Freezes Passed', value: `${s.freezesPassed} / ${s.freezesTotal}` },
        { label: 'Mean Stop Time', value: meanStop },
        { label: 'Hand Stillness', value: handStill },
        { label: 'Head Stillness', value: headStill },
        { label: 'Music Movement (Hands)', value: musicHand },
        { label: 'Music Movement (Head)', value: musicHead },
        { label: 'Hands Visible', value: handsVis },
        { label: 'Final Level', value: state.level },
      ],
    };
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
    setHandPosition,
  };
}
