// src/core/renderer.js
import * as THREE from 'three';

let portraitBlocked = false;

export function getViewSize() {
  const vv = typeof window !== 'undefined' ? window.visualViewport : null;
  const rawW = vv && vv.width ? vv.width : (typeof window !== 'undefined' ? window.innerWidth : 1);
  const rawH = vv && vv.height ? vv.height : (typeof window !== 'undefined' ? window.innerHeight : 1);
  return {
    width: Math.max(1, Math.round(rawW || 1)),
    height: Math.max(1, Math.round(rawH || 1)),
  };
}

export function isPortraitBlocked() {
  return portraitBlocked;
}

export function initRenderer() {
  const { width: initW, height: initH } = getViewSize();
  const canvas = document.createElement('canvas');
  canvas.style.position = 'fixed';
  canvas.style.inset = '0';
  canvas.style.width = `${initW}px`;
  canvas.style.height = `${initH}px`;
  canvas.style.zIndex = '0';
  document.documentElement.style.margin = '0';
  document.documentElement.style.padding = '0';
  document.body.style.margin = '0';
  document.body.style.padding = '0';
  document.body.style.overflow = 'hidden';
  document.getElementById('app').appendChild(canvas);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(initW, initH, false);
  renderer.setClearColor(0x1F2A33); // #1F2A33 background behind everything

  const scene = new THREE.Scene();

  // Create two perspective cameras for left and right eyes
  const aspect = (initW / 2) / initH;
  const leftCamera = new THREE.PerspectiveCamera(75, aspect, 0.1, 100);
  const rightCamera = new THREE.PerspectiveCamera(75, aspect, 0.1, 100);

  // Add a simple ground plane to give a horizon band
  const groundGeom = new THREE.PlaneGeometry(10, 10);
  const groundMat = new THREE.MeshBasicMaterial({ color: 0x2F4858 });
  const ground = new THREE.Mesh(groundGeom, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.z = -1.5; // a little behind the play plane
  scene.add(ground);

  // Portrait guard overlay
  const portraitOverlay = document.createElement('div');
  portraitOverlay.id = 'portraitGuard';
  portraitOverlay.style.cssText = 'position:fixed;inset:0;z-index:3000;background:#1F2A33;color:#F4F1EA;font:bold 28px system-ui,sans-serif;display:none;align-items:center;justify-content:center;text-align:center;padding:24px;';
  portraitOverlay.textContent = 'Please turn your phone sideways';
  document.body.appendChild(portraitOverlay);

  function updatePortraitGuard(w, h) {
    portraitBlocked = h > w;
    portraitOverlay.style.display = portraitBlocked ? 'flex' : 'none';
  }
  updatePortraitGuard(initW, initH);

  // WebGL context loss handling
  const contextOverlay = document.createElement('div');
  contextOverlay.id = 'webglLostOverlay';
  contextOverlay.style.cssText = 'position:fixed;inset:0;z-index:3000;background:#1F2A33;color:#F4F1EA;font:bold 26px system-ui,sans-serif;display:none;align-items:center;justify-content:center;text-align:center;padding:24px;';
  contextOverlay.textContent = 'Display problem. Restarting...';
  document.body.appendChild(contextOverlay);

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    contextOverlay.style.display = 'flex';
    setTimeout(() => {
      window.location.reload();
    }, 1000);
  });
  canvas.addEventListener('webglcontextrestored', () => {
    window.location.reload();
  });

  // Resize handling
  let lastW = initW;
  let lastH = initH;
  function handleResize() {
    const { width: w, height: h } = getViewSize();
    updatePortraitGuard(w, h);
    if (w !== lastW || h !== lastH) {
      lastW = w;
      lastH = h;
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      renderer.setSize(w, h, false);
      const eyeAspect = (w / 2) / h;
      leftCamera.aspect = eyeAspect;
      rightCamera.aspect = eyeAspect;
      leftCamera.updateProjectionMatrix();
      rightCamera.updateProjectionMatrix();
    }
  }

  const scheduleResize = () => {
    handleResize();
    setTimeout(handleResize, 300);
    setTimeout(handleResize, 1000);
  };

  window.addEventListener('resize', scheduleResize);
  window.addEventListener('orientationchange', scheduleResize);
  window.addEventListener('fullscreenchange', scheduleResize);
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', scheduleResize);
    window.visualViewport.addEventListener('scroll', scheduleResize);
  }

  return { renderer, scene, leftCamera, rightCamera };
}
