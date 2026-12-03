"""Parameters, presets and validation for the OpenMallet splint generator.

All lengths are millimetres and all angles are degrees. The website converts
whatever unit the user picks into millimetres before calling the generator.

Measurements describe the *finger*, not the splint. The generator adds the fit
clearance and wall thickness on top of them.
"""
from __future__ import annotations

from dataclasses import dataclass, field, asdict, fields
import json

FINGER_TYPES = ("index", "middle", "ring", "pinky")

# Recommended defaults. The wall can be changed, but anything under 1.2 mm gets weak
# once it's perforated, and anything over 2.2 mm starts to feel bulky.
DEFAULT_WALL = 1.7
DEFAULT_CLEARANCE = 0.20   # field tests: 0.25 slid off too easily, 0.15 felt a little tight
DEFAULT_SPLINT_KIT = (5.0, 10.0, 15.0, 20.0)
DEFAULT_GUARD_KIT = (5.0, 10.0, 15.0, 20.0)


# Recommended hole settings for each hole shape (from field tests). Ovals are longer, so a
# slightly smaller diameter keeps the same amount of plastic around them.
HOLE_PRESETS = {
    "round": dict(hole_d=2.3, hole_gap=1.8),
    "oval": dict(hole_d=2.2, hole_gap=1.8),
}


@dataclass
class SplintParams:
    # --- which finger -----------------------------------------------------
    finger: str = "middle"

    # --- middle phalanx (the bone between the two finger knuckles) ----------
    mid_width: float = 17.0      # side to side, at the middle of the segment
    mid_depth: float = 15.0      # nail side to pad side, same spot
    mid_length: float = 24.0     # PIP crease to DIP crease, measured on the back

    # --- DIP joint (the last knuckle, the injured one) ----------------------
    joint_width: float = 17.5
    joint_depth: float = 15.0

    # --- distal phalanx (the fingertip segment) -----------------------------
    dist_width: float = 15.5     # just past the DIP crease
    dist_depth: float = 13.5
    dist_length: float = 23.0    # DIP crease to the very tip of the finger
    tip_width: float = 13.0      # across the middle of the nail
    tip_depth: float = 11.0

    # --- proximal phalanx (only used by the guard) ----------------------------
    prox_width: float = 19.0
    prox_depth: float = 17.0

    # --- angles ------------------------------------------------------------
    dip_angle: float = 10.0      # fingertip tilt into extension (0 = straight)
    guard_angle: float = 10.0    # PIP flexion the guard holds (rail-to-shell angle)

    # --- build options -----------------------------------------------------
    wall: float = DEFAULT_WALL
    clearance: float = DEFAULT_CLEARANCE   # radial gap between skin and splint
    slot: bool = True            # include the dorsal T-slot for the guard
    guard: bool = False          # also generate the guard
    perforate: bool = True
    hole_d: float | None = None  # None = the recommended size for the hole shape (HOLE_PRESETS)
    hole_gap: float = 1.8        # plastic left between neighbouring holes (1.2 mm minimum)
    hole_shape: str = "round"    # "round" or "oval" (ovals run along the finger)

    # --- guard joint (dovetail). Defaults are tuned for PETG on a Bambu X1C, 0.12 mm layers
    slot_clearance: float = 0.10 # per side at the slot mouth (0.15 let the guard slide too freely)
    slot_taper: float = 0.06     # per side; the slot is this much tighter at its closed end (taper lock)
    detent: float = 0.6          # height of the snap catch on the rail; 0 turns it off (0.8 needed sanding to go in, 0.65 was still stiff)
    dovetail_width: float = 4.2  # rail width at its wide face
    dovetail_depth: float = 1.8
    dovetail_angle: float = 28.0 # flank angle, degrees (steeper holds the rail in harder)
    slot_floor: float = 1.7      # plastic between the slot and the finger (room for the snap-catch pocket)
    boss_side_wall: float = 1.3  # plastic beside the slot
    slot_length: float = 13.0   # longer slot = more grip and less wobble

    # --- kits --------------------------------------------------------------
    splint_kit: bool = False
    splint_kit_angles: tuple = DEFAULT_SPLINT_KIT
    guard_kit: bool = False
    guard_kit_angles: tuple = DEFAULT_GUARD_KIT

    # --- advanced shape controls (sensible defaults, rarely touched) --------
    # share of the middle segment the sleeve covers, from the DIP back (26 mm -> 19 mm). 0.6 was too
    # short in field tests: the skin under it squashed, the splint rocked, the fingertip lost
    # some of its lift and the guard tipped up off the finger.
    sleeve_fraction: float = 0.73
    pip_gap: float = 3.0         # the sleeve never comes closer than this to the PIP crease
    dorsal_relief: float = 2.0   # nail side of the sleeve stops this far short of the DIP
    palmar_relief: float = 2.0   # pad side of the sleeve is this much shorter at the PIP end
    opening_angle: float = 180.0 # nail-side opening over the fingertip at the joint: side walls reach mid-finger
    opening_angle_tip: float = 225.0 # ...and widen to this toward the free pad, so the walls get lower
    tip_clearance: float = 0.6   # extra room past the fingertip (only matters if tip_free is 0)
    tip_free: float = 6.0        # fingertip left uncovered: from the very tip back to where it curves up to the nail
    pad_extra: float = 3.0       # extra pad left free on top of the measured free tip
    guard_length: float = 22.0   # length of the guard shell, centred on the bottom segment (longer spreads the load)
    # The shell is built this many degrees past guard_angle. Under load the skin under the shell
    # and sleeve squashes and the rail settles, and the finger ends up straighter than the shell.
    # Field tests: once the sleeve stopped rocking (longer, pinched at the back) and the arm became
    # a straight rib, a 10 deg guard built at 12 deg still stopped the finger at flat, i.e. about
    # 12 deg is lost under load. So the shell is built 12 deg past the setting. (An earlier try at
    # 12 deg failed because the sleeve was rocking; that's fixed now.)
    guard_play: float = 12.0
    sleeve_squeeze: float = 1.2  # back of the sleeve is this much shallower than the measured depth, for the soft skin there (2.0 pinched too much)
    rim_flare: float = 0.9       # how far the sleeve's knuckle-end rim lifts off the skin on the nail side
    guard_cover: float = 190.0   # how far the guard shell wraps around the finger
    dorsal_fraction: float = 0.52  # share of the depth that sits on the nail side of the bone axis

    def to_json(self) -> str:
        return json.dumps(asdict(self), indent=2)

    def __post_init__(self):
        if self.hole_d is None:
            self.hole_d = HOLE_PRESETS.get(self.hole_shape, HOLE_PRESETS["round"])["hole_d"]

    @property
    def hole_pitch(self) -> float:
        """Centre-to-centre spacing of the hole grid: one hole plus the plastic gap."""
        return round(self.hole_d + self.hole_gap, 4)

    @classmethod
    def from_dict(cls, d: dict) -> "SplintParams":
        names = {f.name for f in fields(cls)}
        clean = {k: v for k, v in d.items() if k in names}
        # Older files and links stored the centre-to-centre spacing instead of the gap.
        if "hole_gap" not in clean and "hole_pitch" in d:
            hd = float(clean.get("hole_d") or HOLE_PRESETS.get(clean.get("hole_shape", "round"), HOLE_PRESETS["round"])["hole_d"])
            clean["hole_gap"] = round(float(d["hole_pitch"]) - hd, 3)
        for k in ("splint_kit_angles", "guard_kit_angles"):
            if k in clean:
                clean[k] = tuple(float(a) for a in clean[k])
        return cls(**clean)

    def copy(self, **changes) -> "SplintParams":
        d = asdict(self)
        d.update(changes)
        return SplintParams.from_dict(d)


