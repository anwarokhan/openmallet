// Site-wide settings.
export const CONFIG = {
  pyodideIndex: "https://cdn.jsdelivr.net/pyodide/v314.0.8/full/",
  // Generator source files (copied from /generator by tools/sync_web.py)
  pyFiles: ["__init__.py", "params.py", "geometry.py", "mesher.py", "generate.py", "bambu.py", "bambu_profiles.json"],
  previewStep: 0.3,      // mm, for the on-screen model
  downloadStep: 0.15,    // mm, for STL downloads
  splintKitAngles: [5, 10, 15, 20],
  guardKitAngles: [5, 10, 15, 20],
  // Bambu printers the projects are built for (profiles live in generator/openmallet/bambu_profiles.json)
  printers: [
    { id: "X1C", label: "X1 Carbon", enclosed: true, asa: true, abs: true },
    { id: "X1E", label: "X1E", enclosed: true, asa: true, abs: true },
    { id: "P1S", label: "P1S", enclosed: true, asa: true, abs: true },
    { id: "P1P", label: "P1P", enclosed: false, asa: true, abs: true },
    { id: "A1", label: "A1", enclosed: false, asa: true, abs: true },
    { id: "A1M", label: "A1 mini", enclosed: false, asa: false, abs: false },
  ],
  // Filaments with a Bambu Studio profile (the printer flags above say which printers have one)
  materials: [
    { id: "PETG", note: "tough, no smoothing" },
    { id: "ASA", note: "vapor smooth, UV-proof" },
    { id: "ABS", note: "vapor smooths fastest" },
  ],
  // what to tell people when a filament needs care on their printer
  materialNote(pr, mat) {
    if (mat === "PETG") return "";
    const has = pr[mat.toLowerCase()];
    if (!has) return `Bambu has no ${mat} profile for the ${pr.label}, so it's PETG only.`;
    if (!pr.enclosed) return `${mat} can warp on an open printer${mat === "ABS" ? ", more than ASA" : ""}. Print it in a warm room with no drafts, or use PETG.`;
    return "";
  },
  repoUrl: "https://github.com/anwarokhan/openmallet",
  // Reviews + contact backend (Google Apps Script web app, see /backend). Empty = forms switched off.
  apiUrl: "https://script.google.com/macros/s/AKfycbx7SOlE3OGgE13G3SzL6-bF4S53E3yfV7Q7Nr4ZkVY39lXUVrSCqu74KlyqYH9N-LEz/exec",
};
