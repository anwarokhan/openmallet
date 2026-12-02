import { CONFIG } from "./config.js";
import { FIELDS, GROUPS, FINGERS, UNITS, FINGER_DEFAULTS, HOLE_REC } from "./fields.js";
import { illustration } from "./illustrations.js";
import { Viewer } from "./viewer.js";

const $ = (s, el = document) => el.querySelector(s);
const STORE = "openmallet.creator.v1";
const DIMS = GROUPS.flatMap(g => g.fields);                       // what you measure
const SETTINGS = ["dip_angle", "guard_angle", "wall", "clearance", "hole_d", "hole_gap", "slot_clearance", "slot_taper", "detent"];
const ADVANCED = ["wall", "clearance", "hole_d", "hole_gap", "slot_clearance", "slot_taper", "detent"];

// ------------------------------------------------------------------ state
const defaults = () => {
  const v = {};
  for (const [k, f] of Object.entries(FIELDS)) v[k] = f.def;
  return {
    finger: "middle", values: { ...v, ...FINGER_DEFAULTS.middle }, units: {},
    kit: "single", guard: "none", slot: "yes", perforate: true, hole_shape: "round",
    previewSplint: null, previewGuard: null,
  };
};
let S = (() => {
  try {
    const d = defaults(), saved = JSON.parse(localStorage.getItem(STORE) || "{}");
    return { ...d, ...saved, values: { ...d.values, ...(saved.values || {}) } };
  } catch { return defaults(); }
})();
const save = () => { try { localStorage.setItem(STORE, JSON.stringify(S)); } catch {} };

const unitOf = (k) => FIELDS[k].kind === "angle" ? null : (S.units[k] || "mm");
const toUnit = (mm, u) => mm * UNITS[u].per_mm;
const fromUnit = (x, u) => x / UNITS[u].per_mm;
const digitsFor = (u, mm) => (u === "mm" && mm < 1 ? 2 : UNITS[u].digits);
const fmt = (k, mm) => {
  const f = FIELDS[k];
  if (f.kind === "angle") return `${Math.round(mm)}°`;
  const u = unitOf(k);
  return `${toUnit(mm, u).toFixed(digitsFor(u, mm))} ${UNITS[u].label}`;
};

// recommended value for a setting (the pinky gets slightly smaller holes)
const recFor = (k, shape = S.hole_shape) => (HOLE_REC[shape] || {})[k] ?? (FINGER_DEFAULTS[S.finger] || {})[k] ?? FIELDS[k].def;
const isRec = (k) => Math.abs(S.values[k] - recFor(k)) < 1e-6;
// Every setting (angles and Advanced too) starts on its recommended value. Only the
// measurements are remembered between visits, or loaded from a measurements file.
const resetSettings = () => { for (const k of SETTINGS) S.values[k] = recFor(k); };
S.perforate = true; S.hole_shape = "round";
resetSettings();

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
    perforate: S.perforate, hole_d: v.hole_d, hole_gap: v.hole_gap, hole_shape: S.hole_shape,
    slot_clearance: v.slot_clearance, slot_taper: v.slot_taper, detent: v.detent,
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
  const rec = SETTINGS.includes(k) ? `<span class="rec"><span data-rec></span><button type="button" class="rec-use" data-use hidden>Use it</button></span>` : "";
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
    if (document.activeElement !== num) num.value = u ? shown.toFixed(digitsFor(u, mm)) : Math.round(shown);
    range.style.setProperty("--fill", `${((shown - lo) / (hi - lo)) * 100}%`);
    if (sel) sel.value = u;
    const recEl = $("[data-rec]", row);
    if (recEl) {
      const same = isRec(k);
      recEl.textContent = `Recommended ${fmt(k, recFor(k))}`;
      row.classList.toggle("is-rec", same);
      $("[data-use]", row).hidden = same;
    }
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
  const use = $("[data-use]", row);
  if (use) use.addEventListener("click", () => { S.values[k] = recFor(k); save(); sync(); changed(); });
  sync();
  return row;
}

