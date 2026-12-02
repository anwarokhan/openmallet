"""Command line:  python -m openmallet [options]

Examples
  python -m openmallet --preset original --guard --out out/
  python -m openmallet --finger pinky --mid-width 14.2 --dip-angle 10 --kit --out out/
  python -m openmallet --params my_finger.json --fit-test --out out/
"""
from __future__ import annotations

import argparse, json, os, sys
from dataclasses import fields

from .params import SplintParams, preset, original_fit, validate
from .generate import build_parts
from .geometry import FitCouponModel
from .generate import _mesh
from .mesher import stl_bytes, threemf_bytes


def main(argv=None):
    ap = argparse.ArgumentParser(prog="openmallet", description="Generate a custom mallet-finger splint.")
    ap.add_argument("--preset", choices=["original", "index", "middle", "ring", "pinky"], default="middle")
    ap.add_argument("--params", help="JSON file with any SplintParams fields")
    ap.add_argument("--out", default="out")
    ap.add_argument("--step", type=float, default=0.12, help="mesh resolution in mm (smaller = finer, slower)")
    ap.add_argument("--kit", action="store_true", help="build the 4-angle splint kit")
    ap.add_argument("--guard-kit", action="store_true", help="build the 4-angle guard kit")
    ap.add_argument("--fit-test", action="store_true", help="also build dovetail fit-test coupons")
    ap.add_argument("--3mf", dest="threemf", action="store_true", help="also write a plain .3mf with every part")
    ap.add_argument("--bambu", choices=["PETG", "ASA"], help="also write a Bambu Studio project with print settings for this filament")
    for f in fields(SplintParams):
        if f.name in ("splint_kit", "guard_kit"):
            continue
        if f.type in ("float", float) or isinstance(f.default, float):
            ap.add_argument("--" + f.name.replace("_", "-"), type=float)
        elif isinstance(f.default, bool):
            ap.add_argument("--" + f.name.replace("_", "-"), action=argparse.BooleanOptionalAction, default=None)
        elif isinstance(f.default, str):
            ap.add_argument("--" + f.name.replace("_", "-"))
    a = ap.parse_args(argv)

    p = original_fit() if a.preset == "original" else preset(a.preset)
    if a.params:
        d = json.loads(open(a.params).read())
        p = p.copy(**d)
    over = {f.name: getattr(a, f.name) for f in fields(SplintParams)
            if f.name not in ("splint_kit", "guard_kit") and getattr(a, f.name, None) is not None}
    if a.kit: over["splint_kit"] = True
    if a.guard_kit: over.update(guard_kit=True, guard=True)
    p = p.copy(**over)

    problems = validate(p)
    if problems:
        print("Can't build with these measurements:\n  - " + "\n  - ".join(problems), file=sys.stderr)
        return 2

    os.makedirs(a.out, exist_ok=True)
    open(os.path.join(a.out, "params.json"), "w").write(p.to_json())
    parts = build_parts(p, step=a.step, progress=None)
    if a.fit_test:
        for i, c in enumerate((0.08, 0.12, 0.15, 0.20), start=1):
            m = FitCouponModel(p, c, index=i)
            v, f = _mesh(m, min(a.step, 0.1))
            v[:, 2] -= m.lo[2] - 9.0
            parts.append(dict(name=f"fit_test_{i}_clearance_{c:.2f}mm", kind="coupon", angle=0, verts=v, faces=f))
    for part in parts:
        path = os.path.join(a.out, part["name"] + ".stl")
        open(path, "wb").write(stl_bytes(part["verts"], part["faces"], part["name"]))
        print(f"  {path}  ({len(part['faces']):,} triangles)")
    if a.threemf:
        path = os.path.join(a.out, "openmallet_parts.3mf")
        open(path, "wb").write(threemf_bytes([(q["name"], q["verts"], q["faces"]) for q in parts]))
        print(f"  {path}")
    if a.bambu:
        from .bambu import project_bytes
        path = os.path.join(a.out, f"openmallet_{a.bambu.lower()}.3mf")
        open(path, "wb").write(project_bytes([q for q in parts], a.bambu))
        print(f"  {path}  (Bambu Studio project, {a.bambu})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
