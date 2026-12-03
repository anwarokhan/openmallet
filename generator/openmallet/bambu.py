"""Write a Bambu Studio project (.3mf) with every part on one plate and print settings filled in.

The settings start from Bambu Lab's own system profiles for the chosen printer (X1 Carbon,
X1E, P1S, P1P, A1 or A1 mini, all with the 0.4 mm nozzle), the "0.12mm Fine" process and
PETG HF, ASA or ABS filament, flattened into one config the way Bambu Studio stores a project. A few overrides suit a thin, perforated splint:

* 4 wall loops, so a 1.7 mm wall is solid perimeter with no infill around the holes
* an outer brim, because a splint standing on its rim has a small footprint
* seams placed at the back, scarfed on every loop so the inside has no seam bump
* travel kept off the holes and the finger cavity, so no strings end up inside
* PETG a little cooler with a bit more fan and a slower outer wall, for a smoother skin
* ASA left on Bambu's settings (it gets vapor smoothed) with a wider brim against warping
* ABS the same, with a wider brim still: it shrinks and warps more than ASA
* supports on globally: tree (auto), with small overhangs removed; everything else is Bambu's default
* splints override that: supports only for critical regions (cantilevers and floating
  overhangs), so the gentle overhangs of the finger cavity don't get any, and an outer-only brim
"""
from __future__ import annotations

import io, json, math, os, zipfile, uuid
import numpy as np

_HERE = os.path.dirname(os.path.abspath(__file__))
APP = "BambuStudio-02.04.00.70"   # version tag Bambu Studio checks before it loads project settings

PROCESS_OVERRIDES = {
    "wall_loops": "4",
    "brim_type": "outer_only",
    "brim_width": "4",
    "brim_object_gap": "0.1",
    "seam_position": "back",
    "enable_support": "1",
    "support_type": "tree(auto)",
    "support_remove_small_overhang": "1",
    "outer_wall_speed": "60",
    "sparse_infill_density": "20%",
    # Travel around the holes instead of over them. With "off" the nozzle crosses the
    # perforations and the finger cavity and leaves fine strings inside, which is what makes
    # the inside of the splint feel fuzzy and scratchy.
    "reduce_crossing_wall": "1",
    # Scarf seams on every loop, including the finger cavity (a hole in each layer),
    # so there's no seam bump on the inside.
    "seam_slope_type": "all",
}
# Extra process settings per material.
MATERIAL_PROCESS = {
    # PETG: a slower outer wall gives a smoother skin on both faces of the wall.
    "PETG": {"outer_wall_speed": "45"},
    # ASA gets vapor smoothed afterwards, so the surface matters less than staying flat:
    # a wider brim against warping.
    "ASA": {"brim_width": "6"},
    # ABS shrinks more than ASA as it cools, so it gets the widest brim. It's also vapor
    # smoothed afterwards, so Bambu's own speeds are fine.
    "ABS": {"brim_width": "8"},
}
# Per-object overrides for the splints. A splint stands on its rim; its one real problem is a
# floating cantilever that needs holding up. Full supports would also reach up inside the finger
# cavity and mark the surface that touches skin, so the splint gets tree supports for critical
# regions only (Bambu's "Support critical regions only": sharp tails, cantilevers and the like).
# The brim stays on the outside only.
SPLINT_OBJECT = [
    ("enable_support", "1"),
    ("support_type", "tree(auto)"),
    ("support_critical_regions_only", "1"),
    ("support_remove_small_overhang", "1"),
    ("brim_type", "outer_only"),
]

FILAMENT_OVERRIDES = {
    # PETG oozes and strings when it's hot and under-cooled. 240 instead of 245 and a bit
    # more fan (still moderate, so layers stay well bonded) leave far fewer whiskers.
    "PETG": {"nozzle_temperature": "240", "fan_max_speed": "50", "fan_min_speed": "30"},
    # ASA: Bambu's own settings. Its stringing is light and the acetone vapor smooths what's left.
    "ASA": {},
    # ABS: Bambu's own settings, for the same reason.
    "ABS": {},
}


def _fit(base, v):
    """Match Bambu's storage format: per-extruder settings are lists, so repeat the value."""
    if isinstance(v, list):
        return v
    if isinstance(base, list):
        return [str(v)] * max(1, len(base))
    return str(v)


_DATA = None


def _data():
    global _DATA
    if _DATA is None:
        with open(os.path.join(_HERE, "bambu_profiles.json")) as f:
            _DATA = json.load(f)
    return _DATA


def printers():
    """{id: {label, machine, process, PETG, ASA, ABS (None where Bambu has no profile), bed [w, h], enclosed}}"""
    return _data()["printers"]


def project_config(material="PETG", printer="X1C"):
    prof = _data()["profiles"]
    pr = printers()[printer]
    fil_name = pr[material]
    if not fil_name:
        raise ValueError(f"Bambu has no {material} profile for the {pr['label']}.")
    MACHINE, PROCESS = pr["machine"], pr["process"]
    cfg = {}
    cfg.update(prof[MACHINE])
    cfg.update(prof[PROCESS])
    cfg.update(prof[fil_name])
    proc = {**PROCESS_OVERRIDES, **MATERIAL_PROCESS.get(material, {})}
    fil = FILAMENT_OVERRIDES[material]
    for k, v in {**proc, **fil}.items():
        cfg[k] = _fit(cfg.get(k), v)
    cfg["curr_bed_type"] = "Textured PEI Plate"
    cfg["print_settings_id"] = PROCESS
    cfg["printer_settings_id"] = MACHINE
    cfg["filament_settings_id"] = [fil_name]
    cfg["inherits_group"] = [PROCESS, fil_name, MACHINE]
    cfg["different_settings_to_system"] = [
        ";".join(sorted(proc)),
        ";".join(sorted(fil)),
        "",
    ]
    cfg["name"] = "project_settings"
    cfg["from"] = "project"
    cfg["version"] = APP.split("-", 1)[1]
    return cfg