function renderForm() {
  const pick = $("#finger-pick");
  pick.innerHTML = FINGERS.map(f => `<input type="radio" name="finger" id="fg-${f.id}" value="${f.id}"${S.finger === f.id ? " checked" : ""}><label for="fg-${f.id}">${f.label}</label>`).join("");
  pick.addEventListener("change", (e) => {
    S.finger = e.target.value;
    Object.assign(S.values, FINGER_DEFAULTS[S.finger]);
    resetSettings();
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
  build.append(toggleRow("perforate", "Ventilation holes", "Holes all over the splint for airflow and drying. They're kept away from rims, the bend at the knuckle and the guard slot so the splint stays strong. Recommended: on."),
    holeShapeRow());
  $("#adv-build").append(fieldRow("wall"), fieldRow("clearance"), fieldRow("hole_d"), fieldRow("hole_gap"));

  const adv = $("#adv-fields");
  adv.append(fieldRow("slot_clearance"), fieldRow("slot_taper"), fieldRow("detent"));

  $("#unit-all").addEventListener("change", (e) => {
    const u = e.target.value; if (!u) return;
    for (const k of Object.keys(FIELDS)) if (FIELDS[k].kind === "length") S.units[k] = u;
    save(); refreshAll();
  });
  document.querySelectorAll(".cfg-group").forEach(gr => {
    const name = gr.dataset.cfg;
    gr.querySelectorAll("button[role=radio]").forEach(btn => btn.addEventListener("click", () => {
      if (btn.disabled) return;
      S[name] = btn.dataset.val;
      save(); applyChoices(); changed();
    }));
  });
  applyChoices();
  // Advanced always starts closed; only the person opens it
  $("#adv").open = false;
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
  d.innerHTML = `<div><strong>${label}</strong><p class="how" style="margin:.2rem 0 0">${how}</p></div><span class="switch"><input type="checkbox" role="switch" data-toggle="${key}" aria-label="${label}" ${S[key] ? "checked" : ""}><span></span></span>`;
  $("input", d).addEventListener("change", (e) => { S[key] = e.target.checked; save(); applyChoices(); changed(); });
  return d;
}

function holeShapeRow() {
  const d = document.createElement("div");
  d.className = "toggle-row"; d.dataset.holes = "1";
  d.innerHTML = `<div><strong>Hole shape</strong><p class="how" style="margin:.2rem 0 0">Ovals run along the finger and open up a little more area. Recommended: round. The hole size and spacing in Advanced settings switch to the recommended values for whichever shape you pick.</p></div>
    <div class="seg"><input type="radio" name="hs" id="hs-r" value="round"><label for="hs-r">Round</label><input type="radio" name="hs" id="hs-o" value="oval"><label for="hs-o">Oval</label></div>`;
  d.querySelectorAll("input").forEach(r => { r.checked = r.value === S.hole_shape; r.addEventListener("change", () => {
    // hole settings still on the old shape's recommendation follow the new shape's
    const was = S.hole_shape;
    for (const k of ["hole_d", "hole_gap"]) if (Math.abs(S.values[k] - recFor(k, was)) < 1e-6) S.values[k] = recFor(k, r.value);
    S.hole_shape = r.value; save(); refreshAll(); changed();
  }); });
  return d;
}

function refreshAll() {
  document.querySelectorAll(".field[data-key]").forEach(r => r._sync && r._sync());
  document.querySelectorAll("input[name=finger]").forEach(r => r.checked = r.value === S.finger);
  document.querySelectorAll("[data-toggle]").forEach(c => c.checked = !!S[c.dataset.toggle]);
  document.querySelectorAll("input[name=hs]").forEach(r => r.checked = r.value === S.hole_shape);
}

// ------------------------------------------------------------------ save / load measurements
const r2 = (x) => Math.round(x * 100) / 100;
function measurementsFile(withSettings) {
  const pick = (keys) => Object.fromEntries(keys.map(k => [k, r2(S.values[k])]));
  return {
    openmallet: "measurements", version: 2, saved: new Date().toISOString().slice(0, 10),
    note: "Lengths in millimetres, angles in degrees. Load this file in the OpenMallet Splint Lab.",
    finger: S.finger,
    measurements: pick(DIMS),
    // settings only when asked for; files without them load on the recommended settings
    ...(withSettings ? { settings: pick(SETTINGS), include_settings: true } : {}),
    choices: { kit: S.kit, guard: S.guard, slot: S.slot, perforate: S.perforate, hole_shape: S.hole_shape },
  };
}
function saveMeasurements() {
  const withSettings = $("#m-with-settings").checked;
  const blob = new Blob([JSON.stringify(measurementsFile(withSettings), null, 2) + "\n"], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `openmallet_${withSettings ? "measurements_and_settings" : "measurements"}_${S.finger}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  loadMsg(`Saved ${a.download}. Load it here next time to skip the measuring.`);
}
function loadMsg(t, bad = false) { const m = $("#m-msg"); m.textContent = t; m.classList.toggle("bad", bad); }
async function loadMeasurements(file) {
  let d;
  try { d = JSON.parse(await file.text()); } catch { return loadMsg("That file isn't a measurements file. Pick the .json file the Splint Lab saved.", true); }
  // our own file, or the params.json that comes inside the STL zip
  // Measurements always come from the file. Settings (angles and Advanced) only load from a
  // file saved with "Also save my settings"; older files carried settings by default, and
  // those stay on the current recommended values so outdated ones don't come back.
  const vals = d && d.openmallet === "measurements" ? (d.measurements || {}) : d;
  let n = 0;
  for (const [k, v] of Object.entries(vals || {})) {
    if (FIELDS[k] && !SETTINGS.includes(k) && Number.isFinite(+v)) { S.values[k] = +v; n++; }
  }
  if (!n) return loadMsg("No measurements found in that file.", true);
  if (["index", "middle", "ring", "pinky"].includes(d.finger)) S.finger = d.finger;
  const c = d.choices || {};
  if (["single", "kit"].includes(c.kit)) S.kit = c.kit;
  if (["none", "one", "kit"].includes(c.guard)) S.guard = c.guard;
  if (["yes", "no"].includes(c.slot)) S.slot = c.slot;
  if (typeof (c.perforate ?? d.perforate) === "boolean") S.perforate = c.perforate ?? d.perforate;
  if (["round", "oval"].includes(c.hole_shape ?? d.hole_shape)) S.hole_shape = c.hole_shape ?? d.hole_shape;
  if (d.openmallet !== "measurements" && typeof d.guard === "boolean") {      // params.json
    S.guard = d.guard ? (d.guard_kit ? "kit" : "one") : "none";
    S.kit = d.splint_kit ? "kit" : "single";
    S.slot = d.slot || d.guard ? "yes" : "no";
  }
  resetSettings();
  let withSettings = false;
  if (d.openmallet === "measurements" && d.include_settings === true && d.settings) {
    for (const k of SETTINGS) {
      const v = +d.settings[k], f = FIELDS[k];
      if (Number.isFinite(v)) S.values[k] = Math.min(f.max, Math.max(f.min, v));
    }
    withSettings = true;
  }
  save(); refreshAll(); applyChoices();
  loadMsg(`Loaded your ${S.finger} finger measurements${withSettings ? " and settings" : ""}${d.saved ? ` from ${d.saved}` : ""}.`);
  changed();
}

function applyChoices() {
  // options that can't go together get greyed out, with a short reason underneath
  if (S.slot === "no" && S.guard !== "none") S.guard = "none";
  const rules = {
    guard: { one: S.slot === "no" ? "Guards clip into the slot. Choose With slot to add one." : "",
             kit: S.slot === "no" ? "Guards clip into the slot. Choose With slot to add one." : "" },
    slot: { no: S.guard !== "none" ? "The guard needs the slot. Choose no guard to drop it." : "" },
  };
  document.querySelectorAll(".cfg-group").forEach(gr => {
    const name = gr.dataset.cfg, notes = [];
    gr.querySelectorAll("button[role=radio]").forEach(btn => {
      const why = (rules[name] || {})[btn.dataset.val] || "";
      btn.disabled = !!why;
      btn.setAttribute("aria-checked", String(S[name] === btn.dataset.val));
      btn.title = why;
      if (why && !notes.includes(why)) notes.push(why);
    });
    gr.querySelector(".cfg-note").textContent = notes[0] || "";
  });
  const guardOn = S.guard !== "none";
  const grp = document.querySelector('[data-group="prox"]');
  if (grp) grp.hidden = !guardOn;
  const row = (k) => document.querySelector(`.field[data-key="${k}"]`);
  row("dip_angle").hidden = S.kit === "kit";
  row("guard_angle").hidden = S.guard !== "one";
  document.querySelector('[data-kit="splint"]').hidden = S.kit !== "kit";
  document.querySelector('[data-kit="guard"]').hidden = S.guard !== "kit";
  for (const k of ["hole_d", "hole_gap"]) row(k).hidden = !S.perforate;
  document.querySelector("[data-holes]").hidden = !S.perforate;
  $("#joint-group").hidden = S.slot === "no" && !guardOn;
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
  $("#zoom-how").innerHTML = f.how;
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
  viewer.toggle("splint", $("#t-splint").getAttribute("aria-pressed") === "true");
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
$("#t-splint").addEventListener("click", (e) => { const on = e.currentTarget.getAttribute("aria-pressed") !== "true"; e.currentTarget.setAttribute("aria-pressed", on); viewer && viewer.toggle("splint", on); });
$("#t-finger").addEventListener("click", (e) => { const on = e.currentTarget.getAttribute("aria-pressed") !== "true"; e.currentTarget.setAttribute("aria-pressed", on); viewer && viewer.toggle("finger", on); });
$("#t-guard").addEventListener("click", (e) => { const on = e.currentTarget.getAttribute("aria-pressed") !== "true"; e.currentTarget.setAttribute("aria-pressed", on); viewer && viewer.toggle("guard", on); });
$("#t-fit").addEventListener("click", () => viewer && viewer.fit());

$("#next").addEventListener("click", () => {
  const order = { params: params(), choices: { kit: S.kit, guard: S.guard, slot: S.slot, finger: S.finger }, units: S.units, at: Date.now() };
  sessionStorage.setItem("openmallet.order", JSON.stringify(order));
  location.href = "download.html";
});

$("#m-save").addEventListener("click", saveMeasurements);
$("#m-load").addEventListener("change", (e) => { const f = e.target.files[0]; e.target.value = ""; if (f) loadMeasurements(f); });

// placeholder drawing in the empty stage
$("#placeholder-illo").innerHTML = illustration({ view: "side", dim: "a_dip" }, "");
renderForm();
updateDock();
