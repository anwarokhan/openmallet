// Reviews page: list approved reviews and the "write a review" form.
import { apiReady, getReviews, send, shrinkImage, esc, starsHTML, formatDate, clearReviewCache, STAR_PATH } from "./api.js";

const MAX_PHOTOS = 4;
const $ = (s, r = document) => r.querySelector(s);

/* ---------- list ---------- */

const list = $("#review-list");
const summary = $("#review-summary");
const lightbox = $("#lightbox");

function card(r) {
  const photos = (r.photos || []).map((p, i) =>
    `<button type="button" class="rv-photo" data-full="${esc(p.full)}" aria-label="Open photo ${i + 1} from ${esc(r.name)}">` +
    `<img src="${esc(p.thumb)}" alt="" loading="lazy"></button>`).join("");
  const how = [r.printer && `Printed on ${esc(r.printer)}`, r.material && `in ${esc(r.material)}`].filter(Boolean).join(" ");
  return `<article class="rv-card">
    <header><h3>${esc(r.name)}</h3>${starsHTML(r.rating, 18)}</header>
    <p class="rv-meta">${how}${r.date ? `<span>${formatDate(r.date)}</span>` : ""}</p>
    <p class="rv-text">${esc(r.text).replace(/\n/g, "<br>")}</p>
    ${photos ? `<div class="rv-photos">${photos}</div>` : ""}
  </article>`;
}

function renderList(reviews) {
  if (!reviews.length) {
    summary.hidden = true;
    list.innerHTML = `<div class="rv-empty">
      <svg width="44" height="44" viewBox="0 0 24 24" aria-hidden="true"><path d="${STAR_PATH}" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>
      <h3>No reviews yet</h3>
      <p>Nobody has posted a review so far. If you've printed a splint, yours can be the first.</p>
      <a class="btn small" href="#write">Write a review</a>
    </div>`;
    return;
  }
  const avg = reviews.reduce((a, r) => a + Number(r.rating || 0), 0) / reviews.length;
  summary.hidden = false;
  summary.innerHTML = `<span class="rv-avg">${avg.toFixed(1)}</span>${starsHTML(avg, 22)}<span class="rv-count">from ${reviews.length} review${reviews.length === 1 ? "" : "s"}</span>`;
  list.innerHTML = reviews.map(card).join("");
}

list.addEventListener("click", (e) => {
  const b = e.target.closest(".rv-photo");
  if (!b) return;
  $("img", lightbox).src = b.dataset.full;
  lightbox.showModal();
});
lightbox.addEventListener("click", (e) => { if (e.target === lightbox || e.target.closest(".lb-close")) lightbox.close(); });

async function loadList(fresh = false) {
  if (!apiReady()) { renderList([]); return; }
  list.innerHTML = `<p class="rv-loading">Loading reviews…</p>`;
  try {
    renderList(await getReviews({ fresh }));
  } catch {
    list.innerHTML = `<p class="rv-loading">Reviews couldn't load right now. Refresh the page to try again.</p>`;
  }
}

/* ---------- form ---------- */

const form = $("#review-form");
const status = $("#review-status");
const photoInput = $("#rv-photos");
const previews = $("#rv-previews");
const text = $("#rv-text");
const counter = $("#rv-count");
let photos = []; // { name, data }

// star picker
const picker = $("#rv-stars");
const starLabels = [...picker.querySelectorAll("label")];
function paintStars(n) {
  starLabels.forEach((l, i) => l.classList.toggle("on", i < n));
  $("#rv-stars-word").textContent = n ? ["", "Didn't work for me", "Not great", "OK", "Good", "Great"][n] : "Pick a rating";
}
picker.addEventListener("change", () => paintStars(Number(form.rating.value)));
starLabels.forEach((l, i) => {
  l.addEventListener("mouseenter", () => starLabels.forEach((s, j) => s.classList.toggle("hover", j <= i)));
});
picker.addEventListener("mouseleave", () => starLabels.forEach((s) => s.classList.remove("hover")));

// material "Other"
form.addEventListener("change", (e) => {
  if (e.target.name === "material") {
    const other = e.target.value === "Other";
    $("#rv-material-other").hidden = !other;
    if (other) $("#rv-material-other input").focus();
  }
});

text.addEventListener("input", () => { counter.textContent = `${text.value.length} / ${text.maxLength}`; });

function renderPreviews() {
  previews.innerHTML = photos.map((p, i) =>
    `<figure><img src="${p.data}" alt="Photo ${i + 1}"><button type="button" data-i="${i}" aria-label="Remove photo ${i + 1}">×</button></figure>`).join("");
  $("#rv-photo-btn").hidden = photos.length >= MAX_PHOTOS;
}
previews.addEventListener("click", (e) => {
  const b = e.target.closest("button[data-i]");
  if (!b) return;
  photos.splice(Number(b.dataset.i), 1);
  renderPreviews();
});
photoInput.addEventListener("change", async () => {
  const files = [...photoInput.files].slice(0, MAX_PHOTOS - photos.length);
  photoInput.value = "";
  for (const f of files) {
    try {
      photos.push({ name: f.name, data: await shrinkImage(f) });
    } catch (err) {
      setStatus(err.message, "error");
    }
  }
  renderPreviews();
});

function setStatus(msg, kind = "") {
  status.textContent = msg;
  status.className = `form-status ${kind}`;
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!apiReady()) return;
  const fd = new FormData(form);
  let material = fd.get("material") || "";
  if (material === "Other") material = (fd.get("material_other") || "").trim() || "Other";
  const payload = {
    type: "review",
    name: (fd.get("name") || "").trim(),
    printer: (fd.get("printer") || "").trim(),
    material,
    rating: Number(fd.get("rating") || 0),
    text: (fd.get("text") || "").trim(),
    consent: fd.get("consent") === "on",
    website: fd.get("website") || "",
    photos,
  };
  if (!payload.rating) { setStatus("Pick a rating from 1 to 5 stars.", "error"); picker.querySelector("input").focus(); return; }
  if (!payload.material) { setStatus("Pick the material you printed with.", "error"); return; }

  const btn = $("button[type=submit]", form);
  btn.disabled = true;
  setStatus(photos.length ? "Sending your review and photos…" : "Sending your review…");
  try {
    const res = await send(payload);
    if (!res.ok) throw new Error(res.error || "The review didn't go through.");
    form.reset();
    photos = [];
    renderPreviews();
    paintStars(0);
    counter.textContent = `0 / ${text.maxLength}`;
    $("#rv-material-other").hidden = true;
    clearReviewCache();
    setStatus("Review sent. Thanks! I read every review before it goes up, so yours will show here soon.", "ok");
  } catch (err) {
    setStatus(`${err.message} Your review is still filled in, so you can try again.`, "error");
  } finally {
    btn.disabled = false;
  }
});

if (!apiReady()) {
  [...form.elements].forEach((el) => { el.disabled = true; });
  setStatus("Reviews open as soon as the site's review service is switched on.", "");
}

paintStars(0);
loadList();
