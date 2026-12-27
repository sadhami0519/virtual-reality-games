// src/core/adapt.js

export function nextLevel(currentLevel, recentOutcomes, maxLevel) {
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
