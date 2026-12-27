// src/games/runner/index.js
import { registerGame } from '../../core/gameRegistry.js';
import { createRunnerGame } from './game.js';

let instance = null;

function ensureInstance() {
  if (!instance) instance = createRunnerGame();
  return instance;
}

const runnerDef = {
  id: 'runner',
  title: 'Runner',
  needsHands: false,
  needsLean: true,
  setup: {
    controls: ['participant', 'duration', 'difficulty', 'calibrate'],
    difficultyLevels: 5,
  },
  about: {
    trains: 'Reactive weight shifting and quick decisions',
    input: 'Head lean from the phone sensors',
    posture: 'Seated. Helper beside the participant.',
  },
  theme: 'riverside',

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

registerGame(runnerDef);

export default runnerDef;
