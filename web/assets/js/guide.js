// Printer picker + "Open in Bambu Studio" for files hosted on this site. Bambu Studio downloads
// the file itself, so this only works for files with a public URL (not ones made in your browser).
import { CONFIG } from "./config.js";
const mac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
let printer = localStorage.getItem("openmallet.printer") || "X1C";
const pick = document.getElementById("guide-printer");
pick.innerHTML = CONFIG.printers.map(p => `<button type="button" role="radio" data-val="${p.id}">${p.label}</button>`).join("");
const fileFor = (base) => `files/${base}-${printer.toLowerCase()}.3mf`;
function refresh() {
  pick.querySelectorAll("button").forEach(b => b.setAttribute("aria-checked", String(b.dataset.val === printer)));
  document.querySelectorAll("[data-dl]").forEach(a => a.href = fileFor(a.dataset.dl));
}
pick.addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  printer = b.dataset.val; localStorage.setItem("openmallet.printer", printer); refresh();
});
for (const b of document.querySelectorAll("[data-open]")) {
  b.addEventListener("click", () => {
    const url = new URL(fileFor(b.dataset.open), location.href).href;
    location.href = mac ? "bambustudioopen://" + encodeURIComponent(url)
                        : "bambustudio://open?file=" + encodeURIComponent(url);
  });
}
refresh();
