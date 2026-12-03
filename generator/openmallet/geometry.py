"""Signed-distance geometry for the splint and the guard.

Every part is described as a function f(points) -> signed distance (mm, negative
inside the plastic). Then mesher.py turns that into a triangle mesh.

How a part is built
-------------------
1. A *tube* follows the finger: a centre line (straight, or bent at the DIP) with an
   asymmetric elliptical cross-section that changes size along its length. The
   cavity is the finger plus clearance.
2. The plastic is a *plate* of thickness `wall` centred on a mid-surface that sits
   wall/2 outside the cavity.
3. A 2-D *outline mask* drawn on that surface (in arc-length coordinates) says which
   part of the tube is kept: the sleeve, the fingertip cradle, the nail-side opening,
   and the holes. The plate is a rounded extrusion of that mask, so every rim, every
   opening and every hole edge comes out fully rounded. There are no sharp edges
   anywhere.
4. Add-ons (the slot boss, the guard rail and arm) are smooth-unioned on, so the
   joins get real fillets too.

Coordinates: +z along the middle phalanx toward the fingertip, +x toward the nail
(dorsal), y sideways. The DIP joint is at the origin.
"""
from __future__ import annotations

import math
import numpy as np

from .params import SplintParams, sleeve_length, free_pad_start

TAU = 2.0 * math.pi
BIG = 1e3


# --------------------------------------------------------------------------- helpers
def smin(a, b, k):
    """Polynomial smooth minimum (smooth union). k is the blend radius in mm."""
    if k <= 0:
        return np.minimum(a, b)
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0.0, 1.0)
    return b * (1 - h) + a * h - k * h * (1 - h)


def smax(a, b, k):
    return -smin(-a, -b, k)


def rounded_quadrant(a, b, rc):
    """SDF of the region {a<=0 and b<=0} with its corner rounded by rc."""
    qa, qb = a + rc, b + rc
    return np.hypot(np.maximum(qa, 0), np.maximum(qb, 0)) + np.minimum(np.maximum(qa, qb), 0) - rc


def rounded_plate(n, m, half_t, rr):
    """Rounded extrusion: n = normal offset from the mid-surface, m = in-surface mask
    (negative inside). Gives a slab of half-thickness half_t whose edges are rounded by rr."""
    w1 = np.abs(n) - half_t + rr
    w2 = m + rr
    return np.hypot(np.maximum(w1, 0), np.maximum(w2, 0)) + np.minimum(np.maximum(w1, w2), 0) - rr


def rounded_box(p, lo, hi, r):
    """Axis-aligned box from lo to hi with every edge rounded by r. p is (N,3)."""
    lo = np.asarray(lo, float); hi = np.asarray(hi, float)
    c = (lo + hi) / 2; h = (hi - lo) / 2 - r
    q = np.abs(p - c) - h
    return np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(axis=1), 0) - r


def trapezoid(px, py, r1, r2, he, r=0.0):
    """2-D isosceles trapezoid SDF (Inigo Quilez). px = |lateral|, py along its height,
    half-width r1 at py = -he and r2 at py = +he. r rounds the corners."""
    r1, r2, he = r1 - r, r2 - r, he - r
    k1x, k1y = r2, he
    k2x, k2y = r2 - r1, 2 * he
    cax = px - np.minimum(px, np.where(py < 0, r1, r2))
    cay = np.abs(py) - he
    t = np.clip(((k1x - px) * k2x + (k1y - py) * k2y) / (k2x * k2x + k2y * k2y), 0, 1)
    cbx = px - k1x + k2x * t
    cby = py - k1y + k2y * t
    s = np.where((cbx < 0) & (cay < 0), -1.0, 1.0)
    return s * np.sqrt(np.minimum(cax * cax + cay * cay, cbx * cbx + cby * cby)) - r


def flat_bar(p, a, b, half_w, half_t, r):
    """Bar between a and b (both with y = 0) whose cross-section is a rounded rectangle:
    half_w sideways (y), half_t in the bending plane. Ends are rounded."""
    a = np.asarray(a, float); b = np.asarray(b, float)
    pa = p - a; ba = b - a
    h = np.clip((pa @ ba) / (ba @ ba), 0, 1)
    q = pa - h[:, None] * ba
    qy = np.abs(q[:, 1])
    qx = np.hypot(q[:, 0], q[:, 2])
    w1 = qy - half_w + r
    w2 = qx - half_t + r
    return np.hypot(np.maximum(w1, 0), np.maximum(w2, 0)) + np.minimum(np.maximum(w1, w2), 0) - r


def capsule(p, a, b, r):
    a = np.asarray(a, float); b = np.asarray(b, float)
    pa = p - a; ba = b - a
    h = np.clip((pa @ ba) / (ba @ ba), 0, 1)
    return np.linalg.norm(pa - h[:, None] * ba, axis=1) - r


def _interp_smooth(s, knots, values):
    """Piecewise interpolation with smoothstep easing between knots (C1 continuous)."""
    s = np.asarray(s, float)
    out = np.full(s.shape, values[0], float)
    for i in range(len(knots) - 1):
        s0, s1 = knots[i], knots[i + 1]
        v0, v1 = values[i], values[i + 1]
        if s1 <= s0:
            continue
        t = np.clip((s - s0) / (s1 - s0), 0, 1)
        t = t * t * (3 - 2 * t)
        seg = v0 + (v1 - v0) * t
        out = np.where(s >= s0, seg, out)
    return out


