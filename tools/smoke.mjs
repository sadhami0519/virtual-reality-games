/* eslint-env node */
// tools/smoke.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

let passed = 0;
let failed = 0;
let skipped = 0;

async function runCheck(name, fn) {
  try {
    const res = await fn();
    if (res && res.skipped) {
      skipped++;
      console.log(`SKIPPED ${name}: ${res.reason}`);
    } else {
      passed++;
      console.log(`PASS ${name}`);
    }
  } catch (err) {
    failed++;
    console.log(`FAIL ${name}: ${err && err.message ? err.message : String(err)}`);
  }
}

await runCheck('adapt.nextLevel', async () => {
  const { nextLevel } = await import('../src/core/adapt.js');
  const nineHitsOneMiss = ['hit', 'hit', 'hit', 'hit', 'hit', 'hit', 'hit', 'hit', 'hit', 'miss'];
  assert.equal(nextLevel(2, nineHitsOneMiss, 5), 3);
  const tenHits = Array(10).fill('hit');
  assert.equal(nextLevel(5, tenHits, 5), 5);
  const fourHitsSixMiss = ['hit', 'hit', 'hit', 'hit', 'miss', 'miss', 'miss', 'miss', 'miss', 'miss'];
  assert.equal(nextLevel(3, fourHitsSixMiss, 5), 2);
  assert.equal(nextLevel(3, ['hit', 'hit', 'hit'], 5), 3);
});

await runCheck('adapt.simulationBounds', async () => {
  const { nextLevel } = await import('../src/core/adapt.js');
  for (const maxLevel of [4, 5, 6]) {
    let level = 2;
    const recent = [];
    let sinceChange = 0;
    let blockAcc = 0.7;
    for (let i = 0; i < 2000; i++) {
      if (i % 15 === 0) blockAcc = Math.random();
      const outcome = Math.random() < blockAcc ? 'hit' : 'miss';
      recent.push(outcome);
      if (recent.length > 10) recent.shift();
      sinceChange++;
      if (sinceChange >= 10 && recent.length >= 10) {
        const next = nextLevel(level, recent, maxLevel);
        sinceChange = 0;
        level = next;
      }
      assert.ok(level >= 1 && level <= maxLevel, `level ${level} out of bounds 1..${maxLevel}`);
    }
  }
});

await runCheck('leanLight.logic', async () => {
  const { holdStep, pickDirection, isInside, targetPosition } = await import('../src/games/leanLight/logic.js');
  assert.ok(Math.abs(holdStep(0, true, 0.5, 1.0) - 0.5) < 1e-9);
  assert.equal(holdStep(0.9, true, 0.5, 1.0), 1);
  assert.ok(Math.abs(holdStep(0.5, false, 0.2, 1.0) - 0.2) < 1e-9);
  assert.equal(holdStep(0.1, false, 0.5, 1.0), 0);

  const dirs = ['L', 'R', 'F', 'B'];
  const counts = {};
  let last = null;
  for (let i = 0; i < 200; i++) {
    const d = pickDirection(dirs, last, counts, Math.random());
    assert.notEqual(d, last, 'pickDirection repeated last direction');
    counts[d] = (counts[d] || 0) + 1;
    last = d;
  }

  assert.equal(isInside(0.1, 0.1, 0, 0, 0.2), true);
  assert.equal(isInside(0.5, 0.5, 0, 0, 0.2), false);

  const fr = targetPosition('FR', 0.8);
  assert.ok(Math.abs(fr.x - 0.7071 * 0.8) < 1e-6);
  assert.ok(Math.abs(fr.y - 0.7071 * 0.8) < 1e-6);
});

