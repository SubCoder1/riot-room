import { Pieces, rng } from "./FittingPieces";
import type { MapBuilder } from "./MapParts";

/**
 * The chemical work area on the Ruins chamber's column line, south of the
 * broken column: the left-hand side as you come down into the hall, between
 * the hall's walk and the experimentation wing (x 26.2 to 27.9, z 2.3 to 4.7,
 * in the chamber's own terms, its floor at 0). The plant's researchers
 * processed the compound here; it was left as it stood.
 *
 *   rack    a two-bay steel equipment rack backed onto the fallen slab,
 *           facing the way into the wing: reagent bottles, flasks, a test
 *           tube rack, a carboy in its cage, sealed canisters, a small
 *           pressure vessel feeding a header with valves and gauges over a
 *           row of collection flasks, supplies and coiled tubing;
 *   table   a steel worktable along the column line, facing the hall: a ring
 *           stand and flask over a burner, a test tube rack, bottles, a
 *           beaker, a scale, papers and a clipboard, tools, stains;
 *   tube    an intact glass containment tube on its own stand behind the
 *           table, half full of the toxin (VenomVessels draws the glass and
 *           the fluid), its hose looping to the rack's header.
 *
 * Nothing here can be searched or used: no part of it wears the access
 * markings' yellow (the warning paint is a faded ochre), and the mission
 * containers' places are all elsewhere. The hall's walk and the wing's open
 * floor are left clear; the way between them past the standing column stays
 * as it was.
 */

/** The equipment rack: its span, its front (toward -z) and back, deck tops. */
export const WORK_RACK = {
  x0: 26.22,
  x1: 27.88,
  /** The front, looking along -z. */
  z0: 4.14,
  /** The back, against the fallen slab. */
  z1: 4.7,
  decks: [0.16, 0.72, 1.28, 1.84],
  top: 2.05,
} as const;

/** The worktable: its span, its top's height (its front looks along -x). */
export const WORK_TABLE = {
  x0: 26.24,
  x1: 26.9,
  z0: 2.36,
  z1: 3.66,
  top: 0.92,
} as const;

/**
 * The intact containment tube: centre, inner radius, the height of the
 * glass's foot (on its plinth), the glass's height and how full it is.
 */
export const WORK_TUBE = {
  x: 27.2,
  z: 3.0,
  r: 0.19,
  // (On a tall plinth: the fluid's line stands well over the worktable in
  // front of it, so the tube reads half full from the hall.)
  base: 0.62,
  height: 1.32,
  fill: 0.5,
} as const;

/** The tube stand's square foot plate (half its side). */
const STAND = 0.28;
/**
 * Where the tube's hose is made fast: the header's end, brought out past the
 * rack's east upright and turned toward the tube (so the hose does not hang
 * across the rack's face).
 */
const COUPLING_X = 27.98;
const COUPLING_Z = 4.22;

/** The boxes the work area's solids fill (its collision). */
export const WORK_AREA_BOXES: ReadonlyArray<{
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  top: number;
}> = [
  {
    minX: WORK_RACK.x0,
    maxX: WORK_RACK.x1,
    minZ: WORK_RACK.z0,
    maxZ: WORK_RACK.z1,
    top: WORK_RACK.top,
  },
  {
    minX: WORK_TABLE.x0,
    maxX: WORK_TABLE.x1,
    minZ: WORK_TABLE.z0,
    maxZ: WORK_TABLE.z1,
    top: WORK_TABLE.top,
  },
  {
    minX: WORK_TUBE.x - STAND,
    maxX: WORK_TUBE.x + STAND,
    minZ: WORK_TUBE.z - STAND,
    maxZ: WORK_TUBE.z + STAND,
    top: WORK_TUBE.base + WORK_TUBE.height + 0.22,
  },
];

