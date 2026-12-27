// src/fruits.js
import * as THREE from 'three';

export const FRUIT_TYPES = ['apple', 'orange', 'banana', 'watermelon'];

// Three.js r155+ uses physically-based light units; scale intensities by Math.PI
const LIGHT_SCALE = (() => {
  if (typeof window !== 'undefined' && window.location) {
    const raw = parseFloat(new URLSearchParams(window.location.search).get('light'));
    if (!Number.isNaN(raw)) return Math.max(0.5, Math.min(6, raw));
  }
  return Math.PI;
})();

let initialized = false;
let sharedAssets = null;
const halvesPool = {
  apple: [],
  orange: [],
  banana: [],
  watermelon: [],
};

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

function createOrangeTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#F2A03D';
  ctx.fillRect(0, 0, 128, 128);
  // Subtle dimple noise
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 220; i++) {
    const x = rand() * 128;
    const y = rand() * 128;
    const r = 1 + rand() * 1.5;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(180, 95, 15, 0.25)' : 'rgba(255, 200, 110, 0.2)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createWatermelonTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#5FA052';
  ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = '#2B5B28';
  const stripeCount = 8;
  const step = 256 / stripeCount;
  for (let i = 0; i < stripeCount; i++) {
    const baseX = i * step;
    ctx.beginPath();
    ctx.moveTo(baseX, 0);
    for (let y = 0; y <= 128; y += 16) {
      const wave = Math.sin((y / 128) * Math.PI * 4) * 4;
      ctx.lineTo(baseX + 8 + wave, y);
    }
    for (let y = 128; y >= 0; y -= 16) {
      const wave = Math.sin((y / 128) * Math.PI * 4) * 4;
      ctx.lineTo(baseX + 20 + wave, y);
    }
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function buildAppleBodyGeom() {
  const geom = new THREE.SphereGeometry(0.125, 12, 8);
  geom.scale(1.0, 0.88, 1.0);
  const pos = geom.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (y > 0.06) {
      const rXZ = Math.hypot(x, z);
      const dip = Math.max(0, 1 - rXZ / 0.08) * 0.032;
      pos.setY(i, y - dip);
    }
  }
  geom.computeVertexNormals();
  return geom;
}

function buildBananaBodyGeom() {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.11, -0.045, 0),
    new THREE.Vector3(-0.04, 0.025, 0),
    new THREE.Vector3(0.04, 0.025, 0),
    new THREE.Vector3(0.11, -0.045, 0),
  ]);
  const geom = new THREE.TubeGeometry(curve, 14, 0.034, 7, false);
  const pos = geom.attributes.position;
  // Taper slightly toward both ends
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = Math.min(1, Math.abs(x) / 0.11);
    const taper = 1 - 0.55 * t * t;
    const center = curve.getPoint(Math.min(1, Math.max(0, (x + 0.11) / 0.22)));
    pos.setXYZ(
      i,
      center.x + (x - center.x) * taper,
      center.y + (y - center.y) * taper,
      center.z + (z - center.z) * taper
    );
  }
  geom.computeVertexNormals();
  return geom;
}

