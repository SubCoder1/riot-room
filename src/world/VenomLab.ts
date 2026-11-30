import type { FramePart } from "./ArenaLayout";
import { Pieces, rng } from "./FittingPieces";
import type { MapBuilder } from "./MapParts";
import { CHAMBER_FLOOR } from "./RuinsChamber";
import { drum } from "./StorageRoom";
import { VENOM_TANK } from "./VenomStore";

/**
 * The slab's underside in the chamber's own terms (its floor at 0; the
 * floor is sunk, the slab is not). What hangs from the slab is set from it.
 */
const CEIL = 3.7 - CHAMBER_FLOOR;
/** The underside of the hall's main over the tube (it hangs 0.7 under the slab). */
const MAIN_UNDER = CEIL - 0.9;

/**
 * The experimentation wing of the Ruins chamber: where the Venom made in the
 * processing corner (VenomStore) was tried on a man. It stands in the east
 * extension, on the column line between the two open halves of the floor
 * (x 31.4 to 33.9, which the walks through the extension go round), so
 * nothing in it is in the way through:
 *
 *   tube      an industrial containment cylinder on a plinth, hung from the
 *             hall's main and fed by a line from the processing tank. It has
 *             been burst from the inside: the glass gone over most of its
 *             front, the frame's posts bowed and snapped outward, a band
 *             bulged out where something hit it, the restraints inside torn
 *             open, the feed hoses ripped out. Venom ran out over its lip and
 *             spread across the floor; huge prints walk out of the spill.
 *             (VenomBreach draws the glass, the fluid, the shards and lights.)
 *   pipes     the feed main from the tank along the soffit (dipping under the
 *             beam, a sight glass, lagging torn, a corroded flange weeping),
 *             and twin risers behind the tube off the hall's main, one
 *             snapped and leaking;
 *   desk      the observation desk south-west of it: old monitors (two still
 *             running), a keyboard, a damaged control console, loose boards,
 *             cables hanging from a tray over it, the chair knocked over;
 *   board     the research board on the south wall behind the desk (drawn by
 *             VenomBreach; its frame is here);
 *   clutter   red chemical drums, cables and a hose across the floor, a
 *             junction box torn open, tools, an IV stand, bent steel.
 *
 * Everything that stands on the floor and would stop a body has a box;
 * what lies flat (cables, hoses, papers, shards) is drawn only.
 */

type V3 = [number, number, number];

/** The containment tube: centre, glass, plinth, and the way it burst. */
export const LAB_TUBE = {
  x: 32.6,
  z: 2.75,
  /** The glass: radius, foot and top (3.2 m of it, up to the cap under the main). */
  r: 0.72,
  base: 0.47,
  top: MAIN_UNDER - 0.35,
  plinth: { r: 0.95, h: 0.35 },
  /** The ring the glass stands in (0.35 to 0.47). */
  collar: 0.8,
  /** Where it burst: an angle in the floor plane (x = cos, z = sin), north-west. */
  breach: Math.atan2(-0.8, -0.6),
  /** Underside of the cap over the glass. */
  capY: MAIN_UNDER - 0.23,
} as const;

/**
 * The second containment tube, the burst one's twin on the same main, west of
 * it: whole, sealed and full of Venom (VenomTank draws its glass and the
 * fluid). It stands clear of the spill and the trail (north-west of the burst
 * one) and of the desk (south of it), with the way round it on the west open.
 */
export const LAB_TANK = {
  /**
   * Between the column stump and the burst tube, with a way past it on both
   * sides, and north of the wing (z 2.5 to 3.4: the way from the hall to the
   * desk, the board and the rack's front), which stays open.
   */
  x: 29.25,
  /** North of the hall's main (z 2.6), which feeds it through its neck. */
  z: 1.2,
  r: LAB_TUBE.r,
  base: LAB_TUBE.base,
  top: LAB_TUBE.top,
  plinth: LAB_TUBE.plinth,
  collar: LAB_TUBE.collar,
  capY: LAB_TUBE.capY,
  /** The Venom's surface: a hand's breadth under the top ring. */
  fill: LAB_TUBE.top - 0.22,
  /** The sparger ring on its floor the bubbles rise from (radius). */
  sparger: 0.42,
  /** Which way its back (the spine) faces: south, away from the room. */
  back: Math.PI / 2,
} as const;

/** The whole tube's footprint (round it), in the chamber's own terms. */
export const LAB_TANK_BOX = {
  minX: LAB_TANK.x - 0.95,
  maxX: LAB_TANK.x + 0.95,
  minZ: LAB_TANK.z - 0.95,
  maxZ: LAB_TANK.z + 0.95,
  top: LAB_TANK.top + 0.3,
} as const;

/**
 * Its body's boxes: a cross of two round the round plinth (so the corners of
 * one square box round it do not close the ways past it).
 */
export const LAB_TANK_BODY = [
  { ...LAB_TANK_BOX, minZ: LAB_TANK.z - 0.6, maxZ: LAB_TANK.z + 0.6 },
  { ...LAB_TANK_BOX, minX: LAB_TANK.x - 0.6, maxX: LAB_TANK.x + 0.6 },
] as const;

/**
 * Where the tube's glass is gone, at angle `a` (round the tube, as `breach`)
 * and `y` metres up the glass from its foot: the breach (from near its foot
 * to a little over a big man's head: the tall glass above it is cracked but
 * whole), and a smaller piece punched out round the side. VenomBreach cuts
 * the drawn glass by it; the tube's collision leaves the same holes open.
 */
export function labGlassGone(a: number, y: number): boolean {
  const wrap = (v: number): number => Math.atan2(Math.sin(v), Math.cos(v));
  const phi = wrap(a - LAB_TUBE.breach);
  const o = Math.abs(phi);
  const u = y / 2.4;
  const half = 1.12 + 0.12 * Math.sin(u * 9 + 1) - 0.5 * (u - 0.5) ** 2;
  const bottom =
    0.12 + 0.14 * Math.abs(Math.sin(phi * 7 + 0.5)) + 0.44 * (o / 1.1) ** 2;
  const top =
    2.35 -
    0.17 * Math.abs(Math.sin(phi * 5.3)) -
    0.34 * Math.max(0, 1 - o / 1.0) +
    0.12 * Math.sin(phi * 11);

  if (o < half && y > bottom && y < top) return true;

  const o2 = Math.abs(wrap(a - (LAB_TUBE.breach + 2.15)));

  return o2 < 0.2 + 0.06 * Math.sin(y * 11) && y > 0.95 && y < 1.3;
}

/** Columns round the tube's collision shell, and the height of each part. */
const SHELL_COLUMNS = 36;
const SHELL_STEP = 0.2;

/**
 * The tube as a framework (in the chamber's own terms, its floor at 0): the
 * plinth and collar under the glass, the cap over it, and the glass as a
 * shell of upright parts round it, each column's glass split where it is
 * gone. The shell is 12 cm thick (more than a line's 10 cm sampling step, so
 * a fast grenade cannot skip through it); each part is the box round its
 * stretch of the curve.
 */
export function tubeFrame(): FramePart[] {
  const T = LAB_TUBE;
  const glassH = T.top - T.base;
  const rOut = T.r + 0.02;
  const rIn = T.r - 0.1;
  const parts: FramePart[] = [
    {
      minX: T.x - 0.9,
      maxX: T.x + 0.9,
      minZ: T.z - 0.9,
      maxZ: T.z + 0.9,
      minY: 0,
      maxY: T.base,
    },
    {
      minX: T.x - 0.82,
      maxX: T.x + 0.82,
      minZ: T.z - 0.82,
      maxZ: T.z + 0.82,
      minY: T.top,
      maxY: T.top + 0.3,
    },
  ];

  for (let i = 0; i < SHELL_COLUMNS; i++) {
    const a0 = (i / SHELL_COLUMNS) * Math.PI * 2;
    const a1 = ((i + 1) / SHELL_COLUMNS) * Math.PI * 2;
    const mid = (a0 + a1) / 2;
    const corners = [a0, mid, a1].flatMap((a) =>
      [rIn, rOut].map((r) => [T.x + Math.cos(a) * r, T.z + Math.sin(a) * r]),
    );
    const xs = corners.map(([x]) => x);
    const zs = corners.map(([, z]) => z);
    let start = -1;

    // (Up the glass a step at a time, and one step past its top, where every
    // run still open is closed.)
    for (let y = 0; y < glassH + SHELL_STEP; y += SHELL_STEP) {
      const top = Math.min(y + SHELL_STEP, glassH);
      const whole = y < glassH - 1e-6 && !labGlassGone(mid, (y + top) / 2);

      if (whole && start < 0) start = y;

      if (!whole && start >= 0) {
        parts.push({
          minX: Math.min(...xs),
          maxX: Math.max(...xs),
          minZ: Math.min(...zs),
          maxZ: Math.max(...zs),
          minY: T.base + start,
          maxY: T.base + Math.min(y, glassH),
        });
        start = -1;
      }
    }
  }

  return parts;
}

/** The observation desk (its top's extent and height). */
export const LAB_DESK = { x0: 30.3, x1: 31.9, z0: 3.5, z1: 4.2, top: 0.78 };

/**
 * The monitors on it: body centre and base, turn (0 faces north, plus turns
 * the face west), size, and which of VenomBreach's screens shows on it.
 * The fourth lies on its back on the floor under the desk, dead.
 */
export const LAB_MONITORS: ReadonlyArray<{
  x: number;
  z: number;
  bottom: number;
  yaw: number;
  w: number;
  h: number;
  d: number;
  screen: number;
  lying?: boolean;
}> = [
  { x: 30.62, z: 3.98, bottom: 0.84, yaw: 0.14, w: 0.44, h: 0.38, d: 0.38, screen: 0 },
  { x: 31.1, z: 4.0, bottom: 0.84, yaw: -0.04, w: 0.44, h: 0.38, d: 0.38, screen: 1 },
  { x: 31.58, z: 4.02, bottom: 0.8, yaw: -0.2, w: 0.36, h: 0.32, d: 0.34, screen: 2 },
  { x: 30.62, z: 3.56, bottom: 0, yaw: 0.35, w: 0.4, h: 0.34, d: 0.34, screen: 3, lying: true },
];

