// src/hands.js
import * as THREE from 'three';

const HAND_TINT = (() => {
  if (typeof window !== 'undefined' && window.location) {
    const raw = parseFloat(new URLSearchParams(window.location.search).get('handtint'));
    if (!Number.isNaN(raw)) return Math.max(0.2, Math.min(1.0, raw));
  }
  return 0.45;
})();

let initialized = false;
let handVisuals = null;

function createGradientMap() {
  const data = new Uint8Array([
    90, 90, 90, 255,
    175, 175, 175, 255,
    255, 255, 255, 255,
  ]);
  const tex = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

function createGlowTexture(hexStr) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, hexStr);
  grad.addColorStop(0.5, hexStr + '66');
  grad.addColorStop(1, hexStr + '00');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

function createTrailTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.6, 'rgba(255, 255, 255, 0.5)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

function setRenderOrderRecursive(obj, order) {
  obj.renderOrder = order;
  for (const child of obj.children) {
    setRenderOrderRecursive(child, order);
  }
}

function buildHandVisual(scene, side, shared) {
  const isLeft = side === 'L';
  const ringColor = isLeft ? 0x3FB8AF : 0xF29E4C;
  const ringHex = isLeft ? '#3FB8AF' : '#F29E4C';

  const group = new THREE.Group();
  group.visible = false;

  const mittenMat = new THREE.MeshToonMaterial({
    color: new THREE.Color('#F2D7B6').multiplyScalar(HAND_TINT),
    gradientMap: shared.gradientMap,
    transparent: true,
    opacity: 1,
  });

  const mitten = new THREE.Mesh(shared.mittenGeom, mittenMat);
  const thumb = new THREE.Mesh(shared.thumbGeom, mittenMat);
  thumb.position.set(isLeft ? -0.05 : 0.05, -0.02, 0);
  group.add(mitten, thumb);

  const ringMat = new THREE.MeshBasicMaterial({
    color: ringColor,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 1,
  });

  if (isLeft) {
    const solidRing = new THREE.Mesh(shared.solidRingGeom, ringMat);
    group.add(solidRing);
  } else {
    const segCount = 10;
    const step = (Math.PI * 2) / segCount;
    for (let i = 0; i < segCount; i++) {
      const arc = new THREE.Mesh(shared.dashGeoms[i], ringMat);
      arc.userData.thetaStart = i * step;
      group.add(arc);
    }
  }

  const glowTex = createGlowTexture(ringHex);
  const glowMat = new THREE.SpriteMaterial({
    map: glowTex,
    transparent: true,
    depthTest: false,
    opacity: 0.5,
  });
  const glowSprite = new THREE.Sprite(glowMat);
  glowSprite.scale.set(0.28, 0.28, 1);
  glowSprite.position.set(0, 0, -0.01);
  group.add(glowSprite);

  setRenderOrderRecursive(group, 10);
  scene.add(group);

  // Pool of 8 trail sprites in world space
  const trail = [];
  for (let i = 0; i < 8; i++) {
    const tMat = new THREE.SpriteMaterial({
      map: shared.trailTex,
      color: ringColor,
      transparent: true,
      depthTest: false,
      opacity: 0,
    });
    const sprite = new THREE.Sprite(tMat);
    sprite.scale.set(0.04, 0.04, 1);
    sprite.visible = false;
    sprite.renderOrder = 10;
    scene.add(sprite);
    trail.push({
      sprite,
      mat: tMat,
      alive: false,
      age: 0,
    });
  }

  return {
    group,
    mittenMat,
    ringMat,
    glowMat,
    trail,
    trailCursor: 0,
    sampleTimer: 0,
    opacity: 0,
    pulsing: false,
    pulseAge: 0,
  };
}

