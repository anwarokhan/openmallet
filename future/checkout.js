import { loadOrder, renderLines } from "./order.js";

const order = loadOrder();
if (!order || !order.customer) location.replace(order ? "cart.html" : "creator.html");
else {
  renderLines(document.getElementById("lines"), order);
  const form = document.getElementById("ship");
  form.elements.name.value = order.shipping?.name || `${order.customer.first} ${order.customer.last}`;
  for (const [k, v] of Object.entries(order.shipping || {})) if (form.elements[k]) form.elements[k].value = v;
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const f = form.elements, err = document.getElementById("ship-err");
    const missing = ["name", "line1", "city", "state", "zip"].filter(k => !f[k].value.trim());
    err.hidden = !missing.length;
    err.textContent = missing.length ? "Fill in your name, street address, city, state and ZIP code." : "";
    if (missing.length) return;
    order.shipping = Object.fromEntries(["name", "line1", "line2", "city", "state", "zip", "country"].map(k => [k, f[k].value.trim()]));
    sessionStorage.setItem("openmallet.order", JSON.stringify(order));
    // Payment provider hook: replace this with a redirect to Stripe Checkout (or similar)
    // once a backend exists to create the session. See docs/ordering.md.
    document.getElementById("pay-note").hidden = false;
    document.getElementById("pay").disabled = true;
  });
}
