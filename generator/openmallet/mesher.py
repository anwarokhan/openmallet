"""Turn a signed-distance function into a watertight triangle mesh.

Block-sparse evaluation: the domain is split into blocks, every block centre is
checked first, and only blocks near the surface are evaluated at full resolution.
That keeps the cost proportional to the surface area of the part rather than its
bounding-box volume, which is what makes it quick enough to run in a browser.
"""
from __future__ import annotations

import io
import math
import struct
import numpy as np
from skimage.measure import marching_cubes


def mesh_sdf(sdf, lo, hi, step=0.2, block=16, chunk=400_000, progress=None):
    lo = np.asarray(lo, float); hi = np.asarray(hi, float)
    n = np.ceil((hi - lo) / step).astype(int) + 1
    nb = np.ceil((n - 1) / block).astype(int)
    vol = np.ones(tuple(n), np.float32)

    # 1) coarse pass on block centres
    idx = np.stack(np.meshgrid(*[np.arange(k) for k in nb], indexing="ij"), -1).reshape(-1, 3)
    centres = lo + (idx + 0.5) * block * step
    dc = _eval(sdf, centres, chunk)
    reach = 0.5 * math.sqrt(3) * block * step * 1.25 + step
    near = np.abs(dc) < reach

    # far blocks: fill with the centre value (it has the right sign)
    for (i, j, k), v in zip(idx[~near], dc[~near]):
        vol[i * block:(i + 1) * block + 1, j * block:(j + 1) * block + 1, k * block:(k + 1) * block + 1] = np.sign(v) * reach

    # 2) fine pass on near blocks, batched
    todo = idx[near]
    g = np.arange(block + 1)
    local = np.stack(np.meshgrid(g, g, g, indexing="ij"), -1).reshape(-1, 3)
    per = len(local)
    batch = max(1, chunk // per)
    for b0 in range(0, len(todo), batch):
        blk = todo[b0:b0 + batch]
        gi = (blk[:, None, :] * block + local[None, :, :]).reshape(-1, 3)
        valid = np.all(gi < n, axis=1)
        gi = gi[valid]
        pts = lo + gi * step
        vals = _eval(sdf, pts, chunk)
        vol[gi[:, 0], gi[:, 1], gi[:, 2]] = vals
        if progress:
            progress(min(1.0, (b0 + batch) / max(1, len(todo))))

    # pad so the mesh is closed even if something touches the box
    vol = np.pad(vol, 1, constant_values=reach)
    verts, faces, _, _ = marching_cubes(vol, level=0.0, spacing=(step, step, step))
    verts = verts + lo - step
    return verts.astype(np.float32), faces.astype(np.int32)


def _eval(sdf, pts, chunk):
    out = np.empty(len(pts), np.float32)
    for i in range(0, len(pts), chunk):
        out[i:i + chunk] = sdf(pts[i:i + chunk])
    return out


def taubin_smooth(verts, faces, iters=4, lam=0.5, mu=-0.53):
    """Light Taubin smoothing: removes the marching-cubes stair-steps without shrinking."""
    v = verts.astype(np.float64)
    nv = len(v)
    e = np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]])
    e = np.concatenate([e, e[:, ::-1]])
    deg = np.bincount(e[:, 0], minlength=nv).astype(np.float64)
    deg[deg == 0] = 1
    for _ in range(iters):
        for f in (lam, mu):
            acc = np.zeros_like(v)
            np.add.at(acc, e[:, 0], v[e[:, 1]])
            v = v + f * (acc / deg[:, None] - v)
    return v.astype(np.float32)


def weld(verts, faces, tol=1e-4):
    q = np.round(verts / tol).astype(np.int64)
    uq, first, inv = np.unique(q, axis=0, return_index=True, return_inverse=True)
    inv = inv.reshape(-1)
    v = verts[first]
    f = inv[faces]
    keep = (f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])
    return v, f[keep]


def stl_bytes(verts, faces, name="openmallet"):
    tri = verts[faces]
    nrm = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
    ln = np.linalg.norm(nrm, axis=1, keepdims=True)
    ln[ln == 0] = 1
    nrm = (nrm / ln).astype(np.float32)
    rec = np.zeros(len(faces), dtype=[("n", "<f4", 3), ("v", "<f4", (3, 3)), ("a", "<u2")])
    rec["n"] = nrm
    rec["v"] = tri
    buf = io.BytesIO()
    buf.write(name.encode()[:80].ljust(80, b"\0"))
    buf.write(struct.pack("<I", len(faces)))
    buf.write(rec.tobytes())
    return buf.getvalue()


def threemf_bytes(parts):
    """parts: list of (name, verts, faces). Builds a minimal 3MF that Bambu Studio opens
    as separate objects."""
    import zipfile
    objs, items = [], []
    for i, (name, v, f) in enumerate(parts, start=1):
        vs = "".join(f'<vertex x="{x:.4f}" y="{y:.4f}" z="{z:.4f}"/>' for x, y, z in v)
        ts = "".join(f'<triangle v1="{a}" v2="{b}" v3="{c}"/>' for a, b, c in f)
        objs.append(f'<object id="{i}" name="{name}" type="model"><mesh><vertices>{vs}</vertices>'
                    f'<triangles>{ts}</triangles></mesh></object>')
        items.append(f'<item objectid="{i}"/>')
    model = ('<?xml version="1.0" encoding="UTF-8"?>'
             '<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">'
             f'<resources>{"".join(objs)}</resources><build>{"".join(items)}</build></model>')
    ct = ('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
          '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
          '<Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>')
    rels = ('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>')
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", ct)
        z.writestr("_rels/.rels", rels)
        z.writestr("3D/3dmodel.model", model)
    return buf.getvalue()
