# Clinic Session Guide (Student Helper)

Use this checklist before and during every participant session.

---

## 1. Room & Equipment Setup
- **Chair:** Place a sturdy chair with back support in a clear area.
- **Helper position:** Sit right beside the participant so you can steady them or remove the headset at any time.
- **Webcam:** Position the laptop webcam ~1–1.5 m in front of the participant so both hands stay in view when reaching.
- **Lighting:** Use even, glare-free room lighting (avoid bright windows directly behind the participant).
- **Phone & Headset:** Wipe the phone screen, check battery (>30%), and set screen brightness high and auto-rotate on.

---

## 2. Exact Start-Up Steps
1. **Start the laptop web server [local web service]:** Open a terminal in the project folder and run `npm run clinic`. Note the `https://` network address shown on screen.
2. **Start the camera program [hand tracker]:** In a second terminal, activate the Python environment and run `python tools/tracker.py`. Leave the preview window open on the laptop.
3. **Open the link on the phone:** Open the `https://` address in the phone browser (accept the self-signed certificate warning if shown). Hold the phone sideways (landscape).
4. **Set up the session:**
   - Choose the game on the home screen.
   - Enter the anonymous **Participant ID** (never use a real name; do not start with `TEST`).
   - Choose **Session length** and **Difficulty**, then tick all 5 items in **Before you begin**.
5. **Countdown (25 seconds):** Tap **Start** (accept motion-sensor permission if asked), place the phone into the headset, and help the participant put the headset on comfortably before the countdown reaches 0.

---

## 3. Helper Keys in the Laptop Camera Window
Click the `tracker` camera window on the laptop to use these keys:
- **`p`**: Pause or resume the game
- **`c`**: Recenter [reset straight-ahead view] if the picture drifts sideways
- **`b`**: Back (first press pauses and asks to confirm; second press within 5 seconds leaves without saving)
- **`s`**: Stop the session early and open the results screen
- **`d`**: Save a technical check file (`report_*.json`) if something behaves strangely
- **`q`**: Quit the camera program after the session

*(You can also tap the phone screen during play to open the top bar with Pause, Recenter, and Back to games.)*

---

## 4. Safety Rules
- **Seated first:** Keep participants seated unless the supervising physiotherapist has cleared standing with support.
- **Stop immediately** if the participant feels dizzy, nauseous, uncomfortable, or asks to stop.
- **Never leave the participant unattended** while wearing the headset.

---

## 5. Saving the Files
1. When the session ends, complete the **How did the person feel?** check on the phone (or tap **Skip** if appropriate).
2. Tap **Download JSON** [full session record] and **Download CSV (summary)** (plus **Download CSV (targets)** for Fruit Slice).
3. Only after saving, tap **New session** or **Back to games**.

---

## 6. If Something Goes Wrong
- **"The phone's movement sensors are not responding":** Check the address starts with `https://`, turn the phone sideways, and reload the page.
- **Hands not moving on screen:** Check the `tracker` window shows `game connected: 1` and both hands are visible inside the camera frame.
- **"Please turn your phone sideways":** Rotate the phone to landscape; the picture returns automatically.
- **Screen looks frozen or shows an error:** Tap **Back to games**, note what happened, press `d` in the camera window if connected, and tell the technical team.
