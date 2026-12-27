// src/effects.js
import * as THREE from 'three';

const JUICE_COLORS = {
  apple: 0xD94B3F,
  orange: 0xF2A03D,
  banana: 0xF2D14B,
  watermelon: 0xE0525C,
};
const LEAF_COLOR = 0x7BC043;

let initialized = false;
const particles = [];
const rings = [];
const scoreSprites = [];

function createScoreSpriteTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.font = 'bold 72px system-ui, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 8;
  ctx.strokeStyle = '#1F2A33';
  ctx.strokeText('+10', 128, 64);
  ctx.fillStyle = '#F4F1EA';
  ctx.fillText('+10', 128, 64);

  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

export function initEffects(scene) {
  if (initialized) return;
  initialized = true;

  // a. Pool of 36 small spheres for juice + milestone shower
  const particleGeom = new THREE.SphereGeometry(0.012, 6, 6);
  for (let i = 0; i < 36; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xFFFFFF,
      transparent: true,
      opacity: 1,
    });
    const mesh = new THREE.Mesh(particleGeom, mat);
    mesh.visible = false;
    scene.add(mesh);
    particles.push({
      mesh,
      mat,
      alive: false,
      vx: 0,
      vy: 0,
      gravity: 0.8,
      age: 0,
      duration: 0.7,
    });
  }

  // b. Pool of 3 expanding rings
  const ringGeom = new THREE.RingGeometry(0.10, 0.12, 24);
  for (let i = 0; i < 3; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xF4F1EA,
      transparent: true,
      opacity: 1,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(ringGeom, mat);
    mesh.visible = false;
    scene.add(mesh);
    rings.push({
      mesh,
      mat,
      alive: false,
      age: 0,
      duration: 0.4,
    });
  }

  // c. Pool of 4 floating "+10" score sprites
  for (let i = 0; i < 4; i++) {
    const tex = createScoreSpriteTexture();
    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthTest: false,
      opacity: 1,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(0.35, 0.175, 1);
    sprite.visible = false;
    scene.add(sprite);
    scoreSprites.push({
      sprite,
      mat,
      alive: false,
      age: 0,
      duration: 1.0,
    });
  }
}

export function resetEffects() {
  for (const p of particles) {
    p.alive = false;
    p.mesh.visible = false;
  }
  for (const r of rings) {
    r.alive = false;
    r.mesh.visible = false;
  }
  for (const s of scoreSprites) {
    s.alive = false;
    s.sprite.visible = false;
  }
}

function spawnJuiceParticles(type, position) {
  const color = JUICE_COLORS[type] || 0xF4F1EA;
  let spawned = 0;
  for (const p of particles) {
    if (p.alive) continue;
    p.alive = true;
    p.age = 0;
    p.duration = 0.7;
    p.gravity = 0.8;
    p.vx = (Math.random() * 2 - 1) * 0.35;
    p.vy = Math.random() * 0.3;
    p.mat.color.setHex(color);
    p.mat.opacity = 1;
    p.mesh.position.set(position.x, position.y, position.z);
    p.mesh.visible = true;
    spawned++;
    if (spawned >= 10) break;
  }
}

function spawnMilestoneShower(z) {
  let spawned = 0;
  for (const p of particles) {
    if (p.alive) continue;
    p.alive = true;
    p.age = 0;
    p.duration = 1.5;
    p.gravity = 0.12;
    p.vx = (Math.random() * 2 - 1) * 0.10;
    p.vy = -0.15 - Math.random() * 0.15;
    p.mat.color.setHex(LEAF_COLOR);
    p.mat.opacity = 1;
    p.mesh.position.set((Math.random() * 2 - 1) * 0.75, 0.55, z);
    p.mesh.visible = true;
    spawned++;
    if (spawned >= 12) break;
  }
}

function spawnRing(position) {
  for (const r of rings) {
    if (r.alive) continue;
    r.alive = true;
    r.age = 0;
    r.duration = 0.4;
    r.mat.opacity = 1;
    r.mesh.position.set(position.x, position.y, position.z);
    r.mesh.scale.setScalar(1);
    r.mesh.visible = true;
    break;
  }
}

function spawnScoreText(position) {
  for (const s of scoreSprites) {
    if (s.alive) continue;
    s.alive = true;
    s.age = 0;
    s.duration = 1.0;
    s.mat.opacity = 1;
    s.sprite.position.set(position.x, position.y, position.z + 0.05);
    s.sprite.visible = true;
    break;
  }
}

export function spawnHitEffects(type, position, score) {
  if (!initialized || !position) return;
  spawnJuiceParticles(type, position);
  spawnRing(position);
  spawnScoreText(position);

  // Milestone: every 10th hit (score divisible by 100)
  if (score > 0 && score % 100 === 0) {
    spawnMilestoneShower(position.z);
  }
}

export function updateEffects(dt) {
  if (!initialized || !dt || dt <= 0) return;

  for (const p of particles) {
    if (!p.alive) continue;
    p.age += dt;
    if (p.age >= p.duration) {
      p.alive = false;
      p.mesh.visible = false;
      continue;
    }
    p.vy -= p.gravity * dt;
    p.mesh.position.x += p.vx * dt;
    p.mesh.position.y += p.vy * dt;
    p.mat.opacity = Math.max(0, 1 - p.age / p.duration);
  }

  for (const r of rings) {
    if (!r.alive) continue;
    r.age += dt;
    if (r.age >= r.duration) {
      r.alive = false;
      r.mesh.visible = false;
      continue;
    }
    const t = r.age / r.duration;
    r.mesh.scale.setScalar(1 + t);
    r.mat.opacity = Math.max(0, 1 - t);
  }

  for (const s of scoreSprites) {
    if (!s.alive) continue;
    s.age += dt;
    if (s.age >= s.duration) {
      s.alive = false;
      s.sprite.visible = false;
      continue;
    }
    s.sprite.position.y += 0.25 * dt;
    s.mat.opacity = Math.max(0, 1 - s.age / s.duration);
  }
}
