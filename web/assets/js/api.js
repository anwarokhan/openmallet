// Talks to the OpenMallet backend (a Google Apps Script web app, see /backend).
import { CONFIG } from "./config.js";

export const apiReady = () => Boolean(CONFIG.apiUrl);

const CACHE_KEY = "om-reviews-v1";
const CACHE_MS = 5 * 60 * 1000;

/** Approved reviews, newest first. Cached for 5 minutes per tab session. */
export async function getReviews({ fresh = false } = {}) {
  if (!apiReady()) return [];
  if (!fresh) {
    try {
      const hit = JSON.parse(sessionStorage.getItem(CACHE_KEY) || "null");
      if (hit && Date.now() - hit.t < CACHE_MS) return hit.reviews;
    } catch { /* storage unavailable */ }
  }
  const r = await fetch(CONFIG.apiUrl, { method: "GET" });
  const j = await r.json();
  const reviews = j.ok ? j.reviews : [];
  try { sessionStorage.setItem(CACHE_KEY, JSON.stringify({ t: Date.now(), reviews })); } catch { /* ignore */ }
  return reviews;
}

/** POST a form. text/plain keeps it a "simple" request, so no CORS preflight. */
export async function send(payload) {
  const r = await fetch(CONFIG.apiUrl, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(payload),
  });
  if (!r.ok) throw new Error(`The server answered ${r.status}.`);
  return r.json();
}

export function clearReviewCache() {
  try { sessionStorage.removeItem(CACHE_KEY); } catch { /* ignore */ }
}

export function readAsDataUrl(file) {
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => res(fr.result);
    fr.onerror = () => rej(new Error(`Couldn't read ${file.name}.`));
    fr.readAsDataURL(file);
  });
}

/** Shrink a photo in the browser so uploads stay small. Returns a JPEG data URL. */
export async function shrinkImage(file, max = 1600, quality = 0.85) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error(`${file.name} isn't an image this browser can open. Try a JPG or PNG.`));
      i.src = url;
    });
    const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * s);
    c.height = Math.round(img.naturalHeight * s);
    const g = c.getContext("2d");
    g.fillStyle = "#fff";
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", quality);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const STAR = "M12 2.6l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.5l-5.9 3.1 1.2-6.5L2.5 9.5l6.6-.9z";

/** Read-only star row. */
export function starsHTML(n, size = 18) {
  const r = Math.max(0, Math.min(5, Number(n) || 0));
  let out = `<span class="stars" role="img" aria-label="${r} out of 5 stars">`;
  for (let i = 1; i <= 5; i++) {
    const fill = r >= i ? 1 : r > i - 1 ? r - (i - 1) : 0;
    const id = `sg${Math.random().toString(36).slice(2, 8)}`;
    out += `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">` +
      `<defs><linearGradient id="${id}"><stop offset="${fill}" stop-color="var(--star)"/><stop offset="${fill}" stop-color="var(--star-off)"/></linearGradient></defs>` +
      `<path d="${STAR}" fill="url(#${id})"/></svg>`;
  }
  return out + "</span>";
}

export const STAR_PATH = STAR;

export function prettySize(b) {
  return b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`;
}

export function formatDate(iso) {
  const d = new Date(`${iso}T12:00:00`);
  return isNaN(d) ? "" : d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}
