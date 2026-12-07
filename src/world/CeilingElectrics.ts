import { Pieces } from "./FittingPieces";
import type { MapBuilder } from "./MapParts";
import { GUNMETAL, STEEL_BARE } from "./RoomKit";

/**
 * The exposed electrical work on the ceilings: surface conduit strapped under
 * the slabs, a junction box at every ceiling lamp, loose flex slung between
 * them, a cable tray here and there, runs down a wall into a switch box, and
 * in the damaged places broken conduit and dead wires hanging out. It was
 * never boxed in, and each room is laid its own way.
 *
 * Drawn only: nothing here has a collision box or stops a shot (it is thin and
 * overhead), and there are no lamps or materials of its own. Everything hangs
 * well over head height, except what runs down the face of a wall.
 *
 * Heights are above the room's own floor.
 */

type V = [number, number, number];

/** The colour of a junction box's body. */
export const JUNCTION_COLOR = 0x4a5058;
const LID = 0x373c43;
const GALVANISED = 0x666c74;
const RUSTED = 0x65503f;
const FLEX = 0x1c1e22;
const FLEX_RED = 0x521e1a;
const FLEX_GREY = 0x3e4147;
const COPPER = 0x9c5a2a;
const TRAY = 0x5d646d;
const TRAY_DARK = 0x474d55;

/** The bore of a rigid conduit, and how far apart its straps are. */
const BORE = 0.044;
const STRAP_EVERY = 1.35;
/** How far under the slab a conduit's axis runs. */
const UNDER = 0.038;

/** A length of round stock between two points. */
function length(p: Pieces, a: V, b: V, d: number, color: number): void {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const dz = b[2] - a[2];
  const long = Math.hypot(dx, dy, dz);

  if (long < 0.005) return;

  p.cable(
    (a[0] + b[0]) / 2,
    (a[1] + b[1]) / 2,
    (a[2] + b[2]) / 2,
    // A touch long, so neighbouring lengths meet at a bend.
    long + d * 0.6,
    d,
    color,
    -Math.atan2(dz, dx),
    Math.atan2(dy, Math.hypot(dx, dz)),
  );
}

/**
 * Rigid conduit through `points`: a sleeve at each bend, and on a level run
 * under the ceiling a strap every so often with its plate up to the slab.
 */
function conduit(
  p: Pieces,
  ceiling: number,
  points: readonly V[],
  color = GALVANISED,
): void {
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const long = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);

    length(p, a, b, BORE, color);

    if (i > 1) {
      const s = BORE * 1.45;

      p.box(a[0], a[1] - s / 2, a[2], s, s, s, GUNMETAL);
    }

    const level = Math.abs(b[1] - a[1]) < 0.01;
    const gap = ceiling - a[1];

    if (!level || gap > 0.08) continue;

    const straps = Math.floor(long / STRAP_EVERY);

    for (let k = 1; k <= straps; k++) {
      const t = k / (straps + 1);
      const x = a[0] + (b[0] - a[0]) * t;
      const z = a[2] + (b[2] - a[2]) * t;
      const across = Math.atan2(-(b[2] - a[2]), b[0] - a[0]);

      p.box(
        x,
        a[1] - BORE / 2 - 0.006,
        z,
        0.032,
        gap + BORE / 2 + 0.006,
        BORE + 0.03,
        GUNMETAL,
        across,
      );
    }
  }
}

/**
 * A junction box screwed to the ceiling. `open` leaves its lid hanging by one
 * screw and the tails of its wires out.
 */
function junction(
  p: Pieces,
  ceiling: number,
  x: number,
  z: number,
  open = false,
): void {
  const size = 0.18;
  const deep = 0.085;
  const bottom = ceiling - deep;

  p.box(x, bottom, z, size, deep, size, JUNCTION_COLOR);

  if (!open) {
    p.box(x, bottom - 0.012, z, size + 0.016, 0.012, size + 0.016, LID);

    for (const s of [-1, 1]) {
      p.box(x + s * 0.06, bottom - 0.019, z + s * 0.06, 0.022, 0.007, 0.022, STEEL_BARE);
    }

    return;
  }

  p.box(x + size / 2 + 0.02, bottom - 0.16, z, 0.012, size, size, LID, 0, 0.22);

  for (const [dx, dz, drop, color] of [
    [-0.04, 0.02, 0.17, FLEX_RED],
    [0.02, -0.04, 0.24, FLEX],
    [0.05, 0.04, 0.11, FLEX_GREY],
  ] as const) {
    const end: V = [x + dx * 1.9, bottom - drop, z + dz * 1.9];

    length(p, [x + dx, bottom + 0.01, z + dz], end, 0.013, color);
    length(p, end, [end[0] + dx * 0.3, end[1] - 0.035, end[2] + dz * 0.3], 0.008, COPPER);
  }
}

/**
 * A switch or fuse box on a wall: `facing` is the way its front looks, and
 * (x, z) is on the wall's face.
 */
function wallBox(
  p: Pieces,
  x: number,
  bottom: number,
  z: number,
  facing: "+x" | "-x" | "+z" | "-z",
): void {
  const out = facing[0] === "+" ? 1 : -1;
  const alongZ = facing[1] === "x";
  const put = (
    from: number,
    y: number,
    side: number,
    deep: number,
    high: number,
    wide: number,
    color: number,
  ): void => {
    if (alongZ) {
      p.box(x + out * from, y, z + side, deep, high, wide, color);
    } else {
      p.box(x + side, y, z + out * from, wide, high, deep, color);
    }
  };

  put(0.045, bottom, 0, 0.09, 0.34, 0.26, JUNCTION_COLOR);
  put(0.097, bottom + 0.02, 0, 0.014, 0.3, 0.22, LID);
  put(0.115, bottom + 0.12, 0.07, 0.025, 0.1, 0.03, STEEL_BARE);
  put(0.106, bottom + 0.24, -0.03, 0.006, 0.04, 0.1, STEEL_BARE);
}

