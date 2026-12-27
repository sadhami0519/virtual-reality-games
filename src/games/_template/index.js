// src/games/_template/index.js
// Template game module (not imported at runtime).
import { registerGame } from '../../core/gameRegistry.js';

const state = {
  score: 0,
  duration: 60,
  remaining: 60,
  isWarmup: false,
  startTime: null,
  paused: false,
};

// Every game must define setup, about and theme before it is finished.
const templateGameDef = {
  id: 'template',
  title: 'Template Game',
  setup: {
    controls: ['participant', 'duration', 'difficulty'],
    difficultyLevels: 5,
  },
  about: {
    trains: 'Example balance skill',
    input: 'Head lean or hand tracking',
    posture: 'Seated',
  },
  theme: 'meadow',

  init(/* scene, camera, ctx */) {
    state.score = 0;
    state.remaining = state.duration;
    state.startTime = null;
  },

  update(dt) {
    if (!state.startTime || state.paused) return;
    const step = typeof dt === 'number' ? dt : 1 / 60;
    state.remaining = Math.max(0, state.remaining - step);
    if (state.remaining <= 0) {
      state.startTime = null;
      window.dispatchEvent(new CustomEvent('gameover', { detail: { score: state.score } }));
    }
  },

  getState() {
    return { ...state };
  },

  getHudText() {
    return {
      left: `Score: ${state.score}`,
      right: `Time: ${Math.max(0, Math.ceil(state.remaining))}`,
    };
  },

  reset() {
    state.score = 0;
    state.remaining = state.duration;
    state.startTime = null;
  },

  onStart() {
    state.score = 0;
    state.remaining = state.duration;
    state.startTime = performance.now() / 1000;
  },

  onStop() {
    state.startTime = null;
    return null;
  },

  getResultsSummary() {
    return {
      title: 'Session Complete',
      rows: [{ label: 'Score', value: state.score }],
    };
  },
};

registerGame(templateGameDef);

export default templateGameDef;
