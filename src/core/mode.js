// src/core/mode.js

export function isTestMode() {
  return typeof window !== 'undefined' && Boolean(window.__bqTestMode);
}

export function isClinicBuild() {
  return Boolean(import.meta.env && import.meta.env.VITE_CLINIC);
}