# --------------------------------------------------------------------------- tube
class Section:
    """Cavity cross-section (finger + clearance) as a function of arc length s.

    Each knot holds (s, width, dorsal half-depth, palmar half-depth).
    """

    def __init__(self, knots):
        knots = sorted(knots, key=lambda k: k[0])
        self.s = [k[0] for k in knots]
        self.w = [k[1] for k in knots]
        self.dd = [k[2] for k in knots]
        self.dp = [k[3] for k in knots]

    def dims(self, s):
        return (_interp_smooth(s, self.s, self.w) / 2.0,
                _interp_smooth(s, self.s, self.dd),
                _interp_smooth(s, self.s, self.dp))

    def radius(self, s, phi):
        """Cavity radius in direction phi (0 = toward the nail)."""
        b, ad, ap = self.dims(s)
        c, sn = np.cos(phi), np.sin(phi)
        a = np.where(c >= 0, ad, ap)
        return 1.0 / np.sqrt((c / a) ** 2 + (sn / b) ** 2)

    def mean_radius(self, s):
        b, ad, ap = self.dims(s)
        # Ramanujan-style circumference-equivalent radius, good enough for spacing holes
        a = 0.5 * (ad + ap)
        return (3 * (a + b) - np.sqrt((3 * a + b) * (a + 3 * b))) / 2.0


class BentPath:
    """Centre line: straight along +z, a circular bend of radius rb at the DIP that turns
    by theta toward +x (extension), then straight again along the distal direction.
    s = 0 is the DIP joint. The path ends at s_end and gets a domed cap there."""

    def __init__(self, theta_deg, rb, s_end=None):
        self.theta = math.radians(theta_deg)
        self.rb = rb
        th = self.theta
        self.T = rb * math.tan(th / 2)
        self.sA = -rb * th / 2
        self.sB = rb * th / 2
        self.C = np.array([rb, 0.0, -self.T])
        self.d = np.array([math.sin(th), 0.0, math.cos(th)])
        self.ed = np.array([math.cos(th), 0.0, -math.sin(th)])
        self.B = self.T * self.d
        self.s_end = s_end

    def z_of_s(self, s):
        """z coordinate of a point on the straight proximal part."""
        return s - self.sA - self.T

    def point(self, s):
        if s <= self.sA:
            return np.array([0.0, 0.0, self.z_of_s(s)])
        if s >= self.sB:
            return self.B + (s - self.sB) * self.d
        beta = (s - self.sA) / self.rb
        return self.C + self.rb * np.array([-math.cos(beta), 0.0, math.sin(beta)])

    def frame(self, s):
        """(tangent, dorsal unit vector) at s."""
        if s <= self.sA:
            return np.array([0, 0, 1.0]), np.array([1.0, 0, 0])
        if s >= self.sB:
            return self.d, self.ed
        beta = (s - self.sA) / self.rb
        return (np.array([math.sin(beta), 0, math.cos(beta)]),
                np.array([math.cos(beta), 0, -math.sin(beta)]))

    def project(self, P):
        """Return s, foot point, dorsal unit vector E and tangent Tg for every point."""
        th = self.theta
        w = P - self.C
        beta = np.arctan2(w[:, 2], -w[:, 0])
        n = len(P)
        s = np.empty(n); foot = np.empty((n, 3)); E = np.empty((n, 3)); Tg = np.empty((n, 3))

        prox = beta < 0
        dist = beta > th
        arc = ~(prox | dist)

        # proximal straight line
        z = P[prox, 2]
        s[prox] = self.sA + (z + self.T)
        foot[prox] = np.c_[np.zeros_like(z), np.zeros_like(z), z]
        E[prox] = (1, 0, 0); Tg[prox] = (0, 0, 1)

        # distal straight line
        t = (P[dist] - self.B) @ self.d
        s[dist] = self.sB + t
        foot[dist] = self.B + t[:, None] * self.d
        E[dist] = self.ed; Tg[dist] = self.d

        # bend
        b = beta[arc]
        s[arc] = self.sA + self.rb * b
        cb, sb = np.cos(b), np.sin(b)
        foot[arc] = self.C + self.rb * np.c_[-cb, np.zeros_like(b), sb]
        E[arc] = np.c_[cb, np.zeros_like(b), -sb]
        Tg[arc] = np.c_[sb, np.zeros_like(b), cb]
        return s, foot, E, Tg


class MitrePath:
    """Centre line with a sharp corner at the DIP: straight along +z up to s = 0, then
    straight along the distal direction, turned by theta toward +x (extension). Points are
    assigned to the side of the bisector plane they're on, so the two tubes meet in a clean
    mitre. On the pad side that leaves a crease the finger settles into, which is what
    makes it hold the bend (this is how the original v42 splint was shaped)."""

    def __init__(self, theta_deg, s_end=None):
        th = math.radians(theta_deg)
        self.theta = th
        self.rb = 0.0
        self.T = 0.0
        self.sA = self.sB = 0.0
        self.d = np.array([math.sin(th), 0.0, math.cos(th)])
        self.ed = np.array([math.cos(th), 0.0, -math.sin(th)])
        self.nb = np.array([0.0, 0.0, 1.0]) + self.d       # bisector plane normal
        self.B = np.zeros(3)
        self.s_end = s_end

    def z_of_s(self, s):
        return s

    def point(self, s):
        return np.array([0.0, 0.0, s]) if s <= 0 else s * self.d

    def frame(self, s):
        if s <= 0:
            return np.array([0, 0, 1.0]), np.array([1.0, 0, 0])
        return self.d, self.ed

    def project(self, P):
        n = len(P)
        dist = (P @ self.nb) > 0
        s = np.empty(n); foot = np.empty((n, 3)); E = np.empty((n, 3)); Tg = np.empty((n, 3))
        z = P[~dist, 2]
        s[~dist] = z
        foot[~dist] = np.c_[np.zeros_like(z), np.zeros_like(z), z]
        E[~dist] = (1, 0, 0); Tg[~dist] = (0, 0, 1)
        t = P[dist] @ self.d
        s[dist] = t
        foot[dist] = t[:, None] * self.d
        E[dist] = self.ed; Tg[dist] = self.d
        return s, foot, E, Tg


