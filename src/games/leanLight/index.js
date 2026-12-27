// src/games/leanLight/index.js
import { registerGame } from '../../core/gameRegistry.js';
import { createLeanLightGame } from './game.js';

let instance = null;

function ensureInstance() {
  if (!instance) instance = createLeanLightGame();
  return instance;
}

const leanLightDef = {
  id: 'leanLight',
  title: 'Lean to the Light',
  needsHands: false,
  needsLean: true,
  setup: {
    controls: ['participant', 'duration', 'difficulty', 'calibrate'],
    difficultyLevels: 5,
  },
  about: {
    trains: 'Balance and controlled weight shifting',
    input: 'Head lean from the phone sensors',
    posture: 'Seated first. Helper beside the participant.',
  },
  theme: 'lakeside',

  init(scene, camera, ctx) {
    ensureInstance().init(scene, camera, ctx);
  },

  update(dt) {
    ensureInstance().update(dt);
  },

  getState() {
    return ensureInstance().getState();
  },

  getHudText() {
    return ensureInstance().getHudText();
  },

  reset() {
    ensureInstance().reset();
  },

  onStart() {
    ensureInstance().onStart();
  },

  onStop() {
    return ensureInstance().onStop();
  },

  getResultsSummary() {
    return ensureInstance().getResultsSummary();
  },
};

registerGame(leanLightDef);

export default leanLightDef;
