import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "generator"))
import numpy as np
import pytest
import trimesh
from openmallet import preset, original_fit, validate, build_parts, FINGER_TYPES
from openmallet.geometry import SplintModel, GuardModel
from openmallet.mesher import mesh_sdf

STEP = 0.3


def _check(parts):
    for p in parts:
        m = trimesh.Trimesh(p["verts"], p["faces"], process=False)
        assert m.is_watertight, p["name"]
        assert m.volume > 100, p["name"]


@pytest.mark.parametrize("finger", FINGER_TYPES)
def test_presets_build(finger):
    p = preset(finger, guard=True)
    assert validate(p) == []
    _check(build_parts(p, step=STEP))


def test_original_fit_full_kit():
    p = original_fit().copy(splint_kit=True, guard_kit=True)
    parts = build_parts(p, step=STEP)
    assert len(parts) == 8
    _check(parts)


def test_noslot_and_oval_holes():
    _check(build_parts(preset("ring", slot=False, hole_shape="oval"), step=STEP))


@pytest.mark.parametrize("dip,guard", [(0, 0), (10, 30), (20, 45), (30, 75)])
def test_guard_never_hits_splint_or_finger(dip, guard):
    p = original_fit().copy(dip_angle=dip, guard_angle=guard)
    sp = SplintModel(p)
    gm = GuardModel(p, splint=sp)
    v, f = mesh_sdf(gm.sdf, *gm.bounds(), step=0.2)
    v = v.astype(float)
    d = sp.sdf(v)
    away_from_detent = np.abs(v[:, 2] - sp.detent_z) > 1.2
    assert int(((d < -0.03) & away_from_detent).sum()) == 0
    assert int((gm.finger(v) < -0.05).sum()) == 0


def test_validation_catches_nonsense():
    assert validate(preset("middle", mid_width=60))
    assert validate(preset("middle", hole_gap=0.8))
    assert validate(preset("middle", tip_free=20, dist_length=22))


def test_bambu_project_has_settings_and_parts():
    import io, json, zipfile
    from openmallet.bambu import project_bytes
    parts = build_parts(original_fit(), step=STEP, pose="print")
    z = zipfile.ZipFile(io.BytesIO(project_bytes(parts, "ASA", printer="X1C")))
    cfg = json.loads(z.read("Metadata/project_settings.config"))
    assert cfg["filament_settings_id"] == ["Bambu ASA @BBL X1C 0.4 nozzle"]
    assert cfg["layer_height"] == "0.12" and cfg["wall_loops"] == "4"
    model = z.read("3D/3dmodel.model").decode()
    assert "BambuStudio-" in model and model.count("<object ") == len(parts)
    # supports on globally for every object: tree (auto), small overhangs removed
    assert cfg["enable_support"] == "1" and cfg["support_type"] == "tree(auto)"
    assert cfg["support_remove_small_overhang"] == "1"
    # splints override: supports for critical regions only (not the cavity) and an outer-only brim
    ms = z.read("Metadata/model_settings.config").decode()
    n_splints = sum(1 for q in parts if q["kind"] == "splint")
    assert ms.count('key="support_critical_regions_only" value="1"') == n_splints
    assert ms.count('key="brim_type" value="outer_only"') == n_splints


@pytest.mark.parametrize("printer", ["X1C", "X1E", "P1S", "P1P", "A1", "A1M"])
def test_every_printer_gets_its_own_profiles(printer):
    import io, json, zipfile
    from openmallet.bambu import project_bytes, printers
    parts = build_parts(preset("pinky"), step=0.5, pose="print")
    cfg = json.loads(zipfile.ZipFile(io.BytesIO(project_bytes(parts, "PETG", printer=printer))).read("Metadata/project_settings.config"))
    assert cfg["printer_settings_id"] == printers()[printer]["machine"]


def test_fit_test_is_small():
    from openmallet.generate import fit_test_parts
    parts = fit_test_parts(original_fit(), step=0.15)
    vol = sum(trimesh.Trimesh(p["verts"], p["faces"], process=False).volume for p in parts)
    assert vol < 1200          # well under 2 g of PETG
    for p in parts:
        assert trimesh.Trimesh(p["verts"], p["faces"], process=False).is_watertight


def test_abs_profile():
    from openmallet.bambu import project_config
    cfg = project_config("ABS", "X1C")
    assert cfg["filament_settings_id"] == ["Bambu ABS @BBL X1C"]
    assert cfg["brim_width"] == "8" and cfg["enable_support"] == "1"
    with pytest.raises(ValueError):
        project_config("ABS", "A1M")


def test_hole_presets_follow_shape():
    from openmallet.params import SplintParams
    assert SplintParams().hole_d == 2.3 and SplintParams(hole_shape="oval").hole_d == 2.2
    assert SplintParams().hole_gap == 1.8 and SplintParams().wall == 1.7
