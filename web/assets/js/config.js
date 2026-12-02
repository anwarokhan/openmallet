// Site-wide settings.
export const CONFIG = {
  pyodideIndex: "https://cdn.jsdelivr.net/pyodide/v314.0.8/full/",
  // Generator source files (copied from /generator by tools/sync_web.py)
  pyFiles: ["__init__.py", "params.py", "geometry.py", "mesher.py", "generate.py", "bambu.py", "bambu_profiles.json"],
  previewStep: 0.3,      // mm, for the on-screen model
  downloadStep: 0.15,    // mm, for STL downloads
  splintKitAngles: [5, 10, 15, 20],
  guardKitAngles: [30, 40, 50, 60],
  repoUrl: "https://github.com/Sandations/openmallet",
};
