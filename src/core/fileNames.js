// src/core/fileNames.js

const PASCAL_MAP = {
  fruitSlice: 'FruitSlice',
  leanLight: 'LeanLight',
  runner: 'Runner',
  musicalStatues: 'MusicalStatues',
};

function toPascalCase(id) {
  const s = String(id || 'Game');
  if (PASCAL_MAP[s]) return PASCAL_MAP[s];
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function fileBaseName(gameId, participantId, stamp, testMode) {
  const prefix = testMode ? 'TEST_' : '';
  const pascal = toPascalCase(gameId);
  return `${prefix}${pascal}_${participantId}_${stamp}`;
}
