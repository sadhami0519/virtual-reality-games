# Manual Tests (Laptop & Regression)

## How to run on the laptop
- [ ] Start the dev server in Terminal 1: `npm run dev`
- [ ] Start the mock hand sender in Terminal 2: `npm run mock`
- [ ] Open the app in Chrome with fast test flags:
  `https://localhost:5173/?debug=1&countdown=3&duration=30`
- [ ] Simulation keys (active when `?sim=1` or after 1.5 s with no `deviceorientation` events):
  - `J` = lean left
  - `L` = lean right
  - `I` = lean forward
  - `K` = lean back
- [ ] Press `F9` (with `?debug=1`) or run `window.__bq.selfCheck()` in Console to inspect diagnostics.

---

## Regression run R1 (Fruit Slice, 5 minutes)
- [ ] Start the game with `npm run mock` running; confirm `Hand tracker: connected` on the setup screen.
- [ ] After countdown (`3 s` with `?countdown=3`), confirm `"Get ready!"` shows during the 5 s warm-up and both hands appear as mittens (teal solid ring left, orange dashed ring right).
- [ ] Normal fruit arc up from behind the dark horizon band (`#2F4858`).
- [ ] A fast mouse sweep (or mock hand movement) pops fruit; cut halves, juice particles, expanding ring, `+10` sprite, and pluck sound all trigger.
- [ ] Score and Time badges appear in both eyes inside the central 70%.
- [ ] Pressing `P` pauses the game and freezes fruit physics and the timer (`remaining` stops counting down).
- [ ] Hiding hands in the mock (keys `1` and `2` in the mock terminal) shows `"Please bring your hands in front of you"` in both eyes and freezes the game.
- [ ] When the session ends (or pressing `S`), the results screen shows Score, Hits, Misses, Accuracy, Mean Reaction Time, Left Hits, Right Hits, and Final Level.
- [ ] All three downloads (`Download JSON`, `Download CSV (targets)`, `Download CSV (summary)`) open cleanly.
- [ ] Targets CSV has both `hit` and `miss` rows, and its hit count matches `hits` in the summary CSV.
- [ ] JSON has `gameId: "fruitSlice"`, `events` (including pause/resume/handLost/levelChange), `handSamples`, and `headSamples`.
- [ ] `?align=1` shows the calibration pattern; arrow keys, `[` `]`, `-` `=`, `X`, and `0` adjust and reset alignment.
- [ ] Zero red errors in the browser Console.

---

## Per-game sections

### Fruit Slice
- (Covered by Regression run R1 above.)

### Lean to the Light
- [ ] Open `https://localhost:5173/?game=leanLight&debug=1&countdown=3&duration=60&sim=1` and select **Lean to the Light** if not pre-selected.
- [ ] Confirm simulation keys (`J` = left, `L` = right, `I` = forward, `K` = back) move the teal lean dot smoothly across the play plane.
- [ ] Hold the dot inside the glowing orange target pad for ~1 s; confirm it turns soft green, fades out, and plays a soft pluck.
- [ ] Confirm the centre pad appears next (`"Now come back to the middle"`), and the following outer pad appears in a different direction.
- [ ] Do nothing for `15 s` on an outer trial; confirm the pad fades out with no penalty or negative sound.
- [ ] Press `P` to pause and confirm the timer and trial progress freeze; press `P` again to resume.
- [ ] Confirm the 3D HUD shows `Reached: N` and `Time: M` in both eyes.
- [ ] When the session ends (or pressing `S`), confirm the results screen displays Reached, Timeouts, Mean Time to Reach, Mean Hold Steadiness, Final Level, and Peak Lean per direction.
- [ ] Download the JSON and confirm it contains `gameId: "leanLight"`, `trial`, `levelChange` (if reached), and `gameSummary` events.
- [ ] Confirm zero red errors in the browser Console.
- [ ] Re-run Regression run **R1 (Fruit Slice)** to confirm Fruit Slice still works unchanged.

---

## How to read a failure

