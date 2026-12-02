"""High-level API: parameters in, meshes out.

    from openmallet import generate, original_fit
    result = generate(original_fit(), step=0.15)
    for part in result["parts"]:
        open(part["file"], "wb").write(part["stl"])
"""
from __future__ import annotations

import math
import time
import numpy as np

from .params import SplintParams, validate
from .geometry import SplintModel, GuardModel
from .mesher import mesh_sdf, taubin_smooth, weld, stl_bytes


def _mesh(model, step, smooth=True, progress=None):
    lo, hi = model.bounds()
    v, f = mesh_sdf(model.sdf, lo, hi, step=step, progress=progress)
    if smooth:
        v = taubin_smooth(v, f, iters=3)
    return v, f


def _orient_for_print(v, z_floor):
    """Splints print upright, standing on the knuckle-end rim."""
    v = v.copy()
    v[:, 2] -= z_floor
    return v


def _rot_y(v, deg):
    a = math.radians(deg)
    c, s = math.cos(a), math.sin(a)
    out = v.copy()
    out[:, 0] = v[:, 0] * c + v[:, 2] * s
    out[:, 2] = -v[:, 0] * s + v[:, 2] * c
    return out


def guard_print_pose(v, guard_angle):
    """Stand the guard on the open end of its shell, so the shell is a vertical half-tube
    with no support anywhere near the side that touches skin. The rail then leans at the
    guard angle and only needs a few tree-support tips under its outer plate.

    Pass the angle the shell is actually built at (guard_angle + guard_play), or the shell
    ends up tilted and balanced on one edge."""
    v = _rot_y(np.asarray(v, float), -guard_angle)
    v[:, 2] -= v[:, 2].min()
    return v.astype(np.float32)


def build_parts(p: SplintParams, step=0.15, which="all", progress=None, pose="assembly"):
    """Return a list of parts. Each part is a dict: name, kind, angle, verts, faces.
    pose="assembly" keeps the guard where it sits on the splint (for the 3-D viewer);
    pose="print" stands every part the way it should go on the build plate."""
    problems = validate(p)
    if problems:
        raise ValueError("; ".join(problems))

    splint_angles = list(p.splint_kit_angles) if p.splint_kit else [p.dip_angle]
    guard_angles = (list(p.guard_kit_angles) if p.guard_kit else [p.guard_angle]) if p.guard else []
    if which == "preview":
        splint_angles = [p.dip_angle]
        guard_angles = [p.guard_angle] if p.guard else []

    jobs = [("splint", a) for a in splint_angles] + [("guard", a) for a in guard_angles]
    parts = []
    for i, (kind, ang) in enumerate(jobs):
        t0 = time.time()
        cb = (lambda f, i=i: progress((i + f) / len(jobs))) if progress else None
        if kind == "splint":
            m = SplintModel(p, dip_angle=ang)
            v, f = _mesh(m, step, progress=cb)
            v = _orient_for_print(v, m.z_bottom - 0.0)
            tag = "slot" if p.slot else "noslot"
            name = f"splint_{p.finger}_{tag}_{ang:g}deg"
        else:
            base = SplintModel(p)
            m = GuardModel(p, guard_angle=ang, splint=base)
            v, f = _mesh(m, step, progress=cb)
            v = _orient_for_print(v, base.z_bottom)   # same frame as the splint, so they line up
            if pose == "print":
                v = guard_print_pose(v, ang + p.guard_play)   # the shell is built guard_play past the angle
            name = f"guard_{p.finger}_{ang:g}deg"
        parts.append(dict(name=name, kind=kind, angle=ang, verts=v, faces=f,
                          seconds=round(time.time() - t0, 2), holes=len(m.holes.centers) if m.holes else 0))
    return parts


def fit_test_parts(p: SplintParams, step=0.1):
    """The dovetail fit test: one block with four slots (printed slots-up) and one rail."""
    from .geometry import FitTestModel
    out = []
    for part in ("block", "rail"):
        m = FitTestModel(p, part)
        v, f = _mesh(m, step)
        if part == "block":
            v = v.copy(); v[:, 1] *= -1; v[:, 2] *= -1      # flip 180 deg about x: slots open upward
        v = v - np.array([0, 0, v[:, 2].min()], dtype=v.dtype)
        out.append(dict(name=f"fit_test_{part}", kind="fit_test", angle=0, verts=v, faces=f, holes=0))
    return out


def generate(p: SplintParams, step=0.15, which="all", progress=None):
    parts = build_parts(p, step=step, which=which, progress=progress, pose="print")
    for part in parts:
        part["stl"] = stl_bytes(part["verts"], part["faces"], part["name"])
        part["file"] = part["name"] + ".stl"
    return dict(params=p, parts=parts)


def bundle_name(p: SplintParams, printer: str | None = None, material: str | None = None) -> str:
    """Short file name that says what's inside, e.g. openmallet_middle_10deg_guard45_x1c-petg.

    finger, then the fingertip angle (or the kit's range), then the guard (or kit range) if there is one.
    A guard implies the slot, so the slot only gets named when there's no guard: 'slot' or 'noslot'.
    """
    rng = lambda a: f"{min(a):g}-{max(a):g}"
    bits = ["openmallet", p.finger]
    bits.append(f"kit{rng(p.splint_kit_angles)}deg" if p.splint_kit else f"{p.dip_angle:g}deg")
    if p.guard:
        bits.append(f"guardkit{rng(p.guard_kit_angles)}" if p.guard_kit else f"guard{p.guard_angle:g}")
    else:
        bits.append("slot" if p.slot else "noslot")
    if printer:
        bits.append(f"{printer}-{material or 'PETG'}".lower())
    return "_".join(bits)