/** A loose cable slung from `a` to `b`, hanging `sag` low in the middle. */
function flex(
  p: Pieces,
  a: V,
  b: V,
  sag: number,
  color = FLEX,
  d = 0.021,
): void {
  const long = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const steps = Math.min(12, Math.max(4, Math.ceil(long / 0.28)));
  let from = a;

  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const to: V = [
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t),
      a[2] + (b[2] - a[2]) * t,
    ];

    length(p, from, to, d, color);
    from = to;
  }
}

/**
 * A dead wire hanging from `top`, drifting `leanX`, `leanZ` as it falls and
 * curling at the end, with its bare copper showing.
 */
function dangle(
  p: Pieces,
  top: V,
  drop: number,
  leanX: number,
  leanZ: number,
  color = FLEX,
): void {
  const [x, y, z] = top;
  const a: V = [x + leanX * 0.55, y - drop * 0.45, z + leanZ * 0.55];
  const b: V = [x + leanX * 0.9, y - drop * 0.82, z + leanZ * 0.9];
  const c: V = [x + leanX * 1.25, y - drop, z + leanZ * 1.25];

  length(p, top, a, 0.02, color);
  length(p, a, b, 0.02, color);
  length(p, b, c, 0.02, color);

  for (const s of [-1, 1]) {
    length(p, c, [c[0] + s * 0.025, c[1] - 0.045, c[2] - s * 0.012], 0.007, COPPER);
  }
}

/**
 * A beam across a run: where along the run it is, how far either side of that
 * it reaches, and the height that passes under it.
 */
type Crossing = readonly [at: number, half: number, low: number];

/** The beams and trusses a run has to duck under. */
const PLAZA_BEAM: Crossing = [19.5, 0.2, 6.06];
const TRUSS_A: Crossing = [-5, 0.14, 6.16];
const TRUSS_B: Crossing = [4, 0.14, 6.16];
const TRUSS_C: Crossing = [10, 0.14, 6.16];
const TRUSS_D: Crossing = [15.8, 0.14, 6.16];
const WAREHOUSE_TRUSSES: Crossing[] = [
  [17, 0.14, 6.16],
  [20.8, 0.14, 6.16],
];

/**
 * A straight conduit under the slab from (x, z) to (x, z), along one axis,
 * dipping under each of `beams` (given in the order it meets them).
 */
function run(
  p: Pieces,
  ceiling: number,
  a: readonly [number, number],
  b: readonly [number, number],
  color = GALVANISED,
  beams: readonly Crossing[] = [],
): void {
  const y = ceiling - UNDER;
  const alongX = a[1] === b[1];
  const way = Math.sign(alongX ? b[0] - a[0] : b[1] - a[1]);
  const point = (u: number, up: number): V =>
    alongX ? [u, up, a[1]] : [a[0], up, u];
  const points: V[] = [[a[0], y, a[1]]];

  for (const [at, half, low] of beams) {
    points.push(
      point(at - way * (half + 0.12), y),
      point(at - way * (half + 0.03), low),
      point(at + way * (half + 0.03), low),
      point(at + way * (half + 0.12), y),
    );
  }

  points.push([b[0], y, b[1]]);
  conduit(p, ceiling, points, color);
}

/** How unevenly a festoon's spans hang. */
const SLACK = [1, 0.55, 1.35, 0.8, 1.15];

/**
 * A cable clipped up at each of `tacks`, hanging slack between. A tack is on
 * the slab unless it gives its own height (under a beam).
 */
function festoon(
  p: Pieces,
  ceiling: number,
  tacks: ReadonlyArray<readonly [x: number, z: number, y?: number]>,
  sag: number,
  color = FLEX,
): void {
  const points = tacks.map(([x, z, y]): V => [x, y ?? ceiling - 0.03, z]);

  points.forEach((point, i) => {
    const [x, y, z] = point;
    const high = tacks[i][2] === undefined ? ceiling - y + 0.014 : 0.028;

    p.box(x, y - 0.014, z, 0.05, high, 0.05, GUNMETAL);

    if (i === 0) return;

    flex(p, points[i - 1], point, sag * SLACK[(i - 1) % SLACK.length], color);
  });
}

/**
 * A ladder cable tray along x or z, hung from the ceiling on threaded rods,
 * with a few cables lying in it.
 */
function tray(
  p: Pieces,
  ceiling: number,
  axis: "x" | "z",
  from: number,
  to: number,
  y: number,
  at: number,
): void {
  const width = 0.3;
  const long = to - from;
  const point = (u: number, up: number, side: number): V =>
    axis === "x" ? [u, y + up, at + side] : [at + side, y + up, u];
  const slab = (
    u: number,
    bottom: number,
    side: number,
    run: number,
    high: number,
    across: number,
    color: number,
  ): void => {
    const [x, , z] = point(u, 0, side);

    if (axis === "x") {
      p.box(x, bottom, z, run, high, across, color);
    } else {
      p.box(x, bottom, z, across, high, run, color);
    }
  };

  for (const side of [-1, 1]) {
    slab((from + to) / 2, y - 0.02, side * (width / 2), long, 0.065, 0.014, TRAY);
  }

  for (let u = from + 0.12; u < to; u += 0.34) {
    slab(u, y - 0.012, 0, 0.035, 0.015, width, TRAY_DARK);
  }

  for (let u = from + 0.25; u < to; u += 1.5) {
    slab(u, y - 0.05, 0, 0.04, 0.032, width + 0.08, TRAY_DARK);

    for (const side of [-1, 1]) {
      const [x, , z] = point(u, 0, side * (width / 2 + 0.028));

      p.cableUp(x, y - 0.045, z, ceiling - y + 0.045, 0.012, STEEL_BARE);
    }
  }

  [FLEX, FLEX_RED, FLEX_GREY].forEach((color, i) => {
    const side = (i - 1) * 0.075;
    const mid = from + long * (0.35 + 0.15 * i);

    length(p, point(from, 0.016, side), point(mid, 0.016, side * 0.7), 0.024, color);
    length(p, point(mid, 0.016, side * 0.7), point(to, 0.016, side), 0.024, color);
  });
}

// ---------------------------------------------------------------- the rooms

