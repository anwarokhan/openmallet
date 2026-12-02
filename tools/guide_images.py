"""Regenerate the print guide's plate and part renders."""
import os, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "generator")); sys.path.insert(0, os.path.join(ROOT, "tools"))
import numpy as np
from openmallet import original_fit, build_parts
from openmallet.bambu import _arrange
from openmallet.generate import fit_test_parts
from render_plate import render, TEAL, SLATE
OUT = os.path.join(ROOT, "web", "assets", "img", "guide")
os.makedirs(OUT, exist_ok=True)

def placed(parts, bed):
    offs = _arrange(parts, bed=bed)
    return [(p["verts"] + np.array(o), p["faces"]) for p, o in zip(parts, offs)]

p = original_fit()
plate_parts = build_parts(p, step=0.16, pose="print")
render(placed(plate_parts, (110, 110)), f"{OUT}/plate.png", yaw=0.55, pitch=0.62, size=(1200, 780),
       colors=[TEAL, SLATE], bed=95, margin=0.9)
ft = fit_test_parts(p, step=0.08)
render(placed(ft, (60, 60)), f"{OUT}/coupons.png", yaw=0.5, pitch=0.5, size=(1200, 780), colors=[TEAL, SLATE], bed=50, margin=0.9)
asm = build_parts(p, step=0.14, which="preview")
render([(q["verts"], q["faces"]) for q in asm], f"{OUT}/assembled.png", yaw=1.2, pitch=0.2, plate=False,
       colors=[TEAL, SLATE], size=(1000, 900), bg=((248, 250, 249), (236, 241, 240)))
g = [q for q in plate_parts if q["kind"] == "guard"][0]
render([(g["verts"], g["faces"])], f"{OUT}/guard_pose.png", yaw=-1.0, pitch=0.35, size=(900, 800), colors=[SLATE], margin=0.85)
print("done")
