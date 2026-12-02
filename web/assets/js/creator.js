import { CONFIG } from "./config.js";
import { FIELDS, GROUPS, FINGERS, UNITS, FINGER_DEFAULTS } from "./fields.js";
import { illustration } from "./illustrations.js";
import { Viewer } from "./viewer.js";

const $ = (s, el = document) => el.querySelector(s);
const STORE = "openmallet.creator.v1";

// ------------------------------------------------------------------ state
const defaults = () => {
  const v = {};
  for (const [k, f] of Object.entries(FIELDS)) v[k] = f.def;
  return {
    finger: "middle", values: { ...v, ...FINGER_DEFAULTS.middle }, units: {},
    kit: "single", guard: "none", slot: "yes", perforate: true, hole_shape: "round",
    slot_clearance: 0.15, slot_taper: 0.08, detent: 0.25,
    previewSplint: null, previewGuard: null,
  };
};
let S = (() => { try { return { ...defaults(), ...JSON.parse(localStorage.getItem(STORE) || "{}") }; } catch { return defaults(); } })();
const save = () => { try { localStorage.setItem(STORE, JSON.stringify(S)); } catch {} };

const unitOf = (k) => FIELDS[k].kind === "angle" ? null : (S.units[k] || "mm");
const toUnit = (mm, u) => mm * UNITS[u].per_mm;
const fromUnit = (x, u) => x / UNITS[u].per_mm;
const fmt = (k, mm) => {
  const f = FIELDS[k];
  if (f.kind === "angle") return `${Math.round(mm)}°`;
  const u = unitOf(k);
  return `${toUnit(mm, u).toFixed(UNITS[u].digits)} ${UNITS[u].label}`;
};

// ------------------------------------------------------------------ parameters for the generator
function params() {
  const v = S.values;
  const guardOn = S.guard !== "none";
  const p = {
    finger: S.finger,
    mid_width: v.mid_width, mid_depth: v.mid_depth, mid_length: v.mid_length,
    joint_width: v.joint_width, joint_depth: v.joint_depth,
    dist_width: v.dist_width, dist_depth: v.dist_depth, dist_length: v.dist_length,
    tip_width: v.tip_width, tip_depth: v.tip_depth, tip_free: v.tip_free,
    prox_width: v.prox_width, prox_depth: v.prox_depth,
    dip_angle: S.kit === "kit" ? (S.previewSplint ?? CONFIG.splintKitAngles[1]) : v.dip_angle,
    guard_angle: S.guard === "kit" ? (S.previewGuard ?? CONFIG.guardKitAngles[1]) : v.guard_angle,
    wall: v.wall, clearance: v.clearance,
    slot: S.slot === "yes" || guardOn, guard: guardOn,
    perforate: S.perforate, hole_d: v.hole_d, hole_pitch: v.hole_pitch, hole_shape: S.hole_shape,
    slot_clearance: S.slot_clearance, slot_taper: S.slot_taper, detent: S.detent,
    splint_kit: S.kit === "kit", splint_kit_angles: CONFIG.splintKitAngles,
    guard_kit: S.guard === "kit", guard_kit_angles: CONFIG.guardKitAngles,
  };
  return p;
}

