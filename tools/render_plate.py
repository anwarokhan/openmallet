"""Render parts as they sit on the build plate, for the print guide images."""
import sys, numpy as np
from PIL import Image, ImageDraw, ImageFilter

def render(parts, out, yaw=0.6, pitch=0.55, size=(1200, 800), plate=True, colors=None, zoom=1.0, bg=(248, 250, 249)):
    W, H = size[0] * 2, size[1] * 2
    allv = np.vstack([p[0] for p in parts])
    c = (allv.min(0) + allv.max(0)) / 2; c[2] = allv[:, 2].min()
    span = (allv.max(0) - allv.min(0))[:2].max() * 1.35 / zoom
    cy, sy, cp, sp = np.cos(yaw), np.sin(yaw), np.cos(pitch), np.sin(pitch)
    Rz = np.array([[cy, -sy, 0], [sy, cy, 0], [0, 0, 1]]); Rx = np.array([[1, 0, 0], [0, cp, -sp], [0, sp, cp]])
    M = Rx @ Rz
    ext = (allv.max(0) - allv.min(0))[:2].max() * 0.62 + 8
    gpts = np.array([[-ext, -ext, 0], [ext, -ext, 0], [ext, ext, 0], [-ext, ext, 0]]) + [c[0], c[1], 0]
    q_all = (np.vstack([allv] + ([gpts] if plate else [])) - c) @ M.T
    x0, x1 = q_all[:, 0].min(), q_all[:, 0].max(); z0, z1 = q_all[:, 2].min(), q_all[:, 2].max()
    scale = min(W * 0.92 / (x1 - x0), H * 0.92 / (z1 - z0))
    cx, cz = (x0 + x1) / 2, (z0 + z1) / 2
    def proj(v):
        q = (v - c) @ M.T
        return np.c_[W / 2 + (q[:, 0] - cx) * scale, H / 2 - (q[:, 2] - cz) * scale], q[:, 1]
    img = Image.new("RGB", (W, H), bg); dr = ImageDraw.Draw(img)
    if plate:
        P, _ = proj(gpts); dr.polygon([tuple(p) for p in P], fill=(52, 58, 62))
        step = 8.0
        for t in np.arange(-ext + step, ext, step):
            for a, b in (([t, -ext, 0], [t, ext, 0]), ([-ext, t, 0], [ext, t, 0])):
                L, _ = proj(np.array([a, b]) + [c[0], c[1], 0]); dr.line([tuple(L[0]), tuple(L[1])], fill=(66, 73, 78), width=2)
    light = np.array([0.35, -0.55, 0.75]); light /= np.linalg.norm(light)
    polys = []
    for i, (v, f) in enumerate(parts):
        col = np.array((colors or [(31, 125, 118)] * 9)[i])
        tri = v[f]
        n = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
        nv = n @ M.T
        vis = nv[:, 1] < 0
        sh = np.clip(n @ light, 0, 1) * 0.6 + 0.4
        P, d = proj(tri.reshape(-1, 3)); P = P.reshape(-1, 3, 2); d = d.reshape(-1, 3).mean(1)
        for pts, s_, dd in zip(P[vis], sh[vis], d[vis]):
            polys.append((dd, pts, tuple(np.clip(col * s_ + 18, 0, 255).astype(int))))
    polys.sort(key=lambda x: -x[0])
    for _, pts, col in polys:
        dr.polygon([tuple(p) for p in pts], fill=col)
    img = img.resize(size, Image.LANCZOS)
    img.save(out)