class StraightPath:
    """Straight centre line starting at `origin`, running along unit vector g. The
    dorsal direction is e. s = 0 at the origin. No end cap."""

    def __init__(self, origin, g, e):
        self.o = np.asarray(origin, float)
        self.g = np.asarray(g, float) / np.linalg.norm(g)
        self.e = np.asarray(e, float) / np.linalg.norm(e)
        self.s_end = None

    def point(self, s):
        return self.o + s * self.g

    def frame(self, s):
        return self.g, self.e

    def project(self, P):
        s = (P - self.o) @ self.g
        foot = self.o + s[:, None] * self.g
        n = len(P)
        return s, foot, np.broadcast_to(self.e, (n, 3)), np.broadcast_to(self.g, (n, 3))


class Tube:
    """Local surface coordinates around a finger segment.

    For every query point returns:
      s_m  : arc length along the finger (continues over the dome of the tip cap)
      phi  : angle around the finger, 0 = nail side, +-pi = pad side
      u    : nail-ward coordinate projected onto the mid-surface
      rho  : radius used to turn phi into arc length (for hole spacing)
      n    : signed offset from the mid-surface (wall centre)
    """

    def __init__(self, path, section: Section, clearance, wall, cap=True):
        self.path = path
        self.sec = section
        self.c = clearance
        self.t = wall
        self.cap = cap and path.s_end is not None

    def mid_radius(self, s, phi):
        return self.sec.radius(s, phi) + self.c + self.t / 2

    def mean_mid_radius(self, s):
        return self.sec.mean_radius(s) + self.c + self.t / 2

    def coords(self, P):
        s, foot, E, Tg = self.path.project(P)
        q = P - foot
        u = np.einsum("ij,ij->i", q, E)
        v = q[:, 1]
        r = np.hypot(u, v)
        phi = np.arctan2(v, u)

        s_m = s.copy()
        rho_scale = np.ones_like(s)
        if self.cap:
            se = self.path.s_end
            capm = s > se
            if np.any(capm):
                fe = self.path.point(se)
                tg, ed = self.path.frame(se)
                qc = P[capm] - fe
                along = qc @ tg
                uc = qc @ ed
                vc = qc[:, 1]
                rp = np.hypot(uc, vc)
                r3 = np.sqrt(along ** 2 + rp ** 2)
                alpha = np.arctan2(along, rp)            # 0 at the rim of the cap, pi/2 at the tip
                phic = np.arctan2(vc, uc)
                rm = self.mean_mid_radius(np.full(len(qc), se))
                s_m[capm] = se + rm * alpha
                r[capm] = r3
                phi[capm] = phic
                s[capm] = se
                rho_scale[capm] = np.cos(alpha)
        R_mid = self.mid_radius(s, phi)
        n = r - R_mid
        rho = self.mean_mid_radius(s) * rho_scale
        u_mid = R_mid * np.cos(phi) * rho_scale
        return dict(s=s, s_m=s_m, phi=phi, n=n, rho=rho, u=u_mid, r=r)


# --------------------------------------------------------------------------- holes
class HoleGrid:
    """Staggered hole grid laid out on the tube surface in (s, arc) coordinates.

    Each row wraps the full circumference with a whole number of holes, so the pattern
    closes on itself with no seam. Holes whose centre lands too close to an edge, a bend
    or an add-on are dropped (keep_fn decides)."""

    def __init__(self, tube: Tube, s_lo, s_hi, pitch, hole_d, keep_fn, elong=1.0):
        self.tube = tube
        self.r = hole_d / 2
        self.pitch = pitch
        self.ps = pitch * math.sqrt(3) / 2 * elong
        self.s0 = s_lo
        self.elong = elong
        rows = max(1, int(math.floor((s_hi - s_lo) / self.ps)) + 1)
        self.row_s = s_lo + self.ps * np.arange(rows)
        rho = self._rho_at(self.row_s)
        self.row_n = np.maximum(1, np.floor(TAU * rho / pitch)).astype(int)
        self.row_off = (np.arange(rows) % 2) * 0.5
        nmax = int(self.row_n.max())
        self.valid = np.zeros((rows, nmax), bool)
        centers = []
        for k in range(rows):
            nk = self.row_n[k]
            if TAU * rho[k] < pitch * 1.5:   # too close to the very tip to fit a ring of holes
                continue
            j = np.arange(nk)
            phi = (j + self.row_off[k]) * TAU / nk
            phi = np.where(phi > math.pi, phi - TAU, phi)
            ok = keep_fn(np.full(nk, self.row_s[k]), phi)
            self.valid[k, :nk] = ok
            for jj in j[ok]:
                centers.append((self.row_s[k], phi[jj]))
        self.centers = centers

    def _rho_at(self, s_m):
        t = self.tube
        se = t.path.s_end if t.cap else None
        s_m = np.asarray(s_m, float)
        if se is None:
            return t.mean_mid_radius(s_m)
        rm_end = t.mean_mid_radius(np.array([se]))[0]
        alpha = np.clip((s_m - se) / rm_end, 0, math.pi / 2)
        return np.where(s_m <= se, t.mean_mid_radius(np.minimum(s_m, se)), rm_end * np.cos(alpha))

    def field(self, s_m, phi, rho):
        """Signed distance (in the surface) to the nearest hole edge. Negative inside a hole."""
        out = np.full(s_m.shape, BIG)
        if not self.centers:
            return out
        k0 = np.rint((s_m - self.s0) / self.ps).astype(int)
        K = len(self.row_s)
        for dk in (-1, 0, 1):
            k = np.clip(k0 + dk, 0, K - 1)
            nk = self.row_n[k]
            jf = phi / TAU * nk - self.row_off[k]
            j = np.rint(jf)
            dphi = (jf - j) * TAU / nk
            jm = np.mod(j.astype(int), nk)
            ok = self.valid[k, jm]
            ds = (s_m - self.row_s[k]) / self.elong
            dl = dphi * rho
            d = np.hypot(ds, dl) - self.r
            out = np.where(ok, np.minimum(out, d), out)
        return out


