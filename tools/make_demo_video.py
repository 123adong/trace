"""Build the demo video with per-line typing animation.

Source of truth: the REAL captured CLI output in out/capture/*.txt.
Nothing is invented — this script only decides *when* each line appears.

Output: out/trace-demo.mp4  (1280x720, narration muxed)
"""
import os, re, subprocess, textwrap
from PIL import Image, ImageDraw, ImageFont

W, H = 1280, 720
FPS = 12                      # low fps is fine for mostly-static frames, keeps size small
BG = (30, 30, 30)
BAR = (45, 45, 45)
FG = (212, 212, 212)
DIM = (110, 110, 110)
GREEN = (78, 201, 176)
RED = (244, 135, 113)
BLUE = (86, 156, 214)
YELLOW = (214, 214, 160)
GREY = (133, 133, 133)
WHITE = (240, 240, 240)

FF = r"C:\Users\xdh22\AppData\Local\Programs\Python\Python310\lib\site-packages\imageio_ffmpeg\binaries\ffmpeg-win-x86_64-v9.0.2.exe"
FONT_PATH = next((p for p in [r"C:\Windows\Fonts\consola.ttf", r"C:\Windows\Fonts\cour.ttf"]
                  if os.path.exists(p)), None)
if not FONT_PATH:
    raise SystemExit("no monospace font")

OUT = "out/frames"
os.makedirs(OUT, exist_ok=True)
for f in os.listdir(OUT):
    if f.startswith("f-"):
        os.remove(os.path.join(OUT, f))


def font(sz):
    return ImageFont.truetype(FONT_PATH, sz)


def clean(s):
    s = s.replace("\u2014", "-").replace("\u2013", "-").replace("\u00b7", "|")
    s = s.replace("**", "").replace("`", "")
    s = s.replace("\u2019", "'").replace("\u201c", '"').replace("\u201d", '"')
    s = re.sub(r"^#+\s*", "", s)
    s = re.sub(r"^-{3,}\s*$", "", s)
    s = re.sub(r"(?<!\w)_([^_]+)_(?!\w)", r"\1", s)
    return s


def line_color(s):
    t = s.strip()
    if t.startswith("$ "):
        return GREEN
    if "PROCEED" in t:
        return GREEN
    if "CAUTION" in t or "AVOID" in t:
        return RED
    if "[HIGH]" in t or "below floor" in t:
        return RED
    if "[INFO]" in t or "[UNKNOWN]" in t:
        return BLUE
    if t.startswith("|"):
        return YELLOW if "r00" in t else FG
    if t.startswith("..."):
        return DIM
    return FG


def new_canvas(title):
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, W, 36], fill=BAR)
    d.text((16, 9), title, font=font(15), fill=GREY)
    d.text((W - 72, 9), "TRACE", font=font(15), fill=GREEN)
    return img, d


class Timeline:
    """Collects (image, seconds) pairs and writes them as numbered frames."""
    def __init__(self):
        self.n = 0
        self.entries = []

    def add(self, img, secs):
        p = os.path.join(OUT, f"f-{self.n:05d}.png")
        img.save(p)
        self.entries.append((p, secs))
        self.n += 1


TL = Timeline()


def scene_static(title, draw_fn, secs):
    img, d = new_canvas(title)
    draw_fn(d)
    TL.add(img, secs)


def scene_typing(title, lines, total_secs, x=28, y=58, lh=23, size=17, max_chars=98, gap_after=None):
    """Reveal one line at a time across total_secs."""
    prepared = []
    for raw in lines:
        raw = clean(raw)
        if raw.strip() == "":
            prepared.append([""])
            continue
        prepared.append(textwrap.wrap(raw, max_chars) or [""])

    flat = []
    for chunks in prepared:
        for c in chunks:
            flat.append(c)

    n = len(flat)
    if n == 0:
        n = 1
    per = total_secs / n

    for i in range(n):
        img, d = new_canvas(title)
        yy = y
        for j in range(i + 1):
            s = flat[j]
            if s == "":
                yy += lh // 2
                continue
            d.text((x, yy), s, font=font(size), fill=line_color(s))
            yy += lh
        TL.add(img, per)


# ---------------------------------------------------------------- 1: title (18s)
def t1(d):
    d.text((28, 58), "$ ", font=font(17), fill=GREEN)
    d.text((60, 58), "# TRACE - grounded token intelligence", font=font(17), fill=DIM)
    d.text((28, 118), "Every number carries a receipt pointing at", font=font(27), fill=WHITE)
    d.text((28, 160), "the exact CoinGecko call that produced it.", font=font(27), fill=WHITE)
    d.text((28, 240), "Solana  |  CoinGecko onchain API  |  Node 18+  |  zero dependencies",
           font=font(16), fill=GREY)