const FRAME = 0x2c332f;
const FRAME_WORN = 0x4a4038;
const GRATING = 0x3a403c;
const STEEL = 0x4a5048;
const STEEL_DARK = 0x2c3130;
const STEEL_BARE = 0x7d837c;
const WORKTOP = 0x5e635d;
const RUST = 0x5e3420;
const RUST_DEEP = 0x40241a;
const BLACK = 0x15171a;
const RUBBER = 0x1c1e1d;
const HOSE = 0x232624;
const CABLE = 0x1a1c1f;
/** Faded warning paint (bright yellow is kept for what can be searched). */
const HAZARD = 0x6f6a4e;
const LABEL = 0x76796f;
const PAPER = 0x8f8c7e;
const PAPER_OLD = 0x7a7564;
const CARDBOARD = 0x4e4436;
const CARDBOARD_DARK = 0x3c342a;
/** Glass, as the props draw it (opaque): pale, green and amber. */
const GLASS = 0x7d8b84;
const GLASS_GREEN = 0x2f5040;
const GLASS_AMBER = 0x4a2e14;
/** The compound in them: the chamber's murky green, a brighter cut of it. */
const VENOM = 0x2d6a34;
const VENOM_BRIGHT = 0x3f8c46;
const VENOM_DEEP = 0x1d4a24;
const STAIN = 0x1c2a1e;

/** A round pressure gauge facing -z: case, pale face, needle, stem. */
function gauge(p: Pieces, x: number, y: number, z: number): void {
  p.bar(x, y, z, 0.035, 0.1, RUST_DEEP, Math.PI / 2);
  p.bar(x, y, z - 0.019, 0.004, 0.08, 0x8e8a78, Math.PI / 2);
  p.box(x + 0.01, y - 0.004, z - 0.023, 0.035, 0.005, 0.003, BLACK, 0, 0.7);
  p.box(x, y + 0.05, z + 0.01, 0.022, 0.05, 0.022, STEEL_BARE);
}

/** A round gauge facing -x on the tube's head. */
function gaugeWest(p: Pieces, x: number, y: number, z: number): void {
  p.bar(x, y, z, 0.035, 0.1, RUST_DEEP);
  p.bar(x - 0.019, y, z, 0.004, 0.08, 0x8e8a78);
  p.box(x - 0.023, y - 0.004, z + 0.01, 0.003, 0.005, 0.035, BLACK, 0, 0, 0.7);
}

/** A small valve facing -z: its body on the pipe, a stem and a hand wheel. */
function valve(p: Pieces, x: number, y: number, z: number): void {
  p.post(x, y - 0.03, z, 0.06, 0.05, FRAME);
  p.bar(x, y, z - 0.035, 0.05, 0.014, STEEL_BARE, Math.PI / 2);
  p.bar(x, y, z - 0.062, 0.012, 0.09, 0x2e3a30, Math.PI / 2);
  p.box(x, y - 0.04, z - 0.062, 0.01, 0.08, 0.01, 0x2e3a30);
  p.box(x, y - 0.005, z - 0.062, 0.08, 0.01, 0.01, 0x2e3a30);
}

/**
 * A storage bottle: its glass, the fluid standing in the lower part (or
 * none), a neck and a screwed cap.
 */
function bottle(
  p: Pieces,
  x: number,
  bottom: number,
  z: number,
  d: number,
  h: number,
  glass: number,
  fill: number,
  fluid = VENOM,
): void {
  const wet = h * fill;

  if (wet > 0.005) p.post(x, bottom, z, wet, d, fluid);
  p.post(x, bottom + wet, z, h - wet, d, glass);
  p.post(x, bottom + h, z, h * 0.16, d * 0.42, glass);
  p.post(x, bottom + h * 1.16, z, h * 0.1, d * 0.5, BLACK);
}

/** A conical flask: a wide foot narrowing to a neck, fluid in the foot. */
function flask(
  p: Pieces,
  x: number,
  bottom: number,
  z: number,
  d: number,
  fill: boolean,
): void {
  p.post(x, bottom, z, d * 0.35, d, fill ? VENOM_BRIGHT : GLASS);
  p.post(x, bottom + d * 0.35, z, d * 0.3, d * 0.75, GLASS);
  p.post(x, bottom + d * 0.65, z, d * 0.3, d * 0.45, GLASS);
  p.post(x, bottom + d * 0.95, z, d * 0.35, d * 0.26, GLASS);
}

/** A round-bottomed flask (a ball of glass, more or less), with its neck. */
function roundFlask(
  p: Pieces,
  x: number,
  bottom: number,
  z: number,
  d: number,
  fluid: number,
): void {
  p.post(x, bottom, z, d * 0.22, d * 0.62, fluid);
  p.post(x, bottom + d * 0.22, z, d * 0.4, d, fluid);
  p.post(x, bottom + d * 0.62, z, d * 0.22, d * 0.66, GLASS);
  p.post(x, bottom + d * 0.84, z, d * 0.5, d * 0.24, GLASS);
}