# --------------------------------------------------------------------------- parts
class SplintModel:
    """Builds the splint (with or without the guard slot) for one DIP angle."""

    def __init__(self, p: SplintParams, dip_angle=None):
        self.p = p
        th = p.dip_angle if dip_angle is None else dip_angle
        self.theta_deg = th
        t, c = p.wall, p.clearance
        self.half_t = t / 2
        self.rr = 0.45 * t                      # edge rounding: almost a full bullnose

        df = p.dorsal_fraction
        mid = (p.mid_width, p.mid_depth * df, p.mid_depth * (1 - df))
        jnt = (p.joint_width, p.joint_depth * df, p.joint_depth * (1 - df))
        dst = (p.dist_width, p.dist_depth * df, p.dist_depth * (1 - df))
        tip = (p.tip_width, p.tip_depth * df, p.tip_depth * (1 - df))

        # The sleeve only covers the end of the middle segment next to the injured joint
        # (a fraction of its length), leaving the rest of the finger free to move.
        self.L_sleeve = sleeve_length(p)
        self.s_prox = -self.L_sleeve
        tip_r = 0.25 * (tip[0] + tip[1] + tip[2])  # rough dome radius
        L_tip = p.dist_length + p.tip_clearance
        s_end = max(4.0, L_tip - tip_r)
        self.path = MitrePath(th, s_end=s_end)     # sharp corner at the joint, like v42

        # Bell-mouth at the PIP end. This rim is where the splint pushes back on the top of the
        # middle segment (and where the guard's load comes in), so instead of a sharp edge the
        # cavity eases out over the last 5 mm and the rim sits off the skin. Most of the lift
        # is on the nail side, where it pressed a crease into the finger in field tests.
        fd = p.rim_flare
        fw = 0.6 * fd
        s_ease = min(self.s_prox + 5.0, -0.5)
        # The skin around the knuckle end of the middle segment is soft. Left at full size it
        # squashed and let the splint tip on the finger (in a field test, heating that end and
        # pinching it smaller fixed the fit). So the back of the sleeve is made shallower by
        # sleeve_squeeze, mostly on the soft pad side; the very rim still rolls out on the nail
        # side so it doesn't press a line into the skin.
        s_pr = self.s_prox + p.palmar_relief
        sq_p, sq_d = 0.7 * p.sleeve_squeeze, 0.3 * p.sleeve_squeeze
        s_roll = self.s_prox + 2.0
        # The finger goes in through the sleeve, so the sleeve has to clear the knuckle.
        # Sizing it to the larger of the two also means there's no bump at the joint.
        # The section stays constant for 2 mm either side of the corner so the mitre closes cleanly.
        slv = tuple(max(a, b) for a, b in zip(mid, jnt))
        s_edge = -p.dorsal_relief
        s_stop = min(s_pr + 8.0, s_edge - 4.5, -0.5)
        grid = np.arange(self.s_prox - 6.0, s_stop, 1.0)
        ease = np.interp(grid, [self.s_prox, s_ease], [1.0, 0.0])
        roll = np.interp(grid, [self.s_prox, s_roll], [1.0, 0.0])
        pad = np.interp(grid, [s_pr, s_pr + 1.5, s_pr + 7.0], [-0.8 * sq_p, -sq_p, 0.0])
        top = np.interp(grid, [s_roll, s_roll + 1.0, s_roll + 6.0], [0.0, -sq_d, 0.0])
        knots = [(float(s), slv[0] + 2 * fw * k, slv[1] + fd * r + d2, slv[2] + d)
                 for s, k, r, d, d2 in zip(grid, ease, roll, pad, top)]
        knots.append((2.0, *slv))
        # The nail-side edge by the joint is where the splint holds the joint down, so it
        # only gets a slight rounding, not a lift.
        if s_edge - 4.0 > grid[-1] + 0.5:
            knots += [(s_edge - 4.0, *slv), (s_edge, slv[0], slv[1] + 0.25, slv[2])]
        knots += [
            (max(3.0, min(7.0, s_end * 0.5)), *dst),
            (s_end, *tip),
        ]
        self.sec = Section(knots)
        self.tube = Tube(self.path, self.sec, c, t, cap=True)

        # pad left free: the measured free tip plus a few more mm of pad, so typing is easy
        self.s_cut = free_pad_start(p)
        # nail-side opening: the side walls on the fingertip come up only to about the middle
        # of the finger at the joint, and drop lower toward the tip (v42 measured ~180 deg)
        self.phi_o = math.radians(p.opening_angle / 2)
        self.phi_o_tip = math.radians(p.opening_angle_tip / 2)
        self.s_open = -p.dorsal_relief
        self.rc = 5.0          # corner radius where the nail-side opening meets the sleeve
        self.rc_tip = 3.5      # corner radius where the opening meets the free-fingertip edge

        # ---- guard joint: compact dovetail (in the straight sleeve frame) ----
        # Male rail lives on the guard, female slot in a low boss on the nail side of the
        # sleeve. The slot is open at the knuckle end, narrows a little along its length
        # (taper lock) and has a detent dimple at the far end that the rail's bump clicks into.
        self.slot = p.slot
        self.cs = p.slot_clearance                 # per side at the slot mouth
        self.taper = p.slot_taper                  # per side, how much tighter it gets at the end
        self.dt_deep = p.dovetail_width            # rail width at its wide (deep) face
        self.dt_mouth = p.dovetail_width - 2 * p.dovetail_depth * math.tan(math.radians(p.dovetail_angle))
        self.dt_depth = p.dovetail_depth
        ad = mid[1] + c + p.rim_flare            # slot floor clears the flared rim under it
        self.x_floor = ad + p.slot_floor
        self.x_mouth = self.x_floor + self.dt_depth
        self.boss_half = self.dt_deep / 2 + self.cs + p.boss_side_wall
        self.boss_top = self.x_mouth
        self.slot_len = min(p.slot_length, 0.78 * self.L_sleeve)
        z0 = self.path.z_of_s(self.s_prox)
        self.z_bottom = z0
        self.z_ceil = z0 + self.slot_len
        self.z_btop = min(self.z_ceil + 1.6, self.path.z_of_s(self.s_open) - 1.0)
        self.detent = p.detent
        self.detent_z = self.z_ceil - 2.2

        # ---- holes ----
        self.holes = None
        if p.perforate:
            s_hi = (self.s_cut + 1.5) if self.s_cut is not None else s_end + self.tube.mean_mid_radius(np.array([s_end]))[0] * 1.4
            self.holes = HoleGrid(self.tube, self.s_prox + 1.0, s_hi,
                                  p.hole_pitch, p.hole_d, self._hole_ok,
                                  elong=1.5 if p.hole_shape == "oval" else 1.0)

    # outline of the kept surface (negative = keep)
    def outline(self, s_m, phi, u):
        p = self.p
        pal = np.clip(-np.cos(phi), 0, 1) ** 2
        m = (self.s_prox + p.palmar_relief * pal) - s_m
        if self.s_cut is not None:
            # stop short of the fingertip so the pad stays free for typing; the sides
            # reach a little further than the middle of the pad, which reads as a soft scoop
            side = np.abs(np.sin(phi)) ** 2
            m = smax(m, s_m - (self.s_cut + 1.2 * side), 1.5)
        a = self.s_open - s_m
        s_ref = self.s_cut if self.s_cut is not None else self.path.s_end
        f = np.clip(s_m / max(s_ref, 1e-6), 0, 1)
        f = f * f * (3 - 2 * f)
        phi_o = self.phi_o + (self.phi_o_tip - self.phi_o) * f
        R_o = self.tube.mean_mid_radius(np.minimum(s_m, self.path.s_end)) * np.cos(phi_o)
        b = R_o - u
        open_sd = rounded_quadrant(a, b, self.rc)
        return smax(m, -open_sd, self.rc_tip)

    def _hole_ok(self, s_row, phi):
        """Keep-out rules for hole centres: away from rims, the bend and the slot boss."""
        p = self.p
        rim = self.holes_rim()
        P = np.array([self._surface_point(s, f) for s, f in zip(s_row, phi)])
        co = self.tube.coords(P)
        m = self.outline(co["s_m"], co["phi"], co["u"])
        ok = m < -(p.hole_d / 2 + rim)
        # bend: no holes where the wall changes direction
        r_out = max(p.joint_width, p.joint_depth) / 2 + p.clearance + p.wall
        band = r_out * math.tan(math.radians(self.theta_deg) / 2) + p.hole_d / 2 + 1.0
        ok &= np.abs(s_row) > band
        if self.slot:
            boss_ang = (self.boss_half + 2.2) / float(self.tube.mean_mid_radius(np.array([self.s_prox]))[0])
            near_boss = (np.abs(phi) < boss_ang) & (s_row < self.s_prox + self.slot_len + 4.5)
            ok &= ~near_boss
        return ok

    def holes_rim(self):
        return max(1.0, 0.8 * self.p.wall)

    def _surface_point(self, s, phi):
        """3-D point on the mid-surface at (s, phi), on the straight/bent part or the cap."""
        se = self.path.s_end
        if s <= se:
            base = self.path.point(s)
            tg, ed = self.path.frame(s)
            R = float(self.tube.mid_radius(np.array([s]), np.array([phi]))[0])
            lat = np.array([0, 1.0, 0])
            return base + R * (math.cos(phi) * ed + math.sin(phi) * lat)
        rm = float(self.tube.mean_mid_radius(np.array([se]))[0])
        alpha = min((s - se) / rm, math.pi / 2)
        base = self.path.point(se)
        tg, ed = self.path.frame(se)
        R = float(self.tube.mid_radius(np.array([se]), np.array([phi]))[0])
        lat = np.array([0, 1.0, 0])
        radial = math.cos(phi) * ed + math.sin(phi) * lat
        return base + R * (math.cos(alpha) * radial + math.sin(alpha) * tg)

    def cavity(self, P):
        """Signed distance to the finger cavity surface (negative inside the finger)."""
        co = self.tube.coords(P)
        return co["n"] + self.half_t

    def sdf(self, P):
        co = self.tube.coords(P)
        m = self.outline(co["s_m"], co["phi"], co["u"])
        if self.holes is not None:
            h = self.holes.field(co["s_m"], co["phi"], co["rho"])
            m = np.maximum(m, -h)
        d = rounded_plate(co["n"], m, self.half_t, self.rr)
        if self.slot:
            d = self._add_slot(P, d, co)
        return d

    # --- dovetail slot ------------------------------------------------------
    def dovetail(self, P, grow, z_lo, z_hi, extend_mouth=0.0):
        """Dovetail prism along z. `grow` widens it on every face (clearance), can be an array."""
        x, y, z = P[:, 0], P[:, 1], P[:, 2]
        he = self.dt_depth / 2
        xc = self.x_floor + he
        d2 = trapezoid(np.abs(y), x - xc, self.dt_deep / 2, self.dt_mouth / 2, he, 0.25) - grow
        if extend_mouth > 0:
            # chimney above the mouth so a cut exits cleanly through the boss top
            w = self.dt_mouth / 2 + grow
            d_ch = np.maximum(np.abs(y) - w, np.maximum(xc - x, x - (self.x_mouth + extend_mouth)))
            d2 = np.minimum(d2, d_ch)
        e = np.maximum(z_lo - z, z - z_hi)
        return np.hypot(np.maximum(d2, 0), np.maximum(e, 0)) + np.minimum(np.maximum(d2, e), 0)

    def catch_shape(self, P, h, grow=0.0):
        """Snap catch on the rail's deep face: a wedge sticking out toward the slot floor by h.
        The side that goes in first is a gentle ramp, so the guard slides in; the side that has
        to come out is steep, so pulling the guard off takes real force.
        `grow` enlarges it evenly (used for the matching pocket in the slot floor)."""
        x, y, z = P[:, 0], P[:, 1], P[:, 2]
        zc, xf = self.detent_z, self.x_floor
        w = min(3.2, self.dt_deep - 0.8) / 2 + grow
        flat = 0.5
        a_in, a_out = math.radians(25), math.radians(62)   # ramp angles from the rail face
        base = xf - h - grow
        d = base - x                                       # bottom of the wedge
        d = np.maximum(d, x - (xf + 0.6))                  # merge into the rail
        d = np.maximum(d, np.abs(y) - w)
        # entry ramp on the +z side (the end that goes into the slot first)
        zf = zc + flat / 2 + grow * math.tan(a_in / 2)
        n_in = np.array([math.sin(a_in), math.cos(a_in)])  # (z, -x) components
        d = np.maximum(d, (z - zf) * n_in[0] - (x - base) * n_in[1])
        # steep catch face on the -z side
        zb = zc - flat / 2 - grow * math.tan(a_out / 2)
        n_out = np.array([math.sin(a_out), math.cos(a_out)])
        d = np.maximum(d, (zb - z) * n_out[0] - (x - base) * n_out[1])
        return d

    def slot_cut(self, P):
        z = P[:, 2]
        f = np.clip((z - self.z_bottom) / max(self.slot_len, 1e-6), 0, 1)
        grow = self.cs - self.taper * f
        ch = self.dovetail(P, grow, self.z_bottom - 6.0, self.z_ceil, extend_mouth=3.0)
        if self.detent > 0:
            pocket = self.catch_shape(P, self.detent + 0.1, grow=0.1)
            ch = np.minimum(ch, pocket)
        return ch

    def _add_slot(self, P, d, co):
        x, y, z = P[:, 0], P[:, 1], P[:, 2]
        # low rounded pad that holds the slot
        top = self.boss_top
        pad = rounded_box(P, (self.x_floor - 3.0, -self.boss_half, self.z_bottom - 0.01),
                          (top, self.boss_half, self.z_btop), 1.0)
        d = smin(d, pad, 1.0)
        # put the bore back where the pad covered it
        cav = co["n"] + self.half_t
        d = smax(d, -cav, 0.3)
        d = smax(d, -self.slot_cut(P), 0.3)
        return d

    def bounds(self):
        p = self.p
        pts = []
        for s in np.linspace(self.s_prox - 1, self.path.s_end, 24):
            pts.append(self.path.point(s))
        tip_ext = 12 if self.s_cut is None else 3
        pts.append(self.path.point(self.path.s_end) + self.path.frame(self.path.s_end)[0] * tip_ext)
        pts = np.array(pts)
        r = max(p.mid_width, p.mid_depth, p.joint_width, p.joint_depth) / 2 + p.clearance + p.wall + 2.5
        lo = pts.min(axis=0) - r
        hi = pts.max(axis=0) + r
        if self.slot:
            hi[0] = max(hi[0], self.boss_top + 2.0)
        lo[2] = self.path.z_of_s(self.s_prox) - 2.0
        hi[2] = min(hi[2], (self.path.point(self.path.s_end) + self.path.frame(self.path.s_end)[0] * tip_ext)[2] + 2)
        return lo, hi


