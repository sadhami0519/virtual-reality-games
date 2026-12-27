// src/test/analysis.js
// Pure analysis helpers for test instruments (no window, no THREE).

export function blankness(px) {
  if (!Array.isArray(px) || px.length === 0) return 1;
  const counts = new Map();
  let maxCount = 0;
  for (let i = 0; i < px.length; i++) {
    const c = px[i];
    const key = ((c[0] >> 2) << 12) | ((c[1] >> 2) << 6) | (c[2] >> 2);
    const next = (counts.get(key) || 0) + 1;
    counts.set(key, next);
    if (next > maxCount) maxCount = next;
  }
  return maxCount / px.length;
}

export function meanLuma(px) {
  if (!Array.isArray(px) || px.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < px.length; i++) {
    const c = px[i];
    sum += 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  return sum / px.length;
}

export function halfDifference(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b)) return 0;
  const n = Math.min(a.length, b.length);
  if (n === 0) return 0;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const pa = a[i];
    const pb = b[i];
    const d = Math.abs(pa[0] - pb[0]) + Math.abs(pa[1] - pb[1]) + Math.abs(pa[2] - pb[2]);
    sum += d / (3 * 255);
  }
  return sum / n;
}

export function classifyFrame({ blank, luma, diff }) {
  if (blank >= 0.985) return 'blank';
  if (luma < 25) return 'dark';
  if (diff > 0.08) return 'asymmetric';
  return 'ok';
}

export function analyseSign(samples, expectedSign) {
  if (!Array.isArray(samples) || samples.length === 0) return 'too-small';
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    if (Math.abs(samples[i]) > Math.abs(peak)) {
      peak = samples[i];
    }
  }
  if (Math.abs(peak) < 0.25) return 'too-small';
  const exp = expectedSign >= 0 ? 1 : -1;
  const got = peak >= 0 ? 1 : -1;
  return got === exp ? 'ok' : 'reversed';
}

export function evaluateCycle(before, after) {
  const failures = [];
  if (after.canvasCount !== 1) {
    failures.push(`canvas count is ${after.canvasCount} (expected 1)`);
  }
  if (after.sceneChildren > before.sceneChildren) {
    failures.push(`scene children grew ${before.sceneChildren}->${after.sceneChildren}`);
  }
  const bListeners = (before && before.listeners) || {};
  const aListeners = (after && after.listeners) || {};
  for (const type of Object.keys(aListeners)) {
    const bCount = bListeners[type] || 0;
    const aCount = aListeners[type] || 0;
    if (aCount > bCount) {
      failures.push(`listeners grew: ${type} ${bCount}->${aCount}`);
    }
  }
  if (after.intervals > before.intervals) {
    failures.push(`intervals grew ${before.intervals}->${after.intervals}`);
  }
  const newErrs = (after.errors || 0) - (before.errors || 0);
  if (newErrs > 0) {
    failures.push(`new errors: ${newErrs}`);
  }
  return failures;
}

export function auditElements(list, viewport) {
  const issues = [];
  if (!Array.isArray(list) || !viewport) return issues;
  const interactiveTags = new Set(['button', 'input', 'select', 'a']);

  for (const item of list) {
    const tag = String(item.tag || '').toLowerCase();
    let type = null;
    if (!item.inScrollable && (item.right > viewport.w + 1 || item.bottom > viewport.h + 1)) {
      type = 'off-screen';
    } else if (interactiveTags.has(tag) && item.h < 56) {
      type = 'small-target';
    } else if (item.fontPx < 18) {
      type = 'small-text';
    }
    if (type) {
      issues.push({ type, id: item.id || '', text: item.text || '' });
    }
  }
  return issues;
}
