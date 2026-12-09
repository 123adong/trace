"""Record the demo window with PrintWindow (works even when occluded).

PrintWindow grabs the window's own render surface, which sidesteps the screen
capture permission problems that broke BitBlt/gdigrab on this machine.
"""
import ctypes, ctypes.wintypes as wt, time, os, subprocess
from PIL import Image

user32 = ctypes.windll.user32
gdi32 = ctypes.windll.gdi32

ROOT = r"D:\DEEPSEEK\runs\superteam\projects\trace"
OUT = os.path.join(ROOT, "out", "pwcap")
ACTOR = os.path.join(ROOT, "tools", "demo-actor.ps1")
TITLE = "TRACE demo"
DURATION = 168.0
TARGET = (1280, 720)

os.makedirs(OUT, exist_ok=True)
for f in os.listdir(OUT):
    os.remove(os.path.join(OUT, f))


class BITMAPINFOHEADER(ctypes.Structure):
    _fields_ = [("biSize", wt.DWORD), ("biWidth", wt.LONG), ("biHeight", wt.LONG),
                ("biPlanes", wt.WORD), ("biBitCount", wt.WORD), ("biCompression", wt.DWORD),
                ("biSizeImage", wt.DWORD), ("biXPelsPerMeter", wt.LONG),
                ("biYPelsPerMeter", wt.LONG), ("biClrUsed", wt.DWORD), ("biClrImportant", wt.DWORD)]


def grab(hwnd):
    rect = wt.RECT()
    user32.GetClientRect(hwnd, ctypes.byref(rect))
    w, h = rect.right - rect.left, rect.bottom - rect.top
    if w <= 0 or h <= 0:
        return None

    hdc_win = user32.GetWindowDC(hwnd)
    hdc_mem = gdi32.CreateCompatibleDC(hdc_win)
    bmp = gdi32.CreateCompatibleBitmap(hdc_win, w, h)
    gdi32.SelectObject(hdc_mem, bmp)

    ok = user32.PrintWindow(hwnd, hdc_mem, 2)

    bi = BITMAPINFOHEADER()
    bi.biSize = ctypes.sizeof(BITMAPINFOHEADER)
    bi.biWidth, bi.biHeight = w, -h
    bi.biPlanes, bi.biBitCount = 1, 32

    buf = ctypes.create_string_buffer(w * h * 4)
    gdi32.GetDIBits(hdc_mem, bmp, 0, h, buf, ctypes.byref(bi), 0)

    gdi32.DeleteObject(bmp)
    gdi32.DeleteDC(hdc_mem)
    user32.ReleaseDC(hwnd, hdc_win)

    if not ok:
        return None
    return Image.frombuffer("RGBA", (w, h), buf, "raw", "BGRA", 0, 1).convert("RGB")


def fit(img):
    """Letterbox into 1280x720 without distortion."""
    tw, th = TARGET
    iw, ih = img.size
    scale = min(tw / iw, th / ih)
    nw, nh = int(iw * scale), int(ih * scale)
    img = img.resize((nw, nh), Image.LANCZOS)
    canvas = Image.new("RGB", (tw, th), (20, 20, 20))
    canvas.paste(img, ((tw - nw) // 2, (th - nh) // 2))
    return canvas


# clean up any stale window
subprocess.run(["powershell", "-Command",
                f"Get-Process | Where-Object {{ $_.MainWindowTitle -eq '{TITLE}' }} | Stop-Process -Force"],
               capture_output=True)
time.sleep(1)

print("launching actor...", flush=True)
subprocess.Popen(["powershell", "-NoExit", "-ExecutionPolicy", "Bypass",
                  "-Command", f"Start-Sleep 2; & '{ACTOR}'"],
                 creationflags=subprocess.CREATE_NEW_CONSOLE)
time.sleep(2)

hwnd = 0
for _ in range(40):
    hwnd = user32.FindWindowW(None, TITLE)
    if hwnd:
        break
    time.sleep(0.5)

if not hwnd:
    raise SystemExit("window not found")

print(f"hwnd={hwnd}, recording {DURATION}s...", flush=True)

n = 0
t0 = time.time()
while time.time() - t0 < DURATION:
    img = grab(hwnd)
    if img is not None:
        fit(img).save(os.path.join(OUT, f"p-{n:05d}.jpg"), "JPEG", quality=88)
        n += 1
    else:
        time.sleep(0.03)

dur = time.time() - t0
print(f"frames: {n}  in {dur:.1f}s  = {n/dur:.1f} fps", flush=True)

subprocess.run(["powershell", "-Command",
                f"Get-Process | Where-Object {{ $_.MainWindowTitle -eq '{TITLE}' }} | Stop-Process -Force"],
               capture_output=True)

size = sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT))
print(f"total {size/1024/1024:.1f} MB", flush=True)
