import { Pieces, rng } from "./FittingPieces";
import type { MapBuilder } from "./MapParts";
import { CHAMBER_FLOOR } from "./RuinsChamber";
import { drum } from "./StorageRoom";

/**
 * The Ruins chamber's Venom installation: an old chemical processing corner
 * of the abandoned plant, against the north wall of the chamber's east
 * extension (x 28.3 to 34.4, z -7.2 to -6.1), out of the way through and
 * clear of the burning drum by the switchgear. Years of neglect, then the
 * thugs got part of it running again.
 *
 *   rack      the old containment rack of sealed canisters (a container
 *             place is on it: see ContainerSlots);
 *   tank      a tall, corroded processing tank, its riser up to the wall
 *             conduit, a gate valve and gauges, a lagged return line;
 *   vessels   two glass containment vessels on a skid, their Venom still
 *             bubbling (VenomVessels draws the glass, the fluid and what
 *             moves), piped to the tank;
 *   panel     a worn control panel on the wall, patched back into service.
 *
 * Wear is real geometry: rust patches and streaks, paint lifting off in
 * flakes, corroded flanges, faded and peeling labels, torn insulation, old
 * cables hanging from the tray and from two light fittings, a few discarded
 * cans and broken pieces, stains and grime on the floor. The skid and the
 * panel are the least worn: the thugs restarted them.
 */

/** The containment rack: its x span, back (the wall), depth and deck tops. */
export const VENOM_RACK = {
  x0: 29.0,
  x1: 30.6,
  /** The wall face it stands against. */
  z0: -7.17,
  depth: 0.5,
  /** Top of each deck's grating (where something stands on it). */
  decks: [0.15, 0.77, 1.39],
  top: 1.75,
} as const;

/** The processing tank: centre, diameter, body height (its cap is above). */
export const VENOM_TANK = { x: 31.5, z: -6.68, d: 0.9, h: 1.8 } as const;

/** The skid the two glass vessels stand on. */
export const VENOM_SKID = {
  x0: 32.12,
  x1: 33.8,
  z0: -7.15,
  z1: -6.28,
} as const;

/**
 * The glass vessels: centre, inner radius, the height of the glass's foot
 * (on its plinth), its height, and how full each is (0 to 1).
 */
export const VENOM_VESSELS: ReadonlyArray<{
  x: number;
  z: number;
  r: number;
  base: number;
  height: number;
  fill: number;
}> = [
  { x: 32.6, z: -6.72, r: 0.24, base: 0.32, height: 1.1, fill: 0.8 },
  { x: 33.32, z: -6.72, r: 0.24, base: 0.32, height: 1.1, fill: 0.58 },
];

/**
 * The pipes' sight glasses where the fluid shows (VenomVessels draws them):
 * centre, length and the axis they run along.
 */
export const VENOM_SIGHT_GLASSES: ReadonlyArray<{
  x: number;
  y: number;
  z: number;
  length: number;
  axis: "x" | "y";
}> = [
  { x: 32.12, y: 0.42, z: -6.72, length: 0.2, axis: "x" },
  { x: 32.96, y: 1.74, z: -6.72, length: 0.22, axis: "x" },
];

/** The joints that let out a little vapour now and then (VenomVessels). */
export const VENOM_VAPOUR_JOINTS: ReadonlyArray<{
  id: string;
  x: number;
  y: number;
  z: number;
}> = [
  // The low line's corroded flange, by the tank.
  { id: "venom-flange", x: 31.99, y: 0.47, z: -6.64 },
  // The vent on the second vessel's cap.
  { id: "venom-vent", x: 33.38, y: 1.6, z: -6.66 },
  // Where the return line's lagging is torn.
  { id: "venom-lagging", x: 32.08, y: 1.98, z: -6.63 },
];

/** The control panel on the wall: its centre, width, and height span. */
export const VENOM_PANEL = {
  x: 34.12,
  z: -7.17,
  w: 0.42,
  y0: 0.95,
  y1: 1.55,
  depth: 0.14,
} as const;

/** The old drum by the rack's west end. */
const OLD_DRUM = { x: 28.6, z: -6.8 } as const;

/** The sealed canisters standing on the rack: base centre and size. */
export const VENOM_CANISTERS: ReadonlyArray<{
  x: number;
  y: number;
  z: number;
}> = [
  { x: 29.22, y: VENOM_RACK.decks[0], z: -6.92 },
  { x: 29.52, y: VENOM_RACK.decks[0], z: -6.92 },
  { x: 29.82, y: VENOM_RACK.decks[0], z: -6.92 },
  { x: 29.22, y: VENOM_RACK.decks[1], z: -6.92 },
  { x: 29.52, y: VENOM_RACK.decks[1], z: -6.92 },
];
/** The larger keg standing at the bottom deck's east end. */
export const VENOM_KEG = { x: 30.28, z: -6.92 } as const;
/** A canister's height and diameter (its cage and caps included). */
export const CANISTER = { h: 0.34, d: 0.15 } as const;

