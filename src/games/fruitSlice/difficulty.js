// src/difficulty.js

// Editable difficulty levels (index 0 = level 1).
// Speed profile weights are NOT part of levels.
export const LEVELS = [
  // Level 1: largest target, slowest pace, rare far-edge spawns, single fruit
  { fruitRadius: 0.16,  spawnInterval: 3.0, edgeShare: 0.10, maxConcurrent: 1 },
  // Level 2: default starting level
  { fruitRadius: 0.145, spawnInterval: 2.7, edgeShare: 0.20, maxConcurrent: 1 },
  // Level 3: medium target and pace
  { fruitRadius: 0.13,  spawnInterval: 2.4, edgeShare: 0.30, maxConcurrent: 1 },
  // Level 4: up to 2 concurrent fruit, smaller target
  { fruitRadius: 0.12,  spawnInterval: 2.1, edgeShare: 0.40, maxConcurrent: 2 },
  // Level 5: faster spawns, half of spawns on far edges
  { fruitRadius: 0.11,  spawnInterval: 1.8, edgeShare: 0.50, maxConcurrent: 2 },
  // Level 6: smallest target, fastest interval, highest edge share
  { fruitRadius: 0.10,  spawnInterval: 1.5, edgeShare: 0.55, maxConcurrent: 2 },
];

export function nextLevel(currentLevel, recentOutcomes, maxLevel = LEVELS.length) {
  if (!Array.isArray(recentOutcomes) || recentOutcomes.length < 10) {
    return currentLevel;
  }
  const last10 = recentOutcomes.slice(-10);
  const hits = last10.filter((o) => o === 'hit').length;
  const accuracy = hits / 10;
  if (accuracy > 0.8) return Math.min(currentLevel + 1, maxLevel);
  if (accuracy < 0.5) return Math.max(currentLevel - 1, 1);
  return currentLevel;
}

export function getBiasedSide(favour, bias = 0.35, randomValue = Math.random()) {
  if (favour !== 'left' && favour !== 'right') return null;
  const other = favour === 'left' ? 'right' : 'left';
  return randomValue < 0.5 + bias ? favour : other;
}

function clampLevel(lvl, fallback = 2) {
  const n = Number(lvl);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(1, Math.min(LEVELS.length, Math.round(n)));
}

export function createDifficulty(options = {}) {
  const startLevel = clampLevel(options.startLevel ?? 2, 2);
  const hasFixed = options.fixedLevel !== null && options.fixedLevel !== undefined;
  const fixedLevel = hasFixed ? clampLevel(options.fixedLevel, startLevel) : null;
  const canAdapt = !hasFixed && options.adapt !== false;

  let level = hasFixed ? fixedLevel : startLevel;
  let recentOutcomes = [];
  let sinceLastChange = 0;
  let totalTargets = 0;

  return {
    getLevel() {
      return level;
    },
    getParams() {
      return LEVELS[level - 1];
    },
    recordOutcome(outcome) {
      totalTargets += 1;
      recentOutcomes.push(outcome);
      if (recentOutcomes.length > 10) recentOutcomes.shift();
      sinceLastChange += 1;

      if (canAdapt && sinceLastChange >= 10 && recentOutcomes.length >= 10) {
        const prev = level;
        const next = nextLevel(level, recentOutcomes, LEVELS.length);
        const accuracyWindow = recentOutcomes.filter((o) => o === 'hit').length / 10;
        sinceLastChange = 0;
        level = next;
        if (next !== prev) {
          return {
            changed: true,
            from: prev,
            to: next,
            atTarget: totalTargets,
            accuracyWindow,
          };
        }
      }
      return null;
    },
    reset() {
      level = hasFixed ? fixedLevel : startLevel;
      recentOutcomes = [];
      sinceLastChange = 0;
      totalTargets = 0;
    },
  };
}
