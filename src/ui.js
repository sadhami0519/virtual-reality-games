// src/ui.js
/**
 * UI module: start screen, countdown, HUD, pause overlay, recenter button,
 * and pointer handling for hand control.
 */
import logger from './core/logger.js';
import { listGames, getActiveGame, setActiveGame } from './core/gameRegistry.js';
import { isSensorMissing, isSimulated } from './core/lean.js';
import { runCalibration, cancelCalibration3D } from './core/calibration3d.js';
import { isTestMode } from './core/mode.js';
import { VERSION } from './core/version.js';
import { fileBaseName } from './core/fileNames.js';
import {
  armWatchdog,
  ensureAppBuilt,
  enterGame,
  leaveToHome,
  leaveToSetup,
  registerLifecycleUI,
  requestFullscreenAndLandscape,
  showFullscreenFallbackButton,
} from './core/lifecycle.js';

const GAME_KEY = 'balanceQuestGame';

const PARTICIPANT_KEY = 'fruitSliceParticipant';
const DIFFICULTY_KEY = 'fruitSliceDifficulty';
const FAVOUR_KEY = 'fruitSliceFavour';
const DURATION_KEY = 'fruitSliceDuration';
const SPEED_KEY = 'fruitSliceSpeed';
const MODE_KEY = 'fruitSliceMode';
const COUNTDOWN_KEY = 'balanceQuestCountdown';

function loadCountdownChoice() {
  const params = new URLSearchParams(window.location.search);
  const cd = parseInt(params.get('countdown'), 10);
  if (!Number.isNaN(cd)) return String(Math.max(0, Math.min(30, cd)));
  if (isTestMode()) return '3';
  try {
    const saved = localStorage.getItem(COUNTDOWN_KEY);
    if (saved === '15' || saved === '25' || saved === '30') return saved;
  } catch (e) {}
  return '25';
}

function loadDurationChoice() {
  const params = new URLSearchParams(window.location.search);
  const dur = parseInt(params.get('duration'), 10);
  if (!Number.isNaN(dur)) return String(Math.max(10, Math.min(600, dur)));
  try {
    const saved = localStorage.getItem(DURATION_KEY);
    if (saved === '180' || saved === '300' || saved === '600') return saved;
  } catch (e) {}
  return '300';
}

function loadSpeedChoice() {
  const params = new URLSearchParams(window.location.search);
  const sp = params.get('speed');
  if (sp === 'gentle' || sp === 'mixed' || sp === 'arcade') return sp;
  try {
    const saved = localStorage.getItem(SPEED_KEY);
    if (saved === 'gentle' || saved === 'mixed' || saved === 'arcade') return saved;
  } catch (e) {}
  return 'gentle';
}

function loadModeChoice() {
  const params = new URLSearchParams(window.location.search);
  const md = params.get('mode');
  if (md === 'touch' || md === 'slice') return md;
  try {
    const saved = localStorage.getItem(MODE_KEY);
    if (saved === 'touch' || saved === 'slice') return saved;
  } catch (e) {}
  return 'touch';
}

function getDifficultyStorageKey(gameId) {
  if (gameId === 'fruitSlice') return DIFFICULTY_KEY;
  return `balanceQuestOpt_${gameId}_difficulty`;
}

function loadDifficultyChoice(gameId = 'fruitSlice', maxLevels = 6) {
  const params = new URLSearchParams(window.location.search);
  const lvl = parseInt(params.get('level'), 10);
  if (!Number.isNaN(lvl) && lvl >= 1) return String(Math.min(maxLevels, lvl));
  try {
    const saved = localStorage.getItem(getDifficultyStorageKey(gameId));
    if (saved === 'auto') return 'auto';
    const parsed = parseInt(saved, 10);
    if (!Number.isNaN(parsed) && parsed >= 1) return String(Math.min(maxLevels, parsed));
  } catch (e) {}
  return 'auto';
}

function loadFavourChoice() {
  const params = new URLSearchParams(window.location.search);
  const fav = params.get('favour');
  if (fav === 'left' || fav === 'right') return fav;
  try {
    const saved = localStorage.getItem(FAVOUR_KEY);
    if (saved === 'left' || saved === 'right' || saved === 'none') return saved;
  } catch (e) {}
  return 'none';
}

function sanitizeParticipantId(raw) {
  const cleaned = String(raw || '').replace(/[^a-zA-Z0-9]/g, '').slice(0, 12);
  if (isTestMode()) {
    if (!cleaned) return 'TEST01';
    if (/^test/i.test(cleaned)) return `TEST${cleaned.slice(4)}`;
    return `TEST${cleaned}`.slice(0, 12);
  }
  if (/^test/i.test(cleaned)) return '';
  return cleaned;
}

function loadParticipantId() {
  const pidParam = new URLSearchParams(window.location.search).get('pid');
  if (pidParam) return sanitizeParticipantId(pidParam);
  try {
    const saved = localStorage.getItem(PARTICIPANT_KEY);
    if (saved) return sanitizeParticipantId(saved);
  } catch (e) {}
  return isTestMode() ? 'TEST01' : '';
}

function saveParticipantId(id) {
  try {
    localStorage.setItem(PARTICIPANT_KEY, id);
  } catch (e) {}
}