const FRAME = 0x2c332f;
const FRAME_WORN = 0x4a4038;
const GRATING = 0x3a403c;
const STEEL = 0x4a5048;
const STEEL_BARE = 0x7d837c;
const CAGE = 0x26292a;
const VENOM = 0x2d6a34;
const VENOM_DEEP = 0x1d4a24;
const TANK_PAINT = 0x34423a;
/** The tank's paint where it is still whole, lighter where it has chalked. */
const TANK_CHALK = 0x4a5a4e;
/** Faded warning paint (bright yellow is kept for what can be searched). */
const HAZARD = 0x6f6a4e;
/** A label or placard bleached by years of damp. */
const HAZARD_FADED = 0x7e7650;
const BLACK = 0x15171a;
const LABEL_FADED = 0x76796f;
const CASE_OLIVE = 0x5a5a32;
const RUST = 0x5e3420;
const RUST_DEEP = 0x40241a;
const RUST_LIGHT = 0x7a4a2a;
/** Pale corrosion bloom on old joints. */
const BLOOM = 0x7e8a76;
/** The skid's newer paint (the thugs' repaint). */
const SKID_PAINT = 0x3a463e;
const LAGGING = 0x8b8676;
const LAGGING_DIRTY = 0x5e5a4e;
const CABLE = 0x1a1c1f;
const CABLE_NEW = 0xc0581c;
const TAPE = 0x22262a;
const GLASS_SHARD = 0x9aa8a0;

/** A diamond hazard placard flat on a face that looks along +z (or -x when `onX`). */
function placard(
  p: Pieces,
  x: number,
  y: number,
  z: number,
  size: number,
  onX = false,
  color = HAZARD,
): void {
  // The yellow diamond with a dark rim, a black band across it.
  if (onX) {
    p.box(x, y - size * 0.7, z, 0.006, size, size, BLACK, 0, 0, Math.PI / 4);
    p.box(
      x - 0.002,
      y - size * 0.62,
      z,
      0.008,
      size * 0.86,
      size * 0.86,
      color,
      0,
      0,
      Math.PI / 4,
    );
    p.box(x - 0.004, y - 0.02, z, 0.008, 0.035, size * 0.5, BLACK);
  } else {
    p.box(x, y - size * 0.7, z, size, size, 0.006, BLACK, 0, Math.PI / 4);
    p.box(
      x,
      y - size * 0.62,
      z + 0.002,
      size * 0.86,
      size * 0.86,
      0.008,
      color,
      0,
      Math.PI / 4,
    );
    p.box(x, y - 0.02, z + 0.004, size * 0.5, 0.035, 0.008, BLACK);
  }
}

/** A sealed canister standing at (x, bottom, z): caps, a green core, a cage. */
function canister(p: Pieces, x: number, bottom: number, z: number): void {
  const { h, d } = CANISTER;

  p.post(x, bottom, z, 0.045, d, STEEL);
  p.post(x, bottom + h - 0.045, z, 0.045, d, STEEL);
  p.post(x, bottom + h, z, 0.025, 0.06, STEEL_BARE);
  p.cableUp(x, bottom + 0.045, z, h - 0.09, d * 0.72, VENOM);
  // Four cage bars and a band round the middle.
  for (const [dx, dz] of [
    [0.06, 0],
    [-0.06, 0],
    [0, 0.06],
    [0, -0.06],
  ] as const) {
    p.box(x + dx, bottom + 0.04, z + dz, 0.014, h - 0.08, 0.014, CAGE);
  }
  p.post(x, bottom + h * 0.5 - 0.015, z, 0.03, d * 0.84, CAGE);
}

/**
 * A thin plate lying on a cylinder's side (radius `r`, centre cx, cz) at
 * angle `a` (0 faces +z), `bottom` up, w wide and h high: a rust patch, a
 * flake of paint, a label. `lift` tilts its top edge out (a flake peeling).
 */
function onDrum(
  p: Pieces,
  cx: number,
  cz: number,
  r: number,
  a: number,
  bottom: number,
  w: number,
  h: number,
  color: number,
  lift = 0,
  out = 0.004,
): void {
  const x = cx + Math.sin(a) * (r + out);
  const z = cz + Math.cos(a) * (r + out);

  p.box(x, bottom, z, w, h, 0.006, color, a, 0, -lift);
}

/** A pipe joint: two flanges with a gasket between, `rust` where it has wept. */
function flange(
  p: Pieces,
  x: number,
  y: number,
  z: number,
  axis: "x" | "y",
  d: number,
  corroded: boolean,
): void {
  const ry = 0;
  const rz = axis === "x" ? 0 : Math.PI / 2;

  for (const off of [-0.018, 0.018]) {
    p.bar(
      axis === "x" ? x + off : x,
      axis === "y" ? y + off : y,
      z,
      0.022,
      d * 1.9,
      corroded ? RUST : STEEL,
      ry,
      rz,
    );
  }

  p.bar(x, y, z, 0.01, d * 1.7, BLACK, ry, rz);

  if (corroded) {
    // Crusted bloom round the bolts, a weep of rust down from it.
    p.chunk(x + 0.02, y - d * 0.9, z + d * 0.6, 0.045, BLOOM);
    p.chunk(x - 0.03, y + d * 0.7, z + d * 0.5, 0.035, RUST_LIGHT);
    p.box(x, y - d - 0.2, z + d * 0.95, 0.025, 0.2, 0.004, RUST_DEEP);
  }
}