/** The Junk Room: one run over the I-beams, between its two bare bulbs. */
function junkRoom(p: Pieces): void {
  const C = 3.8;
  const y = 3.762;

  junction(p, C, -10.9, -20.72);
  junction(p, C, -4.2, -20.12);
  junction(p, C, -7.7, -19.45);

  conduit(p, C, [
    [-10.9, y, -20.66],
    [-10.9, y, -19.45],
    [-4.2, y, -19.45],
    [-4.2, y, -20.06],
  ]);
  // On to the east wall and down it to the switch.
  conduit(p, C, [
    [-4.2, y, -19.45],
    [-1.34, y, -19.45],
    // (Past the doorway.)
    [-1.34, y, -18.5],
    [-1.34, 1.86, -18.5],
  ]);
  wallBox(p, -1.31, 1.55, -18.5, "-x");

  // A spur south that was never finished.
  conduit(p, C, [
    [-7.7, y, -19.38],
    [-7.7, y, -17.5],
  ], RUSTED);
  dangle(p, [-7.7, y, -17.5], 0.62, 0.1, 0.16);
  dangle(p, [-7.68, y, -17.52], 0.34, -0.08, 0.08, FLEX_RED);

  // West of the first bulb: a box left open.
  conduit(p, C, [
    [-10.98, y, -20.72],
    [-12.5, y, -20.72],
  ], RUSTED);
  junction(p, C, -12.58, -20.72, true);
  flex(p, [-12.58, 3.72, -20.8], [-12.9, 3.58, -22.9], 0.3);
  flex(p, [-12.9, 3.58, -22.9], [-12.95, 3.47, -23.15], -0.04);

  // Flex slung along under the main run, laid over the beams' tops.
  flex(p, [-10.36, 3.73, -19.38], [-7.78, 3.73, -19.4], 0.11);
  flex(p, [-7.62, 3.73, -19.52], [-6.13, 3.727, -19.52], 0.1, FLEX_GREY);
  length(p, [-6.13, 3.727, -19.52], [-5.87, 3.727, -19.52], 0.017, FLEX_GREY);
  flex(p, [-5.87, 3.727, -19.52], [-4.3, 3.73, -19.52], 0.12, FLEX_GREY);

  // A second pipe beside the main run, and a run along the north side.
  run(p, C, [-10.76, -19.3], [-2.1, -19.3]);
  junction(p, C, -2.02, -19.3);
  run(p, C, [-11.6, -22.2], [-1.5, -22.2], RUSTED);
  junction(p, C, -11.68, -22.2, true);
  junction(p, C, -5.2, -22.2);
  run(p, C, [-9.2, -22.2], [-9.2, -19.45]);
  run(p, C, [-3.4, -22.2], [-3.4, -19.3]);
  junction(p, C, -3.4, -22.2);

  // Cables clipped along both sides and across, tacked over each I-beam.
  festoon(p, C, [[-13.4, -17.6], [-10.5, -17.5], [-6.0, -17.65], [-2.8, -17.5], [-1.7, -17.6]], 0.2);
  festoon(p, C, [[-11.5, -23.1], [-10.5, -23.0], [-8.4, -23.1], [-6.0, -23.0], [-2.8, -23.15], [-2.0, -23.0]], 0.17, FLEX_GREY);
  festoon(p, C, [[-9.1, -22.1], [-7.0, -20.9], [-6.0, -20.7], [-4.3, -20.2]], 0.16, FLEX_RED);
  festoon(p, C, [[-12.4, -17.55], [-11.0, -19.4]], 0.24, FLEX_GREY);
  dangle(p, [-5.2, 3.72, -22.28], 0.7, 0.12, 0.14, FLEX_RED);
  dangle(p, [-1.7, 3.76, -17.6], 0.5, -0.1, -0.12);
}

/** The Power Room: a south run to go with the trays it already has. */
function powerRoom(p: Pieces): void {
  const C = 3.8;
  const y = 3.762;

  junction(p, C, 1.2, -18.25);
  junction(p, C, 5.8, -18.25);

  conduit(p, C, [
    [-0.96, y, -18.25],
    [8.16, y, -18.25],
    [8.16, 2.72, -18.25],
  ]);
  wallBox(p, 8.19, 2.4, -18.25, "-x");
  // Across to the ceiling tray.
  conduit(p, C, [
    [1.2, y, -18.31],
    [1.2, y, -22.1],
    [1.2, 3.4, -22.22],
  ]);
  flex(p, [5.8, 3.71, -18.34], [5.35, 3.38, -22.16], 0.14);
  flex(p, [1.29, 3.73, -18.22], [5.7, 3.73, -18.18], 0.2, FLEX_RED);
  dangle(p, [6.95, y, -18.27], 0.55, 0.12, -0.1);

  // A bank of three along the south, and a run along the north. (Everything
  // stays clear of the slab that comes down in the middle.)
  run(p, C, [-0.9, -18.1], [8.1, -18.1]);
  run(p, C, [-0.9, -17.95], [8.1, -17.95], RUSTED);
  run(p, C, [-0.9, -22.7], [8.1, -22.7]);
  junction(p, C, 0.2, -22.7);
  junction(p, C, 6.6, -22.7, true);
  run(p, C, [-0.35, -22.7], [-0.35, -18.25], RUSTED);
  run(p, C, [6.6, -22.6], [6.6, -18.25]);
  junction(p, C, 6.6, -20.4);
  festoon(p, C, [[6.7, -20.4], [7.7, -21.6], [7.6, -22.6]], 0.18);
  festoon(p, C, [[-0.3, -20.5], [0.7, -19.2], [1.1, -18.35]], 0.2, FLEX_GREY);
  festoon(p, C, [[4.9, -22.6], [5.0, -20.6], [4.9, -18.4]], 0.15, FLEX_RED);

  // Wires left hanging round the broken edge.
  dangle(p, [1.78, 3.76, -20.2], 0.8, -0.12, 0.1);
  dangle(p, [4.66, 3.76, -20.9], 0.6, 0.14, -0.08, FLEX_RED);
  dangle(p, [3.3, 3.76, -18.9], 0.45, 0.1, 0.12, FLEX_GREY);
}

