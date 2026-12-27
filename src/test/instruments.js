// src/test/instruments.js
import {
  blankness,
  meanLuma,
  halfDifference,
  classifyFrame,
  auditElements,
} from './analysis.js';
import { getLifecycleState } from '../core/lifecycle.js';
import { getViewSize } from '../core/renderer.js';

export function sampleStereoPixels(renderer) {
  if (!renderer || typeof renderer.getContext !== 'function') return null;
  const gl = renderer.getContext();
  if (!gl) return null;

  const { width: W, height: H } = getViewSize();
  const pr = renderer.getPixelRatio();
  const halfW = W / 2;
  const cols = 24;
  const rows = 14;
  const pixelBuf = new Uint8Array(4);

  function sampleHalf(xStartCss) {
    const pts = [];
    const padX = halfW * 0.05;
    const padY = H * 0.05;
    const spanX = halfW - padX * 2;
    const spanY = H - padY * 2;

    for (let r = 0; r < rows; r++) {
      const cssY = padY + ((r + 0.5) / rows) * spanY;
      // WebGL y starts at the bottom
      const glY = Math.max(0, Math.min(Math.floor(H * pr) - 1, Math.floor((H - cssY) * pr)));
      for (let c = 0; c < cols; c++) {
        const cssX = xStartCss + padX + ((c + 0.5) / cols) * spanX;
        const glX = Math.max(0, Math.min(Math.floor(W * pr) - 1, Math.floor(cssX * pr)));
        gl.readPixels(glX, glY, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixelBuf);
        pts.push([pixelBuf[0], pixelBuf[1], pixelBuf[2]]);
      }
    }
    return pts;
  }

  const left = sampleHalf(0);
  const right = sampleHalf(halfW);
  const all = left.concat(right);
  const blank = blankness(all);
  const luma = meanLuma(all);
  const diff = halfDifference(left, right);
  const verdict = classifyFrame({ blank, luma, diff });

  return { left: left.length, right: right.length, blank, luma, diff, verdict };
}

export function sumListeners(byTarget = {}) {
  const allowed = new Set(['window', 'document', 'body', 'documentElement']);
  const listeners = {};
  for (const [targetName, targetMap] of Object.entries(byTarget)) {
    if (!allowed.has(targetName) || !targetMap) continue;
    for (const [type, count] of Object.entries(targetMap)) {
      listeners[type] = (listeners[type] || 0) + count;
    }
  }
  return listeners;
}

