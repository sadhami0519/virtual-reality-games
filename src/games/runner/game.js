// src/games/runner/game.js
import * as THREE from 'three';
import { getParam, getFlag } from '../../core/params.js';
import { getLean, getStoredLeanCalibration } from '../../core/lean.js';
import { nextLevel } from '../../core/adapt.js';
import { playHit, playMilestone } from '../../core/audio.js';
import logger from '../../core/logger.js';
import {
  LEVELS,
  laneFromLean,
  pickStarLane,
  pickRockLanes,
  resolveWave,
  firstStableLane,
  summarise,
} from './logic.js';

const CONFIG = {
  laneSpacing: getParam('rn_lane', 0.5, 0.25, 0.9),
  objectY: getParam('rn_y', -0.15, -0.45, 0.2),
  spawnZ: getParam('rn_spawnz', -4.0, -8.0, -2.0),
  markerZ: getParam('rn_markerz', -1.2, -2.0, -0.8),
  hysteresis: getParam('rn_hyst', 0.10, 0.02, 0.25),
  laneStableMs: getParam('rn_stable', 300, 100, 1000),
  laneSmooth: getParam('rn_smooth', 8, 2, 20),
  maxWavesInFlight: Math.round(getParam('rn_maxwaves', 2, 1, 2)),
  startLevel: Math.round(getParam('startlevel', 2, 1, LEVELS.length)),
  warmupWaves: Math.round(getParam('rn_warmup', 1, 0, 3)),
};

function createStarShape(outerR, innerR) {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return shape;
}

function createRoundedHexShape(radius) {
  const shape = new THREE.Shape();
  const pts = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    pts.push(new THREE.Vector2(Math.cos(a) * radius, Math.sin(a) * radius * 0.78));
  }
  for (let i = 0; i < 6; i++) {
    const cur = pts[i];
    const next = pts[(i + 1) % 6];
    const mid = cur.clone().lerp(next, 0.2);
    const end = cur.clone().lerp(next, 0.8);
    if (i === 0) shape.moveTo(mid.x, mid.y);
    else shape.lineTo(mid.x, mid.y);
    shape.lineTo(end.x, end.y);
    shape.quadraticCurveTo(next.x, next.y, pts[(i + 1) % 6].clone().lerp(pts[(i + 2) % 6], 0.2).x, pts[(i + 1) % 6].clone().lerp(pts[(i + 2) % 6], 0.2).y);
  }
  shape.closePath();
  return shape;
}

function createEdgedShapeGroup(shapeFn, radius, fillColor) {
  const group = new THREE.Group();
  const fillMat = new THREE.MeshBasicMaterial({ color: fillColor, transparent: true, opacity: 1 });
  const lightMat = new THREE.MeshBasicMaterial({ color: 0xF4F1EA, transparent: true, opacity: 1 });
  const darkMat = new THREE.MeshBasicMaterial({ color: 0x1F2A33, transparent: true, opacity: 1 });

  const fillMesh = new THREE.Mesh(new THREE.ShapeGeometry(shapeFn(radius)), fillMat);
  const lightMesh = new THREE.Mesh(new THREE.ShapeGeometry(shapeFn(radius + 0.010)), lightMat);
  lightMesh.position.z = -0.001;
  const darkMesh = new THREE.Mesh(new THREE.ShapeGeometry(shapeFn(radius + 0.022)), darkMat);
  darkMesh.position.z = -0.002;

  group.add(darkMesh, lightMesh, fillMesh);
  return { group, mats: [fillMat, lightMat, darkMat], fillMat };
}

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