/**
 * The Ruins' collapsed floor, high up: a run across to the three roof tubes,
 * ducking under the beams, with what the collapse tore away hanging from it.
 */
function ruinsPit(p: Pieces): void {
  const C = 6.5;
  const y = 6.462;
  const under = 6.02;
  const z = -19.2;
  const path: V[] = [[22.6, y, z]];

  for (const beam of [23.5, 26.5, 29.5]) {
    path.push(
      [beam - 0.27, y, z],
      [beam - 0.19, under, z],
      [beam + 0.19, under, z],
      [beam + 0.27, y, z],
    );
  }

  path.push([31.66, y, z], [31.66, 1.94, z]);
  conduit(p, C, path, RUSTED);
  wallBox(p, 31.69, 1.62, z, "-x");

  for (const x of [24.4, 27.5, 30.4]) {
    junction(p, C, x, z);
    flex(p, [x - 0.05, 6.4, z - 0.07], [x - 0.35, 6.45, -19.66], 0.13);
  }

  junction(p, C, 22.62, z, true);

  // The spur toward the doors, torn off: its end bent down and wires out.
  conduit(p, C, [
    [25.2, y, z],
    [25.2, y, -15.6],
    [25.28, 6.12, -15.1],
    [25.55, 5.55, -14.85],
  ], RUSTED);
  dangle(p, [25.55, 5.55, -14.85], 0.8, 0.14, 0.2);
  dangle(p, [25.52, 5.58, -14.88], 0.45, -0.12, 0.1, FLEX_RED);

  // A length ripped from its straps, hanging off one end by the east beam.
  length(p, [29.75, 6.44, -14.1], [30.35, 5.2, -13.35], BORE, GALVANISED);
  p.box(29.75, 6.41, -14.1, 0.07, 0.09, 0.07, GUNMETAL);
  flex(p, [30.35, 5.2, -13.35], [30.9, 6.46, -12.4], 0.55);
  dangle(p, [27.9, 6.47, -16.4], 0.95, 0.18, -0.12);

  // Runs down the bays between the beams.
  run(p, C, [24.4, -22.6], [24.4, -19.2]);
  run(p, C, [28.2, -23.3], [28.2, -12.2], RUSTED);
  run(p, C, [28.36, -23.3], [28.36, -14.6]);
  run(p, C, [31.1, -19.2], [31.1, -12.6]);
  junction(p, C, 28.2, -22.4);
  junction(p, C, 28.2, -12.12, true);
  junction(p, C, 31.1, -15.4);
  junction(p, C, 31.1, -12.52, true);
  festoon(p, C, [[22.8, -23.1], [22.9, -19.9], [22.7, -16.6], [22.9, -13.4]], 0.4);
  festoon(p, C, [[25.4, -23.2], [24.8, -20.4], [24.6, -17.4], [24.9, -14.4], [24.6, -11.4]], 0.32, FLEX_GREY);
  festoon(p, C, [[27.4, -22.8], [27.7, -19.8], [27.3, -16.8], [27.6, -13.8]], 0.42);
  festoon(p, C, [[30.3, -22.9], [31.2, -20.2], [30.4, -17.2], [31.3, -14.2]], 0.28, FLEX_RED);
  dangle(p, [28.2, 6.45, -12.2], 1.2, -0.14, 0.18);
  dangle(p, [31.12, 6.45, -12.55], 0.8, 0.1, 0.14, FLEX_RED);
  dangle(p, [22.9, 6.46, -13.4], 1.3, 0.16, 0.1, FLEX_GREY);
  dangle(p, [24.4, 6.45, -22.65], 0.7, -0.12, -0.1);
}

/** The Break Room: conduit off the bulb to the counter's wall. */
function breakRoom(p: Pieces): void {
  const C = 3.8;
  const y = 3.762;

  junction(p, C, 27.2, 7.04);
  junction(p, C, 24.2, 7.04);
  junction(p, C, 24.2, 4.5);

  conduit(p, C, [
    [27.12, y, 7.04],
    [24.2, y, 7.04],
  ]);
  // Down the south wall, past the counter and short of the doorway.
  conduit(p, C, [
    [25.72, y, 7.04],
    [25.72, y, 11.94],
    [25.72, 2.04, 11.94],
  ]);
  wallBox(p, 25.72, 1.72, 11.99, "-z");
  conduit(p, C, [
    [24.2, y, 6.96],
    [24.2, y, 4.58],
  ]);
  // East, to a box that lost its lid.
  conduit(p, C, [
    [27.28, y, 7.04],
    [29.9, y, 7.04],
    [29.9, y, 8.7],
  ], RUSTED);
  junction(p, C, 29.9, 8.78, true);
  flex(p, [24.3, 3.72, 4.5], [27.1, 3.74, 3.4], 0.24, FLEX_GREY);
  flex(p, [24.28, 3.73, 7.1], [27.12, 3.73, 7.12], 0.13);

  // A second pipe along the run, another across the north end, and a spur
  // along the south-west.
  run(p, C, [24.2, 7.18], [29.9, 7.18]);
  run(p, C, [24.2, 4.5], [30.9, 4.5], RUSTED);
  junction(p, C, 30.98, 4.5);
  run(p, C, [29.9, 4.5], [29.9, 7.04]);
  run(p, C, [22.9, 10.4], [25.72, 10.4]);
  junction(p, C, 22.82, 10.4, true);
  run(p, C, [22.9, 7.04], [22.9, 10.32], RUSTED);
  run(p, C, [22.9, 7.04], [24.12, 7.04], RUSTED);
  festoon(p, C, [[23.0, 3.7], [25.4, 3.6], [28.2, 3.75], [31.1, 3.65]], 0.18);
  festoon(p, C, [[26.6, 11.4], [28.9, 10.2], [31.2, 11.1]], 0.22, FLEX_GREY);
  festoon(p, C, [[31.2, 4.6], [31.1, 7.4], [31.25, 10.6]], 0.2, FLEX_RED);
  festoon(p, C, [[24.3, 4.6], [27.2, 5.8], [29.8, 7.1]], 0.16);
  dangle(p, [22.9, 3.76, 10.45], 0.6, 0.12, 0.1);
  dangle(p, [28.9, 3.76, 10.2], 0.45, -0.1, 0.12, FLEX_RED);
}

