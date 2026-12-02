// Printer + filament pickers and "Open in Bambu Studio" for files hosted on this site. Bambu Studio
// downloads the file itself, so this only works for files with a public URL (not ones made in your browser).
import { CONFIG } from "./config.js";
const mac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
let printer = localStorage.getItem("openmallet.printer") || "X1C";
let mat = localStorage.getItem("openmallet.material") || "PETG";
const pick = document.getElementById("guide-printer");
const matPick = document.getElementById("guide-mat");
pick.innerHTML = CONFIG.printers.map(p => `<button type="button" role="radio" data-val="${p.id}">${p.label}</button>`).join("");
matPick.innerHTML = CONFIG.materials.map(m => `<button type="button" role="radio" data-val="${m.id}">${m.id}</button>`).join("");
const pr = () => CONFIG.printers.find(p => p.id === printer) || CONFIG.printers[0];
// PETG files keep their original names; ASA and ABS ones get the filament on the end
const fileFor = (base) => `files/${base}-${printer.toLowerCase()}${mat === "PETG" ? "" : "-" + mat.toLowerCase()}.3mf`;
function refresh() {
  if (mat !== "PETG" && !pr()[mat.toLowerCase()]) mat = "PETG";
  pick.querySelectorAll("button").forEach(b => b.setAttribute("aria-checked", String(b.dataset.val === printer)));
  matPick.querySelectorAll("button").forEach(b => {
    b.setAttribute("aria-checked", String(b.dataset.val === mat));
    b.disabled = b.dataset.val !== "PETG" && !pr()[b.dataset.val.toLowerCase()];
  });
  document.getElementById("guide-mat-note").textContent = CONFIG.materialNote(pr(), mat);
  document.querySelectorAll("[data-dl]").forEach(a => a.href = fileFor(a.dataset.dl));
}
pick.addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  printer = b.dataset.val; localStorage.setItem("openmallet.printer", printer); refresh();
});
matPick.addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b || b.disabled) return;
  mat = b.dataset.val; localStorage.setItem("openmallet.material", mat); refresh();
});
for (const b of document.querySelectorAll("[data-open]")) {
  b.addEventListener("click", () => {
    const url = new URL(fileFor(b.dataset.open), location.href).href;
    location.href = mac ? "bambustudioopen://" + encodeURIComponent(url)
                        : "bambustudio://open?file=" + encodeURIComponent(url);
  });
}
refresh();
