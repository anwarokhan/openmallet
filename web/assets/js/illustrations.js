// Parametric measuring diagrams. One finger drawing (side or top view) plus a yellow
// caliper/dimension overlay for whichever measurement is being explained.
// Stylised on purpose: the job is to show *where* to measure, not to look like a photo.

const C = {
  skin: "#E2C6B2", skinLine: "#A98C79", crease: "#B89A86", nail: "#F4E7DD", nailLine: "#C4A894",
  cal: "#F2C230", calDark: "#9A7A12", ink: "#17252C", dash: "#8A989E",
  shell: "#1F7D76", shellLight: "#7FB8B2",
};

// lengths along the centre line (px)
const L = { prox: 120, mid: 120, dist: 92 };
const PIP = L.prox, DIP = L.prox + L.mid, END = L.prox + L.mid + L.dist;

function smooth(a, b, x) { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
function lerpTable(tab, s) {
  for (let i = 0; i < tab.length - 1; i++) {
    const [s0, v0] = tab[i], [s1, v1] = tab[i + 1];
    if (s <= s1) { const t = smooth(s0, s1, s); return v0 + (v1 - v0) * t; }
  }
  return tab[tab.length - 1][1];
}
// side view: the back (nail side) runs fairly flat to the nail's free edge; the pad side bulges a little past
// the last knuckle, then curves up to meet the tip, so the very end of the finger sits above the centre line
const SIDE_TOP = [[0, 33], [100, 32], [PIP, 35], [PIP + 25, 29], [DIP - 10, 28], [DIP, 30], [DIP + 18, 26], [END - 26, 24], [END, 21]];
const SIDE_BOT = [[0, 33], [100, 32], [PIP, 30], [PIP + 25, 29], [DIP - 10, 28], [DIP, 27], [DIP + 22, 29], [END - 34, 29], [END, 25]];
const PAD_CURVE = END - 34;   // where the pad starts curving up toward the tip
const TOP_W = [[0, 36], [100, 35], [PIP, 37], [PIP + 30, 32], [DIP - 10, 32], [DIP, 34], [DIP + 18, 31], [END - 28, 28], [END, 24]];

function chain(pf = 0, de = 0, x0 = 40, y0 = 110) {
  // returns samples {s, x, y, dx, dy, nx, ny} along the centre line; pf = PIP flexion (deg, bends down),
  // de = DIP extension (deg, bends up)
  const pts = []; let x = x0, y = y0;
  for (let s = 0; s <= END; s += 2) {
    const th = (pf * smooth(PIP - 10, PIP + 10, s) - de * smooth(DIP - 9, DIP + 9, s)) * Math.PI / 180;
    const dx = Math.cos(th), dy = Math.sin(th);
    pts.push({ s, x, y, dx, dy, nx: dy, ny: -dx });
    x += dx * 2; y += dy * 2;
  }
  return pts;
}
const at = (pts, s) => pts[Math.min(pts.length - 1, Math.max(0, Math.round(s / 2)))];

// the very end of the finger: past the last sample, and lifted toward the nail, because the pad
// rounds up to meet the nail's free edge rather than the other way round
function tipFront(pts, topTab, botTab) {
  const e = pts[pts.length - 1];
  const rt = lerpTable(topTab, END), rb = lerpTable(botTab, END), avg = (rt + rb) / 2;
  const lift = topTab === botTab ? 0 : avg * 0.3;
  return { x: e.x + e.dx * avg * 0.95 + e.nx * lift, y: e.y + e.dy * avg * 0.95 + e.ny * lift, rt, rb, avg, e };
}

function outline(pts, topTab, botTab) {
  const top = pts.map(p => { const h = lerpTable(topTab, p.s); return [p.x + p.nx * h, p.y + p.ny * h]; });
  const bot = pts.map(p => { const h = lerpTable(botTab, p.s); return [p.x - p.nx * h, p.y - p.ny * h]; });
  const { x: fx, y: fy, avg, e } = tipFront(pts, topTab, botTab);
  const t = top[top.length - 1], b = bot[bot.length - 1];
  const f = (x) => x.toFixed(1);
  const sym = topTab === botTab;
  const kt1 = avg * (sym ? 0.55 : 0.4), kt2 = avg * (sym ? 0.55 : 0.32), kb1 = avg * (sym ? 0.55 : 0.75), kb2 = avg * (sym ? 0.55 : 0.75);
  let d = `M ${top[0][0]} ${top[0][1]} ` + top.slice(1).map(p => `L ${f(p[0])} ${f(p[1])}`).join(" ");
  d += ` C ${f(t[0] + e.dx * kt1)} ${f(t[1] + e.dy * kt1)} ${f(fx + e.nx * kt2)} ${f(fy + e.ny * kt2)} ${f(fx)} ${f(fy)}`;
  d += ` C ${f(fx - e.nx * kb1)} ${f(fy - e.ny * kb1)} ${f(b[0] + e.dx * kb2)} ${f(b[1] + e.dy * kb2)} ${f(b[0])} ${f(b[1])}`;
  d += " " + bot.slice(0, -1).reverse().map(p => `L ${f(p[0])} ${f(p[1])}`).join(" ") + " Z";
  return { d, top, bot, fx, fy };
}

function surf(pts, tab, s, side) {
  const p = at(pts, s), h = lerpTable(tab, s);
  return side > 0 ? [p.x + p.nx * h, p.y + p.ny * h] : [p.x - p.nx * h, p.y - p.ny * h];
}

// ---- dimension primitives (all in caliper yellow) --------------------------------
function arrowHead(x, y, ux, uy) {
  const s = 6, w = 3.2;
  return `<path d="M ${x} ${y} L ${x - ux * s + uy * w} ${y - uy * s - ux * w} L ${x - ux * s - uy * w} ${y - uy * s + ux * w} Z" fill="${C.calDark}"/>`;
}
function dimLine(a, b, label, lx, ly, anchor = "start") {
  const dx = b[0] - a[0], dy = b[1] - a[1], n = Math.hypot(dx, dy) || 1, ux = dx / n, uy = dy / n;
  return `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${C.calDark}" stroke-width="1.6"/>` +
    arrowHead(b[0], b[1], ux, uy) + arrowHead(a[0], a[1], -ux, -uy) +
    tag(lx, ly, label, anchor);
}
function tag(x, y, label, anchor = "start") {
  if (!label) return "";
  const w = 9 + label.length * 7.4;
  const x0 = anchor === "middle" ? x - w / 2 : anchor === "end" ? x - w : x;
  return `<g class="illo-tag"><rect x="${x0}" y="${y - 13}" width="${w}" height="22" rx="11" fill="${C.cal}"/>` +
    `<text x="${x0 + w / 2}" y="${y + 2.5}" text-anchor="middle" font-size="12.5" font-weight="700" fill="${C.ink}">${label}</text></g>`;
}
function jaw(p, ux, uy, len = 26) {
  // a caliper jaw: a yellow bar lying flat against the skin at p, along (ux, uy)
  const x1 = p[0] - ux * len / 2, y1 = p[1] - uy * len / 2, x2 = p[0] + ux * len / 2, y2 = p[1] + uy * len / 2;
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${C.cal}" stroke-width="6" stroke-linecap="round"/>` +
    `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${C.calDark}" stroke-width="1" stroke-linecap="round" opacity=".5"/>`;
}
function across(pts, topTab, botTab, s, label, labelSide = 1) {
  const p = at(pts, s);
  const T = surf(pts, topTab, s, 1), B = surf(pts, botTab, s, -1);
  const ext = 14;
  const a = [T[0] + p.nx * ext, T[1] + p.ny * ext], b = [B[0] - p.nx * ext, B[1] - p.ny * ext];
  return jaw(a, p.dx, p.dy) + jaw(b, p.dx, p.dy) +
    `<line x1="${a[0]}" y1="${a[1]}" x2="${T[0]}" y2="${T[1]}" stroke="${C.calDark}" stroke-dasharray="2 3" stroke-width="1.2"/>` +
    `<line x1="${b[0]}" y1="${b[1]}" x2="${B[0]}" y2="${B[1]}" stroke="${C.calDark}" stroke-dasharray="2 3" stroke-width="1.2"/>` +
    dimLine(T, B, "", 0, 0) +
    tag(p.x + labelSide * 22, p.y + 4, label, labelSide > 0 ? "start" : "end");
}
function along(pts, tab, s0, s1, side, off, label) {
  const A = surf(pts, tab, s0, side), B = surf(pts, tab, s1, side);
  const pa = at(pts, s0), pb = at(pts, s1);
  const a = [A[0] + side * pa.nx * off, A[1] + side * pa.ny * off];
  const b = [B[0] + side * pb.nx * off, B[1] + side * pb.ny * off];
  const ex = (P, Q) => `<line x1="${P[0]}" y1="${P[1]}" x2="${Q[0]}" y2="${Q[1]}" stroke="${C.calDark}" stroke-width="1.2" stroke-dasharray="2 3"/>`;
  const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2 + side * -16;
  return ex(A, a) + ex(B, b) + dimLine(a, b, "", 0, 0) +
    `<circle cx="${A[0]}" cy="${A[1]}" r="3.4" fill="${C.cal}" stroke="${C.calDark}"/>` +
    `<circle cx="${B[0]}" cy="${B[1]}" r="3.4" fill="${C.cal}" stroke="${C.calDark}"/>` +
    tag(mx, my, label, "middle");
}
function angleArc(pts, sJoint, before, after, label, r = 46, flip = 1) {
  const p = at(pts, sJoint), q0 = at(pts, sJoint - 14), q1 = at(pts, sJoint + 40);
  const a0 = Math.atan2(q0.dy, q0.dx), a1 = Math.atan2(q1.dy, q1.dx);
  const P0 = [p.x + Math.cos(a0) * r, p.y + Math.sin(a0) * r], P1 = [p.x + Math.cos(a1) * r, p.y + Math.sin(a1) * r];
  const sweep = a1 > a0 ? 1 : 0;
  const ext = [p.x + Math.cos(a0) * 92, p.y + Math.sin(a0) * 92];
  const mid = (a0 + a1) / 2;
  return `<line x1="${p.x}" y1="${p.y}" x2="${ext[0]}" y2="${ext[1]}" stroke="${C.dash}" stroke-width="1.4" stroke-dasharray="5 4"/>` +
    `<line x1="${p.x}" y1="${p.y}" x2="${p.x + Math.cos(a1) * 92}" y2="${p.y + Math.sin(a1) * 92}" stroke="${C.calDark}" stroke-width="1.4"/>` +
    `<path d="M ${P0[0]} ${P0[1]} A ${r} ${r} 0 0 ${sweep} ${P1[0]} ${P1[1]}" fill="none" stroke="${C.cal}" stroke-width="5" stroke-linecap="round"/>` +
    `<circle cx="${p.x}" cy="${p.y}" r="4" fill="${C.calDark}"/>` +
    tag(p.x + Math.cos(mid) * (r + 34 * flip), p.y + Math.sin(mid) * (r + 30 * flip) - 4, label, "middle");
}

// ---- finger drawings --------------------------------------------------------------
function sideFinger(pts, opts = {}) {
  const o = outline(pts, SIDE_TOP, SIDE_BOT);
  let g = `<path d="${o.d}" fill="${C.skin}" stroke="${C.skinLine}" stroke-width="1.6" stroke-linejoin="round"/>`;
  // nail on the back of the fingertip
  const n0 = DIP + 22, n1 = END - 2;
  const outer = [], inner = [];
  for (let s = n0; s <= n1; s += 2) {
    const p = at(pts, s), h = lerpTable(SIDE_TOP, s);
    outer.push([p.x + p.nx * (h + 1.2), p.y + p.ny * (h + 1.2)]);
    inner.push([p.x + p.nx * (h - 3.4), p.y + p.ny * (h - 3.4)]);
  }
  g += `<path d="M ${outer.map(p => p.join(" ")).join(" L ")} L ${inner.slice().reverse().map(p => p.join(" ")).join(" L ")} Z" fill="${C.nail}" stroke="${C.nailLine}" stroke-width="1.2"/>`;
  // creases on the pad side and wrinkles on the back of each knuckle
  for (const s of [PIP, DIP]) {
    const p = at(pts, s), B = surf(pts, SIDE_BOT, s, -1), T = surf(pts, SIDE_TOP, s, 1);
    g += `<path d="M ${B[0] - 4} ${B[1] - 1} q 4 -7 8 0" fill="none" stroke="${C.crease}" stroke-width="1.4"/>`;
    for (const k of [-6, 0, 6]) {
      const q = at(pts, s + k), Tq = surf(pts, SIDE_TOP, s + k, 1);
      g += `<path d="M ${Tq[0] - q.nx * 1} ${Tq[1] - q.ny * 1} l ${-q.nx * 5} ${-q.ny * 5}" stroke="${C.crease}" stroke-width="1.2" stroke-linecap="round"/>`;
    }
  }
  if (opts.labels !== false) {
    const lb = (s, t) => { const p = at(pts, s); return `<text x="${p.x}" y="${surf(pts, SIDE_BOT, s, -1)[1] + 52}" text-anchor="middle" font-size="11" fill="${C.dash}">${t}</text>`; };
    g += lb(PIP, "middle knuckle") + lb(DIP, "last knuckle");
  }
  return g;
}

function topFinger(pts) {
  const o = outline(pts, TOP_W, TOP_W);
  let g = `<path d="${o.d}" fill="${C.skin}" stroke="${C.skinLine}" stroke-width="1.6" stroke-linejoin="round"/>`;
  // nail seen from above
  const n0 = DIP + 24, n1 = END + 10;
  const p0 = at(pts, n0);
  const w = 19;
  g += `<path d="M ${p0.x} ${p0.y - w} L ${p0.x + (n1 - n0) - 12} ${p0.y - w + 1} Q ${p0.x + (n1 - n0) + 4} ${p0.y} ${p0.x + (n1 - n0) - 12} ${p0.y + w - 1} L ${p0.x} ${p0.y + w} Q ${p0.x - 9} ${p0.y} ${p0.x} ${p0.y - w} Z" fill="${C.nail}" stroke="${C.nailLine}" stroke-width="1.3"/>`;
  g += `<path d="M ${p0.x + 2} ${p0.y - 11} Q ${p0.x + 10} ${p0.y} ${p0.x + 2} ${p0.y + 11}" fill="none" stroke="${C.nailLine}" stroke-width="1"/>`;
  for (const s of [PIP, DIP]) {
    const p = at(pts, s);
    for (const k of [-5, 0, 5]) g += `<path d="M ${p.x + k - 3} ${p.y - 9} q 3 9 0 18" fill="none" stroke="${C.crease}" stroke-width="1.2"/>`;
  }
  return g;
}

// ---- splint wall diagram ------------------------------------------------------------
function wallDiagram(dim, label) {
  // cross-section: skin at the bottom, a gap, then the perforated wall
  let g = `<rect x="20" y="150" width="380" height="60" fill="${C.skin}"/>` +
    `<path d="M 20 150 L 400 150" stroke="${C.skinLine}" stroke-width="1.6"/>` +
    `<text x="30" y="196" font-size="11" fill="${C.skinLine}">skin</text>`;
  const y0 = 92, y1 = 132; // wall top/bottom
  const holes = [110, 210, 310], hr = 18;
  let d = `M 20 ${y0} `;
  for (const hx of holes) d += `L ${hx - hr - 8} ${y0} Q ${hx - hr} ${y0} ${hx - hr} ${y0 + 8} L ${hx - hr} ${y1 - 8} Q ${hx - hr} ${y1} ${hx - hr - 8} ${y1} `;
  d = ""; // simpler: draw slabs between holes
  let prev = 20;
  for (const hx of [...holes, 420]) {
    const x0 = prev, x1 = Math.min(400, hx - hr);
    const r = 12;
    const rl = x0 > 20 ? r : 0, rr = hx < 420 ? r : 0;
    g += `<path d="M ${x0 + rl} ${y0} L ${x1 - rr} ${y0} Q ${x1} ${y0} ${x1} ${y0 + rr} L ${x1} ${y1 - rr} Q ${x1} ${y1} ${x1 - rr} ${y1} L ${x0 + rl} ${y1} Q ${x0} ${y1} ${x0} ${y1 - rl} L ${x0} ${y0 + rl} Q ${x0} ${y0} ${x0 + rl} ${y0} Z" fill="${C.shell}"/>`;
    prev = hx + hr;
  }
  g += `<text x="30" y="84" font-size="11" fill="${C.shell}">splint wall</text>`;
  if (dim === "wall") g += dimLine([370, y0], [370, y1], "", 0, 0) + jaw([370, y0 - 4], 1, 0, 30) + jaw([370, y1 + 4], 1, 0, 30) + tag(330, 66, label, "middle");
  if (dim === "clearance") g += dimLine([250, y1], [250, 150], "", 0, 0) + tag(262, 141, label, "start");
  if (dim === "hole_d") g += dimLine([210 - hr, 112], [210 + hr, 112], "", 0, 0) + tag(210, 66, label, "middle");
  if (dim === "hole_gap") g += `<line x1="${110 + hr}" y1="${y0 - 16}" x2="${110 + hr}" y2="${y0}" stroke="${C.calDark}" stroke-dasharray="2 3"/><line x1="${210 - hr}" y1="${y0 - 16}" x2="${210 - hr}" y2="${y0}" stroke="${C.calDark}" stroke-dasharray="2 3"/>` + dimLine([110 + hr, y0 - 12], [210 - hr, y0 - 12], "", 0, 0) + tag(160, 62, label, "middle");
  return g;
}

// ---- free fingertip: splint cradle stops before the tip ------------------------------
// a length along the pad, from a point on the pad side out to the very end of the fingertip
function padLength(pts, s0, label, startNote, endNote) {
  const A = surf(pts, SIDE_BOT, s0, -1);
  const F = tipFront(pts, SIDE_TOP, SIDE_BOT);
  let low = A[1];
  for (const p of pts) if (p.s >= s0) low = Math.max(low, surf(pts, SIDE_BOT, p.s, -1)[1]);
  const y = low + 22;
  const ext = (x, y0) => `<line x1="${x}" y1="${y0}" x2="${x}" y2="${y + 6}" stroke="${C.calDark}" stroke-width="1.2" stroke-dasharray="2 3"/>`;
  let g = ext(A[0], A[1]) + ext(F.x, F.y) + dimLine([A[0], y], [F.x, y], "", 0, 0);
  g += `<circle cx="${A[0]}" cy="${A[1]}" r="3.6" fill="${C.cal}" stroke="${C.calDark}"/>`;
  g += `<circle cx="${F.x}" cy="${F.y}" r="3.6" fill="${C.cal}" stroke="${C.calDark}"/>`;
  g += tag((A[0] + F.x) / 2, y + 22, label, "middle");
  if (startNote) g += `<text x="${A[0] - 8}" y="${y + 4}" text-anchor="end" font-size="11" fill="${C.ink}">${startNote}</text>`;
  if (endNote) g += `<text x="${F.x + 6}" y="${F.y - 30}" text-anchor="end" font-size="11" fill="${C.ink}">${endNote}</text>` +
    `<line x1="${F.x}" y1="${F.y - 26}" x2="${F.x}" y2="${F.y - 6}" stroke="${C.calDark}" stroke-width="1.2" stroke-dasharray="2 3"/>`;
  return g;
}

function freeTip(label) {
  const pts = chain(0, 0, 36, 110);
  let g = sideFinger(pts, { labels: false });
  // cradle under the pad, ending where the pad starts to curve up
  const bot = [];
  for (let s = DIP - 0.6 * L.mid; s <= PAD_CURVE - 11; s += 2) { const B = surf(pts, SIDE_BOT, s, -1); bot.push([B[0], B[1] + 5]); }
  g += `<path d="M ${bot.map(p => p.join(" ")).join(" L ")}" fill="none" stroke="${C.shell}" stroke-width="7" stroke-linecap="round"/>`;
  g += `<text x="${bot[0][0] - 8}" y="${bot[0][1] + 4}" text-anchor="end" font-size="11" fill="${C.shell}" font-weight="700">splint cradle</text>`;
  g += padLength(pts, PAD_CURVE, label, "pad starts curving up", "end of fingertip");
  return g;
}

// ---- guard joint: dovetail rail in its slot ------------------------------------------
function jointDiagram(dim, label) {
  const teal = C.shell, rail = "#2f4a57", gap = "#f6dfa0";
  let g = "";
  if (dim === "clearance") {
    // cross-section: a dovetail is narrow at the mouth and wide at the bottom, so the rail can't lift out
    g += `<rect x="60" y="70" width="300" height="124" rx="14" fill="${teal}"/>`;
    g += `<path d="M 182 70 L 238 70 L 268 150 L 152 150 Z" fill="${gap}"/>`;                 // slot (with clearance)
    g += `<path d="M 188 64 L 232 64 L 259 143 L 161 143 Z" fill="${rail}"/>`;                // rail
    g += `<rect x="140" y="36" width="140" height="30" rx="9" fill="${rail}"/>`;
    g += `<text x="76" y="94" font-size="11" fill="#fff">splint</text><text x="210" y="56" text-anchor="middle" font-size="11" fill="#fff">guard rail</text>`;
    g += dimLine([268, 150], [259, 143], "", 0, 0) + `<line x1="268" y1="150" x2="300" y2="168" stroke="${C.calDark}" stroke-width="1.4"/>` + tag(304, 174, label, "start");
    g += `<text x="210" y="216" text-anchor="middle" font-size="12" fill="${C.ink}">cut across the slot</text>`;
  } else if (dim === "taper") {
    // looking down the slot: walls close in toward the far end
    g += `<rect x="40" y="60" width="340" height="110" rx="14" fill="${teal}"/>`;
    g += `<path d="M 60 92 L 360 102 L 360 128 L 60 138 Z" fill="${gap}"/>`;
    g += `<path d="M 60 98 L 352 105 L 352 125 L 60 132 Z" fill="${rail}"/>`;
    g += `<text x="64" y="84" font-size="11" fill="#fff">open end</text><text x="356" y="84" text-anchor="end" font-size="11" fill="#fff">closed end</text>`;
    g += dimLine([360, 102], [360, 128], "", 0, 0) + dimLine([60, 92], [60, 138], "", 0, 0);
    g += tag(210, 200, label + " tighter", "middle");
    g += `<text x="210" y="225" text-anchor="middle" font-size="12" fill="${C.ink}">seen from above, along the slot</text>`;
  } else {
    // side cut: a bump under the rail drops into a dimple near the closed end of the slot
    g += `<rect x="40" y="112" width="340" height="70" rx="12" fill="${teal}"/>`;
    g += `<path d="M 300 112 m -16 0 a 16 12 0 0 0 32 0 Z" fill="${gap}"/>`;
    g += `<rect x="40" y="70" width="300" height="40" rx="8" fill="${rail}"/>`;
    g += `<path d="M 286 110 a 14 10 0 0 0 28 0 Z" fill="${rail}"/>`;
    g += `<rect x="340" y="70" width="40" height="112" rx="8" fill="${teal}"/>`;
    g += `<line x1="324" y1="110" x2="324" y2="120" stroke="${C.calDark}" stroke-width="2"/>` + dimLine([330, 110], [330, 121], "", 0, 0);
    g += tag(250, 212, label + " bump", "middle");
    g += `<text x="56" y="95" font-size="11" fill="#fff">guard rail</text><text x="56" y="152" font-size="11" fill="#fff">splint, slot floor</text>`;
    g += `<text x="300" y="56" text-anchor="middle" font-size="12" fill="${C.ink}">clicks in here</text>`;
    g += `<line x1="300" y1="62" x2="300" y2="104" stroke="${C.calDark}" stroke-width="1.4" stroke-dasharray="3 3"/>`;
  }
  return g;
}

// ---- public ---------------------------------------------------------------------------
export function illustration(spec, label = "") {
  const { view, dim } = spec;
  let body = "";
  let vb = "0 0 420 230";
  if (view === "wall") {
    body = wallDiagram(dim, label);
  } else if (view === "joint") {
    body = jointDiagram(dim, label);
  } else if (dim === "len_free") {
    const pts = chain(0, 0, 36, 110);
    body = freeTip(label);
    const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
    vb = `${(Math.min(...xs) - 12).toFixed(0)} ${(Math.min(...ys) - 96).toFixed(0)} ${(Math.max(...xs) - Math.min(...xs) + 52).toFixed(0)} ${(188).toFixed(0)}`;
  } else if (view === "top") {
    const pts = chain(0, 0, 36, 110);
    body = topFinger(pts);
    const s = { w_mid: PIP + L.mid / 2, w_joint: DIP, w_dist: DIP + 16, w_tip: END - 22, w_prox: PIP / 2 + 10 }[dim];
    body += across(pts, TOP_W, TOP_W, s, label, dim === "w_tip" ? -1 : 1);
  } else {
    const pf = dim === "a_pip" ? 38 : 0;
    const de = dim === "a_dip" ? 18 : 0;
    const pts = chain(pf, de, 36, 110);
    body = sideFinger(pts, { labels: !dim.startsWith("a_") && !["len_dist", "len_free"].includes(dim) });
    const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
    const x0 = Math.min(...xs) - 12, x1 = Math.max(...xs) + 40, y0 = Math.min(...ys) - 96, y1 = Math.max(...ys) + 92;
    vb = `${x0.toFixed(0)} ${y0.toFixed(0)} ${(x1 - x0).toFixed(0)} ${(y1 - y0).toFixed(0)}`;
    if (dim === "len_mid") body += along(pts, SIDE_TOP, PIP, DIP, 1, 26, label);
    if (dim === "len_dist") body += padLength(pts, DIP, label, "crease under the last knuckle", "end of fingertip");
    if (dim === "d_mid") body += across(pts, SIDE_TOP, SIDE_BOT, PIP + L.mid / 2, label);
    if (dim === "d_joint") body += across(pts, SIDE_TOP, SIDE_BOT, DIP, label);
    if (dim === "d_dist") body += across(pts, SIDE_TOP, SIDE_BOT, DIP + 16, label);
    if (dim === "d_tip") body += across(pts, SIDE_TOP, SIDE_BOT, END - 22, label, -1);
    if (dim === "d_prox") body += across(pts, SIDE_TOP, SIDE_BOT, PIP / 2 + 10, label);
    if (dim === "a_dip") body += angleArc(pts, DIP, 0, 0, label, 50);
    if (dim === "a_pip") body += angleArc(pts, PIP, 0, 0, label, 50);
  }
  const caption = view === "top" ? "Seen from above, nail up" : view === "side" ? "Seen from the side, nail up, fingertip to the right" : view === "joint" ? "The guard's rail in the splint's slot" : "Cut through the splint wall";
  return `<svg viewBox="${vb}" role="img" aria-label="${caption}" xmlns="http://www.w3.org/2000/svg" font-family="Atkinson Hyperlegible, system-ui, sans-serif">${body}</svg>`;
}

export const ILLO_COLORS = C;

// A finger in a pose, no measurements. de < 0 droops the fingertip (the injury);
// `splint` draws a simple teal splint outline over the last two segments.
export function pose(pf = 0, de = 0, { splint = false, label = "" } = {}) {
  const pts = chain(pf, de, 20, 110);
  let body = sideFinger(pts, { labels: false });
  if (splint) {
    // sleeve over the last 60% of the middle segment; cradle stops a little short of the free tip
    const s0 = DIP - 0.6 * L.mid, s1 = PAD_CURVE - 11;
    const top = [], bot = [];
    for (let s = s0; s <= s1; s += 2) {
      const p = at(pts, s);
      const ht = lerpTable(SIDE_TOP, s) + 4, hb = lerpTable(SIDE_BOT, s) + 4;
      top.push([p.x + p.nx * ht, p.y + p.ny * ht]);
      bot.push([p.x - p.nx * hb, p.y - p.ny * hb]);
    }
    // sleeve all round the middle segment, cradle under the fingertip
    const cut = Math.round((DIP - 4 - s0) / 2);
    const sleeveTop = top.slice(0, cut);
    body += `<path d="M ${sleeveTop.map(p => p.join(" ")).join(" L ")}" fill="none" stroke="${C.shell}" stroke-width="5" stroke-linecap="round"/>`;
    body += `<path d="M ${bot.map(p => p.join(" ")).join(" L ")}" fill="none" stroke="${C.shell}" stroke-width="5" stroke-linecap="round"/>`;
  }
  const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
  if (label) body += tag(at(pts, DIP).x, Math.max(...ys) + 50, label, "middle");
  const x0 = Math.min(...xs) - 8, x1 = Math.max(...xs) + 34, y0 = Math.min(...ys) - 60, y1 = Math.max(...ys) + 64;
  return `<svg viewBox="${x0} ${y0} ${x1 - x0} ${y1 - y0}" role="img" xmlns="http://www.w3.org/2000/svg" font-family="Atkinson Hyperlegible, system-ui, sans-serif">${body}</svg>`;
}
