# Live Checks (Hardware, Phone & Headset)

## Tracker and webcam
- [ ] Confirm webcam index (`--camera 0` or `--camera 1` on `tools/tracker.py`).
- [ ] Confirm left/right hands are not swapped (fix with `?swap=1` or `--swap`).
- [ ] Confirm horizontal mirror direction feels natural (fix with `?mirror=1`).
- [ ] Verify hand reach covers all screen corners and far-edge apex columns.
- [ ] Check tracker calibration range (`xMin/xMax`, `yMin/yMax` in `handInput.js`).
- [ ] Check perceived latency between real hand movement and on-screen mitten.
- [ ] Test under room lighting conditions; verify glove/colour mode (`--mode color`) if MediaPipe struggles.

## Phone and headset
- [ ] Align left/right eye views using `?align=1` (arrow keys, `[` `]`, `-` `=`, `X`, `0`, saved in `fruitSliceAlign`).
- [ ] Check lens focus and inter-pupillary distance comfort.
- [ ] Test with eyeglasses on inside the headset.
- [ ] Check head strap comfort and phone fit/retention in the headset.
- [ ] Verify address bar hides / fullscreen behaviour (`resize`, `visualViewport` handling).
- [ ] Verify Web Audio sound plays on the phone after tapping `Start`.
- [ ] Check FPS on the phone (`?debug=1` bottom bar).
- [ ] Verify JSON and CSV Blob downloads save cleanly on Android Chrome.

## Sensors
- [ ] Confirm leaning left produces a negative `x` (`getLean().x < 0`); fix with `?flipx=1` if inverted.
- [ ] Confirm leaning forward produces a positive `y` (`getLean().y > 0`); fix with `?flipy=1` if inverted.
- [ ] Confirm sensor axes work in both landscape orientations.
- [ ] Verify 5-step lean calibration ranges (`4°–20°`) feel comfortable and repeatable.

## Comfort and safety
- [ ] Check for any dizziness or motion sickness during head tracking.
- [ ] Confirm countdown length (`25 s` default, `?countdown=`) gives older adults enough time to put the headset on.
- [ ] Confirm session length (`3` / `5` / `10` min, `?duration=`) is appropriate.
- [ ] Confirm seated safety protocol with the physiotherapist (including `> 30°` emergency cutoff).

## Visual
- [ ] Confirm far-edge fruit (`±1.0 m`) are visible inside the lens sweet spot.
- [ ] Check hit radius feel at Level 6 (`fruitRadius = 0.10 m`).
- [ ] Check brightness and text contrast on the phone screen (`?light=`, `?handtint=`).

## Lean to the Light (live phone & headset)
- [ ] Confirm lean direction signs on the real phone (`?flipx=1` for left/right, `?flipy=1` for forward/back).
- [ ] Verify comfortable lean ranges (`4°–20°`) after real 5-step calibration on the setup screen.
- [ ] Check whether target positions (`targetFraction` `0.50`–`0.90`, `ll_w`, `ll_h`) feel reachable for older adults.
- [ ] Test the `30°` safety cut-off in practice (`"Please sit back and relax"` appears and timers freeze).
- [ ] Check readability of the target pads, progress ring, teal dot, and prompt text inside the headset.

## Runner (live phone & headset)
- [ ] Confirm sideways lean sign on the real phone for lane direction (`?flipx=1` if left/right are swapped).
- [ ] Verify comfortable-range calibration and whether the `0.40`–`0.60` lane thresholds feel reachable for older adults.
- [ ] Check motion comfort during object approach (`speed` `0.45`–`0.85 m/s`).
- [ ] Check readability of the 5-point star and rounded hexagonal rock in the headset.
- [ ] Confirm whether the pace feels calm and verify contrast of star and rock against the `riverside` background.


## Musical Statues
- Do the speed thresholds (0.20 down to 0.12 normalised units/s for hands, 8 deg/s for head) cleanly separate intentional stillness from movement for older adults and for participants with tremor? (Tune with `?headThreshold=` and difficulty level.)
- Does the webcam reliably see both hands during seated arm movements?
- Is the music volume comfortable on the phone (`?vol=0..1`) and is the freeze chime/visual cue immediately clear?
- Is the dusk theme (`#3B4B6E` / `#9C8FA6` / `#4E5C7E` / `#2A3446`) comfortable and readable inside the headset?
- Confirm the seated protocol and helper positioning with the physiotherapist before standing or higher-range trials.


## How the helper controls a session from the laptop
- In the `tools/tracker.py` preview window:
  - `p`: pause or resume the active session
  - `s`: stop the session and show the results screen
  - `b`: back (cancel during countdown; first press pauses with 5 s confirmation hint during play, second press aborts to home screen)
  - `c`: recenter head tracking
  - `d`: save a diagnostic report JSON to `tools/reports/report_<YYYYMMDD_HHMMSS>.json`
  - `l` / `r`: colour-marker calibration (colour mode only)
  - `q`: quit the tracker


## Phone display & performance checks
- Full screen: tapping Start enters fullscreen and locks landscape (or shows `"Tap for full screen"` if browser requires another tap).
- Portrait guard: holding the phone upright shows `"Please turn your phone sideways"` and pauses rendering without pausing the game timer; turning sideways resumes cleanly.
- Performance stepping: on slower phones, verify `perf.js` steps pixel ratio (`1.0` -> `0.75`) and `scenery.setLite(true)` if frame time stays above 22 ms, keeping FPS smooth without stepping back up.
- Framing: verify no black bars, no clipped HUD badges, and nothing cut off at the edges.


## Phone check before first clinic use
- Open `https://<laptop-ip>:5173/?test=1&phonecheck=1` on the clinic phone (~8 minutes).
- Verify `"READY FOR THE HEADSET"` and save/send the `PhoneCheck_<date-time>.json` report before using the phone with participants.


## Head tracking on the phone
- Verify upright landscape view is level (sky above, hills/ground below, play area centred) before placing phone into headset.
- Verify turning right, tilting toward right shoulder, nodding down, and 30 s stillness on a table behave without drift or inverted axes; test `?orient=` or `?headabs=1` if needed.
- Re-run Phone Check steps 3 and 4 and recalibrate lean (`bqHeadMathVersion = 2` clears old calibration).

## Lean calibration on the real phone
- Prompts are readable and heard through the headset.
- The dot moves the right way (leaning left moves it left).
- The ranges feel comfortable for an older adult, and the whole calibration takes about 40 to 60 seconds.
