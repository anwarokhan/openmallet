import { CONFIG, money } from "./config.js";

export function loadOrder() {
  try { return JSON.parse(sessionStorage.getItem("openmallet.order") || "null"); } catch { return null; }
}

export function lineItems(order) {
  const c = order.choices, p = order.params, pr = CONFIG.prices, items = [];
  const fingerName = c.finger[0].toUpperCase() + c.finger.slice(1);
  const slot = p.slot ? "with guard slot" : "no guard slot";
  if (c.kit === "kit") items.push({ what: "Splint angle kit", detail: `4 splints at ${CONFIG.splintKitAngles.join("°, ")}°, ${fingerName.toLowerCase()} finger, ${slot}`, price: pr.splintKit });
  else items.push({ what: "Custom splint", detail: `${fingerName} finger, ${p.dip_angle}° fingertip angle, ${slot}`, price: pr.splint });
  if (c.guard === "one") items.push({ what: "Knuckle guard", detail: `${p.guard_angle}° at the middle knuckle`, price: pr.guard });
  if (c.guard === "kit") items.push({ what: "Knuckle guard kit", detail: `4 guards at ${CONFIG.guardKitAngles.join("°, ")}°`, price: pr.guardKit });
  items.push({ what: "Shipping", detail: "Printed in PETG and shipped in about a week", price: pr.shipping });
  return items;
}

export function renderLines(ul, order) {
  const items = lineItems(order);
  const total = items.reduce((a, b) => a + b.price, 0);
  ul.innerHTML = items.map(i => `<li><span class="what">${i.what}</span><span class="price">${money(i.price)}</span><span class="detail">${i.detail}</span></li>`).join("") +
    `<li><span class="total">Total</span><span class="price total">${money(total)}</span></li>`;
  return total;
}
