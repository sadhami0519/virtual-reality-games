// src/game.js
import * as THREE from 'three';
import { initFruits, getFruitModel, showCutHalves, updateHalves, FRUIT_TYPES } from './fruits.js';
import { initEffects, spawnHitEffects, updateEffects, resetEffects } from '../../core/effects.js';
import { initAudio, playHit, playMilestone } from '../../core/audio.js';
import { initHands, updateHands, resetHands } from '../../core/hands.js';
import logger from '../../core/logger.js';
import { getAlign } from '../../core/alignment.js';
import { getActiveGame } from '../../core/gameRegistry.js';
import { getStoredLeanCalibration } from '../../core/lean.js';
import { createDifficulty, getBiasedSide } from './difficulty.js';

/* Configuration for launch physics */
const SPEED_CLASSES = {
  // slow fruit: gentle arc, long hang time
  slow: { gravity: 0.30, apexHeight: 0.85 },
  // medium fruit: a bit steeper, moderate hang
  medium: { gravity: 0.70, apexHeight: 0.95 },
  // fast fruit: sharp arc, quick flight
  fast: { gravity: 1.60, apexHeight: 1.00 },
};
const MAX_LAUNCH_SPEED = 2.0;

const SPEED_PROFILES = {
  gentle: { weights: { slow: 0.75, medium: 0.25, fast: 0 }, interval: 2.5, maxConcurrent: 1 },
  mixed:  { weights: { slow: 0.45, medium: 0.35, fast: 0.20 }, interval: 2.0, maxConcurrent: 2 },
  arcade: { weights: { slow: 0.15, medium: 0.40, fast: 0.45 }, interval: 1.5, maxConcurrent: 2 },
};

// Plane geometry (metres)
const PLANE = { width: 1.6, height: 1.0, bottomY: -0.5 };
const LAUNCH_LINE = PLANE.bottomY - 0.15; // 0.15 m below bottom
const DESPAWN_LINE = LAUNCH_LINE - 0.25; // 0.25 m below launch line

// Hit radii (metres)
const FRUIT_RADIUS = 0.15;
const HAND_RADIUS = 0.07;
const BASE_HIT_RADIUS = FRUIT_RADIUS * 1.3 + HAND_RADIUS;
const SPEED_HIT_BONUS = { slow: 0, medium: 0.03, fast: 0.06 };
const SLICE_MIN_SPEED = 0.3; // m/s
const HAND_Z = -1.2;
const RING_Z = -1.19;

function distSqPointToSegment(p, a, b) {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const lenSq = abx * abx + aby * aby;
  if (lenSq === 0) {
    const dx = p.x - a.x;
    const dy = p.y - a.y;
    return dx * dx + dy * dy;
  }
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby) / lenSq));
  const cx = a.x + t * abx;
  const cy = a.y + t * aby;
  const dx = p.x - cx;
  const dy = p.y - cy;
  return dx * dx + dy * dy;
}

export function hitTest(handPrev, handCur, fruitPrev, fruitCur, radius) {
  if (!handPrev || !handCur || !fruitPrev || !fruitCur) return false;
  const rSq = radius * radius;
  return (
    distSqPointToSegment(fruitPrev, handPrev, handCur) <= rSq ||
    distSqPointToSegment(fruitCur, handPrev, handCur) <= rSq
  );
}

// Apex grid – 3×3 inside plane + far columns left/right
const ApexGrid = (() => {
  const cols = [];
  const stepX = PLANE.width / 4; // 0.4 m spacing
  cols.push(-PLANE.width / 2 + stepX); // -0.4
  cols.push(0);
  cols.push(PLANE.width / 2 - stepX); // 0.4
  const farOffset = PLANE.width / 2 + 0.2; // outside plane
  cols.push(-farOffset);
  cols.push(farOffset);
  const rows = [];
  const stepY = PLANE.height / 4; // 0.25 m spacing
  rows.push(PLANE.bottomY + stepY); // bottom row
  rows.push(0); // middle row
  rows.push(PLANE.bottomY + 3 * stepY); // top row (≤0.45 m)
  const cells = [];
  for (const c of cols) {
    for (const r of rows) {
      // Centre column is neutral ('C'), not 'R' — otherwise R is favoured 3:2
      cells.push({
        x: c,
        y: r,
        side: c < 0 ? 'L' : c > 0 ? 'R' : 'C',
        isEdge: Math.abs(c) > PLANE.width / 2,
      });
    }
  }
  return cells;
})();