| Symptom | First thing to check |
|---|---|
| Blank or blue screen | Look at the red error banner at the top of the page or open DevTools Console. |
| No hands visible | Check `window.__handStatus` (`?debug=1` or `window.__bq.selfCheck()`) and the `npm run mock` / `tracker.py` terminal. |
| No fruit spawning | Check the `?debug=1` bottom bar for `PausedBy:` (`hand-loss` or `manual`). |
| Wrong or washed-out colours | Test `?light=3.14` (or `?light=1.0`..`6.0`) and check `renderer.outputColorSpace` via `window.__bq.selfCheck()`. |
| Lean stuck at 0 or inverted | Run `window.__bq.selfCheck()` to check `leanMode`, `orientationCount`, `flipx`, `flipy`, and test `?sim=1`. |

---

## Per-game setup and theme
- [ ] Select **Fruit Slice** in the Game picker: confirm the title shows **Fruit Slice**, the about lines (`Trains:`, `Input:`, `Posture:`) appear, Difficulty lists `Auto` + `Level 1`–`Level 6`, and `Favour side`, `Fruit speed`, `Hand mode`, `Session length`, and `Participant ID` are visible (no `Calibrate lean` button).
- [ ] Switch to **Lean to the Light** in the Game picker (without reloading): confirm the title updates to **Lean to the Light**, its about lines appear, Difficulty lists `Auto` + `Level 1`–`Level 5`, `Favour side` / `Fruit speed` / `Hand mode` are hidden, and `Calibrate lean` appears.
- [ ] Set **Fruit Slice** to Level 6, switch to **Lean to the Light**, and confirm **Lean to the Light** has its own saved difficulty (`balanceQuestOpt_leanLight_difficulty`) and does not inherit Level 6.
- [ ] Start **Fruit Slice**: confirm the warm `meadow` background (sky `#8FB0BF`–`#F0D9B5`, sun, drifting clouds, two hill layers, faint play-area outline) is unchanged.
- [ ] Start **Lean to the Light** (`?game=leanLight&sim=1&countdown=3`): confirm the calm `lakeside` background (sky `#4F6F86`–`#A9C1CE`, far hills `#7F9BAA`, no sun/clouds/near hills/outline) and legible pads/dot.
- [ ] Reload the page after selecting **Lean to the Light** and confirm it stays selected (`balanceQuestGame`).

### Runner
- [ ] Open `https://localhost:5173/?game=runner&debug=1&countdown=3&duration=90&sim=1` and check the setup screen shows only Participant ID, Session length, Difficulty (Auto + Levels 1–5), and Calibrate lean, with Runner's description.
- [ ] Confirm the three lane guides converge toward the horizon on the `riverside` background.
- [ ] Use simulation keys (`J` = left, `L` = right) and confirm the marker slides between lanes when lean passes 40%–60% of range, with hysteresis.
- [ ] Catch the warm-up star (lane 2) and incoming stars; confirm they turn green (`#7BC043`) and play a soft pluck.
- [ ] Move to a non-star lane and confirm the missed star fades with no penalty or negative sound.
- [ ] At Level 3 and above, confirm rocks appear in other lanes and hitting one fades both softly with no sound.
- [ ] Confirm nothing in the scene moves except the stars/rocks, marker, and slow clouds.
- [ ] Confirm the 3D HUD shows `Stars: N` and `Time: M` in both eyes, and `P` pauses everything.
- [ ] Confirm the results screen rows and JSON export (`wave`, `levelChange`, `gameSummary` events), and confirm `meadow` (Fruit Slice) and `lakeside` (Lean to the Light) games still work with zero red Console errors.


