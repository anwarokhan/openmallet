// Homepage review strip: cycles through the best reviews, one at a time.
import { apiReady, getReviews, esc, starsHTML } from "./api.js";

const track = document.getElementById("rs-track");
const dots = document.getElementById("rs-dots");
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

function quote(t, n = 140) {
  const s = String(t).replace(/\s+/g, " ").trim();
  if (s.length <= n) return s;
  const cut = s.slice(0, n);
  return `${cut.slice(0, cut.lastIndexOf(" ")) || cut}…`;
}

async function init() {
  if (!track || !apiReady()) return;
  let reviews;
  try { reviews = await getReviews(); } catch { return; }
  const good = reviews.filter((r) => Number(r.rating) >= 4).slice(0, 10);
  if (!good.length) return; // keep the "no reviews yet" placeholder

  track.innerHTML = good.map((r, i) => `<figure class="rs-item${i === 0 ? " on" : ""}" aria-hidden="${i !== 0}">
      ${starsHTML(r.rating, 16)}
      <blockquote>“${esc(quote(r.text))}”</blockquote>
      <figcaption>${esc(r.name)}${r.printer ? `, ${esc(r.printer)}` : ""}</figcaption>
    </figure>`).join("");
  if (good.length < 2) return;

  dots.innerHTML = good.map((_, i) => `<button type="button" aria-label="Show review ${i + 1}"${i === 0 ? ' aria-current="true"' : ""}></button>`).join("");
  const items = [...track.children];
  const btns = [...dots.children];
  let cur = 0, timer = null;
  const show = (n) => {
    items[cur].classList.remove("on"); items[cur].setAttribute("aria-hidden", "true"); btns[cur].removeAttribute("aria-current");
    cur = (n + items.length) % items.length;
    items[cur].classList.add("on"); items[cur].setAttribute("aria-hidden", "false"); btns[cur].setAttribute("aria-current", "true");
  };
  const start = () => { if (!reduce) { stop(); timer = setInterval(() => show(cur + 1), 6000); } };
  const stop = () => { clearInterval(timer); timer = null; };
  btns.forEach((b, i) => b.addEventListener("click", () => { show(i); start(); }));
  const strip = track.closest(".review-strip");
  strip.addEventListener("mouseenter", stop);
  strip.addEventListener("mouseleave", start);
  strip.addEventListener("focusin", stop);
  strip.addEventListener("focusout", start);
  start();
}

init();
