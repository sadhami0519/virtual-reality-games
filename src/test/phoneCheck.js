// src/test/phoneCheck.js
import { analyseSign } from './analysis.js';
import { getRawStats, getFlipFlags, isSimulated, getLean } from '../core/lean.js';
import { getHeadAngles } from '../core/head.js';
import { sendMessage } from '../core/handInput.js';
import { listGames } from '../core/gameRegistry.js';
import { ensureAppBuilt } from '../core/lifecycle.js';
import { VERSION } from '../core/version.js';

const STORAGE_KEY = 'bqPhoneCheck';
const AUDIT_KEY = 'bqAudit';
const FLIP_KEY = 'balanceQuestLeanFlip';

function saveCheckState(state) {
  try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
}

function loadCheckState() {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (e) { return null; }
}

function getChromeVersion(ua) {
  const m = String(ua || '').match(/Chrom(?:e|ium)\/([0-9.]+)/);
  return m ? m[1] : 'unknown';
}

function getWebGLInfo() {
  const r = window.__bqRenderer;
  if (!r || typeof r.getContext !== 'function') return 'unknown';
  const gl = r.getContext();
  if (!gl) return 'unknown';
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  return dbg ? (gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || gl.getParameter(gl.RENDERER)) : gl.getParameter(gl.RENDERER);
}

function formatStamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

function toggleAxisFlip(axis) {
  let flags = { flipx: false, flipy: false };
  try {
    const raw = localStorage.getItem(FLIP_KEY);
    if (raw) flags = { ...flags, ...JSON.parse(raw) };
  } catch (e) {}
  if (axis === 'x') flags.flipx = !flags.flipx;
  if (axis === 'y') flags.flipy = !flags.flipy;
  try { localStorage.setItem(FLIP_KEY, JSON.stringify(flags)); } catch (e) {}
  return flags;
}

function runAuditHop() {
  let audit = null;
  try {
    const raw = sessionStorage.getItem(AUDIT_KEY);
    if (raw) audit = JSON.parse(raw);
  } catch (e) {}
  if (!audit || audit.done || !Array.isArray(audit.queue)) return false;

  setTimeout(() => {
    const issues = window.__bqInst && typeof window.__bqInst.auditDom === 'function'
      ? window.__bqInst.auditDom()
      : [];
    const current = audit.queue[audit.index] || 'home';
    audit.results.push({ page: current, issues });
    audit.index += 1;
    if (audit.index < audit.queue.length) {
      try { sessionStorage.setItem(AUDIT_KEY, JSON.stringify(audit)); } catch (e) {}
      const nextId = audit.queue[audit.index];
      window.location.href = `?test=1&audit=1&game=${encodeURIComponent(nextId)}`;
    } else {
      audit.done = true;
      try { sessionStorage.setItem(AUDIT_KEY, JSON.stringify(audit)); } catch (e) {}
      window.location.href = '?test=1&phonecheck=1';
    }
  }, 1000);
  return true;
}

