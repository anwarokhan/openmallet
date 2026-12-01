"""High-level API: parameters in, meshes out.

    from openmallet import generate, original_fit
    result = generate(original_fit(), step=0.15)
    for part in result["parts"]:
        open(part["file"], "wb").write(part["stl"])
"""
from __future__ import annotations

import time
import numpy as np

from .params import SplintParams, validate
from .geometry import SplintModel, GuardModel
from .mesher import mesh_sdf, taubin_smooth, weld, stl_bytes


def _mesh(model, step, smooth=True, progress=None):
    lo, hi = model.bounds()
    v, f = mesh_sdf(model.sdf, lo, hi, step=step, progress=progress)
    v, f = weld(v, f, tol=step * 1e-3)
    if smooth:
        v = taubin_smooth(v, f, iters=3)
    return v, f


def _orient_for_print(v, z_floor):
    """Splints print upright, standing on the knuckle-end rim."""
    v = v.copy()
    v[:, 2] -= z_floor
    return v


def build_parts(p: SplintParams, step=0.15, which="all", progress=None):
    """Return a list of parts. Each part is a dict: name, kind, angle, verts, faces."""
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
            name = f"guard_{p.finger}_{ang:g}deg"
        parts.append(dict(name=name, kind=kind, angle=ang, verts=v, faces=f,
                          seconds=round(time.time() - t0, 2), holes=len(m.holes.centers) if m.holes else 0))
    return parts


def generate(p: SplintParams, step=0.15, which="all", progress=None):
    parts = build_parts(p, step=step, which=which, progress=progress)
    for part in parts:
        part["stl"] = stl_bytes(part["verts"], part["faces"], part["name"])
        part["file"] = part["name"] + ".stl"
    return dict(params=p, parts=parts)
