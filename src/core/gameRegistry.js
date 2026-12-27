// src/core/gameRegistry.js

const games = new Map();
let activeGameId = 'fruitSlice';

export function registerGame(def) {
  if (!def || !def.id) {
    throw new Error('registerGame requires a game definition with an id');
  }
  const defaultSetup = {
    controls: ['participant', 'duration', 'difficulty', 'favour', 'speed', 'handMode'],
    difficultyLevels: 6,
  };
  const normalized = {
    needsHands: true,
    needsLean: false,
    setupOptions: null,
    calibrationText: '',
    theme: 'meadow',
    ...def,
    setup: def.setup
      ? {
          controls: Array.isArray(def.setup.controls) ? def.setup.controls : defaultSetup.controls,
          difficultyLevels: typeof def.setup.difficultyLevels === 'number' ? def.setup.difficultyLevels : 6,
        }
      : defaultSetup,
    about: def.about || null,
  };
  games.set(def.id, normalized);
  return normalized;
}

export function getGame(id) {
  return games.get(id) || null;
}

export function listGames() {
  return Array.from(games.values());
}

export function getActiveGame() {
  return games.get(activeGameId) || null;
}

export function setActiveGame(id) {
  activeGameId = id || 'fruitSlice';
  return getActiveGame();
}
