// src/core/orientation.js
import * as THREE from 'three';

const Q_CAM_OFFSET = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5));
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const Y_AXIS = new THREE.Vector3(0, 1, 0);

export function deviceQuaternion(alphaDeg, betaDeg, gammaDeg, orientDeg = 0) {
  const alpha = THREE.MathUtils.degToRad(alphaDeg || 0);
  const beta = THREE.MathUtils.degToRad(betaDeg || 0);
  const gamma = THREE.MathUtils.degToRad(gammaDeg || 0);
  const orient = THREE.MathUtils.degToRad(orientDeg || 0);

  const euler = new THREE.Euler(beta, alpha, -gamma, 'YXZ');
  const q = new THREE.Quaternion().setFromEuler(euler);
  q.multiply(Q_CAM_OFFSET);
  q.multiply(new THREE.Quaternion().setFromAxisAngle(Z_AXIS, -orient));
  return q;
}

export function viewVectors(q) {
  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
  return {
    forward: [fwd.x, fwd.y, fwd.z],
    up: [up.x, up.y, up.z],
  };
}

export function yawOf(q) {
  const { forward } = viewVectors(q);
  return THREE.MathUtils.radToDeg(Math.atan2(-forward[0], -forward[2]));
}

export function applyYawOffset(q, yawDeg) {
  const yawRad = THREE.MathUtils.degToRad(yawDeg || 0);
  return new THREE.Quaternion().setFromAxisAngle(Y_AXIS, -yawRad).multiply(q);
}

export function anglesFromQuaternion(q) {
  const euler = new THREE.Euler().setFromQuaternion(q, 'YXZ');
  return {
    roll: -THREE.MathUtils.radToDeg(euler.z),
    pitch: -THREE.MathUtils.radToDeg(euler.x),
    yaw: THREE.MathUtils.radToDeg(euler.y),
  };
}
