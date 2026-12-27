// src/test/runAll.js
import { listGames, getActiveGame } from '../core/gameRegistry.js';
import { ensureAppBuilt, enterGame, leaveToHome } from '../core/lifecycle.js';
import { handleHandMessage, sendMessage } from '../core/handInput.js';
import { fileBaseName } from '../core/fileNames.js';
import { evaluateCycle } from './analysis.js';
import { explain } from '../core/heal.js';

const RUNALL_KEY = 'bqRunAll';
const LAST_KEY = 'bqLastRunAll';

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function formatStamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

function createBanner() {
  let banner = document.getElementById('bqRunAllBanner');
  if (!banner) {
    banner = document.createElement('div');
    banner.id = 'bqRunAllBanner';
    banner.style.cssText = 'position:fixed;top:8px;right:8px;z-index:3400;background:rgba(15,23,30,0.92);color:#F4F1EA;font:bold 14px monospace;padding:8px 12px;border:2px solid #F2C14E;border-radius:8px;pointer-events:none;';
    document.body.appendChild(banner);
  }
  return banner;
}

function driveSimulatedInputs(active, tSec) {
  if (active && active.needsLean) {
    window.__bqSimLean = {
      x: 0.8 * Math.sin(tSec * 0.9),
      y: 0.8 * Math.sin(tSec * 1.8),
    };
  }
  if ((!active || active.needsHands !== false) && !window.__bqFault?.hands) {
    const moving = Math.floor(tSec / 2) % 2 === 0;
    const angle = moving ? tSec * 3.2 : 0;
    const lx = 0.5 + 0.25 * Math.cos(angle);
    const ly = 0.5 + 0.25 * Math.sin(angle);
    const rx = 0.5 + 0.25 * Math.cos(angle + Math.PI);
    const ry = 0.5 + 0.25 * Math.sin(angle + Math.PI);
    const now = Date.now();
    handleHandMessage({ type: 'hand', hand: 'L', x: lx, y: ly, pinch: false, t: now, source: 'mock' });
    handleHandMessage({ type: 'hand', hand: 'R', x: rx, y: ry, pinch: false, t: now, source: 'mock' });
  }
}

async function runForMs(active, durationMs) {
  const start = performance.now();
  const timer = setInterval(() => {
    driveSimulatedInputs(active, (performance.now() - start) / 1000);
  }, 33);
  await sleep(durationMs);
  clearInterval(timer);
  window.__bqSimLean = null;
}

async function startWithUi(gameId, durationSec = 25, countdownSec = 1) {
  const pickBtn = document.querySelector(`.pick-game-btn[data-game-id="${gameId}"]`);
  if (pickBtn) pickBtn.click();
  else await enterGame(gameId);

  await sleep(150);
  window.__sessionDuration = durationSec;
  window.__countdownLength = countdownSec;
  window.__participantId = 'TEST01';

  const startBtn = document.getElementById('startBtn');
  if (startBtn) startBtn.click();

  const waitStart = performance.now();
  while (performance.now() - waitStart < 5000) {
    const st = getActiveGame()?.getState?.();
    if (st && st.startTime && typeof window.__countdown !== 'number') break;
    await sleep(100);
  }
}

