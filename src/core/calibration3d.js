// src/core/calibration3d.js
import * as THREE from 'three';
import {
  CALIB,
  bestWindowMean,
  holdDetected,
  finaliseRange,
  neutralFromSamples,
  buildCalibration,
} from './calibLogic.js';
import { getCalibrationAngles, saveCalibration } from './lean.js';
import { playCue } from './audio.js';

const Z_PLANE = -1.2;
const SCALE_M = 0.45;
const DIRS = ['left', 'right', 'forward', 'back'];

let group = null;
let promptBadge = null;
let subBadge = null;
let progressRing = null;
let leanDot = null;
const dirMarkers = {};

let activeRun = null;

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function createTextSprite(width, height, scaleX, scaleY) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
  });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(scaleX, scaleY, 1);
  return { sprite, canvas, ctx, texture, lastText: null };
}

function setBadgeText(badge, text, fontSize = 58) {
  if (!badge || badge.lastText === text) return;
  badge.lastText = text;
  if (!text) {
    badge.sprite.visible = false;
    return;
  }
  badge.sprite.visible = true;
  const { ctx, canvas, texture } = badge;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  ctx.font = `bold ${fontSize}px system-ui, Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const metrics = ctx.measureText(text);
  const padX = 44;
  const padY = 22;
  const pillW = Math.min(w - 8, metrics.width + padX * 2);
  const pillH = Math.min(h - 8, fontSize + padY * 2);
  const pillX = (w - pillW) / 2;
  const pillY = (h - pillH) / 2;
  const radius = Math.min(pillH / 2, 28);

  ctx.fillStyle = 'rgba(31, 42, 51, 0.92)';
  drawRoundedRect(ctx, pillX, pillY, pillW, pillH, radius);
  ctx.fill();

  ctx.fillStyle = '#F4F1EA';
  ctx.fillText(text, w / 2, h / 2);
  texture.needsUpdate = true;
}

function createProgressRing() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
  });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(0.26, 0.26, 1);
  return { sprite, canvas, ctx, texture, lastPct: -1 };
}

function setProgress(ring, fraction) {
  if (!ring) return;
  const clamped = Math.max(0, Math.min(1, fraction));
  const pct = Math.round(clamped * 100);
  if (ring.lastPct === pct) return;
  ring.lastPct = pct;

  const { ctx, canvas, texture } = ring;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (pct <= 0) {
    texture.needsUpdate = true;
    return;
  }

  const cx = 64;
  const cy = 64;
  const r = 50;
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(244, 241, 234, 0.25)';
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#3FB8AF';
  ctx.beginPath();
  ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (pct / 100));
  ctx.stroke();
  texture.needsUpdate = true;
}

function addTwoToneRings(parent, radius, zOffset = 0.001) {
  const lightGeo = new THREE.RingGeometry(radius, radius + 0.010, 24);
  const lightMat = new THREE.MeshBasicMaterial({ color: 0xF4F1EA });
  const lightRing = new THREE.Mesh(lightGeo, lightMat);
  lightRing.position.z = zOffset;
  parent.add(lightRing);

  const darkGeo = new THREE.RingGeometry(radius + 0.010, radius + 0.022, 24);
  const darkMat = new THREE.MeshBasicMaterial({ color: 0x1F2A33 });
  const darkRing = new THREE.Mesh(darkGeo, darkMat);
  darkRing.position.z = zOffset;
  parent.add(darkRing);
}

function createDirectionMarker(dir) {
  const holder = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.055);
  shape.lineTo(-0.045, -0.04);
  shape.lineTo(0.045, -0.04);
  shape.closePath();

  const geo = new THREE.ShapeGeometry(shape);
  const mat = new THREE.MeshBasicMaterial({ color: 0x6A7A86, transparent: true, opacity: 0.45 });
  const mesh = new THREE.Mesh(geo, mat);

  const outlineGeo = new THREE.ShapeGeometry(shape);
  const outlineMat = new THREE.MeshBasicMaterial({ color: 0xF4F1EA, transparent: true, opacity: 0.6 });
  const outline = new THREE.Mesh(outlineGeo, outlineMat);
  outline.scale.set(1.22, 1.22, 1);
  outline.position.z = -0.001;

  holder.add(outline, mesh);

  if (dir === 'left') {
    holder.position.set(-SCALE_M, 0, 0);
    holder.rotation.z = Math.PI / 2;
  } else if (dir === 'right') {
    holder.position.set(SCALE_M, 0, 0);
    holder.rotation.z = -Math.PI / 2;
  } else if (dir === 'forward') {
    holder.position.set(0, SCALE_M, 0);
    holder.rotation.z = 0;
  } else {
    holder.position.set(0, -SCALE_M, 0);
    holder.rotation.z = Math.PI;
  }

  return { holder, mesh, mat };
}

function speakText(text) {
  if (typeof window === 'undefined' || !text) return;
  const params = new URLSearchParams(window.location.search);
  if (params.get('speak') === '0') return;
  const synth = window.speechSynthesis;
  if (!synth || typeof window.SpeechSynthesisUtterance !== 'function') return;
  try {
    synth.cancel();
    const utt = new window.SpeechSynthesisUtterance(text);
    utt.lang = 'en-GB';
    utt.rate = 0.9;
    synth.speak(utt);
  } catch (e) {}
}

function stopSpeech() {
  if (typeof window !== 'undefined' && window.speechSynthesis) {
    try { window.speechSynthesis.cancel(); } catch (e) {}
  }
}

function setPrompt(mainText, subText = '', freqHz = 520, beepSec = 0.12) {
  setBadgeText(promptBadge, mainText, 58);
  setBadgeText(subBadge, subText, 40);
  playCue(freqHz, beepSec);
  speakText(subText ? `${mainText}. ${subText}` : mainText);
}

function highlightDirection(targetDir, pulseT = 0) {
  for (const d of DIRS) {
    const m = dirMarkers[d];
    if (!m) continue;
    if (d === targetDir) {
      m.mat.color.setHex(0xF2A03D);
      m.mat.opacity = 0.85 + 0.15 * Math.sin(pulseT * 3.0);
      const s = 1.08 + 0.06 * Math.sin(pulseT * 3.0);
      m.holder.scale.set(s, s, 1);
    } else {
      m.mat.color.setHex(0x6A7A86);
      m.mat.opacity = 0.35;
      m.holder.scale.set(1, 1, 1);
    }
  }
}

export function initCalibration3D(scene) {
  if (group || !scene) return;
  group = new THREE.Group();
  group.name = 'calibration3d';
  group.position.set(0, 0, Z_PLANE);
  group.visible = false;

  // Centre marker
  const centreGroup = new THREE.Group();
  const centreDot = new THREE.Mesh(
    new THREE.CircleGeometry(0.025, 20),
    new THREE.MeshBasicMaterial({ color: 0x6A7A86, transparent: true, opacity: 0.5 })
  );
  centreGroup.add(centreDot);
  addTwoToneRings(centreGroup, 0.025, 0.001);
  group.add(centreGroup);

  // Direction markers
  for (const d of DIRS) {
    const marker = createDirectionMarker(d);
    dirMarkers[d] = marker;
    group.add(marker.holder);
  }

  // Progress ring at centre
  progressRing = createProgressRing();
  progressRing.sprite.position.set(0, 0, 0.01);
  group.add(progressRing.sprite);

  // Lean dot
  leanDot = new THREE.Group();
  const dotMesh = new THREE.Mesh(
    new THREE.CircleGeometry(0.05, 24),
    new THREE.MeshBasicMaterial({ color: 0x3FB8AF })
  );
  leanDot.add(dotMesh);
  addTwoToneRings(leanDot, 0.05, 0.002);
  leanDot.position.set(0, 0, 0.02);
  group.add(leanDot);

  // Prompt & sub-line pills
  promptBadge = createTextSprite(1024, 160, 1.35, 0.21);
  promptBadge.sprite.position.set(0, 0.58, 0.03);
  group.add(promptBadge.sprite);

  subBadge = createTextSprite(1024, 128, 1.25, 0.16);
  subBadge.sprite.position.set(0, 0.45, 0.03);
  group.add(subBadge.sprite);

  scene.add(group);
}

export function runCalibration({ participantId = 'P001', isTest = false } = {}) {
  if (typeof window !== 'undefined') {
    window.__calibrating = true;
  }
  if (!group) {
    return Promise.resolve({ status: 'cancelled', calibration: null });
  }
  if (activeRun) {
    cancelCalibration3D();
  }

  group.visible = true;
  setProgress(progressRing, 0);
  highlightDirection(null, 0);
  leanDot.position.set(0, 0, 0.02);

  return new Promise((resolve) => {
    activeRun = {
      participantId,
      isTest,
      resolve,
      startMs: performance.now(),
      phase: 'intro',
      phaseElapsed: 0,
      pulseT: 0,
      neutralRoll: 0,
      neutralPitch: 0,
      neutralRetried: false,
      neutralSamples: [],
      dirIndex: 0,
      dirRetried: false,
      dirSamples: [],
      ranges: { left: CALIB.defaultDeg, right: CALIB.defaultDeg, forward: CALIB.defaultDeg, back: CALIB.defaultDeg },
      flags: [],
      returnText: 'Good. Come back to the middle.',
    };
    setPrompt('Calibration', 'Sit up straight and look ahead. We will set up your leaning.', 440, 0.15);
  });
}

export function cancelCalibration3D() {
  stopSpeech();
  if (typeof window !== 'undefined') {
    window.__calibrating = false;
  }
  if (group) {
    group.visible = false;
  }
  if (activeRun) {
    const res = activeRun.resolve;
    activeRun = null;
    res({ status: 'cancelled', calibration: null });
  }
}

function startDirectionPrepare(run) {
  const dir = DIRS[run.dirIndex];
  run.phase = 'prepare';
  run.phaseElapsed = 0;
  run.dirRetried = false;
  run.dirSamples = [];
  setProgress(progressRing, 0);
  setPrompt(`Now lean ${dir.toUpperCase()}`, 'Only as far as is comfortable', 520, 0.12);
}

function enterReturnPhase(run, text) {
  run.phase = 'return';
  run.phaseElapsed = 0;
  run.returnText = text;
  setProgress(progressRing, 0);
  setPrompt(text, '', 660, 0.12);
}

function finishCalibrationRun(run) {
  const createdAt = new Date().toISOString();
  const calObj = buildCalibration({
    neutralRoll: run.neutralRoll,
    neutralPitch: run.neutralPitch,
    left: run.ranges.left,
    right: run.ranges.right,
    forward: run.ranges.forward,
    back: run.ranges.back,
    participantId: run.participantId,
    createdAt,
    flags: run.flags,
  });
  saveCalibration(calObj);
  const durationMs = Math.round(performance.now() - run.startMs);
  if (typeof window !== 'undefined') {
    window.__calibResult = { ...calObj, durationMs };
    if (window.__sessionMeta) {
      window.__sessionMeta.calibrationMs = durationMs;
    }
  }
  run.phase = 'finish';
  run.phaseElapsed = 0;
  run.finalCalibration = calObj;
  highlightDirection(null, 0);
  setProgress(progressRing, 1);
  setPrompt('Calibration complete. The game will start in a moment.', '', 784, 0.2);
}

export function updateCalibration3D(dt) {
  if (!activeRun || !group) return;
  const run = activeRun;
  const stepDt = Math.min(0.1, Math.max(0, dt || 0));
  run.phaseElapsed += stepDt;
  run.pulseT += stepDt;

  const { roll, pitch } = getCalibrationAngles();
  const relRoll = roll - run.neutralRoll;
  const relPitch = pitch - run.neutralPitch;
  const dotX = Math.max(-1, Math.min(1, relRoll / 12)) * SCALE_M;
  const dotY = Math.max(-1, Math.min(1, relPitch / 12)) * SCALE_M;
  leanDot.position.set(dotX, dotY, 0.02);

  if (run.phase === 'intro') {
    highlightDirection(null, run.pulseT);
    if (run.phaseElapsed >= 3.0) {
      run.phase = 'neutral';
      run.phaseElapsed = 0;
      run.neutralSamples = [];
      setPrompt('Sit up straight and keep still', '', 520, 0.12);
    }
    return;
  }

  if (run.phase === 'neutral') {
    highlightDirection(null, run.pulseT);
    run.neutralSamples.push([run.phaseElapsed, roll, pitch]);
    setProgress(progressRing, run.phaseElapsed / CALIB.neutralSeconds);
    if (run.phaseElapsed >= CALIB.neutralSeconds) {
      const nRes = neutralFromSamples(run.neutralSamples);
      if (!nRes.stable && !run.neutralRetried) {
        run.neutralRetried = true;
        run.phaseElapsed = 0;
        run.neutralSamples = [];
        setProgress(progressRing, 0);
        setPrompt('Please keep still', '', 440, 0.14);
        return;
      }
      if (!nRes.stable) {
        run.flags.push('neutralUnstable');
      }
      run.neutralRoll = nRes.roll;
      run.neutralPitch = nRes.pitch;
      run.dirIndex = 0;
      startDirectionPrepare(run);
    }
    return;
  }

  if (run.phase === 'prepare') {
    const dir = DIRS[run.dirIndex];
    highlightDirection(dir, run.pulseT);
    if (run.phaseElapsed >= CALIB.prepareSeconds) {
      run.phase = 'measure';
      run.phaseElapsed = 0;
      run.dirSamples = [];
      playCue(600, 0.08);
    }
    return;
  }

  if (run.phase === 'measure') {
    const dir = DIRS[run.dirIndex];
    highlightDirection(dir, run.pulseT);
    let val = 0;
    if (dir === 'left') val = -relRoll;
    else if (dir === 'right') val = relRoll;
    else if (dir === 'forward') val = relPitch;
    else val = -relPitch;

    if (Math.abs(val) > CALIB.capDeg) {
      const fin = finaliseRange(CALIB.capDeg);
      run.ranges[dir] = fin.value;
      enterReturnPhase(run, 'That is far enough. Please come back to the middle.');
      return;
    }

    run.dirSamples.push([run.phaseElapsed, val]);
    const best = bestWindowMean(run.dirSamples, 1.0);
    const held = best !== null && holdDetected(run.dirSamples, run.phaseElapsed, best);

    if (held) {
      const fin = finaliseRange(best);
      run.ranges[dir] = fin.value;
      if (fin.flagged) run.flags.push(`${dir}Small`);
      enterReturnPhase(run, 'Good. Come back to the middle.');
      return;
    }

    setProgress(progressRing, run.phaseElapsed / CALIB.maxLeanSeconds);
    if (run.phaseElapsed >= CALIB.maxLeanSeconds) {
      if ((best === null || best < CALIB.tooSmallDeg) && !run.dirRetried) {
        run.dirRetried = true;
        run.phaseElapsed = 0;
        run.dirSamples = [];
        setProgress(progressRing, 0);
        setPrompt('Please lean a little further, only if comfortable', '', 440, 0.14);
        return;
      }
      const fin = finaliseRange(best);
      run.ranges[dir] = fin.value;
      if (fin.flagged) run.flags.push(`${dir}Small`);
      enterReturnPhase(run, 'Good. Come back to the middle.');
    }
    return;
  }

  if (run.phase === 'return') {
    highlightDirection(null, run.pulseT);
    if (run.phaseElapsed >= 1.5) {
      run.dirIndex += 1;
      if (run.dirIndex >= DIRS.length) {
        finishCalibrationRun(run);
      } else {
        startDirectionPrepare(run);
      }
    }
    return;
  }

  if (run.phase === 'finish') {
    highlightDirection(null, run.pulseT);
    if (run.phaseElapsed >= 2.5) {
      group.visible = false;
      if (typeof window !== 'undefined') {
        window.__calibrating = false;
      }
      const cal = run.finalCalibration;
      const res = run.resolve;
      activeRun = null;
      res({ status: 'done', calibration: cal });
    }
  }
}
