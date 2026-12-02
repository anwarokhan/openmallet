import { loadOrder, renderLines } from "./order.js";
import { FIELDS } from "./fields.js";

const order = loadOrder();
if (!order) {
  document.getElementById("cart").hidden = true;
  document.getElementById("cart-empty").hidden = false;
} else {
  renderLines(document.getElementById("lines"), order);
  const show = ["mid_length", "mid_width", "mid_depth", "joint_width", "joint_depth", "dist_length", "dist_width", "dist_depth", "tip_width", "tip_depth", "tip_free", "wall", "hole_d"];
  if (order.params.guard) show.push("prox_width", "prox_depth");
  document.getElementById("fit").innerHTML = show.map(k => `<dt>${FIELDS[k].label}</dt><dd>${(+order.params[k]).toFixed(1)} mm</dd>`).join("");
  const form = document.getElementById("details");
  const saved = order.customer || {};
  for (const [k, v] of Object.entries(saved)) if (form.elements[k]) form.elements[k].type === "checkbox" ? (form.elements[k].checked = v) : (form.elements[k].value = v);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const f = form.elements, err = document.getElementById("details-err");
    const problems = [];
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email.value)) problems.push("Enter an email address like name@example.com.");
    if (!f.first.value.trim() || !f.last.value.trim()) problems.push("Enter your first and last name.");
    if (!f.ack.checked) problems.push("Tick the box to confirm you've read the note about this being experimental.");
    err.hidden = !problems.length; err.textContent = problems.join(" ");
    if (problems.length) return;
    order.customer = { email: f.email.value.trim(), first: f.first.value.trim(), last: f.last.value.trim(), phone: f.phone.value.trim(), hand: f.hand.value, notes: f.notes.value.trim(), ack: true };
    sessionStorage.setItem("openmallet.order", JSON.stringify(order));
    location.href = "checkout.html";
  });
}