/** A cable from a to b sagging by `sag` in the middle, in short lengths. */
function droop(
  p: Pieces,
  a: [number, number, number],
  b: [number, number, number],
  sag: number,
  d: number,
  color: number,
  steps = 8,
): void {
  const at = (t: number): [number, number, number] => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t),
    a[2] + (b[2] - a[2]) * t,
  ];

  for (let i = 0; i < steps; i++) {
    const [x0, y0, z0] = at(i / steps);
    const [x1, y1, z1] = at((i + 1) / steps);
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dz = z1 - z0;
    const length = Math.hypot(dx, dy, dz);

    p.cable(
      (x0 + x1) / 2,
      (y0 + y1) / 2,
      (z0 + z1) / 2,
      length + 0.01,
      d,
      color,
      Math.atan2(-dz, dx),
      Math.asin(dy / length),
    );
  }
}

/** A loose cable end hanging from `top` down `length`, its frayed tip. */
function hangingEnd(
  p: Pieces,
  x: number,
  top: number,
  z: number,
  length: number,
  lean: number,
): void {
  p.cable(
    x + Math.sin(lean) * length * 0.5,
    top - length / 2,
    z,
    length,
    0.022,
    CABLE,
    0,
    Math.PI / 2 - lean,
  );

  const tipX = x + Math.sin(lean) * length;
  const tipY = top - length;

  for (const [dx, dy] of [
    [0.01, -0.02],
    [-0.012, -0.025],
    [0.004, -0.03],
  ] as const) {
    p.box(tipX + dx, tipY + dy, z, 0.004, 0.035, 0.004, 0x8a5a2a, 0, dx * 20);
  }
}