export function initHands(scene) {
  if (initialized) return;
  initialized = true;

  const gradientMap = createGradientMap();
  const mittenGeom = new THREE.SphereGeometry(0.065, 12, 10);
  const thumbGeom = new THREE.SphereGeometry(0.028, 10, 8);
  const solidRingGeom = new THREE.RingGeometry(0.095, 0.11, 32);

  const dashGeoms = [];
  const segCount = 10;
  const step = (Math.PI * 2) / segCount;
  for (let i = 0; i < segCount; i++) {
    dashGeoms.push(new THREE.RingGeometry(0.095, 0.11, 4, 1, i * step, 0.45));
  }

  const trailTex = createTrailTexture();
  const shared = {
    gradientMap,
    mittenGeom,
    thumbGeom,
    solidRingGeom,
    dashGeoms,
    trailTex,
  };

  handVisuals = {
    L: buildHandVisual(scene, 'L', shared),
    R: buildHandVisual(scene, 'R', shared),
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('fruithit', (e) => {
      const hand = e.detail && e.detail.hand;
      if (hand && handVisuals && handVisuals[hand]) {
        handVisuals[hand].pulsing = true;
        handVisuals[hand].pulseAge = 0;
      }
    });
  }
}

export function resetHands() {
  if (!handVisuals) return;
  for (const side of ['L', 'R']) {
    const h = handVisuals[side];
    h.opacity = 0;
    h.pulsing = false;
    h.pulseAge = 0;
    h.sampleTimer = 0;
    h.group.visible = false;
    h.group.scale.setScalar(1);
    for (const t of h.trail) {
      t.alive = false;
      t.sprite.visible = false;
    }
  }
}

function updateSingleHand(h, state, dt, now) {
  if (!state || !state.active) {
    h.opacity = 0;
    h.group.visible = false;
    for (const t of h.trail) {
      t.alive = false;
      t.sprite.visible = false;
    }
    return;
  }

  h.group.position.set(state.x, state.y, state.z);

  const sinceLast = state.lastSeenMs > 0 ? now - state.lastSeenMs : Infinity;
  if (sinceLast <= 300) {
    // Active: fade back in over 0.2 s
    h.opacity = Math.min(1, h.opacity + dt / 0.2);
  } else if (sinceLast <= 2000) {
    // > 300 ms: fade to faint ghost (0.25) over 0.3 s
    const target = 0.25;
    const step = ((1 - 0.25) / 0.3) * dt;
    if (h.opacity > target) {
      h.opacity = Math.max(target, h.opacity - step);
    } else if (h.opacity < target) {
      h.opacity = Math.min(target, h.opacity + step);
    }
  } else {
    // > 2 s: fade out completely
    h.opacity = Math.max(0, h.opacity - (1 / 0.3) * dt);
  }

  h.mittenMat.opacity = h.opacity;
  h.ringMat.opacity = h.opacity;
  h.glowMat.opacity = 0.5 * h.opacity;
  h.group.visible = h.opacity > 0.005;

  // Gentle size pulse on hit (1.0 -> 1.12 -> 1.0 over 0.25 s)
  if (h.pulsing) {
    h.pulseAge += dt;
    if (h.pulseAge >= 0.25) {
      h.pulsing = false;
      h.group.scale.setScalar(1);
    } else {
      const s = 1 + 0.12 * Math.sin((h.pulseAge / 0.25) * Math.PI);
      h.group.scale.setScalar(s);
    }
  }

  // Trail sampling every 0.03 s when active
  if (sinceLast <= 300 && h.opacity > 0.1) {
    h.sampleTimer += dt;
    if (h.sampleTimer >= 0.03) {
      h.sampleTimer -= 0.03;
      const slot = h.trail[h.trailCursor];
      h.trailCursor = (h.trailCursor + 1) % h.trail.length;
      slot.alive = true;
      slot.age = 0;
      slot.sprite.position.set(state.x, state.y, state.z - 0.005);
      slot.sprite.scale.set(0.04, 0.04, 1);
      slot.sprite.visible = true;
    }
  }

  const maxAge = 0.25;
  for (const t of h.trail) {
    if (!t.alive) continue;
    t.age += dt;
    if (t.age >= maxAge) {
      t.alive = false;
      t.sprite.visible = false;
      continue;
    }
    const ratio = t.age / maxAge;
    const scale = 0.04 + (0.015 - 0.04) * ratio;
    t.sprite.scale.set(scale, scale, 1);
    t.mat.opacity = (1 - ratio) * h.opacity * 0.6;
  }
}

export function updateHands(dt, leftState, rightState) {
  if (!initialized || !handVisuals || !dt || dt <= 0) return;
  const now = performance.now();
  updateSingleHand(handVisuals.L, leftState, dt, now);
  updateSingleHand(handVisuals.R, rightState, dt, now);
}
