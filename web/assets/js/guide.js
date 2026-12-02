// "Open in Bambu Studio" for files hosted on this site. Bambu Studio downloads the file
// itself, so this only works for files with a public URL (not ones made in your browser).
const mac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
for (const b of document.querySelectorAll("[data-open]")) {
  b.addEventListener("click", () => {
    const url = new URL(b.dataset.open, location.href).href;
    location.href = mac ? "bambustudioopen://" + encodeURIComponent(url)
                        : "bambustudio://open?file=" + encodeURIComponent(url);
  });
}