/** Where the front of each monitor's screen is (VenomBreach puts the picture there). */
export function screenOf(m: (typeof LAB_MONITORS)[number]): {
  x: number;
  y: number;
  z: number;
  yaw: number;
  w: number;
  h: number;
  up: boolean;
} {
  if (m.lying) {
    return {
      x: m.x,
      y: m.d + 0.006,
      z: m.z,
      yaw: m.yaw,
      w: m.w - 0.1,
      h: m.h - 0.1,
      up: true,
    };
  }

  const out = m.d / 2 + 0.004;

  return {
    x: m.x - Math.sin(m.yaw) * out,
    y: m.bottom + m.h / 2 + 0.01,
    z: m.z - Math.cos(m.yaw) * out,
    yaw: m.yaw,
    w: m.w - 0.11,
    h: m.h - 0.1,
    up: false,
  };
}

/** The control console at the desk's east end: its sloped face's corners. */
export const LAB_CONSOLE = {
  x0: 31.3,
  x1: 31.86,
  /** The face slopes up from its front edge (z0, y0) to its back (z1, y1). */
  z0: 3.54,
  z1: 3.78,
  y0: 0.82,
  y1: 0.95,
} as const;

/** The status lamps that still work (VenomBreach lights them): place and kind. */
export const LAB_LAMPS: ReadonlyArray<{
  x: number;
  y: number;
  z: number;
  /** steady, slow blink, fast blink, or dead. */
  mode: "on" | "slow" | "fast" | "dead";
}> = (() => {
  const c = LAB_CONSOLE;
  const lamps: Array<{
    x: number;
    y: number;
    z: number;
    mode: "on" | "slow" | "fast" | "dead";
  }> = [];
  const modes = ["on", "dead", "slow", "on", "dead", "fast", "dead", "on"];

  // A row along the console's back edge.
  for (let k = 0; k < 8; k++) {
    lamps.push({
      x: c.x0 + 0.06 + k * 0.065,
      y: c.y1 - 0.012,
      z: c.z1 - 0.025,
      mode: modes[k] as "on" | "slow" | "fast" | "dead",
    });
  }

  // The rack unit under the desk's east end, and the valve's position lamp.
  lamps.push({ x: 31.62, y: 0.52, z: 3.53, mode: "slow" });
  lamps.push({ x: 31.68, y: 0.52, z: 3.53, mode: "on" });
  lamps.push({ x: 33.6, y: 1.2, z: 2.18, mode: "fast" });

  return lamps;
})();

/** The research board on the south wall behind the desk (face, extent). */
export const LAB_BOARD = { x0: 29.9, x1: 31.4, y0: 1.22, y1: 2.2, z: 5.66 } as const;

/** The feed main from the tank to the tube (on the soffit). */
const F1 = { x: 31.0, y: CEIL - 0.35, d: 0.24 } as const;
/** Where it dips under the extension's beam (its underside 0.65 under the slab). */
const F1_DIP = CEIL - 0.84;

/** The twin risers behind the tube, off the hall's main (z 2.6). */
export const LAB_RISERS = {
  x: 33.72,
  z: [2.3, 3.2] as const,
  d: 0.17,
  /** Where the second one snapped. */
  snap: 1.62,
  header: MAIN_UNDER - 0.25,
} as const;

/** Sight glasses on the new pipes (VenomBreach shows the fluid in them). */
export const LAB_SIGHT_GLASSES: ReadonlyArray<{
  x: number;
  y: number;
  z: number;
  length: number;
  axis: "y" | "z";
  d: number;
}> = [
  { x: F1.x, y: F1.y, z: -4.35, length: 0.42, axis: "z", d: F1.d },
  {
    x: LAB_RISERS.x,
    y: 1.98,
    z: LAB_RISERS.z[0],
    length: 0.36,
    axis: "y",
    d: LAB_RISERS.d,
  },
];

/** Where Venom drips (VenomBreach): from, and the floor it lands on. */
export const LAB_DRIPS: ReadonlyArray<{
  x: number;
  y: number;
  z: number;
  floor: number;
  period: number;
}> = [
  // The corroded flange where the main dips under the beam.
  { x: F1.x + 0.02, y: F1_DIP - 0.15, z: -2.6, floor: 0, period: 2.3 },
  // The snapped riser's stub.
  { x: LAB_RISERS.x + 0.07, y: LAB_RISERS.snap - 0.02, z: LAB_RISERS.z[1] + 0.05, floor: 0, period: 1.4 },
  // The torn hose hanging inside the tube, onto the plinth.
  { x: LAB_TUBE.x - 0.12, y: 1.18, z: LAB_TUBE.z + 0.18, floor: 0.53, period: 2.9 },
];

/**
 * One impression in the trail out of the breach (VenomBreach draws it from
 * a set of shaped prints): where, which way the creature was heading (the
 * game's yaw: forward is (-sin, -cos)), which foot, which print shape (0, 1
 * ordinary, 2 a heavy stumble that cracked the floor; 3 claws dragged), how
 * big, and whether Venom still lies in it.
 */
export interface LabPrint {
  x: number;
  z: number;
  yaw: number;
  left: boolean;
  shape: 0 | 1 | 2 | 3;
  scale: number;
  residue: boolean;
}

/**
 * The trail: something huge walking out of the spill toward the way out,
 * an uneven stride (a stumble two steps on, short steps after it, then
 * long ones), the line drifting; it steers round the fallen beam's pieces.
 * Its first steps carry Venom out of the pool; it dries off after.
 */
export const LAB_PRINTS: readonly LabPrint[] = (() => {
  const path: Array<[number, number]> = [
    [31.3, 1.25],
    [30.0, 0.3],
    [28.6, -0.55],
    [27.2, -0.95],
    [25.7, -1.25],
    [24.8, -2.6],
    [24.4, -4.4],
    [24.3, -5.8],
  ];
  const lengths = path.slice(1).map((p, k) =>
    Math.hypot(p[0] - path[k][0], p[1] - path[k][1]),
  );
  const total = lengths.reduce((a, b) => a + b, 0);
  /** A point and the heading (dx, dz) at distance s along the path. */
  const along = (s: number): [number, number, number, number] => {
    let left = Math.min(s, total - 1e-3);

    for (let k = 0; k < lengths.length; k++) {
      if (left <= lengths[k]) {
        const t = left / lengths[k];
        const [ax, az] = path[k];
        const [bx, bz] = path[k + 1];

        return [
          ax + (bx - ax) * t,
          az + (bz - az) * t,
          (bx - ax) / lengths[k],
          (bz - az) / lengths[k],
        ];
      }

      left -= lengths[k];
    }

    const [ax, az] = path[path.length - 1];

    return [ax, az, 0, -1];
  };
  // Step lengths (m) and the odd turn of the foot: uneven on purpose.
  const strides = [0.2, 0.95, 0.75, 1.3, 0.55, 0.7, 1.25, 1.05, 0.85, 1.35, 1.0, 0.9];
  const turns = [0.12, -0.05, 0.22, -0.1, 0.06, 0.16, -0.08, 0.1, -0.02, 0.14, 0.04, -0.06];
  const spread = [0.2, 0.17, 0.28, 0.15, 0.24, 0.21, 0.18, 0.26, 0.19, 0.22, 0.2, 0.17];
  const prints: LabPrint[] = [];
  let s = 0;

  strides.forEach((stride, k) => {
    s += stride;

    if (s > total) return;

    const [x, z, dx, dz] = along(s);
    const left = k % 2 === 0;
    // The foot to its side of the line, toes turned a little out.
    const side = (left ? -1 : 1) * spread[k];
    const heading = Math.atan2(-dx, -dz);
    const stumble = k === 3 || k === 7;

    prints.push({
      x: x + -dz * side,
      z: z + dx * side,
      yaw: heading + (left ? 1 : -1) * 0.08 + turns[k],
      left,
      shape: stumble ? 2 : k === 4 ? 3 : ((k % 3) % 2) as 0 | 1,
      scale: stumble ? 1.12 : 1.0 + (k % 3) * 0.03,
      residue: k < 3 || k === 3,
    });
  });

  return prints;
})();

/** The red chemical drums (VenomBreach puts their labels on). */
export const LAB_DRUMS: ReadonlyArray<{ x: number; z: number }> = [
  { x: 31.56, z: 4.62 },
  { x: 31.54, z: 5.3 },
  // By the processing corner, north of the column's drums.
  { x: 33.25, z: -4.35 },
];

const STEEL = 0x4a5048;
const STEEL_DARK = 0x2c3130;
const STEEL_BARE = 0x7d837c;
const FRAME = 0x2c332f;
const PLINTH = 0x343c38;
const RUST = 0x5e3420;
const RUST_DEEP = 0x40241a;
const BLOOM = 0x7e8a76;
const BLACK = 0x15171a;
/** Faded warning paint (bright yellow is kept for what can be searched). */
const HAZARD = 0x6f6a4e;
const PIPE = 0x59606a;
const LAGGING = 0x8b8676;
const LAGGING_DIRTY = 0x5e5a4e;
const CABLE = 0x1a1c1f;
const HOSE = 0x232624;
const COPPER = 0x8a5a2a;
const DESK_GREY = 0x4a504c;
const DESK_TOP = 0x3d4240;
const BEIGE = 0x8a8470;
const BEIGE_DARK = 0x5e5a4c;
const PCB = 0x1f4a2a;
const DRUM_RED = 0xa8301c;
const VENOM_DEEP = 0x1d4a24;

/** A pipe (or a cable, `soft`) from a to b. */
function seg(
  p: Pieces,
  a: V3,
  b: V3,
  d: number,
  color: number,
  soft = false,
): void {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const dz = b[2] - a[2];
  const length = Math.hypot(dx, dy, dz);

  if (length < 1e-4) return;

  const ry = Math.atan2(-dz, dx);
  const rz = Math.asin(Math.max(-1, Math.min(1, dy / length)));
  const mx = (a[0] + b[0]) / 2;
  const my = (a[1] + b[1]) / 2;
  const mz = (a[2] + b[2]) / 2;

  if (soft) {
    p.cable(mx, my, mz, length + 0.012, d, color, ry, rz);
  } else {
    p.bar(mx, my, mz, length, d, color, ry, rz);
  }
}

