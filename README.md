# Balance Quest

A low-cost phone-VR balance and upper-limb movement trainer built for seated and supervised rehabilitation **feasibility studies**.  
**No medical claims:** this software is an engineering prototype for research and feasibility evaluation, not a certified medical device.

---

## Quick Start for Developers

### 1. Web App
```bash
npm install
npm run dev
```
Open the `https://` Network URL printed by Vite (e.g. `https://<laptop-ip>:5173/?test=1`) on the phone or laptop. HTTPS is required for phone `DeviceOrientationEvent` motion sensors.

### 2. Python Hand Tracker (`tools/tracker.py`)
Create a Python 3.12 virtual environment and install the pinned packages:
```bash
python -m venv tools/venv
tools\venv\Scripts\activate
pip install numpy==1.26.4 mediapipe==0.10.14 opencv-contrib-python==4.10.0.84 websockets
```
Run the tracker:
```bash
python tools/tracker.py
```

### 3. Automated Checks
```bash
npm run smoke
npm run build
```

---

## Test Mode vs. Real Mode & Clinic Build

- **Real mode (default):** Runs when `?test=1` is absent. On boot (`src/core/boot.js`), any non-allowlisted URL parameters are stripped via `history.replaceState`. Requires an explicit Participant ID (1–12 alphanumeric characters, never starting with `TEST`), enforces the 5-item safety checklist, defaults countdown to `25` s, rejects non-`tracker` WebSocket hand messages, disables mouse/keyboard simulation, and disables Start if phone orientation sensors do not respond within 3 s (for lean games).
- **Test mode (`?test=1`):** Persisted in `sessionStorage.bqTest` (cleared with `?test=0`). Unlocks `?debug=1`, simulation fallbacks (`M` key, `I/J/K/L`, mouse drag), mock hand sender, `TEST_` filename prefix, and dynamically loads `src/test/testTools.js` (`T` panel, `H/G/W/F/N/Y/Z` keys) and `src/test/displayCheck.js` (`?displaycheck=1`).
- **Clinic build (`npm run clinic`):** Builds with `--mode clinic` (`.env.clinic` sets `VITE_CLINIC=1`), completely tree-shaking out `src/test/*` and disabling test mode even if `?test=1` is passed, then serves the production bundle over HTTPS + `/ws` proxy on port `4173`.

---

## URL Parameters

Parameters marked **Always** are kept in real mode (`ALWAYS_ALLOWED` in `src/core/modeLogic.js`). All other parameters require `?test=1`.

