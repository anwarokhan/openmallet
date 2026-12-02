"""Render parts the way a slicer shows them: on a dark textured build plate, with soft
contact shadows and a studio background. Used for the print guide images."""
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

TEAL = (31, 125, 118)
SLATE = (52, 78, 92)


def _rounded_square(cx, cy, half, r, n=10):
    pts = []
    for qx, qy, a0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
        ccx, ccy = cx + qx * (half - r), cy + qy * (half - r)
        for t in np.linspace(a0, a0 + 90, n):
            pts.append((ccx + r * np.cos(np.radians(t)), ccy + r * np.sin(np.radians(t)), 0.0))
    return np.array(pts)


def render(parts, out, yaw=0.6, pitch=0.55, size=(1200, 800), plate=True, colors=None, zoom=1.0,
           bg=None, bed=None, margin=0.92, transparent=False, layer_lines=0.0, gloss=0.55, marks=None):
    """transparent: RGBA cut-out with no background (for compositing).
    layer_lines: band depth (0..1) to fake visible print layers. gloss: specular strength.
    marks: {name: (x, y, z)} 3-D points whose final pixel positions are returned."""
    """parts: list of (verts, faces). bed: plate size in mm (default: fit around the parts)."""
    W, H = size[0] * 2, size[1] * 2
    allv = np.vstack([p[0] for p in parts])
    c = (allv.min(0) + allv.max(0)) / 2
    c[2] = allv[:, 2].min()
    cy_, sy_, cp, sp = np.cos(yaw), np.sin(yaw), np.cos(pitch), np.sin(pitch)
    M = np.array([[1, 0, 0], [0, cp, -sp], [0, sp, cp]]) @ np.array([[cy_, -sy_, 0], [sy_, cy_, 0], [0, 0, 1]])

    half = (bed / 2) if bed else (allv.max(0) - allv.min(0))[:2].max() * 0.62 + 10
    gpts = _rounded_square(c[0], c[1], half, min(10.0, half * 0.08))
    q_all = (np.vstack([allv] + ([gpts] if plate else [])) - c) @ M.T
    x0, x1 = q_all[:, 0].min(), q_all[:, 0].max()
    z0, z1 = q_all[:, 2].min(), q_all[:, 2].max()
    scale = min(W * margin / (x1 - x0), H * margin / (z1 - z0)) * zoom
    cx, cz = (x0 + x1) / 2, (z0 + z1) / 2

    def proj(v):
        q = (v - c) @ M.T
        return np.c_[W / 2 + (q[:, 0] - cx) * scale, H / 2 - (q[:, 2] - cz) * scale], q[:, 1]

    # studio background: soft vertical gradient
    top, bot = (bg or ((244, 247, 246), (222, 230, 229)))
    grad = np.linspace(0, 1, H)[:, None, None]
    if transparent:
        img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        plate = False
    else:
        img = Image.fromarray((np.array(top) * (1 - grad) + np.array(bot) * grad).repeat(W, axis=1).astype(np.uint8))

    if plate:
        P, _ = proj(gpts)
        poly = [tuple(p) for p in P]
        # plate edge (a slightly lighter, thicker outline under the surface)
        edge = Image.new("L", (W, H), 0)
        ImageDraw.Draw(edge).polygon([(x, y + 10) for x, y in poly], fill=255)
        img.paste((70, 70, 72), mask=edge)
        # textured PEI: near-black with fine warm speckle
        mask = Image.new("L", (W, H), 0)
        ImageDraw.Draw(mask).polygon(poly, fill=255)
        rng = np.random.default_rng(7)
        noise = rng.normal(0, 1, (H // 2, W // 2))
        base = np.zeros((H // 2, W // 2, 3))
        base[:] = (34, 34, 36)
        base += noise[..., None] * 5
        speck = rng.random((H // 2, W // 2)) > 0.985
        base[speck] = (120, 104, 72)
        tex = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8)).resize((W, H), Image.NEAREST)
        # gentle light falloff across the plate
        fall = Image.radial_gradient("L").resize((W, H)).point(lambda v: 255 - v // 3)
        tex = Image.composite(tex, Image.new("RGB", (W, H), (20, 20, 22)), fall)
        img.paste(tex, mask=mask)
        # contact shadows: footprint of each part, softened
        sh = Image.new("L", (W, H), 0)
        dsh = ImageDraw.Draw(sh)
        for v, f in parts:
            low = v[v[:, 2] < v[:, 2].min() + 2.5]
            if len(low) < 3:
                continue
            ground = np.c_[low[:, 0], low[:, 1], np.zeros(len(low))]
            G, _ = proj(ground)
            hull = _hull(G)
            dsh.polygon([tuple(p) for p in hull], fill=150)
        sh = sh.filter(ImageFilter.GaussianBlur(14))
        img.paste((0, 0, 0), mask=Image.composite(sh, Image.new("L", (W, H), 0), mask))

    dr = ImageDraw.Draw(img)
    light = np.array([0.35, -0.55, 0.75]); light /= np.linalg.norm(light)
    view = np.array([0.0, -1.0, 0.0])
    polys = []
    for i, (v, f) in enumerate(parts):
        col = np.array((colors or [TEAL] * 16)[i % len(colors or [TEAL] * 16)], float)
        tri = v[f]
        n = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
        n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
        nv = n @ M.T
        vis = nv[:, 1] < 0
        diff = np.clip(n @ light, 0, 1)
        h = (light @ M.T) + (-view)
        h /= np.linalg.norm(h)
        spec = np.clip(nv @ h, 0, 1) ** 40 * gloss
        rim = (1 - np.abs(nv[:, 1])) ** 3 * 0.25
        P, d = proj(tri.reshape(-1, 3))
        P = P.reshape(-1, 3, 2); d = d.reshape(-1, 3).mean(1)
        shade = 0.32 + 0.62 * diff
        if layer_lines:
            zc = tri[:, :, 2].mean(1)
            shade = shade * (1 - layer_lines * (np.sin(zc * 2 * np.pi / 0.55) > 0.2))
        for pts, s_, sp_, rm, dd in zip(P[vis], shade[vis], spec[vis], rim[vis], d[vis]):
            cc = col * s_ + 255 * (sp_ + rm * 0.6)
            fill = tuple(np.clip(cc, 0, 255).astype(int))
            polys.append((dd, pts, fill + ((255,) if transparent else ())))
    polys.sort(key=lambda x: -x[0])
    for _, pts, cc in polys:
        dr.polygon([tuple(p) for p in pts], fill=cc)
    img = img.resize(size, Image.LANCZOS)
    if out:
        img.save(out)
    if marks:
        pos = {k: tuple((proj(np.array([v], float))[0][0] / 2).tolist()) for k, v in marks.items()}
        return img, pos
    return img


def _hull(P):
    pts = sorted(map(tuple, P))
    if len(pts) <= 2:
        return pts
    def cross(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lower, upper = [], []
    for p in pts:
        while len(lower) >= 2 and cross(lower[-2], lower[-1], p) <= 0:
            lower.pop()
        lower.append(p)
    for p in reversed(pts):
        while len(upper) >= 2 and cross(upper[-2], upper[-1], p) <= 0:
            upper.pop()
        upper.append(p)
    return lower[:-1] + upper[:-1]