# Typical adult sizes, only used to pre-fill the form. Everyone should measure.
FINGER_DEFAULTS = {
    "index":  dict(mid_width=17.5, mid_depth=15.5, mid_length=23.0, joint_width=18.0, joint_depth=15.5,
                   dist_width=16.0, dist_depth=14.0, dist_length=22.0, tip_width=13.5, tip_depth=11.5,
                   prox_width=20.0, prox_depth=18.0),
    "middle": dict(mid_width=17.5, mid_depth=15.5, mid_length=26.0, joint_width=18.0, joint_depth=15.5,
                   dist_width=16.0, dist_depth=14.0, dist_length=24.0, tip_width=13.5, tip_depth=11.5,
                   prox_width=20.0, prox_depth=18.0),
    "ring":   dict(mid_width=16.5, mid_depth=14.5, mid_length=25.0, joint_width=17.0, joint_depth=14.5,
                   dist_width=15.0, dist_depth=13.0, dist_length=23.0, tip_width=12.5, tip_depth=10.5,
                   prox_width=18.5, prox_depth=16.5),
    "pinky":  dict(mid_width=14.0, mid_depth=12.5, mid_length=18.0, joint_width=14.5, joint_depth=12.5,
                   dist_width=13.0, dist_depth=11.5, dist_length=19.0, tip_width=11.0, tip_depth=9.5,
                   prox_width=16.0, prox_depth=14.5),
}


def preset(finger: str = "middle", **overrides) -> SplintParams:
    if finger not in FINGER_TYPES:
        raise ValueError(f"finger must be one of {FINGER_TYPES}")
    d = dict(FINGER_DEFAULTS[finger])
    d["finger"] = finger
    d.update(overrides)
    return SplintParams.from_dict(d)