/** A rack of test tubes along `axis`: a block with tubes stood in it. */
function testTubes(
  p: Pieces,
  x: number,
  bottom: number,
  z: number,
  alongX: boolean,
  random: () => number,
): void {
  const n = 6;
  const length = 0.24;

  p.box(
    x,
    bottom,
    z,
    alongX ? length : 0.07,
    0.05,
    alongX ? 0.07 : length,
    0x3a3e3a,
  );

  for (let k = 0; k < n; k++) {
    // (One place is empty: that tube is broken on the floor.)
    if (k === 4) continue;

    const at = -length / 2 + 0.02 + (k * (length - 0.04)) / (n - 1);
    const tx = alongX ? x + at : x;
    const tz = alongX ? z : z + at;
    const h = 0.13 + random() * 0.02;
    const level = random() * 0.6;

    p.post(tx, bottom + 0.01, tz, h * level, 0.016, VENOM_BRIGHT);
    p.post(tx, bottom + 0.01 + h * level, tz, h * (1 - level), 0.016, GLASS);
  }
}

/** A sealed sample canister: steel, a faded band, a cap. */
function canister(
  p: Pieces,
  x: number,
  bottom: number,
  z: number,
  d: number,
  h: number,
): void {
  p.post(x, bottom, z, h, d, STEEL);
  p.post(x, bottom + h * 0.55, z, h * 0.16, d + 0.006, HAZARD);
  p.post(x, bottom + h, z, 0.03, d * 0.45, 0x262b29);
  p.post(x, bottom + 0.01, z, 0.03, d + 0.004, RUST_DEEP);
}

