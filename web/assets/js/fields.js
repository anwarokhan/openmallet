// Every value the creator asks for. Lengths are stored in millimetres; the UI converts.
// `illo` tells illustrations.js what to draw for the field.

export const UNITS = {
  mm: { label: "mm", per_mm: 1, step: 0.1, digits: 1 },
  cm: { label: "cm", per_mm: 0.1, step: 0.01, digits: 2 },
  in: { label: "in", per_mm: 1 / 25.4, step: 0.005, digits: 3 },
};

export const FINGERS = [
  { id: "index", label: "Index" },
  { id: "middle", label: "Middle" },
  { id: "ring", label: "Ring" },
  { id: "pinky", label: "Pinky" },
];

export const GROUPS = [
  {
    id: "middle",
    title: "Middle segment",
    intro: "The bone between your two finger knuckles. The sleeve of the splint wraps around the end of it, next to the injured joint, and leaves the rest free.",
    fields: ["mid_length", "mid_width", "mid_depth"],
  },
  {
    id: "joint",
    title: "Last knuckle",
    intro: "The injured joint. Swelling is normal, so measure it as it is today and measure again if the swelling goes down.",
    fields: ["joint_width", "joint_depth"],
  },
  {
    id: "tip",
    title: "Fingertip",
    intro: "The splint cradles the pad side of your fingertip and holds it up, then stops short so the tip stays free.",
    fields: ["dist_length", "dist_width", "dist_depth", "tip_width", "tip_depth", "tip_free"],
  },
  {
    id: "prox",
    title: "Bottom segment",
    intro: "Only needed for the knuckle guard, which rests on the back of this segment.",
    fields: ["prox_width", "prox_depth"],
    guardOnly: true,
  },
];

