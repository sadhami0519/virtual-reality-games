// src/stereo.js
import * as THREE from 'three';
import { getAlign, adjustAlign, resetAlign } from './alignment.js';
import { renderHud3D } from './hud3d.js';
import { getViewSize } from './renderer.js';

let lastW = 0;
let lastH = 0;
let alignMode = false;

// Check URL param ?align=1
if (typeof window !== 'undefined' && window.location) {
  const params = new URLSearchParams(window.location.search);
  if (params.get('align') === '1') {
    alignMode = true;
  }
}

// Setup keyboard controls for alignment
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (e) => {
    switch (e.key) {
      case 'ArrowLeft':
        adjustAlign('horizontalShift', -4);
        break;
      case 'ArrowRight':
        adjustAlign('horizontalShift', 4);
        break;
      case 'ArrowUp':
        adjustAlign('verticalShift', -4);
        break;
      case 'ArrowDown':
        adjustAlign('verticalShift', 4);
        break;
      case '[':
        adjustAlign('eyeDistance', -4);
        break;
      case ']':
        adjustAlign('eyeDistance', 4);
        break;
      case '-':
        adjustAlign('viewSize', -0.02);
        break;
      case '=':
        adjustAlign('viewSize', 0.02);
        break;
      case 'x':
      case 'X':
        adjustAlign('swapEyes');
        break;
      case '0':
        resetAlign();
        break;
      case 'a':
      case 'A':
        alignMode = !alignMode;
        break;
      default:
        break;
    }
  });

  // Listen for hand-cmd event (already forwarded in handInput.js)
  window.addEventListener('hand-cmd', (/* e */) => {
    // const { cmd } = e.detail || {};
    // WebSocket command path: do nothing for now, placeholder for future commands
  });
}

// Helper to build alignment calibration pattern scene
let patternSceneLeft = null;
let patternSceneRight = null;
let patternCamera = null;

function createEyePattern(isLeftEye) {
  const scene = new THREE.Scene();
  const mat = new THREE.LineBasicMaterial({ color: 0xFFFFFF });

  // 1. Thin circle (radius 0.25 of eye height: in [-1, 1] y-range, radius = 0.5)
  const circlePts = [];
  const segments = 64;
  const radius = 0.5;
  for (let i = 0; i <= segments; i++) {
    const theta = (i / segments) * Math.PI * 2;
    circlePts.push(new THREE.Vector3(Math.cos(theta) * radius, Math.sin(theta) * radius, 0));
  }
  const circleGeom = new THREE.BufferGeometry().setFromPoints(circlePts);
  scene.add(new THREE.LineLoop(circleGeom, mat));

  // 2. Cross at eye centre
  const crossPts = [
    new THREE.Vector3(-0.15, 0, 0), new THREE.Vector3(0.15, 0, 0),
    new THREE.Vector3(0, -0.15, 0), new THREE.Vector3(0, 0.15, 0),
  ];
  const crossGeom = new THREE.BufferGeometry().setFromPoints(crossPts);
  scene.add(new THREE.LineSegments(crossGeom, mat));

  // 3. Safe frame covering central 70% (x and y in [-0.7, 0.7])
  const rectPts = [
    new THREE.Vector3(-0.7, -0.7, 0),
    new THREE.Vector3(0.7, -0.7, 0),
    new THREE.Vector3(0.7, 0.7, 0),
    new THREE.Vector3(-0.7, 0.7, 0),
  ];
  const rectGeom = new THREE.BufferGeometry().setFromPoints(rectPts);
  scene.add(new THREE.LineLoop(rectGeom, mat));

  // 4. Vertical centre line at the eye edge nearest the divider
  // For left eye, the edge nearest the divider is the right edge (x = 1.0)
  // For right eye, the edge nearest the divider is the left edge (x = -1.0)
  const edgeX = isLeftEye ? 0.99 : -0.99;
  const edgePts = [
    new THREE.Vector3(edgeX, -1, 0),
    new THREE.Vector3(edgeX, 1, 0),
  ];
  const edgeGeom = new THREE.BufferGeometry().setFromPoints(edgePts);
  scene.add(new THREE.LineSegments(edgeGeom, mat));

  return scene;
}

