"""Connects to the tracker's WebSocket and checks the hand messages. Usage: python tools/test_ws_client.py [seconds]"""
import asyncio, json, sys, time
import websockets

SECONDS = float(sys.argv[1]) if len(sys.argv) > 1 else 8.0
URL = "ws://localhost:8765"

async def main():
    counts = {"L": 0, "R": 0}
    xs = {"L": [], "R": []}
    ys = {"L": [], "R": []}
    bad = 0
    try:
        async with websockets.connect(URL) as ws:
            print(f"Connected to {URL}. Hold your hands in front of the webcam for {SECONDS:.0f} s...")
            end = time.time() + SECONDS
            while time.time() < end:
                try:
                    raw = await asyncio.wait_for(ws.recv(), timeout=1.0)
                except asyncio.TimeoutError:
                    continue
                try:
                    m = json.loads(raw)
                    ok = (m.get("type") == "hand" and m.get("hand") in ("L", "R")
                          and 0.0 <= m["x"] <= 1.0 and 0.0 <= m["y"] <= 1.0
                          and isinstance(m.get("t"), int))
                except Exception:
                    ok = False
                if not ok:
                    bad += 1
                    continue
                h = m["hand"]
                counts[h] += 1
                xs[h].append(m["x"])
                ys[h].append(m["y"])
    except Exception as e:
        print("FAIL: could not connect or read:", repr(e))
        return
    total = counts["L"] + counts["R"]
    for h in ("L", "R"):
        if counts[h]:
            print(f"{h}: {counts[h]} msgs ({counts[h]/SECONDS:.1f}/s)  x {min(xs[h]):.2f}-{max(xs[h]):.2f}  y {min(ys[h]):.2f}-{max(ys[h]):.2f}")
        else:
            print(f"{h}: 0 msgs")
    print(f"malformed: {bad}")
    print("RESULT:", "PASS (hand data is flowing)" if total > 0 and bad == 0 else "FAIL (no valid hand data)")

asyncio.run(main())
