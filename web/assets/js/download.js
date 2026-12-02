import { CONFIG } from "./config.js";
import { FIELDS } from "./fields.js";

const $ = (s) => document.querySelector(s);
let order = null;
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
    const material = document.querySelector("input[name=mat]:checked").value;
    worker.postMessage({ type: "files", id: ++id, params: order.params, step: CONFIG.downloadStep, what, material });
  };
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