function downloadBlob(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function formatDateTimeForFile(ms) {
  const d = new Date(ms || Date.now());
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

function createOverlay(id, innerHTML = '') {
  const div = document.createElement('div');
  div.id = id;
  div.style.position = 'absolute';
  div.style.top = '0';
  div.style.left = '0';
  div.style.width = '100%';
  div.style.height = '100%';
  div.style.display = 'flex';
  div.style.alignItems = 'center';
  div.style.justifyContent = 'center';
  div.style.background = 'rgba(0,0,0,0.5)';
  div.style.color = '#fff';
  div.style.fontSize = '2rem';
  div.style.fontFamily = 'sans-serif';
  div.innerHTML = innerHTML;
  return div;
}

export function initUI() {
  console.log('initUI called');


  const app = document.getElementById('app');
  if (!app) return;

  if (!document.getElementById('bq-ui-polish')) {
    const style = document.createElement('style');
    style.id = 'bq-ui-polish';
    style.textContent = `
      #app, #homeScreen, #startScreen, #resultsScreen { font-size: 18px; }
      #app button, #countdownCancel, #helperBar button, #bqFullscreenBtn, #bqFatalOverlay button {
        min-height: 56px;
        min-width: 56px;
        font-size: max(18px, 1.15rem);
      }
      #startBtn, .pick-game-btn, #dlJsonBtn, #dlCsvTargetsBtn, #dlCsvSummaryBtn, #restartBtn, #resultsBackBtn, #backToGamesBtn {
        min-height: 64px;
        font-size: 22px;
      }
      #app select, #app input:not([type="checkbox"]) {
        min-height: 56px;
        min-width: 56px;
        font-size: 18px;
        box-sizing: border-box;
      }
      button:focus-visible { outline: 3px solid #F2C14E; outline-offset: 2px; }
      button:active:not(:disabled) { transform: scale(0.97); filter: brightness(0.92); }
      @media (prefers-reduced-motion: reduce) {
        * { transition: none !important; animation: none !important; }
      }
      #bqResultsGrid { display:flex; flex-direction:column; gap:0.8rem; width:100%; max-width:980px; align-items:center; }
      @media (min-width: 701px) {
        #bqResultsGrid { display:grid; grid-template-columns:1fr 1.35fr; gap:1rem; align-items:start; }
      }
    `;
    document.head.appendChild(style);
  }

  // ---- Start Screen ----
  const startScreen = document.createElement('div');
  startScreen.id = 'startScreen';
  startScreen.style.position = 'absolute';
  startScreen.style.top = '0';
  startScreen.style.left = '0';
  startScreen.style.width = '100%';
  startScreen.style.height = '100%';
  startScreen.style.display = 'flex';
  startScreen.style.flexDirection = 'column';
  startScreen.style.alignItems = 'center';
  startScreen.style.justifyContent = 'center';
  startScreen.style.background = '#8FB0BF';
  startScreen.style.color = '#2F4858';
  startScreen.style.zIndex = '10';
  const games = listGames();
  const urlGameParam = new URLSearchParams(window.location.search).get('game');
  let savedGame = 'fruitSlice';
  try { savedGame = localStorage.getItem(GAME_KEY) || 'fruitSlice'; } catch (e) {}
  const initialGameId = (urlGameParam && games.some((g) => g.id === urlGameParam))
    ? urlGameParam
    : (games.some((g) => g.id === savedGame) ? savedGame : (games.some((g) => g.id === 'fruitSlice') ? 'fruitSlice' : (games[0]?.id || 'fruitSlice')));
  setActiveGame(initialGameId);

  const hasUrlGame = Boolean(urlGameParam && games.some((g) => g.id === urlGameParam));

  // ---- Home Screen ----
  const homeScreen = document.createElement('div');
  homeScreen.id = 'homeScreen';
  homeScreen.style.cssText = 'position:absolute;top:0;left:0;width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:flex-start;background:#8FB0BF;color:#2F4858;z-index:11;overflow-y:auto;overflow-x:hidden;padding:16px;box-sizing:border-box;';
  const homeCardsHtml = games.map((g) => {
    const a = g.about || {};
    return `<div style="background:#F4F1EA;color:#1F2A33;border:2px solid #2F4858;border-radius:10px;padding:16px 18px;width:min(300px, 100%);box-sizing:border-box;display:flex;flex-direction:column;justify-content:space-between;gap:12px;box-shadow:0 2px 6px rgba(31,42,51,0.12);">
      <div>
        <div style="font-size:22px;font-weight:bold;margin-bottom:8px;">${g.title}</div>
        ${a.trains ? `<div style="font-size:18px;line-height:1.5;margin-bottom:4px;"><strong>Trains:</strong> ${a.trains}</div>` : ''}
        ${a.input ? `<div style="font-size:18px;line-height:1.5;margin-bottom:4px;"><strong>Input:</strong> ${a.input}</div>` : ''}
        ${a.posture ? `<div style="font-size:18px;line-height:1.5;"><strong>Posture:</strong> ${a.posture}</div>` : ''}
      </div>
      <button class="pick-game-btn" data-game-id="${g.id}" style="font-size:22px;min-height:64px;padding:12px 16px;cursor:pointer;background:#3FB8AF;color:#1F2A33;border:none;border-radius:8px;font-weight:bold;margin-top:6px;">Set up this game</button>
    </div>`;
  }).join('');

  const testBannerHtml = (!import.meta.env.VITE_CLINIC && isTestMode())
    ? `<div style="background:#B02A1E;color:#F4F1EA;padding:6px 16px;border-radius:6px;font-weight:bold;font-size:18px;margin-bottom:8px;">TEST MODE</div>`
    : '';

  homeScreen.innerHTML = `<div style="margin:auto;width:100%;max-width:1040px;display:flex;flex-direction:column;align-items:center;">
    ${testBannerHtml}<h1 style="font-size:32px;margin:0 0 14px 0;">Balance Quest</h1>
    <div style="display:flex;flex-wrap:wrap;gap:14px;justify-content:center;width:100%;">
      ${homeCardsHtml}
    </div>
    <div style="margin-top:16px;font-size:14px;opacity:0.85;">v${VERSION}</div>
  </div>`;
  homeScreen.style.display = hasUrlGame ? 'none' : 'flex';
  app.appendChild(homeScreen);

  const requireSafetyChecklist = !isTestMode() || new URLSearchParams(window.location.search).get('safety') === '1';
  const safetyItems = [
    'The person is sitting in a sturdy chair with back support',
    'A helper is sitting right beside them',
    'The headset fits comfortably and the picture is clear',
    'The person knows they can say stop at any time',
    'The person has no dizziness today and agrees to take part',
  ];
  const safetyChecklistHtml = requireSafetyChecklist
    ? `<div id="safetyChecklist" style="background:#F4F1EA;color:#1F2A33;border:2px solid #2F4858;border-radius:10px;padding:0.8rem 1rem;max-width:580px;margin:0.4rem 0 0.7rem 0;text-align:left;font-size:18px;">
        <div style="font-weight:bold;margin-bottom:0.4rem;font-size:20px;">Before you begin</div>
        ${safetyItems.map((txt, idx) => `<label style="display:flex;align-items:center;gap:0.6rem;margin:0.35rem 0;cursor:pointer;">
          <input type="checkbox" class="safety-chk" data-idx="${idx}" style="width:26px;height:26px;flex-shrink:0;cursor:pointer;" />
          <span>${txt}</span>
        </label>`).join('')}
      </div>`
    : '';

  startScreen.style.display = hasUrlGame ? 'flex' : 'none';
  startScreen.style.justifyContent = 'flex-start';
  startScreen.style.overflowY = 'auto';
  startScreen.style.overflowX = 'hidden';
  startScreen.style.padding = '16px';
  startScreen.style.boxSizing = 'border-box';
  startScreen.innerHTML = `<div style="margin:auto;width:100%;max-width:720px;display:flex;flex-direction:column;align-items:center;">
    <button id="backToGamesBtn" style="align-self:flex-start;min-height:64px;font-size:22px;padding:12px 20px;cursor:pointer;background:#F4F1EA;color:#1F2A33;border:2px solid #2F4858;border-radius:8px;font-weight:bold;margin-bottom:12px;">Back to games</button>
    ${testBannerHtml}<h1 id="setupTitle" style="font-size:32px; margin:0 0 8px 0;">Fruit Slice</h1>
    <div id="setupAbout" style="font-size:18px; line-height:1.5; text-align:center; max-width:560px; margin-bottom:12px;"></div>
    <div id="setupControlsContainer" style="display:flex; flex-direction:column; align-items:center; width:100%;"></div>
    <div id="gameSetupOptions" style="display:flex; gap:12px; flex-wrap:wrap; justify-content:center; margin-bottom:12px;"></div>
    ${safetyChecklistHtml}
    <div id="leanCalibNote" style="display:none; font-size:18px; line-height:1.4; max-width:560px; margin:0 0 10px 0; text-align:center; background:rgba(244,241,234,0.85); color:#1F2A33; padding:8px 14px; border-radius:8px;">The lean set-up (about 40 seconds) happens inside the headset right after the countdown.</div>
    <div id="setupNotice" style="font-size:20px; font-weight:bold; color:#8B1E13; background:rgba(244,241,234,0.92); padding:6px 14px; border-radius:8px; min-height:28px; margin-bottom:10px; text-align:center;"></div>
    <div style="display:flex; gap:12px; flex-wrap:wrap; justify-content:center;">
      <button id="calibrateLeanBtn" style="display:none; font-size:22px; min-height:64px; padding:12px 22px; cursor:pointer; background:#F4F1EA; color:#1F2A33; border:2px solid #2F4858; border-radius:8px; font-weight:bold;">Test the lean set-up</button>
      <button id="startBtn" style="font-size:22px; min-height:64px; padding:12px 32px; cursor:pointer; background:#3FB8AF; color:#1F2A33; border:none; border-radius:8px; font-weight:bold;">Start</button>
    </div>
  </div>`;
  app.appendChild(startScreen);

  const setupTitle = document.getElementById('setupTitle');
  const setupAbout = document.getElementById('setupAbout');
  const setupControlsContainer = document.getElementById('setupControlsContainer');
  const gameSetupOptions = document.getElementById('gameSetupOptions');
  const setupNotice = document.getElementById('setupNotice');
  const leanCalibNote = document.getElementById('leanCalibNote');
  const calibrateLeanBtn = document.getElementById('calibrateLeanBtn');

  function syncActiveGlobals() {
    const active = getActiveGame();
    const controls = active?.setup?.controls || [];
    const maxLevels = active?.setup?.difficultyLevels || 6;

    if (controls.includes('participant')) {
      const el = document.getElementById('participantInput');
      const val = sanitizeParticipantId(el ? el.value : loadParticipantId());
      window.__participantId = val;
      saveParticipantId(val);
    }
    if (controls.includes('difficulty')) {
      const el = document.getElementById('difficultySelect');
      window.__difficultyChoice = el ? el.value : loadDifficultyChoice(active.id, maxLevels);
    }
    if (controls.includes('favour')) {
      const el = document.getElementById('favourSelect');
      window.__favourSide = el ? el.value : loadFavourChoice();
    }
    if (controls.includes('duration')) {
      const el = document.getElementById('durationSelect');
      window.__sessionDuration = Number(el ? el.value : loadDurationChoice());
    }
    const cdEl = document.getElementById('countdownSelect');
    window.__countdownLength = Number(cdEl ? cdEl.value : loadCountdownChoice());
    if (controls.includes('speed')) {
      const el = document.getElementById('speedSelect');
      window.__speedProfile = el ? el.value : loadSpeedChoice();
    }
    if (controls.includes('handMode')) {
      const el = document.getElementById('modeSelect');
      window.__handMode = el ? el.value : loadModeChoice();
    }
  }

  function renderGameSpecificOptions() {
    const active = getActiveGame();
    const controls = active?.setup?.controls || [];
    const maxLevels = active?.setup?.difficultyLevels || 6;
    const has = (c) => controls.includes(c);

    if (setupTitle) setupTitle.textContent = active?.title || 'Fruit Slice';
    if (setupAbout) {
      const a = active?.about;
      setupAbout.innerHTML = a
        ? `<div><strong>Trains:</strong> ${a.trains}</div><div><strong>Input:</strong> ${a.input}</div><div><strong>Posture:</strong> ${a.posture}</div>`
        : '';
    }

    if (setupControlsContainer) {
      const parts = [];
      if (has('participant')) {
        const pid = loadParticipantId();
        parts.push(`<div style="margin-bottom:12px; text-align:center;">
          <label for="participantInput" style="display:block; font-size:20px; font-weight:bold; margin-bottom:6px;">Participant ID</label>
          <input id="participantInput" type="text" maxlength="12" value="${pid}" style="font-size:20px; min-height:56px; padding:10px 14px; text-align:center; width:min(260px, 90vw); border:2px solid #2F4858; border-radius:6px; box-sizing:border-box;" />
          <div style="font-size:18px; margin-top:4px; opacity:0.9;">Use an anonymous ID only</div>
        </div>`);
      }

      const row1 = [];
      if (has('difficulty')) {
        const diff = loadDifficultyChoice(active.id, maxLevels);
        const levelOpts = Array.from({ length: maxLevels }, (_, i) => {
          const v = String(i + 1);
          return `<option value="${v}"${diff === v ? ' selected' : ''}>Level ${v}</option>`;
        }).join('');
        row1.push(`<div style="text-align:center;">
          <label for="difficultySelect" style="display:block; font-size:20px; font-weight:bold; margin-bottom:6px;">Difficulty</label>
          <select id="difficultySelect" style="font-size:18px; min-height:56px; padding:10px 14px; border:2px solid #2F4858; border-radius:6px;">
            <option value="auto"${diff === 'auto' ? ' selected' : ''}>Auto</option>
            ${levelOpts}
          </select>
        </div>`);
      }
      if (has('favour')) {
        const fav = loadFavourChoice();
        row1.push(`<div style="text-align:center;">
          <label for="favourSelect" style="display:block; font-size:20px; font-weight:bold; margin-bottom:6px;">Favour side</label>
          <select id="favourSelect" style="font-size:18px; min-height:56px; padding:10px 14px; border:2px solid #2F4858; border-radius:6px;">
            <option value="none"${fav === 'none' ? ' selected' : ''}>None</option>
            <option value="left"${fav === 'left' ? ' selected' : ''}>Left</option>
            <option value="right"${fav === 'right' ? ' selected' : ''}>Right</option>
          </select>
        </div>`);
      }
      if (row1.length) {
        parts.push(`<div style="display:flex; gap:12px; flex-wrap:wrap; justify-content:center; margin-bottom:12px;">${row1.join('')}</div>`);
      }

      const row2 = [];
      if (has('duration')) {
        const dur = loadDurationChoice();
        row2.push(`<div style="text-align:center;">
          <label for="durationSelect" style="display:block; font-size:20px; font-weight:bold; margin-bottom:6px;">Session length</label>
          <select id="durationSelect" style="font-size:18px; min-height:56px; padding:10px 14px; border:2px solid #2F4858; border-radius:6px;">
            <option value="180"${dur === '180' ? ' selected' : ''}>3 minutes</option>
            <option value="300"${dur === '300' ? ' selected' : ''}>5 minutes</option>
            <option value="600"${dur === '600' ? ' selected' : ''}>10 minutes</option>
          </select>
        </div>`);
      }
      const cdVal = loadCountdownChoice();
      row2.push(`<div style="text-align:center;">
        <label for="countdownSelect" style="display:block; font-size:20px; font-weight:bold; margin-bottom:6px;">Time to put the headset on</label>
        <select id="countdownSelect" style="font-size:18px; min-height:56px; padding:10px 14px; border:2px solid #2F4858; border-radius:6px;">
          <option value="15"${cdVal === '15' ? ' selected' : ''}>15 seconds</option>
          <option value="25"${cdVal === '25' ? ' selected' : ''}>25 seconds</option>
          <option value="30"${cdVal === '30' ? ' selected' : ''}>30 seconds</option>
          ${isTestMode() && !['15', '25', '30'].includes(cdVal) ? `<option value="${cdVal}" selected>${cdVal} seconds</option>` : ''}
        </select>
      </div>`);
      if (has('speed')) {
        const sp = loadSpeedChoice();
        row2.push(`<div style="text-align:center;">
          <label for="speedSelect" style="display:block; font-size:20px; font-weight:bold; margin-bottom:6px;">Fruit speed</label>
          <select id="speedSelect" style="font-size:18px; min-height:56px; padding:10px 14px; border:2px solid #2F4858; border-radius:6px;">
            <option value="gentle"${sp === 'gentle' ? ' selected' : ''}>Gentle</option>
            <option value="mixed"${sp === 'mixed' ? ' selected' : ''}>Mixed</option>
            <option value="arcade"${sp === 'arcade' ? ' selected' : ''}>Arcade</option>
          </select>
        </div>`);
      }
      if (has('handMode')) {
        const md = loadModeChoice();
        row2.push(`<div style="text-align:center;">
          <label for="modeSelect" style="display:block; font-size:20px; font-weight:bold; margin-bottom:6px;">Hand mode</label>
          <select id="modeSelect" style="font-size:18px; min-height:56px; padding:10px 14px; border:2px solid #2F4858; border-radius:6px;">
            <option value="touch"${md === 'touch' ? ' selected' : ''}>Touch</option>
            <option value="slice"${md === 'slice' ? ' selected' : ''}>Slice</option>
          </select>
        </div>`);
      }
      if (row2.length) {
        parts.push(`<div style="display:flex; gap:12px; flex-wrap:wrap; justify-content:center; margin-bottom:12px;">${row2.join('')}</div>`);
      }
      setupControlsContainer.innerHTML = parts.join('');

      const pInput = document.getElementById('participantInput');
      if (pInput) {
        pInput.addEventListener('input', () => {
          const cleaned = pInput.value.replace(/[^a-zA-Z0-9]/g, '').slice(0, 12);
          pInput.value = cleaned;
          const validId = sanitizeParticipantId(cleaned);
          window.__participantId = validId;
          if (validId) saveParticipantId(validId);
          validateSetupState();
        });
      }
      const cdSelect = document.getElementById('countdownSelect');
      if (cdSelect) {
        cdSelect.addEventListener('change', () => {
          window.__countdownLength = Number(cdSelect.value);
          try { localStorage.setItem(COUNTDOWN_KEY, cdSelect.value); } catch (e) {}
        });
      }
      const dSelect = document.getElementById('difficultySelect');
      if (dSelect) {
        dSelect.addEventListener('change', () => {
          window.__difficultyChoice = dSelect.value;
          try { localStorage.setItem(getDifficultyStorageKey(active.id), dSelect.value); } catch (e) {}
        });
      }
      const fSelect = document.getElementById('favourSelect');
      if (fSelect) {
        fSelect.addEventListener('change', () => {
          window.__favourSide = fSelect.value;
          try { localStorage.setItem(FAVOUR_KEY, fSelect.value); } catch (e) {}
        });
      }
      const durSelect = document.getElementById('durationSelect');
      if (durSelect) {
        durSelect.addEventListener('change', () => {
          window.__sessionDuration = Number(durSelect.value);
          try { localStorage.setItem(DURATION_KEY, durSelect.value); } catch (e) {}
        });
      }
      const spSelect = document.getElementById('speedSelect');
      if (spSelect) {
        spSelect.addEventListener('change', () => {
          window.__speedProfile = spSelect.value;
          try { localStorage.setItem(SPEED_KEY, spSelect.value); } catch (e) {}
        });
      }
      const mSelect = document.getElementById('modeSelect');
      if (mSelect) {
        mSelect.addEventListener('change', () => {
          window.__handMode = mSelect.value;
          try { localStorage.setItem(MODE_KEY, mSelect.value); } catch (e) {}
        });
      }
    }

    if (leanCalibNote) {
      leanCalibNote.style.display = (active && active.needsLean) ? 'block' : 'none';
    }
    if (calibrateLeanBtn) {
      const showTestCalib = isTestMode() && (has('calibrate') || (active && active.needsLean));
      calibrateLeanBtn.style.display = showTestCalib ? 'inline-block' : 'none';
      calibrateLeanBtn.textContent = 'Test the lean set-up';
    }
    syncActiveGlobals();

    if (!gameSetupOptions) return;
    const opts = active && Array.isArray(active.setupOptions) ? active.setupOptions : [];
    if (opts.length === 0) {
      gameSetupOptions.innerHTML = '';
      return;
    }
    gameSetupOptions.innerHTML = opts.map((opt) => {
      const storageKey = `balanceQuestOpt_${active.id}_${opt.key}`;
      let savedVal = opt.default;
      try {
        const s = localStorage.getItem(storageKey);
        if (s !== null) savedVal = s;
      } catch (e) {}
      return `<div style="text-align:center;">
        <label for="opt_${opt.key}" style="display:block; font-size:20px; font-weight:bold; margin-bottom:6px;">${opt.label}</label>
        <select id="opt_${opt.key}" data-opt-key="${opt.key}" style="font-size:18px; min-height:56px; padding:10px 14px; border:2px solid #2F4858; border-radius:6px;">
          ${opt.options.map((o) => `<option value="${o.value}"${String(o.value) === String(savedVal) ? ' selected' : ''}>${o.label}</option>`).join('')}
        </select>
      </div>`;
    }).join('');

    for (const opt of opts) {
      const el = document.getElementById(`opt_${opt.key}`);
      if (el) {
        el.addEventListener('change', () => {
          try { localStorage.setItem(`balanceQuestOpt_${active.id}_${opt.key}`, el.value); } catch (e) {}
        });
      }
    }
  }
  function validateSetupState() {
    const startBtnEl = document.getElementById('startBtn');
    const active = getActiveGame();
    const controls = active?.setup?.controls || [];
    let notice = '';
    let blocked = false;

    if (!isTestMode() && active && active.needsLean && isSensorMissing()) {
      notice = "The phone's movement sensors are not responding. Please check the phone and reload.";
      blocked = true;
    } else if (!isTestMode() && controls.includes('participant')) {
      const pEl = document.getElementById('participantInput');
      const rawVal = pEl ? pEl.value.replace(/[^a-zA-Z0-9]/g, '').slice(0, 12) : '';
      if (rawVal.length < 1 || rawVal.length > 12 || /^test/i.test(rawVal)) {
        notice = 'Please type the participant number';
        blocked = true;
      }
    }

    if (!blocked && requireSafetyChecklist) {
      const chks = Array.from(startScreen.querySelectorAll('.safety-chk'));
      const allChecked = chks.length === 5 && chks.every((c) => c.checked);
      if (!allChecked) {
        notice = 'Please confirm all safety checks before starting';
        blocked = true;
      }
    }

    if (startBtnEl) {
      startBtnEl.disabled = blocked;
      startBtnEl.style.opacity = blocked ? '0.5' : '1';
      startBtnEl.style.cursor = blocked ? 'not-allowed' : 'pointer';
    }
    if (setupNotice) setupNotice.textContent = notice;
    return !blocked;
  }

  function resetSafetyChecklist() {
    startScreen.querySelectorAll('.safety-chk').forEach((c) => { c.checked = false; });
  }
  startScreen.querySelectorAll('.safety-chk').forEach((c) => {
    c.addEventListener('change', validateSetupState);
  });

  renderGameSpecificOptions();
  validateSetupState();
  setInterval(() => {
    if (startScreen.style.display !== 'none') validateSetupState();
  }, 500);

  function showHomeScreen() {
    startScreen.style.display = 'none';
    resultsScreen.style.display = 'none';
    countdownOverlay.style.display = 'none';
    pauseOverlay.style.display = 'none';
    hud.style.display = 'none';
    recenterBtn.style.display = 'none';
    homeScreen.style.display = 'flex';
  }

  function showSetupForGame(gameId) {
    setActiveGame(gameId);
    try { localStorage.setItem(GAME_KEY, gameId); } catch (e) {}
    if (setupNotice) setupNotice.textContent = '';
    homeScreen.style.display = 'none';
    startScreen.style.display = 'flex';
    resetSafetyChecklist();
    renderGameSpecificOptions();
    validateSetupState();
    enterGame(gameId);
  }
  if (hasUrlGame) {
    enterGame(initialGameId);
  }

  homeScreen.querySelectorAll('.pick-game-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-game-id');
      if (id) showSetupForGame(id);
    });
  });

  const backToGamesBtn = document.getElementById('backToGamesBtn');
  if (backToGamesBtn) {
    backToGamesBtn.addEventListener('click', () => leaveToHome('setupBack'));
  }

  const calibrationOverlay = createOverlay('calibrationOverlay');
  calibrationOverlay.style.display = 'none';
  calibrationOverlay.style.flexDirection = 'column';
  calibrationOverlay.style.textAlign = 'center';
  calibrationOverlay.style.zIndex = '20';
  app.appendChild(calibrationOverlay);

  if (calibrateLeanBtn) {
    calibrateLeanBtn.addEventListener('click', async () => {
      if (!isTestMode()) return;
      if (setupNotice) setupNotice.textContent = '';
      syncActiveGlobals();
      await ensureAppBuilt();
      startScreen.style.display = 'none';
      await new Promise((r) => setTimeout(r, 3000));
      if (typeof window.recenterHead === 'function') window.recenterHead();
      await runCalibration({ participantId: window.__participantId || 'P001', isTest: true });
      startScreen.style.display = 'flex';
      if (setupNotice) setupNotice.textContent = 'Calibration test finished';
    });
  }

  // ---- Countdown Overlay ----
  const countdownOverlay = createOverlay('countdownOverlay');
  countdownOverlay.style.fontSize = '5rem';
  countdownOverlay.style.flexDirection = 'column';
  countdownOverlay.style.gap = '1.2rem';
  countdownOverlay.style.zIndex = '1500';
  countdownOverlay.style.display = 'none';
  countdownOverlay.innerHTML = `<div id="countdownNumber">25</div>`;
  app.appendChild(countdownOverlay);
  const countdownNumber = document.getElementById('countdownNumber');

  const countdownCancel = document.createElement('button');
  countdownCancel.id = 'countdownCancel';
  countdownCancel.textContent = 'Cancel';
  countdownCancel.style.cssText = 'position:fixed;bottom:24px;left:50%;transform:translateX(-50%);z-index:2000;min-height:72px;padding:0 36px;font-size:24px;font-weight:bold;cursor:pointer;background:#F4F1EA;color:#1F2A33;border:2px solid #2F4858;border-radius:12px;display:none;';
  document.body.appendChild(countdownCancel);

  // ---- HUD ----


  // ---- Hand Tracker Status ----
  const handStatus = document.createElement('div');
  handStatus.id = 'handStatus';
  handStatus.style.position = 'absolute';
  handStatus.style.bottom = '1rem';
  handStatus.style.left = '1rem';
  handStatus.style.fontSize = '18px';
  handStatus.style.color = '#fff';
  handStatus.style.fontFamily = 'sans-serif';
  handStatus.textContent = 'Hand tracker: disconnected';
  app.appendChild(handStatus);

  // Update status each frame
  function updateHandStatus() {
    const status = window.__handStatus || 'disconnected';
    handStatus.textContent = `Hand tracker: ${status}`;
    requestAnimationFrame(updateHandStatus);
  }
  updateHandStatus();

  // ---- Hand missing message ----
  const handMsg = createOverlay('handMessage', 'Please bring your hands in front of you');
  handMsg.style.display = 'none';
  handMsg.style.fontSize = '2rem';
  app.appendChild(handMsg);


  // ---- Pause Overlay ----
  const pauseOverlay = createOverlay('pauseOverlay', 'Paused');
  pauseOverlay.style.display = 'none';
  app.appendChild(pauseOverlay);

  // ---- Results Screen ----
  const resultsScreen = createOverlay('resultsScreen');
  resultsScreen.style.display = 'none';
  app.appendChild(resultsScreen);

  // ---- Recenter Button ----
  const recenterBtn = document.createElement('button');
  recenterBtn.id = 'recenterBtn';
  recenterBtn.textContent = 'Recenter';
  recenterBtn.style.position = 'absolute';
  recenterBtn.style.bottom = '1rem';
  recenterBtn.style.right = '1rem';
  recenterBtn.style.fontSize = '18px';
  recenterBtn.style.minHeight = '56px';
  recenterBtn.style.padding = '0.3em 0.6em';
  recenterBtn.style.cursor = 'pointer';
  recenterBtn.style.display = 'none';
  recenterBtn.addEventListener('click', () => {
    if (typeof window.recenterHead === 'function') window.recenterHead();
  });
  app.appendChild(recenterBtn);

  // ---- HUD (score and time), created once ----
  const hud = document.createElement('div');
  hud.id = 'hud';
  hud.style.cssText = 'position:fixed;top:12px;left:0;right:0;display:none;justify-content:space-between;padding:0 24px;font:bold 28px system-ui,sans-serif;color:#F4F1EA;text-shadow:0 2px 4px rgba(31,42,51,.8);pointer-events:none;z-index:10';
  const hudScoreEl = document.createElement('div');
  hudScoreEl.id = 'hudScore';
  hudScoreEl.textContent = 'Score: 0';
  const hudTimeEl = document.createElement('div');
  hudTimeEl.id = 'hudTime';
  hudTimeEl.textContent = 'Time: 0';
  hud.append(hudScoreEl, hudTimeEl);
  document.body.appendChild(hud);

  // ---- Pointer handling for hand ----
  function onPointerMove(e) {
    if (!isTestMode()) return;
    const canvas = document.querySelector('canvas');
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width; // 0..1
    const y = (e.clientY - rect.top) / rect.height; // 0..1
    if (typeof window.setHandPosition === 'function') {
      window.setHandPosition('R', x, y);
    }
  }
  // Enable pointer events on canvas
  document.addEventListener('pointermove', onPointerMove);

  // ---- Keyboard & Back controls ----
  let paused = false;
  let countdownTimer = null;
  let awaitingBackConfirm = false;
  let backConfirmTimer = null;

  function clearBackHint() {
    awaitingBackConfirm = false;
    window.__hint = null;
    if (backConfirmTimer) {
      clearTimeout(backConfirmTimer);
      backConfirmTimer = null;
    }
  }

  function clearCountdownTimer() {
    if (countdownTimer) {
      clearTimeout(countdownTimer);
      countdownTimer = null;
    }
    window.__countdown = null;
    countdownOverlay.style.display = 'none';
    countdownCancel.style.display = 'none';
  }

  registerLifecycleUI({
    clearTimers() {
      clearBackHint();
      paused = false;
    },
    clearCountdown: clearCountdownTimer,
    showHome() {
      resetSafetyChecklist();
      showHomeScreen();
    },
    showSetup() {
      resetSafetyChecklist();
      homeScreen.style.display = 'none';
      if (!startScreen.parentNode) app.appendChild(startScreen);
      startScreen.style.display = 'flex';
      validateSetupState();
    },
  });

  function cancelCountdown() {
    leaveToSetup('cancelCountdown');
  }

  countdownCancel.addEventListener('click', cancelCountdown);

  function abortToHome() {
    clearBackHint();
    logger.addEvent({ type: 'aborted' });
    leaveToHome('abort');
  }
  window.__abortToHome = abortToHome;

  function handleBackAction() {
    if (window.__calibrating) {
      cancelCalibration3D();
      leaveToSetup('calibCancel');
      return;
    }
    if (countdownOverlay.style.display !== 'none') {
      cancelCountdown();
      return;
    }
    const isPlaying = (!startScreen.parentNode || startScreen.style.display === 'none')
      && homeScreen.style.display === 'none'
      && resultsScreen.style.display === 'none';
    if (!isPlaying) return;

    if (!awaitingBackConfirm) {
      paused = true;
      window.__gamePaused = true;
      pauseOverlay.style.display = 'flex';
      awaitingBackConfirm = true;
      window.__hint = 'Paused. Press back again to leave without saving, or P to continue.';
      if (backConfirmTimer) clearTimeout(backConfirmTimer);
      backConfirmTimer = setTimeout(() => {
        awaitingBackConfirm = false;
        window.__hint = null;
        backConfirmTimer = null;
      }, 5000);
      return;
    }

    abortToHome();
  }

  window.addEventListener('keydown', (e) => {
    if (e.key === 'p' || e.key === 'P') {
      paused = !paused;
      window.__gamePaused = paused;
      pauseOverlay.style.display = paused ? 'flex' : 'none';
      if (paused) {
        if (!awaitingBackConfirm) window.__hint = 'Paused';
      } else {
        clearBackHint();
      }
    }
    if (e.key === 'Escape') {
      handleBackAction();
    }
    if (e.key === 's' || e.key === 'S') {
      clearBackHint();
      // End game early
      const st = getActiveGame()?.getState?.() ?? {};
      const ev = new CustomEvent('gameover', { detail: { score: st.score ?? 0, hits: st.hits ?? 0, missed: st.missed ?? 0 } });
      window.dispatchEvent(ev);
    }
  });

  window.addEventListener('hand-cmd', (e) => {
    const cmd = e.detail && e.detail.cmd;
    if (cmd === 'back') {
      handleBackAction();
    } else if (cmd === 'pause') {
      paused = true;
    } else if (cmd === 'resume') {
      paused = false;
      clearBackHint();
    }
  });

  // ---- Game event listeners ----
  window.addEventListener('gameover', (e) => {
    const game = getActiveGame();
    const finished = (e.detail && e.detail.session) ||
      (game && typeof game.onStop === 'function' ? game.onStop() : null);
    const { score = 0, hits = 0, missed = 0 } = e.detail || {};
    const summaryObj = game && typeof game.getResultsSummary === 'function'
      ? game.getResultsSummary(e.detail, finished)
      : { title: 'Session Complete', rows: [{ label: 'Score', value: score }] };
    const rowsHtml = summaryObj.rows.map((r) => `<div style="min-height:56px;display:flex;align-items:center;justify-content:space-between;gap:12px;border-bottom:1px solid rgba(244,241,234,0.2);padding:4px 8px;font-size:18px;"><span>${r.label}</span><strong>${r.value}</strong></div>`).join('');
    const pid = (finished && finished.participantId) || window.__participantId || (isTestMode() ? 'TEST01' : 'UNKNOWN');
    const stamp = formatDateTimeForFile(finished && finished.startTime);
    const baseName = fileBaseName(game?.id || 'fruitSlice', pid, stamp, isTestMode());
    const testSessionBanner = isTestMode() || (finished && finished.config && finished.config.testMode)
      ? `<div style="background:#B02A1E;color:#F4F1EA;padding:0.4em 0.9em;border-radius:6px;font-weight:bold;margin-bottom:0.6rem;">TEST SESSION - not for research data</div>`
      : '';

    const btnStyle = 'font-size:18px; min-height:56px; padding:0.45em 0.9em; margin:0.25rem; cursor:pointer; border:none; border-radius:8px; background:#F4F1EA; color:#1F2A33; font-weight:bold;';
    const choiceStyle = 'font-size:18px; min-height:56px; padding:0.35em 0.75em; cursor:pointer; border:2px solid #F4F1EA; border-radius:8px; background:#2F4858; color:#F4F1EA; font-weight:bold;';
    resultsScreen.style.overflowY = 'auto';
    resultsScreen.style.justifyContent = 'flex-start';
    resultsScreen.style.padding = '0.9rem';
    resultsScreen.style.zIndex = '2500';
    resultsScreen.style.background = 'rgba(31,42,51,0.97)';
    resultsScreen.style.position = 'fixed';
    resultsScreen.style.inset = '0';
    resultsScreen.style.boxSizing = 'border-box';
    resultsScreen.innerHTML = `${testSessionBanner}<div id="bqResultsGrid">
      <div style="text-align:center;">
        <div style="font-size:1.8rem; font-weight:bold; margin-bottom:0.4rem;">${summaryObj.title}</div>
        <div style="font-size:18px; line-height:1.4; text-align:left;">
          ${rowsHtml}
        </div>
      </div>
      <div style="display:flex;flex-direction:column;align-items:center;">
      <div id="comfortPanel" style="background:rgba(31,42,51,0.88);border:2px solid #F4F1EA;border-radius:10px;padding:0.7rem 0.9rem;width:100%;box-sizing:border-box;margin-bottom:0.6rem;font-size:18px;text-align:center;">
        <div style="font-size:20px;font-weight:bold;margin-bottom:0.45rem;">How did the person feel?</div>
        <div style="display:flex;flex-direction:column;gap:0.45rem;align-items:center;">
          <div style="display:flex;flex-wrap:wrap;gap:0.4rem;align-items:center;justify-content:center;">
            <span style="min-width:170px;font-weight:bold;">Dizzy</span>
            <button class="comfort-btn" data-q="dizzy" data-v="None" style="${choiceStyle}">None</button>
            <button class="comfort-btn" data-q="dizzy" data-v="A little" style="${choiceStyle}">A little</button>
            <button class="comfort-btn" data-q="dizzy" data-v="A lot" style="${choiceStyle}">A lot</button>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:0.4rem;align-items:center;justify-content:center;">
            <span style="min-width:170px;font-weight:bold;">Feeling sick</span>
            <button class="comfort-btn" data-q="sick" data-v="None" style="${choiceStyle}">None</button>
            <button class="comfort-btn" data-q="sick" data-v="A little" style="${choiceStyle}">A little</button>
            <button class="comfort-btn" data-q="sick" data-v="A lot" style="${choiceStyle}">A lot</button>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:0.4rem;align-items:center;justify-content:center;">
            <span style="min-width:170px;font-weight:bold;">Tired neck, eyes or arms</span>
            <button class="comfort-btn" data-q="tired" data-v="None" style="${choiceStyle}">None</button>
            <button class="comfort-btn" data-q="tired" data-v="A little" style="${choiceStyle}">A little</button>
            <button class="comfort-btn" data-q="tired" data-v="A lot" style="${choiceStyle}">A lot</button>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:0.4rem;align-items:center;justify-content:center;">
            <span style="min-width:170px;font-weight:bold;">Stopped early?</span>
            <button class="comfort-btn" data-q="stoppedEarly" data-v="No" style="${choiceStyle}">No</button>
            <button class="comfort-btn" data-q="stoppedEarly" data-v="Yes, the person asked" style="${choiceStyle}">Yes, the person asked</button>
            <button class="comfort-btn" data-q="stoppedEarly" data-v="Yes, the helper decided" style="${choiceStyle}">Yes, the helper decided</button>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:0.5rem;align-items:center;justify-content:center;margin-top:0.2rem;width:100%;">
            <input id="comfortNote" type="text" maxlength="140" placeholder="No names please" style="font-size:18px;min-height:56px;padding:0.4em 0.7em;border-radius:6px;border:2px solid #F4F1EA;width:260px;max-width:90%;box-sizing:border-box;" />
            <button id="comfortSkipBtn" style="${choiceStyle}">Skip</button>
          </div>
          <div id="comfortRestMsg" style="display:none;color:#F2C14E;font-weight:bold;font-size:18px;margin-top:0.2rem;">Please let the person rest and tell the supervising physiotherapist.</div>
        </div>
      </div>
      <div style="display:flex; flex-wrap:wrap; justify-content:center; width:100%;">
        <button id="dlJsonBtn" style="${btnStyle}">Download JSON</button>
        <button id="dlCsvTargetsBtn" style="${btnStyle}">Download CSV (targets)</button>
        <button id="dlCsvSummaryBtn" style="${btnStyle}">Download CSV (summary)</button>
        <button id="restartBtn" style="${btnStyle} background:#3FB8AF; color:#1F2A33;">New session</button>
        <button id="resultsBackBtn" style="${btnStyle}">Back to games</button>
      </div>
      </div>
    </div>`;
    resultsScreen.style.display = 'flex';
    hud.style.display = 'none';
    recenterBtn.style.display = 'none';

    const comfort = { dizzy: '', sick: '', tired: '', stoppedEarly: '', note: '' };
    let comfortSkipped = false;
    let downloadedAny = false;

    const dlJsonBtn = document.getElementById('dlJsonBtn');
    const dlCsvTargetsBtn = document.getElementById('dlCsvTargetsBtn');
    const dlCsvSummaryBtn = document.getElementById('dlCsvSummaryBtn');
    const restartBtn = document.getElementById('restartBtn');
    const resultsBackBtn = document.getElementById('resultsBackBtn');
    const comfortNote = document.getElementById('comfortNote');
    const comfortSkipBtn = document.getElementById('comfortSkipBtn');
    const comfortRestMsg = document.getElementById('comfortRestMsg');
    const gatedBtns = [dlJsonBtn, dlCsvTargetsBtn, dlCsvSummaryBtn, restartBtn, resultsBackBtn];

    function syncPostSession() {
      comfort.note = comfortNote ? comfortNote.value.slice(0, 140) : '';
      const payload = comfortSkipped
        ? { dizzy: '', sick: '', tired: '', stoppedEarly: '', note: '' }
        : { ...comfort };
      if (finished) finished.postSession = payload;
    }

    function updateComfortGate() {
      const answeredAll = Boolean(comfort.dizzy && comfort.sick && comfort.tired && comfort.stoppedEarly);
      const ready = comfortSkipped || answeredAll;
      for (const b of gatedBtns) {
        if (!b) continue;
        b.disabled = !ready;
        b.style.opacity = ready ? '1' : '0.45';
        b.style.cursor = ready ? 'pointer' : 'not-allowed';
      }
      if (comfortRestMsg) {
        const anyALot = comfort.dizzy === 'A lot' || comfort.sick === 'A lot' || comfort.tired === 'A lot';
        comfortRestMsg.style.display = anyALot ? 'block' : 'none';
      }
      syncPostSession();
    }
    updateComfortGate();

    resultsScreen.querySelectorAll('.comfort-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const q = btn.getAttribute('data-q');
        const v = btn.getAttribute('data-v');
        if (!q || !v) return;
        comfortSkipped = false;
        comfort[q] = v;
        resultsScreen.querySelectorAll(`.comfort-btn[data-q="${q}"]`).forEach((b) => {
          const sel = b === btn;
          b.style.background = sel ? '#F2C14E' : '#2F4858';
          b.style.color = sel ? '#1F2A33' : '#F4F1EA';
        });
        updateComfortGate();
      });
    });

    if (comfortNote) {
      comfortNote.addEventListener('input', syncPostSession);
    }

    if (comfortSkipBtn) {
      comfortSkipBtn.addEventListener('click', () => {
        comfortSkipped = true;
        updateComfortGate();
      });
    }

    if (dlJsonBtn) {
      dlJsonBtn.addEventListener('click', () => {
        syncPostSession();
        downloadedAny = true;
        const data = finished || { score, hits, missed, participantId: pid, postSession: comfortSkipped ? {} : comfort };
        downloadBlob(`${baseName}.json`, JSON.stringify(data, null, 2), 'application/json');
      });
    }
    if (dlCsvTargetsBtn) {
      dlCsvTargetsBtn.addEventListener('click', () => {
        syncPostSession();
        downloadedAny = true;
        downloadBlob(`${baseName}_targets.csv`, logger.targetsToCSV(finished), 'text/csv');
      });
    }
    if (dlCsvSummaryBtn) {
      dlCsvSummaryBtn.addEventListener('click', () => {
        syncPostSession();
        downloadedAny = true;
        downloadBlob(`${baseName}_summary.csv`, logger.summaryToCSV(finished), 'text/csv');
      });
    }

    function guardLeave(btn, defaultLabel, action) {
      if (!btn) return;
      let armed = false;
      let timer = null;
      btn.addEventListener('click', () => {
        if (!downloadedAny && !armed) {
          armed = true;
          btn.textContent = 'Files not saved. Tap again to leave';
          if (timer) clearTimeout(timer);
          timer = setTimeout(() => {
            armed = false;
            btn.textContent = defaultLabel;
          }, 5000);
          return;
        }
        if (timer) clearTimeout(timer);
        action();
      });
    }

    guardLeave(restartBtn, 'New session', () => {
      leaveToSetup('newSession');
    });

    guardLeave(resultsBackBtn, 'Back to games', () => {
      leaveToHome('resultsBack');
    });
  });

  // Helper to update HUD each frame
  function updateHUD() {
    const game = getActiveGame();
    const state = game && typeof game.getState === 'function' ? game.getState() : null;
    if (!state) return;
    const hudText = typeof game.getHudText === 'function' ? game.getHudText() : { left: '', right: '' };
    const scoreEl = document.getElementById('hudScore');
    const timeEl = document.getElementById('hudTime');
    if (scoreEl) scoreEl.textContent = hudText.left;
    if (timeEl) timeEl.textContent = hudText.right;
  }
  // Hook into game loop via requestAnimationFrame
  function hudLoop() {
    updateHUD();
    requestAnimationFrame(hudLoop);
  }
  hudLoop();

  // ---- Countdown sequence ----
  window.__countdownLength = Number(loadCountdownChoice());

  function startCountdown() {
    if (countdownTimer) {
      clearTimeout(countdownTimer);
      countdownTimer = null;
    }
    const countdownSeconds = typeof window.__countdownLength === 'number'
      ? window.__countdownLength
      : Number(loadCountdownChoice());
    countdownOverlay.style.display = 'flex';
    let seconds = countdownSeconds;
    const tick = () => {
      if (countdownNumber) countdownNumber.textContent = seconds;
      window.__countdown = seconds;
      countdownCancel.style.display = (isTestMode() || seconds > 5) && seconds > 0 ? 'block' : 'none';
      if (seconds === 0) {
        countdownTimer = null;
        window.__countdown = null;
        countdownCancel.style.display = 'none';
        if (typeof window.__logTiming === 'function') window.__logTiming('countdown finished');
        countdownOverlay.style.display = 'none';
        // Auto-recentre on wherever the participant is looking before starting
        window.__autoRecentered = typeof window.recenterHead === 'function';
        if (window.__autoRecentered) window.recenterHead();
        (async () => {
          if (window.__needsCalibration) {
            const res = await runCalibration({
              participantId: window.__participantId || 'P001',
              isTest: isTestMode(),
            });
            if (!res || res.status === 'cancelled') return;
            if (window.__calibResult && window.__sessionMeta) {
              window.__sessionMeta.calibrationMs = window.__calibResult.durationMs;
            }
            if (typeof window.recenterHead === 'function') window.recenterHead();
          }
          // Start actual game
          const game = getActiveGame();
          armWatchdog(game?.id);
          if (game && typeof game.onStart === 'function') game.onStart();
          hud.style.display = 'flex';
          recenterBtn.style.display = 'none';
        })();
        return;
      }
      seconds--;
      countdownTimer = setTimeout(tick, 1000);
    };
    tick();
  }

  // Delegated click handler for Start button
  document.addEventListener('click', async (e) => {
    const btn = e.target && typeof e.target.closest === 'function' ? e.target.closest('#startBtn') : null;
    if (!btn) return;
    if (!validateSetupState()) return;
    const active = getActiveGame();
    window.__needsCalibration = Boolean(active && active.needsLean);
    if (!import.meta.env.VITE_CLINIC && isTestMode()) {
      const sp = new URLSearchParams(window.location.search);
      if (isSimulated() && sp.get('calibtest') !== '1') {
        window.__needsCalibration = false;
      }
      if (sp.get('skipcalib') === '1') {
        window.__needsCalibration = false;
      }
    }
    if (setupNotice) setupNotice.textContent = '';
    requestFullscreenAndLandscape();
    setTimeout(showFullscreenFallbackButton, 200);
    if (typeof window.__logTiming === 'function') window.__logTiming('start click');
    window.__sessionMeta = requireSafetyChecklist
      ? { safetyChecklist: true, safetyConfirmedAt: new Date().toISOString() }
      : { safetyChecklist: false };
    syncActiveGlobals();
    await ensureAppBuilt();
    if (active) await enterGame(active.id);
    startScreen.style.display = 'none';
    startCountdown();
  });

  if (isTestMode() && new URLSearchParams(window.location.search).get('autostart') === '1') {
    if (hasUrlGame) showSetupForGame(urlGameParam);
    const pEl = document.getElementById('participantInput');
    if (pEl) pEl.value = 'TEST01';
    window.__participantId = 'TEST01';
    syncActiveGlobals();
    const startBtnEl = document.getElementById('startBtn');
    if (startBtnEl) setTimeout(() => startBtnEl.click(), 0);
  }
}
