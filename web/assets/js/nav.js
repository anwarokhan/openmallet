// Mobile menu: one button opens the full list of tabs.
(() => {
  const head = document.querySelector(".site-head");
  const btn = head && head.querySelector(".nav-toggle");
  if (!btn) return;
  const set = (open) => {
    head.classList.toggle("open", open);
    btn.setAttribute("aria-expanded", String(open));
    btn.setAttribute("aria-label", open ? "Close menu" : "Open menu");
  };
  btn.addEventListener("click", () => set(!head.classList.contains("open")));
  head.querySelectorAll(".nav a").forEach((a) => a.addEventListener("click", () => set(false)));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") set(false); });
  matchMedia("(min-width: 701px)").addEventListener("change", (m) => { if (m.matches) set(false); });
})();
