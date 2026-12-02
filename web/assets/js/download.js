import { CONFIG } from "./config.js";
import { FIELDS } from "./fields.js";

const $ = (s) => document.querySelector(s);
let order = null;
let sel = null;
try { order = JSON.parse(sessionStorage.getItem("openmallet.order") || "null"); } catch {}
if (!order) { $("#files").hidden = true; $("#none").hidden = false; }
else init();

function partsList(o) {
  const c = o.choices, p = o.params, out = [];
  const finger = c.finger[0].toUpperCase() + c.finger.slice(1);
  const slot = p.slot ? "with guard slot" : "no guard slot";
  if (c.kit === "kit") out.push(["Splint angle kit", `4 splints at ${CONFIG.splintKitAngles.join("°, ")}°, ${finger.toLowerCase()} finger, ${slot}`]);
  else out.push(["Splint", `${finger} finger, ${p.dip_angle}° fingertip angle, ${slot}`]);
  if (c.guard === "one") out.push(["Knuckle guard", `${p.guard_angle}° at the middle knuckle`]);
  if (c.guard === "kit") out.push(["Knuckle guard kit", `4 guards at ${CONFIG.guardKitAngles.join("°, ")}°`]);
  out.push(["Walls and holes", `${(+p.wall).toFixed(1)} mm walls, ${p.perforate ? `${(+p.hole_d).toFixed(1)} mm ${p.hole_shape} holes` : "no holes"}`]);
  return out;
}

function init() {
  $("#lines").innerHTML = partsList(order).map(([a, b]) => `<li><span class="what">${a}</span><span class="detail">${b}</span></li>`).join("");
  const show = ["mid_length", "mid_width", "mid_depth", "joint_width", "joint_depth", "dist_length", "dist_width", "dist_depth", "tip_width", "tip_depth", "tip_free"];
  if (order.params.guard) show.push("prox_width", "prox_depth");
  $("#fit").innerHTML = show.map(k => `<dt>${FIELDS[k].label}</dt><dd>${(+order.params[k]).toFixed(1)} mm</dd>`).join("");

  const worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
  const pyodideIndex = new URLSearchParams(location.search).get("pyodide") || CONFIG.pyodideIndex;
  const pyBase = new URL("../../py/openmallet/", import.meta.url).href;
  worker.postMessage({ type: "init", cfg: { pyodideIndex, pyFiles: CONFIG.pyFiles, pyBase } });
  let id = 0, waiting = false;
  const busy = (t) => { $("#dl-busy").hidden = !t; if (t) $("#dl-text").textContent = t; for (const b of ["#get-project", "#get-stl"]) $(b).disabled = !!t && waiting; };
  worker.onmessage = (e) => {
    const m = e.data;
    if (m.type === "status" && waiting) busy(m.text);
    if (m.type === "files") { waiting = false; busy(""); m.files.forEach(save); }
    if (m.type === "error") { waiting = false; busy(""); $("#dl-err").hidden = false; $("#dl-err").textContent = `The files couldn't be made: ${m.text}`; }
  };
  const ask = (what) => {
    waiting = true; $("#dl-err").hidden = true;
    const n = (order.choices.kit === "kit" ? 4 : 1) + (order.choices.guard === "kit" ? 4 : order.choices.guard === "one" ? 1 : 0);
    busy(`Making print-quality files for ${n} part${n > 1 ? "s" : ""}. This takes about ${Math.max(10, n * 9)} seconds.`);
    worker.postMessage({ type: "files", id: ++id, params: order.params, step: CONFIG.downloadStep, what, material: sel.mat, printer: sel.printer });
  };
  // printer + filament pickers
  sel = { printer: localStorage.getItem("openmallet.printer") || "X1C", mat: localStorage.getItem("openmallet.material") || "PETG" };
  $("#printer-pick").innerHTML = CONFIG.printers.map(p => `<button type="button" role="radio" data-val="${p.id}">${p.label}</button>`).join("");
  const refresh = () => {
    const pr = CONFIG.printers.find(p => p.id === sel.printer) || CONFIG.printers[0];
    if (sel.mat !== "PETG" && !pr[sel.mat.toLowerCase()]) sel.mat = "PETG";
    document.querySelectorAll("[data-cfg=printer] button").forEach(b => b.setAttribute("aria-checked", String(b.dataset.val === sel.printer)));
    document.querySelectorAll("[data-cfg=mat] button").forEach(b => {
      b.setAttribute("aria-checked", String(b.dataset.val === sel.mat));
      b.disabled = b.dataset.val !== "PETG" && !pr[b.dataset.val.toLowerCase()];
    });
    $("#printer-note").textContent = !pr.asa ? `Bambu has no ASA or ABS profile for the ${pr.label}, so it's PETG only.` : CONFIG.materialNote(pr, sel.mat);
  };
  document.querySelectorAll("[data-cfg] .cfg-seg").forEach(seg => seg.addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b || b.disabled) return;
    sel[b.closest("[data-cfg]").dataset.cfg] = b.dataset.val;
    localStorage.setItem("openmallet.printer", sel.printer);
    localStorage.setItem("openmallet.material", sel.mat);
    refresh();
  }));
  refresh();
  $("#get-project").addEventListener("click", () => ask("project"));
  $("#get-stl").addEventListener("click", () => ask("stl"));
}

function save(f) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([f.bytes], { type: "application/octet-stream" }));
  a.download = f.name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