function pickSpeedClass(profile) {
  const rnd = Math.random();
  let accum = 0;
  for (const [cls, w] of Object.entries(profile.weights)) {
    accum += w;
    if (rnd < accum) return cls;
  }
  return 'slow';
}

let lastCell = null;
let lastSide = null;

function pickApexCell(edgeShare = 0.4, favour = null) {
  const useEdge = Math.random() < edgeShare;
  const biased = getBiasedSide(favour);
  const targetSide = biased === 'left' ? 'L' : biased === 'right' ? 'R' : null;

  const candidates = ApexGrid.filter((c) => {
    if (c.isEdge !== useEdge) return false;
    if (lastCell && c.x === lastCell.x && c.y === lastCell.y) return false;
    if (targetSide) {
      return c.side === targetSide;
    }
    // Centre column is neutral — it never counts as repeating a side
    if (lastSide && c.side !== 'C' && c.side === lastSide) return false;
    return true;
  });
  // Defensive: if filtering ever empties the list, fall back to same edge/grid or full grid
  let pool = candidates;
  if (pool.length === 0) {
    pool = ApexGrid.filter((c) => c.isEdge === useEdge && (!targetSide || c.side === targetSide));
  }
  if (pool.length === 0) {
    pool = ApexGrid;
  }
  const cell = pool[Math.floor(Math.random() * pool.length)];
  lastCell = cell;
  if (cell.side !== 'C') lastSide = cell.side;
  return cell;
}

function resetApexPicker() {
  lastCell = null;
  lastSide = null;
}

function createFruit() {
  const shapes = [
    new THREE.SphereGeometry(0.15, 16, 16),
    new THREE.CylinderGeometry(0.12, 0.12, 0.2, 8, 1),
    new THREE.SphereGeometry(0.12, 8, 8).scale(1, 0.7, 1),
  ];
  const colors = [0xD94B3F, 0xF2A03D, 0xF2D14B, 0x7BC043];
  const geom = shapes[Math.floor(Math.random() * shapes.length)];
  const mat = new THREE.MeshBasicMaterial({ color: colors[Math.floor(Math.random() * colors.length)] });
  const mesh = new THREE.Mesh(geom, mat);
  mesh.visible = false;
  return mesh;
}

// Logical hand meshes and rings (kept invisible; visuals are in hands.js)
const handMaterialL = new THREE.MeshBasicMaterial({ color: 0x88ccff, transparent: true, opacity: 0, depthWrite: false });
const handMaterialR = new THREE.MeshBasicMaterial({ color: 0xffaa88, transparent: true, opacity: 0, depthWrite: false });
const handGeometry = new THREE.SphereGeometry(0.07, 12, 12);
const leftHandMesh = new THREE.Mesh(handGeometry, handMaterialL);
const rightHandMesh = new THREE.Mesh(handGeometry, handMaterialR);
const ringMaterialL = new THREE.MeshBasicMaterial({ color: 0x4488ff, transparent: true, opacity: 0, depthWrite: false });
const ringMaterialR = new THREE.MeshBasicMaterial({ color: 0xff8844, transparent: true, opacity: 0, depthWrite: false });
const ringGeometry = new THREE.RingGeometry(0.09, 0.11, 32);
const leftRing = new THREE.Mesh(ringGeometry, ringMaterialL);
const rightRing = new THREE.Mesh(ringGeometry, ringMaterialR);
leftRing.rotation.x = Math.PI / 2;
rightRing.rotation.x = Math.PI / 2;

