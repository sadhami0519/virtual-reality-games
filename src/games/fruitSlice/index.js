// src/games/fruitSlice/index.js
import { initGame } from './game.js';
import { registerGame } from '../../core/gameRegistry.js';

const fruitSliceDef = {
  id: 'fruitSlice',
  title: 'Fruit Slice',
  needsHands: true,
  needsLean: false,
  setup: {
    controls: ['participant', 'duration', 'difficulty', 'favour', 'speed', 'handMode'],
    difficultyLevels: 6,
  },
  about: {
    trains: 'Eye-hand coordination and reaching across the body',
    input: 'Webcam hand tracking',
    posture: 'Seated, or standing with a rail and a helper',
  },
  theme: 'meadow',

  init(scene, camera /* , ctx */) {
    initGame(scene, camera);
  },

  setHandPosition(hand, x, y) {
    if (typeof window.setHandPosition === 'function') {
      window.setHandPosition(hand, x, y);
    }
  },

  update(/* dt */) {
    if (window.__game && typeof window.__game.update === 'function') {
      window.__game.update();
    }
  },

  getState() {
    const st = window.__game && typeof window.__game.getState === 'function'
      ? window.__game.getState()
      : null;
    if (!st) return null;
    return {
      ...st,
      paused: Boolean(window.__gamePaused || window.__autoPaused),
    };
  },

  getHudText() {
    const st = this.getState();
    const score = st ? st.score : 0;
    const remaining = st
      ? Math.max(0, Math.ceil(typeof st.remaining === 'number' ? st.remaining : st.duration))
      : 0;
    return {
      left: `Score: ${score}`,
      right: `Time: ${remaining}`,
    };
  },

  reset() {
    if (typeof window.startGame === 'function') {
      window.startGame();
    }
  },

  onStart() {
    if (typeof window.startGame === 'function') {
      window.startGame();
    }
  },

  onStop() {
    if (typeof window.__finishSession === 'function') {
      return window.__finishSession();
    }
    return null;
  },

  getResultsSummary(detail = {}, finished = null) {
    const { score = 0, hits = 0, missed = 0 } = detail || {};
    const summary = finished && finished.summary;
    const total = summary ? summary.totalTargets : hits + missed;
    const accuracy = summary
      ? summary.accuracyPct.toFixed(1)
      : (total > 0 ? ((hits / total) * 100).toFixed(1) : '0.0');
    const meanRt = summary && Number.isFinite(summary.meanReactionTimeMs)
      ? `${summary.meanReactionTimeMs} ms`
      : '-';
    const handL = summary && summary.hitsPerHand ? summary.hitsPerHand.L : 0;
    const handR = summary && summary.hitsPerHand ? summary.hitsPerHand.R : 0;
    const st = this.getState();
    const finalLevel = st && st.level ? st.level : '-';

    return {
      title: 'Session Complete',
      rows: [
        { label: 'Score', value: score },
        { label: 'Hits', value: hits },
        { label: 'Misses', value: missed },
        { label: 'Accuracy', value: `${accuracy}%` },
        { label: 'Mean Reaction Time', value: meanRt },
        { label: 'Left Hits', value: handL },
        { label: 'Right Hits', value: handR },
        { label: 'Final Level', value: finalLevel },
      ],
    };
  },
};

registerGame(fruitSliceDef);

export default fruitSliceDef;
