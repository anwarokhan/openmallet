# OpenMallet

An open-source, custom-fit splint for mallet finger. You enter a few caliper measurements of your finger, and a Python generator builds a perforated, fully rounded splint that fits it. There's also an optional knuckle guard that clicks onto the back of the splint. The website runs the same generator in your browser and shows the result in 3D.

It started as a splint I designed for my dad after he injured his finger. The original Fusion 360 model was measured and rebuilt from scratch so the design can be resized for anyone.

> **This is experimental.** It isn't a medical device and hasn't been reviewed by medical professionals. Talk to your doctor or hand therapist before using it.

## What's in here

| Folder | What it is |
|---|---|
| `generator/openmallet/` | The generator. Plain Python plus numpy, no CAD kernel needed. |
| `web/` | The website: homepage, splint creator, print-file downloads and the print guide. Static files, ready for GitHub Pages. |
| `future/` | The cart and checkout pages, parked until there's a reason to sell printed splints. |
| `tests/` | Checks that every preset builds a watertight mesh and that the guard never collides with the splint or the finger. |
| `tools/` | `sync_web.py` copies the generator into the site and rebuilds the homepage model. `render.py` is a quick preview renderer. |
| `docs/` | The measurements pulled from the original design, a printing guide, and notes on ordering. |

## Generate a splint from the command line

```bash
pip install numpy
cd generator
python -m openmallet --preset middle --mid-width 16.8 --dip-angle 10 --out ../out
python -m openmallet --preset original --guard --kit --guard-kit --fit-test --bambu PETG --out ../out
python -m openmallet --params my_finger.json --out ../out
```

Every measurement and option is a flag (`python -m openmallet --help`). `--step` sets the mesh resolution in millimetres. The default of 0.12 mm is print quality, and 0.3 mm is fine for a quick look.

Or from Python:

```python
from openmallet import preset, generate
result = generate(preset("ring", mid_width=16.2, dip_angle=8, guard=True))
for part in result["parts"]:
    open(part["file"], "wb").write(part["stl"])
```

## How the geometry works

Every part is a signed distance function. The finger is a bent tube with an asymmetric elliptical cross-section that changes along its length, with the DIP bend at your chosen angle. The splint wall is a plate of constant thickness around that tube. Its outline (the sleeve, the cradle under the fingertip, the opening on the nail side, the free fingertip and every vent hole) is drawn in the surface's own coordinates. The plate is a rounded extrusion of that outline, so every rim and hole edge comes out fully rounded with no fillet operations to fail. Add-ons like the slot pad and the guard's arm are smooth-unioned on, which gives them real fillets too.

A block-sparse mesher only evaluates the field near the surface, then numpy surface nets turns it into a watertight mesh. There's no scikit-image or CAD kernel, which is why it runs under Pyodide in the browser. A preview takes about 4 seconds there.

Holes follow a staggered grid that wraps the finger seamlessly and are cut along the surface normal. A hole is dropped if its centre lands too close to a rim, the bend at the joint, or the guard slot, so the plastic stays solid wherever it changes direction or carries load.

## Bambu Studio projects

`openmallet/bambu.py` writes a `.3mf` that Bambu Studio opens as a project: every part is placed on one plate, and the settings come from Bambu Lab's own X1 Carbon profiles (0.4 mm nozzle, 0.12 mm Fine, PETG HF, ASA or ABS), flattened from the Bambu Studio repo into `bambu_profiles.json`. On top of those it sets 4 wall loops, a 4 mm outer brim, back seams, tree supports (auto, small overhangs removed), limited to critical regions on the splints. The website builds the same file in the browser. The files under `web/files/` are hosted, so the print guide can open them straight in Bambu Studio with the same `bambustudio://open?file=` link MakerWorld uses.

## The guard joint

The guard's rail is a 4.2 mm dovetail with 22 degree flanks that slides into a low pad on the back of the splint from the knuckle end. Three things keep it there:

- **Clearance:** the slot is 0.10 mm per side at the mouth (`slot_clearance`).
- **Taper lock:** the slot is 0.06 mm per side tighter at its closed end (`slot_taper`), so the rail wedges in as it slides home.
- **Detent:** a bump on the rail (`detent` 0.6 mm by default) clicks into a dimple at the end of the slot.

These defaults are tuned for PETG on a Bambu X1C at 0.12 mm layers. Printers differ, so print the fit-test coupons (`--fit-test`) and use the clearance that slides in firmly and clicks.

## Website

`web/` is plain HTML, CSS and JavaScript with three.js vendored in. To run it locally:

```bash
python tools/sync_web.py --models
cd web && python -m http.server 8000
```

Then open http://localhost:8000. The creator loads Pyodide from jsDelivr. To use a self-hosted copy instead, add `?pyodide=/path/to/pyodide/` to the URL.

Pushing to `main` deploys `web/` to GitHub Pages through `.github/workflows/pages.yml`.

## Tests

```bash
pip install numpy trimesh pytest
pytest tests
```

## License

OpenMallet is open source, in two parts:

- **The designs** (the splint and guard, every STL and 3MF the generator makes, and the site's renders, diagrams and text) are under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). You can use, share, change and sell them, as long as you credit the designer wherever you share them: *OpenMallet by Anwar Khan, https://github.com/anwarokhan/openmallet, licensed CC BY 4.0*. See `LICENSE-DESIGNS.md`.
- **The code** (`generator/`, `web/`, `tools/`) is under the MIT License, which also requires keeping the copyright notice with any copy. See `LICENSE`.

three.js is MIT-licensed by its authors (`web/vendor/three/LICENSE`).

## Live site

https://anwarokhan.github.io/openmallet/