/**
 * The Warehouse: a box on the roof over each hung tube (their supplies ended
 * at the slab), the two joined, and a run down the east wall.
 */
function warehouse(p: Pieces): void {
  const C = 6.5;
  const y = 6.462;

  junction(p, C, 24.8, 15.04);
  junction(p, C, 24.8, 21.44);

  run(p, C, [24.8, 15.12], [24.8, 21.36], GALVANISED, WAREHOUSE_TRUSSES);
  conduit(p, C, [
    [24.88, y, 21.44],
    [31.66, y, 21.44],
    // (To a box over the shelving.)
    [31.66, 3.92, 21.44],
  ]);
  wallBox(p, 31.69, 3.6, 21.44, "-x");
  conduit(p, C, [
    [24.72, y, 15.04],
    [21.2, y, 15.04],
    [21.2, y, 12.34],
  ], RUSTED);
  junction(p, C, 21.2, 15.04, true);

  tray(p, C, "z", 12.36, 16.6, 6.08, 29.6);
  conduit(p, C, [
    [29.6, 6.1, 16.55],
    [29.6, 6.15, 16.82],
    [29.6, 6.15, 17.18],
    [29.6, y, 17.3],
    [29.6, y, 20.54],
    [29.6, 6.16, 20.63],
    [29.6, 6.16, 20.97],
    [29.6, y, 21.06],
    [29.6, y, 21.4],
  ]);
  // One cable has slid off the tray's end.
  flex(p, [29.68, 6.1, 16.55], [28.4, 6.44, 15.5], 0.72);
  dangle(p, [29.52, 6.09, 16.6], 1.05, -0.12, 0.14, FLEX_RED);
  // Slung beside the run, under the truss.
  flex(p, [24.88, 6.4, 15.1], [24.88, 6.17, 17.0], 0.12);
  flex(p, [24.88, 6.17, 17.0], [24.88, 6.4, 18.0], 0.1);

  // A second tray along the north side, and runs through the roof's bays.
  tray(p, C, "x", 21.4, 29.4, 6.02, 13.5);
  run(p, C, [24.96, 15.12], [24.96, 21.36], GALVANISED, WAREHOUSE_TRUSSES);
  run(p, C, [19.0, 18.9], [31.4, 18.9], RUSTED);
  run(p, C, [19.0, 19.06], [29.6, 19.06]);
  run(p, C, [27.2, 13.65], [27.2, 22.6], GALVANISED, WAREHOUSE_TRUSSES);
  run(p, C, [20.0, 22.6], [31.4, 22.6]);
  run(p, C, [21.2, 15.04], [21.2, 22.6], RUSTED, WAREHOUSE_TRUSSES);
  junction(p, C, 27.2, 18.9);
  junction(p, C, 21.2, 18.9);
  junction(p, C, 18.92, 18.9, true);
  junction(p, C, 27.2, 22.6);
  festoon(p, C, [[19.5, 18.2], [22.4, 17.9], [25.8, 18.3], [28.6, 17.9], [31.3, 18.2]], 0.55);
  festoon(p, C, [[19.4, 19.8], [23.0, 20.1], [26.2, 19.7], [30.9, 20.0]], 0.4, FLEX_GREY);
  festoon(p, C, [[18.9, 14.6], [22.6, 14.3], [26.4, 14.7], [30.9, 14.4]], 0.45, FLEX_RED);
  festoon(p, C, [[22.8, 15.3], [23.0, 16.5]], 0.5);
  dangle(p, [21.4, 6.02, 13.42], 1.2, -0.14, 0.12);
  dangle(p, [31.4, 6.45, 22.6], 0.9, -0.1, -0.16, FLEX_RED);
  dangle(p, [18.95, 6.45, 18.95], 1.3, 0.14, 0.12, FLEX_GREY);
}

/**
 * The upper Storage room: the pendant and the bench lamp taken back to the
 * pipe runs round it, and a tray over the racking.
 */