// ------------------------------------------------------------------ form rendering
function fieldRow(k) {
  const f = FIELDS[k];
  const row = document.createElement("div");
  row.className = "field";
  row.dataset.key = k;
  const id = "f-" + k;
  const isAngle = f.kind === "angle";
  const units = isAngle ? `<span class="unit-fixed">deg</span>` :
    `<select aria-label="Unit for ${f.label}" data-unit>${Object.keys(UNITS).map(u => `<option value="${u}">${u}</option>`).join("")}</select>`;
  const rec = k === "wall" ? `<span class="rec">Recommended 1.5 mm</span>` : "";
  row.innerHTML = `
    <button class="illo" type="button" aria-label="Enlarge the drawing for ${f.label}"></button>
    <div>
      <div class="head"><label class="name" for="${id}">${f.label}</label>${rec}</div>
      <p class="how">${f.how}</p>
      <div class="ctl">
        <input type="range" aria-label="${f.label} slider" data-range>
        <input type="number" id="${id}" inputmode="decimal" data-num>
        ${units}
      </div>
      <p class="err" hidden></p>
    </div>`;
  const range = $("[data-range]", row), num = $("[data-num]", row), sel = $("[data-unit]", row);
  const sync = () => {
    const mm = S.values[k];
    const u = unitOf(k);
    const lo = u ? toUnit(f.min, u) : f.min, hi = u ? toUnit(f.max, u) : f.max;
    const step = u ? (f.step && u === "mm" ? f.step : UNITS[u].step) : (f.step || 1);
    const shown = u ? toUnit(mm, u) : mm;
    for (const el of [range, num]) { el.min = lo; el.max = hi; el.step = step; }
    range.value = shown;
    if (document.activeElement !== num) num.value = u ? shown.toFixed(UNITS[u].digits) : Math.round(shown);
    range.style.setProperty("--fill", `${((shown - lo) / (hi - lo)) * 100}%`);
    if (sel) sel.value = u;
    $(".illo", row).innerHTML = illustration(f.illo, fmt(k, mm));
    const bad = mm < f.min - 1e-9 || mm > f.max + 1e-9;
    row.classList.toggle("bad", bad);
    const err = $(".err", row);
    err.hidden = !bad;
    if (bad) err.textContent = `Enter a value between ${fmt(k, f.min)} and ${fmt(k, f.max)}.`;
  };
  row._sync = sync;
  const set = (x, fromRange) => {
    const u = unitOf(k);
    let mm = u ? fromUnit(x, u) : x;
    if (!Number.isFinite(mm)) return;
    if (fromRange) mm = Math.round(mm * 100) / 100;
    S.values[k] = mm; save(); sync(); changed();
  };
  range.addEventListener("input", () => set(parseFloat(range.value), true));
  num.addEventListener("input", () => { const x = parseFloat(num.value); if (Number.isFinite(x)) set(x, false); });
  num.addEventListener("blur", sync);
  if (sel) sel.addEventListener("change", () => { S.units[k] = sel.value; $("#unit-all").value = ""; save(); sync(); });
  $(".illo", row).addEventListener("click", () => openZoom(k));
  sync();
  return row;
}

function renderForm() {
  const pick = $("#finger-pick");
  pick.innerHTML = FINGERS.map(f => `<input type="radio" name="finger" id="fg-${f.id}" value="${f.id}"${S.finger === f.id ? " checked" : ""}><label for="fg-${f.id}">${f.label}</label>`).join("");
  pick.addEventListener("change", (e) => {
    S.finger = e.target.value;
    Object.assign(S.values, FINGER_DEFAULTS[S.finger]);
    save(); refreshAll(); changed();
  });

  const groups = $("#groups");
  groups.innerHTML = "";
  for (const g of GROUPS) {
    const sec = document.createElement("section");
    sec.className = "group"; sec.dataset.group = g.id;
    sec.innerHTML = `<header><h2>${g.title}</h2><p>${g.intro}</p></header>`;
    for (const k of g.fields) sec.appendChild(fieldRow(k));
    groups.appendChild(sec);
  }
  const angles = $("#angle-fields");
  angles.append(fieldRow("dip_angle"), kitNote("splint"), fieldRow("guard_angle"), kitNote("guard"));

  const build = $("#build-fields");
  build.append(fieldRow("wall"), fieldRow("clearance"), toggleRow("perforate", "Ventilation holes", "Holes all over the splint for airflow and drying. They're kept away from rims, the bend at the knuckle and the guard slot so the splint stays strong."),
    holeShapeRow(), fieldRow("hole_d"), fieldRow("hole_pitch"));

  const adv = $("#adv-fields");
  adv.append(miniRow("slot_clearance", "Slot clearance per side", 0.03, 0.4, 0.01, "Gap between the rail and the slot at the open end. 0.15 mm suits PETG on a Bambu X1C at 0.12 mm layers. Print the fit-test coupons from the repo to dial it in."),
    miniRow("slot_taper", "Taper lock", 0, 0.15, 0.01, "How much tighter the slot gets toward its closed end, so the guard wedges in as it slides home."),
    miniRow("detent", "Click detent", 0, 0.5, 0.05, "Height of the bump that clicks into the dimple at the end of the slot. Set it to 0 to turn the click off."));

  $("#unit-all").addEventListener("change", (e) => {
    const u = e.target.value; if (!u) return;
    for (const k of Object.keys(FIELDS)) if (FIELDS[k].kind === "length") S.units[k] = u;
    save(); refreshAll();
  });
  for (const name of ["kit", "guard", "slot"]) {
    document.querySelectorAll(`input[name=${name}]`).forEach(r => {
      r.checked = r.value === S[name];
      r.addEventListener("change", () => { S[name] = r.value; if (name === "guard" && r.value !== "none") { S.slot = "yes"; $("#slot-yes").checked = true; } save(); applyChoices(); changed(); });
    });
  }
  applyChoices();
}