/** A run through the points; a fat collar at each bend of a rigid pipe. */
function run(
  p: Pieces,
  points: V3[],
  d: number,
  color: number,
  soft = false,
  joint = color,
): void {
  for (let k = 1; k < points.length; k++) {
    seg(p, points[k - 1], points[k], d, color, soft);

    if (!soft && k < points.length - 1) {
      const [x, y, z] = points[k];

      p.bar(x, y, z, d * 1.35, d * 1.35, joint);
    }
  }
}

/** A cable from a to b sagging by `sag` in the middle. */
function droop(
  p: Pieces,
  a: V3,
  b: V3,
  sag: number,
  d: number,
  color: number,
  steps = 8,
): void {
  const at = (t: number): V3 => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t),
    a[2] + (b[2] - a[2]) * t,
  ];
  const points: V3[] = [];

  for (let i = 0; i <= steps; i++) points.push(at(i / steps));

  run(p, points, d, color, true);
}

/** A cable lying on the floor through (x, z) points, a hair over it. */
function floorCable(
  p: Pieces,
  points: Array<[number, number]>,
  d: number,
  color: number,
): void {
  run(
    p,
    points.map(([x, z]): V3 => [x, d / 2 + 0.004, z]),
    d,
    color,
    true,
  );
}

/** Frayed copper out of a cut cable's end at (x, y, z), pointing along `a`. */
function frayed(p: Pieces, x: number, y: number, z: number, a: number): void {
  for (const [da, len] of [
    [-0.35, 0.05],
    [0.1, 0.07],
    [0.4, 0.045],
  ] as const) {
    seg(
      p,
      [x, y, z],
      [x + Math.cos(a + da) * len, y + 0.01, z + Math.sin(a + da) * len],
      0.006,
      COPPER,
      true,
    );
  }
}

/** A plate on a round body's side (radius r about cx, cz) at angle a, `bottom` up. */
function onRound(
  p: Pieces,
  cx: number,
  cz: number,
  r: number,
  a: number,
  bottom: number,
  w: number,
  h: number,
  color: number,
  out = 0.004,
): void {
  p.box(
    cx + Math.cos(a) * (r + out),
    bottom,
    cz + Math.sin(a) * (r + out),
    w,
    h,
    0.008,
    color,
    -a - Math.PI / 2,
  );
}

/** A round gauge facing along angle `a` (x = cos, z = sin) at (x, y, z). */
function gauge(p: Pieces, x: number, y: number, z: number, a: number): void {
  const ry = -a;

  p.bar(x, y, z, 0.035, 0.12, RUST_DEEP, ry);
  p.bar(
    x + Math.cos(a) * 0.019,
    y,
    z + Math.sin(a) * 0.019,
    0.004,
    0.095,
    0x9a9686,
    ry,
  );
  // The needle, hard over (it read the pressure as the glass went).
  p.box(
    x + Math.cos(a) * 0.024,
    y - 0.004,
    z + Math.sin(a) * 0.024,
    0.003,
    0.006,
    0.04,
    BLACK,
    -a - Math.PI / 2,
    0,
    0.9,
  );
}

/** A hand wheel on a stem facing angle `a`. */
function wheel(p: Pieces, x: number, y: number, z: number, a: number): void {
  const ry = -a;

  p.bar(x, y, z, 0.12, 0.03, STEEL_BARE, ry);
  for (const t of [Math.PI / 4, -Math.PI / 4]) {
    p.box(
      x + Math.cos(a) * 0.07,
      y - 0.01,
      z + Math.sin(a) * 0.07,
      0.02,
      0.2,
      0.02,
      0x2e3a30,
      -a - Math.PI / 2,
      0,
      t,
    );
  }
  p.bar(
    x + Math.cos(a) * 0.07,
    y,
    z + Math.sin(a) * 0.07,
    0.025,
    0.22,
    0x2e3a30,
    ry,
  );
}

/**
 * The whole tube (LAB_TANK), in the chamber's own terms: the burst one's twin,
 * every part of it where it was built. A plinth with its hazard band and bolt
 * ring, the collar, six straight posts and five whole bands, the top ring with
 * every bolt, the cap square on its mounts and the neck up into the hall's
 * main. Inside, the spine at its back with its restraints open and empty, two
 * feed hoses down from the cap, and the sparger ring on its floor that keeps
 * the Venom stirring. On the plinth's front: a sample valve, a gauge reading
 * normal and a level tag. Its body's box is LAB_TANK_BOX. VenomTank draws the
 * glass and the Venom in it.
 */
function furnishVenomTank(p: Pieces): void {
  const random = rng(7311);
  const T = LAB_TANK;
  const ring = (a: number, r: number, y: number): V3 => [
    T.x + Math.cos(a) * r,
    y,
    T.z + Math.sin(a) * r,
  ];
  const pr = T.plinth.r;
  /** The side toward the room (north), where its fittings face. */
  const front = T.back + Math.PI;

  // ---- The plinth: the foot ring, the drum, its rim, the hazard band (worn
  // in only a few places) and the bolts round its top.
  p.post(T.x, 0, T.z, 0.05, pr * 2 + 0.08, RUST_DEEP);
  p.post(T.x, 0.05, T.z, T.plinth.h - 0.05, pr * 2, PLINTH);
  p.post(T.x, T.plinth.h - 0.03, T.z, 0.03, pr * 2 + 0.03, FRAME);

  for (let k = 0; k < 30; k++) {
    if (random() < 0.1) continue;

    onRound(
      p,
      T.x,
      T.z,
      pr,
      (k / 30) * Math.PI * 2,
      0.14,
      ((Math.PI * 2 * pr) / 30) * 0.98,
      0.09,
      k % 2 ? BLACK : HAZARD,
    );
  }

  for (let k = 0; k < 16; k++) {
    const [x, , z] = ring((k / 16) * Math.PI * 2 + 0.1, pr - 0.07, 0);

    p.post(x, T.plinth.h, z, 0.03, 0.045, k % 7 ? STEEL_BARE : RUST);
  }

  for (const a of [0.9, 2.3, 3.9, 5.2]) {
    onRound(p, T.x, T.z, pr, a, 0.08, 0.03, 0.2, RUST_DEEP, 0.006);
  }

  // ---- The collar, the top ring and the cap, all square; the neck up into
  // the main, with its flange.
  p.post(T.x, T.plinth.h, T.z, 0.12, T.collar * 2, STEEL);
  p.post(T.x, T.plinth.h + 0.1, T.z, 0.025, T.collar * 2 + 0.03, FRAME);
  p.bar(T.x, T.top + 0.06, T.z, 0.12, T.collar * 2, STEEL, 0, Math.PI / 2);
  p.bar(T.x, T.capY + 0.05, T.z, 0.1, 1.5, FRAME, 0, Math.PI / 2);
  p.bar(T.x, T.capY + 0.13, T.z, 0.07, 1.1, STEEL, 0, Math.PI / 2);
  p.bar(T.x, T.capY + 0.19, T.z, 0.06, 0.6, STEEL_DARK, 0, Math.PI / 2);
  // (The main's axis is 0.2 over its underside, at z 2.6: the neck rises to
  // it and turns along into its side, flanged at both ends.)
  {
    const axisY = MAIN_UNDER + 0.2;
    const mainSide = 2.6 - 0.2;

    p.post(T.x, T.capY + 0.2, T.z, 0.03, 0.34, RUST);
    seg(p, [T.x, T.capY + 0.22, T.z], [T.x, axisY, T.z], 0.2, STEEL);
    p.bar(T.x, axisY, T.z, 0.28, 0.28, STEEL);
    seg(p, [T.x, axisY, T.z], [T.x, axisY, mainSide], 0.2, STEEL);
    p.bar(T.x, axisY, mainSide - 0.02, 0.04, 0.32, RUST, Math.PI / 2);
  }

  for (let k = 0; k < 14; k++) {
    const [x, , z] = ring((k / 14) * Math.PI * 2, T.collar - 0.05, 0);

    p.post(x, T.top + 0.12, z, 0.035, 0.04, k % 5 ? STEEL_BARE : RUST);
  }

  // ---- The frame: six posts, collar to top ring, bolted at their feet.
  const Rp = T.r + 0.09;

  for (let k = 0; k < 6; k++) {
    const [x, , z] = ring(front + Math.PI / 6 + (k * Math.PI) / 3, Rp, 0);

    p.post(x, T.base, z, T.top - T.base, 0.07, FRAME);
    p.post(x, T.plinth.h + 0.12, z, 0.04, 0.11, STEEL_DARK);
  }

  // The bands round it, at the burst one's heights: all whole.
  for (const y of [0.95, 1.5, 2.05, 2.75, T.top - 0.35]) {
    const pts: V3[] = [];

    for (let i = 0; i <= 40; i++) pts.push(ring((i / 40) * Math.PI * 2, Rp + 0.03, y));

    run(p, pts, 0.05, STEEL_DARK, true);
  }

  // ---- Inside: the spine at its back, the restraints on it standing open
  // (the yoke's cuffs, the waist band, the head brace), nobody in them.
  const ux = -Math.cos(T.back);
  const uz = -Math.sin(T.back);
  const tx = -Math.sin(T.back);
  const tz = Math.cos(T.back);
  const spine = ring(T.back, 0.56, 0);
  /** A point from the spine: `f` forward (into the tube), `s` sideways. */
  const at = (f: number, s: number, y: number): V3 => [
    spine[0] + ux * f + tx * s,
    y,
    spine[2] + uz * f + tz * s,
  ];
  /** An open cuff: most of a ring about (c), level, its gap toward `gap`. */
  const cuff = (c: V3, r: number, gap: number, d = 0.03): void => {
    const pts: V3[] = [];

    for (let i = 0; i <= 10; i++) {
      const t = gap + 0.6 + (i / 10) * (Math.PI * 2 - 1.2);

      pts.push([c[0] + Math.cos(t) * r, c[1], c[2] + Math.sin(t) * r]);
    }

    run(p, pts, d, STEEL_BARE, true);
  };

  seg(p, at(0, 0, T.base), at(0, 0, T.top), 0.14, STEEL_DARK);
  seg(p, at(-0.04, 0, T.base), at(-0.04, 0, T.top), 0.2, FRAME, false);
  seg(p, at(0.1, -0.44, 1.98), at(0.1, 0.44, 1.98), 0.06, STEEL_DARK);
  seg(p, at(0, 0, 1.98), at(0.1, 0, 1.98), 0.08, STEEL_DARK);
  cuff(at(0.14, -0.44, 1.98), 0.075, front);
  cuff(at(0.14, 0.44, 1.98), 0.075, front);
  cuff(at(0.3, 0, 1.32), 0.3, front, 0.05);
  cuff(at(0.3, -0.16, T.base + 0.06), 0.08, front);
  cuff(at(0.3, 0.17, T.base + 0.06), 0.08, front);
  seg(p, at(0, -0.1, 2.3), at(0.2, -0.1, 2.3), 0.03, STEEL_DARK);
  seg(p, at(0, 0.1, 2.3), at(0.2, 0.1, 2.3), 0.03, STEEL_DARK);
  cuff(at(0.3, 0, 2.3), 0.17, front, 0.035);

  // Two feed hoses from the cap down to the head brace's back, hanging slack.
  droop(p, at(0.12, -0.14, T.capY - 0.02), at(0.18, -0.1, 2.36), 0.06, 0.045, HOSE, 6);
  droop(p, at(0.12, 0.14, T.capY - 0.02), at(0.18, 0.1, 2.36), 0.09, 0.045, HOSE, 6);

  // The sparger: a perforated ring on the floor of the tube, its feed in
  // through the collar at the back.
  {
    const pts: V3[] = [];

    for (let i = 0; i <= 32; i++) {
      pts.push(ring((i / 32) * Math.PI * 2, T.sparger, T.base + 0.04));
    }

    run(p, pts, 0.03, STEEL_DARK, true);
    seg(p, ring(T.back + 0.5, T.sparger, T.base + 0.04), ring(T.back + 0.5, T.collar + 0.06, T.base + 0.04), 0.03, STEEL_DARK);
  }

  // ---- On the plinth's front: the sample valve (a stub with its wheel), a
  // gauge on a short stem off the collar, a level tag and a hazard plate.
  {
    const [vx, , vz] = ring(front, pr + 0.06, 0);

    seg(p, ring(front, pr - 0.05, 0.22), [vx, 0.22, vz], 0.05, STEEL);
    wheel(p, vx + Math.cos(front) * 0.02, 0.22, vz + Math.sin(front) * 0.02, front);

    const g = front + 0.45;
    const [gx, , gz] = ring(g, T.collar + 0.09, 0);

    seg(p, ring(g, T.collar - 0.02, T.plinth.h + 0.06), [gx, T.plinth.h + 0.06, gz], 0.025, STEEL_DARK);
    seg(p, [gx, T.plinth.h + 0.06, gz], [gx, T.plinth.h + 0.3, gz], 0.025, STEEL_DARK);
    gauge(p, gx + Math.cos(g) * 0.02, T.plinth.h + 0.36, gz + Math.sin(g) * 0.02, g);
    onRound(p, T.x, T.z, pr, front - 0.4, 0.04, 0.16, 0.08, BEIGE);
    onRound(p, T.x, T.z, pr, front - 0.4, 0.06, 0.1, 0.012, BLACK, 0.007);
    onRound(p, T.x, T.z, T.collar, front - 0.35, T.plinth.h + 0.02, 0.18, 0.08, HAZARD, 0.004);
  }
}