function storageRoom(p: Pieces): void {
  const C = 6.5;
  const y = 6.462;

  // The machines' pendant.
  junction(p, C, 11.4, 20.9);
  conduit(p, C, [
    [11.32, y, 20.9],
    [10.26, y, 20.9],
    [10.17, 6.16, 20.9],
    [9.83, 6.16, 20.9],
    [9.74, y, 20.9],
    [6.7, y, 20.9],
    [6.52, 6.2, 20.9],
  ]);
  conduit(p, C, [
    [11.48, y, 20.9],
    [14.0, y, 20.9],
    [14.0, 6.18, 21.42],
  ]);
  flex(p, [11.46, 6.4, 20.82], [13.9, 6.44, 20.86], 0.2);

  // The bench lamp: down the wall from the pipe to where its own lead starts.
  conduit(p, C, [
    [14.9, 6.1, 15.35],
    [14.9, 3.16, 15.35],
  ]);
  wallBox(p, 14.9, 2.84, 15.31, "+z");

  // Over the racking. (It stops short of the sloped glazing to the west.)
  tray(p, C, "x", -6.9, -1.4, 5.9, 17.35);
  conduit(p, C, [
    [-1.42, 5.92, 17.35],
    [-1.2, y, 17.35],
    [-1.2, y, 15.55],
    [-1.2, 6.22, 15.46],
  ]);
  dangle(p, [-6.9, 5.91, 17.28], 0.9, -0.08, 0.1);
  flex(p, [-5.0, 5.9, 17.45], [-3.1, 5.9, 17.45], 0.55, FLEX_GREY);

  conduit(p, C, [
    [-6.4, 6.2, 15.5],
    [-6.4, y, 15.8],
    [-6.4, y, 18.7],
  ], RUSTED);
  junction(p, C, -6.4, 18.78, true);

  // West of the skylight.
  run(p, C, [-3.0, 15.5], [-3.0, 23.3], GALVANISED, [PLAZA_BEAM]);
  run(p, C, [-2.84, 15.5], [-2.84, 23.3], RUSTED, [PLAZA_BEAM]);
  run(p, C, [-6.4, 22.5], [-3.0, 22.5], GALVANISED, [TRUSS_A]);
  junction(p, C, -6.48, 22.5);
  junction(p, C, -3.0, 20.6);
  festoon(p, C, [[-6.5, 20.2], [-5, 20.9, 6.17], [-4.4, 21.4], [-1.9, 20.4]], 0.4);
  festoon(p, C, [[-4.1, 15.6], [-4.3, 18.4], [-4.15, 19.5, 6.07], [-4.0, 20.8], [-4.3, 23.4]], 0.34, FLEX_GREY);
  dangle(p, [-3.0, 6.45, 23.3], 1.1, 0.12, -0.14);

  // East of it, over the machines: round the column and either side of the
  // partition.
  run(p, C, [2.6, 16.2], [2.6, 23.2], RUSTED, [PLAZA_BEAM]);
  run(p, C, [2.6, 16.2], [5.9, 16.2], GALVANISED, [TRUSS_B]);
  run(p, C, [6.4, 16.2], [17.4, 16.2], GALVANISED, [TRUSS_C, TRUSS_D]);
  run(p, C, [6.7, 22.7], [17.4, 22.7], GALVANISED, [TRUSS_C, TRUSS_D]);
  run(p, C, [7.6, 16.2], [7.6, 22.7]);
  run(p, C, [12.6, 16.2], [12.6, 22.7], RUSTED);
  run(p, C, [17.2, 16.2], [17.2, 22.7]);
  junction(p, C, 2.6, 18.4);
  junction(p, C, 7.6, 18.2);
  junction(p, C, 12.6, 18.2, true);
  junction(p, C, 17.2, 20.9);
  festoon(p, C, [[1.9, 21.8], [4, 22.0, 6.17], [5.4, 22.1], [8.6, 21.6], [10, 21.8, 6.17], [11.4, 22.0], [14.6, 21.7], [15.8, 21.8, 6.17], [17.3, 22.0]], 0.42);
  festoon(p, C, [[2.7, 18.4], [4, 18.0, 6.17], [5.8, 17.6]], 0.35, FLEX_RED);
  festoon(p, C, [[8.6, 16.6], [10, 17.2, 6.17], [11.4, 17.4], [14.4, 16.8], [15.8, 17.2, 6.17], [17.0, 17.4]], 0.45, FLEX_GREY);
  dangle(p, [12.62, 6.45, 18.25], 1.2, 0.14, 0.12, FLEX_RED);
  dangle(p, [2.6, 6.45, 23.2], 0.8, 0.12, -0.1);
}

/** The south-west store: off the bulb to the west wall and the wall pipe. */
function yard(p: Pieces): void {
  const C = 3.8;
  const y = 3.762;
  const z = 22.3;

  junction(p, C, -14.8, z);
  junction(p, C, -12.0, 19.0, true);

  conduit(p, C, [
    [-14.88, y, z],
    [-17.95, y, z],
    [-17.95, 1.84, z],
  ]);
  wallBox(p, -17.99, 1.52, z, "+x");
  conduit(p, C, [
    [-14.72, y, z],
    [-12.0, y, z],
    [-12.0, y, 19.08],
  ]);
  conduit(p, C, [
    [-12.0, y, 18.92],
    [-12.0, y, 15.7],
    [-12.0, 3.37, 15.48],
  ], RUSTED);
  flex(p, [-14.72, 3.73, z + 0.08], [-12.08, 3.73, z + 0.06], 0.18);
  flex(p, [-12.1, 3.72, 18.9], [-15.2, 3.76, 15.9], 0.3, FLEX_RED);

  // A second pipe, a run down the middle and one across the north.
  run(p, C, [-17.8, z - 0.15], [-12.0, z - 0.15]);
  run(p, C, [-15.9, 15.9], [-15.9, z - 0.15], RUSTED);
  run(p, C, [-17.7, 17.4], [-10.0, 17.4]);
  junction(p, C, -15.9, 17.4);
  junction(p, C, -9.92, 17.4);
  junction(p, C, -15.9, 15.82, true);
  run(p, C, [-10.4, 17.4], [-10.4, 23.3]);
  junction(p, C, -10.4, 21.0, true);
  festoon(p, C, [[-17.6, 16.2], [-17.5, 18.8], [-17.65, 21.2], [-17.5, 23.4]], 0.18);
  festoon(p, C, [[-16.8, 23.3], [-14.2, 23.4], [-11.8, 23.25], [-9.8, 23.4]], 0.2, FLEX_GREY);
  festoon(p, C, [[-15.8, 17.5], [-13.8, 19.8], [-12.1, 22.2]], 0.24);
  festoon(p, C, [[-12.0, 16.4], [-10.9, 19.2], [-10.45, 20.9]], 0.16, FLEX_RED);
  dangle(p, [-10.42, 3.72, 23.3], 0.7, 0.1, -0.12);
  dangle(p, [-13.8, 3.76, 19.8], 0.55, -0.12, 0.1, FLEX_RED);
}

