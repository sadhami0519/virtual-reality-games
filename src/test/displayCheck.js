// src/test/displayCheck.js
import { getViewSize } from '../core/renderer.js';

export function initDisplayCheck(renderer) {
  if (typeof document === 'undefined' || document.getElementById('bqDisplayCheck')) return;

  // Ensure alignment pattern is active
  if (new URLSearchParams(window.location.search).get('align') !== '1') {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
  }

  const panel = document.createElement('div');
  panel.id = 'bqDisplayCheck';
  panel.style.cssText = 'position:fixed;top:8px;left:8px;z-index:3000;background:rgba(15,23,30,0.86);color:#F4F1EA;font:14px/1.35 monospace;padding:10px 12px;border:1px solid #3FB8AF;border-radius:6px;max-width:440px;white-space:pre-wrap;';

  const pre = document.createElement('div');
  const copyBtn = document.createElement('button');
  copyBtn.textContent = 'Copy report';
  copyBtn.style.cssText = 'margin-top:8px;font-size:14px;padding:6px 12px;cursor:pointer;background:#3FB8AF;color:#1F2A33;border:none;border-radius:6px;font-weight:bold;';

  panel.append(pre, copyBtn);
  document.body.appendChild(panel);

  const frameTimes = [];
  let lastFrameMs = performance.now();
  function countFps() {
    const now = performance.now();
    frameTimes.push(now);
    while (frameTimes.length > 0 && now - frameTimes[0] > 5000) {
      frameTimes.shift();
    }
    lastFrameMs = now;
    requestAnimationFrame(countFps);
  }
  requestAnimationFrame(countFps);

  function getGlInfo() {
    if (!renderer || typeof renderer.getContext !== 'function') return { glRenderer: 'unknown', maxTex: 'unknown' };
    const gl = renderer.getContext();
    if (!gl) return { glRenderer: 'unknown', maxTex: 'unknown' };
    let glRenderer = gl.getParameter(gl.RENDERER);
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (dbg) {
      glRenderer = gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || glRenderer;
    }
    const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    return { glRenderer, maxTex };
  }

  const { glRenderer, maxTex } = getGlInfo();

  function buildReportText() {
    const { width: W, height: H } = getViewSize();
    const halfW = W / 2;
    const vv = window.visualViewport;
    const vvStr = vv ? `${Math.round(vv.width)}x${Math.round(vv.height)}` : 'n/a';
    const orientType = window.screen?.orientation?.type || 'n/a';
    const fsActive = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
    const avgFps = frameTimes.length > 1
      ? Math.round(((frameTimes.length - 1) * 1000) / Math.max(1, lastFrameMs - frameTimes[0]))
      : 0;

    return [
      `inner: ${window.innerWidth}x${window.innerHeight}`,
      `visualViewport: ${vvStr}`,
      `dpr: ${window.devicePixelRatio} | rendererPR: ${renderer ? renderer.getPixelRatio() : 'n/a'}`,
      `screen: ${window.screen.width}x${window.screen.height} | orient: ${orientType}`,
      `fullscreen: ${fsActive}`,
      `viewports: L[0,0,${halfW},${H}] R[${halfW},0,${halfW},${H}]`,
      `GL: ${glRenderer} (maxTex=${maxTex})`,
      `FPS (5s avg): ${avgFps}`,
      `UA: ${navigator.userAgent}`,
    ].join('\n');
  }

  function updatePanel() {
    pre.textContent = buildReportText();
  }
  updatePanel();
  setInterval(updatePanel, 500);

  copyBtn.addEventListener('click', () => {
    const text = buildReportText();
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    console.log('[displayCheck]\n' + text);
  });
}
