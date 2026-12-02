import { Viewer, loadPackedParts } from "./viewer.js";
import { pose } from "./illustrations.js";

document.getElementById("pose-injured").innerHTML = pose(0, -34, { label: "Fingertip droops" });
document.getElementById("pose-splinted").innerHTML = pose(0, 8, { splint: true, label: "Held straight" });

const stage = document.getElementById("hero-stage");
const callouts = document.getElementById("callouts");
try {
  const v = new Viewer(stage, { autoRotate: false });
  v.renderer.domElement.style.position = "absolute";
  v.renderer.domElement.style.inset = "0";
  const parts = await loadPackedParts("assets/models/hero.bin");
  v.setParts(parts);
  // a three-quarter view from the side, so the fingertip angle reads clearly
  const c = v.controls.target.clone();
  const d = v.camera.position.distanceTo(c);
  v.camera.position.set(c.x + d * 0.15, c.y + d * 0.12, c.z + d * 0.98);
  v.controls.update();
  const hide = () => { callouts.style.transition = "opacity .3s"; callouts.style.opacity = "0"; };
  v.controls.addEventListener("start", hide, { once: true });
} catch (e) {
  stage.querySelector(".note").textContent = "The 3D model couldn't load in this browser.";
}