def showcase() -> SplintParams:
    """The current default design used for the website's model, renders and diagrams."""
    return preset("middle", dip_angle=20.0, guard=True, guard_angle=10.0)


def original_fit() -> SplintParams:
    """The fit measured from the original v42 Fusion model (the first person it was made for).

    These are the bore sizes of the printed splint, so clearance is zero here and
    the wall matches the 1.2 mm the original was printed at.
    """
    return SplintParams(
        finger="middle",
        mid_width=16.0, mid_depth=15.3, mid_length=20.0,
        joint_width=16.0, joint_depth=15.3,
        dist_width=14.75, dist_depth=14.0, dist_length=20.1,
        tip_width=11.25, tip_depth=10.7,
        prox_width=15.5, prox_depth=15.5,
        dip_angle=20.0, guard_angle=45.0,
        wall=1.2, clearance=0.0, slot=True, guard=True,
        hole_d=2.0, hole_gap=2.5,
        dorsal_fraction=0.523, tip_free=6.0,
        sleeve_fraction=0.85, pad_extra=0.0,   # v42's own sleeve and tip
        guard_play=3.0, guard_length=18.0, rim_flare=0.35, sleeve_squeeze=0.0,
    )


# (min, max) for every number the website lets people type in.
LIMITS = {
    "mid_width": (9, 26), "mid_depth": (8, 24), "mid_length": (10, 40),
    "joint_width": (9, 28), "joint_depth": (8, 26),
    "dist_width": (8, 24), "dist_depth": (7, 22), "dist_length": (10, 35),
    "tip_width": (6, 22), "tip_depth": (5, 20),
    "prox_width": (10, 28), "prox_depth": (9, 26),
    "tip_free": (0, 15), "dip_angle": (0, 30), "guard_angle": (0, 75),
    "wall": (1.0, 3.0), "clearance": (0.0, 1.0),
    "hole_d": (1.2, 3.5), "hole_gap": (1.2, 5.0), "slot_clearance": (0.03, 0.4),
    "slot_taper": (0.0, 0.15), "detent": (0.0, 1.2),
}


def sleeve_length(p: SplintParams) -> float:
    """How much of the middle segment the sleeve covers, measured back from the DIP crease."""
    return max(min(p.sleeve_fraction * p.mid_length, p.mid_length - p.pip_gap), min(10.0, p.mid_length - p.pip_gap))


def free_pad_start(p: SplintParams):
    """Distance from the DIP crease to where the cradle under the pad stops (None = covers the tip).
    The cradle always keeps at least 45% of the fingertip segment so the tip stays supported."""
    if p.tip_free <= 0:
        return None
    return max(p.dist_length - p.tip_free - p.pad_extra, 0.45 * p.dist_length)


def validate(p: SplintParams) -> list[str]:
    """Return a list of human-readable problems. An empty list means it's good to build."""
    problems = []
    if p.finger not in FINGER_TYPES:
        problems.append(f"Finger must be one of {', '.join(FINGER_TYPES)}.")
    for name, (lo, hi) in LIMITS.items():
        v = getattr(p, name)
        if not (lo <= v <= hi):
            problems.append(f"{name} = {v:g} mm is outside the supported range {lo}-{hi}.")
    if p.tip_width > p.dist_width + 0.5:
        problems.append("Fingertip width is bigger than the width just past the joint. Check both measurements.")
    if p.dist_width > p.joint_width + 2:
        problems.append("The fingertip segment is much wider than the joint. Check the joint width.")
    if p.hole_gap < 1.2:
        problems.append("Holes are too close together: keep at least 1.2 mm of plastic between them.")
    if sleeve_length(p) < 8:
        problems.append("Middle segment is too short to hold a sleeve. Check the middle segment length.")
    for a in (p.splint_kit_angles if p.splint_kit else ()):
        if not 0 <= a <= 30:
            problems.append(f"Kit angle {a} deg is outside 0-30 deg.")
    for a in (p.guard_kit_angles if p.guard_kit else ()):
        if not 0 <= a <= 75:
            problems.append(f"Guard kit angle {a} deg is outside 0-75 deg.")
    if p.tip_free > 0.5 * p.dist_length:
        problems.append("The free fingertip length is more than half the fingertip segment, so there'd be almost nothing left to support it.")
    if p.hole_shape not in ("round", "oval"):
        problems.append("Hole shape must be round or oval.")
    if p.slot_taper >= p.slot_clearance:
        problems.append("Slot taper must be smaller than the slot clearance, or the rail will jam.")
    if p.guard and not p.slot:
        problems.append("The guard needs the slotted splint.")
    return problems
