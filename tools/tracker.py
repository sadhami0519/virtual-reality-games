"""
BalanceQuest hand tracker -> plain WebSocket on port 8765.
  python tools/tracker.py                  MediaPipe mode (no gloves)
  python tools/tracker.py --mode color     colour-marker mode (gloves/balls)
  python tools/tracker.py --camera 1       use a different webcam
  python tools/tracker.py --swap           swap left/right if they come out reversed
Preview window keys: q = quit | l or r, then click the marker = calibrate colour (colour mode)
"""
import argparse, asyncio, json, os, sys, threading, time
import cv2
import numpy as np
import websockets

p = argparse.ArgumentParser()
p.add_argument("--mode", choices=["mediapipe", "color"], default="mediapipe")
p.add_argument("--camera", default="auto")
p.add_argument("--port", type=int, default=8765)
p.add_argument("--swap", action="store_true")
args = p.parse_args()

# ---------- WebSocket server (background thread) ----------
clients = set()
loop = asyncio.new_event_loop()

async def handler(ws):
    clients.add(ws)
    print("game connected, clients:", len(clients))
    try:
        async for message in ws:
            try:
                obj = json.loads(message)
            except Exception:
                continue
            if isinstance(obj, dict) and obj.get("type") == "report":
                reports_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "reports")
                os.makedirs(reports_dir, exist_ok=True)
                stamp = time.strftime("%Y%m%d_%H%M%S")
                out_path = os.path.join(reports_dir, f"report_{stamp}.json")
                with open(out_path, "w", encoding="utf-8") as f:
                    json.dump(obj.get("data"), f, indent=2)
                print("saved report:", out_path)
    finally:
        clients.discard(ws)
        print("game disconnected, clients:", len(clients))

async def _broadcast(text):
    for ws in list(clients):
        try:
            await ws.send(text)
        except Exception:
            clients.discard(ws)

def send(obj):
    if clients:
        asyncio.run_coroutine_threadsafe(_broadcast(json.dumps(obj)), loop)

def run_server():
    asyncio.set_event_loop(loop)
    async def main():
        async with websockets.serve(handler, None, args.port):
            await asyncio.Future()
    loop.run_until_complete(main())

threading.Thread(target=run_server, daemon=True).start()

def send_hand(hand, x, y, pinch=False):
    if args.swap:
        hand = "R" if hand == "L" else "L"
    send({"type": "hand", "source": "tracker", "hand": hand,
          "x": round(min(max(x, 0.0), 1.0), 3),
          "y": round(min(max(y, 0.0), 1.0), 3),
          "pinch": bool(pinch), "t": int(time.time() * 1000)})

# ---------- Webcam ----------
backend = cv2.CAP_DSHOW if sys.platform == "win32" else cv2.CAP_ANY

def open_camera(idx):
    c = cv2.VideoCapture(idx, backend)
    c.set(cv2.CAP_PROP_FRAME_WIDTH, 640)
    c.set(cv2.CAP_PROP_FRAME_HEIGHT, 480)
    return c

def probe_cameras():
    found = []
    for idx in range(4):
        c = open_camera(idx)
        if not c.isOpened():
            c.release()
            continue
        brightness = 0.0
        for _ in range(20):
            ok, frm = c.read()
            if ok and frm is not None:
                brightness = float(frm.mean())
        c.release()
        if brightness > 8.0:
            found.append(idx)
    return found

working_cams = []
if str(args.camera).lower() == "auto":
    working_cams = probe_cameras()
    if not working_cams:
        raise SystemExit("Could not find a working webcam (0 to 3). Check the USB cable or close other camera apps.")
    non_zero = [c for c in working_cams if c != 0]
    cam_index = non_zero[0] if non_zero else working_cams[0]
    print(f"Auto-selected camera {cam_index} (working: {working_cams})")
else:
    cam_index = int(args.camera)
    working_cams = [cam_index]

cap = open_camera(cam_index)
if not cap.isOpened():
    raise SystemExit(f"Could not open webcam {cam_index}. Close other apps using it, or try --camera 1")

# ---------- Mode setup ----------
if args.mode == "mediapipe":
    import mediapipe as mp
    mp_hands = mp.solutions.hands
    mp_draw = mp.solutions.drawing_utils
    hands = mp_hands.Hands(max_num_hands=2, model_complexity=0,
                           min_detection_confidence=0.6, min_tracking_confidence=0.5)

# Colour mode: HSV ranges (avoid red, it wraps around in HSV). Defaults: green = left, pink = right.
ranges = {"L": ((40, 80, 60), (80, 255, 255)),
          "R": ((140, 80, 60), (170, 255, 255))}