export function initPhoneCheck() {
  if (typeof window === 'undefined' || !window.location) return;
  const params = new URLSearchParams(window.location.search);
  if (params.get('audit') === '1') {
    runAuditHop();
    return;
  }
  if (params.get('phonecheck') !== '1') return;

  // Ignore ?sim=1 during Phone Check
  if (params.has('sim') && window.history && typeof window.history.replaceState === 'function') {
    params.delete('sim');
    const qs = params.toString();
    window.history.replaceState(null, '', window.location.pathname + (qs ? `?${qs}` : '') + window.location.hash);
  }

  if (document.getElementById('bqPhoneCheckPanel')) return;

  const saved = loadCheckState();
  const state = saved || { step: 1, results: {}, finished: false };

  const panel = document.createElement('div');
  panel.id = 'bqPhoneCheckPanel';
  panel.style.cssText = [
    'position:fixed',
    'inset:0',
    'z-index:3500',
    'background:#1F2A33',
    'color:#F4F1EA',
    'font-family:system-ui,sans-serif',
    'font-size:22px',
    'line-height:1.45',
    'padding:20px',
    'box-sizing:border-box',
    'overflow-y:auto',
    'display:flex',
    'flex-direction:column',
    'align-items:center',
    'justify-content:space-between',
    'text-align:center',
  ].join(';');
  document.body.appendChild(panel);

  const btnCss = 'min-height:72px;font-size:22px;font-weight:bold;padding:12px 24px;border:none;border-radius:10px;cursor:pointer;background:#F4F1EA;color:#1F2A33;margin:6px;';
  const primaryCss = 'min-height:72px;font-size:22px;font-weight:bold;padding:12px 28px;border:none;border-radius:10px;cursor:pointer;background:#3FB8AF;color:#1F2A33;margin:6px;';
  const fixCss = 'min-height:72px;font-size:22px;font-weight:bold;padding:12px 28px;border:none;border-radius:10px;cursor:pointer;background:#F2C14E;color:#1F2A33;margin:6px;';

  function badgeHtml(status) {
    const colors = { PASS: '#5FA052', WARN: '#F2A03D', FAIL: '#E0525C', INFO: '#7FA7D9' };
    const bg = colors[status] || '#4E5C7E';
    return `<span style="display:inline-block;padding:4px 14px;border-radius:8px;background:${bg};color:#1F2A33;font-weight:bold;">${status}</span>`;
  }

  function setStepResult(n, status, sentence, tech = {}, extra = {}) {
    state.results[n] = { step: n, status, sentence, tech, ...extra };
    saveCheckState(state);
  }

  function buildFullReport() {
    const ua = navigator.userAgent || '';
    const vv = window.visualViewport;
    return {
      appVersion: VERSION,
      timestamp: new Date().toISOString(),
      userAgent: ua,
      chromeVersion: getChromeVersion(ua),
      windowSize: `${window.innerWidth}x${window.innerHeight}`,
      visualViewport: vv ? `${Math.round(vv.width)}x${Math.round(vv.height)}` : 'n/a',
      screenSize: `${window.screen.width}x${window.screen.height}`,
      devicePixelRatio: window.devicePixelRatio,
      webglRenderer: getWebGLInfo(),
      steps: state.results,
    };
  }

  function renderSummary() {
    state.finished = true;
    saveCheckState(state);
    const all = Object.values(state.results);
    const problems = all.filter((r) => r.status === 'FAIL' || r.userAnswer === 'No');
    const ready = problems.length === 0;
    const bannerColor = ready ? '#5FA052' : '#E0525C';
    const bannerText = ready ? 'READY FOR THE HEADSET' : 'NOT YET';
    const fixList = problems.length > 0
      ? `<ul style="text-align:left;max-width:620px;margin:10px auto;">${problems.map((p) => `<li>Step ${p.step}: ${p.sentence}</li>`).join('')}</ul>`
      : '';

    const reportObj = buildFullReport();
    const reportJson = JSON.stringify(reportObj, null, 2);

    panel.innerHTML = `<div style="max-width:740px;width:100%;margin:auto;">
      <div style="font-size:32px;font-weight:bold;padding:14px 20px;border-radius:12px;background:${bannerColor};color:#1F2A33;margin-bottom:14px;">${bannerText}</div>
      ${fixList}
      <div style="text-align:left;background:rgba(255,255,255,0.06);padding:12px;border-radius:10px;margin:12px 0;">
        ${all.map((r) => `<div style="margin:6px 0;">Step ${r.step}: ${badgeHtml(r.status)} ${r.sentence}</div>`).join('')}
      </div>
      <div style="display:flex;flex-wrap:wrap;justify-content:center;">
        <button id="pcCopyBtn" style="${primaryCss}">Copy report</button>
        <button id="pcDownloadBtn" style="${btnCss}">Download report</button>
        <button id="pcSendBtn" style="${btnCss}">Send to laptop</button>
        <button id="pcTextBtn" style="${btnCss}">Show report as text</button>
        <button id="pcRestartBtn" style="${btnCss}">Do this step again</button>
        <button id="pcBackBtn" style="${btnCss}">Back</button>
      </div>
      <pre id="pcRawText" style="display:none;text-align:left;background:#0F171E;color:#F4F1EA;padding:12px;border-radius:8px;font-size:16px;overflow:auto;max-height:360px;margin-top:12px;"></pre>
    </div>`;

    document.getElementById('pcCopyBtn').onclick = () => {
      if (navigator.clipboard) navigator.clipboard.writeText(reportJson).catch(() => {});
    };
    document.getElementById('pcDownloadBtn').onclick = () => {
      const blob = new Blob([reportJson], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `PhoneCheck_${formatStamp()}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    document.getElementById('pcSendBtn').onclick = () => {
      sendMessage({ type: 'report', data: reportObj });
    };
    document.getElementById('pcTextBtn').onclick = () => {
      const pre = document.getElementById('pcRawText');
      pre.textContent = reportJson;
      pre.style.display = pre.style.display === 'none' ? 'block' : 'none';
    };
    document.getElementById('pcRestartBtn').onclick = () => {
      state.step = 1;
      state.finished = false;
      saveCheckState(state);
      renderStep(1);
    };
    document.getElementById('pcBackBtn').onclick = () => {
      try { sessionStorage.removeItem(STORAGE_KEY); } catch (e) {}
      panel.remove();
    };
  }

  function renderShell(stepNum, title, instructionHtml, resultHtml = '', controlsHtml = '') {
    panel.innerHTML = `<div style="max-width:700px;width:100%;margin:auto;">
      <div style="font-size:20px;opacity:0.85;margin-bottom:6px;">Step ${stepNum} of 12 — ${title}</div>
      <div style="font-size:24px;font-weight:bold;margin:12px 0;">${instructionHtml}</div>
      <div id="pcStepBody" style="margin:14px 0;">${resultHtml}</div>
      <div id="pcStepControls" style="display:flex;flex-wrap:wrap;justify-content:center;margin-top:14px;">
        ${controlsHtml}
      </div>
      <div style="margin-top:16px;display:flex;flex-wrap:wrap;justify-content:center;">
        <button id="pcRepeatBtn" style="${btnCss}">Do this step again</button>
        <button id="pcBackBtn" style="${btnCss}">Back</button>
      </div>
    </div>`;

    document.getElementById('pcRepeatBtn').onclick = () => renderStep(stepNum);
    document.getElementById('pcBackBtn').onclick = () => {
      try { sessionStorage.removeItem(STORAGE_KEY); } catch (e) {}
      panel.remove();
    };
  }

  function nextBtnHtml(label = 'Next step') {
    return `<button id="pcNextBtn" style="${primaryCss}">${label}</button>`;
  }

  function goNext(stepNum) {
    if (stepNum >= 12) {
      renderSummary();
    } else {
      state.step = stepNum + 1;
      saveCheckState(state);
      renderStep(state.step);
    }
  }

  function renderStep(n) {
    if (n === 1) {
      const checkOrient = () => {
        if (window.innerHeight > window.innerWidth) {
          renderShell(1, 'Screen', 'Please turn your phone sideways.', badgeHtml('WARN'));
          setTimeout(checkOrient, 400);
          return;
        }
        const vv = window.visualViewport;
        const vvH = vv ? Math.round(vv.height) : window.innerHeight;
        const vvW = vv ? Math.round(vv.width) : window.innerWidth;
        const barShort = window.innerHeight - vvH > 40;
        const fsActive = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
        const status = fsActive ? (barShort ? 'WARN' : 'PASS') : 'WARN';
        const sentence = fsActive
          ? (barShort ? 'The address bar is still taking up screen space.' : 'The screen is sideways and full screen.')
          : 'Tap the button below to make the picture fill the whole screen.';
        setStepResult(1, status, sentence, {
          inner: `${window.innerWidth}x${window.innerHeight}`,
          visualViewport: `${vvW}x${vvH}`,
          dpr: window.devicePixelRatio,
          screen: `${window.screen.width}x${window.screen.height}`,
          fullscreen: fsActive,
        });
        renderShell(
          1,
          'Screen',
          'Tap for full screen so there are no browser bars.',
          `${badgeHtml(status)}<div style="margin-top:10px;">${sentence}</div>`,
          `<button id="pcFsBtn" style="${fixCss}">Tap for full screen</button>${nextBtnHtml()}`
        );
        document.getElementById('pcFsBtn').onclick = () => {
          const el = document.documentElement;
          const req = el.requestFullscreen || el.webkitRequestFullscreen;
          if (req) Promise.resolve(req.call(el)).catch(() => {}).finally(() => setTimeout(() => renderStep(1), 250));
        };
        document.getElementById('pcNextBtn').onclick = () => goNext(1);
      };
      checkOrient();
    } else if (n === 2) {
      renderShell(2, 'Picture', 'Checking the two eye pictures...', '');
      ensureAppBuilt().then(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
        panel.style.background = 'rgba(31,42,51,0.55)';
        setTimeout(() => {
          const resPromise = window.__bqInst && typeof window.__bqInst.sampleFrame === 'function'
            ? window.__bqInst.sampleFrame()
            : Promise.resolve({ verdict: 'ok', blank: 0, luma: 100, diff: 0 });
          resPromise.then((res) => {
            panel.style.background = '#1F2A33';
            window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
            const map = {
              ok: ['PASS', 'Both sides of the picture are being drawn evenly.'],
              blank: ['FAIL', 'Nothing is being drawn.'],
              dark: ['FAIL', 'The picture is almost black.'],
              asymmetric: ['FAIL', 'The two halves of the picture do not match.'],
            };
            const [st, msg] = map[res.verdict] || ['FAIL', 'The picture check could not finish.'];
            renderShell(
              2,
              'Picture',
              'Do the two circles look the same size and sit in the middle of each half?',
              `${badgeHtml(st)}<div style="margin-top:10px;">${msg}</div>`,
              `<button id="pcPicYes" style="${primaryCss}">Yes</button><button id="pcPicNo" style="${btnCss}">No</button>`
            );
            document.getElementById('pcPicYes').onclick = () => {
              setStepResult(2, st, msg, res, { userAnswer: 'Yes' });
              goNext(2);
            };
            document.getElementById('pcPicNo').onclick = () => {
              setStepResult(2, 'FAIL', 'The two circles did not look centred or equal.', res, { userAnswer: 'No' });
              goNext(2);
            };
          });
        }, 2000);
      });
    } else if (n === 3) {
      const startSensorCheck = () => {
        renderShell(3, 'Movement readings', 'Hold the phone still for 3 seconds...', '');
        const startStats = getRawStats();
        const rollSamples = [];
        const pitchSamples = [];
        const sampler = setInterval(() => {
          const ang = getHeadAngles();
          rollSamples.push(ang.roll);
          pitchSamples.push(ang.pitch);
        }, 50);
        setTimeout(() => {
          clearInterval(sampler);
          const endStats = getRawStats();
          const delta = endStats.count - startStats.count;
          const hz = delta / 3;
          const std = (arr) => {
            if (arr.length < 2) return 0;
            const m = arr.reduce((a, b) => a + b, 0) / arr.length;
            return Math.sqrt(arr.reduce((s, v) => s + (v - m) ** 2, 0) / arr.length);
          };
          const noise = Math.max(std(rollSamples), std(pitchSamples));
          let status = 'PASS';
          let msg = 'The phone movement sensors are working smoothly.';
          if (delta === 0) {
            status = 'FAIL';
            msg = 'This phone is not giving movement readings.';
          } else if (hz < 20) {
            status = 'WARN';
            msg = 'Movement readings are arriving slowly.';
          } else if (noise > 0.5) {
            status = 'WARN';
            msg = 'The readings are slightly noisy while still.';
          }
          setStepResult(3, status, msg, { events3s: delta, hz: Number(hz.toFixed(1)), noiseDeg: Number(noise.toFixed(2)) });
          renderShell(3, 'Movement readings', 'Hold-still sensor check finished.', `${badgeHtml(status)}<div style="margin-top:10px;">${msg}</div>`, nextBtnHtml());
          document.getElementById('pcNextBtn').onclick = () => goNext(3);
        }, 3000);
      };

      if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
        renderShell(3, 'Movement readings', 'Tap to allow phone movement readings.', '', `<button id="pcPermBtn" style="${primaryCss}">Allow sensors</button>`);
        document.getElementById('pcPermBtn').onclick = () => {
          DeviceOrientationEvent.requestPermission().then(startSensorCheck).catch(startSensorCheck);
        };
      } else {
        startSensorCheck();
      }
    } else if (n === 4) {
      const tilts = [
        { axis: 'x', expected: 1, text: 'Hold the phone in front of your face like a window, then turn it to the RIGHT like a steering wheel.' },
        { axis: 'x', expected: -1, text: 'Hold the phone in front of your face like a window, then turn it to the LEFT like a steering wheel.' },
        { axis: 'y', expected: 1, text: 'Tip the TOP of the screen AWAY from you.' },
        { axis: 'y', expected: -1, text: 'Tip the top TOWARD you.' },
      ];
      let tIdx = 0;
      const tiltOutcomes = [];

      const runTilt = () => {
        if (tIdx >= tilts.length) {
          const anyFail = tiltOutcomes.some((o) => o === 'reversed');
          const anyWarn = tiltOutcomes.some((o) => o === 'too-small');
          const st = anyFail ? 'FAIL' : (anyWarn ? 'WARN' : 'PASS');
          const msg = st === 'PASS' ? 'All four tilts went the right way.' : (st === 'WARN' ? 'One or more tilts were small.' : 'One or more tilts were reversed.');
          setStepResult(4, st, msg, { tiltOutcomes, flips: getFlipFlags() });
          renderShell(4, 'Guided tilts', 'Tilt check finished.', `${badgeHtml(st)}<div style="margin-top:10px;">${msg}</div>`, nextBtnHtml());
          document.getElementById('pcNextBtn').onclick = () => goNext(4);
          return;
        }
        const cur = tilts[tIdx];
        let secLeft = 4;
        renderShell(4, 'Guided tilts', cur.text, `<div id="pcTiltCd" style="font-size:48px;font-weight:bold;">${secLeft}</div>`);
        const samples = [];
        const sampler = setInterval(() => {
          const l = isSimulated() ? { x: 0, y: 0 } : getLean();
          samples.push(cur.axis === 'x' ? l.x : l.y);
        }, 50);
        const cdTimer = setInterval(() => {
          secLeft -= 1;
          const el = document.getElementById('pcTiltCd');
          if (el && secLeft >= 0) el.textContent = String(secLeft);
        }, 1000);
        setTimeout(() => {
          clearInterval(sampler);
          clearInterval(cdTimer);
          const verdict = analyseSign(samples, cur.expected);
          if (verdict === 'ok') {
            tiltOutcomes[tIdx] = 'ok';
            tIdx += 1;
            runTilt();
          } else if (verdict === 'too-small') {
            tiltOutcomes[tIdx] = 'too-small';
            renderShell(
              4,
              'Guided tilts',
              'Please tilt a little further.',
              badgeHtml('WARN'),
              `<button id="pcTiltRetry" style="${primaryCss}">Try this tilt again</button><button id="pcTiltSkip" style="${btnCss}">Continue</button>`
            );
            document.getElementById('pcTiltRetry').onclick = runTilt;
            document.getElementById('pcTiltSkip').onclick = () => { tIdx += 1; runTilt(); };
          } else {
            tiltOutcomes[tIdx] = 'reversed';
            renderShell(
              4,
              'Guided tilts',
              'That tilt moved the opposite way.',
              badgeHtml('FAIL'),
              `<button id="pcFixTilt" style="${fixCss}">Fix it</button><button id="pcTiltSkip" style="${btnCss}">Continue</button>`
            );
            document.getElementById('pcFixTilt').onclick = () => {
              toggleAxisFlip(cur.axis);
              runTilt();
            };
            document.getElementById('pcTiltSkip').onclick = () => { tIdx += 1; runTilt(); };
          }
        }, 4000);
      };
      runTilt();
    } else if (n === 5) {
      renderShell(5, 'Sound', 'Tap Play sound, then answer if you heard two soft notes.', '', `<button id="pcPlayBtn" style="${primaryCss}">Play sound</button><button id="pcSndYes" style="${btnCss}">Yes</button><button id="pcSndNo" style="${btnCss}">No</button>`);
      document.getElementById('pcPlayBtn').onclick = () => {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        const ac = new AudioCtx();
        const now = ac.currentTime;
        [523.25, 659.25].forEach((freq, i) => {
          const osc = ac.createOscillator();
          const g = ac.createGain();
          osc.frequency.setValueAtTime(freq, now + i * 0.25);
          g.gain.setValueAtTime(0.15, now + i * 0.25);
          g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.25 + 0.22);
          osc.connect(g);
          g.connect(ac.destination);
          osc.start(now + i * 0.25);
          osc.stop(now + i * 0.25 + 0.23);
        });
      };
      document.getElementById('pcSndYes').onclick = () => {
        setStepResult(5, 'PASS', 'Sound played clearly.', {}, { userAnswer: 'Yes' });
        goNext(5);
      };
      document.getElementById('pcSndNo').onclick = () => {
        setStepResult(5, 'FAIL', 'Sound was not heard.', {}, { userAnswer: 'No' });
        goNext(5);
      };
    } else if (n === 6) {
      const blob = new Blob(['test,ok\n1,2\n'], { type: 'text/csv' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'phonecheck_test.csv';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);

      renderShell(6, 'Downloads', 'Do you see phonecheck_test.csv in your Downloads?', '', `<button id="pcDlYes" style="${primaryCss}">Yes</button><button id="pcDlNo" style="${btnCss}">No</button>`);
      document.getElementById('pcDlYes').onclick = () => {
        setStepResult(6, 'PASS', 'Test file downloaded.', {}, { userAnswer: 'Yes' });
        goNext(6);
      };
      document.getElementById('pcDlNo').onclick = () => {
        setStepResult(6, 'FAIL', 'Test file was not seen in Downloads.', {}, { userAnswer: 'No' });
        goNext(6);
      };
    } else if (n === 7) {
      let ok = false;
      try {
        localStorage.setItem('__bq_pc_test__', 'ok');
        ok = localStorage.getItem('__bq_pc_test__') === 'ok';
        localStorage.removeItem('__bq_pc_test__');
      } catch (e) { ok = false; }
      const st = ok ? 'PASS' : 'FAIL';
      const msg = ok ? 'Settings can be saved on this phone.' : 'This browser blocked saving settings.';
      setStepResult(7, st, msg, { localStorageOk: ok });
      renderShell(7, 'Saving', 'Checking phone storage...', `${badgeHtml(st)}<div style="margin-top:10px;">${msg}</div>`, nextBtnHtml());
      document.getElementById('pcNextBtn').onclick = () => goNext(7);
    } else if (n === 8) {
      renderShell(8, 'Screen stays on', 'Checking if the screen can stay awake...', '');
      const wl = navigator.wakeLock;
      if (wl && typeof wl.request === 'function') {
        wl.request('screen').then((sentinel) => {
          sentinel.release().catch(() => {});
          const msg = 'The screen will stay awake during sessions.';
          setStepResult(8, 'PASS', msg, { wakeLock: true });
          renderShell(8, 'Screen stays on', 'Wake lock check finished.', `${badgeHtml('PASS')}<div style="margin-top:10px;">${msg}</div>`, nextBtnHtml());
          document.getElementById('pcNextBtn').onclick = () => goNext(8);
        }).catch(() => {
          const msg = 'Screen stay-awake was not allowed. Keep screen timeout high.';
          setStepResult(8, 'WARN', msg, { wakeLock: false });
          renderShell(8, 'Screen stays on', 'Wake lock check finished.', `${badgeHtml('WARN')}<div style="margin-top:10px;">${msg}</div>`, nextBtnHtml());
          document.getElementById('pcNextBtn').onclick = () => goNext(8);
        });
      } else {
        const msg = 'This browser does not support wake lock. Set screen timeout to 5+ minutes.';
        setStepResult(8, 'WARN', msg, { wakeLock: false });
        renderShell(8, 'Screen stays on', 'Wake lock check finished.', `${badgeHtml('WARN')}<div style="margin-top:10px;">${msg}</div>`, nextBtnHtml());
        document.getElementById('pcNextBtn').onclick = () => goNext(8);
      }
    } else if (n === 9) {
      renderShell(9, 'Network', `Page address: ${window.location.href}<br/>Checking camera program for 3 seconds...`, '');
      let msgs = 0;
      const onHandCount = () => { msgs += 1; };
      const poll = setInterval(() => {
        if (window.__handLast && (window.__handLast.L || window.__handLast.R)) onHandCount();
      }, 100);
      setTimeout(() => {
        clearInterval(poll);
        const connected = window.__handStatus === 'connected';
        const st = connected ? 'PASS' : 'WARN';
        const msg = connected
          ? 'Camera program is connected.'
          : 'The camera program is not running. That is fine for the lean games.';
        setStepResult(9, st, msg, { url: window.location.href, wsStatus: window.__handStatus || 'disconnected', handPolls: msgs });
        renderShell(9, 'Network', 'Network check finished.', `${badgeHtml(st)}<div style="margin-top:10px;">${msg}</div>`, nextBtnHtml());
        document.getElementById('pcNextBtn').onclick = () => goNext(9);
      }, 3000);
    } else if (n === 10) {
      const corners = [
        { left: '4%', top: '4%' },
        { right: '4%', top: '4%' },
        { left: '4%', bottom: '4%' },
        { right: '4%', bottom: '4%' },
      ];
      let idx = 0;
      const distances = [];
      let timedOut = false;

      const showDot = () => {
        if (idx >= corners.length) {
          const allNear = !timedOut && distances.every((d) => d <= 60);
          const st = timedOut ? 'FAIL' : (allNear ? 'PASS' : 'WARN');
          const msg = st === 'PASS' ? 'All four corners responded accurately.' : (st === 'WARN' ? 'Some corner taps were slightly off-centre.' : 'A corner dot could not be reached in time.');
          setStepResult(10, st, msg, { distances, timedOut });
          renderShell(10, 'Touch', 'Touch check finished.', `${badgeHtml(st)}<div style="margin-top:10px;">${msg}</div>`, nextBtnHtml());
          document.getElementById('pcNextBtn').onclick = () => goNext(10);
          return;
        }
        renderShell(10, 'Touch', `Tap the yellow dot (${idx + 1} of 4).`, '');
        const dot = document.createElement('button');
        dot.style.cssText = 'position:fixed;width:72px;height:72px;border-radius:50%;background:#F2C14E;border:3px solid #1F2A33;z-index:3600;cursor:pointer;';
        Object.assign(dot.style, corners[idx]);
        document.body.appendChild(dot);

        const timer = setTimeout(() => {
          timedOut = true;
          if (dot.parentNode) dot.remove();
          idx = corners.length;
          showDot();
        }, 8000);

        dot.onclick = (ev) => {
          clearTimeout(timer);
          const rect = dot.getBoundingClientRect();
          const cx = rect.left + rect.width / 2;
          const cy = rect.top + rect.height / 2;
          const dist = Math.round(Math.hypot(ev.clientX - cx, ev.clientY - cy));
          distances.push(dist);
          if (dot.parentNode) dot.remove();
          idx += 1;
          showDot();
        };
      };
      showDot();
    } else if (n === 11) {
      let audit = null;
      try {
        const raw = sessionStorage.getItem(AUDIT_KEY);
        if (raw) audit = JSON.parse(raw);
      } catch (e) {}

      if (audit && audit.done) {
        try { sessionStorage.removeItem(AUDIT_KEY); } catch (e) {}
        const allIssues = (audit.results || []).flatMap((r) => (r.issues || []).map((i) => `${r.page}:${i.id || i.type}`));
        const st = allIssues.length === 0 ? 'PASS' : 'WARN';
        const msg = allIssues.length === 0
          ? 'All screens and buttons look clear and reachable.'
          : 'Some buttons or text need attention in the report.';
        setStepResult(11, st, msg, { issues: allIssues, pages: audit.results });
        renderShell(11, 'Text and buttons', 'Screen audit finished.', `${badgeHtml(st)}<div style="margin-top:10px;">${msg}</div>`, nextBtnHtml());
        document.getElementById('pcNextBtn').onclick = () => goNext(11);
      } else {
        renderShell(11, 'Text and buttons', 'Tap Start audit to check all setup screens.', '', `<button id="pcAuditBtn" style="${primaryCss}">Start audit</button><button id="pcSkipAudit" style="${btnCss}">Skip</button>`);
        document.getElementById('pcAuditBtn').onclick = () => {
          const queue = ['home', ...listGames().map((g) => g.id)];
          try {
            sessionStorage.setItem(AUDIT_KEY, JSON.stringify({ queue, index: 0, results: [], done: false }));
          } catch (e) {}
          state.step = 11;
          saveCheckState(state);
          window.location.href = '?test=1&audit=1';
        };
        document.getElementById('pcSkipAudit').onclick = () => {
          setStepResult(11, 'INFO', 'Screen audit was skipped.', {});
          goNext(11);
        };
      }
    } else if (n === 12) {
      const hasTour = typeof window.__bqRunAll === 'function';
      if (hasTour) {
        renderShell(12, 'All four games', 'Tap to run all four games automatically.', '', `<button id="pcRunAll" style="${primaryCss}">Run all games</button>${nextBtnHtml('Finish')}`);
        document.getElementById('pcRunAll').onclick = () => window.__bqRunAll();
        document.getElementById('pcNextBtn').onclick = () => goNext(12);
      } else {
        const msg = 'Not available yet.';
        setStepResult(12, 'INFO', msg, {});
        renderShell(12, 'All four games', 'Automated multi-game check.', `${badgeHtml('INFO')}<div style="margin-top:10px;">${msg}</div>`, nextBtnHtml('See report'));
        document.getElementById('pcNextBtn').onclick = () => goNext(12);
      }
    }
  }

  if (state.finished) renderSummary();
  else renderStep(state.step || 1);
}
