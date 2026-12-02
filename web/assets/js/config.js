// Site-wide settings.
export const CONFIG = {
  pyodideIndex: "https://cdn.jsdelivr.net/pyodide/v314.0.8/full/",
  // Generator source files (copied from /generator by tools/sync_web.py)
  pyFiles: ["__init__.py", "params.py", "geometry.py", "mesher.py", "generate.py", "bambu.py", "bambu_profiles.json"],
  previewStep: 0.3,      // mm, for the on-screen model
  downloadStep: 0.15,    // mm, for STL downloads
  splintKitAngles: [5, 10, 15, 20],
  guardKitAngles: [30, 40, 50, 60],
  // Bambu printers the projects are built for (profiles live in generator/openmallet/bambu_profiles.json)
  printers: [
    { id: "X1C", label: "X1 Carbon", enclosed: true, asa: true },
    { id: "X1E", label: "X1E", enclosed: true, asa: true },
    { id: "P1S", label: "P1S", enclosed: true, asa: true },
    { id: "P1P", label: "P1P", enclosed: false, asa: true },
    { id: "A1", label: "A1", enclosed: false, asa: true },
    { id: "A1M", label: "A1 mini", enclosed: false, asa: false },
  ],
  repoUrl: "https://github.com/anwarokhan/openmallet",
  // Reviews + contact backend (Google Apps Script web app, see /backend). Empty = forms switched off.
  apiUrl: "https://script.google.com/macros/s/AKfycbx7SOlE3OGgE13G3SzL6-bF4S53E3yfV7Q7Nr4ZkVY39lXUVrSCqu74KlyqYH9N-LEz/exec",
};