function ensureSharedAssets() {
  if (sharedAssets) return sharedAssets;

  const gradientMap = createGradientMap();
  const orangeTex = createOrangeTexture();
  const watermelonTex = createWatermelonTexture();

  const outlineMat = new THREE.MeshBasicMaterial({
    color: 0x1F2A33,
    side: THREE.BackSide,
  });

  const stemMat = new THREE.MeshToonMaterial({ color: 0x6B4423, gradientMap });
  const leafMat = new THREE.MeshToonMaterial({ color: 0x5FA052, gradientMap });

  const appleGeom = buildAppleBodyGeom();
  const appleMat = new THREE.MeshToonMaterial({ color: 0xD94B3F, gradientMap });
  const appleFleshMat = new THREE.MeshToonMaterial({ color: 0xF3E7C9, gradientMap, side: THREE.DoubleSide });

  const orangeGeom = new THREE.SphereGeometry(0.125, 12, 8);
  const orangeMat = new THREE.MeshToonMaterial({ color: 0xFFFFFF, map: orangeTex, gradientMap });
  const orangeFleshMat = new THREE.MeshToonMaterial({ color: 0xF4B860, gradientMap, side: THREE.DoubleSide });

  const bananaGeom = buildBananaBodyGeom();
  const bananaMat = new THREE.MeshToonMaterial({ color: 0xF2D14B, gradientMap });
  const bananaFleshMat = new THREE.MeshToonMaterial({ color: 0xF7E8B0, gradientMap, side: THREE.DoubleSide });

  const watermelonGeom = new THREE.SphereGeometry(0.11, 12, 8);
  watermelonGeom.scale(1.25, 1, 1);
  const watermelonMat = new THREE.MeshToonMaterial({ color: 0xFFFFFF, map: watermelonTex, gradientMap });
  const watermelonFleshMat = new THREE.MeshToonMaterial({ color: 0xE0525C, gradientMap, side: THREE.DoubleSide });
  const seedMat = new THREE.MeshBasicMaterial({ color: 0x2B1B17, side: THREE.DoubleSide });

  // Small shared accessory geometries
  const stemGeom = new THREE.CylinderGeometry(0.008, 0.012, 0.045, 6, 1);
  const leafGeom = new THREE.SphereGeometry(0.03, 6, 4);
  leafGeom.scale(1.4, 0.25, 0.7);
  const calyxGeom = new THREE.CylinderGeometry(0.024, 0.008, 0.015, 6, 1);
  const bananaTipGeom = new THREE.CylinderGeometry(0.008, 0.014, 0.02, 6, 1);
  const bananaStemGeom = new THREE.CylinderGeometry(0.012, 0.016, 0.028, 6, 1);

  // Half geometries
  const appleHalfGeom = new THREE.SphereGeometry(0.125, 12, 8, 0, Math.PI);
  appleHalfGeom.scale(1.0, 0.88, 1.0);
  const appleCapGeom = new THREE.CircleGeometry(0.125, 12);
  appleCapGeom.scale(1.0, 0.88, 1.0);

  const orangeHalfGeom = new THREE.SphereGeometry(0.125, 12, 8, 0, Math.PI);
  const orangeCapGeom = new THREE.CircleGeometry(0.125, 12);

  const bananaHalfGeom = new THREE.SphereGeometry(0.12, 12, 6, 0, Math.PI);
  bananaHalfGeom.scale(1.0, 0.36, 0.42);
  const bananaCapGeom = new THREE.CircleGeometry(0.12, 12);
  bananaCapGeom.scale(1.0, 0.36, 1.0);

  const watermelonHalfGeom = new THREE.SphereGeometry(0.11, 12, 8, 0, Math.PI);
  watermelonHalfGeom.scale(1.25, 1, 1);
  const watermelonCapGeom = new THREE.CircleGeometry(0.11, 12);
  watermelonCapGeom.scale(1.25, 1, 1);
  const seedGeom = new THREE.CircleGeometry(0.009, 6);

  sharedAssets = {
    outlineMat,
    stemMat,
    leafMat,
    appleGeom,
    appleMat,
    appleFleshMat,
    orangeGeom,
    orangeMat,
    orangeFleshMat,
    bananaGeom,
    bananaMat,
    bananaFleshMat,
    watermelonGeom,
    watermelonMat,
    watermelonFleshMat,
    seedMat,
    stemGeom,
    leafGeom,
    calyxGeom,
    bananaTipGeom,
    bananaStemGeom,
    appleHalfGeom,
    appleCapGeom,
    orangeHalfGeom,
    orangeCapGeom,
    bananaHalfGeom,
    bananaCapGeom,
    watermelonHalfGeom,
    watermelonCapGeom,
    seedGeom,
  };
  return sharedAssets;
}