/** A hose from a to b sagging by `sag` in the middle, in short lengths. */
function droop(
  p: Pieces,
  a: [number, number, number],
  b: [number, number, number],
  sag: number,
  d: number,
  color: number,
  steps = 10,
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

/** A cable lying along the floor through `points` (x, z), in straight runs. */
function floorRun(
  p: Pieces,
  points: ReadonlyArray<[number, number]>,
  d: number,
  color: number,
): void {
  for (let i = 1; i < points.length; i++) {
    const [x0, z0] = points[i - 1];
    const [x1, z1] = points[i];
    const length = Math.hypot(x1 - x0, z1 - z0);

    p.cable(
      (x0 + x1) / 2,
      d / 2,
      (z0 + z1) / 2,
      length + 0.02,
      d,
      color,
      Math.atan2(-(z1 - z0), x1 - x0),
    );
  }
}

/** The equipment rack and everything on it. */
function rack(p: Pieces, random: () => number): void {
  const r = WORK_RACK;
  const mid = (r.x0 + r.x1) / 2;
  const front = r.z0 + 0.03;
  const back = r.z1 - 0.03;
  const depth = r.z1 - r.z0;

  // Angle uprights on foot plates (the feet rusted), three of them.
  for (const x of [r.x0 + 0.03, mid, r.x1 - 0.03]) {
    for (const z of [front, back]) {
      p.box(x, 0, z, 0.1, 0.01, 0.1, RUST_DEEP);
      p.box(x, 0.01, z, 0.05, r.top - 0.01, 0.05, FRAME);
      p.box(x, 0.01, z, 0.055, 0.14, 0.055, RUST);
    }
  }

  // Grated decks with a front lip, the top one a plain shelf.
  for (const top of r.decks) {
    p.box(mid, top - 0.03, (r.z0 + r.z1) / 2, r.x1 - r.x0, 0.03, depth - 0.02, GRATING);
    p.box(mid, top, r.z0 + 0.012, r.x1 - r.x0, 0.035, 0.02, FRAME);
  }

  p.box(mid, r.top - 0.04, (r.z0 + r.z1) / 2, r.x1 - r.x0 + 0.02, 0.04, depth, FRAME);
  // An X brace across the back of each bay.
  for (const [a, b] of [
    [r.x0 + 0.06, mid - 0.04],
    [mid + 0.04, r.x1 - 0.06],
  ] as const) {
    const len = Math.hypot(b - a, r.top - 0.3);
    const tilt = Math.atan2(r.top - 0.3, b - a);

    p.box((a + b) / 2, (r.top + 0.3) / 2 - 0.01, back, len, 0.02, 0.012, FRAME, 0, tilt);
    p.box((a + b) / 2, (r.top + 0.3) / 2 - 0.01, back, len, 0.02, 0.012, FRAME, 0, -tilt);
  }
  // Paint worn through on the lips.
  p.box(r.x0 + 0.4, r.decks[1], r.z0 + 0.001, 0.26, 0.02, 0.004, FRAME_WORN);
  p.box(r.x1 - 0.35, r.decks[2], r.z0 + 0.001, 0.2, 0.02, 0.004, RUST);

  const D = r.decks;
  const zf = r.z0 + 0.16;
  const zb = r.z0 + 0.38;

  // ---- West bay (x 26.25 to 27.03).
  // Bottom: a carboy in its steel cage, half full; a sealed canister.
  {
    const cx = 26.52;
    const cz = (r.z0 + r.z1) / 2;

    p.post(cx, D[0], cz, 0.2, 0.3, VENOM);
    p.post(cx, D[0] + 0.2, cz, 0.16, 0.3, GLASS_GREEN);
    p.post(cx, D[0] + 0.36, cz, 0.05, 0.2, GLASS_GREEN);
    p.post(cx, D[0] + 0.41, cz, 0.06, 0.08, GLASS_GREEN);
    p.post(cx, D[0] + 0.47, cz, 0.03, 0.09, BLACK);

    for (const [dx, dz] of [
      [0.16, 0.16],
      [-0.16, 0.16],
      [0.16, -0.16],
      [-0.16, -0.16],
    ] as const) {
      p.box(cx + dx, D[0], cz + dz, 0.016, 0.38, 0.016, STEEL_DARK);
    }

    for (const y of [D[0] + 0.03, D[0] + 0.36]) {
      p.box(cx, y, cz - 0.16, 0.34, 0.014, 0.014, STEEL_DARK);
      p.box(cx, y, cz + 0.16, 0.34, 0.014, 0.014, STEEL_DARK);
      p.box(cx - 0.16, y, cz, 0.014, 0.014, 0.34, STEEL_DARK);
      p.box(cx + 0.16, y, cz, 0.014, 0.014, 0.34, STEEL_DARK);
    }

    canister(p, 26.86, D[0], zf + 0.02, 0.13, 0.32);
    canister(p, 26.86, D[0], zb + 0.06, 0.13, 0.32);
  }

  // Second deck: a row of reagent bottles (amber, green glass, clear with
  // the compound standing in them), two sealed canisters behind.
  [GLASS_AMBER, GLASS, GLASS_GREEN, GLASS, GLASS_AMBER, GLASS].forEach(
    (glass, k) => {
      const x = 26.34 + k * 0.12;
      const fill = glass === GLASS ? 0.3 + random() * 0.4 : 0.6;

      bottle(p, x, D[1], zf, 0.075, 0.17 + (k % 2) * 0.04, glass, fill, glass === GLASS ? VENOM : 0x1e1610);
    },
  );
  canister(p, 26.4, D[1], zb + 0.04, 0.12, 0.28);
  canister(p, 26.58, D[1], zb + 0.04, 0.12, 0.28);
  // One bottle on its side, rolled against the lip.
  p.bar(26.88, D[1] + 0.04, zb, 0.16, 0.075, GLASS_AMBER, 0.3);

  // Third deck: a test tube rack, two conical flasks, a round flask on a
  // cork ring.
  testTubes(p, 26.44, D[2], zf, true, random);
  flask(p, 26.7, D[2], zf - 0.01, 0.11, true);
  flask(p, 26.88, D[2], zf + 0.02, 0.09, false);
  p.post(26.55, D[2], zb + 0.03, 0.025, 0.12, 0x5e4a32);
  roundFlask(p, 26.55, D[2] + 0.02, zb + 0.03, 0.13, VENOM_BRIGHT);

  // Top: supplies in two dark boxes, a coil of tubing.
  p.box(26.45, D[3], (r.z0 + r.z1) / 2, 0.36, 0.17, 0.4, CARDBOARD, 0.05);
  p.box(26.45, D[3] + 0.17, (r.z0 + r.z1) / 2, 0.34, 0.006, 0.38, CARDBOARD_DARK, 0.05);
  p.box(26.46, D[3] + 0.08, r.z0 + 0.1, 0.16, 0.06, 0.004, LABEL, 0.05);
  p.post(26.82, D[3], (r.z0 + r.z1) / 2, 0.08, 0.3, HOSE);
  p.post(26.82, D[3] + 0.08, (r.z0 + r.z1) / 2, 0.002, 0.18, 0x0a0b0c);

  // ---- East bay (x 27.07 to 27.85).
  // Bottom: a small pressure vessel on its feet, a gauge, its outlet rising
  // through the deck to the header.
  const vx = 27.42;
  const vz = (r.z0 + r.z1) / 2;

  for (const [dx, dz] of [
    [0.12, 0.12],
    [-0.12, 0.12],
    [0.12, -0.12],
    [-0.12, -0.12],
  ] as const) {
    p.box(vx + dx, D[0], vz + dz, 0.03, 0.06, 0.03, FRAME);
  }

  p.post(vx, D[0] + 0.06, vz, 0.4, 0.34, 0x34423a);
  p.post(vx, D[0] + 0.46, vz, 0.05, 0.28, 0x34423a);
  p.post(vx, D[0] + 0.06, vz, 0.03, 0.345, RUST);
  p.post(vx, D[0] + 0.28, vz, 0.04, 0.345, HAZARD);
  gauge(p, vx - 0.1, D[0] + 0.32, vz - 0.19);
  p.box(vx + 0.08, D[0] + 0.15, vz - 0.172, 0.12, 0.08, 0.004, LABEL);

  // The header: along the bay's back, between the second and third decks,
  // fed from the vessel; three drops with valves over collection flasks, two
  // gauges, and a coupling at its east end for the tube's hose.
  const hy = D[1] + 0.34;
  const hz = r.z1 - 0.1;

  p.post(vx, D[0] + 0.51, vz, hy - D[0] - 0.51, 0.04, STEEL);
  p.bar(vx, hy, (vz + hz) / 2, Math.abs(hz - vz) + 0.04, 0.04, STEEL, Math.PI / 2);
  p.alongX(27.12, 27.84, hy, hz, 0.045, STEEL);
  p.bar(27.12, hy, hz, 0.03, 0.06, RUST_DEEP);

  for (const x of [27.2, 27.44, 27.68]) {
    // A drop forward and down, its valve, a spout over a flask.
    p.bar(x, hy, (hz + zf + 0.06) / 2, hz - zf - 0.06, 0.03, STEEL, Math.PI / 2);
    p.post(x, hy - 0.14, zf + 0.06, 0.14, 0.03, STEEL);
    valve(p, x, hy - 0.1, zf + 0.06);
    flask(p, x, D[1], zf + 0.06, 0.1, x !== 27.44);
  }

  gauge(p, 27.32, hy + 0.12, hz - 0.03);
  gauge(p, 27.56, hy + 0.12, hz - 0.03);
  p.post(27.32, hy, hz, 0.07, 0.02, STEEL);
  p.post(27.56, hy, hz, 0.07, 0.02, STEEL);
  // The header carried on out of the bay's east side, turned forward to the
  // coupling the hose is made fast to.
  p.alongX(27.84, COUPLING_X + 0.02, hy, hz, 0.045, STEEL);
  p.bar(COUPLING_X, hy, (hz + COUPLING_Z) / 2, hz - COUPLING_Z, 0.045, STEEL, Math.PI / 2);
  p.post(COUPLING_X, hy - 0.035, hz, 0.07, 0.06, RUST_DEEP);
  p.bar(COUPLING_X, hy, COUPLING_Z - 0.02, 0.05, 0.06, STEEL_BARE, Math.PI / 2);

  // Third deck: a tall glass storage bottle, a sealed canister, a closed
  // sample case (plain grey: it is not one of the mission's containers).
  bottle(p, 27.18, D[2], zb - 0.06, 0.12, 0.3, GLASS, 0.55);
  canister(p, 27.36, D[2], zf + 0.02, 0.11, 0.26);
  p.box(27.64, D[2], (r.z0 + r.z1) / 2, 0.3, 0.12, 0.24, 0x3b3f42, -0.08);
  p.box(27.64, D[2] + 0.12, (r.z0 + r.z1) / 2, 0.28, 0.01, 0.22, 0x33373a, -0.08);
  p.box(27.64, D[2] + 0.07, r.z0 + 0.15, 0.1, 0.025, 0.012, BLACK, -0.08);

  // Top: amber bottles, a box, a folded respirator mask on it.
  bottle(p, 27.15, D[3], zf, 0.08, 0.2, GLASS_AMBER, 0.7, 0x1e1610);
  bottle(p, 27.27, D[3], zf + 0.02, 0.08, 0.2, GLASS_AMBER, 0.5, 0x1e1610);
  p.box(27.6, D[3], (r.z0 + r.z1) / 2, 0.38, 0.14, 0.34, CARDBOARD, -0.04);
  p.box(27.6, D[3] + 0.14, r.z0 + 0.22, 0.14, 0.05, 0.1, RUBBER, 0.3);
  p.post(27.56, D[3] + 0.16, r.z0 + 0.2, 0.03, 0.06, 0x2e3330);
  p.post(27.66, D[3] + 0.16, r.z0 + 0.24, 0.03, 0.06, 0x2e3330);

  // Its placard (faded) and an identification plate on the west upright.
  p.box(r.x0 - 0.002, 1.5, front, 0.004, 0.14, 0.2, LABEL);
  p.box(r.x0 - 0.004, 1.6, front, 0.004, 0.02, 0.18, VENOM_DEEP);
  p.box(mid, r.top - 0.17, r.z0 - 0.003, 0.22, 0.1, 0.006, BLACK);
  p.box(mid, r.top - 0.16, r.z0 - 0.006, 0.18, 0.08, 0.006, HAZARD);
}

/** The worktable and what was left on it. */
function table(p: Pieces, random: () => number): void {
  const t = WORK_TABLE;
  const cx = (t.x0 + t.x1) / 2;
  const cz = (t.z0 + t.z1) / 2;
  const w = t.x1 - t.x0;
  const l = t.z1 - t.z0;

  // Legs, rails, a grated shelf low down, a steel top with a turned edge.
  for (const x of [t.x0 + 0.03, t.x1 - 0.03]) {
    for (const z of [t.z0 + 0.03, t.z1 - 0.03]) {
      p.box(x, 0, z, 0.05, t.top - 0.03, 0.05, FRAME);
      p.box(x, 0, z, 0.07, 0.02, 0.07, RUBBER);
    }
  }

  p.box(cx, 0.2, cz, w - 0.04, 0.025, l - 0.04, GRATING);
  p.box(cx, t.top - 0.1, t.z0 + 0.03, w - 0.04, 0.06, 0.03, FRAME);
  p.box(cx, t.top - 0.1, t.z1 - 0.03, w - 0.04, 0.06, 0.03, FRAME);
  p.box(t.x0 + 0.02, t.top - 0.1, cz, 0.03, 0.06, l - 0.04, FRAME);
  p.box(cx, t.top - 0.03, cz, w, 0.03, l, WORKTOP);
  p.box(t.x0 + 0.005, t.top - 0.06, cz, 0.012, 0.04, l, STEEL_DARK);

  // The top's wear: chemical stains eaten into it, a scorch by the burner.
  for (const [x, z, s] of [
    [26.48, 2.62, 0.16],
    [26.7, 3.2, 0.22],
    [26.4, 3.48, 0.12],
  ] as const) {
    p.box(x, t.top, z, s, 0.002, s * 0.7, STAIN, random() * 3);
  }

  p.box(26.46, t.top, 2.66, 0.12, 0.002, 0.12, 0x151412, 0.4);

  const top = t.top + 0.002;

  // A ring stand: its foot, rod, a clamp on an arm holding a round flask
  // over a small burner.
  p.box(26.52, top, 2.62, 0.16, 0.012, 0.11, STEEL_DARK);
  p.post(26.57, top, 2.62, 0.52, 0.012, STEEL_BARE);
  p.box(26.53, top + 0.3, 2.62, 0.09, 0.012, 0.012, STEEL_BARE);
  p.box(26.48, top + 0.28, 2.62, 0.018, 0.05, 0.05, STEEL_DARK);
  roundFlask(p, 26.46, top + 0.16, 2.62, 0.11, VENOM);
  p.post(26.46, top, 2.62, 0.08, 0.05, 0x3a3e3a);
  p.post(26.46, top + 0.08, 2.62, 0.015, 0.02, STEEL_BARE);

  // A test tube rack, a beaker with the compound dried in it, two bottles.
  testTubes(p, 26.62, top, 2.98, false, random);
  p.post(26.44, top, 3.18, 0.035, 0.08, VENOM_DEEP);
  p.post(26.44, top + 0.035, 3.18, 0.075, 0.08, GLASS);
  bottle(p, 26.8, top, 3.48, 0.07, 0.18, GLASS_AMBER, 0.6, 0x1e1610);
  bottle(p, 26.72, top, 3.56, 0.06, 0.14, GLASS, 0.35);
  // A glass stopper rolled off by the bottle.
  p.post(26.62, top, 3.42, 0.02, 0.03, GLASS);

  // A small scale, its pan.
  p.box(26.78, top, 2.66, 0.15, 0.05, 0.18, 0x3a3f3c);
  p.post(26.78, top + 0.05, 2.68, 0.006, 0.12, STEEL_BARE);
  p.box(26.71, top + 0.025, 2.66, 0.004, 0.02, 0.06, 0x101814);

  // Papers: two sheets, one curled at the corner, a clipboard by the edge.
  p.box(26.42, top, 3.42, 0.21, 0.002, 0.3, PAPER, 0.22);
  p.box(26.5, top + 0.002, 3.5, 0.21, 0.002, 0.3, PAPER_OLD, -0.15);
  p.box(26.55, top + 0.01, 3.62, 0.08, 0.002, 0.06, PAPER_OLD, -0.15, 0.35);
  p.box(26.36, top, 2.88, 0.23, 0.008, 0.32, 0x4a3a26, -0.08);
  p.box(26.36, top + 0.008, 2.88, 0.2, 0.002, 0.27, PAPER, -0.08);
  p.box(26.36, top + 0.01, 2.75, 0.06, 0.012, 0.03, STEEL_BARE, -0.08);

  // Tools: a spanner and a screwdriver, a pair of tongs.
  p.box(26.68, top, 3.32, 0.16, 0.008, 0.022, STEEL_BARE, 0.6);
  p.bar(26.82, top + 0.008, 3.08, 0.12, 0.008, STEEL_BARE, 1.3);
  p.bar(26.79, top + 0.012, 3.16, 0.07, 0.022, 0x2a3a2c, 1.3);
  p.box(26.54, top + 0.004, 3.3, 0.18, 0.006, 0.012, STEEL_DARK, -0.4);

  // On the shelf below: a crate of spare bottles, a carboy lying down.
  p.box(26.56, 0.225, 2.66, 0.3, 0.14, 0.4, CARDBOARD_DARK);

  for (let k = 0; k < 4; k++) {
    p.post(26.48 + (k % 2) * 0.15, 0.24, 2.56 + Math.floor(k / 2) * 0.2, 0.18, 0.07, k === 2 ? GLASS_AMBER : GLASS_GREEN);
  }

  p.bar(26.58, 0.37, 3.3, 0.36, 0.26, GLASS_GREEN, Math.PI / 2);
  p.bar(26.58, 0.37, 3.08, 0.08, 0.08, BLACK, Math.PI / 2);
}

/** The intact tube's stand, head and pipework (the glass is VenomVessels'). */
function tube(p: Pieces): void {
  const T = WORK_TUBE;
  const capY = T.base + T.height;

  // A foot plate bolted down, a plinth, a seat ring for the glass.
  p.box(T.x, 0, T.z, STAND * 2, 0.04, STAND * 2, STEEL_DARK);

  for (const [dx, dz] of [
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ] as const) {
    p.post(T.x + dx * (STAND - 0.05), 0.04, T.z + dz * (STAND - 0.05), 0.02, 0.035, STEEL_BARE);
  }

  p.post(T.x, 0.04, T.z, T.base - 0.08, T.r * 2 + 0.12, FRAME);
  p.post(T.x, T.base - 0.04, T.z, 0.04, T.r * 2 + 0.08, STEEL);
  p.post(T.x, 0.06, T.z, 0.03, T.r * 2 + 0.125, RUST);
  // Its plate, facing the hall, and a faded band of warning paint.
  p.box(T.x - T.r - 0.062, T.base - 0.3, T.z, 0.004, 0.08, 0.16, LABEL);
  p.box(T.x - T.r - 0.064, T.base - 0.24, T.z, 0.004, 0.015, 0.14, VENOM_DEEP);
  p.post(T.x, T.base - 0.12, T.z, 0.03, T.r * 2 + 0.122, HAZARD);

  // Three guard rods from the seat ring to the head, off the hall side so
  // the glass is seen clear from the table.
  for (const a of [Math.PI * 0.25, -Math.PI * 0.25, Math.PI]) {
    const gx = T.x + Math.cos(a) * (T.r + 0.035);
    const gz = T.z + Math.sin(a) * (T.r + 0.035);

    if (a === Math.PI) {
      // (The rod on the hall side is the one gone: snapped off at the seat.)
      p.post(gx, T.base, gz, 0.07, 0.022, STEEL);
      continue;
    }

    p.post(gx, T.base, gz, T.height, 0.022, STEEL);
  }

  // The head: a ring over the glass, a domed cap, a flanged outlet.
  p.post(T.x, capY, T.z, 0.07, T.r * 2 + 0.08, STEEL);
  p.post(T.x, capY + 0.07, T.z, 0.05, T.r * 2 - 0.02, STEEL_DARK);
  p.post(T.x, capY + 0.12, T.z, 0.04, T.r, STEEL);
  p.post(T.x, capY + 0.16, T.z, 0.05, 0.06, STEEL_BARE);

  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;

    p.post(T.x + Math.cos(a) * (T.r + 0.025), capY + 0.07, T.z + Math.sin(a) * (T.r + 0.025), 0.02, 0.016, STEEL_BARE);
  }

  gaugeWest(p, T.x - T.r - 0.07, capY + 0.03, T.z + 0.08);
  p.box(T.x - T.r - 0.045, capY + 0.03, T.z + 0.08, 0.04, 0.02, 0.02, STEEL_BARE);

  // The hose: from the outlet's elbow to the rack's coupling.
  p.bar(T.x + 0.06, capY + 0.2, T.z, 0.14, 0.05, STEEL);
  droop(
    p,
    [T.x + 0.13, capY + 0.2, T.z],
    [COUPLING_X, WORK_RACK.decks[1] + 0.34, COUPLING_Z - 0.06],
    0.3,
    0.04,
    HOSE,
    12,
  );

  // A sensor cable from the plinth down and across to the cart by the
  // broken column.
  p.cableUp(T.x + T.r + 0.07, 0.04, T.z - 0.05, 0.14, 0.016, CABLE);
  floorRun(
    p,
    [
      [T.x + T.r + 0.07, T.z - 0.05],
      [T.x + 0.3, T.z - 0.45],
      [27.18, 2.2],
    ],
    0.016,
    CABLE,
  );
}

