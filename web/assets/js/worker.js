// Runs the Python generator (generator/openmallet) inside Pyodide, off the main thread.
let py = null;
let ready = null;

async function boot(cfg) {
  const { loadPyodide } = await import(new URL("pyodide.mjs", new URL(cfg.pyodideIndex, self.location.href)).href);
  py = await loadPyodide({ indexURL: new URL(cfg.pyodideIndex, self.location.href).href });
  postMessage({ type: "status", text: "Loading numpy" });
  await py.loadPackage("numpy");
  py.FS.mkdirTree("/pkg/openmallet");
  for (const f of cfg.pyFiles) {
    const r = await fetch(cfg.pyBase + f, { cache: "no-cache" });
    if (!r.ok) throw new Error("Couldn't load generator file " + f);
    py.FS.writeFile("/pkg/openmallet/" + f, new Uint8Array(await r.arrayBuffer()));
  }
  await py.runPythonAsync(`
import sys; sys.path.insert(0, "/pkg")
import numpy as np, json
from openmallet import SplintParams, build_parts, validate
from openmallet.geometry import FingerModel
from openmallet.generate import _mesh
from openmallet.mesher import stl_bytes

def om_build(js_params, step, which, finger):
    p = SplintParams.from_dict(json.loads(js_params))
    problems = validate(p)
    if problems:
        return {"error": problems}
    parts = build_parts(p, step=step, which=which)
    out = []
    for q in parts:
        out.append({"name": q["name"], "kind": q["kind"], "angle": q["angle"], "holes": q["holes"],
                    "verts": q["verts"].astype(np.float32).ravel(), "faces": q["faces"].astype(np.uint32).ravel()})
    if finger:
        fm = FingerModel(p)
        v, f = _mesh(fm, max(step, 0.45))
        v = v.copy(); v[:, 2] -= fm.sp.z_bottom
        out.append({"name": "finger", "kind": "finger", "angle": 0, "holes": 0,
                    "verts": v.astype(np.float32).ravel(), "faces": f.astype(np.uint32).ravel()})
    return {"parts": out}

_cache = {}

def _parts(js_params, step):
    key = (js_params, step)
    if key not in _cache:
        _cache.clear()
        _cache[key] = build_parts(SplintParams.from_dict(json.loads(js_params)), step=step, pose="print")
    return _cache[key]

def om_printers():
    from openmallet.bambu import printers
    return json.dumps(printers())

def om_files(js_params, step, what, material, printer):
    import io, zipfile
    from openmallet.bambu import project_bytes
    from openmallet.generate import bundle_name
    parts = _parts(js_params, step)
    p = SplintParams.from_dict(json.loads(js_params))
    if what == "project":
        title = bundle_name(p).replace("_", " ")
        return [(bundle_name(p, printer, material) + ".3mf", project_bytes(parts, material, title=title, printer=printer))]
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for q in parts:
            z.writestr(q["name"] + ".stl", stl_bytes(q["verts"], q["faces"], q["name"]))
        z.writestr("params.json", js_params)
        z.writestr("CREDITS.txt", "OpenMallet by Anwar Khan\\nhttps://github.com/anwarokhan/openmallet\\n\\n"
                   "These splint files are licensed CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/).\\n"
                   "You can print, share, change and sell them. Wherever you share them, a remix of them or\\n"
                   "something made from them, credit: OpenMallet by Anwar Khan, licensed CC BY 4.0.\\n")
    return [(bundle_name(p) + "_stl.zip", buf.getvalue())]
`);
}

onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.type === "init") {
      postMessage({ type: "status", text: "Starting Python" });
      ready = boot(m.cfg);
      await ready;
      postMessage({ type: "ready" });
      return;
    }
    await ready;
    if (m.type === "build") {
      const t0 = performance.now();
      const res = py.globals.get("om_build")(JSON.stringify(m.params), m.step, m.which, true).toJs({ dict_converter: Object.fromEntries });
      if (res.error) { postMessage({ type: "invalid", id: m.id, problems: res.error }); return; }
      const parts = res.parts.map(p => ({ ...p, verts: new Float32Array(p.verts), faces: new Uint32Array(p.faces) }));
      postMessage({ type: "built", id: m.id, parts, ms: performance.now() - t0 },
        parts.flatMap(p => [p.verts.buffer, p.faces.buffer]));
    } else if (m.type === "files") {
      const files = py.globals.get("om_files")(JSON.stringify(m.params), m.step, m.what, m.material || "PETG", m.printer || "X1C").toJs();
      const out = files.map(([name, bytes]) => ({ name, bytes: new Uint8Array(bytes) }));
      postMessage({ type: "files", id: m.id, files: out }, out.map(f => f.bytes.buffer));
    }
  } catch (err) {
    postMessage({ type: "error", id: m.id, text: String(err && err.message || err) });
  }
};