/** A red chemical drum: the usual steel drum, worn, its rims rusted. */
function redDrum(p: Pieces, x: number, z: number): void {
  drum(p, x, z, DRUM_RED);
  onRound(p, x, z, 0.29, 0.6, 0.02, 0.22, 0.12, RUST);
  onRound(p, x, z, 0.29, 2.2, 0.55, 0.12, 0.2, RUST_DEEP);
  onRound(p, x, z, 0.29, -1.0, 0.05, 0.05, 0.35, 0x5a1a14);
}

export function furnishVenomLab(map: MapBuilder): void {
  const p = new Pieces();
  const random = rng(7207);
  const boxes: Array<{
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
    top: number;
    bottom?: number;
    exact: true;
    frame?: FramePart[];
  }> = [];
  const solid = (
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    top: number,
  ): void => {
    boxes.push({ minX, maxX, minZ, maxZ, top, exact: true });
  };

  const T = LAB_TUBE;
  const B = T.breach;
  /** A point at angle a, radius r round the tube, height y. */
  const ring = (a: number, r: number, y: number): V3 => [
    T.x + Math.cos(a) * r,
    y,
    T.z + Math.sin(a) * r,
  ];
  /** How far an angle is from the breach (-pi to pi). */
  const fromBreach = (a: number): number =>
    Math.atan2(Math.sin(a - B), Math.cos(a - B));

  // ================================================== the containment tube
  {
    // ---- The plinth: a steel drum of a base on a rusted foot ring, a
    // hazard band (yellow and black, worn), a ring of bolts, a drain spout.
    const pr = T.plinth.r;

    p.post(T.x, 0, T.z, 0.05, pr * 2 + 0.08, RUST_DEEP);
    p.post(T.x, 0.05, T.z, T.plinth.h - 0.05, pr * 2, PLINTH);
    p.post(T.x, T.plinth.h - 0.03, T.z, 0.03, pr * 2 + 0.03, FRAME);

    for (let k = 0; k < 30; k++) {
      const a = (k / 30) * Math.PI * 2;
      const worn = random() < 0.25;

      if (worn) continue;

      onRound(
        p,
        T.x,
        T.z,
        pr,
        a,
        0.14,
        ((Math.PI * 2 * pr) / 30) * 0.98,
        0.09,
        k % 2 ? BLACK : HAZARD,
      );
    }

    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2 + 0.1;
      const [x, , z] = ring(a, pr - 0.07, 0);

      p.post(x, T.plinth.h, z, 0.03, 0.045, k % 5 ? STEEL_BARE : RUST);
    }

    // Rust weeping down its side, and grime splashed up it.
    for (const a of [0.4, 1.3, 2.9, 4.4, 5.6]) {
      onRound(p, T.x, T.z, pr, a, 0.08, 0.03, 0.24, RUST_DEEP, 0.006);
    }

    // ---- The collar the glass stands in, the top ring, the cap: the cap
    // wrenched a little askew on its mounts by the force from inside.
    p.post(T.x, T.plinth.h, T.z, 0.12, T.collar * 2, STEEL);
    p.post(T.x, T.plinth.h + 0.1, T.z, 0.025, T.collar * 2 + 0.03, FRAME);
    p.bar(T.x, T.top + 0.06, T.z, 0.12, T.collar * 2, STEEL, 0, Math.PI / 2 + 0.025);
    p.bar(T.x, T.capY + 0.05, T.z, 0.1, 1.5, FRAME, 0, Math.PI / 2 + 0.03);
    p.bar(T.x + 0.01, T.capY + 0.13, T.z, 0.07, 1.1, STEEL, 0, Math.PI / 2 + 0.03);
    p.bar(T.x + 0.02, T.capY + 0.19, T.z, 0.06, 0.6, STEEL_DARK, 0, Math.PI / 2 + 0.03);

    // Bolts round the top ring; two sheared, their stubs bright.
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * Math.PI * 2;
      const [x, , z] = ring(a, T.collar - 0.05, 0);
      const sheared = Math.abs(fromBreach(a)) < 0.5;

      p.post(
        x,
        T.top + 0.12,
        z,
        sheared ? 0.012 : 0.035,
        0.04,
        sheared ? STEEL_BARE : RUST,
      );
    }

    // The neck up into the hall's main (it feeds the tube) with its flange.
    p.post(T.x, T.capY + 0.22, 2.64, 0.06, 0.24, STEEL);
    p.post(T.x, T.capY + 0.2, 2.64, 0.03, 0.34, RUST);

    // ---- The frame: six posts round the glass, top ring to collar. The two
    // either side of the breach are bowed and snapped outward; the rest
    // stand, one of them bent at its foot.
    const Rp = T.r + 0.09;

    for (let k = 0; k < 6; k++) {
      const a = B + Math.PI / 6 + (k * Math.PI) / 3;
      const off = fromBreach(a);

      if (Math.abs(off - Math.PI / 6) < 0.01) {
        // Bowed hard out at chest height, still held at both ends.
        const twist = 0.08;

        run(
          p,
          [
            ring(a, Rp, T.base),
            ring(a + twist * 0.2, Rp + 0.08, 0.95),
            ring(a + twist * 0.6, Rp + 0.42, 1.45),
            ring(a + twist, Rp + 0.3, 1.95),
            ring(a, Rp + 0.02, T.top),
          ],
          0.075,
          FRAME,
          false,
          FRAME,
        );
      } else if (Math.abs(off + Math.PI / 6) < 0.01) {
        // Snapped: a stub at the foot bent out, the upper length hanging
        // from the top ring and swung out over the floor.
        run(
          p,
          [
            ring(a, Rp, T.base),
            ring(a, Rp + 0.03, 0.88),
            ring(a - 0.06, Rp + 0.26, 1.12),
          ],
          0.075,
          FRAME,
        );
        run(
          p,
          [
            ring(a, Rp, T.top),
            ring(a - 0.02, Rp + 0.05, T.top - 0.9),
            ring(a - 0.04, Rp + 0.14, T.top - 1.35),
            ring(a - 0.1, Rp + 0.5, T.top - 1.85),
          ],
          0.075,
          FRAME,
        );
        // The bright metal where it tore.
        p.chunk(...ring(a - 0.06, Rp + 0.27, 1.1), 0.03, STEEL_BARE);
        p.chunk(...ring(a - 0.1, Rp + 0.5, T.top - 1.87), 0.03, STEEL_BARE);
      } else {
        const [x, , z] = ring(a, Rp, 0);

        p.post(x, T.base, z, T.top - T.base, 0.07, FRAME);
        // Feet bolted to the collar.
        p.post(x, T.plinth.h + 0.12, z, 0.04, 0.11, STEEL_DARK);
      }
    }

    // The bands round the frame. The low one is bulged out where the blow
    // landed (pushed out in a smooth swell); the middle one is torn through
    // across the breach, its ends curled out; the high one is whole but for
    // a kink.
    const band = (
      y: number,
      radius: (a: number) => number,
      from: number,
      to: number,
      lift: (a: number) => number = () => 0,
    ): void => {
      const pts: V3[] = [];
      const steps = Math.max(6, Math.round(Math.abs(to - from) / 0.14));

      for (let i = 0; i <= steps; i++) {
        const a = from + ((to - from) * i) / steps;

        pts.push(ring(a, radius(a), y + lift(a)));
      }

      run(p, pts, 0.05, STEEL_DARK, true);
    };

    band(
      0.95,
      (a) => Rp + 0.03 + 0.32 * Math.exp(-((fromBreach(a) / 0.5) ** 2)),
      0,
      Math.PI * 2,
    );
    band(
      1.5,
      (a) => {
        const o = Math.abs(fromBreach(a));

        return Rp + 0.03 + (o < 1.25 ? (1.25 - o) * 0.7 : 0);
      },
      B + 0.75,
      B + Math.PI * 2 - 0.75,
      (a) => {
        const o = Math.abs(fromBreach(a));

        return o < 1.2 ? -(1.2 - o) * 0.5 : 0;
      },
    );
    band(
      2.05,
      (a) => Rp + 0.03 + 0.06 * Math.exp(-((fromBreach(a) / 0.3) ** 2)),
      0,
      Math.PI * 2,
    );
    // (The tall glass's upper bands, above where anything reached: whole.)
    for (const y of [2.75, T.top - 0.35]) {
      band(y, () => Rp + 0.03, 0, Math.PI * 2);
    }

    // ---- Inside: the spine at the back the subject stood against, the
    // restraints on it torn open, the head brace and the feed hoses.
    const ab = B + Math.PI;
    const ux = -Math.cos(ab);
    const uz = -Math.sin(ab);
    const tx = -Math.sin(ab);
    const tz = Math.cos(ab);
    const spine = ring(ab, 0.56, 0);
    /** A point from the spine: `f` forward (into the tube), `s` sideways. */
    const at = (f: number, s: number, y: number): V3 => [
      spine[0] + ux * f + tx * s,
      y,
      spine[2] + uz * f + tz * s,
    ];

    seg(p, at(0, 0, T.base), at(0, 0, T.top), 0.14, STEEL_DARK);
    seg(p, at(-0.04, 0, T.base), at(-0.04, 0, T.top), 0.2, FRAME, false);

    /** A cuff: a ring about `axis` (radians in the floor plane) broken open. */
    const cuff = (
      c: V3,
      vertical: boolean,
      axisA: number,
      gapAt: number,
      r = 0.075,
    ): void => {
      const pts: V3[] = [];

      for (let i = 0; i <= 9; i++) {
        const t = gapAt + 0.7 + (i / 9) * (Math.PI * 2 - 1.4);

        if (vertical) {
          // In the plane of the vertical and the direction across `axisA`.
          const hx = -Math.sin(axisA);
          const hz = Math.cos(axisA);

          pts.push([
            c[0] + hx * Math.cos(t) * r,
            c[1] + Math.sin(t) * r,
            c[2] + hz * Math.cos(t) * r,
          ]);
        } else {
          pts.push([c[0] + Math.cos(t) * r, c[1], c[2] + Math.sin(t) * r]);
        }
      }

      run(p, pts, 0.03, STEEL_BARE, true);
    };

    // The yoke for the arms at shoulder height, its cuffs at the ends; the
    // one on the breach side wrenched round and hanging by its hinge.
    seg(p, at(0.1, -0.44, 1.98), at(0.1, 0.44, 1.98), 0.06, STEEL_DARK);
    seg(p, at(0, 0, 1.98), at(0.1, 0, 1.98), 0.08, STEEL_DARK);
    cuff(at(0.14, -0.44, 1.98), true, Math.atan2(tz, tx), 1.2);
    cuff(at(0.2, 0.42, 1.74), true, Math.atan2(tz, tx) + 0.6, -0.4);
    seg(p, at(0.12, 0.44, 1.96), at(0.18, 0.43, 1.8), 0.02, STEEL_BARE);

    // The waist band: a curved strap from the spine, torn open at the front,
    // its two ends hanging.
    {
      const c = at(0.3, 0, 1.32);
      const pts: V3[] = [];

      for (let i = 0; i <= 8; i++) {
        const t = ab + 0.9 + (i / 8) * (Math.PI * 2 - 1.8);

        pts.push([c[0] - Math.cos(t) * 0.3, 1.32, c[2] - Math.sin(t) * 0.3]);
      }

      run(p, pts, 0.05, 0x2a2620, true);
      seg(p, pts[0], [pts[0][0], 1.05, pts[0][2]], 0.045, 0x2a2620, true);
      seg(p, pts[8], [pts[8][0] + 0.05, 1.12, pts[8][2]], 0.045, 0x2a2620, true);
    }

    // Ankle cuffs on the plinth, both burst.
    cuff(at(0.3, -0.16, T.base + 0.06), false, 0, 0.8, 0.08);
    cuff(at(0.3, 0.17, T.base + 0.06), false, 0, 2.6, 0.08);

    // The head brace: a halo on two rods from the spine, broken open.
    seg(p, at(0, -0.1, 2.3), at(0.2, -0.1, 2.3), 0.03, STEEL_DARK);
    seg(p, at(0, 0.1, 2.3), at(0.2, 0.1, 2.3), 0.03, STEEL_DARK);
    {
      const c = at(0.3, 0, 2.3);
      const pts: V3[] = [];

      for (let i = 0; i <= 10; i++) {
        const t = ab + 0.8 + (i / 10) * (Math.PI * 2 - 1.6);

        pts.push([c[0] - Math.cos(t) * 0.17, 2.3, c[2] - Math.sin(t) * 0.17]);
      }

      run(p, pts, 0.035, STEEL_BARE, true);
    }

    // The feed hoses: from the cap to the back of the head brace. One still
    // reaches it; one hangs torn off; one was dragged out through the breach
    // and lies across the plinth and out on the floor, its end in the spill.
    droop(p, at(0.12, -0.12, T.capY - 0.02), at(0.18, -0.1, 2.36), 0.05, 0.045, HOSE, 4);
    run(
      p,
      [
        at(0.12, 0.14, T.capY - 0.02),
        at(0.28, 0.2, 2.1),
        at(0.46, 0.18, 1.6),
        [LAB_DRIPS[2].x, 1.22, LAB_DRIPS[2].z],
      ],
      0.045,
      HOSE,
      true,
    );
    frayed(p, LAB_DRIPS[2].x, 1.2, LAB_DRIPS[2].z, B);
    run(
      p,
      [
        ring(B + 0.35, 0.45, T.capY - 0.02),
        ring(B + 0.3, 0.6, 1.9),
        ring(B + 0.22, 0.74, 1.1),
        ring(B + 0.2, 0.78, 0.62),
        ring(B + 0.18, 0.9, 0.39),
        ring(B + 0.14, 1.0, 0.25),
        ring(B + 0.12, 1.12, 0.04),
        ring(B + 0.0, 1.55, 0.04),
        ring(B - 0.18, 1.95, 0.04),
        ring(B - 0.12, 2.25, 0.04),
      ],
      0.05,
      HOSE,
      true,
    );
    frayed(p, ...ring(B - 0.12, 2.27, 0.05), B);

    // ---- The junction box on the plinth's west side, its lid torn off and
    // the cables ripped out of it, cut ends on the floor.
    {
      const a = Math.PI + 0.05;
      const [jx, , jz] = ring(a, T.plinth.r + 0.06, 0);

      p.box(jx, 0.06, jz, 0.12, 0.24, 0.3, 0x3a4048);
      p.box(jx - 0.065, 0.08, jz, 0.008, 0.2, 0.26, BLACK);
      // The lid, on the floor.
      p.box(jx - 0.45, 0, jz - 0.25, 0.28, 0.012, 0.22, 0x3a4048, 0.7);

      for (const [dz, ex, ez] of [
        [-0.08, jx - 0.6, jz - 0.32],
        [0.0, jx - 0.75, jz + 0.12],
        [0.08, jx - 0.48, jz + 0.35],
      ] as const) {
        run(
          p,
          [
            [jx - 0.07, 0.2, jz + dz],
            [jx - 0.16, 0.06, jz + dz],
            [ex, 0.025, ez],
          ],
          0.03,
          CABLE,
          true,
        );
        frayed(p, ex, 0.03, ez, Math.atan2(ez - jz, ex - jx));
      }
    }

    // A camera that watched the tube from the main's hanger, its bracket
    // broken: it hangs on its cable over the breach, pointing at the floor.
    {
      const top: V3 = [32.02, MAIN_UNDER, 2.56];
      const cam: V3 = [31.98, MAIN_UNDER - 0.68, 2.3];

      run(p, [top, [32.0, MAIN_UNDER - 0.3, 2.46], [cam[0], cam[1] + 0.14, cam[2]]], 0.02, CABLE, true);
      p.box(cam[0], cam[1], cam[2], 0.1, 0.12, 0.22, 0x3a3e40, 0.3, 0, 1.2);
      p.box(cam[0], cam[1] - 0.06, cam[2] - 0.05, 0.07, 0.05, 0.07, BLACK, 0.3, 0, 1.2);
      p.box(32.02, MAIN_UNDER - 0.18, 2.6, 0.04, 0.16, 0.04, STEEL_DARK, 0, 0.5);
    }

    // The tube stops a body (the whole drum of it, plinth to cap). A thrown
    // grenade, a blast, a line of sight are stopped only by what is really
    // there: the plinth, the cap and the glass, a shell with the breach (and
    // the smaller hole round the side) left open. So a grenade lobbed into
    // the breach goes in, comes off the inside of the glass behind and drops
    // onto the plinth; nothing goes out through the whole glass at the back.
    boxes.push({
      minX: T.x - 0.9,
      maxX: T.x + 0.9,
      minZ: T.z - 0.9,
      maxZ: T.z + 0.9,
      top: T.top + 0.3,
      exact: true,
      frame: tubeFrame(),
    });
  }

  // ================================================ the whole tube, full
  // Sealed glass full of Venom: it stops a body and a shot over its whole
  // drum, plinth to cap.
  furnishVenomTank(p);
  for (const b of LAB_TANK_BODY) boxes.push({ ...b, exact: true });

  // ================================================== the feed main
  // From the facility's upstream through the north wall, along the soffit
  // on hangers, a branch down into the processing tank's head, a sight glass,
  // a gate valve; it dips under the extension's beam (a corroded flange at
  // the low elbow weeps Venom), runs on lagged (the lagging torn), and drops
  // into the tube's cap.
  {
    const y = F1.y;
    const x = F1.x;
    const d = F1.d;
    const dip = F1_DIP;
    const capZ = T.z - 0.68;

    run(
      p,
      [
        [x, y, -7.17],
        [x, y, -2.78],
        [x, dip, -2.78],
        [x, dip, -1.84],
        [x, y, -1.84],
        [x, y, capZ],
        [T.x, y, capZ],
        [T.x, T.capY + 0.1, capZ],
      ],
      d,
      PIPE,
      false,
      STEEL_DARK,
    );

    // The wall flange, and flanges along it.
    p.bar(x, y, -7.15, 0.05, d * 1.9, RUST_DEEP, Math.PI / 2);

    for (const z of [-6.0, -3.6, 0.9]) {
      p.bar(x, y, z, 0.045, d * 1.7, STEEL_DARK, Math.PI / 2);
      p.chunk(x + 0.05, y - d * 0.75, z + 0.02, 0.03, BLOOM);
    }

    // The low elbow's flange, crusted and weeping green.
    p.bar(x, dip, -2.6, 0.06, d * 1.8, RUST, Math.PI / 2);
    p.chunk(x + 0.08, dip - 0.15, -2.58, 0.05, BLOOM);
    p.chunk(x - 0.06, dip - 0.17, -2.62, 0.04, VENOM_DEEP);
    p.box(x, dip - d * 0.95 - 0.08, -2.58, 0.06, 0.08, 0.02, VENOM_DEEP);

    // Hangers: flat straps from the soffit with a clamp under the pipe.
    for (const z of [-6.6, -5.2, -3.9, -1.3, 0.2, 1.4]) {
      p.box(x, y + d / 2, z, 0.04, CEIL - y - d / 2, 0.05, STEEL_DARK);
      p.box(x, y - d / 2 - 0.02, z, d + 0.06, 0.025, 0.06, STEEL_DARK);
      p.box(x, CEIL - 0.04, z, 0.16, 0.04, 0.12, RUST_DEEP);
    }

    for (const xx of [31.8]) {
      p.box(xx, y + d / 2, capZ, 0.05, CEIL - y - d / 2, 0.04, STEEL_DARK);
    }

    // The branch down into the tank's head.
    const tx = VENOM_TANK.x;
    const tz = VENOM_TANK.z + 0.28;

    run(
      p,
      [
        [x, y, tz],
        [tx, y, tz],
        [tx, VENOM_TANK.h + 0.09, tz],
      ],
      0.12,
      PIPE,
      false,
      STEEL_DARK,
    );
    p.post(tx, VENOM_TANK.h + 0.06, tz, 0.06, 0.22, RUST);
    const valveY = (y + VENOM_TANK.h) / 2;

    p.post(tx, valveY - 0.08, tz, 0.16, 0.16, STEEL_DARK);
    wheel(p, tx, valveY, tz + 0.1, Math.PI / 2);

    // The gate valve on the main, its wheel on a stem hanging under it.
    p.box(x, y - 0.17, -0.55, 0.16, 0.34, 0.24, STEEL_DARK);
    p.post(x, y - 0.4, -0.55, 0.24, 0.035, STEEL_BARE);
    p.bar(x, y - 0.42, -0.55, 0.025, 0.3, 0x2e3a30, 0, Math.PI / 2);
    gauge(p, x - 0.13, y - 0.05, 0.55, Math.PI);

    // Lagging from the dip to the tube, wrapped and strapped, torn open over
    // a length with a flap hanging and the insulation showing.
    for (const [z0, z1, c] of [
      [-1.7, -0.75, LAGGING_DIRTY],
      [-0.35, 0.75, LAGGING],
      [1.05, capZ - 0.15, LAGGING_DIRTY],
    ] as const) {
      p.cable(x, y, (z0 + z1) / 2, z1 - z0, d + 0.08, c, Math.PI / 2);

      for (let z = z0 + 0.1; z < z1; z += 0.28) {
        p.bar(x, y, z, 0.014, d + 0.09, STEEL_BARE, Math.PI / 2);
      }
    }

    p.box(x + 0.1, y - 0.42, -0.25, 0.02, 0.36, 0.18, LAGGING_DIRTY, 0.2, 0.25, 0.1);
    p.chunk(x, y - 0.17, -0.7, 0.05, 0xb0a888);
    p.chunk(x + 0.06, y - 0.14, -0.38, 0.045, 0xa09878);
  }

  // ================================================== the risers behind it
  // Two risers from the floor up into a short header off the hall's main:
  // each with a branch into the plinth. The first has a valve, a gauge and a
  // sight glass; the second was hit by the frame as it burst and snapped: its
  // stub leaks, the header's elbow is an open end, the broken length lies
  // between the tube and the fallen slab.
  {
    const R = LAB_RISERS;
    const [z1, z2] = R.z;

    for (const z of R.z) {
      p.post(R.x, 0, z, 0.04, R.d * 2, RUST_DEEP);
      // The branch into the plinth, flanged.
      seg(p, [R.x, 0.2, z], [T.x + 0.82, 0.2, z], 0.1, PIPE);
      p.bar(R.x - 0.2, 0.2, z, 0.04, 0.19, STEEL_DARK);
    }

    // The first: whole, floor to header.
    p.post(R.x, 0, z1, R.header, R.d, PIPE);
    p.post(R.x, 1.05, z1, 0.22, 0.24, STEEL_DARK);
    wheel(p, R.x + 0.13, 1.16, z1, 0);
    gauge(p, R.x, 1.48, z1 - 0.12, -Math.PI / 2);
    p.box(R.x, 1.25, z1 - 0.12, 0.08, 0.1, 0.06, STEEL_DARK);
    // The sight glass's flanges (the glass and fluid are VenomBreach's).
    for (const dy of [-0.2, 0.2]) {
      p.bar(R.x, 1.98 + dy, z1, 0.04, R.d * 1.6, STEEL_DARK, 0, Math.PI / 2);
    }

    // The second: a stub with a torn top, bent off line.
    p.post(R.x, 0, z2, 1.3, R.d, PIPE);
    seg(p, [R.x, 1.3, z2], [R.x + 0.06, R.snap, z2 + 0.05], R.d, PIPE);
    p.chunk(R.x + 0.07, R.snap - 0.02, z2 + 0.06, 0.05, STEEL_BARE);
    p.chunk(R.x + 0.04, R.snap - 0.06, z2 + 0.02, 0.04, VENOM_DEEP);

    // The header and the tee up into the main.
    run(
      p,
      [
        [R.x, R.header, z1],
        [R.x, R.header, 2.6],
        [R.x, MAIN_UNDER + 0.02, 2.6],
      ],
      R.d,
      PIPE,
      false,
      STEEL_DARK,
    );
    seg(p, [R.x, R.header, 2.6], [R.x, R.header, z2 - 0.18], R.d, PIPE);
    seg(
      p,
      [R.x, R.header, z2 - 0.18],
      [R.x + 0.05, R.header - 0.32, z2 - 0.05],
      R.d,
      PIPE,
    );
    p.chunk(R.x + 0.05, R.header - 0.34, z2 - 0.04, 0.045, STEEL_BARE);

    // The broken length, lying in the gap between tube and slab.
    p.bar(33.25, 0.1, 3.86, 0.9, R.d, PIPE, 0.25);
    p.chunk(33.66, 0.04, 3.75, 0.05, STEEL_BARE);

    solid(R.x - 0.12, R.x + 0.16, z1 - 0.12, z2 + 0.12, R.header);
  }

  // ================================================== the observation desk
  {
    const D = LAB_DESK;
    const cx = (D.x0 + D.x1) / 2;
    const cz = (D.z0 + D.z1) / 2;

    // A steel office desk: the top, a modesty panel at the back, four legs,
    // a drawer pedestal at the east end (a drawer pulled out and dropped).
    p.box(cx, D.top - 0.04, cz, D.x1 - D.x0, 0.04, D.z1 - D.z0, DESK_TOP);
    p.box(cx, D.top - 0.07, cz, D.x1 - D.x0 - 0.04, 0.03, D.z1 - D.z0 - 0.04, DESK_GREY);
    p.box(cx, 0.12, D.z1 - 0.03, D.x1 - D.x0 - 0.08, D.top - 0.2, 0.02, DESK_GREY);

    for (const x of [D.x0 + 0.04, D.x1 - 0.04]) {
      for (const z of [D.z0 + 0.04, D.z1 - 0.04]) {
        p.box(x, 0, z, 0.045, D.top - 0.07, 0.045, DESK_GREY);
        p.box(x, 0, z, 0.06, 0.06, 0.06, RUST_DEEP);
      }
    }

    p.box(D.x1 - 0.25, 0.04, cz, 0.42, D.top - 0.12, 0.6, DESK_GREY);

    for (const [y, h] of [
      [0.08, 0.24],
      [0.36, 0.16],
    ] as const) {
      p.box(D.x1 - 0.25, y, D.z0 - 0.003, 0.38, h - 0.02, 0.01, 0x535a56);
      p.box(D.x1 - 0.25, y + h - 0.06, D.z0 - 0.012, 0.12, 0.02, 0.012, BLACK);
    }

    // The rack unit in the pedestal's top slot: a box of electronics with a
    // row of lamps (VenomBreach lights two).
    p.box(D.x1 - 0.25, 0.46, D.z0 + 0.02, 0.38, 0.12, 0.04, 0x26292b);

    // The pulled drawer on the floor, papers spilled from it.
    p.box(30.98, 0, 3.12, 0.36, 0.12, 0.42, 0x535a56, 0.5, 0.15);

    // Stains, rust and wear on the top.
    p.box(30.85, D.top + 0.001, 3.72, 0.3, 0.002, 0.22, 0x2a2e2c, 0.4);
    p.box(31.35, D.top + 0.001, 3.62, 0.08, 0.002, 0.06, VENOM_DEEP, 0.1);

    // ---- The monitors (old CRTs): a beige shell, a deep body, a stand.
    for (const m of LAB_MONITORS) {
      const c = Math.cos(m.yaw);
      const s = Math.sin(m.yaw);
      const local = (lx: number, lz: number): [number, number] => [
        m.x + lx * c + lz * s,
        m.z - lx * s + lz * c,
      ];

      if (m.lying) {
        // On its back on the floor: the face up, the body under it.
        p.box(m.x, 0, m.z, m.w, m.d * 0.55, m.h - 0.06, BEIGE_DARK, m.yaw, 0.08);
        p.box(m.x, m.d * 0.5, m.z, m.w, 0.06, m.h, BEIGE, m.yaw, 0.08);
        continue;
      }

      const [sx, sz] = local(0, 0.05);

      p.box(sx, m.bottom - 0.04, sz, 0.22, 0.04, 0.2, BEIGE_DARK, m.yaw);
      p.box(sx, m.bottom - 0.01, sz, 0.08, 0.02, 0.08, BEIGE_DARK, m.yaw);

      const [fx, fz] = local(0, -m.d / 2 + 0.03);
      const [bx, bz] = local(0, 0.03);
      const [hx, hz] = local(0, m.d / 2 - 0.06);

      // The front shell: a frame round the screen (bezel bars), the body.
      p.box(fx, m.bottom, fz, m.w, 0.05, 0.06, BEIGE, m.yaw);
      p.box(fx, m.bottom + m.h - 0.04, fz, m.w, 0.04, 0.06, BEIGE, m.yaw);

      for (const side of [-1, 1]) {
        const [ex, ez] = local(side * (m.w / 2 - 0.025), -m.d / 2 + 0.03);

        p.box(ex, m.bottom + 0.05, ez, 0.05, m.h - 0.09, 0.06, BEIGE, m.yaw);
      }

      const [gx, gz] = local(0, -m.d / 2 + 0.05);

      p.box(gx, m.bottom + 0.05, gz, m.w - 0.1, m.h - 0.09, 0.02, 0x0c0f0d, m.yaw);
      p.box(bx, m.bottom + 0.02, bz, m.w - 0.04, m.h - 0.06, m.d * 0.45, BEIGE_DARK, m.yaw);
      p.box(hx, m.bottom + 0.06, hz, m.w * 0.6, m.h * 0.6, 0.14, BEIGE_DARK, m.yaw);
      // A power lamp bezel and the maker's badge on the front.
      const [lx, lz] = local(m.w / 2 - 0.06, -m.d / 2 - 0.002);

      p.box(lx, m.bottom + 0.015, lz, 0.03, 0.015, 0.01, BLACK, m.yaw);
    }

    // The third's shell is cracked and a corner knocked off.
    p.chunk(31.74, 0.98, 3.84, 0.045, BEIGE);
    p.chunk(31.4, 0.79, 3.74, 0.03, BEIGE);

    // ---- The keyboard (in front of the middle screen), its cable; a second
    // keyboard hanging off the edge by its lead.
    p.box(31.06, D.top, 3.66, 0.46, 0.025, 0.17, BEIGE, -0.06, 0, -0.06);

    for (let r = 0; r < 4; r++) {
      p.box(31.06, D.top + 0.024, 3.6 + r * 0.035, 0.42, 0.01, 0.022, BEIGE_DARK, -0.06);
    }

    p.box(30.48, 0.52, D.z0 - 0.06, 0.4, 0.025, 0.15, BEIGE, 0.15, 0, 1.25);
    run(
      p,
      [
        [30.55, D.top, 3.8],
        [30.42, D.top + 0.01, D.z0 + 0.01],
        [30.45, 0.68, D.z0 - 0.04],
      ],
      0.012,
      0x2a2a28,
      true,
    );

    // ---- The control console at the east end: a sloped panel on a box,
    // switches and toggles, a big rotary selector, a meter with its glass
    // broken, a cover plate hanging off and the wiring out of it, an
    // emergency stop (yellow ring, black head) mashed in.
    {
      const C = LAB_CONSOLE;
      const ccx = (C.x0 + C.x1) / 2;
      const slope = Math.atan2(C.y1 - C.y0, C.z1 - C.z0);
      const faceLen = Math.hypot(C.y1 - C.y0, C.z1 - C.z0);
      const faceZ = (C.z0 + C.z1) / 2;
      const faceY = (C.y0 + C.y1) / 2;

      p.box(ccx, D.top, (C.z0 + C.z1) / 2 + 0.03, C.x1 - C.x0, 0.06, C.z1 - C.z0 + 0.06, 0x343a3c);
      p.box(ccx, faceY - 0.02, faceZ, C.x1 - C.x0, 0.04, faceLen, 0x3e4648, 0, 0, slope);
      p.box(ccx, D.top, C.z1 + 0.06, C.x1 - C.x0, C.y1 - D.top + 0.04, 0.12, 0x343a3c);

      // A switch row and toggles on the slope.
      for (let k = 0; k < 6; k++) {
        const x = C.x0 + 0.07 + k * 0.075;

        p.box(x, faceY + 0.005, faceZ - 0.04, 0.03, 0.03, 0.02, BLACK, 0, 0, slope);
        p.box(x, faceY + 0.03, faceZ - 0.04, 0.008, 0.035, 0.008, STEEL_BARE, 0, 0, slope + (k % 3 === 1 ? 0.6 : -0.4));
      }

      p.bar(C.x0 + 0.12, faceY + 0.03, faceZ + 0.05, 0.03, 0.07, BLACK, 0, Math.PI / 2 - slope);
      p.box(C.x0 + 0.12, faceY + 0.05, faceZ + 0.05, 0.01, 0.01, 0.04, STEEL_BARE, 0.6);
      // The meter, its glass gone.
      p.box(C.x0 + 0.3, faceY + 0.004, faceZ + 0.05, 0.12, 0.012, 0.08, 0x9a9686, 0, 0, slope);
      p.box(C.x0 + 0.3, faceY + 0.012, faceZ + 0.05, 0.004, 0.002, 0.06, BLACK, 0.4, 0, slope);
      // The emergency stop.
      p.post(C.x1 - 0.08, faceY - 0.005, faceZ + 0.02, 0.025, 0.08, HAZARD);
      p.post(C.x1 - 0.08, faceY + 0.015, faceZ + 0.02, 0.02, 0.05, BLACK);
      // The cover plate off one side, hanging on its wires.
      p.box(C.x1 + 0.03, 0.48, C.z0 + 0.1, 0.012, 0.22, 0.2, 0x3e4648, 0.2, 0.35);

      for (let k = 0; k < 5; k++) {
        seg(
          p,
          [C.x1 - 0.01, 0.78, C.z0 + 0.06 + k * 0.03],
          [C.x1 + 0.03 + k * 0.01, 0.5 + k * 0.03, C.z0 + 0.12],
          0.008,
          [0x8a2a20, 0x2a5a2a, 0x2a2a28, 0xb09030, 0x2a3a6a][k],
          true,
        );
      }
    }

    // ---- Loose electronics on the desk: two circuit boards (one snapped),
    // a chassis with its lid off, a coil of wire, a mug, a clipboard.
    p.box(30.35 + 0.12, D.top, 3.62, 0.18, 0.008, 0.12, PCB, 0.4);
    p.box(30.72, D.top, 3.6, 0.14, 0.008, 0.1, PCB, -0.3, 0.1);
    p.box(30.69, D.top + 0.008, 3.6, 0.02, 0.012, 0.02, BLACK, -0.3);
    p.box(31.38, D.top, 3.62, 0.06, 0.04, 0.04, 0x2a2d2f, 0.5);
    p.cable(30.98, D.top + 0.012, 3.78, 0.1, 0.025, COPPER, 0.4);
    p.post(30.88, D.top, 3.58, 0.09, 0.07, 0x6a6a5e);

    // ---- Cables: a short tray under the soffit over the desk, fed from the
    // main's hanger; leads down from it into the monitors' backs, two cut
    // and hanging loose.
    p.box(31.1, 3.25, 4.15, 1.7, 0.03, 0.26, STEEL_DARK);
    p.box(31.1, 3.28, 4.03, 1.7, 0.07, 0.02, STEEL_DARK);
    p.box(31.1, 3.28, 4.27, 1.7, 0.07, 0.02, STEEL_DARK);

    for (const x of [30.4, 31.8]) {
      p.box(x, 3.28, 4.15, 0.03, CEIL - 3.28, 0.03, STEEL_DARK);
    }

    for (const [x, endY, endZ, cut] of [
      [30.6, 1.12, 4.22, false],
      [31.1, 1.12, 4.24, false],
      [31.55, 1.05, 4.2, false],
      [30.9, 1.62, 4.05, true],
      [31.35, 1.9, 4.1, true],
    ] as const) {
      droop(p, [x, 3.24, 4.15], [x + 0.04, endY, endZ], 0.06, 0.028, CABLE, 5);

      if (cut) frayed(p, x + 0.04, endY - 0.01, endZ, -Math.PI / 2);
    }

    // Power to the desk: down from the hall main's hanger in a loose drape.
    droop(p, [30.2, MAIN_UNDER, 2.62], [30.35, 0.95, 4.18], 0.15, 0.04, CABLE, 9);

    // ---- The chair, knocked over on its side at the desk's west end.
    {
      const x = 30.1;
      const z = 3.36;

      p.box(x, 0.05, z, 0.46, 0.07, 0.44, 0x2a2c2a, 0.5, Math.PI / 2 - 0.12);
      p.box(x - 0.24, 0.25, z + 0.12, 0.42, 0.06, 0.46, 0x2a2c2a, 0.5, 0.15);
      p.box(x + 0.15, 0.22, z - 0.08, 0.04, 0.04, 0.32, STEEL_DARK, 0.5);

      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2;

        p.box(x + 0.32, 0.24 + Math.cos(a) * 0.2, z - 0.15 + Math.sin(a) * 0.2, 0.03, 0.03, 0.22, STEEL_DARK, 0.5 + a, 0, a);
      }
    }

    // (The fallen chair is low and tucked against the desk: drawn only, so
    // it closes neither the way to the board nor the place at the desk.)
    solid(D.x0, D.x1, D.z0, D.z1, D.top + 0.05);
  }

  // ================================================== the research board's frame
  {
    const R = LAB_BOARD;
    const cx = (R.x0 + R.x1) / 2;

    p.box(cx, R.y0 - 0.04, R.z, R.x1 - R.x0 + 0.08, R.y1 - R.y0 + 0.08, 0.03, 0x2a2420);

    for (const y of [R.y0 - 0.04, R.y1]) {
      p.box(cx, y, R.z - 0.02, R.x1 - R.x0 + 0.08, 0.04, 0.03, 0x4a4a44);
    }

    for (const x of [R.x0 - 0.02, R.x1 + 0.02]) {
      p.box(x, R.y0 - 0.04, R.z - 0.02, 0.04, R.y1 - R.y0 + 0.08, 0.03, 0x4a4a44);
    }

    // A marker tray along its foot, a marker and a rag on it.
    p.box(cx, R.y0 - 0.08, R.z - 0.05, R.x1 - R.x0 - 0.2, 0.02, 0.07, 0x4a4a44);
    p.bar(cx - 0.3, R.y0 - 0.05, R.z - 0.05, 0.12, 0.018, 0x1a3a22);
    p.box(cx + 0.25, R.y0 - 0.06, R.z - 0.05, 0.14, 0.03, 0.05, 0x5a5448, 0.3);
  }

  // ================================================== drums and containers
  for (const d of LAB_DRUMS) {
    redDrum(p, d.x, d.z);
    solid(d.x - 0.31, d.x + 0.31, d.z - 0.31, d.z + 0.31, 0.93);
  }

  // A drum's bung out, Venom waste weeping down its side.
  onRound(p, LAB_DRUMS[0].x, LAB_DRUMS[0].z, 0.29, Math.PI + 0.4, 0.02, 0.06, 0.5, VENOM_DEEP, 0.008);
  // Small containers by them and round the desk: red cans, a carboy, a
  // canister on its side, a gas cylinder fallen over.
  for (const [x, z, h, d, c] of [
    [31.12, 5.42, 0.32, 0.22, 0x8a2a1e],
    [30.88, 5.5, 0.26, 0.18, 0x6a7a6a],
    [34.88, 5.48, 0.3, 0.2, 0x8a2a1e],
  ] as const) {
    p.post(x, 0, z, h, d, c);
    p.post(x, h, z, 0.03, d * 0.4, BLACK);
  }

  p.cable(34.4, 0.1, 4.78, 0.34, 0.2, 0x6a7a6a, 0.4);
  p.cable(29.72, 0.11, 3.72, 0.9, 0.22, 0x4a5a6a, 1.3);
  p.post(29.72 - Math.cos(1.3) * 0.5, 0.06, 3.72 + Math.sin(1.3) * 0.5, 0.1, 0.1, STEEL_BARE);

  // ================================================== on the floor
  // ---- The IV stand that stood by the tube, knocked flat: its pole, the
  // five-spoke foot, the hook, a burst bag with green in it.
  {
    const [x, , z] = [30.55, 0, 0.55];
    const a = 0.4;

    p.bar(x, 0.03, z, 1.8, 0.025, STEEL_BARE, a);
    for (let k = 0; k < 5; k++) {
      const s = (k / 5) * Math.PI * 2;

      p.box(
        x + Math.cos(-a) * 0.92,
        0.02 + Math.max(0, Math.sin(s)) * 0.12,
        z + Math.sin(-a) * 0.92 + Math.cos(s) * 0.14,
        0.025,
        0.025,
        0.28,
        STEEL_DARK,
        a,
        0,
        s,
      );
    }
    p.box(x - Math.cos(-a) * 0.95, 0.01, z - Math.sin(-a) * 0.95, 0.16, 0.025, 0.26, 0x6a8a6a, a + 0.3);
    p.box(x - Math.cos(-a) * 0.95, 0.03, z - Math.sin(-a) * 0.95, 0.1, 0.01, 0.14, VENOM_DEEP, a + 0.3);
  }

  // ---- Bent steel thrown from the frame: a length of the middle band on
  // the floor, a torn plate, sheared bolts; tools left where they fell.
  {
    const pts: V3[] = [];

    for (let i = 0; i <= 6; i++) {
      const a = -0.6 + i * 0.22;

      pts.push([30.3 + Math.cos(a) * 0.55, 0.03, 1.85 + Math.sin(a) * 0.55]);
    }

    run(p, pts, 0.05, STEEL_DARK, true);
    p.box(31.3, 0, 0.35, 0.3, 0.008, 0.2, FRAME, 0.9, 0.05);

    for (let k = 0; k < 6; k++) {
      p.post(31.0 + random() * 1.2, 0, 1.0 + random() * 1.0, 0.03, 0.035, k % 2 ? STEEL_BARE : RUST);
    }

    // A long pry bar and a big spanner.
    p.box(29.95, 0.012, 2.25, 0.9, 0.025, 0.03, 0x3a3e42, 1.1);
    p.box(29.95 + Math.cos(1.1) * 0.46, 0.012, 2.25 - Math.sin(1.1) * 0.46, 0.08, 0.02, 0.04, 0x3a3e42, 0.4);
    p.box(33.25, 0.012, 0.95, 0.42, 0.02, 0.05, 0x6a6e72, -0.5);
    p.box(33.05, 0.012, 1.05, 0.08, 0.025, 0.09, 0x6a6e72, -0.5);
  }

  // ---- Cables and a hose across the floor: a long feed from the desk to
  // the junction box on the column (its end torn out of the box), and a hose
  // from the first riser's foot round the tube into the spill.
  floorCable(
    p,
    [
      [30.34, 3.55],
      [30.02, 2.85],
      [29.85, 2.0],
      [30.15, 1.15],
      [30.75, 0.35],
      [31.35, -0.55],
      [31.72, -1.35],
      [31.9, -1.75],
    ],
    0.05,
    CABLE,
  );
  run(
    p,
    [
      [31.9, 0.025, -1.75],
      [31.92, 0.25, -1.86],
      [31.93, 0.36, -1.98],
    ],
    0.05,
    CABLE,
    true,
  );
  // The junction box on the column's south-west corner, door hanging open.
  p.box(31.88, 0.36, -2.0, 0.12, 0.3, 0.24, 0x3a4048);
  p.box(31.8, 0.38, -1.78, 0.012, 0.26, 0.22, 0x3a4048, 0.9);
  frayed(p, 31.82, 0.5, -1.95, Math.PI);
  floorCable(
    p,
    [
      [LAB_RISERS.x - 0.05, LAB_RISERS.z[0] - 0.12],
      [33.7, 1.55],
      [33.3, 1.25],
      [32.7, 1.32],
      [32.2, 1.05],
      [31.7, 1.25],
      [31.35, 1.55],
    ],
    0.08,
    HOSE,
  );
  // Floor cables from the desk into the plinth's box.
  floorCable(
    p,
    [
      [31.86, 3.7],
      [31.95, 3.35],
      [31.72, 3.0],
      [31.62, 2.9],
    ],
    0.035,
    CABLE,
  );
  floorCable(
    p,
    [
      [31.7, 3.55],
      [31.74, 3.2],
      [31.6, 2.98],
    ],
    0.03,
    0x2a2a26,
  );

  // ---- The floor round the trail: concrete broken out by the heavy steps
  // and thrown aside, grit pushed ahead of the toes. (The prints themselves
  // are VenomBreach's.)
  LAB_PRINTS.forEach((print, k) => {
    const fx = -Math.sin(print.yaw);
    const fz = -Math.cos(print.yaw);
    const heavy = print.shape === 2;
    const count = heavy ? 7 : k % 3 === 1 ? 3 : 0;

    for (let n = 0; n < count; n++) {
      // Thrown forward and to the sides of the toes, a few behind the heel.
      const ahead = n < count - 2 ? 0.25 + random() * 0.35 : -(0.3 + random() * 0.15);
      const across = (random() - 0.5) * (heavy ? 0.8 : 0.5);

      p.chunk(
        print.x + fx * ahead - fz * across,
        0,
        print.z + fz * ahead + fx * across,
        (heavy ? 0.03 : 0.022) + random() * 0.035,
        [0x4b4d51, 0x62646a, 0x3d3f43][n % 3],
        random() * Math.PI,
      );
    }
  });

  map.createFitting("fittings-ruins-venom-lab", 0, p.elements, boxes);

  // ================================================== the floor's marks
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
      id: `decal-room-chamber-lab-${id}`,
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

  // Grime round the tube and the desk; a dark scuffed ring where the
  // subject was dragged in, green stains past the spills' edges, damp.
  decal("grime-tube", T.x, T.z, 2.9, 2.9, 0.2, "dust", 0x151410, 0.42);
  decal("grime-desk", 31.1, 3.9, 2.4, 1.6, 0.0, "dust", 0x151410, 0.38);
  decal("scuff-breach", 31.2, 1.5, 2.6, 1.9, -0.6, "stain", 0x0a0c0a, 0.45);
  decal("stain-spill", 31.3, 1.35, 3.4, 2.4, -0.55, "stain", 0x0a2410, 0.5);
  decal("stain-riser", 33.95, 3.2, 1.0, 0.8, 0.3, "stain", 0x0a2410, 0.45);
  decal("stain-dip", 31.0, -2.55, 0.9, 0.6, 0.4, "stain", 0x0a2410, 0.45);
  decal("stain-drum", 31.0, 4.85, 1.1, 0.7, 0.2, "stain", 0x0a2410, 0.42);
  decal("grime-drums", 31.45, 5.0, 1.4, 1.6, 0.0, "dust", 0x151410, 0.35);
  decal("damp-board", 30.6, 5.3, 2.2, 0.9, 0.0, "stain", 0x040201, 0.35);

  // Smears where a foot slid as it came down (behind it, along the way it
  // went), and a scuffed patch round each stumble.
  LAB_PRINTS.forEach((print, k) => {
    const fx = -Math.sin(print.yaw);
    const fz = -Math.cos(print.yaw);

    if (print.shape === 2 || k % 4 === 1) {
      decal(
        `print-smear-${k}`,
        print.x - fx * 0.42,
        print.z - fz * 0.42,
        0.16,
        0.55,
        // (A decal's turn is about the vertical: its depth runs along it.)
        print.yaw,
        "stain",
        print.residue ? 0x0a2410 : 0x0a0b0a,
        0.4,
      );
    }

    if (print.shape === 2) {
      decal(`print-scuff-${k}`, print.x, print.z, 1.0, 1.0, k, "dust", 0x151410, 0.35);
    }
  });
}