/** Things dropped round the area (a few, kept off the ways through). */
function litter(p: Pieces, random: () => number): void {
  // A broken test tube on the floor below the table's rack.
  for (let k = 0; k < 5; k++) {
    p.box(
      26.2 - random() * 0.15,
      0.001,
      2.95 + random() * 0.25,
      0.02 + random() * 0.03,
      0.003,
      0.01 + random() * 0.02,
      GLASS,
      random() * Math.PI,
    );
  }

  // A sealed canister left standing by the rack's west end, another lying.
  canister(p, 26.12 + 0.18, 0, 3.92, 0.14, 0.34);
  p.bar(26.98, 0.07, 3.94, 0.32, 0.14, STEEL, 0.9);
  p.post(27.11, 0, 3.82, 0.012, 0.05, 0x262b29);
}

export function furnishVenomWorkArea(map: MapBuilder): void {
  const p = new Pieces();
  const random = rng(4413);

  rack(p, random);
  table(p, random);
  tube(p);
  litter(p, random);

  map.createFitting(
    "fittings-ruins-venom-work",
    0,
    p.elements,
    WORK_AREA_BOXES.map((b) => ({ ...b, exact: true as const })),
  );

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
      // (A furnished room's own floor marks: "decal-room-".)
      id: `decal-room-chamber-work-${id}`,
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

  // Grime round the feet, the compound's drips under the tube's seat and the
  // table's edge, a worn patch where someone stood at the table.
  decal("grime-rack", 27.05, 4.4, 1.9, 0.8, 0.03, "dust", 0x151410, 0.4);
  decal("grime-table", 26.6, 3.0, 0.9, 1.5, 0.05, "dust", 0x151410, 0.35);
  decal("stain-tube", 27.12, 2.84, 0.55, 0.4, 0.6, "stain", 0x0a2410, 0.45);
  decal("stain-table", 26.18, 3.3, 0.35, 0.25, 1.2, "stain", 0x0c2a12, 0.35);
  decal("wear-table", 25.95, 3.0, 0.7, 1.1, 0.1, "dust", 0x0b0b0d, 0.28);
}
