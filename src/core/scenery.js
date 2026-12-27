// src/core/scenery.js
import * as THREE from 'three';

// Editable scenery themes
export const THEMES = {
  // Meadow: warm daylight theme for Fruit Slice (pixel-identical to original)
  meadow: {
    skyTop: 0x8FB0BF,
    skyHorizon: 0xF0D9B5,
    farHills: 0x7FA58B,
    nearHills: 0x5F8A74,
    groundBand: 0x2F4858,
    showNearHills: true,
    showClouds: true,
    showSun: true,
    showOutline: true,
  },
  // Lakeside: calm, cool, quiet theme for Lean to the Light
  lakeside: {
    skyTop: 0x2F4A5E,
    skyHorizon: 0x5B7686,
    farHills: 0x4A6475,
    nearHills: 0x5F8A74,
    groundBand: 0x2F4858,
    showNearHills: false,
    showClouds: false,
    showSun: false,
    showOutline: false,
  },
  // Riverside: bright, calm waterside theme for Runner
  riverside: {
    skyTop: 0x5E8FA8,
    skyHorizon: 0xCFE0E6,
    farHills: 0x8FB3A0,
    nearHills: 0x6E9A86,
    groundBand: 0x3A5A52,
    showNearHills: true,
    showClouds: true,
    showSun: false,
    showOutline: false,
  },
  // Dusk: soft twilight theme for Musical Statues
  dusk: {
    skyTop: 0x3B4B6E,
    skyHorizon: 0x9C8FA6,
    farHills: 0x4E5C7E,
    nearHills: 0x44527A,
    groundBand: 0x2A3446,
    showNearHills: false,
    showClouds: true,
    showSun: false,
    showOutline: false,
  },
};

let initialized = false;
let currentThemeId = 'meadow';
let liteMode = false;
let sceneryGroup = null;
let skyGeom = null;
let sunSprite = null;
let farHillsMesh = null;
let nearHillsMesh = null;
let groundBandMesh = null;
let outlineLoop = null;
const clouds = [];

