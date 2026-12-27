// src/logger.js
// Simple in‑memory logger for a Fruit Slice session (Stage 3).
// All data is kept in plain JS objects/arrays; no per‑frame allocations beyond pushing numbers.
// The logger is deliberately lightweight – it only stores numeric values and minimal strings.

import { isTestMode } from './mode.js';
import { isSimulated } from './lean.js';
import { getActiveGame } from './gameRegistry.js';
import { VERSION, BUILD_DATE } from './version.js';

// Helper: generate a short random string for session IDs
function _randSuffix(len = 4) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let s = '';
  for (let i = 0; i < len; ++i) s += chars.charAt(Math.floor(Math.random() * chars.length));
  return s;
}

const logger = (() => {
  // --- internal state -------------------------------------------------------
  let session = null; // will hold the full session object after startSession
  const handSamples = []; // each entry: [t, hand, x, y]
  const headSamples = []; // each entry: [t, yaw, pitch, roll]
  const events = []; // pause, resume, handLostStart, handLostEnd
  const targets = [];
  // throttling timestamps
  let lastHandSample = { L: 0, R: 0 };
  let lastHeadSample = 0;

  // -----------------------------------------------------------------------
  function startSession(config) {
    handSamples.length = 0;
    headSamples.length = 0;
    events.length = 0;
    targets.length = 0;
    lastHandSample = { L: 0, R: 0 };
    lastHeadSample = 0;
    const now = Date.now();
    const active = getActiveGame();
    const testMode = isTestMode();
    let dataSource = 'none';
    if (active && active.needsLean) {
      dataSource = isSimulated() ? 'simulated' : 'phone-sensors';
    } else {
      const hs = typeof window !== 'undefined' ? window.__lastHandSource : null;
      dataSource = hs === 'tracker' || hs === 'mock' ? hs : 'none';
    }
    const meta = (typeof window !== 'undefined' && window.__sessionMeta) ? window.__sessionMeta : {};
    session = {
      sessionId: `${now}_${_randSuffix()}`,
      gameId: config.gameId || 'unknown',
      participantId: config.participantId || 'unknown',
      startTime: now,
      config: { ...config, testMode, dataSource, appVersion: VERSION, buildDate: BUILD_DATE, ...meta },
      deviceInfo: {
        userAgent: navigator.userAgent,
        screenWidth: window.innerWidth,
        screenHeight: window.innerHeight,
        pixelRatio: window.devicePixelRatio,
      },
      // containers filled later
      targets: [],
      handSamples: [],
      headSamples: [],
      events: [],
      summary: null,
    };
    // send live event if WS open (handInput exposes a global socket)
    if (window.__ws && window.__ws.readyState === window.__ws.OPEN) {
      window.__ws.send(JSON.stringify({ type: 'session_start', ...session }));
    }
    return session.sessionId;
  }

  function sampleHand(hand, x, y, t) {
    // throttle to ~30 Hz per hand (33 ms)
    if (t - (lastHandSample[hand] || 0) < 33) return;
    lastHandSample[hand] = t;
    handSamples.push([Number(t.toFixed(0)), hand, Number(x.toFixed(3)), Number(y.toFixed(3))]);
    // live send
    if (window.__ws && window.__ws.readyState === window.__ws.OPEN) {
      window.__ws.send(JSON.stringify({ type: 'hand', hand, x, y, t }));
    }
  }

  function sampleHead(yaw, pitch, roll, t) {
    // throttle to 10 Hz (100 ms)
    if (t - lastHeadSample < 100) return;
    lastHeadSample = t;
    headSamples.push([
      Number(t.toFixed(0)),
      Number(yaw.toFixed(1)),
      Number(pitch.toFixed(1)),
      Number(roll.toFixed(1)),
    ]);
    if (window.__ws && window.__ws.readyState === window.__ws.OPEN) {
      window.__ws.send(JSON.stringify({ type: 'head', t, yaw, pitch, roll }));
    }
  }

  function logTarget(record) {
    // record should already contain the required fields.
    targets.push({ ...record });
    if (window.__ws && window.__ws.readyState === window.__ws.OPEN) {
      window.__ws.send(JSON.stringify({ type: 'target', ...record }));
    }
  }

  function addEvent(ev) {
    events.push(ev);
  }

  // Helper to compute simple stats – median uses sort copy.
  function _median(arr) {
    const s = [...arr].sort((a, b) => a - b);
    const mid = Math.floor(s.length / 2);
    return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  }

  function endSession() {
    if (!session) return null;
    const endTime = Date.now();
    const activeDuration = endTime - session.startTime -
      events.filter(e => e.type === 'pause').reduce((sum, p) => sum + (p.duration || 0), 0);

    // summary calculations ---------------------------------------------------
    const hitRecords = targets.filter(t => t.outcome === 'hit');
    const missRecords = targets.filter(t => t.outcome === 'miss');
    const reactionTimes = hitRecords.map(r => r.reactionTimeMs).filter(v => Number.isFinite(v));
    const meanRt = reactionTimes.length ? reactionTimes.reduce((a, b) => a + b, 0) / reactionTimes.length : null;
    const medianRt = reactionTimes.length ? _median(reactionTimes) : null;
    const total = targets.length;
    const hits = hitRecords.length;
    const misses = missRecords.length;
    const accuracy = total ? (hits / total) * 100 : 0;

    // hits per side / zone
    const sideStats = { L: { hits: 0 }, R: { hits: 0 } };
    hitRecords.forEach(r => {
      if (r.side && sideStats[r.side]) sideStats[r.side].hits++;
    });
    const hitsPerHand = {
      L: hitRecords.filter(r => r.hitHand === 'L').length,
      R: hitRecords.filter(r => r.hitHand === 'R').length,
    };
    const zoneStats = {};
    hitRecords.forEach(r => {
      const z = r.zone;
      zoneStats[z] = (zoneStats[z] || 0) + 1;
    });

    // hand path length per hand (average over hits)
    const handPath = { L: [], R: [] };
    hitRecords.forEach(r => {
      if (r.hitHand && typeof r.handPathLength === 'number') {
        handPath[r.hitHand].push(r.handPathLength);
      }
    });
    const meanHandPath = {
      L: handPath.L.length ? handPath.L.reduce((a, b) => a + b, 0) / handPath.L.length : null,
      R: handPath.R.length ? handPath.R.reduce((a, b) => a + b, 0) / handPath.R.length : null,
    };

    // smoothness: mean absolute jerk (third derivative) of hand samples per hand
    // we compute simple finite differences on the 30 Hz handSamples array.
    const smoothness = { L: null, R: null };
    ['L', 'R'].forEach(hand => {
      const pts = handSamples.filter(s => s[1] === hand).map(s => s[2]); // x values only for simplicity
      if (pts.length < 4) return;
      const jerks = [];
      for (let i = 3; i < pts.length; i++) {
        const j = Math.abs(pts[i] - 3 * pts[i - 1] + 3 * pts[i - 2] - pts[i - 3]);
        jerks.push(j);
      }
      smoothness[hand] = jerks.reduce((a, b) => a + b, 0) / jerks.length;
    });

    // head ranges & path length
    const yawVals = headSamples.map(s => s[1]);
    const pitchVals = headSamples.map(s => s[2]);
    const rollVals = headSamples.map(s => s[3]);
    const headRange = {
      yaw: yawVals.length ? Math.max(...yawVals) - Math.min(...yawVals) : 0,
      pitch: pitchVals.length ? Math.max(...pitchVals) - Math.min(...pitchVals) : 0,
      roll: rollVals.length ? Math.max(...rollVals) - Math.min(...rollVals) : 0,
    };
    const headPathLen = headSamples.reduce((sum, s, i, arr) => {
      if (i === 0) return 0;
      const prev = arr[i - 1];
      return sum + Math.abs(s[1] - prev[1]) + Math.abs(s[2] - prev[2]) + Math.abs(s[3] - prev[3]);
    }, 0);

    const pauseCount = events.filter(e => e.type === 'pause').length;

    const handLostTime = {
      L: events.filter(e => e.type === 'handLost' && e.hand === 'L').reduce((sum, e) => sum + (e.end - e.start), 0),
      R: events.filter(e => e.type === 'handLost' && e.hand === 'R').reduce((sum, e) => sum + (e.end - e.start), 0),
    };

    const summary = {
      durationMs: activeDuration,
      totalTargets: total,
      hits,
      misses,
      accuracyPct: Number(accuracy.toFixed(1)),
      meanReactionTimeMs: Number.isFinite(meanRt) ? Number(meanRt.toFixed(1)) : null,
      medianReactionTimeMs: Number.isFinite(medianRt) ? Number(medianRt.toFixed(1)) : null,
      hitsPerSide: { L: sideStats.L.hits, R: sideStats.R.hits },
      hitsPerHand,
      hitsPerZone: zoneStats,
      meanHandPathLength: meanHandPath,
      smoothness,
      headRange,
      headPathLength: Number(headPathLen.toFixed(2)),
      handLostTimeMs: handLostTime,
      pauseCount,
    };

    // attach data
    session.targets = targets;
    session.handSamples = handSamples;
    session.headSamples = headSamples;
    session.events = events;
    session.summary = summary;

    // live send end
    if (window.__ws && window.__ws.readyState === window.__ws.OPEN) {
      window.__ws.send(JSON.stringify({ type: 'session_end', summary }));
    }

    // backup to localStorage (keep last 5)
    try {
      const existing = JSON.parse(localStorage.getItem('fruitSlice_sessions') || '[]');
      const updated = [session, ...existing].slice(0, 5);
      localStorage.setItem('fruitSlice_sessions', JSON.stringify(updated));
      localStorage.setItem('fruitSlice_lastSession', JSON.stringify(session));
    } catch (e) {
      console.warn('Logger: localStorage backup failed', e);
    }

    // reset globals for next session
    const finished = session;
    session = null;
    handSamples.length = 0;
    headSamples.length = 0;
    events.length = 0;
    targets.length = 0;
    return finished;
  }

  function getSessionData() { return session; }

  function _csvCell(v) {
    if (v === null || v === undefined) return '';
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }

  function targetsToCSV(finishedSession) {
    const cols = ['fruitType', 'speedClass', 'spawnTime', 'spawnX', 'spawnY', 'apexX', 'apexY', 'side', 'outcome', 'reactionTimeMs', 'hitHand', 'hitX', 'hitY'];
    const rows = [cols.join(',')];
    const list = (finishedSession && finishedSession.targets) || [];
    for (const t of list) {
      rows.push(cols.map(c => _csvCell(t[c])).join(','));
    }
    return rows.join('\n');
  }

  function summaryToCSV(finishedSession) {
    const s = (finishedSession && finishedSession.summary) || {};
    const h = s.hitsPerHand || { L: 0, R: 0 };
    const p = (finishedSession && finishedSession.postSession) || {};
    const cols = ['sessionId', 'participantId', 'durationMs', 'totalTargets', 'hits', 'misses', 'accuracyPct', 'meanReactionTimeMs', 'medianReactionTimeMs', 'hitsLeft', 'hitsRight', 'pauseCount', 'headPathLength', 'dizzy', 'sick', 'tired', 'stoppedEarly', 'note'];
    const vals = [
      finishedSession && finishedSession.sessionId,
      finishedSession && finishedSession.participantId,
      s.durationMs,
      s.totalTargets,
      s.hits,
      s.misses,
      s.accuracyPct,
      s.meanReactionTimeMs,
      s.medianReactionTimeMs,
      h.L,
      h.R,
      s.pauseCount,
      s.headPathLength,
      p.dizzy ?? '',
      p.sick ?? '',
      p.tired ?? '',
      p.stoppedEarly ?? '',
      p.note ?? '',
    ];
    return [cols.join(','), vals.map(_csvCell).join(',')].join('\n');
  }

  // expose API
  return { startSession, sampleHand, sampleHead, logTarget, addEvent, endSession, getSessionData, targetsToCSV, summaryToCSV };
})();

export default logger;