class GuardModel:
    """The removable PIP guard: a nail-side half-shell over the proximal phalanx, held at
    `guard_angle` of PIP flexion, joined by a straight rib to a T-rail that slides into the
    splint's slot from the knuckle end. The rib runs from the rail over the knuckle and along
    the top of the shell to its far end, so the whole guard is one stiff lever."""

    def __init__(self, p: SplintParams, guard_angle=None, splint: SplintModel | None = None):
        self.p = p
        self.sp = splint or SplintModel(p)
        g_deg = p.guard_angle if guard_angle is None else guard_angle
        self.g_deg = g_deg
        # build the shell a little past the chosen angle: the splint, the rail and the skin
        # all give a bit, and without this the finger could still reach straight at 10 deg
        gm = math.radians(g_deg + p.guard_play)
        t, c = p.wall, p.clearance
        self.t = t
        self.half_t = t / 2
        self.rr = 0.45 * t
        sp = self.sp
        zP = sp.path.z_of_s(-p.mid_length)
        self.P = np.array([0.0, 0.0, zP])                 # PIP joint centre
        g = np.array([-math.sin(gm), 0, -math.cos(gm)])   # toward the big knuckle
        e = np.array([math.cos(gm), 0, -math.sin(gm)])    # nail side of the proximal phalanx
        self.g, self.e = g, e
        df = p.dorsal_fraction
        pr = (p.prox_width, p.prox_depth * df, p.prox_depth * (1 - df))
        self.path = StraightPath(self.P, g, e)
        # Centre the shell on the middle of the bottom segment, where it has the most leverage.
        # That segment isn't measured; it's about 1.6x the middle segment on most fingers.
        L_prox = 1.6 * p.mid_length
        self.s0 = max(4.0, 0.5 * L_prox - p.guard_length / 2)
        self.s1 = self.s0 + p.guard_length
        # both ends of the shell roll gently away from the skin, so they spread the load
        # instead of leaving a line where the edge pressed in
        f = 0.7
        prf = (pr[0] + 2 * f, pr[1] + f, pr[2] + f)
        self.sec = Section([(-50, *prf), (self.s0, *prf), (self.s0 + 4.5, *pr),
                            (self.s1 - 4.5, *pr), (self.s1, *prf), (80, *prf)])
        # The shell is a stop, not a sleeve: it touches the skin with no gap.
        self.tube = Tube(self.path, self.sec, 0.0, t, cap=False)
        self.phi_c = math.radians(p.guard_cover / 2)
        self.rc = 3.0   # the lower corners are cut away in outline(); this just softens what's left

        # rail: same T as the slot, minus nothing (the slot already has the clearance)
        self.rail_top = sp.z_ceil - 0.25
        self.rail_bot = sp.z_bottom - 0.6
        # arm path: rail end -> arch over the PIP knuckle -> top of the shell
        Rk = max(p.joint_width, p.mid_depth) / 2 + c
        bis = np.array([1.0 + math.cos(gm), 0, -math.sin(gm)])
        bis /= np.linalg.norm(bis)
        x_rail = sp.boss_top + 0.8
        self.arm_t = 2.3                                   # half-thickness of the rib (4.6 mm, stiff enough not to flex)
        self.arm_r = self.arm_t
        self.rail_bot = sp.z_bottom - self.arm_t - 0.9
        self.Q1 = np.array([x_rail, 0.0, self.rail_bot])
        # The rib ends on top of the shell near its far end and runs along it as a spine. An
        # arch over the knuckle flexed like a spring and let the shell tip up off the finger;
        # one straight rib from the rail to the far end of the shell doesn't.
        s_end = self.s1 - 3.0
        Rm = float(self.tube.mean_mid_radius(np.array([s_end]))[0])
        self.Q2 = self.P + g * s_end + e * (Rm + self.half_t + 0.6)
        # Only where the straight line would come too close to the knuckle is it lifted,
        # just enough to clear it. The knuckle sticks out a little more the further it's bent.
        R_knuckle = max(p.mid_depth, p.prox_depth) * df + c + 0.04 * g_deg
        r_need = R_knuckle + 0.6 + self.arm_t
        n = 41
        ts = np.linspace(0, 1, n)[:, None]
        pts = (1 - ts) * self.Q1 + ts * self.Q2
        for _ in range(3):
            v = pts - self.P
            r = np.hypot(v[:, 0], v[:, 2])
            near = (r < r_need) & ((v @ bis) > -2.0)
            pts[near] = self.P + v[near] / r[near, None] * r_need
            pts[1:-1] = (pts[:-2] + 2 * pts[1:-1] + pts[2:]) / 4
        v = pts - self.P
        r = np.hypot(v[:, 0], v[:, 2])
        near = (r < r_need) & ((v @ bis) > -2.0)
        pts[near] = self.P + v[near] / r[near, None] * r_need
        self.arm_pts = pts
        self.K = pts[int(np.argmax(pts @ bis))]

        self.holes = None
        if p.perforate:
            self.holes = HoleGrid(self.tube, self.s0 + 1.0, self.s1, p.hole_pitch, p.hole_d, self._hole_ok,
                                  elong=1.5 if p.hole_shape == "oval" else 1.0)

    def outline(self, s_m, phi):
        a1 = self.s0 - s_m
        a2 = s_m - self.s1
        along = np.maximum(a1, a2)
        Rm = self.tube.mean_mid_radius(s_m)
        around = (np.abs(phi) - self.phi_c) * Rm
        # Cut the lower corners of the sides away (not just rounded) so they don't poke the
        # fingers next to this one. The cut is lopsided: toward the hand the lower edge sweeps
        # up in a long shallow line (6 mm over the last 12 mm); at the knuckle end it's a
        # short, steeper cut (4 mm over the last 6 mm).
        u_far = np.clip((a2 + 12.0) / 12.0, 0.0, 1.0)
        u_near = np.clip((a1 + 6.0) / 6.0, 0.0, 1.0)
        around = around + 6.0 * u_far ** 1.3 + 4.0 * u_near ** 1.3
        return rounded_quadrant(along, around, self.rc)

    def _hole_ok(self, s_row, phi):
        Rm = self.tube.mean_mid_radius(s_row)
        m = self.outline(s_row, phi)
        ok = m < -(self.p.hole_d / 2 + max(1.0, 0.8 * self.p.wall))
        # keep the strip under the rib solid all the way along
        ok &= ~(np.abs(phi) < math.radians(30))
        return ok

    def sdf(self, P):
        co = self.tube.coords(P)
        m = self.outline(co["s_m"], co["phi"])
        if self.holes is not None:
            h = self.holes.field(co["s_m"], co["phi"], co["rho"])
            m = np.maximum(m, -h)
        shell = rounded_plate(co["n"], m, self.half_t, self.rr)
        rail = self._rail(P)
        hw = min(self.sp.boss_half, 3.2)
        # the rib: straight from the rail, over the knuckle, along the top of the shell
        pts = list(self.arm_pts)
        arm = flat_bar(P, pts[0], pts[1], hw, self.arm_t, 1.5)
        for a_, b_ in zip(pts[1:-1], pts[2:]):
            arm = smin(arm, flat_bar(P, a_, b_, hw, self.arm_t, 1.5), 1.2)
        d = smin(rail, arm, 3.0)
        d = smin(d, shell, 3.0)
        # the blends must never creep into the splint's slot pad: carve its envelope out of
        # everything except the rail, then put the exact rail back
        sp = self.sp
        env = rounded_box(P, (sp.x_floor - 3.0, -sp.boss_half - 0.3, sp.z_bottom - 0.4),
                          (sp.boss_top + 0.12, sp.boss_half + 0.3, sp.z_ceil + 6.0), 0.3)
        d = np.minimum(smax(d, -env, 0.4), rail)
        # never intrude into the finger
        d = smax(d, -self.finger(P, co), 0.4)
        return d

    def finger(self, P, co=None):
        """Finger volume around the PIP: middle phalanx + knuckle + proximal phalanx (+clearance)."""
        if co is None:
            co = self.tube.coords(P)
        g_cav = np.maximum(co["n"] + self.half_t, -co["s"])
        m_cav = np.maximum(self.sp.cavity(P), self.P[2] - P[:, 2])
        Rk = max(self.p.joint_width, self.p.mid_width, self.p.mid_depth) / 2 + self.p.clearance
        knuckle = np.linalg.norm(P - self.P, axis=1) - Rk
        return smin(smin(g_cav, m_cav, 1.0), knuckle, 1.5)

    def _rail(self, P):
        sp = self.sp
        z = P[:, 2]
        # male dovetail, exact nominal size (the slot carries the clearance)
        rail = sp.dovetail(P, 0.0, self.rail_bot - 3.0, self.rail_top, extend_mouth=0.9)
        if sp.detent > 0:
            rail = np.minimum(rail, sp.catch_shape(P, sp.detent))
        # cover plate riding on top of the boss: stiffens the rail, and the arm grows from it
        # cover plate riding on the boss; its top end is rounded off into a nose so it doesn't
        # read as a square block, and it thickens toward the arm
        plate = rounded_box(P, (sp.boss_top + 0.15, -sp.boss_half, self.rail_bot - 3.0),
                            (sp.boss_top + 2.0, sp.boss_half, self.rail_top), 0.9)
        # slope the outer face down over the last few mm so the top end tapers instead of ending square
        x_out, z0, a = sp.boss_top + 2.0, self.rail_top - 5.0, math.radians(22)
        slope = (P[:, 0] - x_out) * math.cos(a) + (P[:, 2] - z0) * math.sin(a)
        plate = smax(plate, slope, 1.2)
        return smin(rail, plate, 0.3)

    def bounds(self):
        pts = [self.P + self.g * s + self.e * k for s in (self.s0 - 3, self.s1 + 3) for k in (-15, 15)]
        pts += [self.Q1, self.K, self.Q2, np.array([self.sp.boss_top + 2, 0, self.rail_top + 2])]
        pts = np.array(pts)
        r = max(self.p.prox_width, self.p.prox_depth) / 2 + self.p.clearance + self.t + 3
        lo = pts.min(axis=0) - np.array([2, r, 2])
        hi = pts.max(axis=0) + np.array([2, r, 2])
        lo[1], hi[1] = -r, r
        return lo, hi