| Parameter | Allowed Values | Default | Scope / Games |
|---|---|---|---|
| `game` | Registered game ID (`fruitSlice`, `leanLight`, `runner`, `musicalStatues`) | Home screen (no game) | Always (all games) |
| `pid` | 1–12 alphanumeric chars (no `TEST` prefix in real mode) | Empty (real) / `TEST01` (test) | Always (all games) |
| `align` | `1` (show alignment pattern) | `0` | Always (stereo) |
| `flipx` | `0`, `1`, `true` | `false` (saved in `localStorage`) | Always (`leanLight`, `runner`) |
| `flipy` | `0`, `1`, `true` | `false` (saved in `localStorage`) | Always (`leanLight`, `runner`) |
| `mirror` | `1`, `true` | `false` | Always (hand tracking) |
| `swap` | `1`, `true` | `false` | Always (hand tracking) |
| `vol` | `0` to `1` | `0.5` (`audio.js`) / `0.2` (`music.js`) | Always (audio / `musicalStatues`) |
| `test` | `1` (enable test mode), `0` (clear) | `0` | Always (ignored in clinic build) |
| `debug` | `1` (or present) | Off | Test only (all) |
| `countdown` | `0` to `30` (seconds) | `25` (real) / `3` (test) | Test only (all) |
| `duration` | `10` to `600` (seconds) | `300` (or UI choice) | Test only (all) |
| `level` | `1` to game max (`4`, `5`, or `6`) | `auto` | Test only (all) |
| `startlevel` | `1` to game max | `2` | Test only (all) |
| `adapt` | `0` (disable adaptation) | On | Test only (all) |
| `speed` | `gentle`, `mixed`, `arcade` | `gentle` | Test only (`fruitSlice`) |
| `mode` | `touch`, `slice` | `touch` | Test only (`fruitSlice`) |
| `favour` | `none`, `left`, `right` | `none` | Test only (`fruitSlice`) |
| `fruit` | `apple`, `orange`, `banana`, `watermelon` | Random | Test only (`fruitSlice`) |
| `light` | `0.5` to `6` | `Math.PI` | Test only (`fruitSlice`) |
| `handtint` | `0.2` to `1.0` | `0.45` | Test only (`fruitSlice`) |
| `ws` | WebSocket URL string | `wss(s)://<host>/ws` | Test only (hand tracking) |
| `sim` | `1`, `true` | Off (auto after 1.5 s in test) | Test only (`leanLight`, `runner`) |
| `autostart` | `1` | Off | Test only (all) |
| `safety` | `1` (force safety checklist in test) | Off in test / On in real | Test only (all) |
| `displaycheck` | `1` (show display report overlay) | Off | Test only (stereo) |
| `ll_w`, `ll_h` | `0.2..1.2`, `0.15..0.8` (m) | `0.55`, `0.32` | Test only (`leanLight`) |
| `ll_pad` | `0.05..0.3` (m) | `0.12` | Test only (`leanLight`) |
| `ll_ctol`, `ll_chold` | `0.05..0.5`, `0.1..3.0` | `0.20`, `0.6` | Test only (`leanLight`) |
| `ll_wait`, `ll_warmup` | `3..60` (s), `0..5` | `15`, `1` | Test only (`leanLight`) |
| `rn_lane`, `rn_y` | `0.25..0.9`, `-0.45..0.2` (m) | `0.5`, `-0.15` | Test only (`runner`) |
| `rn_spawnz`, `rn_markerz` | `-8..-2`, `-2..-0.8` (m) | `-4.0`, `-1.2` | Test only (`runner`) |
| `rn_hyst`, `rn_stable`, `rn_smooth` | `0.02..0.25`, `100..1000`, `2..20` | `0.10`, `300`, `8` | Test only (`runner`) |
| `rn_maxwaves`, `rn_warmup` | `1..2`, `0..3` | `2`, `1` | Test only (`runner`) |
| `handAlpha`, `headAlpha` | `0.05..1.0` | `0.3`, `0.3` | Test only (`musicalStatues`) |
| `headThreshold` | `1..60` (deg/s) | `8` | Test only (`musicalStatues`) |
| `stableSeconds`, `allowedMovingFraction` | `0.1..2.0` (s), `0..0.5` | `0.5`, `0.10` | Test only (`musicalStatues`) |
| `minMusicActivity`, `visibleSeconds` | `0.01..1.0`, `0.1..3.0` | `0.12`, `0.5` | Test only (`musicalStatues`) |
| `warmupRounds`, `overlayOpacity` | `0..3`, `0..0.8` | `1`, `0.35` | Test only (`musicalStatues`) |

---

## Tracker Command Options & Preview Keys

```bash
python tools/tracker.py [--mode mediapipe|color] [--camera 0] [--port 8765] [--swap]
```
- `--mode`: `mediapipe` (bare hands, default) or `color` (coloured markers/gloves).
- `--camera`: Webcam index (`0` default).
- `--port`: WebSocket port (`8765` default).
- `--swap`: Swap `L` and `R` hand labels.

**Preview window keys:**
- `p`: Pause / resume toggle
- `s`: Stop session and show results
- `b`: Back (cancel countdown, or 2-press abort during play)
- `c`: Recenter head pose
- `d`: Request diagnostic report (saved to `tools/reports/report_<YYYYMMDD_HHMMSS>.json`)
- `l` / `r`: Click to calibrate Left / Right marker (`color` mode)
- `q`: Quit tracker

---

## Folder Layout

```text
src/
  main.js                 App entry, boot order, render loop, watchdog
  ui.js                   Home, setup, safety checklist, countdown, comfort check, results
  core/
    boot.js, mode.js, modeLogic.js   Test vs. real mode & URL filtering
    renderer.js, stereo.js, alignment.js, scenery.js, hud3d.js, perf.js
    head.js, lean.js, handInput.js, hands.js, audio.js, effects.js
    gameRegistry.js, adapt.js, logger.js, params.js, diagnostics.js
    bootGuard.js, helperBar.js, version.js
  games/
    _template/index.js    Template for new games
    fruitSlice/           index.js, game.js, fruits.js, difficulty.js
    leanLight/            index.js, game.js, logic.js
    runner/               index.js, game.js, logic.js
    musicalStatues/       index.js, game.js, logic.js, music.js
  test/                   Loaded in test mode only (excluded from clinic build)
    testTools.js, tour.js, displayCheck.js
tools/
  tracker.py              Webcam hand tracker & laptop operator console
  mock-hand-sender.js     Synthetic WebSocket hand generator (test mode)
  smoke.mjs               Node automated logic & registry smoke tests
```