function showFinalTable(results) {
  const banner = document.getElementById('bqRunAllBanner');
  if (banner) banner.remove();

  const overlay = document.createElement('div');
  overlay.id = 'bqRunAllReport';
  overlay.style.cssText = 'position:fixed;inset:0;z-index:3600;background:#1F2A33;color:#F4F1EA;font-family:system-ui,sans-serif;padding:20px;box-sizing:border-box;overflow:auto;display:flex;flex-direction:column;align-items:center;gap:14px;';

  const colors = { PASS: '#5FA052', WARN: '#F2A03D', FAIL: '#E0525C', INFO: '#7FA7D9' };
  const rowsHtml = results.map((r) => {
    const hint = r.status === 'FAIL' ? explain(r.id) : '';
    return `<tr>
      <td style="padding:6px 10px;border:1px solid #4E5C7E;font-weight:bold;color:${colors[r.status] || '#F4F1EA'};">${r.status}</td>
      <td style="padding:6px 10px;border:1px solid #4E5C7E;font-family:monospace;">${r.id}</td>
      <td style="padding:6px 10px;border:1px solid #4E5C7E;">${r.message}</td>
      <td style="padding:6px 10px;border:1px solid #4E5C7E;font-size:14px;opacity:0.9;">${hint}</td>
    </tr>`;
  }).join('');

  overlay.innerHTML = `<h2 style="margin:0;">Run Everything Report</h2>
    <table style="border-collapse:collapse;font-size:15px;max-width:1000px;width:100%;">
      <thead>
        <tr style="background:#2F4858;">
          <th style="padding:6px 10px;border:1px solid #4E5C7E;">Status</th>
          <th style="padding:6px 10px;border:1px solid #4E5C7E;">Check ID</th>
          <th style="padding:6px 10px;border:1px solid #4E5C7E;">Message</th>
          <th style="padding:6px 10px;border:1px solid #4E5C7E;">Hint</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>
    <div style="display:flex;gap:12px;flex-wrap:wrap;justify-content:center;">
      <button id="raCopyBtn" style="min-height:64px;font-size:20px;padding:10px 22px;cursor:pointer;background:#3FB8AF;color:#1F2A33;border:none;border-radius:8px;font-weight:bold;">Copy table</button>
      <button id="raDlBtn" style="min-height:64px;font-size:20px;padding:10px 22px;cursor:pointer;background:#F4F1EA;color:#1F2A33;border:none;border-radius:8px;font-weight:bold;">Download report</button>
      <button id="raBackBtn" style="min-height:64px;font-size:20px;padding:10px 22px;cursor:pointer;background:#F4F1EA;color:#1F2A33;border:none;border-radius:8px;font-weight:bold;">Back</button>
    </div>`;
  document.body.appendChild(overlay);

  const reportObj = {
    timestamp: new Date().toISOString(),
    url: window.location.href,
    userAgent: navigator.userAgent,
    results,
  };
  try { localStorage.setItem(LAST_KEY, JSON.stringify(reportObj)); } catch (e) {}
  sendMessage({ type: 'report', data: reportObj });

  document.getElementById('raCopyBtn').onclick = () => {
    const tsv = ['Status\tID\tMessage\tHint', ...results.map((r) => `${r.status}\t${r.id}\t${r.message}\t${r.status === 'FAIL' ? explain(r.id) : ''}`)].join('\n');
    if (navigator.clipboard) navigator.clipboard.writeText(tsv).catch(() => {});
  };
  document.getElementById('raDlBtn').onclick = () => {
    const blob = new Blob([JSON.stringify(reportObj, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `RunAll_${formatStamp()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  document.getElementById('raBackBtn').onclick = () => {
    try { sessionStorage.removeItem(RUNALL_KEY); } catch (e) {}
    overlay.remove();
    leaveToHome('runAllBack');
  };
}

let running = false;

export async function runAllChecks() {
  if (running) return;
  running = true;
  await ensureAppBuilt();

  const banner = createBanner();
  const results = [];
  const add = (id, status, message) => {
    results.push({ id, status, message });
    try { sessionStorage.setItem(RUNALL_KEY, JSON.stringify({ active: true, results })); } catch (e) {}
  };
  const setProgress = (phase, game = '-', cycle = '-') => {
    banner.textContent = `RunAll | Phase ${phase} | Game: ${game} | Cycle: ${cycle}`;
  };

  const games = listGames();
  const inst = window.__bqInst;

  // Phase A: Screens
  setProgress('A (Screens)', 'home', '-');
  leaveToHome('runAllPhaseA');
  await sleep(300);
  const homeAudit = inst.auditDom();
  add('screen.audit.home', homeAudit.length ? 'WARN' : 'PASS', homeAudit.length ? `${homeAudit.length} DOM audit issues` : 'Home screen audit clean');

  for (const g of games) {
    setProgress('A (Screens)', g.id, '-');
    const pick = document.querySelector(`.pick-game-btn[data-game-id="${g.id}"]`);
    if (pick) pick.click();
    else await enterGame(g.id);
    await sleep(400);
    const setupAudit = inst.auditDom();
    add(`screen.audit.${g.id}`, setupAudit.length ? 'WARN' : 'PASS', setupAudit.length ? `${setupAudit.length} setup audit issues` : 'Setup audit clean');
    const pic = await inst.sampleFrame();
    const picFail = pic && (pic.verdict === 'blank' || pic.verdict === 'dark');
    add(`screen.picture.${g.id}`, picFail ? 'FAIL' : 'PASS', `Background verdict: ${pic?.verdict || 'unknown'}`);
    inst.census();
  }

  // Phase B: Cycles (3x 8s per game, then cross-game switch + return to first game)
  for (const g of games) {
    let baselineCounters = null;
    let baselineCensus = null;

    for (let c = 1; c <= 3; c++) {
      if (document.hidden) {
        banner.textContent = 'Please keep this tab in front';
        const waitVis = performance.now();
        while (document.hidden && performance.now() - waitVis < 10000) {
          await sleep(250);
        }
      }
      const ranHidden = document.hidden;
      setProgress('B (Cycles)', g.id, `${c}/3`);
      await startWithUi(g.id, 25, 1);
      const startUpdates = window.__bqRenderStats ? window.__bqRenderStats.updates : 0;
      const errBefore = (window.__bqErrors || []).length;

      await runForMs(g, 6000);
      const pic = await inst.sampleFrame();
      const st = getActiveGame()?.getState?.();
      const cdEl = document.getElementById('countdownOverlay');
      const cdHidden = !cdEl || cdEl.style.display === 'none';
      const canvasCount = document.querySelectorAll('canvas').length;
      let ratio = await inst.loopRatio();
      if (ratio === 0) {
        await sleep(1000);
        ratio = await inst.loopRatio();
      }
      await runForMs(g, 2000);

      const updatesDelta = (window.__bqRenderStats ? window.__bqRenderStats.updates : 0) - startUpdates;
      const errAfter = (window.__bqErrors || []).length;
      const cycleStatus = (ok) => (ranHidden ? 'INFO' : (ok ? 'PASS' : 'FAIL'));

      if (c === 1) {
        baselineCounters = inst.counters();
        baselineCensus = inst.census();
      } else if (c === 3) {
        const afterCounters = inst.counters();
        const afterCensus = inst.census();
        const leaks = evaluateCycle(
          {
            canvasCount: baselineCensus.canvasCount,
            sceneChildren: baselineCensus.sceneChildren,
            listeners: baselineCounters.listeners,
            intervals: baselineCounters.intervals,
            errors: baselineCounters.errors,
          },
          {
            canvasCount: afterCensus.canvasCount,
            sceneChildren: afterCensus.sceneChildren,
            listeners: afterCounters.listeners,
            intervals: afterCounters.intervals,
            errors: afterCounters.errors,
          }
        );
        add(`cycle.listeners.${g.id}`, cycleStatus(leaks.length === 0), leaks.length ? leaks.join('; ') : 'No leaks across 3 cycles');
      }

      if (c === 2 || c === 3) {
        add(`cycle.picture.${g.id}.${c}`, cycleStatus(pic?.verdict === 'ok'), `Cycle ${c} picture: ${pic?.verdict}`);
        add(`cycle.updates.${g.id}.${c}`, cycleStatus(updatesDelta >= 120 && Boolean(st?.startTime)), `Updates=${updatesDelta}, startTime=${Boolean(st?.startTime)}, rem=${st?.remaining?.toFixed?.(1)}`);
        add(`cycle.canvas.${g.id}.${c}`, cycleStatus(canvasCount === 1), `Canvas count=${canvasCount}`);
        const ratioStatus = ranHidden || ratio === 0 ? 'INFO' : (ratio < 1.5 ? 'PASS' : 'FAIL');
        add(`cycle.loopRatio.${g.id}.${c}`, ratioStatus, ratio === 0 ? 'loopRatio=0 (tab throttled)' : `loopRatio=${ratio}`);
        add(`cycle.countdown.${g.id}.${c}`, cycleStatus(cdHidden), cdHidden ? 'Countdown hidden' : 'Countdown still visible');
        add(`cycle.errors.${g.id}.${c}`, cycleStatus(errAfter === errBefore), `New errors=${errAfter - errBefore}`);
      }

      leaveToHome('test');
      await sleep(250);
    }
  }

  // Switch back to first game without reload
  if (games.length > 0) {
    setProgress('B (Return)', games[0].id, 'extra');
    await startWithUi(games[0].id, 25, 1);
    await runForMs(games[0], 3000);
    const pic = await inst.sampleFrame();
    add(`cycle.return.${games[0].id}`, pic?.verdict === 'ok' ? 'PASS' : 'FAIL', `Return to first game verdict=${pic?.verdict}`);
    leaveToHome('testReturn');
    await sleep(250);
  }

  // Phase C: Results and files
  for (const g of games) {
    setProgress('C (Results)', g.id, '-');
    await startWithUi(g.id, 12, 1);
    await runForMs(g, 12500);
    await sleep(400);

    const resEl = document.getElementById('resultsScreen');
    let resReady = false;
    const resWaitStart = performance.now();
    while (performance.now() - resWaitStart < 5000) {
      const disp = resEl ? getComputedStyle(resEl).display : 'none';
      const skipEl = document.getElementById('comfortSkipBtn');
      if (disp === 'flex' && skipEl && skipEl.offsetHeight > 0) {
        resReady = true;
        break;
      }
      await sleep(100);
    }

    if (!resReady) {
      add(`results.hidden.${g.id}`, 'FAIL', 'Results screen did not appear within 5 s');
    } else {
      const centerEl = document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2);
      const isCanvas = Boolean(centerEl && centerEl.tagName === 'CANVAS');
      const visibleAtCenter = Boolean(!isCanvas && centerEl && resEl.contains(centerEl));
      add(
        `results.hidden.${g.id}`,
        visibleAtCenter ? 'PASS' : 'FAIL',
        visibleAtCenter ? 'Results screen visible at centre' : (isCanvas ? 'Results are hidden behind canvas' : 'Results are hidden behind the picture')
      );
    }

    const text = resEl ? resEl.textContent : '';
    const hasBadText = /\b(NaN|undefined|null)\b/.test(text);
    add(`results.nan.${g.id}`, hasBadText ? 'FAIL' : 'PASS', hasBadText ? 'Found NaN/undefined/null in results' : 'No NaN/undefined/null in results');

    const dlJsonBtn = document.getElementById('dlJsonBtn');
    const dlTargetsBtn = document.getElementById('dlCsvTargetsBtn');
    const dlSummaryBtn = document.getElementById('dlCsvSummaryBtn');
    const skipBtn = document.getElementById('comfortSkipBtn');
    const missingBtns = [
      !dlJsonBtn ? 'dlJsonBtn' : null,
      !dlTargetsBtn ? 'dlCsvTargetsBtn' : null,
      !dlSummaryBtn ? 'dlCsvSummaryBtn' : null,
    ].filter(Boolean);

    const gateBefore = Boolean(dlJsonBtn && dlJsonBtn.disabled);
    if (skipBtn) skipBtn.click();

    let gateAfter = false;
    const gateStart = performance.now();
    while (performance.now() - gateStart < 2000) {
      if (dlJsonBtn && !dlJsonBtn.disabled) {
        gateAfter = true;
        break;
      }
      await sleep(100);
    }

    if (missingBtns.length > 0) {
      add(`results.downloads.${g.id}`, 'FAIL', `Missing download buttons: ${missingBtns.join(', ')}`);
    } else if (!gateAfter) {
      add(`results.downloads.${g.id}`, 'FAIL', 'gateAfter false: comfort gate did not open');
    } else {
      const stBeforeDl = getActiveGame()?.getState?.() || {};
      inst.captureDownloads(true);
      dlJsonBtn.click();
      dlTargetsBtn.click();
      dlSummaryBtn.click();
      await sleep(250);
      const dls = inst.getDownloads();
      inst.captureDownloads(false);

      const failures = [];
      const expectedPrefix = fileBaseName(g.id, 'TEST01', '', true).replace(/_$/, '');
      for (const d of dls) {
        if (!d.name.startsWith(expectedPrefix)) {
          failures.push(`file name prefix wrong (${d.name})`);
        }
      }

      const jsonDl = dls.find((d) => d.name.endsWith('.json'));
      if (!jsonDl) {
        failures.push('json missing');
      } else {
        try {
          const parsed = JSON.parse(jsonDl.fullText || jsonDl.firstChars || '');
          if (parsed.gameId !== g.id) failures.push('json.gameId mismatch');
          if (!parsed.config?.appVersion) failures.push('json.appVersion missing');
          if (parsed.config?.testMode !== true) failures.push('json.testMode not true');
          if (!parsed.postSession) failures.push('json.postSession missing');
        } catch (e) {
          failures.push('json parse failed');
        }
      }

      const summaryDl = dls.find((d) => d.name.endsWith('_summary.csv'));
      if (!summaryDl || !(summaryDl.fullText || summaryDl.firstChars).includes('sessionId')) {
        failures.push('summary CSV header missing');
      }
      const targetsDl = dls.find((d) => d.name.endsWith('_targets.csv'));
      if (!targetsDl || !(targetsDl.fullText || targetsDl.firstChars).includes('fruitType')) {
        failures.push('targets CSV header missing');
      } else if (g.id === 'fruitSlice') {
        const lines = (targetsDl.fullText || '').trim().split(/\r?\n/);
        const expectedRows = (stBeforeDl.hits || 0) + (stBeforeDl.missed || 0);
        if (lines.length - 1 !== expectedRows) {
          failures.push(`fruitSlice rows ${lines.length - 1} != ${expectedRows}`);
        }
      }

      const note = !gateBefore ? ' (note: gateBefore already open)' : '';
      add(
        `results.downloads.${g.id}`,
        failures.length === 0 ? 'PASS' : 'FAIL',
        (failures.length === 0 ? `files=${dls.length}` : failures.join('; ')) + note
      );
      if (g.id !== 'fruitSlice' && (!targetsDl || targetsDl.size < 120)) {
        add(`results.trialsCsv.${g.id}`, 'INFO', 'Game uses event-based log rather than fruit targets CSV');
      }
    }

    leaveToHome('runAllPhaseC');
    await sleep(200);
  }

  // Phase D: Navigation
  setProgress('D (Navigation)', '-', '-');
  if (games.length > 0) {
    const g = games[0];
    const pick = document.querySelector(`.pick-game-btn[data-game-id="${g.id}"]`);
    if (pick) pick.click();
    await sleep(150);
    window.__countdownLength = 3;
    const startBtn = document.getElementById('startBtn');
    if (startBtn) startBtn.click();
    await sleep(250);
    const cancelBtn = document.getElementById('countdownCancel');
    if (cancelBtn) cancelBtn.click();
    await sleep(200);
    const backAtSetup = document.getElementById('startScreen')?.style.display !== 'none';
    add('nav.cancel.button', backAtSetup ? 'PASS' : 'FAIL', backAtSetup ? 'Cancel returned to setup' : 'Cancel failed');

    if (startBtn) startBtn.click();
    await sleep(250);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await sleep(200);
    const escBackSetup = document.getElementById('startScreen')?.style.display !== 'none';
    add('nav.cancel.esc', escBackSetup ? 'PASS' : 'FAIL', escBackSetup ? 'Esc during countdown returned to setup' : 'Esc cancel failed');

    // Start play -> Esc once (pause + hint), Esc twice (home)
    await startWithUi(g.id, 25, 1);
    await runForMs(g, 2500);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await sleep(150);
    const pausedHintOk = Boolean(window.__gamePaused && typeof window.__hint === 'string' && window.__hint.includes('Paused'));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await sleep(200);
    const homeVisible = document.getElementById('homeScreen')?.style.display !== 'none';
    add('nav.abort.esc', pausedHintOk && homeVisible ? 'PASS' : 'FAIL', `hintOk=${pausedHintOk}, home=${homeVisible}`);
  }

  // Phase E: Faults
  setProgress('E (Faults)', '-', '-');
  if (window.__bqFault) {
    // Hand loss fault on fruitSlice
    await startWithUi('fruitSlice', 25, 1);
    await runForMs({ needsHands: true, needsLean: false }, 2200);
    const waitRunHands = performance.now();
    while (performance.now() - waitRunHands < 3000) {
      const st = getActiveGame()?.getState?.();
      if (st && st.startTime && !st.paused && !window.__autoPaused) break;
      await sleep(100);
    }

    const injectHandsAt = performance.now();
    window.__bqFault.hands = true;
    let pauseHandsMs = null;
    while (performance.now() - injectHandsAt < 3000) {
      if (window.__autoPaused) {
        pauseHandsMs = Math.round(performance.now() - injectHandsAt);
        break;
      }
      await sleep(100);
    }

    const restoreHandsAt = performance.now();
    window.__bqFault.hands = false;
    let resumeHandsMs = null;
    while (performance.now() - restoreHandsAt < 3000) {
      driveSimulatedInputs({ needsHands: true, needsLean: false }, (performance.now() - restoreHandsAt) / 1000);
      if (!window.__autoPaused) {
        resumeHandsMs = Math.round(performance.now() - restoreHandsAt);
        break;
      }
      await sleep(100);
    }
    const handsOk = pauseHandsMs !== null && resumeHandsMs !== null;
    add('fault.hands.fruitSlice', handsOk ? 'PASS' : 'FAIL', `pauseMs=${pauseHandsMs}, resumeMs=${resumeHandsMs}`);
    leaveToHome('faultHands');
    await sleep(200);

    // Lean fault on leanLight
    await startWithUi('leanLight', 25, 1);
    await runForMs({ needsHands: false, needsLean: true }, 800);
    const waitRunLean = performance.now();
    while (performance.now() - waitRunLean < 3000) {
      const st = getActiveGame()?.getState?.();
      if (st && st.startTime && !st.paused) break;
      await sleep(100);
    }

    const injectLeanAt = performance.now();
    window.__bqFault.lean = true;
    let pauseLeanMs = null;
    while (performance.now() - injectLeanAt < 3000) {
      if (getActiveGame()?.getState?.()?.paused) {
        pauseLeanMs = Math.round(performance.now() - injectLeanAt);
        break;
      }
      await sleep(100);
    }

    const restoreLeanAt = performance.now();
    window.__bqFault.lean = false;
    let resumeLeanMs = null;
    while (performance.now() - restoreLeanAt < 3000) {
      if (!getActiveGame()?.getState?.()?.paused) {
        resumeLeanMs = Math.round(performance.now() - restoreLeanAt);
        break;
      }
      await sleep(100);
    }
    const leanOk = pauseLeanMs !== null && resumeLeanMs !== null;
    add('fault.lean.leanLight', leanOk ? 'PASS' : 'FAIL', `pauseMs=${pauseLeanMs}, resumeMs=${resumeLeanMs}`);
    leaveToHome('faultLean');
    await sleep(200);

    // Slow frame fault
    window.__bqFault.slow = true;
    await sleep(400);
    window.__bqFault.slow = false;
    add('fault.slow', 'PASS', 'Slow-frame toggle completed without crash');
  }

  // Phase F: Phone only
  if ('ontouchstart' in window && 'DeviceOrientationEvent' in window) {
    setProgress('F (Phone)', '-', '-');
    add('phone.display', 'INFO', `fs=${Boolean(document.fullscreenElement)}, size=${window.innerWidth}x${window.innerHeight}`);
  }

  try { sessionStorage.removeItem(RUNALL_KEY); } catch (e) {}
  running = false;
  showFinalTable(results);
}

export function startRunAll() {
  window.__bqRunAll = startRunAll;
  runAllChecks();
}

export function resumeRunAll() {
  window.__bqRunAll = startRunAll;
  const params = new URLSearchParams(window.location.search);
  let saved = null;
  try { saved = JSON.parse(sessionStorage.getItem(RUNALL_KEY) || 'null'); } catch (e) {}
  if (params.get('runall') === '1' || (saved && saved.active)) {
    setTimeout(() => runAllChecks(), 500);
  }
}