export function furnishVenomStore(map: MapBuilder, F: number): void {
  void F;

  const p = new Pieces();
  const random = rng(8817);
  const r = VENOM_RACK;
  const zf = r.z0 + r.depth;
  const zb = r.z0 + 0.03;
  const xs = [r.x0 + 0.03, (r.x0 + r.x1) / 2, r.x1 - 0.03];

  // ---- The containment rack: angle uprights on foot plates, three grated
  // decks with a lip, an X brace across the back, the paint worn through and
  // the feet rusted.
  for (const x of xs) {
    for (const z of [zf - 0.03, zb]) {
      p.box(x, 0, z, 0.1, 0.01, 0.1, RUST_DEEP);
      p.box(x, 0.01, z, 0.05, r.top - 0.01, 0.05, FRAME);
      p.box(x, 0.01, z, 0.055, 0.16, 0.055, RUST);
      p.box(x, 0.17, z, 0.054, 0.05, 0.054, FRAME_WORN);
    }
  }

  for (const top of r.decks) {
    p.box(
      (r.x0 + r.x1) / 2,
      top - 0.03,
      r.z0 + r.depth / 2,
      r.x1 - r.x0,
      0.03,
      r.depth - 0.02,
      GRATING,
    );
    // A lip along the front, so nothing rolls off (rust along its edge).
    p.box((r.x0 + r.x1) / 2, top, zf - 0.02, r.x1 - r.x0, 0.04, 0.02, FRAME);
    p.box(r.x0 + 0.5, top, zf - 0.008, 0.3, 0.02, 0.006, RUST);
  }

  p.box(
    (r.x0 + r.x1) / 2,
    r.top - 0.04,
    r.z0 + r.depth / 2,
    r.x1 - r.x0 + 0.02,
    0.04,
    r.depth,
    FRAME,
  );

  for (const [a, b] of [
    [r.x0 + 0.05, r.x1 - 0.05],
    [r.x1 - 0.05, r.x0 + 0.05],
  ] as const) {
    const len = Math.hypot(b - a, r.top - 0.3);

    p.box(
      (a + b) / 2,
      (r.top + 0.3) / 2 - 0.01,
      zb,
      len,
      0.02,
      0.012,
      FRAME,
      0,
      Math.atan2(r.top - 0.3, b - a),
    );
  }

  // The canisters, and a larger keg at the bottom deck's end.
  for (const c of VENOM_CANISTERS) {
    canister(p, c.x, c.y, c.z);
  }

  p.post(VENOM_KEG.x, r.decks[0], VENOM_KEG.z, 0.5, 0.36, TANK_PAINT);
  p.post(VENOM_KEG.x, r.decks[0] + 0.5, VENOM_KEG.z, 0.03, 0.3, STEEL);
  p.post(VENOM_KEG.x, r.decks[0] + 0.2, VENOM_KEG.z, 0.06, 0.365, HAZARD_FADED);
  p.post(
    VENOM_KEG.x + 0.06,
    r.decks[0] + 0.53,
    VENOM_KEG.z - 0.06,
    0.04,
    0.05,
    STEEL_BARE,
  );

  // On the top deck: two protective equipment cases (olive hard plastic,
  // latched) and a coil of hose.
  p.box(r.x0 + 0.4, r.decks[2], -6.93, 0.5, 0.22, 0.34, CASE_OLIVE, 0.04);
  p.box(r.x0 + 0.4, r.decks[2] + 0.22, -6.93, 0.18, 0.025, 0.04, BLACK, 0.04);
  p.box(
    r.x0 + 0.42,
    r.decks[2] + 0.22,
    -6.93,
    0.46,
    0.12,
    0.3,
    CASE_OLIVE,
    -0.06,
  );
  p.post(r.x0 + 1.2, r.decks[2], -6.93, 0.1, 0.36, BLACK);
  p.post(r.x0 + 1.2, r.decks[2] + 0.1, -6.93, 0.002, 0.2, 0x0a0b0c);

  // The rack's placard (faded) and its identification plate, half peeled
  // away: its free corner curls off the frame.
  placard(p, r.x1 + 0.03, 1.25, zf - 0.25, 0.2, true, HAZARD_FADED);
  p.box(r.x0 + 0.5, r.top - 0.2, zf + 0.004, 0.24, 0.09, 0.006, LABEL_FADED);
  p.box(r.x0 + 0.5, r.top - 0.18, zf + 0.008, 0.22, 0.02, 0.006, VENOM_DEEP);
  p.box(
    r.x0 + 0.7,
    r.top - 0.21,
    zf + 0.03,
    0.16,
    0.09,
    0.004,
    LABEL_FADED,
    -0.5,
    0.25,
  );

  // ---- The old drum by the rack's west end: dented, rusted through at the
  // chime, its placard bleached.
  drum(p, OLD_DRUM.x, OLD_DRUM.z, 0x3a4a3c, true);
  placard(p, OLD_DRUM.x, 0.72, OLD_DRUM.z + 0.31, 0.16, false, HAZARD_FADED);
  onDrum(p, OLD_DRUM.x, OLD_DRUM.z, 0.3, 0.4, 0.02, 0.22, 0.16, RUST);
  onDrum(p, OLD_DRUM.x, OLD_DRUM.z, 0.3, -0.7, 0.55, 0.14, 0.2, RUST_DEEP);
  onDrum(p, OLD_DRUM.x, OLD_DRUM.z, 0.3, -0.2, 0.3, 0.06, 0.12, RUST_LIGHT);

  // ---- The processing tank: a tall vessel on a ring base, a domed head with
  // a hatch and a vent, welded seams, a manway, the paint chalked and lifting,
  // rust patches and streaks running down from the seams.
  const T = VENOM_TANK;
  const tr = T.d / 2;

  p.post(T.x, 0, T.z, 0.1, T.d + 0.06, RUST_DEEP);
  p.post(T.x, 0.1, T.z, T.h - 0.1, T.d, TANK_PAINT);
  // Welded seams round it, and its head: a shoulder, a dome, a hatch.
  for (const y of [0.55, 1.2]) {
    p.post(T.x, y, T.z, 0.025, T.d + 0.012, FRAME);
  }
  p.post(T.x, T.h, T.z, 0.05, T.d - 0.04, STEEL);
  p.post(T.x, T.h + 0.05, T.z, 0.04, T.d - 0.24, STEEL);
  p.post(T.x - 0.14, T.h + 0.09, T.z + 0.06, 0.06, 0.22, RUST);
  p.post(T.x - 0.14, T.h + 0.15, T.z + 0.06, 0.02, 0.26, STEEL_BARE);
  p.post(T.x + 0.2, T.h + 0.09, T.z - 0.05, 0.12, 0.05, STEEL);
  // The manway on its front: a round cover, its ring of bolts, a hinge.
  p.bar(T.x - 0.1, 0.85, T.z + tr + 0.025, 0.05, 0.36, STEEL, Math.PI / 2);
  p.bar(T.x - 0.1, 0.85, T.z + tr + 0.05, 0.012, 0.3, TANK_CHALK, Math.PI / 2);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;

    p.box(
      T.x - 0.1 + Math.cos(a) * 0.165,
      0.85 + Math.sin(a) * 0.165 - 0.012,
      T.z + tr + 0.055,
      0.024,
      0.024,
      0.02,
      k % 3 === 0 ? RUST_LIGHT : STEEL_BARE,
    );
  }
  p.box(T.x + 0.1, 0.78, T.z + tr + 0.035, 0.05, 0.14, 0.04, RUST);
  // A hazard band, faded, broken where the paint has gone.
  p.post(T.x, 1.42, T.z, 0.08, T.d + 0.01, HAZARD_FADED);
  p.post(T.x, 1.46, T.z, 0.02, T.d + 0.016, BLACK);
  onDrum(p, T.x, T.z, tr, 0.55, 1.41, 0.2, 0.1, TANK_PAINT, 0, 0.012);
  // Rust patches, and paint lifting in flakes over them.
  for (const [a, y, w, h, c] of [
    [-0.35, 0.12, 0.34, 0.28, RUST],
    [0.9, 0.1, 0.22, 0.4, RUST_DEEP],
    [0.25, 1.25, 0.2, 0.14, RUST],
    [-0.9, 0.95, 0.26, 0.22, RUST_DEEP],
    [-0.15, 1.6, 0.3, 0.12, RUST],
  ] as const) {
    onDrum(p, T.x, T.z, tr, a, y, w, h, c);
  }
  for (const [a, y, lift] of [
    [-0.3, 0.42, 0.35],
    [0.95, 0.52, 0.5],
    [-0.85, 1.18, 0.4],
  ] as const) {
    onDrum(p, T.x, T.z, tr, a, y, 0.09, 0.07, TANK_CHALK, lift, 0.012);
  }
  // Rust streaks from the seams and the manway's bolts.
  for (let k = 0; k < 7; k++) {
    const a = -1.1 + k * 0.36 + random() * 0.1;
    const top = k % 2 ? 1.2 : 0.82;
    const h = 0.25 + random() * 0.35;

    onDrum(p, T.x, T.z, tr, a, top - h, 0.02, h, RUST_DEEP, 0, 0.005);
  }
  // Its faded placard and identification plate.
  placard(p, T.x + 0.24, 1.32, T.z + tr - 0.08, 0.18, false, HAZARD_FADED);
  onDrum(p, T.x, T.z, tr, 0.48, 1.0, 0.2, 0.1, LABEL_FADED, 0, 0.01);
  onDrum(p, T.x, T.z, tr, 0.48, 1.06, 0.18, 0.02, VENOM_DEEP, 0, 0.014);

  // ---- The riser: from the tank's head up to the conduit on the wall (y
  // 2.85, z -7.0), a gate valve and a gauge; a branch along the wall to a
  // manifold with a second gauge over the rack.
  const riserX = T.x + 0.2;
  const riserZ = T.z - 0.05;

  p.post(riserX, T.h + 0.21, riserZ, 2.72 - T.h - 0.21, 0.07, STEEL);
  p.post(riserX, T.h + 0.17, riserZ, 0.05, 0.1, RUST);
  p.alongZ(riserX, 2.76, riserZ + 0.04, -6.98, 0.07, STEEL);
  p.post(riserX, 2.68, riserZ, 0.12, 0.09, RUST);
  // The valve: a body, a spindle and a hand wheel (two bars across a hub).
  p.post(riserX, 2.25, riserZ, 0.14, 0.11, FRAME);
  p.box(riserX, 2.32, riserZ + 0.05, 0.03, 0.03, 0.1, STEEL_BARE);
  p.bar(riserX, 2.32, riserZ + 0.11, 0.2, 0.018, 0x5a2a22, 0, 0, Math.PI / 4);
  p.bar(riserX, 2.32, riserZ + 0.11, 0.2, 0.018, 0x5a2a22, 0, 0, -Math.PI / 4);
  // A gauge on the tank's shoulder, facing the room.
  gauge(p, T.x + 0.3, 1.66, T.z + 0.36, true);

  p.alongX(r.x1 - 0.1, riserX, 2.1, -7.05, 0.05, STEEL);
  p.post(riserX, 2.06, -7.05, 0.08, 0.07, RUST);
  p.alongZ(riserX, 2.1, -7.05, riserZ, 0.05, STEEL);

  for (const x of [r.x1 + 0.15, riserX - 0.3]) {
    p.box(x, 2.04, -7.13, 0.04, 0.12, 0.06, RUST_DEEP);
  }

  p.box(r.x1 - 0.2, 2.02, -7.06, 0.2, 0.16, 0.1, FRAME);
  gauge(p, r.x1 - 0.2, 2.1, -7.0, true);
  placard(p, r.x1 + 0.5, 2.45, -7.16, 0.18, false, HAZARD_FADED);

  // ---- The skid: a welded frame of channel, its feet rusted but the rest
  // in the thugs' newer paint; a plinth under each vessel.
  const S = VENOM_SKID;
  const sx = (S.x0 + S.x1) / 2;

  for (const z of [S.z0 + 0.05, S.z1 - 0.05]) {
    p.box(sx, 0, z, S.x1 - S.x0, 0.1, 0.08, SKID_PAINT);
    p.box(sx, 1.85, z, S.x1 - S.x0, 0.06, 0.06, SKID_PAINT);
  }
  for (const x of [S.x0 + 0.04, S.x1 - 0.04]) {
    for (const z of [S.z0 + 0.05, S.z1 - 0.05]) {
      p.box(x, 0, z, 0.06, 1.91, 0.06, SKID_PAINT);
      p.box(x, 0, z, 0.1, 0.06, 0.1, RUST_DEEP);
    }
    p.box(x, 1.85, (S.z0 + S.z1) / 2, 0.06, 0.06, S.z1 - S.z0, SKID_PAINT);
  }
  // A brace across the back, and one patched with a fresh weld (bright).
  {
    const len = Math.hypot(S.x1 - S.x0 - 0.1, 1.6);

    p.box(
      sx,
      0.95,
      S.z0 + 0.03,
      len,
      0.04,
      0.02,
      SKID_PAINT,
      0,
      Math.atan2(1.6, S.x1 - S.x0 - 0.1),
    );
    p.box(sx + 0.05, 1.0, S.z0 + 0.045, 0.06, 0.05, 0.02, 0x8a8a84);
  }

  for (const v of VENOM_VESSELS) {
    // The plinth and the vessel's foot ring and head (the glass between
    // them is VenomVessels'), its cap with flange bolts.
    p.box(v.x, 0.1, v.z, 0.58, v.base - 0.12, 0.58, FRAME);
    p.post(v.x, v.base - 0.02, v.z, 0.06, v.r * 2 + 0.08, STEEL);
    p.post(v.x, v.base + v.height - 0.02, v.z, 0.07, v.r * 2 + 0.08, STEEL);
    p.post(v.x, v.base + v.height + 0.05, v.z, 0.03, v.r * 2 - 0.06, FRAME);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + 0.3;

      for (const y of [v.base + 0.04, v.base + v.height + 0.05]) {
        p.box(
          v.x + Math.cos(a) * (v.r + 0.02),
          y,
          v.z + Math.sin(a) * (v.r + 0.02),
          0.03,
          0.025,
          0.03,
          k === 2 ? RUST : STEEL_BARE,
        );
      }
      // Tie rods holding the head down, outside the glass.
      if (k % 2 === 0) {
        p.box(
          v.x + Math.cos(a) * (v.r + 0.035),
          v.base + 0.04,
          v.z + Math.sin(a) * (v.r + 0.035),
          0.014,
          v.height + 0.01,
          0.014,
          STEEL,
        );
      }
    }
    // A label strapped to the plinth: the compound, the batch, chalked over.
    p.box(v.x, 0.16, v.z + 0.292, 0.3, 0.09, 0.006, LABEL_FADED);
    p.box(v.x, 0.21, v.z + 0.296, 0.28, 0.018, 0.006, VENOM_DEEP);
  }

  // The second vessel's vent on its cap (it weeps vapour now and then).
  {
    const v = VENOM_VESSELS[1];

    p.post(v.x + 0.06, v.base + v.height + 0.08, v.z + 0.06, 0.12, 0.03, STEEL);
    p.post(v.x + 0.06, v.base + v.height + 0.2, v.z + 0.06, 0.03, 0.05, RUST);
  }

  // ---- The piping: a low line from the tank into the first vessel's foot
  // (a corroded flange, the sight glass), a return from its head up over to
  // the tank's head (lagged, the lagging torn and hanging), and a U from the
  // second vessel's head into the first's (its sight glass too).
  const v1 = VENOM_VESSELS[0];
  const v2 = VENOM_VESSELS[1];
  const lowY = VENOM_SIGHT_GLASSES[0].y;

  p.alongX(T.x + tr - 0.02, v1.x - v1.r - 0.03, lowY, v1.z, 0.06, STEEL);
  flange(p, T.x + tr + 0.04, lowY, v1.z, "x", 0.035, true);
  flange(p, v1.x - v1.r - 0.06, lowY, v1.z, "x", 0.035, false);
  // A ball valve on it, its lever (left half open).
  p.box(32.32 - 0.07, lowY - 0.05, v1.z, 0.07, 0.1, 0.08, FRAME);
  p.box(
    32.32 - 0.07,
    lowY + 0.05,
    v1.z + 0.06,
    0.03,
    0.02,
    0.16,
    0xa04a1a,
    0.6,
  );

  const highY = 1.98;
  const retX = v1.x - 0.08;

  p.post(
    retX,
    v1.base + v1.height + 0.07,
    v1.z,
    highY - v1.base - v1.height - 0.07,
    0.06,
    STEEL,
  );
  p.alongX(T.x + 0.05, retX, highY, v1.z + 0.04, 0.06, STEEL);
  p.post(T.x + 0.05, T.h + 0.09, v1.z + 0.04, highY - T.h - 0.09, 0.06, STEEL);
  flange(p, T.x + 0.05, T.h + 0.16, v1.z + 0.04, "y", 0.035, true);
  // Lagging on the return: wrapped, dirty, with a torn gap showing the bare
  // pipe and a flap hanging off it.
  {
    const z = v1.z + 0.04;
    const runs: Array<[number, number, number]> = [
      [T.x + 0.12, 31.98, LAGGING_DIRTY],
      [32.2, retX - 0.05, LAGGING],
    ];

    for (const [a, b, c] of runs) {
      p.cable((a + b) / 2, highY, z, b - a, 0.11, c);
      // The straps round it.
      for (let x = a + 0.08; x < b; x += 0.2) {
        p.bar(x, highY, z, 0.012, 0.115, STEEL_BARE);
      }
    }

    // The flap: a strip of lagging hanging from the tear, and frayed ends.
    p.box(
      32.05,
      highY - 0.32,
      z + 0.05,
      0.1,
      0.3,
      0.012,
      LAGGING_DIRTY,
      0.2,
      0.12,
      0.15,
    );
    p.chunk(31.99, highY - 0.05, z + 0.02, 0.04, LAGGING_DIRTY);
    p.chunk(32.19, highY - 0.04, z - 0.02, 0.035, LAGGING);
  }

  // The U from the second vessel's head into the first's, at y 1.74.
  {
    const y = VENOM_SIGHT_GLASSES[1].y;
    const capY = v1.base + v1.height + 0.07;

    for (const x of [v1.x + 0.08, v2.x - 0.06]) {
      p.post(x, capY, v1.z, y - capY, 0.05, STEEL);
    }
    p.alongX(v1.x + 0.08, v2.x - 0.06, y, v1.z, 0.05, STEEL);
    flange(p, v2.x - 0.15, y, v1.z, "x", 0.03, false);
  }

  // ---- The control panel on the wall: an old grey cabinet, its corners
  // rusted, paint flaking; knobs, a dead meter with a cracked face, the
  // lamps (VenomVessels lights the ones that work), a faded label. The thugs
  // have wired it back up: a fresh orange lead taped down to the skid.
  {
    const P = VENOM_PANEL;
    const front = P.z + P.depth;
    const h = P.y1 - P.y0;

    p.box(P.x, P.y0, P.z + P.depth / 2, P.w, h, P.depth, 0x3e4440);
    p.box(
      P.x,
      P.y0 + 0.03,
      front + 0.004,
      P.w - 0.05,
      h - 0.06,
      0.008,
      0x48504a,
    );
    p.box(P.x - P.w / 2 + 0.03, P.y0, front + 0.005, 0.06, 0.08, 0.008, RUST);
    p.box(
      P.x + P.w / 2 - 0.04,
      P.y1 - 0.09,
      front + 0.005,
      0.07,
      0.07,
      0.008,
      RUST_DEEP,
    );
    p.box(
      P.x + 0.05,
      P.y0 + 0.07,
      front + 0.02,
      0.06,
      0.05,
      0.004,
      0x5a625c,
      0,
      0.3,
      0.6,
    );
    // The meter, its face cracked across.
    p.box(P.x - 0.1, P.y1 - 0.2, front + 0.008, 0.13, 0.1, 0.012, BLACK);
    p.box(P.x - 0.1, P.y1 - 0.19, front + 0.016, 0.11, 0.08, 0.004, 0x9a9686);
    p.box(
      P.x - 0.1,
      P.y1 - 0.15,
      front + 0.02,
      0.12,
      0.004,
      0.003,
      BLACK,
      0,
      0.5,
    );
    // Knobs and a toggle.
    for (const dx of [-0.12, -0.04]) {
      p.bar(
        P.x + dx,
        P.y0 + 0.17,
        front + 0.025,
        0.035,
        0.04,
        BLACK,
        Math.PI / 2,
      );
    }
    p.box(
      P.x + 0.06,
      P.y0 + 0.15,
      front + 0.02,
      0.02,
      0.05,
      0.03,
      STEEL_BARE,
      0,
      0.3,
    );
    // Its lamp bezels (the lamps themselves are VenomVessels').
    for (const dx of [0.05, 0.1, 0.15]) {
      p.bar(
        P.x + dx,
        P.y1 - 0.12,
        front + 0.01,
        0.02,
        0.035,
        BLACK,
        Math.PI / 2,
      );
    }
    // The faded label, half gone.
    p.box(
      P.x + 0.06,
      P.y0 + 0.28,
      front + 0.009,
      0.14,
      0.04,
      0.004,
      LABEL_FADED,
    );
    // A conduit from its top up to the cable tray.
    p.post(P.x - 0.12, P.y1, P.z + 0.04, 2.2 - P.y1, 0.035, STEEL);
    // The new lead: out of its foot, down the wall, along the floor to the
    // skid, taped down twice.
    p.cableUp(P.x + 0.14, 0.02, front + 0.01, P.y0 - 0.02, 0.022, CABLE_NEW);
    droop(
      p,
      [P.x + 0.14, 0.015, front + 0.03],
      [S.x1 - 0.06, 0.015, S.z1 - 0.1],
      0,
      0.022,
      CABLE_NEW,
      3,
    );
    p.cableUp(S.x1 - 0.06, 0.015, S.z1 - 0.1, 0.5, 0.022, CABLE_NEW);
    for (const t of [0.35, 0.7]) {
      const x = P.x + 0.14 + (S.x1 - 0.06 - P.x - 0.14) * t;
      const z = front + 0.03 + (S.z1 - 0.1 - front - 0.03) * t;

      p.box(x, 0.001, z, 0.09, 0.03, 0.05, TAPE, 0.5);
    }
  }

  // ---- Old cables: hanging from the cable tray over the skid (a loop and
  // two loose ends), and from two of the hall's light fittings.
  droop(p, [31.85, 2.2, -6.82], [32.9, 2.2, -6.82], 0.45, 0.024, CABLE, 10);
  hangingEnd(p, 33.55, 2.2, -6.84, 0.62, 0.08);
  hangingEnd(p, 33.72, 2.2, -6.88, 0.38, -0.12);
  // From the extension's fitting (x 34, z -1.9) and the hall's second one.
  // (The fittings hang under the slab, which the sunk floor left where it
  // was: in the chamber's terms they are CHAMBER_FLOOR higher.)
  const fitting = 3.0 - CHAMBER_FLOOR;

  droop(p, [33.85, fitting, -2.6], [34.15, fitting + 0.02, -1.1], 0.75, 0.022, CABLE, 10);
  hangingEnd(p, 34.18, fitting + 0.02, -1.2, 0.55, 0.15);
  droop(p, [24.15, fitting, -5.05], [24.45, fitting + 0.02, -3.8], 0.55, 0.02, CABLE, 10);

  // ---- Discarded and broken things, kept to the edge: a crushed jerrycan,
  // an empty canister lying where it rolled, its cap, a gauge knocked off its
  // fitting, an offcut of pipe, and glass shards from an older vessel.
  p.box(31.05, 0, -5.98, 0.34, 0.14, 0.22, 0x3f4a34, 0.6, 0.12);
  p.box(31.0, 0.14, -5.99, 0.16, 0.035, 0.05, 0x2f3828, 0.6);
  p.cable(32.02, 0.07, -6.05, 0.3, 0.13, VENOM_DEEP, 2.4);
  p.post(32.2, 0, -5.92, 0.03, 0.12, STEEL);
  p.bar(33.95, 0.02, -6.35, 0.035, 0.11, FRAME, 0, Math.PI / 2);
  p.bar(33.95, 0.042, -6.35, 0.004, 0.09, 0x9a9686, 0, Math.PI / 2);
  p.bar(33.6, 0.025, -6.05, 0.42, 0.05, RUST, 0.7);

  for (let k = 0; k < 7; k++) {
    const x = 33.0 + random() * 0.5;
    const z = -6.15 + random() * 0.2;

    p.box(
      x,
      0.001,
      z,
      0.03 + random() * 0.06,
      0.004,
      0.02 + random() * 0.04,
      GLASS_SHARD,
      random() * Math.PI,
    );
  }

  // A painted hazard line on the floor in front of it all (worn, in dashes,
  // some gone).
  for (let x = r.x0 - 0.1; x < S.x1; x += 0.36) {
    if (random() < 0.2) continue;

    p.box(x + 0.12, 0.003, -6.08, 0.24, 0.004, 0.06, HAZARD_FADED);
  }

  map.createFitting("fittings-ruins-venom-store", 0, p.elements, [
    {
      minX: r.x0,
      maxX: r.x1,
      minZ: r.z0,
      maxZ: zf,
      top: r.top,
      exact: true,
    },
    {
      minX: T.x - tr - 0.03,
      maxX: T.x + tr + 0.03,
      minZ: T.z - tr - 0.03,
      maxZ: T.z + tr + 0.03,
      top: T.h + 0.21,
      exact: true,
    },
    {
      minX: S.x0,
      maxX: S.x1,
      minZ: S.z0,
      maxZ: S.z1,
      top: 1.91,
      exact: true,
    },
    {
      minX: OLD_DRUM.x - 0.31,
      maxX: OLD_DRUM.x + 0.31,
      minZ: OLD_DRUM.z - 0.31,
      maxZ: OLD_DRUM.z + 0.31,
      top: 0.93,
      exact: true,
    },
  ]);

  // ---- On the floor: grime round the bases, Venom stains where the joints
  // have wept (a few shallow patches, not standing water).
  const decal = (
    id: string,
    x: number,
    z: number,
    w: number,
    d: number,
    rotation: number,
    kind: "stain" | "dust",
    color: number,
    alpha: number,
  ): void =>
    map.addDecal({
      // (A furnished room's own floor marks: "decal-room-", like the
      // chamber's damp patches.)
      id: `decal-room-chamber-venom-${id}`,
      kind,
      x,
      z,
      y: 0,
      width: w,
      depth: d,
      rotation,
      color,
      alpha,
    });

  decal("grime-rack", 29.8, -6.7, 2.0, 1.0, 0.05, "dust", 0x151410, 0.4);
  decal("grime-tank", T.x, T.z + 0.15, 1.5, 1.3, 0.4, "dust", 0x151410, 0.45);
  decal("grime-skid", 32.96, -6.6, 2.1, 1.1, -0.06, "dust", 0x151410, 0.4);
  decal("stain-flange", 32.0, -6.35, 0.7, 0.45, 0.3, "stain", 0x0a2410, 0.5);
  decal("stain-skid", 33.15, -6.2, 0.9, 0.5, -0.4, "stain", 0x0c2a12, 0.42);
  decal("stain-drip", 31.7, -5.95, 0.4, 0.25, 1.1, "stain", 0x0a2410, 0.35);
}

/** A round pressure gauge facing +z at (x, y, z): case, pale face, needle. */
function gauge(p: Pieces, x: number, y: number, z: number, old = false): void {
  p.bar(x, y, z, 0.035, 0.12, old ? RUST_DEEP : FRAME, Math.PI / 2);
  p.bar(x, y, z + 0.019, 0.004, 0.095, old ? 0x8e8a78 : 0xb8b4a2, Math.PI / 2);
  p.box(x + 0.012, y - 0.004, z + 0.023, 0.04, 0.006, 0.003, BLACK, 0, 0.6);
  p.box(x, y - 0.075, z - 0.02, 0.025, 0.04, 0.025, STEEL_BARE);

  if (old) {
    // Its glass crazed, a crust round the rim.
    p.box(x - 0.01, y + 0.01, z + 0.024, 0.06, 0.003, 0.002, 0xd0d0c0, 0, -0.8);
    p.chunk(x + 0.05, y - 0.03, z + 0.01, 0.025, BLOOM);
  }
}