export function getFruitModel(type) {
  const a = ensureSharedAssets();
  const group = new THREE.Group();

  if (type === 'apple') {
    const body = new THREE.Mesh(a.appleGeom, a.appleMat);
    const outline = new THREE.Mesh(a.appleGeom, a.outlineMat);
    outline.scale.setScalar(1.06);
    const stem = new THREE.Mesh(a.stemGeom, a.stemMat);
    stem.position.set(0, 0.095, 0);
    const leaf = new THREE.Mesh(a.leafGeom, a.leafMat);
    leaf.position.set(0.032, 0.105, 0);
    leaf.rotation.z = -0.35;
    group.add(body, outline, stem, leaf);
  } else if (type === 'orange') {
    const body = new THREE.Mesh(a.orangeGeom, a.orangeMat);
    const outline = new THREE.Mesh(a.orangeGeom, a.outlineMat);
    outline.scale.setScalar(1.06);
    const calyx = new THREE.Mesh(a.calyxGeom, a.leafMat);
    calyx.position.set(0, 0.122, 0);
    group.add(body, outline, calyx);
  } else if (type === 'banana') {
    const body = new THREE.Mesh(a.bananaGeom, a.bananaMat);
    const outline = new THREE.Mesh(a.bananaGeom, a.outlineMat);
    outline.scale.setScalar(1.06);
    const tip = new THREE.Mesh(a.bananaTipGeom, a.stemMat);
    tip.position.set(-0.115, -0.05, 0);
    tip.rotation.z = -0.7;
    const stem = new THREE.Mesh(a.bananaStemGeom, a.stemMat);
    stem.position.set(0.115, -0.05, 0);
    stem.rotation.z = 0.7;
    group.add(body, outline, tip, stem);
  } else if (type === 'watermelon') {
    const body = new THREE.Mesh(a.watermelonGeom, a.watermelonMat);
    const outline = new THREE.Mesh(a.watermelonGeom, a.outlineMat);
    outline.scale.setScalar(1.06);
    group.add(body, outline);
  }

  return group;
}

function createHalfMesh(type) {
  const a = ensureSharedAssets();
  const group = new THREE.Group();
  const materials = [];

  let bodyGeom;
  let bodyMatSrc;
  let capGeom;
  let fleshMatSrc;

  if (type === 'apple') {
    bodyGeom = a.appleHalfGeom;
    bodyMatSrc = a.appleMat;
    capGeom = a.appleCapGeom;
    fleshMatSrc = a.appleFleshMat;
  } else if (type === 'orange') {
    bodyGeom = a.orangeHalfGeom;
    bodyMatSrc = a.orangeMat;
    capGeom = a.orangeCapGeom;
    fleshMatSrc = a.orangeFleshMat;
  } else if (type === 'banana') {
    bodyGeom = a.bananaHalfGeom;
    bodyMatSrc = a.bananaMat;
    capGeom = a.bananaCapGeom;
    fleshMatSrc = a.bananaFleshMat;
  } else {
    bodyGeom = a.watermelonHalfGeom;
    bodyMatSrc = a.watermelonMat;
    capGeom = a.watermelonCapGeom;
    fleshMatSrc = a.watermelonFleshMat;
  }

  const bodyMat = bodyMatSrc.clone();
  bodyMat.transparent = true;
  bodyMat.opacity = 1;
  const fleshMat = fleshMatSrc.clone();
  fleshMat.transparent = true;
  fleshMat.opacity = 1;
  materials.push(bodyMat, fleshMat);

  const halfBody = new THREE.Mesh(bodyGeom, bodyMat);
  const cap = new THREE.Mesh(capGeom, fleshMat);
  cap.rotation.y = Math.PI;
  group.add(halfBody, cap);

  if (type === 'watermelon') {
    const seedMat = a.seedMat.clone();
    seedMat.transparent = true;
    seedMat.opacity = 1;
    materials.push(seedMat);
    const seedPositions = [
      [-0.055, 0.03],
      [0.055, 0.03],
      [0, 0.05],
      [-0.035, -0.035],
      [0.035, -0.035],
    ];
    for (const [sx, sy] of seedPositions) {
      const seed = new THREE.Mesh(a.seedGeom, seedMat);
      seed.position.set(sx, sy, -0.002);
      seed.rotation.y = Math.PI;
      group.add(seed);
    }
  }

  group.visible = false;
  return {
    mesh: group,
    materials,
    alive: false,
    vx: 0,
    vy: 0,
    gravity: 0.7,
    rotVel: 0,
    age: 0,
  };
}