await runCheck('runner.logic', async () => {
  const {
    LEVELS,
    MAX_SPEED,
    laneFromLean,
    pickStarLane,
    pickRockLanes,
    resolveWave,
    firstStableLane,
  } = await import('../src/games/runner/logic.js');

  assert.equal(laneFromLean(0, 1, 0.4, 0.1), 1);
  assert.equal(laneFromLean(-0.45, 1, 0.4, 0.1), 0);
  assert.equal(laneFromLean(0.45, 1, 0.4, 0.1), 2);
  assert.equal(laneFromLean(-0.35, 0, 0.4, 0.1), 0);
  assert.equal(laneFromLean(-0.25, 0, 0.4, 0.1), 1);
  assert.equal(laneFromLean(0.35, 2, 0.4, 0.1), 2);
  assert.equal(laneFromLean(0.25, 2, 0.4, 0.1), 1);

  assert.equal(resolveWave(1, 1, [0, 2]), 'collected');
  assert.equal(resolveWave(0, 1, [0, 2]), 'bumped');
  assert.equal(resolveWave(2, 1, [0]), 'missed');

  assert.equal(firstStableLane([[0, 0], [100, 1], [250, 1], [450, 1]], 1, 300), 100);
  assert.equal(firstStableLane([[0, 0], [100, 1], [200, 0]], 1, 300), null);

  for (const lvl of LEVELS) {
    assert.ok(lvl.speed <= MAX_SPEED, 'runner speed exceeds MAX_SPEED');
    assert.ok(lvl.threshold <= 0.6, 'runner threshold exceeds 0.6');
    assert.ok(lvl.rocks <= 2, 'runner rocks exceeds 2');
  }

  let last = null;
  for (let i = 0; i < 5000; i++) {
    const star = pickStarLane(last, 0.7, Math.random(), Math.random());
    if ((last === 0 || last === 2) && (star === 0 || star === 2)) {
      assert.notEqual(star, last, 'repeated same outer lane');
    }
    const rocks = pickRockLanes(star, i % 3, Math.random());
    assert.ok(!rocks.includes(star), 'rock lane overlaps star lane');
    last = star;
  }
});

await runCheck('musicalStatues.logic', async () => {
  const { lowPass, speed, nextPhase, evaluateFreeze, LEVELS } = await import('../src/games/musicalStatues/logic.js');
  assert.equal(LEVELS.length, 4);
  assert.equal(lowPass(0, 1, 0.2).toFixed(2), '0.20');
  assert.equal(speed(0, 0, 0.3, 0.4, 0.5).toFixed(2), '1.00');
  assert.equal(speed(0, 0, 1, 1, 0), 0);
  assert.equal(nextPhase('music', 9, 8, 4), 'freeze');
  assert.equal(nextPhase('freeze', 3, 8, 4), 'freeze');
  assert.equal(nextPhase('freeze', 4, 8, 4), 'music');

  const mk = (f) => Array.from({ length: 41 }, (_, i) => [i / 10, f(i)]);
  const cfg = { threshold: 0.15, stableSeconds: 0.5, maxStopSeconds: 2.0, allowedMovingFraction: 0.10 };
  const A = evaluateFreeze(mk((i) => (i < 10 ? 1 : 0.02)), cfg);
  const B = evaluateFreeze(mk(() => 1), cfg);
  const C = evaluateFreeze(mk((i) => (i < 5 ? 1 : (i < 20 ? 0.02 : (i <= 30 ? 1 : 0.02)))), cfg);
  const D = evaluateFreeze(mk((i) => (i < 30 ? 1 : 0.02)), cfg);

  assert.equal(A.stopLatency, 1);
  assert.equal(A.success, true);
  assert.equal(B.stopLatency, null);
  assert.equal(B.success, false);
  assert.equal(C.stopLatency, 0.5);
  assert.equal(C.success, false);
  assert.equal(C.movingFraction.toFixed(2), '0.31');
  assert.equal(D.stopLatency, 3);
  assert.equal(D.success, false);
});

await runCheck('fruitSlice.hitTestAndDifficulty', async () => {
  const { nextLevel, getBiasedSide } = await import('../src/games/fruitSlice/difficulty.js');
  assert.equal(getBiasedSide('left', 0.35, 0.1), 'left');
  assert.equal(getBiasedSide('left', 0.35, 0.9), 'right');
  assert.equal(nextLevel(2, Array(10).fill('hit'), 6), 3);

  let hitTest;
  try {
    const mod = await import('../src/games/fruitSlice/game.js');
    hitTest = mod.hitTest;
  } catch (err) {
    return { skipped: true, reason: `cannot import fruitSlice/game.js in Node: ${err.message}` };
  }

  const sweptHit = hitTest({ x: -0.5, y: 0 }, { x: 0.5, y: 0 }, { x: 0, y: 0.05 }, { x: 0, y: 0.05 }, 0.25);
  const sweptMiss = hitTest({ x: -0.5, y: 1.0 }, { x: 0.5, y: 1.0 }, { x: 0, y: 0 }, { x: 0, y: 0 }, 0.25);
  assert.equal(sweptHit, true);
  assert.equal(sweptMiss, false);
});

