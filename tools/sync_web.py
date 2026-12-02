"""Copy the generator into the website and rebuild the homepage model.

    python tools/sync_web.py            # copy .py files only
    python tools/sync_web.py --models   # also regenerate web/assets/models/hero.bin
"""
import json, os, shutil, struct, sys
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "generator", "openmallet")
DST = os.path.join(ROOT, "web", "py", "openmallet")
FILES = ["__init__.py", "params.py", "geometry.py", "mesher.py", "generate.py", "bambu.py", "bambu_profiles.json"]


def copy_py():
    os.makedirs(DST, exist_ok=True)
    for f in FILES:
        shutil.copy2(os.path.join(SRC, f), os.path.join(DST, f))
    print("copied", len(FILES), "generator files to web/py/openmallet")


def pack(parts, path):
    """JSON header + int16 quantised vertices + uint32 faces (see viewer.js loadPackedParts)."""
    allv = np.vstack([p["verts"] for p in parts])
    origin = allv.min(0); scale = float((allv.max(0) - origin).max() / 65000.0)
    head = {"origin": origin.tolist(), "scale": scale, "parts": []}
    blobs = []
    for p in parts:
        q = np.round((p["verts"] - origin) / scale - 32500).astype(np.int16)
        head["parts"].append({"kind": p["kind"], "name": p["name"], "nv": len(q), "nf": len(p["faces"])})
        blobs.append((q, p["faces"].astype(np.uint32)))
    head["origin"] = (origin + 32500 * scale).tolist()
    hb = json.dumps(head).encode()
    out = bytearray(struct.pack("<I", len(hb)) + hb)
    for q, f in blobs:
        out += b"\0" * ((-len(out)) % 4); out += q.tobytes()
        out += b"\0" * ((-len(out)) % 4); out += f.tobytes()
    open(path, "wb").write(out)
    print("wrote", path, f"{len(out)/1e6:.2f} MB")


def models():
    sys.path.insert(0, os.path.join(ROOT, "generator"))
    from openmallet import original_fit, build_parts
    from openmallet.geometry import FingerModel
    from openmallet.generate import _mesh
    p = original_fit()
    parts = build_parts(p, step=0.25, which="preview")
    fm = FingerModel(p)
    v, f = _mesh(fm, 0.5)
    v = v.copy(); v[:, 2] -= fm.sp.z_bottom
    parts.append(dict(kind="finger", name="finger", verts=v, faces=f))
    os.makedirs(os.path.join(ROOT, "web", "assets", "models"), exist_ok=True)
    pack(parts, os.path.join(ROOT, "web", "assets", "models", "hero.bin"))


if __name__ == "__main__":
    copy_py()
    if "--models" in sys.argv:
        models()