function kitNote(which) {
  const p = document.createElement("p");
  p.className = "field kit-note"; p.dataset.kit = which;
  const angles = which === "splint" ? CONFIG.splintKitAngles : CONFIG.guardKitAngles;
  p.innerHTML = which === "splint"
    ? `<strong>Angle kit:</strong> you'll get four splints at ${angles.join("°, ")}° so you can find the angle that suits you. Pick which one to preview above the 3D view.`
    : `<strong>Guard kit:</strong> four guards at ${angles.join("°, ")}°. Pick which one to preview above the 3D view.`;
  return p;
}

function toggleRow(key, label, how) {
  const d = document.createElement("div");
  d.className = "toggle-row";
  d.innerHTML = `<div><strong>${label}</strong><p class="how" style="margin:.2rem 0 0">${how}</p></div><span class="switch"><input type="checkbox" role="switch" aria-label="${label}" ${S[key] ? "checked" : ""}><span></span></span>`;
  $("input", d).addEventListener("change", (e) => { S[key] = e.target.checked; save(); applyChoices(); changed(); });
  return d;
}

function holeShapeRow() {
  const d = document.createElement("div");
  d.className = "toggle-row"; d.dataset.holes = "1";
  d.innerHTML = `<div><strong>Hole shape</strong><p class="how" style="margin:.2rem 0 0">Ovals run along the finger and open up a little more area.</p></div>
    <div class="seg"><input type="radio" name="hs" id="hs-r" value="round"><label for="hs-r">Round</label><input type="radio" name="hs" id="hs-o" value="oval"><label for="hs-o">Oval</label></div>`;
  d.querySelectorAll("input").forEach(r => { r.checked = r.value === S.hole_shape; r.addEventListener("change", () => { S.hole_shape = r.value; save(); changed(); }); });
  return d;
}

function miniRow(key, label, min, max, step, how) {
  const d = document.createElement("div");
  d.className = "field"; d.style.gridTemplateColumns = "1fr";
  d.innerHTML = `<div><div class="head"><label class="name" for="a-${key}">${label}</label></div><p class="how">${how}</p>
    <div class="ctl"><input type="range" min="${min}" max="${max}" step="${step}" aria-label="${label} slider"><input type="number" id="a-${key}" min="${min}" max="${max}" step="${step}"><span class="unit-fixed">mm</span></div></div>`;
  const [r, n] = d.querySelectorAll("input");
  const sync = () => { r.value = S[key]; n.value = S[key]; r.style.setProperty("--fill", `${((S[key] - min) / (max - min)) * 100}%`); };
  r.addEventListener("input", () => { S[key] = parseFloat(r.value); save(); sync(); changed(); });
  n.addEventListener("input", () => { const x = parseFloat(n.value); if (Number.isFinite(x)) { S[key] = x; save(); r.value = x; changed(); } });
  sync();
  return d;
}

function refreshAll() {
  document.querySelectorAll(".field[data-key]").forEach(r => r._sync && r._sync());
  document.querySelectorAll("input[name=finger]").forEach(r => r.checked = r.value === S.finger);
}