scene_static("Terminal", t1, 18)

# ---------------------------------------------------------------- 2: the rule (31s)
rule_lines = [
    "// render.js - the rule that makes grounding structural",
    "",
    "for (const s of result.signals) {",
    "  if (!s.receipts.length && s.severity !== 'unknown') {",
    "    throw new Error(",
    "      'refusing to render unreceipted signal'",
    "    );",
    "  }",
    "}",
    "",
    "A number without a receipt cannot enter a report.",
    "The program throws first.",
]
scene_typing("src/render.js", rule_lines, 31, size=18, lh=26)

# ---------------------------------------------------------------- 3: memo run (21s)
memo = open("out/capture/memo.txt", encoding="utf-8").read().splitlines()
memo_lines = ["$ node src/index.js memo JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", ""] + memo[:22]
scene_typing("Terminal - live CoinGecko onchain API", memo_lines, 21, size=16, lh=21)

# ---------------------------------------------------------------- 4: verdict (22s)
idx = next((i for i, l in enumerate(memo) if "Verdict" in l), 8)
verdict_lines = ["$ node src/index.js memo JUP...  (continuing)", ""] + memo[max(0, idx - 8): idx + 3]
scene_typing("Terminal - verdict", verdict_lines, 24, size=16, lh=22)

# ---------------------------------------------------------------- 5: scout (17s)
scout = open("out/capture/scout.txt", encoding="utf-8").read().splitlines()
scout_lines = ["$ node src/index.js scout", ""] + scout[:12]
scene_typing("Terminal - new-pool scout", scout_lines, 17, size=15, lh=21)

# ---------------------------------------------------------------- 6: audit trail (19s)
audit = Image.open("examples/shots/shot-3-audit.png").convert("RGB")
audit = audit.resize((W, int(audit.height * W / audit.width)), Image.LANCZOS)
img = Image.new("RGB", (W, H), BG)
img.paste(audit, (0, 40))
d = ImageDraw.Draw(img)
d.rectangle([0, 0, W, 36], fill=BAR)
d.text((16, 9), "examples/jup-report.html - source audit trail", font=font(15), fill=GREY)
d.text((W - 72, 9), "TRACE", font=font(15), fill=GREEN)
TL.add(img, 19)

# ---------------------------------------------------------------- 7: close (26s)
def t7(d):
    d.text((28, 58), "$ node src/index.js verify examples/jup-memo.md", font=font(17), fill=GREEN)
    d.text((28, 96), "cited receipts: 2", font=font(17), fill=FG)
    d.text((28, 124), "audit rows:     3", font=font(17), fill=FG)
    d.text((28, 152), "OK - every cited receipt has an audit row", font=font(17), fill=GREEN)
    d.text((28, 226), "research  |  monitoring  |  decisions", font=font(20), fill=DIM)
    d.text((28, 300), "https://github.com/123adong/trace", font=font(23), fill=BLUE)
scene_static("Terminal", t7, 26)

total = sum(s for _, s in TL.entries)
print(f"frames: {len(TL.entries)}  total: {total:.1f}s")

# ---------------------------------------------------------------- mux
# Each frame carries its own duration, so use the concat demuxer instead of a
# fixed framerate. Run ffmpeg inside the frames dir so the list can use bare
# filenames (avoids Windows path-separator problems entirely).
with open(os.path.join(OUT, "list.txt"), "w", encoding="utf-8") as f:
    for p, s in TL.entries:
        f.write(f"file '{os.path.basename(p)}'\n")
        f.write(f"duration {s:.4f}\n")
    f.write(f"file '{os.path.basename(TL.entries[-1][0])}'\n")

ROOT = os.getcwd()
AUDIO = os.path.join(ROOT, "examples", "voice", "user-narration-short.mp3")
FINAL = os.path.join(ROOT, "out", "trace-demo.mp4")

cmd = [FF, "-hide_banner", "-loglevel", "error", "-y",
       "-f", "concat", "-safe", "0", "-i", "list.txt",
       "-i", AUDIO,
       "-fps_mode", "vfr", "-r", "30",
       "-c:v", "libx264", "-preset", "medium", "-pix_fmt", "yuv420p", "-crf", "20",
       "-c:a", "aac", "-b:a", "160k", "-shortest", FINAL]
print("muxing...")
subprocess.run(cmd, check=True, cwd=OUT)
print("done:", FINAL, os.path.getsize(FINAL), "bytes")