---

## How to Add a New Game

1. Copy `src/games/_template/index.js` into `src/games/<yourGame>/index.js` and import it in `src/main.js`.
2. Register with `registerGame(def)` providing:
   - `id`, `title`, `needsHands`, `needsLean`
   - `setup: { controls: [...], difficultyLevels: N }`
   - `about: { trains, input, posture }`
   - `theme` (`'meadow'`, `'lakeside'`, `'riverside'`, or `'dusk'`)
   - Lifecycle: `init(scene, camera, ctx)`, `update(dt)`, `getState()`, `getHudText()`, `reset()`, `onStart()`, `onStop()`, `getResultsSummary()`
3. Keep all tunable constants in a `CONFIG` object read via `getParam` / `getFlag`, put pure math/adaptation rules in `logic.js`, and append test steps to `MANUAL_TESTS.md` and clinical checks to `LIVE_CHECKS.md`.

---

## Logged Data Fields

- **Common (`logger.js`):** `sessionId`, `gameId`, `participantId`, `startTime`, `deviceInfo`, `config` (including `testMode`, `dataSource`, `appVersion`, `buildDate`, `safetyChecklist`, `safetyConfirmedAt`), `handSamples` (`[t, hand, x, y]` at ~30 Hz), `headSamples` (`[t, yaw, pitch, roll]` at ~10 Hz), `events` (`pause`, `resume`, `handLostStart`, `handLostEnd`, `perfStep`, `aborted`, `levelChange`, `gameSummary`), `postSession` (`dizzy`, `sick`, `tired`, `stoppedEarly`, `note`), and `summary`.
- **`fruitSlice`:** `targets` (`fruitType`, `speedClass`, `spawnTime`, `spawnX`, `spawnY`, `apexX`, `apexY`, `side`, `outcome`, `reactionTimeMs`, `hitHand`, `hitX`, `hitY`) + `targetsToCSV` / `summaryToCSV`.
- **`leanLight`:** `trial` events (`trialIndex`, `level`, `kind`, `direction`, `outcome`, `reachMs`, `totalMs`, `holdMeanError`, `holdPathLength`, `peakFraction`).
- **`runner`:** `wave` events (`waveIndex`, `level`, `starLane`, `rockLanes`, `outcome`, `decisionMs`, `peakLean`, `laneChanges`).
- **`musicalStatues`:** `round` events (`roundIndex`, `level`, `musicSeconds`, `freezeSeconds`, `handsVisible`, `handStopLatency`, `handMovingFraction`, `headStopLatency`, `headMovingFraction`, `musicActivityHand`, `musicActivityHead`, `success`).

---

## Known Limits

- Head lean is a **proxy** for seated/standing trunk weight shift and does not measure centre of pressure.
- Webcam hand tracking depends on even room lighting, camera framing, and hand visibility.
- Cardboard/phone VR viewers have fixed optics and field-of-view limits compared to dedicated headsets.
- Only anonymous participant IDs are stored; avoid entering names in any note field.

---

## Troubleshooting

| Symptom | First Thing to Check |
|---|---|
| Phone sensors not responding | Confirm URL starts with `https://`, grant motion permission, and tap Start on phone. |
| Hand tracker shows `disconnected` | Check `python tools/tracker.py` is running on port `8765` and phone/laptop are on the same network. |
| Blank or squashed stereo view | Ensure phone is rotated to landscape and reload; run `?test=1&displaycheck=1` to inspect viewports. |
| Mock sender moves nothing | Mock hand messages are ignored in real mode; add `?test=1` (non-clinic build only). |
| Low frame rate on phone | `perf.js` automatically steps pixel ratio (`1.0` -> `0.75`) and `scenery.setLite(true)` after 22 ms avg frame time. |