function applyChoices() {
  const guardOn = S.guard !== "none";
  const grp = document.querySelector('[data-group="prox"]');
  if (grp) grp.hidden = !guardOn;
  const row = (k) => document.querySelector(`.field[data-key="${k}"]`);
  row("dip_angle").hidden = S.kit === "kit";
  row("guard_angle").hidden = S.guard !== "one";
  document.querySelector('[data-kit="splint"]').hidden = S.kit !== "kit";
  document.querySelector('[data-kit="guard"]').hidden = S.guard !== "kit";
  for (const k of ["hole_d", "hole_pitch"]) row(k).hidden = !S.perforate;
  document.querySelector("[data-holes]").hidden = !S.perforate;
  $("#slot-no").disabled = guardOn;
  $("#t-guard").hidden = !guardOn;
  renderPresets();
}

function renderPresets() {
  const el = $("#presets");
  const chips = [];
  if (S.kit === "kit") {
    if (S.previewSplint == null) S.previewSplint = CONFIG.splintKitAngles[1];
    chips.push(`<span>Previewing splint</span>` + CONFIG.splintKitAngles.map(a => `<button class="chip" type="button" data-ps="${a}" aria-pressed="${a === S.previewSplint}">${a}°</button>`).join(""));
  }
  if (S.guard === "kit") {
    if (S.previewGuard == null) S.previewGuard = CONFIG.guardKitAngles[1];
    chips.push(`<span>guard</span>` + CONFIG.guardKitAngles.map(a => `<button class="chip" type="button" data-pg="${a}" aria-pressed="${a === S.previewGuard}">${a}°</button>`).join(""));
  }
  el.hidden = !chips.length;
  el.innerHTML = chips.join('<span style="width:1rem"></span>');
  el.querySelectorAll("[data-ps]").forEach(b => b.onclick = () => { S.previewSplint = +b.dataset.ps; save(); renderPresets(); build(); });
  el.querySelectorAll("[data-pg]").forEach(b => b.onclick = () => { S.previewGuard = +b.dataset.pg; save(); renderPresets(); build(); });
}

// ------------------------------------------------------------------ zoomed drawing
function openZoom(k) {
  const f = FIELDS[k];
  $("#zoom-title").textContent = f.label;
  $("#zoom-how").textContent = f.how;
  $("#zoom-illo").innerHTML = illustration(f.illo, fmt(k, S.values[k]));
  $("#zoom").showModal();
}

// ------------------------------------------------------------------ worker + viewer
let viewer = null, built = false, stale = true, building = false, reqId = 0, lastParts = null;
const worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
const pyBase = new URL("../../py/openmallet/", import.meta.url).href;
let workerReady = false;
// ?pyodide=<url> lets you point at a self-hosted Pyodide (handy offline or for testing)
const pyodideIndex = new URLSearchParams(location.search).get("pyodide") || CONFIG.pyodideIndex;
worker.postMessage({ type: "init", cfg: { pyodideIndex, pyFiles: CONFIG.pyFiles, pyBase } });

function busy(text) { $("#busy").hidden = !text; if (text) $("#busy-text").textContent = text; }
busy("Starting the generator in your browser");

worker.onmessage = (e) => {
  const m = e.data;
  if (m.type === "status") busy(m.text);
  if (m.type === "ready") { workerReady = true; busy(building ? "Building your splint" : ""); }
  if (m.type === "built" && m.id === reqId) onBuilt(m);
  if (m.type === "invalid" && m.id === reqId) onInvalid(m.problems);
  if (m.type === "error") { building = false; busy(""); showProblems([`Something went wrong in the generator: ${m.text}`]); updateDock(); }
  if (m.type === "stl") saveFiles(m.files);
};

function localProblems() {
  const out = [];
  const guardOn = S.guard !== "none";
  for (const [k, f] of Object.entries(FIELDS)) {
    if (!guardOn && k.startsWith("prox_")) continue;
    const v = S.values[k];
    if (!(v >= f.min - 1e-9 && v <= f.max + 1e-9)) out.push(`${f.label}: enter a value between ${fmt(k, f.min)} and ${fmt(k, f.max)}.`);
  }
  return out;
}

function showProblems(list) {
  const ul = $("#problems");
  ul.hidden = !list.length;
  ul.innerHTML = list.map(t => `<li>${t}</li>`).join("");
}