/** The Barracks: round the room from the bulb, one spur broken off. */
function barracks(p: Pieces): void {
  const C = 3.8;
  const y = 3.762;
  const z = -7.0;

  junction(p, C, -24.4, -9.7);
  junction(p, C, -24.4, z);
  junction(p, C, -29.2, z);

  conduit(p, C, [
    [-24.4, y, -9.62],
    [-24.4, y, -7.08],
  ]);
  conduit(p, C, [
    [-24.48, y, z],
    [-29.12, y, z],
  ]);
  conduit(p, C, [
    [-29.28, y, z],
    [-31.66, y, z],
    [-31.66, 2.32, z],
  ]);
  // (Over the top bunk.)
  wallBox(p, -31.69, 2.0, z, "+x");

  conduit(p, C, [
    [-29.2, y, -6.92],
    [-29.2, y, -4.9],
    [-29.14, 3.5, -4.5],
  ], RUSTED);
  dangle(p, [-29.14, 3.5, -4.5], 0.55, 0.1, 0.14);
  dangle(p, [-29.16, 3.52, -4.52], 0.3, -0.12, 0.05, FLEX_RED);
  flex(p, [-24.5, 3.73, -7.08], [-29.1, 3.73, -7.08], 0.22);
  flex(p, [-24.48, 3.72, -9.68], [-22.2, 3.77, -7.4], 0.26, FLEX_GREY);

  // A second pipe, runs along both long sides and one between.
  run(p, C, [-31.5, -7.15], [-24.4, -7.15]);
  run(p, C, [-31.4, -10.5], [-22.0, -10.5], RUSTED);
  run(p, C, [-27.0, -10.5], [-27.0, -4.2]);
  run(p, C, [-27.0, -4.2], [-22.2, -4.2]);
  junction(p, C, -27.0, -10.5);
  junction(p, C, -21.92, -10.5, true);
  junction(p, C, -27.0, -4.2);
  junction(p, C, -22.12, -4.2);
  festoon(p, C, [[-31.3, -11.2], [-28.4, -11.3], [-25.6, -11.15], [-22.6, -11.3]], 0.2);
  festoon(p, C, [[-31.4, -3.8], [-29.0, -3.7], [-26.4, -3.85], [-23.8, -3.7]], 0.22, FLEX_GREY);
  festoon(p, C, [[-31.3, -10.4], [-29.4, -8.6], [-27.1, -7.2]], 0.2, FLEX_RED);
  festoon(p, C, [[-26.9, -9.0], [-24.9, -8.4], [-22.3, -9.2]], 0.24);
  dangle(p, [-21.95, 3.72, -10.45], 0.6, -0.12, 0.12);
  dangle(p, [-26.4, 3.76, -3.85], 0.5, 0.1, -0.14, FLEX_RED);
}

/**
 * The Armory: a trunk over the beams, and from it a box beside each of the
 * four tube fixtures.
 */
function armory(p: Pieces): void {
  const C = 6.5;
  const y = 6.462;
  const trunk = 9.0;

  conduit(p, C, [
    [-31.66, 4.78, trunk],
    [-31.66, y, trunk],
    [-20.85, y, trunk],
  ]);
  wallBox(p, -31.69, 4.46, trunk, "+x");

  [-30.2, -27.1, -24.0, -21.1].forEach((beam, i) => {
    const x = beam + 0.25;

    conduit(p, C, [
      [x, y, trunk],
      [x, 6.12, trunk],
    ]);
    p.box(x, 6.0, trunk, 0.13, 0.12, 0.17, JUNCTION_COLOR);
    p.box(x, 5.988, trunk, 0.14, 0.012, 0.18, LID);
    flex(p, [x, 5.99, trunk + 0.04], [beam + 0.07, 5.735, 9.5], 0.015);

    if (i === 2) {
      // A tail left over from a fifth fitting that never went up.
      dangle(p, [x, 5.99, trunk - 0.05], 0.5, 0.14, -0.16, FLEX_RED);
    }
  });

  flex(p, [-29.8, 6.4, trunk - 0.06], [-27.4, 6.4, trunk - 0.06], 0.15, FLEX_GREY);
  flex(p, [-23.6, 6.4, trunk + 0.06], [-21.2, 6.4, trunk + 0.06], 0.19);

  // A second pipe on the trunk, a run beside the duct and cross runs down
  // the bays. (All short of the roof lights.)
  run(p, C, [-31.5, 8.84], [-20.85, 8.84], RUSTED);
  run(p, C, [-31.5, 6.6], [-20.85, 6.6]);
  junction(p, C, -20.77, 6.6, true);

  for (const x of [-28.6, -25.5, -22.5]) {
    run(p, C, [x, 6.6], [x, 8.84]);
    junction(p, C, x, 6.6);
    festoon(p, C, [[x + 0.5, 6.6], [x + 0.9, 8.4], [x + 0.55, 10.4]], 0.4);
  }

  festoon(p, C, [[-31.4, 6.6], [-30.9, 8.2], [-31.45, 10.4]], 0.3, FLEX_GREY);
  festoon(p, C, [[-28.5, 7.4], [-27.0, 7.7], [-25.6, 7.4]], 0.22, FLEX_RED);
  dangle(p, [-20.8, 6.45, 6.65], 1.1, -0.1, 0.14);
  dangle(p, [-28.6, 6.45, 6.65], 0.9, 0.12, 0.1, FLEX_GREY);
}

/**
 * The Ruins chamber (on the chamber's own floor): a trunk down the line of the
 * green tubes and a branch to the extension's two. By the blocked exit the
 * trunk is broken and the boxes over the dead tubes hang open.
 */
