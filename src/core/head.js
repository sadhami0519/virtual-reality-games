// src/core/head.js
import * as THREE from 'three';
import {
  deviceQuaternion,
  viewVectors,
  yawOf,
  applyYawOffset,
  anglesFromQuaternion,
} from './orientation.js';

let trackedCamera = null;
let lastRawQuat = null;
let yawOffset = 0;
let hasInitialRecenter = false;
let lastSensor = null;
let lastScreenAngle = 0;

function readScreenAngle() {
  if (typeof window !== 'undefined' && window.location) {
    const raw = new URLSearchParams(window.location.search).get('orient');
    if (raw === '0' || raw === '90' || raw === '180' || raw === '270') {
      return Number(raw);
    }
  }
  if (typeof window !== 'undefined' && window.screen?.orientation && typeof window.screen.orientation.angle === 'number') {
    return ((window.screen.orientation.angle % 360) + 360) % 360;
  }
  if (typeof window !== 'undefined' && typeof window.orientation === 'number') {
    return ((window.orientation % 360) + 360) % 360;
  }
  return 0;
}

export function getHeadAngles() {
  if (!trackedCamera) return { roll: 0, pitch: 0, yaw: 0 };
  return anglesFromQuaternion(trackedCamera.quaternion);
}

export function getHeadDebug() {
  const orient = readScreenAngle();
  if (!lastSensor || !trackedCamera) {
    return `orient:${orient} a:- b:- g:- up:- fwdY:-`;
  }
  const v = viewVectors(trackedCamera.quaternion);
  const upStr = v.up.map((n) => n.toFixed(2)).join(',');
  const fwdY = v.forward[1].toFixed(2);
  return `orient:${lastScreenAngle} a:${lastSensor.a} b:${lastSensor.b} g:${lastSensor.g} up:${upStr} fwdY:${fwdY}`;
}

// Handles head orientation for both eyes (same camera objects are used for left/right)
export function initHead(leftCamera, rightCamera) {
  trackedCamera = leftCamera;

  try {
    if (localStorage.getItem('bqHeadMathVersion') !== '2') {
      localStorage.removeItem('balanceQuestLean');
      localStorage.setItem('bqHeadMathVersion', '2');
    }
  } catch (e) {}

  const preferAbs = typeof window !== 'undefined' && window.location
    && new URLSearchParams(window.location.search).get('headabs') === '1';

  let sawNumericAlpha = false;
  let usingAbs = preferAbs;
  let absAttached = false;

  const applyOrientation = (event, fromAbs = false) => {
    if (typeof event.beta !== 'number' || typeof event.gamma !== 'number') return;
    if (usingAbs && !fromAbs) return;

    const hasAlpha = typeof event.alpha === 'number';
    if (hasAlpha && !fromAbs) sawNumericAlpha = true;
    const alphaDeg = hasAlpha ? event.alpha : 0;
    const screenAngle = readScreenAngle();
    lastScreenAngle = screenAngle;
    lastSensor = {
      a: Math.round(alphaDeg),
      b: Math.round(event.beta),
      g: Math.round(event.gamma),
    };

    lastRawQuat = deviceQuaternion(alphaDeg, event.beta, event.gamma, screenAngle);
    if (!hasInitialRecenter) {
      hasInitialRecenter = true;
      yawOffset = yawOf(lastRawQuat);
    }
    const qCam = applyYawOffset(lastRawQuat, yawOffset);
    leftCamera.quaternion.copy(qCam);
    rightCamera.quaternion.copy(qCam);
  };

  const handleOrientation = (event) => applyOrientation(event, false);
  const handleAbsoluteOrientation = (event) => applyOrientation(event, true);

  function attachListeners() {
    if (preferAbs) {
      absAttached = true;
      window.addEventListener('deviceorientationabsolute', handleAbsoluteOrientation, true);
    } else {
      window.addEventListener('deviceorientation', handleOrientation, true);
      setTimeout(() => {
        if (!sawNumericAlpha && !absAttached) {
          absAttached = true;
          usingAbs = true;
          window.addEventListener('deviceorientationabsolute', handleAbsoluteOrientation, true);
        }
      }, 2000);
    }
  }

  if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
    // iOS 13+ requires permission
    window.addEventListener('click', () => {
      DeviceOrientationEvent.requestPermission().then((response) => {
        if (response === 'granted') {
          attachListeners();
        } else {
          console.warn('Device orientation permission denied');
        }
      }).catch(console.error);
    }, { once: true });
  } else if (typeof DeviceOrientationEvent !== 'undefined') {
    attachListeners();
  }

  const onScreenOrientChange = () => {
    lastScreenAngle = readScreenAngle();
  };
  window.addEventListener('orientationchange', onScreenOrientChange);
  if (window.screen?.orientation && typeof window.screen.orientation.addEventListener === 'function') {
    window.screen.orientation.addEventListener('change', onScreenOrientChange);
  }

  // Desktop mouse drag fallback
  let isDragging = false;
  let previousX = 0;
  let previousY = 0;
  const onMouseDown = (e) => {
    isDragging = true;
    previousX = e.clientX;
    previousY = e.clientY;
  };
  const onMouseMove = (e) => {
    if (!isDragging) return;
    const deltaX = e.clientX - previousX;
    const deltaY = e.clientY - previousY;
    previousX = e.clientX;
    previousY = e.clientY;
    const factor = 0.002; // sensitivity
    const yaw = deltaX * factor;
    const pitch = deltaY * factor;
    leftCamera.rotation.y -= yaw;
    leftCamera.rotation.x -= pitch;
    rightCamera.rotation.y -= yaw;
    rightCamera.rotation.x -= pitch;
  };
  const onMouseUp = () => { isDragging = false; };
  window.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mousemove', onMouseMove);
  window.addEventListener('mouseup', onMouseUp);

  function recenter() {
    if (lastRawQuat) {
      yawOffset = yawOf(lastRawQuat);
      const qCam = applyYawOffset(lastRawQuat, yawOffset);
      leftCamera.quaternion.copy(qCam);
      rightCamera.quaternion.copy(qCam);
    } else {
      leftCamera.rotation.y = 0;
      rightCamera.rotation.y = 0;
    }
  }

  // Recenter function (reset yaw)
  window.addEventListener('keydown', (e) => {
    if (e.key === 'r' || e.key === 'R') {
      recenter();
    }
  });

  // Expose a simple API for UI button
  window.recenterHead = recenter;
}
