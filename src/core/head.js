// src/head.js
import * as THREE from 'three';

let trackedCamera = null;

export function getHeadAngles() {
  if (!trackedCamera) return { roll: 0, pitch: 0, yaw: 0 };
  const euler = new THREE.Euler().setFromQuaternion(trackedCamera.quaternion, 'YXZ');
  return {
    roll: THREE.MathUtils.radToDeg(euler.z),
    pitch: THREE.MathUtils.radToDeg(euler.x),
    yaw: THREE.MathUtils.radToDeg(euler.y),
  };
}

// Handles head orientation for both eyes (same camera objects are used for left/right)
export function initHead(leftCamera, rightCamera) {
  trackedCamera = leftCamera;
  // Mobile DeviceOrientation
  const handleOrientation = (event) => {
    const alpha = THREE.MathUtils.degToRad(event.alpha ?? 0); // z axis
    const beta = THREE.MathUtils.degToRad(event.beta ?? 0);   // x axis
    const gamma = THREE.MathUtils.degToRad(event.gamma ?? 0); // y axis

    // Convert to quaternion (using three.js DeviceOrientationControls algorithm)
    const zee = new THREE.Vector3(0, 0, 1);
    const euler = new THREE.Euler();
    const q0 = new THREE.Quaternion();
    const q1 = new THREE.Quaternion();

    const orient = 0; // screen orientation (deg) – we keep 0 for simplicity
    const screenTransform = new THREE.Quaternion();
    screenTransform.setFromAxisAngle(zee, -THREE.MathUtils.degToRad(orient));

    const deviceQuaternion = new THREE.Quaternion();
    const quaternion = new THREE.Quaternion();
    const PI_2 = Math.PI / 2;

    // set quaternion from the device orientation angles
    const _x = beta;
    const _y = gamma;
    const _z = alpha;

    const qx = new THREE.Quaternion();
    qx.setFromAxisAngle(new THREE.Vector3(1, 0, 0), _x);
    const qy = new THREE.Quaternion();
    qy.setFromAxisAngle(new THREE.Vector3(0, 1, 0), _y);
    const qz = new THREE.Quaternion();
    qz.setFromAxisAngle(new THREE.Vector3(0, 0, 1), _z);

    quaternion.multiply(qz).multiply(qx).multiply(qy);
    quaternion.multiply(screenTransform);
    deviceQuaternion.copy(quaternion);
    // Apply to both cameras
    leftCamera.quaternion.copy(deviceQuaternion);
    rightCamera.quaternion.copy(deviceQuaternion);
  };

  if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
    // iOS 13+ requires permission
    window.addEventListener('click', () => {
      DeviceOrientationEvent.requestPermission().then((response) => {
        if (response === 'granted') {
          window.addEventListener('deviceorientation', handleOrientation, true);
        } else {
          console.warn('Device orientation permission denied');
        }
      }).catch(console.error);
    }, {once: true});
  } else if (typeof DeviceOrientationEvent !== 'undefined') {
    window.addEventListener('deviceorientation', handleOrientation, true);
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

  // Recenter function (reset yaw)
  window.addEventListener('keydown', (e) => {
    if (e.key === 'r' || e.key === 'R') {
      leftCamera.rotation.y = 0;
      rightCamera.rotation.y = 0;
    }
  });

  // Expose a simple API for UI button
  window.recenterHead = () => {
    leftCamera.rotation.y = 0;
    rightCamera.rotation.y = 0;
  };
}
