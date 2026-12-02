"""Images of the current default design for the project write-ups (SPF Maker Club, portfolio).

    python tools/press_images.py   ->  web/assets/img/press/turntable.gif, splint-guard.png, splint-side.png
"""
import os, sys, time
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "generator")); sys.path.insert(0, os.path.join(ROOT, "tools"))
import numpy as np
from PIL import Image
from openmallet import showcase, build_parts
from render_plate import render, TEAL, SLATE

OUT = os.path.join(ROOT, "web", "assets", "img", "press")
os.makedirs(OUT, exist_ok=True)
p = showcase()
parts = build_parts(p, step=0.16, which="preview")
mesh = [(q["verts"], q["faces"]) for q in parts]
allv = np.vstack([m[0] for m in mesh])
mid = (allv.min(0) + allv.max(0)) / 2
R = np.linalg.norm(allv - mid, axis=1).max()
# invisible sphere of points so every frame is framed the same way (no zoom jitter)
u = np.random.default_rng(0).normal(size=(400, 3)); u /= np.linalg.norm(u, axis=1, keepdims=True)
anchor = (mid + u * R, np.zeros((0, 3), int))
BG = ((246, 248, 247), (228, 235, 233))

render(mesh, f"{OUT}/splint-guard.png", yaw=1.2, pitch=0.2, plate=False, colors=[TEAL, SLATE], size=(1200, 1000), bg=BG)
render(mesh[:1], f"{OUT}/splint-side.png", yaw=0.15, pitch=0.12, plate=False, colors=[TEAL], size=(1000, 1000), bg=BG)

frames = []
N = 36
for i in range(N):
    t = time.time()
    f = f"/tmp/tt_{i:02d}.png"
    render(mesh + [anchor], f, yaw=2 * np.pi * i / N, pitch=0.25, plate=False, colors=[TEAL, SLATE, TEAL],
           size=(480, 480), bg=BG, margin=0.95)
    frames.append(Image.open(f).convert("RGB").resize((480, 480), Image.LANCZOS))
pal = frames[0].quantize(colors=128, method=Image.MEDIANCUT)
q = [fr.quantize(palette=pal, dither=Image.Dither.NONE) for fr in frames]
q[0].save(f"{OUT}/turntable.gif", save_all=True, append_images=q[1:], duration=90, loop=0, optimize=True)
print("done", os.path.getsize(f"{OUT}/turntable.gif") // 1000, "kB")