function getPattern(isLeftEye) {
  if (!patternCamera) {
    patternCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 10);
    patternCamera.position.z = 1;
  }
  if (isLeftEye) {
    if (!patternSceneLeft) patternSceneLeft = createEyePattern(true);
    return { scene: patternSceneLeft, camera: patternCamera };
  } else {
    if (!patternSceneRight) patternSceneRight = createEyePattern(false);
    return { scene: patternSceneRight, camera: patternCamera };
  }
}

/**
 * Initialise stereo cameras.
 */
export function initStereo(leftCamera, rightCamera) {
  window.__stereo = { leftCamera, rightCamera };
}

/**
 * Render the scene for both eyes with alignment and viewport setup.
 */
export function renderStereo(renderer, scene) {
  const { leftCamera, rightCamera } = window.__stereo || {};
  if (!leftCamera || !rightCamera) {
    renderer.render(scene, leftCamera || rightCamera);
    return;
  }

  const { width: W, height: H } = getViewSize();
  const halfW = W / 2;

  // Call renderer.setSize(W, H, false) only when W or H changed, not every frame.
  if (W !== lastW || H !== lastH) {
    renderer.setSize(W, H, false);
    const aspect = halfW / H;
    leftCamera.aspect = aspect;
    rightCamera.aspect = aspect;
    leftCamera.updateProjectionMatrix();
    rightCamera.updateProjectionMatrix();
    lastW = W;
    lastH = H;
  }

  const align = getAlign();
  const { eyeDistance, horizontalShift, verticalShift, viewSize, swapEyes } = align;

  // Determine active camera per viewport based on swapEyes
  const leftEyeCamera = swapEyes ? rightCamera : leftCamera;
  const rightEyeCamera = swapEyes ? leftCamera : rightCamera;

  const isDefaultAlign = (
    eyeDistance === 0 &&
    horizontalShift === 0 &&
    verticalShift === 0 &&
    viewSize === 1.0
  );

  // Apply alignment offsets and viewSize
  function applyCameraAlign(cam, isLeftEye) {
    if (isDefaultAlign) {
      cam.clearViewOffset();
      cam.zoom = 1.0;
    } else {
      // For left eye: (-eyeDistance/2 - horizontalShift)
      // For right eye: (+eyeDistance/2 - horizontalShift)
      const hOffset = isLeftEye
        ? (eyeDistance / 2 - horizontalShift)
        : (-eyeDistance / 2 - horizontalShift);
      const vOffset = verticalShift;
      cam.setViewOffset(halfW, H, hOffset, vOffset, halfW, H);
      cam.zoom = viewSize;
    }
    cam.updateProjectionMatrix();
  }

  renderer.setScissorTest(true);

  if (alignMode) {
    // Left eye pattern
    const leftPat = getPattern(true);
    applyCameraAlign(leftPat.camera, true);     
    renderer.setViewport(0, 0, halfW, H);
    renderer.setScissor(0, 0, halfW, H);
    renderer.render(leftPat.scene, leftPat.camera);

    // Right eye pattern
    const rightPat = getPattern(false);
        applyCameraAlign(rightPat.camera, false);  
    renderer.setViewport(halfW, 0, halfW, H);
    renderer.setScissor(halfW, 0, halfW, H);
    renderer.render(rightPat.scene, rightPat.camera);

    // Draw divider (4px at screen centre in #1F2A33)
    renderer.setViewport(0, 0, W, H);
    renderer.setScissor(Math.floor(halfW - 2), 0, 4, H);
    renderer.setClearColor(0x1F2A33);
    renderer.clear();
    renderer.setClearColor(0x2F4858);
  } else {
    // Left eye: viewport and scissor (0, 0, W/2, H)
    applyCameraAlign(leftEyeCamera, true);
    renderer.setViewport(0, 0, halfW, H);
    renderer.setScissor(0, 0, halfW, H);
    renderer.render(scene, leftEyeCamera);

    // Right eye: viewport and scissor (W/2, 0, W/2, H)
    applyCameraAlign(rightEyeCamera, false);
    renderer.setViewport(halfW, 0, halfW, H);
    renderer.setScissor(halfW, 0, halfW, H);
    renderer.render(scene, rightEyeCamera);

    renderHud3D(renderer, halfW, H);
  }

  // After rendering both eyes, call renderer.setScissorTest(false). Draw nothing else.
  renderer.setScissorTest(false);
}
