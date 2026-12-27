// src/games/musicalStatues/index.js
import { registerGame } from '../../core/gameRegistry.js';
import { createMusicalStatuesGame } from './game.js';

let instance = null;

function ensureInstance() {
  if (!instance) instance = createMusicalStatuesGame();
  return instance;
}

const musicalStatuesDef = {
  id: 'musicalStatues',
  title: 'Musical Statues',
  needsHands: true,
  needsLean: false,
  setup: {
    controls: ['participant', 'duration', 'difficulty'],
    difficultyLevels: 4,
  },
  about: {
    trains: 'Starting and stopping movement on cue, and steady posture while still',
    input: 'Webcam hand tracking and head sway from the phone sensors',
    posture: 'Seated only. Gentle arm movements. Helper beside the participant.',
  },
  theme: 'dusk',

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

  setHandPosition(hand, nx, ny) {
    ensureInstance().setHandPosition(hand, nx, ny);
  },
};

registerGame(musicalStatuesDef);

export default musicalStatuesDef;
