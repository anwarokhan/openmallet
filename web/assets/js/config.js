// Site-wide settings. Prices are placeholders: set real ones before taking orders.
export const CONFIG = {
  pyodideIndex: "https://cdn.jsdelivr.net/pyodide/v314.0.8/full/",
  // Generator source files (copied from /generator by tools/sync_web.py)
  pyFiles: ["__init__.py", "params.py", "geometry.py", "mesher.py", "generate.py"],
  previewStep: 0.3,      // mm, for the on-screen model
  downloadStep: 0.15,    // mm, for STL downloads
  splintKitAngles: [5, 10, 15, 20],
  guardKitAngles: [30, 40, 50, 60],
  currency: "USD",
  prices: {
    splint: 24,
    splintKit: 64,       // four splints
    guard: 12,
    guardKit: 36,        // four guards
    shipping: 6,
  },
  repoUrl: "https://github.com/Sandations/openmallet",
};
export const money = (n) => new Intl.NumberFormat("en-US", { style: "currency", currency: CONFIG.currency }).format(n);
