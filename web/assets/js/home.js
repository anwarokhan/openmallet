import { Viewer, loadPackedParts } from "./viewer.js";
import { pose } from "./illustrations.js";

document.documentElement.classList.add("js");
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

document.getElementById("pose-injured").innerHTML = pose(0, -34, { label: "Tip droops" });
document.getElementById("pose-splinted").innerHTML = pose(0, 8, { splint: true, label: "Held straight" });

// reveal sections as they come into view
const io = new IntersectionObserver((es) => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: 0.15 });
document.querySelectorAll(".reveal").forEach(el => io.observe(el));

const partsP = loadPackedParts("assets/models/hero.bin");

// ---------- hero: the model turns as you scroll ----------
(async () => {
  const stage = document.getElementById("hero-stage");
  const callouts = document.getElementById("callouts");
  try {
    const v = new Viewer(stage, { autoRotate: false });
    Object.assign(v.renderer.domElement.style, { position: "absolute", inset: "0" });
    v.setParts(await partsP);
    const c = v.controls.target.clone(), d = v.camera.position.distanceTo(c);
    v.camera.position.set(c.x + d * 0.18, c.y + d * 0.16, c.z + d * 0.97);
    v.controls.enableZoom = false;
    v.controls.update();
    const base = v.root.rotation.z;
    let touched = false;
    v.controls.addEventListener("start", () => { touched = true; callouts.style.transition = "opacity .3s"; callouts.style.opacity = "0"; });
    if (!reduced) addEventListener("scroll", () => {
      if (touched) return;
      const t = Math.min(1, scrollY / innerHeight);
      v.root.rotation.z = base + t * 1.4;
      callouts.style.opacity = String(1 - t * 2);
    }, { passive: true });
  } catch {
    stage.querySelector(".note").textContent = "The 3D model couldn't load in this browser.";
  }
})();

// ---------- scrollytelling: pinned model, four steps, guard slides in at the end ----------
(async () => {
  const el = document.getElementById("scrolly-stage");
  const steps = [...document.querySelectorAll(".sstep")];
  let v;
  try { v = new Viewer(el, { autoRotate: false }); } catch { return; }
  v.controls.enableZoom = false;
  v.setParts(await partsP);
  const guard = v.meshes.guard, finger = v.meshes.finger;
  const base = v.root.rotation.z;
  const c = v.controls.target.clone(), d = v.camera.position.distanceTo(c);
  // per step: model yaw, finger opacity, guard offset (mm down the slot)
  const poses = [
    { yaw: -0.6, finger: 0.45, guard: 60 },
    { yaw: 1.25, finger: 0.3, guard: 60 },
    { yaw: 2.7, finger: 0.0, guard: 60 },
    { yaw: 0.2, finger: 0.25, guard: 0 },
  ];
  let cur = { ...poses[0] }, target = poses[0];
  const apply = () => {
    for (const k of ["yaw", "finger", "guard"]) cur[k] += (target[k] - cur[k]) * (reduced ? 1 : 0.08);
    v.root.rotation.z = base + cur.yaw;
    if (finger) { finger.material.opacity = cur.finger; finger.visible = cur.finger > 0.02; }
    if (guard) { guard.position.z = -cur.guard; guard.visible = cur.guard < 58; }
    requestAnimationFrame(apply);
  };
  v.camera.position.set(c.x + d * 0.1, c.y + d * 0.2, c.z + d * 0.98);
  v.controls.update();
  apply();
  const so = new IntersectionObserver((es) => es.forEach(e => {
    if (e.isIntersecting) {
      steps.forEach(s => s.classList.toggle("active", s === e.target));
      target = poses[+e.target.dataset.step];
    }
  }), { rootMargin: "-45% 0px -45% 0px" });
  steps.forEach(s => so.observe(s));
})();

// ---------- timeline line grows as you read the story ----------
const tl = document.getElementById("timeline");
const tick = () => {
  const r = tl.getBoundingClientRect();
  const p = Math.min(1, Math.max(0, (innerHeight * 0.75 - r.top) / r.height));
  tl.style.setProperty("--p", reduced ? 1 : p.toFixed(3));
};
addEventListener("scroll", tick, { passive: true }); tick();