await runCheck('logger.csvBuilders', async () => {
  let logger;
  try {
    const mod = await import('../src/core/logger.js');
    logger = mod.default;
    logger.startSession({
      gameId: 'smoke',
      participantId: 'P001',
      config: { note: 'hello, "world"' },
    });
  } catch (err) {
    if (typeof window === 'undefined' && /window|document|navigator|localStorage/i.test(err.message)) {
      return { skipped: true, reason: `logger requires browser globals in Node: ${err.message}` };
    }
    throw err;
  }
  logger.logTarget({
    id: 1,
    fruitType: 'apple',
    speedClass: 'slow',
    spawnTime: 1.0,
    spawnX: 0,
    spawnY: -0.6,
    outcome: 'hit',
    reactionTimeMs: 420,
    hitHand: 'R',
    hitX: 0.1,
    hitY: 0.2,
  });
  logger.logTarget({
    id: 2,
    fruitType: 'orange, "sweet"',
    speedClass: 'medium',
    spawnTime: 3.0,
    spawnX: 0.2,
    spawnY: -0.6,
    outcome: 'miss',
    reactionTimeMs: null,
    hitHand: null,
    hitX: null,
    hitY: null,
  });
  const session = logger.endSession();
  const tCsv = logger.targetsToCSV(session);
  const sCsv = logger.summaryToCSV(session);
  const tLines = tCsv.trim().split(/\r?\n/);
  assert.equal(tLines.length, 3, 'targetsToCSV should have header + 2 rows');
  assert.ok(tCsv.includes('"orange, ""sweet"""'), 'comma and quote should be CSV escaped');
  assert.ok(sCsv.trim().split(/\r?\n/).length >= 2, 'summaryToCSV should have header + summary row');
});

await runCheck('gameRegistry.andFolders', async () => {
  const { registerGame, getGame, listGames, setActiveGame, getActiveGame } = await import('../src/core/gameRegistry.js');
  for (const id of ['fake1', 'fake2', 'fake3', 'fake4']) {
    registerGame({ id, title: id, init() {}, update() {}, getState() { return {}; } });
  }
  const list = listGames();
  assert.ok(list.length >= 4);
  assert.equal(getGame('fake3').id, 'fake3');
  setActiveGame('fake2');
  assert.equal(getActiveGame().id, 'fake2');

  const gamesDir = path.join(rootDir, 'src', 'games');
  const entries = fs.readdirSync(gamesDir, { withFileTypes: true });
  for (const ent of entries) {
    if (ent.isDirectory() && ent.name !== '_template') {
      const idxPath = path.join(gamesDir, ent.name, 'index.js');
      assert.ok(fs.existsSync(idxPath), `Missing index.js in src/games/${ent.name}`);
    }
  }
});

await runCheck('modeLogic.filterSearch', async () => {
  const { filterSearch } = await import('../src/core/modeLogic.js');
  assert.equal(
    filterSearch('?game=runner&debug=1&pid=P7&countdown=3&flipx=1', false),
    '?game=runner&pid=P7&flipx=1'
  );
  assert.equal(
    filterSearch('?game=runner&debug=1', true),
    '?game=runner&debug=1'
  );
  assert.equal(
    filterSearch('?debug=1&sim=1', false),
    ''
  );
});

