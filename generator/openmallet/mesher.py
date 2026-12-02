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
    verts, faces = surface_nets(vol)
    verts, faces = split_nonmanifold(verts, faces)
    verts = verts * step + lo - step
    return verts.astype(np.float32), faces.astype(np.int32)


def surface_nets(vol):
    """Naive surface nets, fully vectorised in numpy (no scikit-image needed, so it runs in
    the browser under Pyodide). One vertex per cell that straddles the surface, placed at the
    average of its edge crossings; one quad per grid edge that crosses the surface.
    Returns vertices in grid units and triangles wound so normals point out of the solid."""
    nx, ny, nz = vol.shape
    cx, cy, cz = nx - 1, ny - 1, nz - 1
    ins = vol < 0
    cell_ids, cell_pos, quads = [], [], []
    axes = ((0, 1, 2), (1, 2, 0), (2, 0, 1))
    for a, b, c in axes:
        sl0 = [slice(None)] * 3; sl1 = [slice(None)] * 3
        sl0[a] = slice(0, -1); sl1[a] = slice(1, None)
        v0 = vol[tuple(sl0)]; v1 = vol[tuple(sl1)]
        cross = ins[tuple(sl0)] != ins[tuple(sl1)]
        e = np.nonzero(cross)
        if len(e[0]) == 0:
            continue
        e = np.stack(e, 1)
        f0 = v0[cross].astype(np.float64); f1 = v1[cross].astype(np.float64)
        t = f0 / (f0 - f1)
        pos = e.astype(np.float64)
        pos[:, a] += t
        # the four cells around this edge, in counter-clockwise order about +axis a
        offs = ((-1, -1), (0, -1), (0, 0), (-1, 0))
        ring = []
        ok = np.ones(len(e), bool)
        for ob, oc in offs:
            ci = e.copy()
            ci[:, b] += ob; ci[:, c] += oc
            ok &= (ci[:, b] >= 0) & (ci[:, c] >= 0) & (ci[:, b] < (cx, cy, cz)[b]) & (ci[:, c] < (cx, cy, cz)[c])
            ok &= ci[:, a] < (cx, cy, cz)[a]
            ring.append(ci)
        for ci in ring:
            cell_ids.append(np.ravel_multi_index(np.clip(ci, 0, None)[ok].T, (cx, cy, cz)))
            cell_pos.append(pos[ok])
        q = np.stack([np.ravel_multi_index(np.clip(ci, 0, None)[ok].T, (cx, cy, cz)) for ci in ring], 1)
        flip = ins[tuple(sl0)][cross][ok]          # inside at the low end -> outward is +a
        q[~flip] = q[~flip][:, ::-1]
        quads.append(q)
    ids = np.concatenate(cell_ids)
    pos = np.concatenate(cell_pos)
    uniq, inv = np.unique(ids, return_inverse=True)
    inv = inv.reshape(-1)
    acc = np.zeros((len(uniq), 3)); cnt = np.zeros(len(uniq))
    np.add.at(acc, inv, pos); np.add.at(cnt, inv, 1)
    verts = acc / cnt[:, None]
    Q = np.searchsorted(uniq, np.concatenate(quads))
    # split each quad along its shorter diagonal
    p0, p1, p2, p3 = (verts[Q[:, i]] for i in range(4))
    d02 = np.einsum("ij,ij->i", p0 - p2, p0 - p2)
    d13 = np.einsum("ij,ij->i", p1 - p3, p1 - p3)
    use02 = d02 <= d13
    t1 = np.where(use02[:, None], Q[:, [0, 1, 2]], Q[:, [0, 1, 3]])
    t2 = np.where(use02[:, None], Q[:, [0, 2, 3]], Q[:, [1, 2, 3]])
    faces = np.concatenate([t1, t2])
    return verts, faces


def split_nonmanifold(verts, faces):
    """Where two sheets of surface share an edge (an edge used by 4 triangles), give each
    sheet its own copies of the shared vertices so the mesh is a clean 2-manifold."""
    verts = np.asarray(verts, float)
    faces = np.asarray(faces).copy()
    nf = len(faces)
    e = np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]])
    es = np.sort(e, axis=1)
    key = es[:, 0].astype(np.int64) * (len(verts) + 1) + es[:, 1]
    uk, inv, cnt = np.unique(key, return_inverse=True, return_counts=True)
    if not (cnt > 2).any():
        return verts, faces
    fn = np.cross(verts[faces[:, 1]] - verts[faces[:, 0]], verts[faces[:, 2]] - verts[faces[:, 0]])
    fn /= np.linalg.norm(fn, axis=1, keepdims=True) + 1e-12
    # extra links: pair the triangles on each bad edge into two sheets
    links = []
    for ek in np.nonzero(cnt > 2)[0]:
        rows = np.nonzero(inv == ek)[0]
        fs = rows % nf
        fwd = [f for r, f in zip(rows, fs) if e[r, 0] < e[r, 1]]
        bwd = [f for r, f in zip(rows, fs) if e[r, 0] > e[r, 1]]
        if len(fwd) != 2 or len(bwd) != 2:
            continue
        s1 = fn[fwd[0]] @ fn[bwd[0]] + fn[fwd[1]] @ fn[bwd[1]]
        s2 = fn[fwd[0]] @ fn[bwd[1]] + fn[fwd[1]] @ fn[bwd[0]]
        if s1 >= s2:
            links += [(fwd[0], bwd[0]), (fwd[1], bwd[1])]
        else:
            links += [(fwd[0], bwd[1]), (fwd[1], bwd[0])]
    edge_ok = cnt[inv] == 2
    bad_verts = np.unique(es[cnt[inv] > 2])
    vlist = list(verts)
    for vtx in bad_verts:
        fi = np.nonzero((faces == vtx).any(axis=1))[0]
        parent = {int(f): int(f) for f in fi}

        def find(x):
            while parent[x] != x:
                parent[x] = parent[parent[x]]
                x = parent[x]
            return x
        by_other = {}
        for f in fi:
            for k in range(3):
                a_, b_ = faces[f, k], faces[f, (k + 1) % 3]
                if vtx in (a_, b_) and edge_ok[f + nf * k]:
                    by_other.setdefault(b_ if a_ == vtx else a_, []).append(int(f))
        for lst in by_other.values():
            for f in lst[1:]:
                parent[find(f)] = find(lst[0])
        for f1, f2 in links:
            if f1 in parent and f2 in parent:
                parent[find(f1)] = find(f2)
        groups = {}
        for f in fi:
            groups.setdefault(find(int(f)), []).append(int(f))
        for g in list(groups.values())[1:]:
            vlist.append(verts[vtx])
            nid = len(vlist) - 1
            for f in g:
                faces[f][faces[f] == vtx] = nid
    return np.asarray(vlist), faces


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
    head = f"{name} - OpenMallet by Anwar Khan - CC BY 4.0"
    buf.write(head.encode()[:80].ljust(80, b"\0"))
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