## Musical Statues
- URL: `?game=musicalStatues&debug=1&countdown=3&duration=90&sim=1`
- Setup screen: verify only Participant ID, Session length, and Difficulty (`Auto` and Levels `1` to `4`) are shown, along with the Musical Statues description.
- Movement simulation: drag the mouse across the screen to move the right hand, or press `M` to toggle an automatic gentle circular hand movement (`M` again stops it).
- Music phase: verify the central circle fills gold (`#F2C14E`), breathes gently, the pentatonic music plays, and the prompt says `"Move your arms gently to the music"`.
- Freeze cue: verify the circle turns steady soft blue (`#7FA7D9`), the music stops with a soft chime, the dark overlay fades in smoothly over ~0.8 s, and the prompt says `"Freeze! Hold still"`.
- Holding still: staying still fills the progress ring around the circle and updates the prompt to `"Well done. Keep holding"`.
- Moving during freeze: moving the hand or head makes the round fail with no negative sound or flash.
- Shared HUD: verify `"Freezes: N"` and `"Time: M"` appear in both eyes.
- No hands visible: with no hand tracked for >0.5 s, verify the game does not pause, shows `"I can't see your hands. Head movement still counts."`, and head stillness still counts.
- Pause: press `P` to pause (music stops, timers freeze) and `P` again to resume.
- Results & JSON: after finishing (or pressing `S`), verify the results screen shows Freezes Passed, Mean Stop Time, Hand/Head Stillness, Music Movement, Hands Visible, and Final Level; download JSON and confirm it contains `round`, `levelChange` (if 10+ rounds with accuracy trigger), and `gameSummary` events.
- Regression: verify no red errors in console/display and that Fruit Slice, Lean to the Light, and Runner still work unchanged.


## Real versus test mode
- **Real mode (default, without `?test=1`, or built with `npm run build:clinic`):**
  - Open `?game=fruitSlice&debug=1&countdown=3&sim=1`: verify `debug` and `countdown` and `sim` are stripped from the URL, no debug overlay appears, and dragging the mouse does not move the hand.
  - Verify the countdown default is `25` seconds (and "Time to put the headset on" offers `15`, `25`, `30` seconds).
  - Verify Participant ID has no default, Start stays disabled with `"Please type the participant number"` when empty or starting with `TEST`, and enables once a valid 1–12 alphanumeric ID not starting with `TEST` is entered.
  - Run `tools/mock-hand-sender.js` and verify incoming mock hand messages are ignored (`window.__handIgnored` increments) and do not move the hands.
  - For lean games without phone sensors, verify Start disables after 3 seconds with `"The phone's movement sensors are not responding. Please check the phone and reload."`
- **Test mode (`?test=1`, non-clinic build):**
  - Open `?test=1&game=fruitSlice&debug=1&sim=1`: verify the `"TEST MODE"` banner is shown on the setup screen, Participant ID defaults to `TEST01` (and any ID is prefixed with `TEST`), countdown defaults to `3` seconds, `?debug=1`, `?countdown=`, mouse hand movement, `M` key (Musical Statues), lean simulation keys, and mock hand sender all work as before.
  - Verify the results screen shows `"TEST SESSION - not for research data"` and downloaded files start with `TEST_`.


## Back and cancel
- **Home screen:** Open without `?game=` and verify cards for all 4 registered games appear with title, Trains/Input/Posture, and `"Set up this game"`. Verify `?game=<id>` skips the home screen.
- **Back to games (setup & results):** Click `"Back to games"` from each game's setup screen and verify it returns to the home screen without starting a session. On the results screen, verify `"Back to games"` appears next to `"New session"` and returns to the home screen.
- **Cancel during countdown:** Start a countdown and click `"Cancel"` (and also test pressing `Esc` or sending `b` from `tracker.py`). Verify the timer clears, `window.__countdown` resets, stereo/fullscreen exits if active, the setup screen returns, and nothing is logged.
- **First and second Esc / `back` during play:** Press `Esc` (or `b` in `tracker.py`) once during play; verify the game pauses and the 3D HUD shows `"Paused. Press back again to leave without saving, or P to continue."` for 5 seconds (and clears after 5 seconds while staying paused). Press `Esc` / `b` a second time within 5 seconds; verify `aborted` is logged, `onStop()` runs, the results screen is NOT shown, and the home screen appears.
- **Tracker keys & report file:** In `tools/tracker.py`, verify the key legend at the bottom, test `p` (pause/resume toggle), `s` (stop), `b` (back), `c` (recenter), `d` (report), and verify `tools/reports/report_<YYYYMMDD_HHMMSS>.json` is created and printed.