class FingerModel:
    """Approximate finger (no clearance) for the 3-D viewer: proximal, middle and distal
    phalanx with the DIP at the splint angle and the PIP at the guard angle."""

    def __init__(self, p: SplintParams, dip_angle=None, guard_angle=None):
        q = p.copy(clearance=0.0, wall=0.0)
        self.sp = SplintModel(q, dip_angle=dip_angle if dip_angle is not None else p.dip_angle)
        self.gm = GuardModel(q, guard_angle=guard_angle if guard_angle is not None else p.guard_angle, splint=self.sp)
        self.p = p

    def sdf(self, P):
        co = self.sp.tube.coords(P)
        d_mid = np.maximum(co["n"], self.gm.P[2] - P[:, 2])
        gco = self.gm.tube.coords(P)
        d_prox = np.maximum(gco["n"], np.maximum(-gco["s"], gco["s"] - 30.0))
        Rk = max(self.p.joint_width, self.p.mid_width) / 2 - 0.5
        knuckle = np.linalg.norm(P - self.gm.P, axis=1) - Rk
        return smin(smin(d_mid, d_prox, 2.0), knuckle, 2.0)

    def bounds(self):
        lo1, hi1 = self.sp.bounds()
        pts = [self.gm.P + self.gm.g * 32]
        lo = np.minimum(lo1, np.min(pts, axis=0) - 12)
        hi = np.maximum(hi1, np.max(pts, axis=0) + 12)
        lo[2] = min(lo[2], (self.gm.P + self.gm.g * 32)[2] - 12)
        return lo, hi


