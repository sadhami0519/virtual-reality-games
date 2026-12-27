// src/core/modeLogic.js

export const ALWAYS_ALLOWED = ['game', 'pid', 'align', 'flipx', 'flipy', 'mirror', 'swap', 'vol', 'test'];

export function filterSearch(search, testMode) {
  if (testMode) return search || '';
  if (!search) return '';
  const raw = search.startsWith('?') ? search.slice(1) : search;
  if (!raw) return '';
  const parts = raw.split('&').filter(Boolean);
  const kept = [];
  for (const part of parts) {
    const eqIdx = part.indexOf('=');
    const rawKey = eqIdx === -1 ? part : part.slice(0, eqIdx);
    let key = rawKey;
    try {
      key = decodeURIComponent(rawKey);
    } catch (e) {}
    if (ALWAYS_ALLOWED.includes(key)) {
      kept.push(part);
    }
  }
  return kept.length > 0 ? `?${kept.join('&')}` : '';
}