export const FIELDS = {
  mid_length: {
    label: "Middle segment length", kind: "length", min: 10, max: 40, def: 24,
    how: "Bend your finger a little so the knuckles stand out. On the back of the finger, measure from the centre of the middle knuckle to the centre of the last knuckle.",
    illo: { view: "side", dim: "len_mid" },
  },
  mid_width: {
    label: "Middle segment width", kind: "length", min: 9, max: 26, def: 17,
    how: "Halfway between the two knuckles, measure side to side. Let the caliper jaws touch the skin without squeezing it.",
    illo: { view: "top", dim: "w_mid" },
  },
  mid_depth: {
    label: "Middle segment thickness", kind: "length", min: 8, max: 24, def: 15,
    how: "Same spot as the width, but measure from the back of the finger to the pad underneath.",
    illo: { view: "side", dim: "d_mid" },
  },
  joint_width: {
    label: "Last knuckle width", kind: "length", min: 9, max: 28, def: 17.5,
    how: "Measure side to side across the last knuckle at its widest point.",
    illo: { view: "top", dim: "w_joint" },
  },
  joint_depth: {
    label: "Last knuckle thickness", kind: "length", min: 8, max: 26, def: 15,
    how: "Measure from the back of the last knuckle to the crease on the pad side, keeping the fingertip as straight as is comfortable.",
    illo: { view: "side", dim: "d_joint" },
  },
  dist_length: {
    label: "Fingertip length", kind: "length", min: 10, max: 35, def: 23,
    how: "On the pad side, measure from the crease under the last knuckle to the very end of your fingertip.",
    illo: { view: "side", dim: "len_dist" },
  },
  dist_width: {
    label: "Fingertip width at the base", kind: "length", min: 8, max: 24, def: 15.5,
    how: "Just past the last knuckle, before the nail starts, measure side to side.",
    illo: { view: "top", dim: "w_dist" },
  },
  dist_depth: {
    label: "Fingertip thickness at the base", kind: "length", min: 7, max: 22, def: 13.5,
    how: "Same spot, measure from the back of the finger to the pad. <strong>Squeeze the calipers gently, so the jaws press into the pad a little. Compress the soft skin, but stop before it's uncomfortable.</strong> The splint presses into your pad the same way when you wear it.",
    illo: { view: "side", dim: "d_dist" },
  },
  tip_width: {
    label: "Nail width", kind: "length", min: 6, max: 22, def: 13,
    how: "Measure side to side across the middle of your fingernail, including the skin on either side of it.",
    illo: { view: "top", dim: "w_tip" },
  },
  tip_depth: {
    label: "Thickness at the nail", kind: "length", min: 5, max: 20, def: 11,
    how: "At the middle of the nail, measure from the top of the nail to the pad underneath. <strong>Squeeze the calipers gently, so the jaws press into the pad a little. Compress the soft skin, but stop before it's uncomfortable.</strong> The cradle rests on that soft pad, so measuring it slightly squeezed lets the splint hold your fingertip at the angle you picked, without the cushioning letting it sag or tilting it further.",
    illo: { view: "side", dim: "d_tip" },
  },
  tip_free: {
    label: "Free fingertip", kind: "length", min: 0, max: 15, def: 6,
    how: "Measure from the very end of your fingertip back to where the pad starts curving up toward the nail. The splint stops a few millimetres before this point, so a good part of your pad stays free for typing, texting and picking things up.",
    illo: { view: "side", dim: "len_free" },
  },
  prox_width: {
    label: "Bottom segment width", kind: "length", min: 10, max: 28, def: 19,
    how: "Halfway between your big knuckle and your middle knuckle, measure side to side.",
    illo: { view: "top", dim: "w_prox" },
  },
  prox_depth: {
    label: "Bottom segment thickness", kind: "length", min: 9, max: 26, def: 17,
    how: "Same spot, measure from the back of the finger to the palm side.",
    illo: { view: "side", dim: "d_prox" },
  },
  dip_angle: {
    label: "Fingertip angle", kind: "angle", min: 0, max: 30, def: 10, step: 1,
    how: "How far the splint tilts your fingertip back toward the nail. 0° holds it straight. Clinicians usually aim for straight to slightly extended, so check with yours. The splint this project started with used 20°. If the skin over the knuckle turns white, the angle is too steep.",
    illo: { view: "side", dim: "a_dip" },
  },
  guard_angle: {
    label: "Guard angle", kind: "angle", min: 0, max: 75, def: 10, step: 1,
    how: "The angle the knuckle guard sets at your middle knuckle. The guard rests on the back of the bottom segment, so the middle knuckle can't go past this angle. 10° is a good start: it stops the knuckle bending far without locking it. The original guard used 45°.",
    illo: { view: "side", dim: "a_pip" },
  },
  wall: {
    label: "Wall thickness", kind: "length", min: 1.0, max: 3.0, def: 1.7, step: 0.1,
    how: "How thick the plastic is. 1.7 mm is the recommended default: stiff enough to hold the joint with the holes in it, and thin enough not to feel bulky. Go thicker if the splint flexes, thinner only if it feels too bulky.",
    illo: { view: "wall", dim: "wall" },
  },
  clearance: {
    label: "Fit clearance", kind: "length", min: 0, max: 1, def: 0.2, step: 0.05,
    how: "A small gap added between your skin and the splint. 0.2 mm gives a snug fit that still slides on and doesn't slip off. Add more if your finger swells during the day.",
    illo: { view: "wall", dim: "clearance" },
  },
  hole_d: {
    label: "Hole size", kind: "length", min: 1.2, max: 3.5, def: 2.3, step: 0.1,
    how: "Diameter of the ventilation holes. They let air reach your skin and let water drain out after washing.",
    illo: { view: "wall", dim: "hole_d" },
  },
  slot_clearance: {
    label: "Slot clearance", kind: "length", min: 0.03, max: 0.4, def: 0.10, step: 0.01,
    how: "The gap between the guard's rail and the splint's slot, on each side, at the open end. 0.10 mm suits PETG on most Bambu printers. Print the fit test and use the slot that slides in with firm thumb pressure.",
    illo: { view: "joint", dim: "clearance" },
  },
  slot_taper: {
    label: "Taper lock", kind: "length", min: 0, max: 0.15, def: 0.06, step: 0.01,
    how: "How much tighter the slot gets toward its closed end, on each side. The rail wedges in as it slides home, so it can't rattle loose.",
    illo: { view: "joint", dim: "taper" },
  },
  detent: {
    label: "Click detent", kind: "length", min: 0, max: 1.2, def: 0.65, step: 0.05,
    how: "Height of the snap catch on the rail. It ramps in gently and has a steep back face, so the guard slides in easily but takes real force to pull off. Bigger holds harder. Set 0 to turn it off.",
    illo: { view: "joint", dim: "detent" },
  },
  hole_gap: {
    label: "Space between holes", kind: "length", min: 1.2, max: 5.0, def: 1.8, step: 0.1,
    how: "How much plastic is left between one hole and the next. A smaller gap means more airflow and a lighter splint. It can't go below 1.2 mm, or the strips between holes get too thin to stay strong.",
    illo: { view: "wall", dim: "hole_gap" },
  },
};

// Recommended hole settings depend on the hole shape (mirrors HOLE_PRESETS in params.py).
export const HOLE_REC = {
  round: { hole_d: 2.3, hole_gap: 1.8 },
  oval: { hole_d: 2.2, hole_gap: 1.8 },
};

// The finger presets in the generator, mirrored here so the form can pre-fill.
export const FINGER_DEFAULTS = {
  index: { mid_width: 17.5, mid_depth: 15.5, mid_length: 23, joint_width: 18, joint_depth: 15.5, dist_width: 16, dist_depth: 14, dist_length: 22, tip_width: 13.5, tip_depth: 11.5, prox_width: 20, prox_depth: 18 },
  middle: { mid_width: 17.5, mid_depth: 15.5, mid_length: 26, joint_width: 18, joint_depth: 15.5, dist_width: 16, dist_depth: 14, dist_length: 24, tip_width: 13.5, tip_depth: 11.5, prox_width: 20, prox_depth: 18 },
  ring: { mid_width: 16.5, mid_depth: 14.5, mid_length: 25, joint_width: 17, joint_depth: 14.5, dist_width: 15, dist_depth: 13, dist_length: 23, tip_width: 12.5, tip_depth: 10.5, prox_width: 18.5, prox_depth: 16.5 },
  pinky: { mid_width: 14, mid_depth: 12.5, mid_length: 18, joint_width: 14.5, joint_depth: 12.5, dist_width: 13, dist_depth: 11.5, dist_length: 19, tip_width: 11, tip_depth: 9.5, prox_width: 16, prox_depth: 14.5 },
};
