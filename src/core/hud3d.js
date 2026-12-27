// src/core/hud3d.js
import * as THREE from 'three';
import { getActiveGame } from './gameRegistry.js';

let hudScene = null;
let hudCamera = null;
let scoreBadge = null;
let timeBadge = null;
let pauseBadge = null;
let readyBadge = null;
let hintBadge = null;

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

function createTextBadge(width, height, scaleX, scaleY) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height; // <= 256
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
  sprite.visible = false;

  return {
    sprite,
    canvas,
    ctx,
    texture,
    lastText: null,
  };
}

function updateBadgeText(badge, text, fontSize = 52) {
  if (!badge || badge.lastText === text) return;
  badge.lastText = text;

  const { ctx, canvas, texture } = badge;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  ctx.font = `bold ${fontSize}px system-ui, Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const metrics = ctx.measureText(text);
  const padX = 48;
  const padY = 24;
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

export function initHud3D() {
  // Hide the legacy DOM HUD without modifying ui.js
  if (!document.getElementById('hud3d-hide-dom-hud')) {
    const style = document.createElement('style');
    style.id = 'hud3d-hide-dom-hud';
    style.textContent = '#hud { display: none !important; }';
    document.head.appendChild(style);
  }

  hudScene = new THREE.Scene();
  // Alignment offsets are intentionally not applied to the HUD camera in this task.
  hudCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 10);
  hudCamera.position.z = 1;

  // Score badge: top-left of central 70% ([-0.7, 0.7] x [-0.7, 0.7])
  scoreBadge = createTextBadge(512, 128, 0.56, 0.14);
  scoreBadge.sprite.position.set(-0.42, 0.63, 0);
  hudScene.add(scoreBadge.sprite);

  // Time badge: top-right of central 70% ([-0.7, 0.7] x [-0.7, 0.7])
  timeBadge = createTextBadge(512, 128, 0.56, 0.14);
  timeBadge.sprite.position.set(0.42, 0.63, 0);
  hudScene.add(timeBadge.sprite);

  // Hand-loss message: centred inside central 70%
  pauseBadge = createTextBadge(1024, 160, 1.28, 0.20);
  pauseBadge.sprite.position.set(0, 0, 0);
  updateBadgeText(pauseBadge, 'Please bring your hands in front of you', 48);
  hudScene.add(pauseBadge.sprite);

  // Countdown / warm-up "Get ready!" message: centred inside central 70%
  readyBadge = createTextBadge(1024, 160, 1.28, 0.20);
  readyBadge.sprite.position.set(0, 0, 0);
  hudScene.add(readyBadge.sprite);

  // Generic centred hint message (e.g. back confirmation)
  hintBadge = createTextBadge(1280, 160, 1.36, 0.17);
  hintBadge.sprite.position.set(0, -0.28, 0);
  hudScene.add(hintBadge.sprite);
}

export function updateHud3D() {
  if (!hudScene) return;

  const game = getActiveGame();
  const state = game && typeof game.getState === 'function'
    ? game.getState()
    : null;

  if (state && state.startTime) {
    const hudText = game && typeof game.getHudText === 'function'
      ? game.getHudText()
      : { left: '', right: '' };
    updateBadgeText(scoreBadge, hudText.left, 52);
    updateBadgeText(timeBadge, hudText.right, 52);
    scoreBadge.sprite.visible = true;
    timeBadge.sprite.visible = true;
  } else {
    scoreBadge.sprite.visible = false;
    timeBadge.sprite.visible = false;
  }

  const showAutoPause = Boolean(window.__autoPaused);
  pauseBadge.sprite.visible = showAutoPause;

  if (showAutoPause) {
    readyBadge.sprite.visible = false;
  } else if (typeof window.__countdown === 'number') {
    updateBadgeText(readyBadge, `Put the headset on. Starting in ${window.__countdown}`, 48);
    readyBadge.sprite.visible = true;
  } else if (state && state.startTime && state.isWarmup) {
    updateBadgeText(readyBadge, 'Get ready!', 52);
    readyBadge.sprite.visible = true;
  } else {
    readyBadge.sprite.visible = false;
  }

  if (hintBadge) {
    if (typeof window.__hint === 'string' && window.__hint.length > 0) {
      updateBadgeText(hintBadge, window.__hint, 40);
      hintBadge.sprite.visible = true;
    } else {
      hintBadge.sprite.visible = false;
    }
  }
}

let loggedColorSpace = false;

export function renderHud3D(renderer, halfW, H) {
  if (!hudScene || !hudCamera) return;

  if (!loggedColorSpace) {
    loggedColorSpace = true;
    if (typeof window !== 'undefined' && window.location && new URLSearchParams(window.location.search).get('debug') === '1') {
      console.log(`[hud3d] renderer.outputColorSpace=${renderer.outputColorSpace}`);
    }
  }

  const prevAutoClear = renderer.autoClear;
  renderer.autoClear = false;

  // Left eye
  renderer.setViewport(0, 0, halfW, H);
  renderer.setScissor(0, 0, halfW, H);
  renderer.clearDepth();
  renderer.render(hudScene, hudCamera);

  // Right eye
  renderer.setViewport(halfW, 0, halfW, H);
  renderer.setScissor(halfW, 0, halfW, H);
  renderer.clearDepth();
  renderer.render(hudScene, hudCamera);

  renderer.autoClear = prevAutoClear;
}