function chamber(p: Pieces): void {
  const C = 4.9;
  const y = 4.862;
  const x = 25.12;
  /** Under the deep beams, and under the deeper portal over the far end. */
  const beam = 4.405;
  const portal = 4.245;
  const duck = (z0: number, z1: number, low: number): V[] => [
    [x, y, z0 - 0.12],
    [x, low, z0],
    [x, low, z1],
    [x, y, z1 + 0.12],
  ];

  // The vestibule, from the switch on its end wall to the break.
  conduit(p, C, [
    [x, 2.08, -11.65],
    [x, y, -11.65],
    // (Aside and under the vestibule's beam, clear of what hangs off its end.)
    [x, y, -9.1],
    [24.8, y, -8.9],
    [24.8, y, -8.78],
    [24.8, 4.462, -8.66],
    [24.8, 4.462, -8.14],
    [24.8, y, -8.02],
    [x, y, -7.8],
    ...duck(-6.34, -5.66, beam),
    [x, y, -3.55],
    [x + 0.04, 4.58, -3.15],
  ]);
  wallBox(p, x, 1.76, -11.69, "+z");

  // Through the wall over the hall's doorway: a sleeve plate on each face.
  for (const z of [-7.515, -7.185]) {
    p.box(x, y - 0.07, z, 0.14, 0.108, 0.03, GUNMETAL);
  }

  // Past the break: on down the hall to the far wall's own conduit, going
  // round to the west of the broken patch of slab over the far end.
  const far = 23.35;

  conduit(p, C, [
    [x, y, -2.1],
    ...duck(0.66, 1.33, beam),
    ...duck(5.66, 6.34, portal),
    [x, y, 6.9],
    [far, y, 6.9],
    [far, y, 11.65],
    [far, 2.98, 11.65],
  ]);
  flex(p, [x + 0.04, 4.58, -3.15], [x, 4.84, -2.1], 0.42);
  dangle(p, [x + 0.04, 4.57, -3.15], 0.7, -0.1, 0.16, FLEX_RED);
  dangle(p, [x, 4.85, -2.12], 0.55, 0.14, -0.14, FLEX_GREY);

  // The live tubes' boxes and their leads.
  for (const [tube, z] of [
    [23.9, -9.8],
    [24.3, 4.4],
  ] as const) {
    junction(p, C, x, z);
    flex(p, [x - 0.08, 4.8, z], [tube + 0.1, 4.39, z + 0.2], 0.13);
  }

  junction(p, C, far, 8.4);
  flex(p, [far + 0.08, 4.8, 8.4], [23.9, 4.39, 8.6], 0.13);

  // The dead ones': open, the leads pulled out and hanging short.
  junction(p, C, x, -4.4, true);
  junction(p, C, x, -0.9, true);
  dangle(p, [x - 0.08, 4.8, -4.36], 0.95, -0.18, 0.12);
  dangle(p, [x - 0.08, 4.8, -0.9], 0.8, -0.14, 0.18);

  // The branch east, and back to the other tube there.
  conduit(p, C, [
    [x + 0.08, y, 4.4],
    [26.53, y, 4.4],
    [26.55, beam, 4.4],
    [27.25, beam, 4.4],
    [27.27, y, 4.4],
    [35.1, y, 4.4],
    [35.1, y, -1.5],
  ]);
  junction(p, C, 34.55, 4.4);
  flex(p, [34.46, 4.8, 4.45], [33.7, 4.39, 4.75], 0.12);
  junction(p, C, 35.1, -1.5);
  flex(p, [35.01, 4.8, -1.5], [34.1, 4.39, -1.3], 0.14);
  // Cut short at the beam.
  conduit(p, C, [
    [35.1, y, -1.58],
    [35.1, y, -1.92],
  ], RUSTED);
  dangle(p, [35.1, y, -1.92], 0.75, 0.12, 0.1);
  flex(p, [27.4, 4.84, 4.48], [30.6, 4.84, 4.48], 0.22, FLEX_GREY);

  // By the exit: an old feed torn out of the west beam.
  conduit(p, C, [
    [20.86, 4.7, -3.9],
    [21.35, y, -3.9],
    [22.1, y, -3.9],
  ], RUSTED);
  junction(p, C, 22.18, -3.9, true);
  dangle(p, [20.88, 4.55, -3.2], 1.1, 0.14, -0.1);

  // Runs along the bays between the beams, out to the east extension.
  const spine: Crossing = [26.9, 0.25, beam];

  run(p, C, [x + 0.16, -4.9], [34.8, -4.9], RUSTED, [spine]);
  run(p, C, [27.4, -1.65], [34.1, -1.65]);
  run(p, C, [x + 0.16, 2.8], [36.0, 2.8], GALVANISED, [spine]);
  run(p, C, [x + 0.16, 2.96], [31.5, 2.96], RUSTED, [spine]);
  run(p, C, [29.4, -4.9], [29.4, -1.65], GALVANISED, [[-3.1, 0.25, beam]]);
  junction(p, C, 29.4, -4.9);
  junction(p, C, 34.88, -4.9, true);
  junction(p, C, 29.4, -1.65);
  junction(p, C, 31.58, 2.96, true);

  // Slack cables: along the hall, the west side by the exit and both ends.
  // (Tacked up over the pipe that runs along x 31.)
  festoon(p, C, [[27.4, -0.6], [29.4, -0.4], [31.0, -0.6], [32.8, -0.8], [35.4, -0.35]], 0.28);
  festoon(p, C, [[27.4, 2.45], [29.6, 2.35], [31.9, 2.45], [33.2, 2.4]], 0.3, FLEX_GREY);
  festoon(p, C, [[22.4, -5.2], [22.1, -2.4], [22.5, 0.2]], 0.45);
  festoon(p, C, [[21.8, 1.8], [23.2, 3.4], [22.0, 5.2]], 0.34, FLEX_RED);
  festoon(p, C, [[23.4, -11.4], [23.5, -10.4], [23.3, -9.5]], 0.24, FLEX_GREY);
  festoon(p, C, [[21.6, 6.9], [21.9, 9.2], [21.5, 11.4]], 0.34);
  dangle(p, [22.5, 4.87, 0.2], 0.95, 0.16, 0.12);
  dangle(p, [34.9, 4.85, -4.85], 0.8, 0.12, 0.1, FLEX_RED);
  dangle(p, [31.6, 4.85, 3.0], 0.65, 0.1, 0.14);
  dangle(p, [34.1, 4.86, -1.65], 0.9, -0.12, -0.1, FLEX_GREY);
}

/** The ceiling electrics' areas, each its own pile. */
const ROOMS: ReadonlyArray<readonly [string, (p: Pieces) => void]> = [
  ["junk", junkRoom],
  ["power", powerRoom],
  ["ruins", ruinsPit],
  ["break", breakRoom],
  ["warehouse", warehouse],
  ["storage", storageRoom],
  ["yard", yard],
  ["barracks", barracks],
  ["armory", armory],
];

/** The wiring of every first-floor ceiling. */
export function furnishCeilingElectrics(map: MapBuilder, floorY: number): void {
  for (const [id, lay] of ROOMS) {
    const p = new Pieces();

    lay(p);
    map.createFitting(`wiring-ceiling-${id}`, floorY, p.elements, []);
  }
}

/** The Ruins chamber's, authored (like the chamber) on a floor at 0. */
export function furnishChamberElectrics(map: MapBuilder): void {
  const p = new Pieces();

  chamber(p);
  map.createFitting("wiring-ceiling-chamber", 0, p.elements, []);
}