export function initInstruments() {
  if (typeof window === 'undefined') return;
  if (window.__bqInst) return;

  let captureOn = false;
  let capturedDownloads = [];
  let origAnchorClick = null;
  let origCreateObjectURL = null;
  const blobMeta = new Map();

  window.__bqInst = {
    sampleFrame() {
      return new Promise((resolve) => {
        window.__bqFrameRequest = resolve;
      });
    },

    census() {
      const renderer = window.__bqRenderer || null;
      const scene = window.__bqScene || null;
      let visibleMeshes = 0;
      if (scene && typeof scene.traverse === 'function') {
        scene.traverse((obj) => {
          if (obj.isMesh && obj.visible) visibleMeshes += 1;
        });
      }
      const app = document.getElementById('app');
      const screens = app
        ? Array.from(app.children).map((el) => ({
            id: el.id || el.tagName.toLowerCase(),
            display: el.style.display || getComputedStyle(el).display,
            zIndex: el.style.zIndex || getComputedStyle(el).zIndex,
          }))
        : [];
      return {
        canvasCount: document.querySelectorAll('canvas').length,
        sceneChildren: scene ? scene.children.length : 0,
        visibleMeshes,
        calls: renderer ? renderer.info.render.calls : 0,
        triangles: renderer ? renderer.info.render.triangles : 0,
        screens,
        lifecycle: getLifecycleState(),
      };
    },

    counters() {
      const listeners = sumListeners(window.__bqListeners || {});
      return {
        listeners,
        intervals: window.__bqIntervals ? window.__bqIntervals.size : 0,
        errors: Array.isArray(window.__bqErrors) ? window.__bqErrors.length : 0,
        frames: window.__bqFrames || 0,
        updates: window.__bqRenderStats ? window.__bqRenderStats.updates : 0,
      };
    },

    loopRatio() {
      return new Promise((resolve) => {
        const startFrames = window.__bqFrames || 0;
        let rafTicks = 0;
        let done = false;
        function tick() {
          if (done) return;
          rafTicks += 1;
          requestAnimationFrame(tick);
        }
        requestAnimationFrame(tick);
        setTimeout(() => {
          done = true;
          const deltaFrames = (window.__bqFrames || 0) - startFrames;
          resolve(deltaFrames > 0 ? Number((rafTicks / deltaFrames).toFixed(2)) : 0);
        }, 2000);
      });
    },

    auditDom() {
      const vv = window.visualViewport;
      const viewport = {
        w: vv && vv.width ? vv.width : window.innerWidth,
        h: vv && vv.height ? vv.height : window.innerHeight,
      };
      const interactiveTags = new Set(['BUTTON', 'INPUT', 'SELECT', 'A']);
      const list = [];
      const all = document.body ? document.body.querySelectorAll('*') : [];
      for (const el of all) {
        if (el.id === 'bqTestPanel' || el.id === 'debugOverlay' || el.id === 'errorOverlay' || el.id === 'bqDisplayCheck') {
          continue;
        }
        const style = getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') continue;
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) continue;

        const isInteractive = interactiveTags.has(el.tagName);
        let directText = '';
        for (const node of el.childNodes) {
          if (node.nodeType === 3) directText += node.textContent;
        }
        directText = directText.trim();
        if (!isInteractive && !directText) continue;

        let inScrollable = false;
        let p = el.parentElement;
        while (p && p !== document.body && p !== document.documentElement) {
          const oy = getComputedStyle(p).overflowY;
          if (oy === 'auto' || oy === 'scroll') {
            inScrollable = true;
            break;
          }
          p = p.parentElement;
        }

        list.push({
          tag: el.tagName.toLowerCase(),
          id: el.id || '',
          text: (directText || el.textContent || '').trim().slice(0, 40),
          w: rect.width,
          h: rect.height,
          fontPx: parseFloat(style.fontSize) || 0,
          right: rect.right,
          bottom: rect.bottom,
          inScrollable,
        });
      }
      return auditElements(list, viewport);
    },

    captureDownloads(on) {
      if (on && !captureOn) {
        captureOn = true;
        capturedDownloads = [];
        origCreateObjectURL = URL.createObjectURL;
        origAnchorClick = HTMLAnchorElement.prototype.click;

        URL.createObjectURL = function wrappedCreateObjectURL(blob) {
          const url = origCreateObjectURL.call(URL, blob);
          if (blob && typeof blob.text === 'function') {
            blob.text().then((txt) => {
              blobMeta.set(url, { size: blob.size, type: blob.type, firstChars: txt.slice(0, 80), fullText: txt });
            }).catch(() => {});
          } else {
            blobMeta.set(url, { size: blob?.size || 0, type: blob?.type || '', firstChars: '', fullText: '' });
          }
          return url;
        };

        HTMLAnchorElement.prototype.click = function wrappedAnchorClick() {
          if (this.download) {
            const meta = blobMeta.get(this.href) || { size: 0, type: '', firstChars: '', fullText: '' };
            capturedDownloads.push({
              name: this.download,
              size: meta.size,
              type: meta.type,
              firstChars: meta.firstChars,
              fullText: meta.fullText,
            });
            return;
          }
          return origAnchorClick.call(this);
        };
      } else if (!on && captureOn) {
        captureOn = false;
        if (origCreateObjectURL) URL.createObjectURL = origCreateObjectURL;
        if (origAnchorClick) HTMLAnchorElement.prototype.click = origAnchorClick;
        blobMeta.clear();
      }
    },

    getDownloads() {
      return capturedDownloads.slice();
    },
  };
}