sample_target = None
last_hsv = None

def on_mouse(event, x, y, flags, param):
    global sample_target
    if event == cv2.EVENT_LBUTTONDOWN and sample_target and last_hsv is not None:
        h, s, v = [int(c) for c in last_hsv[y, x]]
        ranges[sample_target] = ((max(h - 10, 0), max(s - 70, 40), max(v - 70, 40)),
                                 (min(h + 10, 179), 255, 255))
        print("calibrated", sample_target, ranges[sample_target])
        sample_target = None

cv2.namedWindow("tracker")
cv2.setMouseCallback("tracker", on_mouse)
print(f"Tracker running ({args.mode}) on ws://localhost:{args.port}. Press q in the window to quit.")

# ---------- Main loop ----------
while True:
    ok, frame = cap.read()
    if not ok:
        continue
    frame = cv2.flip(frame, 1)          # mirror: your right hand appears on the right

    if args.mode == "mediapipe":
        res = hands.process(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))
        if res.multi_hand_landmarks:
            for lm, hd in zip(res.multi_hand_landmarks, res.multi_handedness):
                hand = "L" if hd.classification[0].label == "Left" else "R"
                pts = lm.landmark
                cx = sum(pts[i].x for i in (0, 5, 9, 13, 17)) / 5    # palm centre
                cy = sum(pts[i].y for i in (0, 5, 9, 13, 17)) / 5
                size = np.hypot(pts[9].x - pts[0].x, pts[9].y - pts[0].y) or 1e-6
                pinch = np.hypot(pts[4].x - pts[8].x, pts[4].y - pts[8].y) / size < 0.25
                send_hand(hand, cx, cy, pinch)
                mp_draw.draw_landmarks(frame, lm, mp_hands.HAND_CONNECTIONS)
    else:
        hsv = cv2.cvtColor(frame, cv2.COLOR_BGR2HSV)
        last_hsv = hsv
        h, w = frame.shape[:2]
        for hand, (lo, hi) in ranges.items():
            mask = cv2.inRange(hsv, np.array(lo), np.array(hi))
            mask = cv2.dilate(cv2.erode(mask, None, iterations=2), None, iterations=2)
            cnts, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
            if not cnts:
                continue
            c = max(cnts, key=cv2.contourArea)
            if cv2.contourArea(c) < 400:
                continue
            m = cv2.moments(c)
            cx, cy = m["m10"] / m["m00"], m["m01"] / m["m00"]
            send_hand(hand, cx / w, cy / h)
            cv2.circle(frame, (int(cx), int(cy)), 12, (0, 255, 255), 2)

    cv2.putText(frame, f"{args.mode} | game connected: {len(clients)}", (10, 24),
                cv2.FONT_HERSHEY_SIMPLEX, 0.6, (0, 255, 0), 2)
    cv2.putText(frame, "Keys: p=pause/resume s=stop b=back c=recenter d=report n=next cam l/r=calib q=quit",
                (10, frame.shape[0] - 12), cv2.FONT_HERSHEY_SIMPLEX, 0.42, (240, 240, 240), 1)
    cv2.imshow("tracker", frame)
    k = cv2.waitKey(1) & 0xFF
    if k == ord("q"):
        break
    if k == ord("l"):
        sample_target = "L"; print("Click the LEFT marker in the window")
    if k == ord("r"):
        sample_target = "R"; print("Click the RIGHT marker in the window")
    if k == ord("p"):
        paused_cmd = not globals().get("_paused_cmd", False)
        globals()["_paused_cmd"] = paused_cmd
        send({"type": "cmd", "cmd": "pause" if paused_cmd else "resume"})
    if k == ord("s"):
        send({"type": "cmd", "cmd": "stop"})
    if k == ord("b"):
        send({"type": "cmd", "cmd": "back"})
    if k == ord("c"):
        send({"type": "cmd", "cmd": "recenter"})
    if k == ord("d"):
        send({"type": "cmd", "cmd": "report"})
    if k == ord("n"):
        if len(working_cams) <= 1:
            probed = probe_cameras()
            if probed:
                working_cams = probed
        if len(working_cams) > 1:
            pos = working_cams.index(cam_index) if cam_index in working_cams else -1
            next_idx = working_cams[(pos + 1) % len(working_cams)]
            cap.release()
            cam_index = next_idx
            cap = open_camera(cam_index)
            print("Switched to camera", cam_index)

cap.release()
cv2.destroyAllWindows()