## Cancel and helper bar
- **Countdown Cancel:** In test mode (`?test=1`), verify the large `"Cancel"` button at the bottom centre stays visible throughout the countdown and tapping it returns to that game's setup screen with nothing logged. In real mode, verify it is visible while `> 5` seconds remain, hides at `5` seconds remaining, and `Esc` still cancels.
- **Helper bar during play:** Verify taps in the first 2 seconds after the game starts do nothing. After 2 seconds, tap the canvas and verify the top bar appears with `"Pause"`, `"Recenter"`, and `"Back to games"`.
- **Pause / Resume & Recenter:** Tap `"Pause"` and verify time freezes, the button becomes `"Resume"`, and `"Paused"` appears via `window.__hint`; tap `"Resume"` to continue. Tap `"Recenter"` and verify head tracking recenters.
- **Back to games (two taps):** Tap `"Back to games"` once and verify the label changes to `"Tap again to leave"` for 4 seconds; tap it a second time and verify an `aborted` event is logged and it returns to the home screen without showing results.
- **Auto-hide & tap outside:** Verify the helper bar disappears after 5 seconds of inactivity or when tapping outside the bar.


## Tour
- Open with `?test=1`, press `T` to open the test panel, then press `Z` to start the automated tour across every registered game.
- Wait ~2 minutes while each game autostarted with `?autostart=1&countdown=1&duration=25&sim=1&tour=1` runs for 15 seconds with simulated hand/lean inputs.
- Verify every game row in the final Tour Report table says `PASS` with `0` errors, `>= 300` updates, and `> 3` render calls; click `"Copy table"` to copy the TSV results.


## Display check
- Open `?test=1&displaycheck=1` on both the laptop and the phone.
- Confirm the alignment circles are centred in their left and right eye halves with no clipping or black bars.
- Click `"Copy report"` and verify the report includes inner size, `visualViewport` size, `devicePixelRatio`, `screen` size, orientation type, fullscreen state, eye viewport rectangles, renderer pixel ratio, WebGL renderer/max texture size, 5 s average FPS, and user agent.


## Real session polish
- **Loading screen:** Reload and verify the centred `"Loading..."` screen (`#1F2A33` / `#F4F1EA`) appears at startup and clears once `start()` completes.
- **Version label:** Verify `"v0.9.0"` appears at the bottom of the home screen.
- **Safety checklist:** In real mode (or `?test=1&safety=1`), verify `"Before you begin"` shows the 5 checkboxes, Start stays disabled until all 5 are ticked, and the ticks reset on returning to setup.
- **Comfort check & rest message:** On the results screen, verify `"How did the person feel?"` disables downloads, `"New session"`, and `"Back to games"` until all 4 rows are answered or `"Skip"` is pressed. Select `"A lot"` for any symptom and verify `"Please let the person rest and tell the supervising physiotherapist."` appears.
- **Exports:** Download JSON and Summary CSV; verify JSON contains `postSession`, `appVersion`, and `safetyChecklist`, and Summary CSV includes `dizzy`, `sick`, `tired`, `stoppedEarly`, `note`.
- **Download guard:** Before downloading any file, tap `"New session"` or `"Back to games"` and verify it changes to `"Files not saved. Tap again to leave"` for 5 seconds before a second tap leaves.


## Run it twice
- For each of the 4 games (`Fruit Slice`, `Lean to the Light`, `Runner`, `Musical Statues`):
  1. Choose the game -> **Start** -> press `S` -> on the results screen click **New session** -> **Start** again.
  2. Press `Esc` twice to abort to the home screen -> choose a different game -> **Start**.
  3. Return via **Back to games** -> choose the first game again -> **Start**.
- At every step verify: there is exactly one `<canvas>` element in the DOM, no red errors appear, the game's 3D objects are visible, and the timer counts down normally.


## Instruments
- Open any screen with `?test=1` and run `window.__bqInst.sampleFrame().then(console.log)` in DevTools:
  - `verdict === 'ok'`: both eyes are drawn, lit, and symmetric.
  - `blank`: nothing is drawn (uniform colour).
  - `dark`: drawn but almost black (`luma < 25`).
  - `asymmetric`: left and right eye halves differ (`diff > 0.08`).
