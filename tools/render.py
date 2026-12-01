"""Tiny software renderer for checking meshes without a GPU. Usage:
   python render.py out.png file1.stl [file2.stl ...]   (renders 4 views)"""
import sys, numpy as np, trimesh
from PIL import Image, ImageDraw

def view(mesh_list, yaw, pitch, size=520, colors=None):
    allv = np.vstack([m.vertices for m in mesh_list])
    c = (allv.min(0) + allv.max(0)) / 2
    span = (allv.max(0) - allv.min(0)).max() * 1.15
    cy, sy, cp, sp = np.cos(yaw), np.sin(yaw), np.cos(pitch), np.sin(pitch)
    R = np.array([[cy, -sy, 0], [sy, cy, 0], [0, 0, 1]]) @ np.eye(3)
    Rp = np.array([[1, 0, 0], [0, cp, -sp], [0, sp, cp]])
    M = Rp @ R
    img = Image.new("RGB", (size, size), (245, 245, 242))
    dr = ImageDraw.Draw(img)
    polys = []
    light = np.array([0.4, -0.6, 0.7]); light /= np.linalg.norm(light)
    for mi, m in enumerate(mesh_list):
        v = (m.vertices - c) @ M.T          # x right, y depth, z up
        tri = v[m.faces]
        n = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
        n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
        vis = n[:, 1] < 0.0
        shade = np.clip(np.abs(n @ light), 0, 1) * 0.75 + 0.25
        base = np.array(colors[mi] if colors else (205, 140, 60))
        depth = tri[:, :, 1].mean(1)
        for t, s, d in zip(tri[vis], shade[vis], depth[vis]):
            pts = [((p[0] / span + 0.5) * size, (0.5 - p[2] / span) * size) for p in t]
            polys.append((d, pts, tuple((base * s).astype(int))))
    polys.sort(key=lambda x: -x[0])
    for _, pts, col in polys:
        dr.polygon(pts, fill=col)
    return img

if __name__ == "__main__":
    out = sys.argv[1]
    meshes = [trimesh.load(f) for f in sys.argv[2:]]
    cols = [(205, 140, 60), (70, 130, 200), (90, 170, 110), (180, 90, 160)]
    vs = [(0.0, 0.0), (np.pi / 2, 0.0), (np.pi * 0.25, 0.45), (-np.pi * 0.75, -0.35)]
    ims = [view(meshes, y, p, colors=cols) for y, p in vs]
    W = Image.new("RGB", (1040, 1040))
    for i, im in enumerate(ims):
        W.paste(im, ((i % 2) * 520, (i // 2) * 520))
    W.save(out)