function build() {
  const probs = localProblems();
  showProblems(probs);
  if (probs.length) return;
  building = true; reqId++;
  busy(workerReady ? "Building your splint" : "Starting the generator, then building your splint");
  updateDock();
  worker.postMessage({ type: "build", id: reqId, params: params(), step: CONFIG.previewStep, which: "preview" });
}

function onInvalid(problems) {
  building = false; busy(""); showProblems(problems.map(humanize)); updateDock();
}
const humanize = (t) => t.replace(/([a-z]+_[a-z_]+)/g, (m) => FIELDS[m] ? FIELDS[m].label : m);

function onBuilt(m) {
  building = false; busy("");
  $("#placeholder").hidden = true;
  if (!viewer) viewer = new Viewer($("#view"));
  const fit = !built;
  viewer.setParts(m.parts, { fit });
  viewer.toggle("finger", $("#t-finger").getAttribute("aria-pressed") === "true");
  built = true; stale = false; lastParts = m.parts;
  const sp = m.parts.find(p => p.kind === "splint"), gp = m.parts.find(p => p.kind === "guard");
  const fname = S.finger[0].toUpperCase() + S.finger.slice(1);
  $("#meta").innerHTML = `<strong>${fname} finger splint, ${sp.angle}° fingertip angle</strong>, ${sp.holes} vent holes` +
    (gp ? `, knuckle guard at ${gp.angle}°` : "") + `. Built in ${(m.ms / 1000).toFixed(1)} s. Drag to orbit, scroll to zoom.`;
  $("#build").textContent = "Rebuild";
  save(); updateDock();
}

let timer = null;
function changed() {
  stale = true;
  updateDock();
  if (built) { clearTimeout(timer); timer = setTimeout(build, 900); }   // keep the preview live once it exists
}

function updateDock() {
  const ready = built && !stale && !building;
  $("#dock-build").hidden = built || building;
  $("#next").hidden = !built && !building;
  $("#next").disabled = !ready;
  $("#download").disabled = !ready;
  const st = $("#dock-status");
  if (building) st.textContent = "Building your splint…";
  else if (!built) st.textContent = "Build your splint to continue.";
  else if (stale) st.textContent = "You changed something. The preview will update in a moment.";
  else {
    const n = (S.kit === "kit" ? 4 : 1);
    const g = S.guard === "kit" ? 4 : S.guard === "one" ? 1 : 0;
    st.innerHTML = `<strong>Ready.</strong> ${n} splint${n > 1 ? "s" : ""}${g ? ` and ${g} guard${g > 1 ? "s" : ""}` : ""}, fitted to your measurements.`;
  }
}

$("#build").addEventListener("click", build);
$("#dock-build").addEventListener("click", () => { build(); $(".stage").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }); });
$("#t-finger").addEventListener("click", (e) => { const on = e.currentTarget.getAttribute("aria-pressed") !== "true"; e.currentTarget.setAttribute("aria-pressed", on); viewer && viewer.toggle("finger", on); });
$("#t-guard").addEventListener("click", (e) => { const on = e.currentTarget.getAttribute("aria-pressed") !== "true"; e.currentTarget.setAttribute("aria-pressed", on); viewer && viewer.toggle("guard", on); });
$("#t-fit").addEventListener("click", () => viewer && viewer.fit());

$("#next").addEventListener("click", () => {
  const order = { params: params(), choices: { kit: S.kit, guard: S.guard, slot: S.slot, finger: S.finger }, units: S.units, at: Date.now() };
  sessionStorage.setItem("openmallet.order", JSON.stringify(order));
  location.href = "cart.html";
});

$("#download").addEventListener("click", () => {
  $("#download").disabled = true;
  busy("Making print-quality STL files (this takes a little longer)");
  worker.postMessage({ type: "stl", id: ++reqId, params: params(), step: CONFIG.downloadStep });
});

function saveFiles(files) {
  busy(""); updateDock();
  for (const f of files) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([f.bytes], { type: "model/stl" }));
    a.download = f.name + ".stl";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
}

// placeholder drawing in the empty stage
$("#placeholder-illo").innerHTML = illustration({ view: "side", dim: "a_dip" }, "");
renderForm();
updateDock();