- Run `window.__bqInst.auditDom()` on any DOM screen:
  - `off-screen`: element extends past the visual viewport (elements inside `overflow-y: auto|scroll` containers are excluded).
  - `small-target`: interactive control (`button`, `input`, `select`, `a`) shorter than `56 px`.
  - `small-text`: text smaller than `18 px`.
- Run `window.__bqInst.census()`, `window.__bqInst.counters()` (counts listeners on `window`, `document`, `document.body`, and `document.documentElement` only), and `window.__bqInst.loopRatio()` (healthy `~1.0`; `> 1.5` indicates duplicate render loops).


## Phone check
- Open `https://<laptop-ip>:5173/?test=1&phonecheck=1` on the phone (takes about 8 minutes).
- Follow Steps 1 to 12 in order; use `"Fix it"` if any tilt axis is reversed.
- At the end, confirm `"READY FOR THE HEADSET"` (or fix any listed items), then tap `"Send to laptop"` or `"Download report"` to save `PhoneCheck_<date-time>.json`.


## Run everything
- Open `https://localhost:5173/?test=1&runall=1` on the laptop or on the phone (or press `U` in test mode) and leave it alone for ~8 minutes. **Keep this browser tab in front** (hidden tabs are throttled by the browser).
- **Watchdog:** If a game fails to set `startTime` or run `< 30` updates within 3 seconds after countdown ends (or throws the same error on 30 consecutive frames), the `"Something went wrong"` fatal screen appears.
- **Phase A (Screens):** Audits home and every setup screen, and checks the 3D background picture.
- **Phase B (Cycles):** Runs 3× 8 s cycles per game, checks for listener/interval/scene/canvas leaks and double loops, switches across all games, and returns to the first game without reloading.
- **Phase C (Results & files):** Runs a 12 s session per game, checks results visibility, no `NaN`/`undefined`/`null`, comfort check gating, and downloaded JSON/CSV contents.
- **Phase D (Navigation):** Tests Cancel button, `Esc` cancel, `Esc` two-press abort, and helper bar / download guard.
- **Phase E (Faults):** Tests hand-loss auto-pause, lean-inactive pause, and slow frames.
- **Phase F (Phone):** Records fullscreen/orientation state on touch+sensor devices.
- Send or download the final `RunAll_<date-time>.json` report when finished.


## Sizes and layout
- In browser DevTools device mode, test the home screen, each setup screen, and the results screen at:
  - `800 x 360` (landscape phone)
  - `1280 x 720` (laptop)
  - `360 x 640` (portrait phone)
- Confirm nothing is clipped horizontally, all screens scroll from the top cleanly, and running `window.__bqInst.auditDom()` on each screen returns `[]` (an empty list).


## Head tracking on the phone
- Hold the phone upright in landscape with the screen facing you (as it sits in the headset):
  - The horizon is level, hills below and sky above, with the play area straight ahead.
  - Turn right: the scene slides left and new scenery appears from the right.
  - Tilt head to the right shoulder: the horizon tilts the opposite way while staying part of a level world.
  - Nod down: more ground appears.
  - Leave the phone still on a table for 30 seconds: the view must not slowly turn.
- Flags to try if something is off:
  - `?orient=0|90|180|270` if the view is rotated or upside down.
  - `?headabs=1` if the view drifts or jitters.
- After updating head orientation math (`bqHeadMathVersion = 2`), run Phone Check steps 3 and 4 again and recalibrate lean (the old calibration is cleared automatically).

## Lean calibration
- Open `?test=1&game=leanLight&calibtest=1&countdown=1&duration=20` and press **Start**.
- The keys `J`, `L`, `I`, `K` move the teal dot.
- Follow the prompts: sit still 4 s, lean left (hold `J`), right (hold `L`), forward (hold `I`), back (hold `K`). Each step ends early after about a second of holding.
- Leaving the keys alone for a lean step shows `"Please lean a little further"` once and then continues with the default range.
- Pressing `Esc` during calibration returns to setup and nothing is saved.
- After calibration completes, the game starts; the JSON session config contains `leanCalibration` with `version: 2`, `participantId`, and `flags`.
