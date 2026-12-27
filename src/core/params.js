// src/core/params.js

function getSearchParams() {
  if (typeof window === 'undefined' || !window.location) return null;
  return new URLSearchParams(window.location.search);
}

export function getParam(name, def, min, max) {
  const params = getSearchParams();
  if (!params || !params.has(name)) return def;
  const raw = parseFloat(params.get(name));
  if (Number.isNaN(raw)) return def;
  let val = raw;
  if (typeof min === 'number') val = Math.max(min, val);
  if (typeof max === 'number') val = Math.min(max, val);
  return val;
}

export function getFlag(name) {
  const params = getSearchParams();
  if (!params || !params.has(name)) return false;
  const val = params.get(name);
  return val === '1' || val === 'true';
}

export function getStr(name, def, allowedArray) {
  const params = getSearchParams();
  if (!params || !params.has(name)) return def;
  const val = params.get(name);
  if (Array.isArray(allowedArray) && !allowedArray.includes(val)) {
    return def;
  }
  return val;
}