export function createRunnerGame() {
  let rootGroup = null;
  let markerGroup = null;
  let markerX = 0;
  let wavePool = [];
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
    stars: 0,
    bumped: 0,
    missed: 0,
    duration: 300,
    remaining: 300,
    isWarmup: true,
    startTime: null,
    paused: false,
    level: diffCfg.startLevel,
  };

  let sessionStarted = false;
  let sessionEnded = false;
  let lastFinishedSession = null;
  let warmupSpawned = 0;
  let currentLane = 1;
  let lastStarLane = null;
  let spawnTimer = 0;
  let waveCounter = 0;
  let streak = 0;
  let wavesLog = [];
  let recentOutcomes = [];
  let sinceLevelChange = 0;
  let wasManualPaused = false;
  let wasSensorPaused = false;
  let pauseWallStart = 0;

  function resolveDuration() {
    const urlDur = getParam('duration', 0, 10, 600);
    if (urlDur >= 10) return urlDur;
    const uiDur = typeof window.__sessionDuration === 'number' ? window.__sessionDuration : 300;
    return Math.max(10, Math.min(600, uiDur));
  }

  function laneX(lane) {
    return (lane - 1) * CONFIG.laneSpacing;
  }

  function init(scene) {
    rootGroup = new THREE.Group();
    rootGroup.visible = false;
    scene.add(rootGroup);

    // 3 lane guides on ground (y = -0.30) from spawnZ to z = -0.8
    const guideLen = Math.abs(CONFIG.spawnZ - -0.8);
    const guideGeom = new THREE.PlaneGeometry(0.03, guideLen);
    const guideMat = new THREE.MeshBasicMaterial({
      color: 0xF4F1EA,
      transparent: true,
      opacity: 0.15,
      side: THREE.DoubleSide,
    });
    for (let lane = 0; lane < 3; lane++) {
      const guide = new THREE.Mesh(guideGeom, guideMat);
      guide.rotation.x = -Math.PI / 2;
      guide.position.set(laneX(lane), -0.30, (CONFIG.spawnZ + -0.8) / 2);
      rootGroup.add(guide);
    }

    // Player marker at markerZ with two-tone edge + soft glow
    markerGroup = new THREE.Group();
    const markerRing = new THREE.Mesh(
      new THREE.RingGeometry(0.06, 0.10, 28),
      new THREE.MeshBasicMaterial({ color: 0x3FB8AF, side: THREE.DoubleSide })
    );
    const markerEdgeLight = new THREE.Mesh(
      new THREE.RingGeometry(0.10, 0.110, 28),
      new THREE.MeshBasicMaterial({ color: 0xF4F1EA, side: THREE.DoubleSide })
    );
    const markerEdgeDark = new THREE.Mesh(
      new THREE.RingGeometry(0.110, 0.122, 28),
      new THREE.MeshBasicMaterial({ color: 0x1F2A33, side: THREE.DoubleSide })
    );
    const markerGlow = new THREE.Mesh(
      new THREE.RingGeometry(0.06, 0.145, 28),
      new THREE.MeshBasicMaterial({ color: 0x3FB8AF, transparent: true, opacity: 0.35, side: THREE.DoubleSide })
    );
    markerGlow.position.z = -0.002;
    markerGroup.add(markerGlow, markerEdgeDark, markerEdgeLight, markerRing);
    markerGroup.position.set(0, CONFIG.objectY, CONFIG.markerZ);
    rootGroup.add(markerGroup);

    // Wave pool (maxWavesInFlight waves x 3 objects)
    for (let i = 0; i < CONFIG.maxWavesInFlight; i++) {
      const star = createEdgedShapeGroup((r) => createStarShape(r, r * 0.45), 0.11, 0xF2C14E);
      star.group.visible = false;
      rootGroup.add(star.group);

      const rocks = [];
      for (let k = 0; k < 2; k++) {
        const rock = createEdgedShapeGroup((r) => createRoundedHexShape(r), 0.12, 0x7A6F66);
        rock.group.visible = false;
        rootGroup.add(rock.group);
        rocks.push(rock);
      }

      wavePool.push({
        active: false,
        resolved: false,
        fading: false,
        fadeAge: 0,
        passAge: 0,
        isWarmup: false,
        waveIndex: 0,
        level: 1,
        speed: 0.45,
        z: CONFIG.spawnZ,
        starLane: 1,
        rockLanes: [],
        star,
        rocks,
        spawnTimeMs: 0,
        alreadyInLane: false,
        samples: [],
        peakLean: 0,
        laneChanges: 0,
        prevSampleLane: 1,
        timeInStarSec: 0,
        totalActiveSec: 0,
      });
    }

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
    promptSprite.position.set(0, -0.52, CONFIG.markerZ + 0.02);
    rootGroup.add(promptSprite);
  }

  function hideWave(w) {
    w.active = false;
    w.star.group.visible = false;
    for (const r of w.rocks) r.group.visible = false;
  }

  function spawnWave(isWarmup) {
    const slot = wavePool.find((w) => !w.active);
    if (!slot) return;

    const lvl = LEVELS[state.level - 1];
    const starLane = isWarmup ? 2 : pickStarLane(lastStarLane, lvl.edgeShare, Math.random(), Math.random());
    lastStarLane = starLane;
    const rockLanes = isWarmup ? [] : pickRockLanes(starLane, lvl.rocks, Math.random());

    slot.active = true;
    slot.resolved = false;
    slot.fading = false;
    slot.fadeAge = 0;
    slot.passAge = 0;
    slot.isWarmup = isWarmup;
    slot.waveIndex = isWarmup ? 0 : ++waveCounter;
    slot.level = state.level;
    slot.speed = lvl.speed;
    slot.z = CONFIG.spawnZ;
    slot.starLane = starLane;
    slot.rockLanes = rockLanes;
    slot.spawnTimeMs = performance.now();
    slot.alreadyInLane = currentLane === starLane;
    slot.samples = [[0, currentLane]];
    slot.peakLean = 0;
    slot.laneChanges = 0;
    slot.prevSampleLane = currentLane;
    slot.timeInStarSec = 0;
    slot.totalActiveSec = 0;

    slot.star.fillMat.color.setHex(0xF2C14E);
    for (const m of slot.star.mats) m.opacity = 1;
    slot.star.group.position.set(laneX(starLane), CONFIG.objectY, CONFIG.spawnZ);
    slot.star.group.rotation.z = 0;
    slot.star.group.visible = true;

    for (let i = 0; i < 2; i++) {
      const rock = slot.rocks[i];
      if (i < rockLanes.length) {
        for (const m of rock.mats) m.opacity = 1;
        rock.group.position.set(laneX(rockLanes[i]), CONFIG.objectY, CONFIG.spawnZ);
        rock.group.visible = true;
      } else {
        rock.group.visible = false;
      }
    }
  }

  function onStop() {
    if (sessionEnded) return lastFinishedSession;
    sessionEnded = true;
    state.startTime = null;
    if (rootGroup) rootGroup.visible = false;
    for (const w of wavePool) hideWave(w);
    if (sessionStarted) {
      logger.addEvent({ type: 'gameSummary', ...summarise(wavesLog) });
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
    state.stars = 0;
    state.bumped = 0;
    state.missed = 0;
    state.level = diffCfg.startLevel;
    state.isWarmup = CONFIG.warmupWaves > 0;
    state.startTime = performance.now() / 1000;
    state.paused = false;

    sessionStarted = false;
    sessionEnded = false;
    lastFinishedSession = null;
    warmupSpawned = 0;
    currentLane = 1;
    markerX = 0;
    lastStarLane = null;
    spawnTimer = 0;
    waveCounter = 0;
    streak = 0;
    wavesLog = [];
    recentOutcomes = [];
    sinceLevelChange = 0;
    wasManualPaused = false;
    wasSensorPaused = false;

    for (const w of wavePool) hideWave(w);
    if (markerGroup) markerGroup.position.set(0, CONFIG.objectY, CONFIG.markerZ);
    if (rootGroup) rootGroup.visible = true;

    if (CONFIG.warmupWaves === 0) {
      sessionStarted = true;
      logger.startSession({
        gameId: 'runner',
        participantId: window.__participantId || 'P001',
        config: { ...CONFIG },
        levelMode: diffCfg.canAdapt ? 'auto' : 'fixed',
        startLevel: state.level,
        leanCalibration: getStoredLeanCalibration(),
      });
    }
  }

  function update(dt) {
    if (!state.startTime || sessionEnded) return;
    const step = typeof dt === 'number' ? dt : 1 / 60;
    const lean = getLean();
    const leanOk = Boolean(lean && lean.active);
    const manualPaused = Boolean(window.__gamePaused);
    const isPaused = manualPaused || !leanOk;
    state.paused = isPaused;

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
        detail: { score: state.score, stars: state.stars, bumped: state.bumped, missed: state.missed, session: finished },
      }));
      return;
    }

    const lvl = LEVELS[state.level - 1];
    currentLane = laneFromLean(lean.x, currentLane, lvl.threshold, CONFIG.hysteresis);
    const targetX = laneX(currentLane);
    markerX += (targetX - markerX) * Math.min(1, CONFIG.laneSmooth * step);
    markerGroup.position.set(markerX, CONFIG.objectY, CONFIG.markerZ);

    // Warm-up vs normal spawning
    const inFlight = wavePool.filter((w) => w.active).length;
    if (warmupSpawned < CONFIG.warmupWaves) {
      state.isWarmup = true;
      if (inFlight === 0) {
        spawnWave(true);
        warmupSpawned += 1;
      }
    } else {
      const warmupStillActive = wavePool.some((w) => w.active && w.isWarmup);
      state.isWarmup = warmupStillActive;
      if (!warmupStillActive && !sessionStarted) {
        sessionStarted = true;
        spawnTimer = lvl.interval; // spawn first real wave immediately
        logger.startSession({
          gameId: 'runner',
          participantId: window.__participantId || 'P001',
          config: { ...CONFIG },
          levelMode: diffCfg.canAdapt ? 'auto' : 'fixed',
          startLevel: state.level,
          leanCalibration: getStoredLeanCalibration(),
        });
      }
      if (!warmupStillActive) {
        spawnTimer += step;
        if (spawnTimer >= lvl.interval && inFlight < CONFIG.maxWavesInFlight) {
          spawnTimer = 0;
          spawnWave(false);
        }
      }
    }

    drawPromptBadge(
      promptCanvas,
      promptCtx,
      promptTex,
      state.isWarmup ? 'Lean to the right to catch the star' : 'Lean to catch the star',
      lastPrompt
    );

    const nowMs = performance.now();
    for (const w of wavePool) {
      if (!w.active) continue;

      if (!w.resolved) {
        w.z += w.speed * step;
        w.star.group.position.z = w.z;
        w.star.group.rotation.z += ((20 * Math.PI) / 180) * step;
        for (let i = 0; i < w.rockLanes.length; i++) {
          w.rocks[i].group.position.z = w.z;
        }

        w.totalActiveSec += step;
        if (currentLane === w.starLane) w.timeInStarSec += step;
        w.samples.push([nowMs - w.spawnTimeMs, currentLane]);
        if (currentLane !== w.prevSampleLane) {
          w.laneChanges += 1;
          w.prevSampleLane = currentLane;
        }
        if (w.starLane === 0 && -lean.x > w.peakLean) w.peakLean = -lean.x;
        if (w.starLane === 2 && lean.x > w.peakLean) w.peakLean = lean.x;

        if (w.z >= CONFIG.markerZ) {
          w.resolved = true;
          w.fading = true;
          w.fadeAge = 0;
          w.passAge = 0;
          const outcome = resolveWave(currentLane, w.starLane, w.rockLanes);

          if (outcome === 'collected') {
            w.star.fillMat.color.setHex(0x7BC043);
            if (!w.isWarmup) {
              state.stars += 1;
              state.score += 10;
              streak += 1;
              playHit(streak);
              if (state.stars % 10 === 0) playMilestone();
            } else {
              playHit(1);
            }
          } else {
            if (!w.isWarmup) {
              streak = 0;
              if (outcome === 'bumped') state.bumped += 1;
              else state.missed += 1;
            }
          }

          if (!w.isWarmup && sessionStarted) {
            const stableAt = firstStableLane(w.samples, w.starLane, CONFIG.laneStableMs);
            const record = {
              type: 'wave',
              waveIndex: w.waveIndex,
              level: w.level,
              speed: w.speed,
              starLane: w.starLane,
              rockLanes: [...w.rockLanes],
              outcome,
              laneAtArrival: currentLane,
              alreadyInLane: w.alreadyInLane,
              decisionMs: stableAt !== null ? Math.round(stableAt) : null,
              peakLean: w.starLane === 1 ? 0 : Number(w.peakLean.toFixed(3)),
              laneChanges: w.laneChanges,
              timeInStarLaneFraction: w.totalActiveSec > 0
                ? Number((w.timeInStarSec / w.totalActiveSec).toFixed(3))
                : 0,
            };
            wavesLog.push(record);
            logger.addEvent(record);

            if (diffCfg.canAdapt) {
              recentOutcomes.push(outcome === 'collected' ? 'hit' : 'miss');
              if (recentOutcomes.length > 10) recentOutcomes.shift();
              sinceLevelChange += 1;
              if (sinceLevelChange >= 10 && recentOutcomes.length >= 10) {
                const prev = state.level;
                const next = nextLevel(prev, recentOutcomes, LEVELS.length);
                sinceLevelChange = 0;
                if (next !== prev) {
                  state.level = next;
                  logger.addEvent({ type: 'levelChange', from: prev, to: next, atWave: wavesLog.length });
                }
              }
            }
          }
        }
      } else {
        w.z += w.speed * step;
        w.star.group.position.z = w.z;
        for (let i = 0; i < w.rockLanes.length; i++) {
          w.rocks[i].group.position.z = w.z;
        }
        w.fadeAge += step;
        w.passAge += step;
        const opacity = Math.max(0, 1 - w.fadeAge / 0.5);
        for (const m of w.star.mats) m.opacity = opacity;
        for (let i = 0; i < w.rockLanes.length; i++) {
          for (const m of w.rocks[i].mats) m.opacity = opacity;
        }
        if (w.passAge >= 0.6) {
          hideWave(w);
        }
      }
    }
  }

  function getState() {
    return { ...state };
  }

  function getHudText() {
    return {
      left: `Stars: ${state.stars}`,
      right: `Time: ${Math.max(0, Math.ceil(state.remaining))}`,
    };
  }

  function getResultsSummary() {
    const s = summarise(wavesLog);
    const meanDecSec = s.meanDecisionMs != null ? `${(s.meanDecisionMs / 1000).toFixed(2)} s` : '—';
    const peakLeft = s.meanPeakLeanLeft != null ? `${Math.round(s.meanPeakLeanLeft * 100)}%` : '—';
    const peakRight = s.meanPeakLeanRight != null ? `${Math.round(s.meanPeakLeanRight * 100)}%` : '—';
    return {
      title: 'Runner',
      rows: [
        { label: 'Stars Caught', value: s.reachedCount },
        { label: 'Rocks Bumped', value: s.bumpedCount },
        { label: 'Stars Missed', value: s.missedCount },
        { label: 'Mean Decision Time', value: meanDecSec },
        { label: 'Mean Peak Lean (Left)', value: peakLeft },
        { label: 'Mean Peak Lean (Right)', value: peakRight },
        { label: 'Lane Changes / Wave', value: s.meanLaneChangesPerWave ?? '—' },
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
  };
}