await runCheck('test.analysis', async () => {
  const {
    blankness,
    meanLuma,
    halfDifference,
    classifyFrame,
    analyseSign,
    evaluateCycle,
    auditElements,
  } = await import('../src/test/analysis.js');

  const same = Array(100).fill([10, 10, 10]);
  const mixed = [...Array(50).fill([200, 100, 50]), ...Array(50).fill([20, 40, 60])];
  assert.equal(`${blankness(same)} ${blankness(mixed)}`, '1 0.5');
  assert.equal(meanLuma(mixed).toFixed(1), '77.4');
  assert.equal(`${halfDifference([[0, 0, 0]], [[255, 255, 255]])} ${halfDifference(mixed, mixed)}`, '1 0');
  assert.equal(
    [
      classifyFrame({ blank: 1, luma: 10, diff: 0 }),
      classifyFrame({ blank: 0.5, luma: 10, diff: 0 }),
      classifyFrame({ blank: 0.5, luma: 100, diff: 0.2 }),
      classifyFrame({ blank: 0.5, luma: 100, diff: 0.02 }),
    ].join(' '),
    'blank dark asymmetric ok'
  );
  assert.equal(
    [
      analyseSign([0, 0.1, 0.5, 0.2], 1),
      analyseSign([0, -0.6], 1),
      analyseSign([0, 0.1, -0.1], 1),
      analyseSign([0, -0.5, -0.2], -1),
    ].join(' '),
    'ok reversed too-small ok'
  );
  const a = { canvasCount: 1, sceneChildren: 50, listeners: { keydown: 4 }, intervals: 3, errors: 0 };
  assert.equal(evaluateCycle(a, { ...a }).length, 0);
  assert.equal(
    evaluateCycle(a, { canvasCount: 2, sceneChildren: 60, listeners: { keydown: 6 }, intervals: 5, errors: 2 }).join(' | '),
    'canvas count is 2 (expected 1) | scene children grew 50->60 | listeners grew: keydown 4->6 | intervals grew 3->5 | new errors: 2'
  );
  assert.equal(
    auditElements(
      [
        { tag: 'button', id: 'a', text: 'Go', w: 100, h: 40, fontPx: 22, right: 100, bottom: 40 },
        { tag: 'div', id: 'b', text: 'tiny', w: 50, h: 10, fontPx: 12, right: 50, bottom: 10 },
        { tag: 'button', id: 'c', text: 'Far', w: 100, h: 64, fontPx: 22, right: 900, bottom: 64 },
        { tag: 'button', id: 'd', text: 'ScrollOk', w: 100, h: 64, fontPx: 22, right: 100, bottom: 900, inScrollable: true },
      ],
      { w: 800, h: 400 }
    ).map((i) => i.type).join(' '),
    'small-target small-text off-screen'
  );

  const { sumListeners } = await import('../src/test/instruments.js');
  const summed = sumListeners({
    window: { keydown: 2, resize: 1 },
    document: { pointerdown: 3 },
    button: { click: 99 },
  });
  assert.deepEqual(summed, { keydown: 2, resize: 1, pointerdown: 3 });
});

await runCheck('fileNames.fileBaseName', async () => {
  const { fileBaseName } = await import('../src/core/fileNames.js');
  assert.equal(fileBaseName('fruitSlice', 'TEST01', 'S1', true), 'TEST_FruitSlice_TEST01_S1');
  assert.equal(fileBaseName('leanLight', 'P7', 'S2', false), 'LeanLight_P7_S2');
  assert.equal(fileBaseName('runner', 'A1', 'S3', true), 'TEST_Runner_A1_S3');
  assert.equal(fileBaseName('musicalStatues', 'B2', 'S4', false), 'MusicalStatues_B2_S4');
});