function toRgb(hex) {
  const n = typeof hex === 'string' ? parseInt(hex.replace('#', ''), 16) : hex;
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function relLuminance(hex) {
  const { r, g, b } = toRgb(hex);
  const lin = [r, g, b].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

export function contrastRatio(hexA, hexB) {
  const l1 = relLuminance(hexA);
  const l2 = relLuminance(hexB);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return Number(((hi + 0.05) / (lo + 0.05)).toFixed(2));
}

function blendHex(fgHex, bgHex, alpha) {
  const fg = toRgb(fgHex);
  const bg = toRgb(bgHex);
  const r = Math.round(fg.r * alpha + bg.r * (1 - alpha));
  const g = Math.round(fg.g * alpha + bg.g * (1 - alpha));
  const b = Math.round(fg.b * alpha + bg.b * (1 - alpha));
  return (r << 16) | (g << 8) | b;
}

function createSunTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255, 232, 184, 1)');
  grad.addColorStop(0.5, 'rgba(255, 232, 184, 0.45)');
  grad.addColorStop(1, 'rgba(255, 232, 184, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

function createCloudTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const puffs = [
    [80, 74, 34, 0.32],
    [122, 58, 42, 0.36],
    [164, 68, 36, 0.32],
    [192, 80, 26, 0.25],
    [104, 82, 30, 0.28],
  ];
  for (const [cx, cy, r, alpha] of puffs) {
    const grad = ctx.createRadialGradient(cx, cy, r * 0.2, cx, cy, r);
    grad.addColorStop(0, `rgba(248, 246, 240, ${alpha})`);
    grad.addColorStop(1, 'rgba(248, 246, 240, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

function applySkyColors(topHex, horizonHex) {
  if (!skyGeom) return;
  const pos = skyGeom.attributes.position;
  const colAttr = skyGeom.attributes.color;
  const colors = colAttr.array;

  const topColor = new THREE.Color(topHex);
  const horizonColor = new THREE.Color(horizonHex);
  const c = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = Math.max(0, Math.min(1, y / 40));
    c.copy(horizonColor).lerp(topColor, Math.pow(t, 0.7));
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  colAttr.needsUpdate = true;
}

function buildSkyDome() {
  skyGeom = new THREE.SphereGeometry(40, 24, 16);
  const pos = skyGeom.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  skyGeom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  applySkyColors(THEMES.meadow.skyTop, THEMES.meadow.skyHorizon);

  const mat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });

  const mesh = new THREE.Mesh(skyGeom, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}

function buildHillsLayer(width, baseHeight, amp1, amp2, phase, zDist, colorHex, renderOrder) {
  const shape = new THREE.Shape();
  const halfW = width / 2;
  const bottomY = -10;
  const steps = 40;

  shape.moveTo(-halfW, bottomY);
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const x = -halfW + u * width;
    const y =
      baseHeight +
      Math.sin(u * Math.PI * 3 + phase) * amp1 +
      Math.sin(u * Math.PI * 7 + phase * 1.7) * amp2;
    shape.lineTo(x, y);
  }
  shape.lineTo(halfW, bottomY);
  shape.closePath();

  const geom = new THREE.ShapeGeometry(shape);
  const mat = new THREE.MeshBasicMaterial({
    color: colorHex,
    depthWrite: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(geom, mat);
  mesh.position.set(0, 0, -zDist);
  mesh.frustumCulled = false;
  mesh.renderOrder = renderOrder;
  return mesh;
}

function buildPlayAreaOutline() {
  const w = 1.6;
  const h = 1.0;
  const r = 0.08;
  const x0 = -w / 2;
  const x1 = w / 2;
  const y0 = -h / 2;
  const y1 = h / 2;
  const pts = [];
  const cornerSegs = 5;

  const corners = [
    { cx: x1 - r, cy: y1 - r, start: 0 },
    { cx: x0 + r, cy: y1 - r, start: Math.PI / 2 },
    { cx: x0 + r, cy: y0 + r, start: Math.PI },
    { cx: x1 - r, cy: y0 + r, start: (Math.PI * 3) / 2 },
  ];

  for (const { cx, cy, start } of corners) {
    for (let i = 0; i <= cornerSegs; i++) {
      const a = start + (i / cornerSegs) * (Math.PI / 2);
      pts.push(new THREE.Vector3(cx + Math.cos(a) * r, cy + Math.sin(a) * r, -1.2));
    }
  }

  const geom = new THREE.BufferGeometry().setFromPoints(pts);
  const mat = new THREE.LineBasicMaterial({
    color: 0xF4F1EA,
    transparent: true,
    opacity: 0.15,
    fog: false,
  });
  const line = new THREE.LineLoop(geom, mat);
  line.frustumCulled = false;
  line.renderOrder = -4;
  return line;
}

function countSceneryTriangles(group) {
  let tris = 0;
  group.traverse((child) => {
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

export function initScenery(scene) {
  if (initialized) return;
  initialized = true;

  sceneryGroup = new THREE.Group();

  // a. Sky dome
  sceneryGroup.add(buildSkyDome());

  // b. Sun (distance 30, ~20 deg up, slightly right)
  const sunTex = createSunTexture();
  const sunMat = new THREE.SpriteMaterial({
    map: sunTex,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    fog: false,
    opacity: 0.7,
  });
  sunSprite = new THREE.Sprite(sunMat);
  sunSprite.scale.set(3, 3, 1);
  const elev = (20 * Math.PI) / 180;
  const az = (12 * Math.PI) / 180;
  sunSprite.position.set(
    30 * Math.cos(elev) * Math.sin(az),
    30 * Math.sin(elev),
    -30 * Math.cos(elev) * Math.cos(az)
  );
  sunSprite.frustumCulled = false;
  sunSprite.renderOrder = -9;
  sceneryGroup.add(sunSprite);

  // c. Clouds (3 soft sprites, shared texture)
  const cloudTex = createCloudTexture();
  const cloudMat = new THREE.SpriteMaterial({
    map: cloudTex,
    transparent: true,
    depthWrite: false,
    fog: false,
    opacity: 0.8,
  });
  const cloudDefs = [
    { x: -10, y: 4.0, z: -26, speed: 0.015 },
    { x: 1, y: 6.0, z: -28, speed: 0.019 },
    { x: 11, y: 3.0, z: -29, speed: 0.012 },
  ];
  for (const def of cloudDefs) {
    const sprite = new THREE.Sprite(cloudMat);
    sprite.scale.set(5, 2.5, 1);
    sprite.position.set(def.x, def.y, def.z);
    sprite.frustumCulled = false;
    sprite.renderOrder = -8;
    sceneryGroup.add(sprite);
    clouds.push({ sprite, speed: def.speed });
  }

  // d. Hills (two static layers covering >160 deg)
  farHillsMesh = buildHillsLayer(140, 1.2, 0.9, 0.35, 0.4, 22, 0x7FA58B, -7);
  nearHillsMesh = buildHillsLayer(95, 0.2, 0.65, 0.25, 2.1, 14, 0x5F8A74, -6);
  sceneryGroup.add(farHillsMesh, nearHillsMesh);

  // e. Ground band (#2F4858) behind play plane, top edge just above LAUNCH_LINE (-0.65)
  const groundGeom = new THREE.PlaneGeometry(24, 12);
  const groundMat = new THREE.MeshBasicMaterial({
    color: 0x2F4858,
    depthWrite: false,
    fog: false,
  });
  groundBandMesh = new THREE.Mesh(groundGeom, groundMat);
  groundBandMesh.position.set(0, -6.62, -1.35);
  groundBandMesh.frustumCulled = false;
  groundBandMesh.renderOrder = -5;
  sceneryGroup.add(groundBandMesh);

  // f. Faint play-area outline
  outlineLoop = buildPlayAreaOutline();
  sceneryGroup.add(outlineLoop);

  scene.add(sceneryGroup);

  if (typeof window !== 'undefined' && window.location) {
    const params = new URLSearchParams(window.location.search);
    if (params.get('debug') === '1') {
      console.log('[scenery] triangles:', countSceneryTriangles(sceneryGroup));
      const bgs = [
        ['skyHorizon', THEMES.lakeside.skyHorizon],
        ['farHills', THEMES.lakeside.farHills],
        ['groundBand', THEMES.lakeside.groundBand],
      ];
      const fmt = (ratio, min = 3.0) => `${ratio.toFixed(2)} (${ratio >= min ? 'OK' : 'LOW'})`;
      const contrastReport = {};
      for (const [name, bg] of bgs) {
        const dimBlended = blendHex(0xDCE6EA, bg, 0.30);
        contrastReport[`targetPad_vs_${name}`] = fmt(contrastRatio(0xF2A03D, bg));
        contrastReport[`leanDot_vs_${name}`] = fmt(contrastRatio(0x3FB8AF, bg));
        contrastReport[`dimPad_vs_${name}`] = fmt(contrastRatio(dimBlended, bg));
        contrastReport[`edgeRing_vs_${name}`] = fmt(contrastRatio(0xF4F1EA, bg));
      }
      contrastReport.hudText_vs_hudPill = fmt(contrastRatio(0xF4F1EA, 0x1F2A33), 4.5);
      console.log('[scenery] lakeside contrast:', contrastReport);

      const rBgs = [
        ['skyHorizon', THEMES.riverside.skyHorizon],
        ['farHills', THEMES.riverside.farHills],
        ['groundBand', THEMES.riverside.groundBand],
      ];
      const riversideReport = {};
      for (const [name, bg] of rBgs) {
        riversideReport[`star_vs_${name}`] = fmt(contrastRatio(0xF2C14E, bg));
        riversideReport[`rock_vs_${name}`] = fmt(contrastRatio(0x7A6F66, bg));
        riversideReport[`marker_vs_${name}`] = fmt(contrastRatio(0x3FB8AF, bg));
        riversideReport[`edgeRing_vs_${name}`] = fmt(contrastRatio(0xF4F1EA, bg));
      }
      console.log('[scenery] riverside contrast:', riversideReport);

      const dBgs = [
        ['skyHorizon', THEMES.dusk.skyHorizon],
        ['farHills', THEMES.dusk.farHills],
        ['groundBand', THEMES.dusk.groundBand],
      ];
      const duskReport = {};
      for (const [name, bg] of dBgs) {
        duskReport[`circle_vs_${name}`] = fmt(contrastRatio(0xF2C14E, bg));
        duskReport[`edgeRing_vs_${name}`] = fmt(contrastRatio(0xF4F1EA, bg));
        duskReport[`leftHand_vs_${name}`] = fmt(contrastRatio(0x3FB8AF, bg));
        duskReport[`rightHand_vs_${name}`] = fmt(contrastRatio(0xF29E4C, bg));
      }
      console.log('[scenery] dusk contrast:', duskReport);
    }
  }
}

export function setTheme(id) {
  if (!initialized) return;
  currentThemeId = THEMES[id] ? id : 'meadow';
  const theme = THEMES[id] || THEMES.meadow;
  applySkyColors(theme.skyTop, theme.skyHorizon);
  if (farHillsMesh) farHillsMesh.material.color.setHex(theme.farHills);
  if (nearHillsMesh) {
    nearHillsMesh.material.color.setHex(theme.nearHills);
    nearHillsMesh.visible = Boolean(theme.showNearHills) && !liteMode;
  }
  if (groundBandMesh) groundBandMesh.material.color.setHex(theme.groundBand);
  if (sunSprite) sunSprite.visible = Boolean(theme.showSun) && !liteMode;
  if (outlineLoop) outlineLoop.visible = Boolean(theme.showOutline);
  for (const c of clouds) {
    c.sprite.visible = Boolean(theme.showClouds) && !liteMode;
  }
}

export function setLite(on) {
  liteMode = Boolean(on);
  setTheme(currentThemeId);
}

export function updateScenery(dt) {
  if (!initialized || !dt || dt <= 0) return;
  const edge = 20;
  for (const c of clouds) {
    c.sprite.position.x += c.speed * dt;
    if (c.sprite.position.x > edge) {
      c.sprite.position.x = -edge;
    }
  }
}