export function initGame(scene, camera) {
  initFruits(scene);
  initEffects(scene);
  initAudio();
  initHands(scene);

  // Add hands and rings
  scene.add(leftHandMesh);
  scene.add(rightHandMesh);
  scene.add(leftRing);
  scene.add(rightRing);

  // Fruit pool — +1 slot so the warm-up fruit never steals a normal slot
  const maxConcurrent = Math.max(...Object.values(SPEED_PROFILES).map((p) => p.maxConcurrent));
  const maxPool = maxConcurrent + 1;
  const fruitPool = [];
  for (let i = 0; i < maxPool; i++) {
    const group = new THREE.Group();
    group.visible = false;
    const models = {};
    for (const type of FRUIT_TYPES) {
      const m = getFruitModel(type);
      m.visible = false;
      group.add(m);
      models[type] = m;
    }
    scene.add(group);
    fruitPool.push({ mesh: group, models, alive: false, data: {} });
  }

  // Game state
  const state = {
    score: 0,
    hits: 0,
    missed: 0,
    startTime: null,
    duration: 180,
    pausedTotal: 0,
    remaining: 180,
    isWarmup: false,
    lastSpawnTime: 0,
    lastUpdateTime: null,
    profile: null,
    spawnCounts: { slow: 0, medium: 0, fast: 0 },
    fruitAliveCount: 0,
    level: 2,
  };

  // Profile, duration, and difficulty selection
  const url = new URL(window.location.href);
  let profileName = 'gentle';
  let interactionMode = 'touch';

  function resolveSessionSettings() {
    const profileParam = url.searchParams.get('speed');
    if (profileParam && SPEED_PROFILES[profileParam]) {
      profileName = profileParam;
    } else if (window.__speedProfile && SPEED_PROFILES[window.__speedProfile]) {
      profileName = window.__speedProfile;
    } else {
      profileName = 'gentle';
    }
    state.profile = SPEED_PROFILES[profileName];

    const durationParam = parseInt(url.searchParams.get('duration'), 10);
    const defaultDur = typeof window.__sessionDuration === 'number' && !Number.isNaN(window.__sessionDuration)
      ? Math.max(10, Math.min(600, window.__sessionDuration))
      : 300;
    state.duration = Number.isNaN(durationParam) ? defaultDur : Math.max(10, Math.min(600, durationParam));
    state.remaining = state.duration;

    const modeParam = url.searchParams.get('mode');
    if (modeParam === 'slice' || modeParam === 'touch') {
      interactionMode = modeParam;
    } else if (window.__handMode === 'slice' || window.__handMode === 'touch') {
      interactionMode = window.__handMode;
    } else {
      interactionMode = 'touch';
    }
  }
  resolveSessionSettings();

  function resolveDifficultyConfig() {
    const levelParam = parseInt(url.searchParams.get('level'), 10);
    const startParam = parseInt(url.searchParams.get('startlevel'), 10);
    const adaptParam = url.searchParams.get('adapt');
    const favourParam = url.searchParams.get('favour');

    let fixedLevel = (!Number.isNaN(levelParam) && levelParam >= 1 && levelParam <= 6) ? levelParam : null;
    if (fixedLevel === null && window.__difficultyChoice && window.__difficultyChoice !== 'auto') {
      const uiLvl = parseInt(window.__difficultyChoice, 10);
      if (!Number.isNaN(uiLvl) && uiLvl >= 1 && uiLvl <= 6) fixedLevel = uiLvl;
    }
    const startLevel = (!Number.isNaN(startParam) && startParam >= 1 && startParam <= 6) ? startParam : 2;
    const adapt = adaptParam === '0' ? false : true;
    let favour = (favourParam === 'left' || favourParam === 'right') ? favourParam : null;
    if (!favour && (window.__favourSide === 'left' || window.__favourSide === 'right')) {
      favour = window.__favourSide;
    }
    return { fixedLevel, startLevel, adapt, favour };
  }

  let diffCfg = resolveDifficultyConfig();
  let difficulty = createDifficulty(diffCfg);
  state.level = difficulty.getLevel();

  // Interaction mode is resolved in resolveSessionSettings() above
  const handPrev = { L: null, R: null };
  const handHistory = { L: [], R: [] };
  const handWasActive = { L: false, R: false };
  let streak = 0;
  let lastHitTime = 0;
  let sessionStarted = false;
  let sessionEnded = false;
  let sessionStartPerfSec = 0;
  let prevGamePaused = false;
  let prevAutoPaused = false;
  let pauseStartMs = 0;
  const isDebug = url.searchParams.get('debug') === '1';

  function getHandSpeed(hand) {
    const hist = handHistory[hand];
    if (!hist || hist.length < 2) return 0;
    let dist = 0;
    for (let i = 1; i < hist.length; i++) {
      dist += Math.hypot(hist[i].x - hist[i - 1].x, hist[i].y - hist[i - 1].y);
    }
    const span = hist[hist.length - 1].t - hist[0].t;
    return span > 0 ? dist / span : 0;
  }

  // ?debug=1 keys 1, 2, 3 switch profile live
  if (url.searchParams.get('debug') === '1' && !window.__fsDebugKeysAttached) {
    window.__fsDebugKeysAttached = true;
    window.addEventListener('keydown', (e) => {
      if (e.key === '1') state.profile = SPEED_PROFILES.gentle;
      else if (e.key === '2') state.profile = SPEED_PROFILES.mixed;
      else if (e.key === '3') state.profile = SPEED_PROFILES.arcade;
    });
  }

  const forcedFruitParam = url.searchParams.get('fruit');
  const forcedFruitType = FRUIT_TYPES.includes(forcedFruitParam) ? forcedFruitParam : null;
  let lastFruitType = null;
  let prevFruitType = null;

  function pickFruitType() {
    if (forcedFruitType) return forcedFruitType;
    const disallowThree = lastFruitType && lastFruitType === prevFruitType;
    const candidates = disallowThree
      ? FRUIT_TYPES.filter((t) => t !== lastFruitType)
      : FRUIT_TYPES;
    const chosen = candidates[Math.floor(Math.random() * candidates.length)];
    prevFruitType = lastFruitType;
    lastFruitType = chosen;
    return chosen;
  }

  function showFruitModel(fruitObj, type) {
    for (const t of FRUIT_TYPES) {
      fruitObj.models[t].visible = t === type;
    }
    fruitObj.mesh.visible = true;
  }

  function hideFruit(fruitObj) {
    fruitObj.alive = false;
    fruitObj.mesh.visible = false;
    for (const t of FRUIT_TYPES) {
      fruitObj.models[t].visible = false;
    }
    fruitObj.data = {};
  }

  function refreshAliveCount() {
    state.fruitAliveCount = fruitPool.filter((f) => f.alive).length;
  }

  // Warm‑up fruit (big slow centre fruit for 5 s)
  function spawnWarmupFruit() {
    // Use a FREE slot — never overwrite a live fruit
    const fruitObj = fruitPool.find((f) => !f.alive);
    if (!fruitObj) return;
    const cls = 'slow';
    const params = SPEED_CLASSES[cls];
    const launchY = LAUNCH_LINE;
    const apexX = 0;
    const apexY = launchY + params.apexHeight;
    const vy = Math.sqrt(2 * params.gravity * (apexY - launchY));
    const fruit = fruitObj.mesh;
    const fruitType = pickFruitType();
    fruit.position.set(apexX, launchY, HAND_Z);
    fruit.rotation.set(0, 0, 0);
    fruit.scale.setScalar(1);
    showFruitModel(fruitObj, fruitType);
    fruitObj.alive = true;
    fruitObj.data = {
      fruitType,
      fruitRadius: FRUIT_RADIUS,
      level: difficulty.getLevel(),
      speedClass: cls,
      spawnX: apexX,
      spawnY: launchY,
      apexX,
      apexY,
      launchTime: performance.now() / 1000,
      vy,
      vx: 0,
      gravity: params.gravity,
      isWarmup: true, // doesn't count toward score / missed
    };
    refreshAliveCount();
    if (typeof window.__logTiming === 'function') window.__logTiming('first fruit spawned');
  }

  function spawnFruit() {
    const fruitObj = fruitPool.find((f) => !f.alive);
    if (!fruitObj) return;
    const cls = pickSpeedClass(state.profile);
    const params = SPEED_CLASSES[cls];
    const lvlParams = difficulty.getParams();
    const levelRadius = lvlParams.fruitRadius;
    const currentLevel = difficulty.getLevel();
    const cell = pickApexCell(lvlParams.edgeShare, diffCfg.favour);
    const apexX = cell.x;
    const apexY = cell.y;
    const launchY = LAUNCH_LINE;
    const offset = Math.random() * 0.4 - 0.2;
    const x0 = apexX + offset;
    const dy = apexY - launchY;
    if (dy <= 0) return; // apex must be above launch line, otherwise sqrt() -> NaN
    const vyRaw = Math.sqrt(2 * params.gravity * dy);
    const tApex = vyRaw / params.gravity;
    const vxRaw = (apexX - x0) / tApex;
    const speed = Math.hypot(vxRaw, vyRaw);
    const scale = speed > MAX_LAUNCH_SPEED ? MAX_LAUNCH_SPEED / speed : 1;
    // Scale BOTH axes — scaling only vx broke the apex and didn't cap speed
    const vx = vxRaw * scale;
    const vy = vyRaw * scale;
    const fruit = fruitObj.mesh;
    const fruitType = pickFruitType();
    fruit.position.set(x0, launchY, HAND_Z);
    fruit.rotation.set(0, 0, 0);
    fruit.scale.setScalar(levelRadius / 0.15);
    showFruitModel(fruitObj, fruitType);
    fruitObj.alive = true;
    fruitObj.data = {
      fruitType,
      fruitRadius: levelRadius,
      level: currentLevel,
      speedClass: cls,
      spawnX: x0,
      spawnY: launchY,
      apexX,
      apexY,
      launchTime: performance.now() / 1000,
      vx,
      vy,
      gravity: params.gravity,
      isWarmup: false,
    };
    state.spawnCounts[cls]++;
    refreshAliveCount();
    if (typeof window.__logTiming === 'function') window.__logTiming('first fruit spawned');
  }

  function recordFruitOutcome(outcome) {
    const change = difficulty.recordOutcome(outcome);
    state.level = difficulty.getLevel();
    if (change) {
      logger.addEvent({
        type: 'levelChange',
        from: change.from,
        to: change.to,
        atTarget: change.atTarget,
        accuracyWindow: change.accuracyWindow,
      });
      if (isDebug) {
        console.log('[difficulty] levelChange:', change);
      }
    }
  }

  function checkHits(fruitObj, fruitPrev, fruitCur) {
    const bonus = SPEED_HIT_BONUS[fruitObj.data.speedClass] || 0;
    const fruitRadius = fruitObj.data.fruitRadius || FRUIT_RADIUS;
    const radius = fruitRadius * 1.3 + HAND_RADIUS + bonus;
    const hands = [
      { mesh: leftHandMesh, hand: 'L' },
      { mesh: rightHandMesh, hand: 'R' },
    ];
    for (const { mesh, hand } of hands) {
      if (!mesh.visible) continue;
      if (interactionMode === 'slice' && getHandSpeed(hand) <= SLICE_MIN_SPEED) continue;
      const handCur = { x: mesh.position.x, y: mesh.position.y };
      const prev = handPrev[hand] || handCur;
      if (hitTest(prev, handCur, fruitPrev, fruitCur, radius)) {
        const wasWarmup = fruitObj.data.isWarmup;
        const hitType = fruitObj.data.fruitType;
        const hitPos = {
          x: fruitObj.mesh.position.x,
          y: fruitObj.mesh.position.y,
          z: fruitObj.mesh.position.z,
        };
        const hitVel = { x: fruitObj.data.vx, y: fruitObj.data.vy };
        const hitGravity = fruitObj.data.gravity;
        const hitSpeedClass = fruitObj.data.speedClass;
        hideFruit(fruitObj);
        showCutHalves(hitType, hitPos, hitVel, hitGravity);
        refreshAliveCount();
        if (!wasWarmup) {
          state.hits += 1;
          state.score += 10;
          state.lastHitHand = hand;
          const hitNow = performance.now();
          streak = hitNow - lastHitTime <= 3000 ? streak + 1 : 1;
          lastHitTime = hitNow;
          if (sessionStarted) {
            const reactionTimeMs = Math.round((hitNow / 1000 - fruitObj.data.launchTime) * 1000);
            logger.logTarget({
              fruitType: hitType,
              speedClass: hitSpeedClass,
              level: fruitObj.data.level ?? difficulty.getLevel(),
              fruitRadius: fruitObj.data.fruitRadius ?? FRUIT_RADIUS,
              spawnTime: Number(((fruitObj.data.launchTime ?? sessionStartPerfSec) - sessionStartPerfSec).toFixed(3)),
              spawnX: Number((fruitObj.data.spawnX ?? 0).toFixed(3)),
              spawnY: Number((fruitObj.data.spawnY ?? LAUNCH_LINE).toFixed(3)),
              apexX: Number((fruitObj.data.apexX ?? 0).toFixed(3)),
              apexY: Number((fruitObj.data.apexY ?? 0).toFixed(3)),
              side: fruitObj.data.apexX < 0 ? 'L' : fruitObj.data.apexX > 0 ? 'R' : 'C',
              outcome: 'hit',
              reactionTimeMs,
              hitHand: hand,
              hitX: Number((hitPos.x ?? 0).toFixed(3)),
              hitY: Number((hitPos.y ?? 0).toFixed(3)),
            });
            recordFruitOutcome('hit');
          }
          spawnHitEffects(hitType, hitPos, state.score);
          playHit(streak);
          if (state.hits % 10 === 0) playMilestone();
          window.dispatchEvent(new CustomEvent('fruithit', {
            detail: { hand, speedClass: hitSpeedClass, score: state.score },
          }));
        } else {
          spawnHitEffects(hitType, hitPos, 0);
        }
        return true;
      }
    }
    return false;
  }

  function finishSession() {
    if (sessionEnded) return window.__lastSession || null;
    sessionEnded = true;
    const finished = sessionStarted ? logger.endSession() : null;
    window.__lastSession = finished;
    state.startTime = null;
    state.lastUpdateTime = null;
    state.isWarmup = false;
    for (const fobj of fruitPool) hideFruit(fobj);
    refreshAliveCount();
    if (isDebug && finished && finished.summary) {
      console.log('[logger] summary:', finished.summary);
    }
    return finished;
  }

  // Expose API (kept for compatibility, to be removed)
  window.__game = { update, getState: () => state, setHandPosition }; // kept for compatibility, to be removed
  window.__finishSession = finishSession; // kept for compatibility, to be removed
  window.setHandPosition = setHandPosition; // kept for compatibility, to be removed
  window.__handLast = window.__handLast || { L: 0, R: 0 }; // kept for compatibility, to be removed
  window.__handActive = window.__handActive || { L: false, R: false }; // kept for compatibility, to be removed
  window.__autoPaused = false; // kept for compatibility, to be removed
  window.__gamePaused = window.__gamePaused ?? false; // kept for compatibility, to be removed

  function setHandPosition(hand, nx, ny) {
    if (hand !== 'L' && hand !== 'R') return;
    if (typeof window.__logTiming === 'function') window.__logTiming('first hand message received');
    const x = (nx - 0.5) * PLANE.width;
    // ny = 0 is TOP of the camera image, but +Y is UP in the scene,
    // so flip it. Without this, raising your hand moves the mesh down.
    const y = (0.5 - ny) * PLANE.height;
    const mesh = hand === 'L' ? leftHandMesh : rightHandMesh;
    const ring = hand === 'L' ? leftRing : rightRing;
    mesh.position.set(x, y, HAND_Z);
    ring.position.set(x, y, RING_Z);
    mesh.visible = true;
    ring.visible = true;
    mesh.material.opacity = 0;
    ring.material.opacity = 0;
    // NOTE: __handLast is owned by handInput.js — don't overwrite it here,
    // or the two files will fight over the same timestamp.
    window.__handActive[hand] = true;
    if (!handPrev[hand]) {
      handPrev[hand] = { x, y };
    }
  }

  function update() {
    const now = performance.now();

    // Real delta time, clamped so a tab-switch / hitch doesn't teleport fruit
    const dt = state.lastUpdateTime === null
      ? 1 / 60
      : Math.min(0.05, Math.max(0, (now - state.lastUpdateTime) / 1000));
    state.lastUpdateTime = now;

    if (!state.startTime) {
      window.__autoPaused = false;
      state.isWarmup = false;
      return;
    }

    const nowSec = now / 1000;
    const elapsed = nowSec - state.startTime;

    // Auto-pause only while a session is actually running.
    // If the tracker never connects, __handLast stays at 0 and this is true,
    // so the session freezes instead of silently running with no hands.
    const idleL = now - window.__handLast.L > 1000;
    const idleR = now - window.__handLast.R > 1000;
    const bothIdle = idleL && idleR;
    window.__autoPaused = bothIdle;

    if (sessionStarted) {
      const curGamePaused = Boolean(window.__gamePaused);
      if (curGamePaused !== prevGamePaused) {
        const wallNow = Date.now();
        if (curGamePaused) {
          pauseStartMs = wallNow;
          logger.addEvent({ type: 'pause', t: wallNow, duration: 0 });
        } else {
          logger.addEvent({ type: 'resume', t: wallNow, duration: wallNow - pauseStartMs });
        }
        prevGamePaused = curGamePaused;
      }
      if (bothIdle !== prevAutoPaused) {
        logger.addEvent({ type: bothIdle ? 'handLostStart' : 'handLostEnd', t: Date.now() });
        prevAutoPaused = bothIdle;
      }
    }

    if (window.__gamePaused || window.__autoPaused) {
      state.pausedTotal += dt;
      state.remaining = Math.max(0, state.duration - (elapsed - state.pausedTotal));
      return;
    }

    const activeElapsed = elapsed - state.pausedTotal;
    state.remaining = Math.max(0, state.duration - activeElapsed);

    if (state.remaining <= 0) {
      const finished = finishSession();
      const ev = new CustomEvent('gameover', {
        detail: { score: state.score, hits: state.hits, missed: state.missed, session: finished },
      });
      window.dispatchEvent(ev);
      return;
    }

    // Warm‑up handling — only one warm-up at a time
    state.isWarmup = activeElapsed < 5;
    if (state.isWarmup) {
      const warmupAlive = fruitPool.some((f) => f.alive && f.data.isWarmup);
      if (!warmupAlive) spawnWarmupFruit();
    } else {
      if (!sessionStarted) {
        sessionStarted = true;
        sessionStartPerfSec = nowSec;
        const activeDef = getActiveGame();
        logger.startSession({
          gameId: activeDef?.id || 'fruitSlice',
          ...(activeDef?.needsLean ? { leanCalibration: getStoredLeanCalibration() } : {}),
          participantId: window.__participantId || 'P001',
          speedProfile: profileName,
          interactionMode,
          duration: state.duration,
          countdownSeconds: window.__countdownLength ?? 25,
          autoRecentered: Boolean(window.__autoRecentered),
          difficultyMode: diffCfg.fixedLevel != null ? 'fixed' : (diffCfg.adapt ? 'auto' : 'manual'),
          startLevel: diffCfg.fixedLevel ?? diffCfg.startLevel,
          favour: diffCfg.favour || 'none',
          align: getAlign(),
          deviceInfo: {
            userAgent: navigator.userAgent,
            screenWidth: window.innerWidth,
            screenHeight: window.innerHeight,
            devicePixelRatio: window.devicePixelRatio,
          },
        });
      }
      const lvlParams = difficulty.getParams();
      const effectiveInterval = Math.max(0.8, lvlParams.spawnInterval);
      const effectiveMaxConcurrent = Math.min(lvlParams.maxConcurrent, state.profile.maxConcurrent);
      const aliveNormal = fruitPool.filter((f) => f.alive && !f.data.isWarmup).length;
      const canSpawn =
        nowSec - state.lastSpawnTime >= effectiveInterval &&
        aliveNormal < effectiveMaxConcurrent;
      if (canSpawn) {
        spawnFruit();
        state.lastSpawnTime = nowSec;
      }
    }

    if (sessionStarted) {
      if (leftHandMesh.visible) logger.sampleHand('L', leftHandMesh.position.x, leftHandMesh.position.y, now);
      if (rightHandMesh.visible) logger.sampleHand('R', rightHandMesh.position.x, rightHandMesh.position.y, now);
      if (camera) {
        const radToDeg = 180 / Math.PI;
        logger.sampleHead(
          camera.rotation.y * radToDeg,
          camera.rotation.x * radToDeg,
          camera.rotation.z * radToDeg,
          now
        );
      }
    }

    // Update hand speed history and snap handPrev when a hand becomes active again
    for (const [hand, mesh] of [['L', leftHandMesh], ['R', rightHandMesh]]) {
      const isActiveNow = mesh.visible && (now - window.__handLast[hand] <= 1000);
      if (isActiveNow && !handWasActive[hand]) {
        handPrev[hand] = { x: mesh.position.x, y: mesh.position.y };
        handHistory[hand] = [{ x: mesh.position.x, y: mesh.position.y, t: nowSec }];
      }
      handWasActive[hand] = isActiveNow;
      if (mesh.visible) {
        if (!handPrev[hand]) {
          handPrev[hand] = { x: mesh.position.x, y: mesh.position.y };
        }
        handHistory[hand].push({ x: mesh.position.x, y: mesh.position.y, t: nowSec });
        if (handHistory[hand].length > 4) handHistory[hand].shift();
      }
    }

    if (streak > 0 && now - lastHitTime > 3000) {
      streak = 0;
    }

    // Update cut fruit halves, hit effects, and hand visuals (freeze when paused or hand-lost)
    updateHalves(dt);
    updateEffects(dt);
    updateHands(
      dt,
      {
        x: leftHandMesh.position.x,
        y: leftHandMesh.position.y,
        z: leftHandMesh.position.z,
        active: leftHandMesh.visible,
        lastSeenMs: window.__handLast.L,
      },
      {
        x: rightHandMesh.position.x,
        y: rightHandMesh.position.y,
        z: rightHandMesh.position.z,
        active: rightHandMesh.visible,
        lastSeenMs: window.__handLast.R,
      }
    );

    // Update active fruits
    for (const fruitObj of fruitPool) {
      if (!fruitObj.alive) continue;
      const f = fruitObj.mesh;
      const d = fruitObj.data;
      const fruitPrev = { x: f.position.x, y: f.position.y };
      d.vy -= d.gravity * dt;
      f.position.x += d.vx * dt;
      f.position.y += d.vy * dt;
      f.rotation.y += (Math.PI / 6) * dt;
      const fruitCur = { x: f.position.x, y: f.position.y };

      // Hit check BEFORE despawn — a fruit at the despawn line could still be hit
      if (checkHits(fruitObj, fruitPrev, fruitCur)) continue;

      if (f.position.y < DESPAWN_LINE) {
        const wasWarmup = d.isWarmup;
        hideFruit(fruitObj);
        refreshAliveCount();
        if (!wasWarmup) {
          state.missed += 1;
          streak = 0;
          if (sessionStarted) {
            logger.logTarget({
              fruitType: d.fruitType,
              speedClass: d.speedClass,
              level: d.level ?? difficulty.getLevel(),
              fruitRadius: d.fruitRadius ?? FRUIT_RADIUS,
              spawnTime: Number(((d.launchTime ?? sessionStartPerfSec) - sessionStartPerfSec).toFixed(3)),
              spawnX: Number((d.spawnX ?? 0).toFixed(3)),
              spawnY: Number((d.spawnY ?? LAUNCH_LINE).toFixed(3)),
              apexX: Number((fruitObj.data.apexX ?? 0).toFixed(3)),
              apexY: Number((fruitObj.data.apexY ?? 0).toFixed(3)),
              side: d.apexX < 0 ? 'L' : d.apexX > 0 ? 'R' : 'C',
              outcome: 'miss',
              reactionTimeMs: null,
              hitHand: null,
              hitX: null,
              hitY: null,
            });
            recordFruitOutcome('miss');
          }
        }
      }
    }

    // Store each hand's previous position for the next frame
    if (leftHandMesh.visible) handPrev.L = { x: leftHandMesh.position.x, y: leftHandMesh.position.y };
    if (rightHandMesh.visible) handPrev.R = { x: rightHandMesh.position.x, y: rightHandMesh.position.y };
  }

  // UI‑triggered start of timed session (kept for compatibility, to be removed)
  window.startGame = () => {
    if (typeof window.__logTiming === 'function') window.__logTiming('startGame called');
    state.startTime = performance.now() / 1000;
    state.score = 0;
    state.hits = 0;
    state.missed = 0;
    state.pausedTotal = 0;
    state.remaining = state.duration;
    state.isWarmup = false;
    state.lastSpawnTime = state.startTime; // NOT 0 — otherwise first spawn is instant
    state.lastUpdateTime = null;
    state.spawnCounts = { slow: 0, medium: 0, fast: 0 };
    state.fruitAliveCount = 0;
    handPrev.L = null;
    handPrev.R = null;
    handHistory.L = [];
    handHistory.R = [];
    handWasActive.L = false;
    handWasActive.R = false;
    streak = 0;
    lastHitTime = 0;
    sessionStarted = false;
    sessionEnded = false;
    sessionStartPerfSec = 0;
    prevGamePaused = false;
    prevAutoPaused = false;
    pauseStartMs = 0;
    window.__lastSession = null;
    resetEffects();
    resetHands();
    resetApexPicker();
    resolveSessionSettings();
    diffCfg = resolveDifficultyConfig();
    difficulty = createDifficulty(diffCfg);
    state.level = difficulty.getLevel();
    state.remaining = state.duration;
    for (const fobj of fruitPool) hideFruit(fobj);
    leftHandMesh.visible = false;
    rightHandMesh.visible = false;
    leftRing.visible = false;
    rightRing.visible = false;
    window.__handActive = { L: false, R: false };
  };
}