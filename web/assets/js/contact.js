// Contact page: message form with attachments, delivered by email.
import { apiReady, send, readAsDataUrl, esc, prettySize } from "./api.js";

const MAX_FILES = 5;
const MAX_TOTAL = 18 * 1024 * 1024;
const $ = (s, r = document) => r.querySelector(s);

const form = $("#contact-form");
const status = $("#contact-status");
const input = $("#ct-files");
const listEl = $("#ct-file-list");
let files = [];

const total = () => files.reduce((a, f) => a + f.size, 0);

function setStatus(msg, kind = "") {
  status.textContent = msg;
  status.className = `form-status ${kind}`;
}

function renderFiles() {
  listEl.innerHTML = files.map((f, i) =>
    `<li><span class="fname">${esc(f.name)}</span><span class="fsize">${prettySize(f.size)}</span>` +
    `<button type="button" data-i="${i}" aria-label="Remove ${esc(f.name)}">Remove</button></li>`).join("");
  $("#ct-file-total").textContent = files.length ? `${files.length} of ${MAX_FILES} files, ${prettySize(total())} of 18 MB` : "";
  $("#ct-file-btn").hidden = files.length >= MAX_FILES;
}

listEl.addEventListener("click", (e) => {
  const b = e.target.closest("button[data-i]");
  if (!b) return;
  files.splice(Number(b.dataset.i), 1);
  renderFiles();
});

input.addEventListener("change", () => {
  for (const f of input.files) {
    if (files.length >= MAX_FILES) { setStatus(`You can attach up to ${MAX_FILES} files.`, "error"); break; }
    if (total() + f.size > MAX_TOTAL) { setStatus(`${f.name} would push the attachments past 18 MB.`, "error"); continue; }
    files.push(f);
  }
  input.value = "";
  renderFiles();
});

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!apiReady()) return;
  const fd = new FormData(form);
  const btn = $("button[type=submit]", form);
  btn.disabled = true;
  setStatus(files.length ? "Sending your message and attachments…" : "Sending your message…");
  try {
    const attachments = [];
    for (const f of files) attachments.push({ name: f.name, data: await readAsDataUrl(f) });
    const email = (fd.get("email") || "").trim();
    const res = await send({
      type: "contact",
      name: (fd.get("name") || "").trim(),
      email,
      message: (fd.get("message") || "").trim(),
      website: fd.get("website") || "",
      attachments,
    });
    if (!res.ok) throw new Error(res.error || "The message didn't go through.");
    form.reset();
    files = [];
    renderFiles();
    setStatus(`Message sent. I'll reply to ${email}.`, "ok");
  } catch (err) {
    setStatus(`${err.message} Your message is still here, so you can try again.`, "error");
  } finally {
    btn.disabled = false;
  }
});

if (!apiReady()) {
  [...form.elements].forEach((el) => { el.disabled = true; });
  setStatus("The form isn't switched on yet. Email me directly for now.", "");
}
