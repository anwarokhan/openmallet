# Geometry pulled from the original Fusion design (v42)

Source files: `Babm Finger Splint v42` and `Babm Finger Splint without slot for extender`
(Fusion project "Bamb Finger Splints"). Everything here was read straight from the
model with the Fusion API: B-rep face geometry, model parameters, and plane sections.
It was not guessed from screenshots.

The v42 timeline has 330 features. The marker sits at 301. Everything after it
(two `Scale1` x1.25 features and a stack of broken extrudes and fillets) is rolled
back and fails to compute, so the state at marker 301 is treated as the real design.
The no-slot file is an earlier copy of the same timeline (marker 295) with the same
fit. Its sleeve, cradle and guard are just separate bodies there.

## Coordinate convention used below

- `+z` runs along the middle phalanx toward the fingertip.
- `+x` is dorsal (nail side), `-x` is palmar (pad side).
- In the Fusion component frame the axes are mirrored (the slot lobe is at `-x`).
  The numbers below are converted to the convention above.

## Splint body (Component7, 238 faces, 1767 mm3)

| Feature | Value | Where it came from |
|---|---|---|
| Sleeve bore, lateral (width) | 16.0 mm | inner cylinder R 8.000 |
| Sleeve bore, dorsal half-depth | 8.0 mm | ray cast from bore axis |
| Sleeve bore, palmar half-depth | 7.2 to 7.5 mm (flattened pad side) | ray cast, palmar side |
| Sleeve bore depth (total) | about 15.3 mm | sum of the above |
| Sleeve length | 17.0 mm (z -0.18 to 16.79) | planar faces |
| Sleeve wall | 1.16 to 1.3 mm (sides and dorsal) | outer R 9.17 to 9.30 vs bore R 8.0 |
| DIP extension angle (cradle axis) | 20.0 deg | `Move1 RotateAngle = -20 deg`, cone axis (0.342, 0, 0.940) |
| Cradle pad line | about 25 deg (20 deg axis + 5 deg taper) | cylinders R 7.376 / 7.015 on a 25.0 deg axis |
| Cradle taper | 5 deg half-angle | `Extrude16 TaperAngle = 5 deg` |
| Cradle length (joint to tip) | 20.1 mm | `Extrude16 AlongDistance = 20.118 mm` |
| Distal bore at the joint | 14.75 mm across (R 7.376) | cylinder face |
| Distal bore, depth | about 14.0 mm (R 7.015) | cylinder face |
| Fingertip bore (end of the taper) | about 11.2 mm | 14.75 - 2 x 20.1 x tan(5 deg) |
| Cradle coverage | palmar side + sides, open on the nail side | sections |
| Cradle wall | about 1.6 mm | symmetry section |
| Fingertip | closed palmar end wall, open dorsally | symmetry section |

## Perforation (Sketch61/62/65/81/83/98/100)

- Main holes: **2.0 mm diameter** (more than 70 of them).
- Tight spots: **1.5 mm** (Sketch62) and 1.22 mm (two side holes).
- Pattern: staggered rows. Row spacing is about 2.5 mm with alternate rows offset, so
  hole centers sit 4.5 to 5 mm apart.
- Holes are cut as straight extrudes from flat sketches. That is why many of them
  break through at odd angles (elliptical faces) or clip edges. The rebuild cuts
  every hole along the local surface normal instead.

## Guard slot (dorsal boss on the sleeve)

| Feature | Value |
|---|---|
| Boss | cylinder R 4.45, axis 8.7 mm dorsal of the bore axis |
| Boss length | runs from the proximal end of the sleeve to about 10 mm up, then blends into the sleeve |
| T-slot head | 4.49 mm wide x 2.38 mm deep |
| T-slot neck (opening) | 1.90 mm wide x 1.44 mm deep |
| Wall between slot and bore | about 1.3 mm |
| Slot ends | open at the proximal (knuckle) end, closed 9.8 mm up (slot ceiling) |

## Guard (Component6, 141 faces, 1309 mm3)

| Feature | Value |
|---|---|
| Shell inner radius | 7.76 mm (bore 15.5 mm) |
| Shell wall | 1.1 mm (outer R 8.87) |
| Shell coverage | about 190 deg (dorsal half plus a little past each side) |
| Shell length | about 21 mm |
| Rail | T-profile, head about 4.35 x 1.1 mm, stem 1.75 mm |
| Rail-to-slot clearance | about 0.07 mm per side (a "tight fit", per the blog) |
| Rail-to-shell angle | **45 deg** |
| Perforation | none |

The rail slides into the slot from the knuckle end. The shell then sits on the nail
side of the proximal phalanx with the PIP at 45 deg of flexion, so it stops the PIP
from straightening past that angle.

## Fillets used in the original

0.5, 0.7, 1.0, 1.5, 2.0, 3.0 and 3.5 mm, applied one feature at a time. A lot of edges
were never filleted, and several fillets in the timeline are in an error state. The
rebuild rounds every edge by construction instead (see the generator README).

## Things deliberately not carried over

- Two horizontal 2 mm channels in a thickened palmar patch at the base of the sleeve
  (purpose unclear, probably left over from an earlier strap idea).
- The rolled-back x1.25 scale and the broken features after marker 301.
