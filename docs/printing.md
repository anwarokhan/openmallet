# Printing guide (PETG, Bambu X1C)

These are starting points that worked for the geometry. Tune them for your filament.

## Settings

| Setting | Value | Why |
|---|---|---|
| Layer height | 0.12 mm (0.08 mm for the guard rail if you want it extra smooth) | Fine layers keep the rounded rims smooth and the dovetail accurate |
| Wall loops | 4 | A 1.7 mm wall is about 4 line widths, so 4 loops make it solid perimeter all the way through, with no infill gaps around the holes |
| Nozzle / bed | 240 °C / 70 °C (ASA and ABS: Bambu's own profiles) | Hot enough to bond well, cool enough not to string |
| Part cooling | 30 to 50 % | Enough to stop stringing without weakening the layers |
| Outer wall speed | 45 mm/s (ASA 60) | Smoother skin inside and out, cleaner hole edges |
| Avoid crossing walls | On | Travel goes around the holes and the cavity, so no strings end up inside |
| Seam | Back, scarf seams on all walls | Keeps the seam off the pad and leaves no bump inside |
| Plate | Textured PEI | PETG releases cleanly when it cools |

## Orientation

- **Splint:** stand it upright on the knuckle-end rim, fingertip pointing up. The cradle leans 0 to 30 degrees, which prints fine without supports. Printed this way the dovetail runs vertically, so the rail and slot flex within each layer rather than pulling layers apart.
- **Guard:** stand the rail upright, the same way it sits in the slot, and support the shell with tree supports. The rail and its flanks stay support-free and accurate.
- **Fit-test coupons:** print them as generated (upright). Slide each rail into its own block. Pick the clearance that slides in with firm thumb pressure and clicks at the end, then use that value for `slot_clearance`. Each block has 1 to 4 ridges on its side to tell them apart.

## Smoothing

Acetone vapour smoothing works on ABS and ASA, not PETG. PETG only dissolves in much harsher solvents such as dichloromethane, which isn't safe to use at home. If you want vapour-smoothed splints, print them in ASA or ABS and smooth with acetone (ABS smooths faster; ASA warps less and doesn't yellow in sunlight), outdoors or with proper ventilation. Smoothing also rounds off hole edges and can change the dovetail fit, so mask the slot and the rail, or re-test the fit afterwards.

Whatever material you use, wash the splint in warm soapy water before wearing it.
