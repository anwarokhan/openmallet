"""Build the ready-made project files hosted in web/files/.

    python tools/build_files.py

Writes fit-test-<printer>.3mf and original-fit-<printer>.3mf (PETG) for every
Bambu printer, plus -asa and -abs versions wherever Bambu has a profile for them. They are Bambu Studio projects, but the meshes sit in the
standard 3MF core, so PrusaSlicer, OrcaSlicer, Cura and others open them too.
"""
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "generator"))

from openmallet.params import original_fit  # noqa: E402
from openmallet.generate import build_parts, fit_test_parts  # noqa: E402
from openmallet.bambu import printers, project_bytes  # noqa: E402

OUT = os.path.join(ROOT, "web", "files")


def main():
    os.makedirs(OUT, exist_ok=True)
    p = original_fit()
    fit = fit_test_parts(p, step=0.1)
    orig = build_parts(p, step=0.15, progress=None, pose="print")
    for key, pr in printers().items():
      for mat in ("PETG", "ASA", "ABS"):
        if not pr.get(mat):
            continue
        suffix = "" if mat == "PETG" else "-" + mat.lower()
        for name, parts, title in (
            ("fit-test", fit, "OpenMallet dovetail fit test"),
            ("original-fit", orig, "OpenMallet original fit (splint + guard)"),
        ):
            path = os.path.join(OUT, f"{name}-{key.lower()}{suffix}.3mf")
            open(path, "wb").write(project_bytes(parts, mat, title=title, printer=key))
            print(f"  {path}")


if __name__ == "__main__":
    main()