def _arrange(parts, gap=8.0, bed=(256.0, 256.0)):
    """Shelf-pack part footprints on the plate, centred. Returns XY offsets."""
    boxes = []
    for p in parts:
        v = p["verts"]
        lo, hi = v.min(0), v.max(0)
        boxes.append((hi[0] - lo[0], hi[1] - lo[1], lo, hi))
    order = sorted(range(len(parts)), key=lambda i: -boxes[i][1])
    x = y = row_h = 0.0
    pos = {}
    for i in order:
        w, h = boxes[i][0], boxes[i][1]
        if x > 0 and x + w > bed[0] - 16:
            x, y = 0.0, y + row_h + gap
            row_h = 0.0
        pos[i] = (x, y)
        x += w + gap
        row_h = max(row_h, h)
    tot_w = max(pos[i][0] + boxes[i][0] for i in pos)
    tot_h = max(pos[i][1] + boxes[i][1] for i in pos)
    ox, oy = (bed[0] - tot_w) / 2, (bed[1] - tot_h) / 2
    offs = []
    for i in range(len(parts)):
        w, h, lo, hi = boxes[i]
        offs.append((ox + pos[i][0] - lo[0], oy + pos[i][1] - lo[1], -lo[2]))
    return offs


def project_bytes(parts, material="PETG", title="OpenMallet splint", printer="X1C"):
    """parts: list of dicts with name, kind, verts (N,3), faces (M,3)."""
    offs = _arrange(parts, bed=tuple(printers()[printer]["bed"]))
    objs, items, settings_objs, plate_insts = [], [], [], []
    for i, (p, (dx, dy, dz)) in enumerate(zip(parts, offs), start=1):
        v = np.asarray(p["verts"], float)
        f = np.asarray(p["faces"], int)
        vs = "".join(f'<vertex x="{a:.3f}" y="{b:.3f}" z="{c:.3f}"/>' for a, b, c in v)
        ts = "".join(f'<triangle v1="{a}" v2="{b}" v3="{c}"/>' for a, b, c in f)
        uid = str(uuid.uuid5(uuid.NAMESPACE_URL, f"openmallet/{p['name']}/{i}"))
        iid = str(uuid.uuid5(uuid.NAMESPACE_URL, f"openmallet/{p['name']}/{i}/item"))
        objs.append(f'<object id="{i}" name="{p["name"]}" p:UUID="{uid}" type="model"><mesh><vertices>{vs}</vertices>'
                    f'<triangles>{ts}</triangles></mesh></object>')
        items.append(f'<item objectid="{i}" p:UUID="{iid}" transform="1 0 0 0 1 0 0 0 1 {dx:.4f} {dy:.4f} {dz:.4f}" printable="1"/>')
        meta = [("name", p["name"]), ("extruder", "1")]
        if p.get("kind") == "splint":
            meta += SPLINT_OBJECT
        settings_objs.append(f'  <object id="{i}">\n' + "".join(
            f'    <metadata key="{k}" value="{val}"/>\n' for k, val in meta) + "  </object>\n")
        plate_insts.append(f'    <model_instance>\n      <metadata key="object_id" value="{i}"/>\n'
                           f'      <metadata key="instance_id" value="0"/>\n      <metadata key="identify_id" value="{100 + i}"/>\n'
                           f'    </model_instance>\n')

    build_id = str(uuid.uuid5(uuid.NAMESPACE_URL, "openmallet/build/" + title))
    md = {
        "Application": APP, "BambuStudio:3mfVersion": "1", "Title": title,
        "Designer": "Anwar Khan",
        "Description": "OpenMallet splint by Anwar Khan. Design licensed CC BY 4.0: credit "
                       "'OpenMallet by Anwar Khan' wherever you share it or something made from it.",
        "License": "CC-BY-4.0", "Copyright": "Anwar Khan", "Origin": "https://github.com/anwarokhan/openmallet",
    }
    meta_xml = "".join(f'<metadata name="{k}">{v}</metadata>' for k, v in md.items())
    model = ('<?xml version="1.0" encoding="UTF-8"?>\n'
             '<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" '
             'xmlns:BambuStudio="http://schemas.bambulab.com/package/2021" '
             'xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06" requiredextensions="p">\n'
             f'{meta_xml}\n<resources>{"".join(objs)}</resources>\n<build p:UUID="{build_id}">{"".join(items)}</build>\n</model>\n')
    model_settings = ('<?xml version="1.0" encoding="UTF-8"?>\n<config>\n' + "".join(settings_objs) +
                      '  <plate>\n    <metadata key="plater_id" value="1"/>\n    <metadata key="plater_name" value="OpenMallet"/>\n'
                      '    <metadata key="locked" value="false"/>\n' + "".join(plate_insts) + '  </plate>\n</config>\n')
    ct = ('<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">\n'
          ' <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>\n'
          ' <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>\n'
          ' <Default Extension="png" ContentType="image/png"/>\n'
          ' <Default Extension="config" ContentType="text/xml"/>\n</Types>\n')
    rels = ('<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n'
            ' <Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>\n'
            '</Relationships>\n')
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", ct)
        z.writestr("_rels/.rels", rels)
        z.writestr("3D/3dmodel.model", model)
        z.writestr("Metadata/project_settings.config", json.dumps(project_config(material, printer), indent=4))
        z.writestr("Metadata/model_settings.config", model_settings)
    return buf.getvalue()
