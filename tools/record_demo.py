"""Record the on-screen demo with mss (BitBlt), which is far more stable than
GDI CopyFromScreen or ffmpeg's gdigrab on this machine.

Launches the actor script, records the whole run, then stops.
"""
import os, subprocess, time, sys
import mss
from PIL import Image

ROOT = r"D:\DEEPSEEK\runs\superteam\projects\trace"
OUT = os.path.join(ROOT, "out", "reccap")
ACTOR = os.path.join(ROOT, "tools", "demo-actor.ps1")
DURATION = 165.0
TARGET_W, TARGET_H = 1280, 720

os.makedirs(OUT, exist_ok=True)
for f in os.listdir(OUT):
    os.remove(os.path.join(OUT, f))

# 1) launch the actor in a maximised window
cmd = [
    "powershell", "-NoExit", "-ExecutionPolicy", "Bypass",
    "-Command", f"Start-Sleep 3; & '{ACTOR}'",
]
proc = subprocess.Popen(cmd, creationflags=subprocess.CREATE_NEW_CONSOLE)
print("actor launched, warming up 5s...", flush=True)
time.sleep(5)

# 2) record
n = 0
t0 = time.time()
with mss.MSS() as sct:
    mon = sct.monitors[1]
    while time.time() - t0 < DURATION:
        try:
            shot = sct.grab(mon)
            img = Image.frombytes("RGB", shot.size, shot.bgra, "raw", "BGRX")
            img = img.resize((TARGET_W, TARGET_H), Image.LANCZOS)
            img.save(os.path.join(OUT, f"c-{n:05d}.jpg"), "JPEG", quality=88)
            n += 1
        except Exception as e:
            print("frame error:", e, flush=True)
            time.sleep(0.05)

dur = time.time() - t0
print(f"recorded {n} frames in {dur:.1f}s = {n/dur:.1f} fps", flush=True)

# 3) kill the actor window
try:
    subprocess.run(
        ["powershell", "-Command",
         "Get-Process | Where-Object { $_.MainWindowTitle -eq 'TRACE demo' } | Stop-Process -Force"],
        capture_output=True, timeout=15)
except Exception:
    pass

size = sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT))
print(f"total {size/1024/1024:.1f} MB", flush=True)