await runCheck('orientation', async () => {
  const THREE = await import('three');
  const {
    deviceQuaternion,
    viewVectors,
    yawOf,
    applyYawOffset,
    anglesFromQuaternion,
  } = await import('../src/core/orientation.js');
  const r = (v) => v.map((x) => Math.round(x * 1000) / 1000 + 0).join(' ');
  const show = (n, a, b, g, o) => {
    const v = viewVectors(deviceQuaternion(a, b, g, o));
    return `${n} ${r(v.forward)} | ${r(v.up)}`;
  };
  const qD = deviceQuaternion(90, 90, 0, 0);
  const yD = yawOf(qD);
  const ang = (e) => {
    const a = anglesFromQuaternion(new THREE.Quaternion().setFromEuler(e));
    return [a.roll, a.pitch, a.yaw].map((x) => Math.round(x) + 0).join(' ');
  };
  const d = Math.PI / 180;
  const actual = [
    show('A', 0, 90, 0, 0),
    show('B', 0, 0, -90, 90),
    show('C', 0, 0, 90, 270),
    show('D', 90, 90, 0, 0),
    show('F', 0, 60, 0, 0),
    `E ${Math.round(yD) + 0} ${r(viewVectors(applyYawOffset(qD, yD)).forward)}`,
    `G ${ang(new THREE.Euler(0, 0, -30 * d, 'YXZ'))}`,
    `H ${ang(new THREE.Euler(-30 * d, 0, 0, 'YXZ'))}`,
    `I ${ang(new THREE.Euler(0, 40 * d, 0, 'YXZ'))}`,
  ];
  const expected = [
    'A 0 0 -1 | 0 1 0',
    'B 1 0 0 | 0 1 0',
    'C -1 0 0 | 0 1 0',
    'D -1 0 0 | 0 1 0',
    'F 0 -0.5 -0.866 | 0 0.866 -0.5',
    'E 90 0 0 -1',
    'G 30 0 0',
    'H 0 30 0',
    'I 0 0 40',
  ];
  for (let i = 0; i < expected.length; i++) {
    assert.equal(actual[i], expected[i], `mismatch on line ${i + 1}: ${actual[i]} != ${expected[i]}`);
  }
});

await runCheck('version.files', async () => {
  const { VERSION } = await import('../src/core/version.js');
  const versionTxt = fs.readFileSync(path.join(rootDir, 'VERSION.txt'), 'utf8').trim();
  const changelog = fs.readFileSync(path.join(rootDir, 'CHANGELOG.md'), 'utf8');
  assert.equal(versionTxt, VERSION, `VERSION.txt (${versionTxt}) must match src/core/version.js (${VERSION})`);
  assert.ok(changelog.includes(VERSION), `CHANGELOG.md must contain version ${VERSION}`);
});

await runCheck('calibration.logic', async () => {
  const {
    meanStd,
    bestWindowMean,
    holdDetected,
    finaliseRange,
    neutralFromSamples,
    buildCalibration,
  } = await import('../src/core/calibLogic.js');
  const r = (x) => Math.round(x * 1000) / 1000 + 0;
  const ms = meanStd([2, 4, 4, 4, 5, 5, 7, 9]);
  assert.equal(`${r(ms.mean)} ${r(ms.std)}`, '5 2');
  assert.equal(r(bestWindowMean([[0, 1], [0.5, 1], [1, 2], [1.5, 6], [2, 6], [2.5, 6], [3, 2]], 1.0)), 6);
  const A = [0, 1, 2, 4, 6, 6, 9, 9, 9, 9, 9].map((v, i) => [i * 0.2, v]);
  const B = [0, 1, 2, 4, 6, 8, 9, 9, 9, 9, 9, 9, 9, 9].map((v, i) => [i * 0.2, v]);
  const C = Array.from({ length: 14 }, (_, i) => [i * 0.2, 3]);
  assert.equal(`${holdDetected(A, 2.0, 9)} ${holdDetected(B, 2.6, 9)} ${holdDetected(C, 2.6, 3)}`, 'false true false');
  const f = (p) => { const o = finaliseRange(p); return `${o.value}/${o.flagged}`; };
  assert.equal([null, 2, 12.34, 30, 3.5].map(f).join(' '), '8/true 8/true 12.34/false 20/false 4/false');
  const S1 = Array.from({ length: 40 }, (_, i) => [i / 10, i < 10 ? 20 : 1.0, i < 10 ? 15 : -2.0]);
  const S2 = Array.from({ length: 40 }, (_, i) => [i / 10, i % 2 ? 6 : 0, 0]);
  const n1 = neutralFromSamples(S1);
  const n2 = neutralFromSamples(S2);
  assert.equal(`${r(n1.roll)} ${r(n1.pitch)} ${n1.stable} ${n2.stable}`, '1 -2 true false');
  assert.equal(
    Object.keys(buildCalibration({
      neutralRoll: 1, neutralPitch: 2, left: 8, right: 9, forward: 7, back: 6,
      participantId: 'P1', createdAt: 'x', flags: [],
    })).join(','),
    'version,participantId,createdAt,neutralRoll,neutralPitch,left,right,forward,back,flags'
  );
});

console.log(`${passed} passed, ${failed} failed, ${skipped} skipped`);
if (failed > 0) process.exit(1);