class FitTestModel:
    """Dovetail fit test, sized to print in a few minutes with almost no filament and no
    supports. One small block holds four slots at different clearances (marked with 1 to 4
    dimples), and one rail tests all four. The block prints with the slots opening upward."""

    CLEARANCES = (0.06, 0.08, 0.10, 0.13)

    def __init__(self, p: SplintParams, part="block"):
        self.part = part
        self.models = [SplintModel(p.copy(slot_clearance=c, perforate=False, slot_length=8.0)) for c in self.CLEARANCES]
        sp = self.models[0]
        self.sp = sp
        self.L = sp.slot_len
        self.wall = 1.2
        self.pitch = sp.dt_deep + 2 * max(self.CLEARANCES) + 1.6
        n = len(self.CLEARANCES)
        self.y0 = -self.pitch * (n - 1) / 2

    def sdf(self, P):
        sp = self.sp
        if self.part == "rail":
            top = sp.z_bottom + self.L - 0.25
            rail = sp.dovetail(P, 0.0, sp.z_bottom - 4.0, top, extend_mouth=0.9)
            if sp.detent > 0:
                rail = np.minimum(rail, sp.catch_shape(P, sp.detent))
            plate = rounded_box(P, (sp.boss_top + 0.15, -sp.boss_half + 0.6, sp.z_bottom - 4.0),
                                (sp.boss_top + 1.6, sp.boss_half - 0.6, top), 0.6)
            grip = rounded_box(P, (sp.x_floor - 0.8, -sp.boss_half, sp.z_bottom - 7.5),
                               (sp.boss_top + 2.2, sp.boss_half, sp.z_bottom - 3.6), 0.8)
            return smin(smin(rail, plate, 0.3), grip, 0.6)
        n = len(self.CLEARANCES)
        lo = (sp.x_floor - self.wall, self.y0 - self.pitch / 2, sp.z_bottom)
        hi = (sp.boss_top, self.y0 + (n - 0.5) * self.pitch, sp.z_bottom + self.L + self.wall)
        d = rounded_box(P, lo, hi, 0.6)
        for i, m in enumerate(self.models):
            Q = P.copy()
            Q[:, 1] -= self.y0 + i * self.pitch
            d = smax(d, -m.slot_cut(Q), 0.25)
            for k in range(i + 1):   # 1 to 4 dimples on the closed end to tell the slots apart
                c = np.array([sp.x_floor + 0.3, self.y0 + i * self.pitch + (k - i / 2) * 1.15, hi[2]])
                d = smax(d, -(np.linalg.norm(P - c, axis=1) - 0.42), 0.1)
        return d

    def bounds(self):
        sp = self.sp
        n = len(self.CLEARANCES)
        if self.part == "rail":
            return (np.array([sp.x_floor - 2, -sp.boss_half - 2, sp.z_bottom - 9.5]),
                    np.array([sp.boss_top + 4, sp.boss_half + 2, sp.z_bottom + self.L + 2]))
        return (np.array([sp.x_floor - self.wall - 2, self.y0 - self.pitch / 2 - 2, sp.z_bottom - 2]),
                np.array([sp.boss_top + 2, self.y0 + (n - 0.5) * self.pitch + 2, sp.z_bottom + self.L + self.wall + 2]))