function countTriangles(obj) {
  let tris = 0;
  obj.traverse((child) => {
    if (child.isMesh && child.geometry) {
      const g = child.geometry;
      if (g.index) {
        tris += g.index.count / 3;
      } else if (g.attributes.position) {
        tris += g.attributes.position.count / 3;
      }
    }
  });
  return Math.round(tris);
}

export function initFruits(scene) {
  if (initialized) return;
  initialized = true;
  ensureSharedAssets();

  // Add scene lighting once
  const hemiLight = new THREE.HemisphereLight(0xFFFBF2, 0x6A7A86, 0.9 * LIGHT_SCALE);
  const dirLight = new THREE.DirectionalLight(0xFFFFFF, 0.8 * LIGHT_SCALE);
  dirLight.position.set(0.5, 1, 1);
  scene.add(hemiLight, dirLight);

  // Build pool of 4 halves per fruit type
  for (const type of FRUIT_TYPES) {
    for (let i = 0; i < 4; i++) {
      const half = createHalfMesh(type);
      scene.add(half.mesh);
      halvesPool[type].push(half);
    }
  }

  // Debug triangle count logging
  if (typeof window !== 'undefined' && window.location) {
    const params = new URLSearchParams(window.location.search);
    if (params.get('debug') === '1') {
      console.log(`[fruits] Three.js r${THREE.REVISION}, LIGHT_SCALE=${LIGHT_SCALE.toFixed(4)}`);
      for (const type of FRUIT_TYPES) {
        const model = getFruitModel(type);
        const fruitTris = countTriangles(model);
        const halfTris = countTriangles(halvesPool[type][0].mesh);
        console.log(`[fruits] ${type}: fruit=${fruitTris} tris, half=${halfTris} tris`);
      }
    }
  }
}

export function showCutHalves(type, position, velocity, gravity = 0.7) {
  const pool = halvesPool[type];
  if (!pool) return;

  const free = pool.filter((h) => !h.alive);
  if (free.length < 2) return;

  const vxBase = velocity && typeof velocity.x === 'number' ? velocity.x : 0;
  const vyBase = velocity && typeof velocity.y === 'number' ? velocity.y : 0;

  const configs = [
    { half: free[0], sideSign: -1, rotY: 0 },
    { half: free[1], sideSign: 1, rotY: Math.PI },
  ];

  for (const { half, sideSign, rotY } of configs) {
    half.alive = true;
    half.age = 0;
    half.vx = vxBase + sideSign * 0.15;
    half.vy = vyBase;
    half.gravity = gravity;
    half.rotVel = sideSign * 0.65; // ~37 deg/s (< 45 deg/s)
    half.mesh.position.set(position.x, position.y, position.z);
    half.mesh.rotation.set(0, rotY, 0);
    for (const mat of half.materials) {
      mat.opacity = 1;
    }
    half.mesh.visible = true;
  }
}

export function updateHalves(dt) {
  const fadeDuration = 0.6;
  for (const type of FRUIT_TYPES) {
    for (const half of halvesPool[type]) {
      if (!half.alive) continue;
      half.age += dt;
      if (half.age >= fadeDuration) {
        half.alive = false;
        half.mesh.visible = false;
        continue;
      }
      half.vy -= half.gravity * dt;
      half.mesh.position.x += half.vx * dt;
      half.mesh.position.y += half.vy * dt;
      half.mesh.rotation.z += half.rotVel * dt;
      const opacity = Math.max(0, 1 - half.age / fadeDuration);
      for (const mat of half.materials) {
        mat.opacity = opacity;
      }
    }
  }
}
