import type { PartRole, PileElement } from "./ArenaLayout";
import {
  brokenColumn,
  brokenEdgeAt,
  brokenWall,
  type ColumnBreak,
  type DamageKit,
} from "./ConcreteDamage";
import { groundPieces } from "./DebrisGround";
import { Pieces, rng } from "./FittingPieces";
import type { MapBuilder } from "./MapParts";
import { CHAMBER_LIGHT } from "./NightLights";
import { meshExtent } from "./PileMeshes";
import { RUINS_EXIT } from "./RuinsExit";
import { carton, crate, drum, pallet } from "./StorageRoom";

/**
 * The Ruins' chamber: an abandoned underground service hall of a building that
 * was still being fitted out when part of it came down. It is one continuous
 * room under the east wing, entered from the pit's south wall, and it changes
 * shape as it runs south (z -12 to 12):
 *
 *   ENTRY    x 21.7..25.3   z -11.7..-7.5   a narrow vestibule 3.6 m wide
 *            behind the doorway, its low service ceiling half fallen in;
 *   HALL     x 18.3..29.7   z -7.2..5.7     the wide industrial heart, 11.4 m
 *            across: a line of structural columns each side, two deep concrete
 *            beams across the ceiling, the arena's wall on the west (with the
 *            two weakened sections and the vent) and a pilastered east wall
 *            with the switchgear, a cable tray and a boiler unit in its bays;
 *   FAR END  x 20.9..27.1   z 6..11.7       narrowed again: a secured
 *            storage bay (old pallet racking, a workbench, a distribution board).
 *
 * The walking route down the middle (x 22.5 to 26) stays open the whole way.
 * The ceiling is the underside of the wing's floor (a slab 0.3 m thick,
 * y 3.7 to 4), so the deep beams, girders and hanging fittings give it its
 * shape. Everything is set out in world coordinates (x east, z south, y up).
 */

/** The three hollows cut under the wing (outer faces: the walls stand inside them). */
export interface ChamberRect {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export const CHAMBER_HOLLOWS: readonly ChamberRect[] = [
  { id: "chamber-entry", minX: 21.4, maxX: 25.6, minZ: -12, maxZ: -7.5 },
  // (The hall runs east to x 37.4, past the old east edge of the map, x 32.)
  { id: "room-ruins-chamber", minX: 18, maxX: 37.7, minZ: -7.5, maxZ: 6 },
  { id: "chamber-far", minX: 20.6, maxX: 27.4, minZ: 6, maxZ: 12 },
];

const H = 3.7;
/**
 * The chamber's floor, sunk below the ground floor so its rooms are taller
 * (the ceiling, the underside of the wing's floor slab, stays at H): 4.9 m
 * clear. Everything in it is authored on a floor at 0 and moved down by this
 * as it is built (MapBuilder.translateY); what must keep its height in the
 * world (the doorway from the pit, what runs under the slab) is placed that
 * much higher in those terms.
 */
export const CHAMBER_FLOOR = -1.2;
/** The doorway in the pit wall (x span). */
const DOOR = { from: 22.5, to: 24.9 } as const;
/** The hall's inner faces. */
const XW = 18.3;
const XE = 37.4;
/** The structural columns: west line, east line, and the z of each pair. */
const COL_W = 20.6;
const COL_E = 26.9;
const COL_Z = [-6.0, 1.0] as const;
/** The east line's standing column is off the west line's: not a mirrored pair. */
const COL_EAST_Z = -3.1;

/** The two weakened sections of the arena wall (z centres, half widths). */
const WEAK = [
  { z: -3.8, half: 1.3 },
  { z: 3.0, half: 1.3 },
] as const;

/** The prefix of the weak sections' ids (and each carries `weak: true`). */
export const WEAK_WALL_PREFIX = "room-ruins-chamber-wall-weak";

/**
 * The section that is broken through: the blocked exit (see RuinsExit, which
 * sets out its opening, rubble and barrels). Only what is left of the panel
 * round the opening is built here.
 */
const EXIT_SECTION = 0;

/**
 * The vent high in the arena wall, between the weak sections (its height in
 * the chamber's own terms: 2.75 m above the arena's floor).
 */
const VENT = { z: -0.4, y: 2.75 - CHAMBER_FLOOR, w: 1.5, h: 1.1 } as const;

/**
 * The tube fixtures over the chamber (centres; each is 1.6 m long, along
 * z, the way the hall runs): the drawn tubes and the water's reflections of
 * them follow this list (see ChamberGlow). The chamber's lamps are in
 * NightLights, over the stretches whose tubes burn.
 */
export const CHAMBER_TUBES: ReadonlyArray<{
  x: number;
  z: number;
  /** How strongly its tubes still burn (1 as new, 0 dead). */
  glow?: number;
}> = [
  { x: 23.9, z: -9.8, glow: 0.3 },
  // (The two nearest the blocked exit are dead: that end of the hall is dark.)
  { x: 24.3, z: -4.4, glow: 0 },
  { x: 24.3, z: -0.9, glow: 0 },
  { x: 24.3, z: 4.4 },
  { x: 24.0, z: 8.4 },
  // The east extension's: over its two parts.
  { x: 34.0, z: -1.9 },
  { x: 33.6, z: 4.6 },
];
/** The tubes' length and the height of their housings' undersides above the floor. */
export const TUBE_LENGTH = 1.6;

/** What a later feature needs to find about the chamber. */
export const RUINS_CHAMBER = {
  id: "room-ruins-chamber",
  bounds: { minX: 18, maxX: 37.7, minZ: -12, maxZ: 12 },
  floorY: CHAMBER_FLOOR,
  ceiling: H,
  /** The way in, from the pit. */
  doorway: { x: (DOOR.from + DOOR.to) / 2, width: DOOR.to - DOOR.from, z: -12 },
  /**
   * The weakened sections of the arena wall (x 18), north to south. `inside` is
   * a place to stand in the hall by each, `outside` one in the arena.
   */
  weakWalls: WEAK.map((w, i) => ({
    id: `${WEAK_WALL_PREFIX}-${i + 1}`,
    minZ: w.z - w.half,
    maxZ: w.z + w.half,
    wallFaceX: 18,
    // (The exit's heaps reach further out on both sides.)
    inside: { x: XW + (i === EXIT_SECTION ? 2.7 : 1.4), z: w.z },
    outside: { x: i === EXIT_SECTION ? 16.2 : 16.8, z: w.z },
  })),
  /** The vent: the hall side, and the grille on the arena face (a closed route for now). */
  vent: {
    hallSide: { x: XW, y: VENT.y + CHAMBER_FLOOR, z: VENT.z },
    arenaSide: { x: 18, y: VENT.y + CHAMBER_FLOOR, z: VENT.z },
  },
} as const;

/**
 * The far end's storage bay (x 20.9 to 27.1, z 6 to 11.7): where its pieces
 * stand.
 */
export const FAR_STORE = {
  /** The back wall's face, and the deck tops of the rack on it. */
  back: 11.7,
  levels: [0.15, 0.85, 1.55],
  /** One run of racking, two bays (x from a to b), its depth and height. */
  rack: { a: 22.2, b: 24.7, depth: 0.55, top: 2.0 },
  drum: { x: 26.77, z: 11.3 },
  /** Two pallets stacked by the drum (0.8 x 0.6, 0.25 high). */
  pallets: { x: 26.55, z: 10.3 },
  crates: [
    { x: 21.33, z: 10.35, w: 0.72, d: 0.66, h: 0.62 },
    { x: 21.3, z: 9.45, w: 0.58, d: 0.56, h: 0.46 },
  ],
  bench: { x0: 26.42, x1: 27.08, z0: 6.85, z1: 8.65, top: 0.88 },
  board: { z0: 7.1, z1: 7.85, y0: 1.05, y1: 2.05, depth: 0.2 },
} as const;

/**
 * The one intact Venom tube, on the bay's equipment rack (west bay, standing
 * on the middle deck and up through the top deck): its centre, glass radius,
 * the glass's foot and height, and how full it is. VenomVessels draws the
 * glass, the fluid and its bubbles; the steel round it is drawn here.
 */
export const RACK_VENOM_TUBE = {
  x: 22.83,
  z: FAR_STORE.back - FAR_STORE.rack.depth / 2,
  r: 0.12,
  base: FAR_STORE.levels[1] + 0.11,
  height: 1.02,
  fill: 0.5,
} as const;

const TIMBER_OLD = 0x5e4a34;

/** A steel toolbox (base at `bottom`): body, lid line and a carry handle. */
function toolbox(
  p: Pieces,
  x: number,
  bottom: number,
  z: number,
  ry: number,
): void {
  p.box(x, bottom, z, 0.5, 0.19, 0.22, 0x5a2c26, ry);
  p.box(x, bottom + 0.19, z, 0.5, 0.012, 0.225, 0x3a2420, ry);
  p.box(x, bottom + 0.2, z, 0.3, 0.035, 0.03, 0x2a2d32, ry);
}

/**
 * A run of round pipe (or of flexible tubing, `soft`) through the points,
 * a collar at each bend of a rigid pipe.
 */
function run(
  p: Pieces,
  points: Array<[number, number, number]>,
  d: number,
  color: number,
  soft = true,
): void {
  for (let k = 1; k < points.length; k++) {
    const [ax, ay, az] = points[k - 1];
    const [bx, by, bz] = points[k];
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const length = Math.hypot(dx, dy, dz);

    if (length < 1e-4) continue;

    const ry = Math.atan2(-dz, dx);
    const rz = Math.asin(Math.max(-1, Math.min(1, dy / length)));
    const [mx, my, mz] = [(ax + bx) / 2, (ay + by) / 2, (az + bz) / 2];

    if (soft) {
      p.cable(mx, my, mz, length + 0.01, d, color, ry, rz);
    } else {
      p.bar(mx, my, mz, length, d, color, ry, rz);

      if (k < points.length - 1) {
        p.bar(bx, by, bz, d * 1.4, d * 1.4, 0x262b29);
      }
    }
  }
}

/** A small hazard diamond (faded ochre, a black rim and band) facing -z. */
function diamondPlate(
  p: Pieces,
  x: number,
  y: number,
  z: number,
  size: number,
): void {
  p.box(x, y - size * 0.7, z, size, size, 0.004, 0x16171a, Math.PI / 4);
  p.box(x, y - size * 0.62, z - 0.002, size * 0.84, size * 0.84, 0.004, HAZARD, Math.PI / 4);
  p.box(x, y - 0.012, z - 0.004, size * 0.5, size * 0.16, 0.004, 0x16171a);
}

/** A round pressure gauge facing -z: case, an old pale face, a needle. */
function gaugeFront(p: Pieces, x: number, y: number, z: number): void {
  p.bar(x, y, z, 0.035, 0.1, 0x40241a, Math.PI / 2);
  p.bar(x, y, z - 0.019, 0.004, 0.08, 0x8e8a78, Math.PI / 2);
  p.box(x + 0.01, y - 0.004, z - 0.023, 0.035, 0.005, 0.003, 0x15171a, 0, 0.7);
  p.box(x, y + 0.05, z + 0.02, 0.022, 0.05, 0.022, 0x8a8e88);
}

/** A valve's hand wheel facing -z on a short stem. */
function handWheel(p: Pieces, x: number, y: number, z: number): void {
  p.bar(x, y, z + 0.04, 0.08, 0.025, 0x8a8e88, Math.PI / 2);
  p.bar(x, y, z, 0.02, 0.14, 0x2e3a30, Math.PI / 2);
  p.box(x, y - 0.06, z, 0.015, 0.12, 0.015, 0x2e3a30);
  p.box(x, y - 0.007, z, 0.12, 0.015, 0.015, 0x2e3a30);
}

/** A sealed chemical canister: a band, a screwed cap, a faded label. */
function sealedCanister(
  p: Pieces,
  x: number,
  bottom: number,
  z: number,
  d: number,
  h: number,
): void {
  p.post(x, bottom, z, h, d, 0x4a5048);
  p.post(x, bottom + h * 0.55, z, h * 0.18, d + 0.006, 0x7e7650);
  p.post(x, bottom + h, z, 0.03, d * 0.45, 0x262b29);
  p.post(x, bottom + 0.01, z, 0.03, d + 0.004, 0x40241a);
}

const CONCRETE = [0x3d3f43, 0x45474b, 0x4b4d51, 0x36383c, 0x505256, 0x4a4845];
const FRACTURE = [0x62646a, 0x6c6e72, 0x585a60];
const BRICK = [0x6a4033, 0x74483a, 0x58352c, 0x7a5042, 0x4e2c26];
const REBAR = 0x5e3320;
const REBAR_BARE = 0x7a4a2a;
const STEEL = 0x4f5f74;
const STEEL_DARK = 0x353b46;
const PIPE = 0x59606a;
const PIPE_OLD = 0x6a5a48;
const CABLE = 0x1c1e22;
/**
 * Warning paint on the chamber's fixtures, faded to a dull ochre: in the
 * chamber, clean bright yellow is kept for what can be searched (the mission
 * containers' access markings, ACCESS_YELLOW), and nothing else wears it.
 */
const HAZARD = 0x6f6a4e;
const STAIN = 0x2b2622;
const WOOD = [0x6b5338, 0x5a4632, 0x7a6244];

type V3 = [number, number, number];

const put = (
  list: PileElement[],
  shape: PileElement["shape"],
  x: number,
  y: number,
  z: number,
  size: V3,
  turn: V3,
  color: number,
): void => {
  list.push({
    shape,
    x,
    y,
    z,
    sx: size[0],
    sy: size[1],
    sz: size[2],
    rx: turn[0],
    ry: turn[1],
    rz: turn[2],
    color,
  });
};

/** A box whose bottom is at `bottom`. */
const box = (
  list: PileElement[],
  x: number,
  bottom: number,
  z: number,
  size: V3,
  color: number,
  turn: V3 = [0, 0, 0],
): void => put(list, "plank", x, bottom + size[1] / 2, z, size, turn, color);

/** A bar from one point to another: `thick` across, `deep` the other way. */
const between = (
  list: PileElement[],
  a: V3,
  b: V3,
  thick: number,
  color: number,
  deep = thick,
): void => {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const dz = b[2] - a[2];
  const length = Math.hypot(dx, dy, dz);

  put(
    list,
    "plank",
    (a[0] + b[0]) / 2,
    (a[1] + b[1]) / 2,
    (a[2] + b[2]) / 2,
    [length, thick, deep],
    [0, Math.atan2(-dz, dx), Math.asin(dy / length)],
    color,
  );
};

const polyline = (
  list: PileElement[],
  from: V3,
  steps: V3[],
  thick: number,
  color: number,
): V3 => {
  let p = from;

  for (const step of steps) {
    const q: V3 = [p[0] + step[0], p[1] + step[1], p[2] + step[2]];

    between(list, p, q, thick, color);
    p = q;
  }

  return p;
};

interface ChamberBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  top: number;
  bottom?: number;
  exact: true;
}

/** A solid block, in the same terms as the fittings' boxes. */
const solid = (
  list: ChamberBox[],
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  top: number,
): void => {
  list.push({ minX, maxX, minZ, maxZ, top, exact: true });
};

/**
 * What the people who worked in the storage bay left behind: more on the rack
 * and the bench, a trolley and equipment cases against the back wall, the
 * wiring and pipework up the walls and a little litter along them. The middle
 * stays open. All set by hand (no random numbers, so nothing else moves).
 * Returns what stops a body or hangs on a wall.
 */
function dressStoreBay(p: Pieces, ceiling: number): ChamberBox[] {
  const { back, levels, rack, bench } = FAR_STORE;
  const boxes: ChamberBox[] = [];
  const CASE = 0x4c5a48;
  const CASE_WORN = 0x57544c;
  const CABINET = 0x444c54;
  const DARK = 0x262b29;
  const FITTING = 0x8a8e88;
  const PAPER = 0x8e8a76;
  const AMBER = 0x6a4a28;
  const PLASTIC = 0x8c9288;
  const RAG = 0x5a4a3a;
  const SHARD = 0x7f928a;
  const RUSTED = 0x5e3a26;
  /** A loose coil lying flat. */
  const coil = (
    x: number,
    y: number,
    z: number,
    r: number,
    d: number,
    color: number,
  ): void =>
    run(
      p,
      Array.from({ length: 11 }, (_, k): V3 => {
        const a = (k / 10) * Math.PI * 2;

        return [x + Math.cos(a) * r, y, z + Math.sin(a) * r];
      }),
      d,
      color,
    );

  // ---- On the rack: past the tube a taped carton with a tin on it; on the
  // middle deck of the other bay a lidded parts bin, reagent bottles, a
  // plastic can, a spanner and a pair of pliers.
  const deck = levels[1];
  const zMid = back - rack.depth / 2;
  const zf = back - rack.depth;

  carton(p, 22.45, deck, zMid + 0.02, 0.27, 0.3, 0.2, Math.PI + 0.1, 0x6a5638);
  p.post(22.43, deck + 0.204, zMid, 0.08, 0.09, FITTING);

  p.box(24.38, deck, zMid, 0.42, 0.2, 0.34, CASE_WORN, 0.08);
  p.box(24.38, deck + 0.2, zMid, 0.44, 0.03, 0.36, DARK, 0.08);
  p.box(24.4, deck + 0.06, zMid - 0.176, 0.16, 0.08, 0.004, PAPER, 0.08);

  for (const [x, z, h, d] of [
    [23.67, zMid - 0.04, 0.2, 0.09],
    [23.81, zMid + 0.08, 0.15, 0.07],
  ] as const) {
    p.post(x, deck, z, h, d, AMBER);
    p.post(x, deck + h * 0.3, z, h * 0.35, d + 0.004, PAPER);
    p.post(x, deck + h, z, 0.035, d * 0.5, DARK);
  }

  p.box(23.99, deck, zMid + 0.04, 0.14, 0.24, 0.18, PLASTIC, -0.12);
  p.box(23.99, deck + 0.24, zMid + 0.07, 0.04, 0.035, 0.09, PLASTIC, -0.12);
  p.post(23.98, deck + 0.24, zMid - 0.01, 0.04, 0.045, DARK);
  p.box(24.0, deck + 0.07, zMid - 0.055, 0.09, 0.09, 0.004, HAZARD, -0.12);
  p.box(23.72, deck, zf + 0.09, 0.2, 0.012, 0.028, FITTING, 0.4);
  p.box(23.81, deck, zf + 0.052, 0.05, 0.012, 0.055, FITTING, 0.4);
  p.box(24.1, deck, zf + 0.09, 0.15, 0.012, 0.016, 0x6a2a22, 0.25);
  p.box(24.1, deck + 0.004, zf + 0.09, 0.15, 0.012, 0.016, 0x6a2a22, -0.22);

  // ---- A trolley pushed to the back wall beside the rack: a toolbox, a
  // meter with its lead hanging and a flange on top; canisters and a coil of
  // hose on the shelf below.
  const cart = { x: 25.4, z: 11.38, w: 0.86, d: 0.48, top: 0.8 };
  const cx0 = cart.x - cart.w / 2;
  const cx1 = cart.x + cart.w / 2;
  const cz0 = cart.z - cart.d / 2;
  const cz1 = cart.z + cart.d / 2;

  for (const x of [cx0 + 0.03, cx1 - 0.03]) {
    for (const z of [cz0 + 0.03, cz1 - 0.03]) {
      p.post(x, 0.1, z, cart.top - 0.1, 0.035, CABINET);
      p.bar(x, 0.055, z, 0.045, 0.11, DARK, Math.PI / 2);
    }
  }

  for (const y of [0.26, cart.top]) {
    p.box(cart.x, y - 0.025, cart.z, cart.w, 0.025, cart.d, CABINET);

    for (const z of [cz0 + 0.008, cz1 - 0.008]) {
      p.box(cart.x, y, z, cart.w, 0.04, 0.016, DARK);
    }
  }

  for (const z of [cz0 + 0.05, cz1 - 0.05]) {
    p.box(cx1 + 0.04, cart.top + 0.03, z, 0.09, 0.025, 0.025, FITTING);
  }

  p.box(cx1 + 0.085, cart.top + 0.03, cart.z, 0.03, 0.03, cart.d - 0.07, DARK);
  toolbox(p, cart.x - 0.15, cart.top, cart.z + 0.04, 0.1);
  p.box(25.6, cart.top, 11.31, 0.14, 0.07, 0.2, DARK, -0.3);
  p.box(25.6, cart.top + 0.07, 11.33, 0.09, 0.006, 0.07, PAPER, -0.3);
  run(
    p,
    [
      [25.63, 0.84, 11.22],
      [25.7, 0.84, 11.12],
      [25.73, 0.58, 11.1],
      [25.68, 0.43, 11.12],
    ],
    0.012,
    0x6a2a22,
  );
  p.post(25.72, cart.top, 11.5, 0.035, 0.14, FITTING);
  p.post(25.72, cart.top + 0.035, 11.5, 0.004, 0.06, DARK);
  sealedCanister(p, 25.14, 0.26, 11.38, 0.16, 0.3);
  sealedCanister(p, 25.34, 0.26, 11.45, 0.13, 0.22);
  coil(25.62, 0.275, 11.38, 0.13, 0.03, 0x262a26);
  coil(25.61, 0.303, 11.39, 0.11, 0.03, 0x262a26);
  solid(boxes, cx0, cx1 + 0.1, cz0, cz1, 0.86);

  // ---- Two equipment cases stacked in the other back corner, each with a lid
  // seam, steel corners, latches and a stencilled plate.
  const equipmentCase = (
    x: number,
    bottom: number,
    z: number,
    w: number,
    h: number,
    d: number,
    ry: number,
    tone: number,
  ): void => {
    const at = (u: number, v: number): [number, number] => [
      x + u * Math.cos(ry) + v * Math.sin(ry),
      z - u * Math.sin(ry) + v * Math.cos(ry),
    ];

    p.box(x, bottom, z, w, h, d, tone, ry);
    p.box(x, bottom + h * 0.72, z, w + 0.008, 0.012, d + 0.008, DARK, ry);

    for (const u of [-1, 1]) {
      for (const v of [-1, 1]) {
        const [px, pz] = at(u * (w / 2 - 0.018), v * (d / 2 - 0.018));

        p.box(px, bottom, pz, 0.046, h + 0.006, 0.046, DARK, ry);
      }

      const [lx, lz] = at(u * w * 0.24, -d / 2 - 0.007);

      p.box(lx, bottom + h * 0.62, lz, 0.045, 0.08, 0.012, FITTING, ry);
    }

    const [sx, sz] = at(0, -d / 2 - 0.003);

    p.box(sx, bottom + h * 0.22, sz, w * 0.3, h * 0.26, 0.004, PAPER, ry);
    p.box(x, bottom + h, z, w * 0.34, 0.025, 0.035, DARK, ry);
  };

  equipmentCase(21.46, 0, 11.38, 0.74, 0.46, 0.5, 0.05, CASE);
  equipmentCase(21.4, 0.46, 11.4, 0.5, 0.26, 0.36, -0.16, CASE_WORN);
  solid(boxes, 21.07, 21.85, 11.1, 11.66, 0.46);
  solid(boxes, 21.13, 21.68, 11.18, 11.62, 0.74);

  // ---- Wiring across the back wall: a conduit run high up, down to a small
  // panel over the trolley and to a junction box over the cases, whose cable
  // hangs to the floor; a second box by the east corner, its lead cut.
  const high = 2.95;
  const wz = back - 0.04;

  run(
    p,
    [
      [21.55, high, wz],
      [26.9, high, wz],
    ],
    0.05,
    CABINET,
    false,
  );

  for (const x of [21.9, 22.9, 24.0, 25.0, 26.1]) {
    p.box(x, high - 0.035, back - 0.025, 0.05, 0.07, 0.05, DARK);
  }

  run(
    p,
    [
      [25.45, high, wz],
      [25.45, 1.98, wz],
    ],
    0.045,
    CABINET,
    false,
  );
  p.box(25.45, 1.38, back - 0.065, 0.46, 0.6, 0.13, CABINET);
  p.box(25.45, 1.41, back - 0.134, 0.4, 0.54, 0.008, 0x4f5860);
  p.box(25.6, 1.62, back - 0.145, 0.03, 0.1, 0.014, FITTING);
  p.box(25.36, 1.74, back - 0.14, 0.13, 0.1, 0.004, DARK);
  p.box(25.36, 1.752, back - 0.143, 0.1, 0.075, 0.004, PAPER);
  p.box(25.57, 1.81, back - 0.14, 0.08, 0.08, 0.004, HAZARD);

  for (let k = 0; k < 3; k++) {
    p.box(25.38, 1.47 + k * 0.04, back - 0.14, 0.18, 0.01, 0.004, DARK);
  }

  boxes.push({
    minX: 25.22,
    maxX: 25.68,
    minZ: back - 0.15,
    maxZ: back,
    bottom: 1.38,
    top: 1.98,
    exact: true,
  });

  run(
    p,
    [
      [21.55, high, wz],
      [21.55, 2.33, wz],
    ],
    0.045,
    CABINET,
    false,
  );
  p.box(21.55, 2.05, back - 0.06, 0.24, 0.28, 0.12, CABINET);
  p.box(21.55, 2.09, back - 0.123, 0.18, 0.2, 0.006, 0x4f5860);
  run(
    p,
    [
      [21.62, 2.05, 11.62],
      [21.76, 1.5, 11.66],
      [21.74, 0.95, 11.66],
      [21.9, 0.45, 11.62],
      [21.92, 0.02, 11.42],
      [22.0, 0.02, 11.05],
    ],
    0.026,
    0x1c1e22,
  );
  p.box(26.55, high - 0.09, back - 0.05, 0.18, 0.18, 0.1, CABINET);
  run(
    p,
    [
      [26.55, 2.86, 11.62],
      [26.62, 2.4, 11.64],
      [26.54, 2.02, 11.65],
      [26.6, 1.78, 11.6],
    ],
    0.022,
    0x1c1e22,
  );

  // ---- An old service pipe along the east wall, up into the ceiling, with a
  // valve and its hand wheel.
  run(
    p,
    [
      [27.03, ceiling, 8.9],
      [27.03, 2.35, 8.9],
      [27.03, 2.35, back - 0.04],
    ],
    0.09,
    0x6a5a48,
    false,
  );

  for (const z of [9.5, 10.85]) {
    p.box(27.07, 2.28, z, 0.06, 0.14, 0.05, DARK);
  }

  p.post(27.03, 2.28, 10.2, 0.14, 0.13, DARK);
  p.bar(26.95, 2.35, 10.2, 0.1, 0.025, FITTING);
  p.bar(26.9, 2.35, 10.2, 0.018, 0.17, 0x5a2c26);

  // ---- Between the bench and the pallets: stock lengths leaning on the wall,
  // and a bucket with a rag over its rim.
  for (const [x, z, top, tz, d, color] of [
    [26.82, 9.1, 1.55, 9.14, 0.045, 0x6a5a48],
    [26.78, 9.22, 1.3, 9.2, 0.032, FITTING],
    [26.86, 9.33, 1.18, 9.42, 0.05, RUSTED],
  ] as const) {
    run(
      p,
      [
        [x, 0.02, z],
        [27.07, top, tz],
      ],
      d,
      color,
      false,
    );
  }

  solid(boxes, 26.76, 27.1, 9.05, 9.46, 1.2);
  p.post(26.86, 0, 9.74, 0.27, 0.27, 0x4a5048);
  p.post(26.86, 0.25, 9.74, 0.02, 0.29, DARK);
  p.post(26.86, 0.268, 9.74, 0.004, 0.24, 0x101210);
  p.box(26.76, 0.27, 9.7, 0.14, 0.02, 0.12, RAG, 0.5);
  solid(boxes, 26.72, 27.0, 9.6, 9.88, 0.29);

  // ---- On the bench: a motor taken out, a hammer, a rag and a tray of nuts;
  // a coil of wire hung on the pegboard.
  const { top } = bench;

  p.box(26.84, top, 7.4, 0.16, 0.02, 0.22, DARK);
  p.bar(26.84, top + 0.105, 7.4, 0.28, 0.18, CASE_WORN, Math.PI / 2);
  p.bar(26.84, top + 0.105, 7.56, 0.04, 0.13, DARK, Math.PI / 2);
  p.bar(26.84, top + 0.105, 7.62, 0.09, 0.035, FITTING, Math.PI / 2);
  p.box(26.6, top, 7.72, 0.26, 0.025, 0.03, 0x5a4632, 0.9);
  p.box(26.68, top, 7.62, 0.045, 0.045, 0.11, DARK, 0.9);
  p.box(26.58, top, 7.97, 0.16, 0.014, 0.13, RAG, 0.6);
  p.box(26.78, top, 8.1, 0.28, 0.012, 0.2, CABINET, -0.15);

  for (const [x, z] of [
    [26.72, 8.07],
    [26.8, 8.14],
    [26.85, 8.05],
  ] as const) {
    p.chunk(x, top + 0.012, z, 0.035, FITTING);
  }

  run(
    p,
    Array.from({ length: 11 }, (_, k): V3 => {
      const a = (k / 10) * Math.PI * 2;

      return [27.05, 1.32 + Math.sin(a) * 0.1, 7.62 + Math.cos(a) * 0.1];
    }),
    0.022,
    0x1c1e22,
  );

  // ---- Litter along the walls (all flat and low: nothing to trip on): a
  // cable coil under the distribution board, papers, dropped nuts, a bent
  // bracket, a broken reagent bottle, a split slat and a pipe offcut.
  coil(21.38, 0.018, 7.55, 0.2, 0.035, 0x1c1e22);
  coil(21.4, 0.048, 7.52, 0.17, 0.035, 0x1c1e22);
  p.box(21.55, 0.001, 8.0, 0.21, 0.003, 0.29, 0x77725f, 0.5);
  p.box(21.78, 0.003, 7.82, 0.21, 0.003, 0.29, 0x6a6656, -0.3);

  for (const [x, z, size] of [
    [26.2, 7.15, 0.04],
    [26.29, 7.04, 0.03],
    [26.14, 7.31, 0.032],
  ] as const) {
    p.chunk(x, 0, z, size, FITTING);
  }

  p.box(26.2, 0, 8.95, 0.26, 0.02, 0.05, RUSTED, 0.7);
  p.box(26.3, 0, 8.87, 0.05, 0.1, 0.02, RUSTED, 0.7);
  p.bar(25.02, 0.035, 10.88, 0.13, 0.07, AMBER, 0.8);

  for (const [x, z, w, ry] of [
    [24.9, 10.8, 0.07, 0.3],
    [25.13, 10.82, 0.05, 1.4],
    [24.97, 10.98, 0.045, 2.2],
    [25.2, 10.95, 0.03, 0.8],
  ] as const) {
    p.box(x, 0, z, w, 0.008, w * 0.6, SHARD, ry);
  }

  p.box(21.88, 0, 9.88, 0.5, 0.025, 0.09, 0x4e3a28, -0.9);
  p.bar(26.1, 0.028, 9.85, 0.34, 0.055, 0x6a5a48, 1.1);

  return boxes;
}

/** Which wall a piece of damage is on: where its face looks. */
type Face = "W" | "E" | "N" | "S";

export function furnishRuinsChamber(map: MapBuilder, F: number): void {
  const layout = map.build();
  const random = rng(5531);
  const pick = <A>(list: readonly A[]): A =>
    list[Math.floor(random() * list.length)];
  const dress: PileElement[] = [];
  const debris: PileElement[] = [];
  const machines: PileElement[] = [];
  const dressBoxes: ChamberBox[] = [];
  const debrisBoxes: ChamberBox[] = [];
  const machineBoxes: ChamberBox[] = [];
  // The ceiling in the chamber's own terms (its floor at 0): the slab's
  // underside, H in the world, over the sunk floor.
  const ceiling = Math.min(H, F - 0.3) - CHAMBER_FLOOR;
  /** Height of the main across the hall (it hangs from the slab, 0.7 under it). */
  const MAIN_Y = ceiling - 0.7;

  /**
   * The services were set out against the hall's old east wall (x 29.7); the
   * hall now runs EAST_SHIFT further east, so what a section adds between a
   * `mark()` and `moveEast()` is moved that far (drawn pieces and boxes).
   */
  const EAST_SHIFT = XE - 29.7;
  const mark = (): number[] => [
    dress.length,
    machines.length,
    debris.length,
    dressBoxes.length,
    machineBoxes.length,
    debrisBoxes.length,
  ];
  const moveEast = (from: number[]): void => {
    for (const [list, start] of [
      [dress, from[0]],
      [machines, from[1]],
      [debris, from[2]],
    ] as const) {
      for (const e of list.slice(start)) e.x += EAST_SHIFT;
    }

    for (const [list, start] of [
      [dressBoxes, from[3]],
      [machineBoxes, from[4]],
      [debrisBoxes, from[5]],
    ] as const) {
      for (const b of list.slice(start)) {
        b.minX += EAST_SHIFT;
        b.maxX += EAST_SHIFT;
      }
    }
  };

  // ------------------------------------------------------------------ room
  layout.rooms.push({
    id: RUINS_CHAMBER.id,
    name: "Ruins chamber (ground floor hall)",
    kind: "room",
    ...RUINS_CHAMBER.bounds,
    floorY: 0,
    doors: [
      {
        side: "n",
        at: RUINS_CHAMBER.doorway.x,
        width: RUINS_CHAMBER.doorway.width,
      },
    ],
  });

  // -------------------------------------------------------------- the walls
  /** A wall block x0..x1 by z0..z1 (along its longer side), as the map builds walls. */
  const wall = (
    name: string,
    x0: number,
    x1: number,
    z0: number,
    z1: number,
    gaps: Array<{ from: number; to: number }> = [],
    height = ceiling,
  ): void => {
    const wallId = `room-ruins-chamber-${name}`;

    if (x1 - x0 >= z1 - z0) {
      map.createWall(wallId, "x", z0, x0, x1, 0, z1 - z0, height, "wall", gaps);
    } else {
      map.createWall(wallId, "z", x0, z0, z1, 0, x1 - x0, height, "wall", gaps);
    }
  };

  // The pit wall, with the doorway.
  wall("wall-door", 21.4, 25.6, -12, -11.7, [DOOR]);
  // The vestibule's sides, then the shoulders where the hall opens out.
  wall("wall-a-w", 21.4, 21.7, -12, -7.2);
  wall("wall-a-e", 25.3, 25.6, -12, -7.2);
  wall("wall-nw", XW, 21.4, -7.5, -7.2);
  wall("wall-ne", 25.6, XE, -7.5, -7.2);
  // The hall: the arena's wall (weak sections left out), and the east wall.
  wall(
    "wall-w",
    18,
    XW,
    -7.5,
    6,
    WEAK.map((w) => ({ from: w.z - w.half, to: w.z + w.half })),
  );
  wall("wall-e", XE, 37.7, -7.5, 6);
  // The far end narrows: shoulders, then its sides and its end wall.
  wall("wall-sw", XW, 20.9, 5.7, 6);
  wall("wall-se", 27.1, XE, 5.7, 6);
  wall("wall-f-w", 20.6, 20.9, 6, 12);
  wall("wall-f-e", 27.1, 27.4, 6, 12);
  wall("wall-f-s", 20.6, 27.4, 11.7, 12);

  // Wall pilasters (the recessed bays between them): the east wall, and two on the west.
  // Deep piers (0.9 m out of the wall, 0.7 m wide) between the bays: the long
  // walls step in and out, and the bays between them hold the machinery.
  for (const z of [-6.3, 5.0]) {
    wall(`pilaster-e-${z}`, XE - 0.9, XE, z - 0.35, z + 0.35);
  }

  for (const z of [-6.3, 5.1]) {
    wall(`pilaster-w-${z}`, XW, 19.2, z - 0.35, z + 0.35);
  }

  // The weak sections: thinner panels flush with the arena face (a recess
  // 0.14 m deep on the hall side), each a box the Batman mechanic will find.
  const PANEL = 0.16;

  WEAK.forEach((w, i) => {
    const panel = (
      id: string,
      minZ: number,
      maxZ: number,
      bottom = 0,
    ): void => {
      layout.walls.push({
        kind: "box",
        id,
        role: "wall",
        minX: 18,
        maxX: 18 + PANEL,
        minZ,
        maxZ,
        base: bottom,
        bottom,
        height: ceiling,
        weak: true,
        // (Round the broken exit, throws are aimed close past its edges.)
        ...(i === EXIT_SECTION ? { sharp: true } : {}),
      });
    };
    const id = `${WEAK_WALL_PREFIX}-${i + 1}`;

    if (i !== EXIT_SECTION) {
      panel(id, w.z - w.half, w.z + w.half);

      return;
    }

    // Broken through: a stub each side of the opening and the wall over it.
    const from = RUINS_EXIT.z - RUINS_EXIT.half;
    const to = RUINS_EXIT.z + RUINS_EXIT.half;

    panel(id, w.z - w.half, from);
    panel(`${id}-south`, to, w.z + w.half);
    panel(`${id}-head`, from, to, RUINS_EXIT.top - CHAMBER_FLOOR);
  });

  // ---------------------------------------------------------- the doorway
  // A damaged opening where a door was: a steel jamb each side, a lintel solid
  // from 2.6 m, its underside broken with bars hanging out of it.
  layout.walls.push({
    kind: "box",
    id: "room-ruins-chamber-lintel",
    role: "wall",
    minX: DOOR.from,
    maxX: DOOR.to,
    minZ: -12,
    maxZ: -11.7,
    // (2.6 m over the pit's floor, where the doorway is walked through.)
    bottom: 2.6 - CHAMBER_FLOOR,
    height: ceiling,
  });

  for (const [n, x] of [
    ["a", DOOR.from - 0.2],
    ["b", DOOR.to + 0.2],
  ] as const) {
    map.createSteelColumn(
      `room-ruins-chamber-jamb-${n}`,
      x,
      -11.85,
      0,
      ceiling,
      0.4,
    );
  }

  // The opening between the vestibule and the hall: a heavy lintel, broken.
  // Its ends still stand full depth on the vestibule's walls; between them
  // the concrete has come away in a ragged arch up toward the slab, leaving
  // fractured core concrete on the broken face, lumps hanging off it, the
  // bottom bars snapped and bent down out of each end (one still sagging
  // across the gap) and the stirrups standing bare. The steel girder that
  // carried it has torn off its east seat and hangs sloping down; what fell
  // lies heaped against the vestibule's east wall, the way down the steps
  // left clear.
  {
    const L = { x0: 21.7, x1: 25.3, z: -7.35, depth: 0.3, bottom: 2.8 };
    /** Where the broken arch begins and ends (the ends stay whole). */
    const arch = { x0: 22.3, x1: 24.95, top: ceiling - 0.72 };
    const underside = (x: number): number => {
      if (x <= arch.x0) return L.bottom;
      if (x >= arch.x1) return L.bottom + 0.22;

      const t = (x - arch.x0) / (arch.x1 - arch.x0);
      const rise = Math.pow(Math.sin(Math.PI * t), 0.55);

      return L.bottom + (arch.top - L.bottom) * rise;
    };
    const COL = 0.12;

    for (let x = L.x0; x < L.x1 - 0.001; x += COL) {
      const cx = x + COL / 2;
      const whole = cx < arch.x0 || cx > arch.x1;
      // (The broken columns step unevenly: chipped back, a little thinner;
      // now and then one hangs on lower than its neighbours.)
      const b =
        underside(cx) +
        (whole ? 0 : (random() - 0.5) * 0.26 - (random() < 0.15 ? 0.2 : 0));
      const depth = whole ? L.depth : L.depth - random() * 0.05;
      const dz = whole ? 0 : (random() - 0.5) * 0.03;

      box(dress, cx, b, L.z + dz, [COL + 0.01, ceiling - b, depth], CONCRETE[2]);

      if (whole && cx < arch.x0) continue;

      // The broken underside: paler core concrete, a lump or two hanging.
      box(dress, cx, b - 0.02, L.z + dz, [COL, 0.03, depth * 0.85], pick(FRACTURE));

      if (random() < 0.5) {
        const size = 0.08 + random() * 0.12;

        put(
          dress,
          "rock",
          cx + (random() - 0.5) * 0.12,
          b - size * 0.3,
          L.z + (random() - 0.5) * 0.16,
          [size * 1.3, size, size * 1.1],
          [random() * 0.6, random() * Math.PI * 2, random() * 0.6],
          pick(FRACTURE),
        );
      }
    }

    // Lumps along the broken edge on both faces, where the cover spalled.
    for (let k = 0; k < 16; k++) {
      const x = arch.x0 + random() * (arch.x1 - arch.x0);
      const size = 0.06 + random() * 0.08;
      const side = k % 2 ? -1 : 1;

      put(
        dress,
        "chunk",
        x,
        underside(x) + 0.02 + random() * 0.12,
        L.z + side * (L.depth / 2 + 0.01),
        [size * 1.4, size, size * 0.6],
        [random() * 0.5, random() * Math.PI, random() * 0.5],
        pick(FRACTURE),
      );
    }

    // The bottom bars: two along each face. Snapped, each end bent down out
    // of the whole concrete at its side; one of them still sags across.
    const barY = L.bottom + 0.07;

    [L.z - 0.1, L.z + 0.1].forEach((z, i) => {
      for (const [from, dir] of [
        [arch.x0, 1],
        [arch.x1, -1],
      ] as const) {
        const reach = 0.35 + random() * 0.55;

        polyline(
          dress,
          [from, barY, z],
          [
            [dir * reach * 0.6, -0.04, (random() - 0.5) * 0.05],
            [dir * reach * 0.3, -0.18 - random() * 0.15, (random() - 0.5) * 0.08],
            [dir * 0.06, -0.22 - random() * 0.18, (random() - 0.5) * 0.06],
          ],
          0.028,
          i === 0 ? REBAR : REBAR_BARE,
        );
      }
    });

    {
      // The one that held: from end to end, sagging in the middle.
      const z = L.z + 0.04;
      const steps = 8;
      let prev: V3 = [arch.x0, barY + 0.02, z];

      for (let k = 1; k <= steps; k++) {
        const t = k / steps;
        const next: V3 = [
          arch.x0 + (arch.x1 - arch.x0) * t,
          barY + 0.02 - 0.42 * Math.sin(Math.PI * t),
          z + 0.03 * Math.sin(Math.PI * t * 2),
        ];

        between(dress, prev, next, 0.026, REBAR_BARE);
        prev = next;
      }
    }

    // The stirrups, bared where the concrete fell away: upright loops from
    // the bottom bars up into what is left above.
    for (const x of [22.62, 23.05, 23.55, 24.08, 24.6]) {
      const top = underside(x) + 0.05;
      const bent = random() < 0.4;

      for (const z of [L.z - 0.1, L.z + 0.1]) {
        if (bent) {
          polyline(
            dress,
            [x, top, z],
            [
              [0.02, -(top - barY) * 0.6, 0],
              [0.12, -(top - barY) * 0.25, z < L.z ? -0.08 : 0.08],
            ],
            0.016,
            REBAR,
          );
        } else {
          between(dress, [x, barY + 0.3, z], [x, top, z], 0.016, REBAR);
        }
      }

      if (!bent) {
        between(dress, [x, top - 0.02, L.z - 0.1], [x, top - 0.02, L.z + 0.1], 0.016, REBAR);
      }
    }

    // The girder: seated still at the west end, torn off its east seat and
    // hanging down from there; its east bearing plate left bare on the wall.
    const girderZ = -7.62;

    between(dress, [21.75, 2.71, girderZ], [24.55, 2.3, girderZ], 0.18, STEEL_DARK, 0.22);
    between(dress, [24.5, 2.31, girderZ], [24.92, 2.04, girderZ], 0.18, STEEL_DARK, 0.22);
    box(dress, 21.82, 2.62, girderZ, [0.18, 0.02, 0.26], REBAR);
    box(dress, 25.2, 2.6, girderZ, [0.18, 0.02, 0.26], REBAR);
    box(dress, 25.2, 2.62, girderZ, [0.14, 0.18, 0.04], STEEL_DARK, [0, 0, 0.25]);

    // What came down: a big lump of the lintel on its side against the
    // vestibule's east wall, broken pieces round it and a few loose bars,
    // a little grit thrown out across the way.
    put(
      debris,
      "slab",
      25.0,
      0.22,
      -7.85,
      [0.48, 0.42, 0.72],
      [0.12, 0.25, 0.08],
      CONCRETE[2],
    );
    solid(debrisBoxes, 24.76, 25.28, -8.24, -7.46, 0.44);

    for (let k = 0; k < 9; k++) {
      const size = 0.12 + random() * 0.18;

      put(
        debris,
        "rock",
        24.7 + random() * 0.55,
        size * 0.35,
        -8.35 + random() * 1.25,
        [size * 1.3, size * 0.8, size],
        [random() * 0.6, random() * Math.PI * 2, random() * 0.6],
        k % 3 ? CONCRETE[2] : pick(FRACTURE),
      );
    }

    for (let k = 0; k < 18; k++) {
      const size = 0.03 + random() * 0.06;
      const x = 22.7 + random() * 2.5;

      put(
        debris,
        "rock",
        x,
        size * 0.3,
        -8.2 + random() * 1.4,
        [size * 1.3, size * 0.7, size],
        [random(), random() * Math.PI * 2, random()],
        pick(FRACTURE),
      );
    }

    for (let k = 0; k < 3; k++) {
      put(
        debris,
        "pipe",
        24.55 + random() * 0.3,
        0.02,
        -8.1 + random() * 0.8,
        [0.4 + random() * 0.4, 0.024, 0.024],
        [0, random() * Math.PI, random() * 0.2],
        REBAR,
      );
    }
  }

  // ------------------------------------------------- structural columns
  // The columns stand whole except where a corner has broken away: the
  // column's own section bitten into, so its outline changes, the break
  // ragged and stepped at several depths, the cage inside it bared only where
  // the concrete has gone (bars snapped, bowed, hanging), fragments lodged on
  // its ledges and on the plinth, rubble at the foot (see ConcreteDamage and
  // BrokenConcrete). No two columns are damaged alike; small chips where a
  // column meets its plinth or its capital.
  const kit: DamageKit = {
    walls: layout.walls,
    broken: (layout.brokenConcrete ??= []),
    dress,
    debris,
    debrisBoxes,
    random,
  };
  const PLINTH = { top: 0.22, half: 0.55 };
  const COLUMN_BREAKS = new Map<string, ColumnBreak[]>([
    // West line, first: whole but for a chip at its foot by the plinth.
    [
      `${COL_W},${COL_Z[0]}`,
      [{ sx: 1, sz: -1, y0: 0.32, y1: 0.62, depth: 0.11, severity: "light" }],
    ],
    // West line, second: the corner gone over a metre on the south-east,
    // the cage bared; a chunk missing under the capital on the south-west.
    [
      `${COL_W},${COL_Z[1]}`,
      [
        { sx: 1, sz: 1, y0: 0.7, y1: 1.85, depth: 0.42, severity: "heavy" },
        {
          sx: -1,
          sz: 1,
          y0: ceiling - 0.95,
          y1: ceiling - 0.5,
          depth: 0.15,
          severity: "light",
        },
      ],
    ],
    // East line, the standing one: a break at shoulder height, the corner bar
    // bowed out; an edge chipped low on the other side.
    [
      `${COL_E},${COL_EAST_Z}`,
      [
        { sx: -1, sz: 1, y0: 0.3, y1: 0.68, depth: 0.1, severity: "light" },
        { sx: 1, sz: -1, y0: 1.2, y1: 2.15, depth: 0.3, severity: "medium" },
      ],
    ],
    // The extension's column: heavy and low, and a chunk out of another
    // corner up by the capital.
    [
      "32.4,-2.3",
      [
        { sx: -1, sz: -1, y0: 0.25, y1: 1.55, depth: 0.4, severity: "heavy" },
        {
          sx: 1,
          sz: -1,
          y0: ceiling - 1.0,
          y1: ceiling - 0.55,
          depth: 0.14,
          severity: "light",
        },
      ],
    ],
  ]);
  const column = (name: string, x: number, z: number, height: number): void => {
    const breaks = COLUMN_BREAKS.get(`${x},${z}`);

    if (!breaks || height < ceiling) {
      wall(name, x - 0.45, x + 0.45, z - 0.45, z + 0.45, [], height);

      return;
    }

    brokenColumn(
      kit,
      `room-ruins-chamber-${name}`,
      x,
      z,
      0.45,
      height,
      breaks,
      PLINTH,
    );
  };

  /**
   * The bars out of a broken stump's fractured top at `topY`: each its own
   * length, some bent over, some kinked and twisted, some snapped short.
   */
  const stumpBars = (x: number, z: number, topY: number): void => {
    const c = 0.39;

    for (const [dx, dz] of [
      [-c, -c],
      [c, -c],
      [c, c],
      [-c, c],
      [0, -c],
      [c, 0.02],
      [-c, 0.05],
    ] as const) {
      const kind = random();
      const start: V3 = [x + dx, topY - 0.15, z + dz];
      const up = 0.15 + random() * 0.45;
      const out: [number, number] = [
        Math.sign(dx) || 0.3,
        Math.sign(dz) || 0.3,
      ];
      const color = random() < 0.4 ? REBAR_BARE : REBAR;

      if (kind < 0.25) {
        // Snapped short, just out of the concrete.
        between(
          dress,
          start,
          [start[0], topY + 0.04 + random() * 0.08, start[2]],
          0.026,
          color,
        );
      } else if (kind < 0.65) {
        // Bent over outward and down.
        polyline(
          dress,
          start,
          [
            [0, 0.15 + up * 0.6, 0],
            [out[0] * 0.08, 0.06, out[1] * 0.08],
            [
              out[0] * (0.12 + random() * 0.12),
              -0.05 - random() * 0.15,
              out[1] * (0.1 + random() * 0.12),
            ],
          ],
          0.026,
          color,
        );
      } else {
        // Kinked and a little twisted on the way up.
        polyline(
          dress,
          start,
          [
            [(random() - 0.5) * 0.04, 0.15 + up * 0.4, (random() - 0.5) * 0.04],
            [out[0] * 0.05 + (random() - 0.5) * 0.06, up * 0.35, out[1] * 0.04],
            [(random() - 0.5) * 0.08, up * 0.3, (random() - 0.5) * 0.08],
          ],
          0.026,
          color,
        );
      }
    }
  };

  for (const z of COL_Z) {
    column(`column-w-${z}`, COL_W, z, ceiling);
  }

  column("column-e-a", COL_E, COL_EAST_Z, ceiling);
  column("column-e-stump", COL_E, COL_Z[1], 1.3);

  for (const [x, zs] of [
    [COL_W, COL_Z],
    [COL_E, [COL_EAST_Z, COL_Z[1]]],
  ] as const) {
    for (const z of zs) {
      box(dress, x, 0, z, [1.1, 0.22, 1.1], CONCRETE[1]);

      if (!(x === COL_E && z === COL_Z[1])) {
        box(dress, x, ceiling - 0.2, z, [1.08, 0.2, 1.08], CONCRETE[1]);
      }
    }
  }

  // The east line's second column is broken: the stump's top fractured with
  // bars out of it, and the rest of it lying against the south shoulder.
  {
    const x = COL_E;
    const z = COL_Z[1];

    for (let k = 0; k < 7; k++) {
      const size = 0.16 + random() * 0.2;

      put(
        dress,
        "rock",
        x + (random() - 0.5) * 0.7,
        1.3 + size * 0.1,
        z + (random() - 0.5) * 0.7,
        [size * 1.3, size * 0.8, size],
        [random() * 0.5, random() * Math.PI * 2, random() * 0.5],
        pick(FRACTURE),
      );
    }

    stumpBars(x, z, 1.3);

    // The fallen upper part: a column's length of concrete on the floor.
    put(
      debris,
      "slab",
      28.0,
      0.45,
      5.28,
      [0.9, 2.5, 0.85],
      [0.02, 0.0, Math.PI / 2 - 0.02],
      CONCRETE[0],
    );
    solid(debrisBoxes, 26.9, 29.1, 4.85, 5.7, 0.9);

    for (const k of [0, 1, 2]) {
      polyline(
        dress,
        [26.78, 0.3 + k * 0.22, 5.0 + k * 0.2],
        [[-(0.45 + random() * 0.25), 0.04, (random() - 0.5) * 0.2]],
        0.035,
        REBAR,
      );
    }
  }

  // ------------------------------------------------- beams across the ceiling
  // Two deep concrete beams on the column lines, the underside spalled and the
  // bars hanging out of it; the second pulled off its seat at the east end and
  // sagging over the boiler.
  for (const z of COL_Z) {
    const east = z === COL_Z[1] ? 26.0 : XE;

    box(
      dress,
      (XW + east) / 2,
      ceiling - 0.45,
      z,
      [east - XW, 0.45, 0.55],
      CONCRETE[3],
    );
    box(
      dress,
      (XW + east) / 2,
      ceiling - 0.47,
      z,
      [east - XW, 0.04, 0.4],
      FRACTURE[2],
    );
  }

  // The standing east column's own beam, tying its head to the east wall (a
  // short one: the column is off the long beams' lines).
  box(
    dress,
    (COL_E + XE) / 2,
    ceiling - 0.45,
    COL_EAST_Z,
    [XE - COL_E, 0.45, 0.5],
    CONCRETE[3],
  );

  between(
    dress,
    [26.0, ceiling - 0.22, COL_Z[1]],
    [29.55, 2.65, COL_Z[1]],
    0.45,
    CONCRETE[3],
    0.55,
  );
  // (Its end hangs on its bars: the boiler it once sagged onto stands at the
  // east wall now, so there is no bearing plate under it.)

  // ------------------------------------------------------ the ceiling's frame
  // The slab is carried on a frame: a transverse beam over each column line
  // and one between them, tied into the long beams above, and a portal beam
  // across the far end's opening; capitals (flared heads) where a pier meets
  // a beam. Beam undersides are well over head height (3.2 m).
  const BEAM = (
    x: number,
    z: number,
    sx: number,
    sz: number,
    depth = 0.45,
  ): void => box(dress, x, ceiling - depth, z, [sx, depth, sz], CONCRETE[3]);

  BEAM(COL_W, -0.7, 0.5, 12.8);
  BEAM(23.7, -0.7, 0.34, 12.8, 0.3);
  // The east transverse beam is broken between z -3.2 and -1.6: it hangs on its
  // bars from each side, and its fallen middle lies on the floor below.
  BEAM(COL_E, -5.2, 0.5, 4.0);
  BEAM(COL_E, 2.2, 0.5, 7.0);

  for (const [z, dz] of [
    [-3.2, 0.5],
    [-1.6, -0.5],
  ] as const) {
    // The torn end: a ragged lower edge and bars out of it, bent down.
    for (let k = 0; k < 5; k++) {
      const bx = COL_E - 0.18 + k * 0.09;

      between(
        dress,
        [bx, ceiling - 0.4, z],
        [
          bx + (random() - 0.5) * 0.08,
          ceiling - 0.4 - 0.25 - random() * 0.35,
          z + dz * (0.25 + random() * 0.4),
        ],
        0.035,
        random() < 0.5 ? REBAR_BARE : REBAR,
      );
    }

    for (let k = 0; k < 4; k++) {
      const size = 0.1 + random() * 0.1;

      put(
        dress,
        "rock",
        COL_E + (random() - 0.5) * 0.4,
        ceiling - 0.42 - size * 0.3,
        z + dz * 0.1,
        [size * 1.3, size, size],
        [random() * 0.5, random() * Math.PI * 2, random() * 0.5],
        pick(FRACTURE),
      );
    }
  }

  // The fallen length of that beam, on the floor under the gap, broken in two.
  put(
    debris,
    "slab",
    COL_E - 0.35,
    0.2,
    -2.9,
    [0.5, 0.44, 0.9],
    [0.0, 0.2, 0.04],
    CONCRETE[3],
  );
  put(
    debris,
    "slab",
    COL_E - 0.8,
    0.18,
    -1.95,
    [0.5, 0.4, 0.7],
    [0.0, -0.5, 0.0],
    CONCRETE[3],
  );
  solid(debrisBoxes, COL_E - 0.85, COL_E - 0.1, -3.4, -1.55, 0.42);

  // The portal across the far end: a deep beam over the narrowing, carried on
  // corbels at each shoulder (it frames the enclosure from the hall).
  BEAM(24.0, 6.0, 6.9, 0.55, 0.62);

  for (const x of [20.9, 27.1]) {
    box(
      dress,
      x + (x < 24 ? 0.25 : -0.25),
      ceiling - 0.9,
      6.0,
      [0.5, 0.3, 0.7],
      CONCRETE[1],
    );
  }

  // Exposed reinforcement where the slab has broken away: a hollow in the
  // soffit ringed with fractured concrete, the bars of the top and bottom
  // mats showing across it (some snapped and bent down), lumps hanging on them.
  const bare = (cx: number, cz: number, w: number, d: number): void => {
    for (let k = 0; k < 14; k++) {
      const t = (k / 14) * Math.PI * 2;
      const size = 0.1 + random() * 0.12;

      put(
        dress,
        "rock",
        cx + Math.cos(t) * (w / 2) * (0.9 + random() * 0.2),
        ceiling - size * 0.35,
        cz + Math.sin(t) * (d / 2) * (0.9 + random() * 0.2),
        [size * 1.3, size * 0.8, size],
        [random() * 0.5, random() * Math.PI * 2, random() * 0.5],
        pick(FRACTURE),
      );
    }

    for (let x = cx - w / 2 + 0.15; x < cx + w / 2; x += 0.2) {
      between(
        dress,
        [x, ceiling - 0.08, cz - d / 2 + 0.1],
        [x, ceiling - 0.08, cz + d / 2 - 0.1],
        0.03,
        REBAR,
      );
    }

    for (let z = cz - d / 2 + 0.15; z < cz + d / 2; z += 0.22) {
      between(
        dress,
        [cx - w / 2 + 0.1, ceiling - 0.11, z],
        [cx + w / 2 - 0.1, ceiling - 0.11, z],
        0.028,
        REBAR_BARE,
      );
    }

    // Two snapped bars hanging down in loose curves.
    for (const side of [-1, 1]) {
      polyline(
        dress,
        [cx + side * w * 0.3, ceiling - 0.1, cz],
        [
          [side * 0.05, -0.3, 0.1],
          [side * 0.12, -0.35, 0.25],
          [side * 0.25, -0.15, 0.3],
        ],
        0.032,
        REBAR,
      );
    }
  };

  bare(23.0, -1.0, 1.7, 1.3);
  bare(20.2, 4.2, 1.3, 1.1);
  bare(25.3, 8.2, 1.4, 1.0);

  // A cable tray along the long beam at z -6: a channel with rungs, hung from
  // the beam on L brackets, and two cable runs lying in it.
  {
    const z = -6.0 + 0.42;
    const y = ceiling - 0.62;

    box(dress, 24.0, y, z, [10.8, 0.05, 0.34], STEEL_DARK);
    box(dress, 24.0, y + 0.05, z - 0.17, [10.8, 0.1, 0.03], STEEL_DARK);
    box(dress, 24.0, y + 0.05, z + 0.17, [10.8, 0.1, 0.03], STEEL_DARK);

    for (let x = XW + 0.4; x < XE - 0.4; x += 0.5) {
      box(dress, x, y + 0.01, z, [0.03, 0.02, 0.32], STEEL);
    }

    for (let x = XW + 1.2; x < XE - 1; x += 2.4) {
      box(dress, x, y, z + 0.02, [0.05, ceiling - y - 0.2, 0.05], STEEL_DARK);
      box(dress, x, ceiling - 0.2, z - 0.1, [0.08, 0.04, 0.3], STEEL_DARK);
    }

    for (const dz of [-0.07, 0.08]) {
      between(
        dress,
        [XW + 0.5, y + 0.09, z + dz],
        [XE - 0.6, y + 0.09, z + dz],
        0.06,
        CABLE,
      );
    }
  }

  // The ventilation opening is carried up into the ceiling: a plenum from the
  // duct's torn end to a flanged riser through the slab, braced to the beam,
  // so the opening is a route and not a hole in a wall.
  {
    const z = VENT.z;
    const ventTop = VENT.y + VENT.h / 2;

    box(dress, XW + 0.55, ventTop, z, [1.2, 0.04, VENT.w + 0.1], STEEL);
    box(dress, XW + 0.55, ceiling - 0.04, z, [1.2, 0.04, VENT.w + 0.1], STEEL);

    for (const side of [-1, 1]) {
      box(
        dress,
        XW + 0.55,
        ventTop,
        z + side * (VENT.w / 2 + 0.03),
        [1.2, ceiling - ventTop, 0.04],
        STEEL,
      );
    }

    box(
      dress,
      XW + 1.15,
      ventTop - 0.02,
      z,
      [0.06, ceiling - ventTop + 0.06, VENT.w + 0.2],
      STEEL_DARK,
    );
    between(
      dress,
      [XW + 1.1, ceiling - 0.05, z - 0.5],
      [XW + 1.6, ceiling - 0.4, z - 0.5],
      0.06,
      STEEL_DARK,
    );
    between(
      dress,
      [XW + 1.1, ceiling - 0.05, z + 0.5],
      [XW + 1.6, ceiling - 0.4, z + 0.5],
      0.06,
      STEEL_DARK,
    );
  }

  // ---------------------------------------------------- the collapsed entrance
  // The vestibule's ceiling has partly come down: a hollow torn in it with
  // the bars bared, a spill of small rubble below and a beam stub hanging. The
  // slab that fell has been cleared away, so the way in from the foot of the
  // steps is open wall to wall. (The rubble on the steps themselves is swept:
  // see the stairs below.)
  {
    bare(22.7, -8.4, 1.4, 1.5);

    for (let n = 0; n < 12; n++) {
      layOn(
        debris,
        n % 3 === 0 ? "slab" : "rock",
        22.5 + random() * 1.1,
        -10.3 + random() * 2.2,
        [0.14 + random() * 0.26, 0.14, 0.14 + random() * 0.2],
        [random() * 0.4, random() * Math.PI * 2, random() * 0.4],
        pick(CONCRETE),
      );
    }

    // A beam over the vestibule's middle, snapped, its east half sagging.
    BEAM(23.5, -8.4, 3.0, 0.4, 0.4);
    between(
      dress,
      [25.0, ceiling - 0.4, -8.4],
      [25.3, ceiling - 0.85, -8.5],
      0.12,
      CONCRETE[3],
      0.4,
    );
  }

  // ------------------------------------------------- damage on the walls
  /**
   * A wall's face burst in: an irregular crater (the skin flaked off round
   * it, the core broken deeper in layers), the wall's bars bared and bent
   * where it is deep enough, fragments in it, rubble at the foot (see
   * ConcreteDamage). `plane` is the wall face, `u` the place along it, `y`
   * the height of the patch's centre, `w` by `h` the patch it is drawn in.
   * A shallow one is only a spalled patch: skin and a little core, no steel.
   */
  const spall = (
    face: Face,
    plane: number,
    u: number,
    y: number,
    w: number,
    h: number,
    shallow = false,
  ): void => {
    if (
      !brokenWall(kit, {
        face,
        plane,
        u,
        y,
        w,
        h,
        depth: shallow ? 0.05 + random() * 0.02 : 0.13 + random() * 0.04,
        shallow,
      })
    ) {
      throw new Error(`No wall holds the break at ${face} ${plane} ${u}`);
    }
  };

  spall("E", XE, 4.3, 1.0, 0.6, 1.1);
  spall("W", XW, -1.95, 1.4, 0.5, 1.2);
  spall("W", XW, 1.0, 1.3, 0.7, 1.1);
  spall("N", -7.2, 27.2, 1.4, 1.0, 1.4);
  // (Its lintel kept off the north wall break's height, 2.1 m: two at one
  // height a metre apart read to the map as a trap on a raised floor.)
  spall("E", 25.3, -8.2, 1.55, 0.7, 1.0);
  // (The storage bay's east wall is left whole: this break is still worked
  // out, so every random draw after it is the same and nothing else in the
  // chamber moves, but into lists that are thrown away.)
  brokenWall(
    {
      walls: layout.walls.map((w) => ({ ...w })),
      broken: [],
      dress: [],
      debris: [],
      debrisBoxes: [],
      random,
    },
    {
      face: "E",
      plane: 27.1,
      u: 9.0,
      y: 1.4,
      w: 0.8,
      h: 1.2,
      depth: 0.13 + random() * 0.04,
    },
  );
  spall("W", 21.7, -9.9, 1.2, 0.7, 0.9);
  // (The bay's back wall is left whole too: the break that was squeezed into
  // its corner beside the rack is still worked out, for the same reason, but
  // thrown away.)
  brokenWall(
    {
      walls: layout.walls.map((w) => ({ ...w })),
      broken: [],
      dress: [],
      debris: [],
      debrisBoxes: [],
      random,
    },
    {
      face: "S",
      plane: 11.7,
      u: 21.25,
      y: 1.2,
      w: 0.6,
      h: 1.1,
      depth: 0.13 + random() * 0.04,
    },
  );

  // Water stains: long dark runs from the ceiling joints down the walls.
  for (const [face, plane, u, len, w] of [
    ["W", XW, 5.0, 1.9, 0.4],
    ["E", XE, 4.3, 1.5, 0.3],
    ["W", XW, 0.9, 1.6, 0.35],
    ["S", 11.7, 26.6, 1.8, 0.5],
    ["W", 21.7, -8.6, 1.5, 0.35],
  ] as const) {
    const along = face === "W" || face === "E";
    const sign = face === "W" ? 1 : -1;
    const x = along ? plane + sign * 0.016 : u;
    const z = along ? u : plane + sign * 0.016;

    put(
      dress,
      "plank",
      x,
      ceiling - len / 2,
      z,
      along ? [0.008, len, w] : [w, len, 0.008],
      [0, 0, 0],
      STAIN,
    );
  }

  // ------------------------------------------------- the ventilation opening
  // High in the arena wall between the two weak sections: a torn duct end
  // standing 0.8 m into the hall, its grille hanging by one bolt, brackets
  // under it. The same duct comes out on the arena face behind a bent frame
  // and a barred grille (the wall behind both stays solid).
  {
    const vz = VENT.z;
    const vy = VENT.y;
    const w = VENT.w;
    const h = VENT.h;
    const top = vy + h / 2;
    const bottom = vy - h / 2;
    // (u along the wall, v up, n out of it) to the world.
    const plate = (
      u: number,
      v: number,
      n: number,
      size: V3,
      turn: V3,
      color: number,
    ): void =>
      put(
        dress,
        "plank",
        XW + n,
        v,
        vz + u,
        [size[2], size[1], size[0]],
        [turn[0], turn[1], turn[2]],
        color,
      );

    plate(0, vy, 0.008, [w, h, 0.012], [0, 0, 0], 0x1d1b1a);
    plate(0, top + 0.05, 0.08, [w + 0.2, 0.1, 0.16], [0, 0, 0], STEEL_DARK);
    plate(
      0,
      bottom - 0.05,
      0.08,
      [w + 0.2, 0.1, 0.16],
      [0.03, 0, 0],
      STEEL_DARK,
    );
    plate(-w / 2 - 0.05, vy, 0.08, [0.1, h, 0.16], [0, 0, 0], STEEL_DARK);
    plate(
      w / 2 + 0.12,
      vy + 0.05,
      0.1,
      [0.1, h, 0.16],
      [0.12, 0.35, 0],
      STEEL_DARK,
    );

    // The duct end, torn off 0.8 m out of the wall.
    plate(0, top - 0.03, 0.43, [w, 0.04, 0.7], [0, 0, 0], STEEL);
    plate(0, bottom + 0.02, 0.3, [w, 0.04, 0.45], [0, 0, 0.18], STEEL);
    plate(-w / 2 + 0.02, vy, 0.43, [0.04, h, 0.7], [0, 0, 0], STEEL);
    plate(w / 2 + 0.2, vy, 0.4, [0.04, h, 0.6], [0, 0.55, 0], STEEL);

    // The grille: held by one bolt at the top, hanging crooked, a rim and slats.
    const gw = 1.4;
    const gh = 0.9;
    const angle = -0.55;
    const hu = -w / 2;
    const hv = top - 0.02;
    const loc = (u: number, v: number): [number, number] => [
      hu + u * Math.cos(angle) - v * Math.sin(angle),
      hv + u * Math.sin(angle) + v * Math.cos(angle),
    ];

    for (const [cu, cv, su, sv] of [
      [gw / 2, 0, gw, 0.05],
      [gw / 2, -gh, gw, 0.05],
      [0, -gh / 2, 0.05, gh],
      [gw, -gh / 2, 0.05, gh],
    ] as const) {
      const c = loc(cu, cv);

      plate(c[0], c[1], 0.12, [su, sv, 0.04], [angle, 0, 0], STEEL_DARK);
    }

    for (let k = 1; k < 7; k++) {
      const c = loc(gw / 2, -(gh * k) / 7);

      plate(c[0], c[1], 0.12, [gw - 0.05, 0.025, 0.04], [angle, 0.5, 0], STEEL);
    }

    for (const du of [-0.5, 0.5]) {
      plate(du, bottom - 0.2, 0.0, [0.24, 0.22, 0.06], [0, 0, 0], STEEL_DARK);
      plate(du, bottom - 0.1, 0.25, [0.5, 0.04, 0.06], [0, 0, 0], STEEL_DARK);
    }

    // The arena face: the frame, a dark opening and bars (outside the wall).
    for (const [u, v, su, sv] of [
      [0, top + 0.04, w + 0.2, 0.08],
      [0, bottom - 0.04, w + 0.2, 0.08],
      [-w / 2 - 0.04, vy, 0.08, h],
      [w / 2 + 0.04, vy, 0.08, h],
    ] as const) {
      put(
        dress,
        "plank",
        17.94,
        v,
        vz + u,
        [0.1, sv, su],
        [0, 0, 0],
        STEEL_DARK,
      );
    }

    put(dress, "plank", 17.99, vy, vz, [0.012, h, w], [0, 0, 0], 0x1d1b1a);

    for (let k = 0; k < 9; k++) {
      put(
        dress,
        "plank",
        17.93,
        vy,
        vz - w / 2 + 0.1 + k * ((w - 0.2) / 8),
        [0.03, h - 0.04, 0.03],
        [0, 0, 0],
        STEEL,
      );
    }
  }

  // ---------------------------------------------------- the east wall: services
  const servicesMark = mark();

  // Switchgear in the north bay: three different units, old and damaged. Each
  // stands on a plinth under a vented hood, with a framed door, handle, hinges
  // and a meter window; the middle one's door hangs open on its lower hinge,
  // showing its breakers and bus bars; cables enter each from above through
  // a gland.
  {
    const x = 29.15;
    const units: Array<{
      z0: number;
      w: number;
      h: number;
      body: number;
      open: boolean;
    }> = [
      { z0: -5.9, w: 1.15, h: 2.15, body: 0x4a5560, open: false },
      { z0: -4.7, w: 0.95, h: 1.95, body: 0x3f464e, open: true },
      { z0: -3.7, w: 1.1, h: 2.05, body: 0x55544c, open: false },
    ];

    units.forEach((u, i) => {
      const zc = u.z0 + u.w / 2;

      // Plinth and body, a hood with a vent slot, a gland plate on top.
      box(machines, x + 0.3, 0, zc, [0.6, 0.12, u.w + 0.04], STEEL_DARK);
      box(machines, x + 0.275, 0.12, zc, [0.55, u.h - 0.12, u.w], u.body);
      box(machines, x + 0.28, u.h, zc, [0.62, 0.05, u.w + 0.06], STEEL_DARK);
      box(machines, x + 0.1, u.h + 0.05, zc, [0.2, 0.04, u.w * 0.6], 0x2a2d33);

      // Framed door: a raised rim and a recessed panel, so it has depth.
      const doorH = u.h - 0.55;

      box(machines, x - 0.01, 0.3, zc, [0.025, doorH, u.w - 0.1], STEEL_DARK);

      if (u.open) {
        // The door open on its lower-north hinge (swung 1.1 rad into the hall),
        // the cabinet's inside showing: a dark back, bus bars, a row of breakers.
        box(
          machines,
          x + 0.02,
          0.32,
          zc,
          [0.03, doorH - 0.04, u.w - 0.14],
          0x14161a,
        );

        for (let k = 0; k < 3; k++) {
          box(
            machines,
            x + 0.04,
            0.45,
            zc - 0.28 + k * 0.28,
            [0.02, doorH - 0.3, 0.05],
            0x8a5530,
          );
        }

        for (let r = 0; r < 4; r++) {
          for (let c = 0; c < 3; c++) {
            box(
              machines,
              x + 0.05,
              0.5 + r * 0.3,
              zc - 0.3 + c * 0.3,
              [0.06, 0.12, 0.1],
              0x2a2d33,
            );
          }
        }

        put(
          machines,
          "plank",
          x - 0.34,
          0.3 + doorH / 2,
          u.z0 + 0.05 + (u.w - 0.1) * 0.4,
          [0.04, doorH, u.w - 0.12],
          [0, 1.1, 0],
          u.body,
        );
      } else {
        box(
          machines,
          x - 0.03,
          0.34,
          zc,
          [0.025, doorH - 0.08, u.w - 0.18],
          u.body,
        );
        // Handle, hinge pins, a meter window with a cracked pane, a nameplate.
        box(
          machines,
          x - 0.06,
          1.0,
          zc + u.w / 2 - 0.2,
          [0.04, 0.16, 0.03],
          0x1a1c20,
        );

        for (const hy of [0.5, doorH - 0.1]) {
          box(
            machines,
            x - 0.045,
            hy,
            zc - u.w / 2 + 0.07,
            [0.03, 0.08, 0.04],
            0x1a1c20,
          );
        }

        box(machines, x - 0.045, 1.35, zc - 0.12, [0.012, 0.22, 0.3], 0x1b1f24);
        box(
          machines,
          x - 0.052,
          1.3,
          zc - 0.15,
          [0.006, 0.01, 0.2],
          0x7a8088,
          [0, 0, 0.5],
        );
        box(machines, x - 0.045, 0.6, zc, [0.012, 0.07, 0.4], 0x8a8068);
      }

      // Lamps (some dead) in a row above the door, louvres low down. (Green
      // lenses and dead ones: no red or amber in the chamber.)
      for (let k = 0; k < 3; k++) {
        box(
          machines,
          x - 0.04,
          u.h - 0.17,
          zc - 0.2 + k * 0.2,
          [0.02, 0.06, 0.06],
          (i + k) % 3 === 0
            ? 0x2f6a3a
            : (i + k) % 3 === 1
              ? 0x1a201a
              : 0x23402a,
        );
      }

      for (let l = 0; l < 3 && !u.open; l++) {
        box(
          machines,
          x - 0.032,
          0.17 + l * 0.05,
          zc,
          [0.015, 0.025, u.w * 0.6],
          0x15181c,
        );
      }

      // The cable up into the tray from a gland, along the hood.
      between(
        machines,
        [x + 0.1, u.h + 0.09, zc],
        [x + 0.35, 2.95, zc + (i - 1) * 0.1],
        0.07,
        CABLE,
      );
    });

    // Wiring out of the foot of the third unit, on the floor.
    for (let k = 0; k < 4; k++) {
      between(
        machines,
        [x - 0.01, 0.28 - k * 0.04, -3.4 + k * 0.1],
        [x - 0.5 - k * 0.1, 0.02, -3.2 + k * 0.18],
        0.03,
        CABLE,
      );
    }

    solid(machineBoxes, x, 29.7, -5.9, -2.6, 2.0);
  }

  // The cable tray along the east wall at 3.1 m: a run of channel, one length
  // pulled off its hangers and sagging, cables hanging from it.
  {
    const x = 29.42;
    const y = 3.1;

    // Two straight runs, and between them the end of the first torn from its
    // hangers and drooping to the floor, its cables hanging.
    for (const [z0, z1] of [
      [-7.0, -0.7],
      [2.0, 5.5],
    ] as const) {
      between(dress, [x, y, z0], [x, y, z1], 0.04, STEEL_DARK, 0.5);
      between(
        dress,
        [x - 0.24, y + 0.06, z0],
        [x - 0.24, y + 0.06, z1],
        0.04,
        STEEL_DARK,
        0.04,
      );
      between(
        dress,
        [x + 0.24, y + 0.06, z0],
        [x + 0.24, y + 0.06, z1],
        0.04,
        STEEL_DARK,
        0.04,
      );
    }

    between(dress, [x, y, -0.7], [x - 0.1, 2.2, 0.15], 0.04, STEEL_DARK, 0.5);

    for (let z = -6.5; z < 5.3; z += 2.2) {
      box(dress, 29.7 - 0.04, y + 0.2, z, [0.04, 0.5, 0.05], STEEL_DARK);
    }

    // A cable hanging from the torn end, draped over the drooping channel and
    // lying on the floor in a loose curve (not a rod standing on its end).
    polyline(
      dress,
      [x - 0.1, 2.2, -0.1],
      [
        [-0.1, -0.7, 0.05],
        [-0.25, -0.9, 0.25],
        [-0.5, -0.5, 0.35],
      ],
      0.035,
      CABLE,
    );
  }

  // The boiler unit in the south bay, on skids: a horizontal drum, a riser
  // pipe to the ceiling, a burst relief valve, gauges; pipes running on from it.
  {
    const bx = 29.0;
    const bz = 2.3;

    box(machines, bx, 0, bz - 1.1, [1.2, 0.3, 0.14], STEEL_DARK);
    box(machines, bx, 0, bz + 1.1, [1.2, 0.3, 0.14], STEEL_DARK);
    put(
      machines,
      "pipe",
      bx,
      0.95,
      bz,
      [3.2, 1.3, 1.3],
      [0, Math.PI / 2, 0],
      0x4b5663,
    );
    put(
      machines,
      "pipe",
      bx,
      0.95,
      bz - 1.55,
      [0.14, 1.36, 1.36],
      [0, Math.PI / 2, 0],
      STEEL_DARK,
    );
    put(
      machines,
      "pipe",
      bx,
      0.95,
      bz + 1.55,
      [0.14, 1.36, 1.36],
      [0, Math.PI / 2, 0],
      STEEL_DARK,
    );
    // The riser from the drum's top (1.65) up into the slab.
    put(
      machines,
      "pipe",
      bx + 0.15,
      (1.65 + ceiling) / 2,
      bz - 0.4,
      [ceiling - 1.65, 0.28, 0.28],
      [0, 0, Math.PI / 2],
      PIPE_OLD,
    );
    box(
      machines,
      bx + 0.15,
      ceiling - 0.1,
      bz - 0.4,
      [0.5, 0.05, 0.5],
      STEEL_DARK,
    );

    for (const dz of [-0.7, -0.2, 0.5]) {
      put(
        machines,
        "pipe",
        bx - 0.66,
        1.2,
        bz + dz,
        [0.06, 0.22, 0.22],
        [0, 0, 0],
        0x23272c,
      );
      put(
        machines,
        "pipe",
        bx - 0.7,
        1.2,
        bz + dz,
        [0.02, 0.18, 0.18],
        [0, 0, 0],
        0x8a8068,
      );
    }

    put(
      machines,
      "pipe",
      bx - 0.7,
      0.55,
      bz + 0.9,
      [0.3, 0.1, 0.1],
      [0, 0, 0],
      STEEL,
    );
    between(
      machines,
      [bx - 0.1, 1.62, bz + 0.6],
      [bx - 0.25, 1.95, bz + 0.85],
      0.1,
      PIPE,
    );
    put(
      machines,
      "plank",
      bx - 0.1,
      1.598,
      bz + 0.6,
      [0.5, 0.01, 0.5],
      [0, 0, 0],
      0x0d0e10,
    );
    // The pipes on from it along the east wall, north and south.
    put(
      machines,
      "pipe",
      29.4,
      2.55,
      -3.45,
      [5.5, 0.3, 0.3],
      [0, Math.PI / 2, 0],
      PIPE,
    );
    put(
      machines,
      "pipe",
      29.4,
      2.55,
      3.35,
      [1.5, 0.3, 0.3],
      [0, Math.PI / 2, 0],
      PIPE,
    );
    solid(machineBoxes, 28.35, 29.65, 0.7, 3.9, 1.6);
  }

  moveEast(servicesMark);

  // ------------------------------------------------- the main across the hall
  // One thick main crossing the hall from wall to wall 0.7 m under the slab
  // on hangers, under the beams: the pipe that leaks at its middle joint.
  put(
    dress,
    "pipe",
    (XW + XE) / 2,
    MAIN_Y,
    2.6,
    [XE - XW, 0.4, 0.4],
    [0, 0, 0],
    PIPE,
  );

  for (let x = 19.4; x < XE - 0.2; x += 2.7) {
    box(dress, x, MAIN_Y + 0.2, 2.6, [0.06, ceiling - MAIN_Y - 0.2, 0.06], STEEL_DARK);
    box(dress, x, MAIN_Y - 0.12, 2.6, [0.12, 0.04, 0.6], STEEL_DARK);
  }

  box(dress, 24.0, MAIN_Y - 0.24, 2.6, [0.5, 0.48, 0.5], STEEL_DARK);

  // (The entry vestibule is kept bare: since the floor was sunk the steps
  // down from the doorway run its whole length, wall to wall, and nothing
  // stands on them.)

  // ---------------------------------------------------- the burning drum
  // One drum in the north-east corner of the hall, well off the route: a low
  // warm glow on the east wall, not a floodlight.
  {
    const fx = 28.4 + EAST_SHIFT;
    const fz = -5.2;

    put(
      machines,
      "pipe",
      fx,
      0.41,
      fz,
      [0.82, 0.58, 0.58],
      [0, 0, Math.PI / 2],
      0x3c3f44,
    );
    put(
      machines,
      "pipe",
      fx,
      0.2,
      fz,
      [0.06, 0.62, 0.62],
      [0, 0, Math.PI / 2],
      0x2c2f33,
    );
    put(
      machines,
      "pipe",
      fx,
      0.62,
      fz,
      [0.06, 0.62, 0.62],
      [0, 0, Math.PI / 2],
      0x2c2f33,
    );

    for (const [a, b] of [
      [0.5, 0.0],
      [-0.8, 0.0],
      [1.9, 0.0],
    ] as const) {
      put(
        machines,
        "plank",
        fx,
        0.86,
        fz,
        [0.46, 0.04, 0.04],
        [0, a, b],
        0x1a1411,
      );
    }

    box(
      machines,
      fx - 0.68,
      0,
      fz + 0.1,
      [0.9, 0.05, 0.12],
      WOOD[0],
      [0, 0.5, 0],
    );
    box(
      machines,
      fx - 0.66,
      0.05,
      fz + 0.12,
      [0.8, 0.05, 0.1],
      WOOD[1],
      [0, 0.42, 0],
    );
    solid(machineBoxes, fx - 0.29, fx + 0.29, fz - 0.29, fz + 0.29, 0.9);
    map.addFireDrum({
      id: "fire-drum-chamber",
      x: fx,
      y: 0.82,
      z: fz,
      glow: 0.28 * CHAMBER_LIGHT,
    });
    map.addDecal({
      id: "decal-room-chamber-fire-soot",
      kind: "stain",
      x: fx,
      z: fz,
      y: 0,
      width: 1.8,
      depth: 1.8,
      rotation: 0.4,
      color: 0x0d0c0b,
      alpha: 0.5,
    });
  }

  // ----------------------------------------------------- the fallen slab
  // A ceiling slab that came down by the vent and lies flat on the floor, with
  // the rubble that came down with it in a spill round its edges.
  {
    put(
      debris,
      "slab",
      19.65,
      0.14,
      -0.5,
      [2.5, 0.28, 1.75],
      [0, 0.06, 0],
      CONCRETE[0],
    );
    solid(debrisBoxes, XW, 20.9, -1.4, 0.4, 0.3);

    for (let n = 0; n < 14; n++) {
      const east = n < 7;

      layOn(
        debris,
        "rock",
        east ? 21.0 + random() * 0.8 : XW + 0.3 + random() * 2.4,
        east
          ? -1.6 + random() * 2.2
          : (n % 2 ? -1.65 : 0.65) + (random() - 0.5) * 0.2,
        [0.15 + random() * 0.3, 0.16, 0.15 + random() * 0.25],
        [random() * 0.5, random() * Math.PI * 2, random() * 0.5],
        pick(CONCRETE),
      );
    }
  }

  // ---------------------------------------------- the hall's east half
  // The hall runs on east past the arena's old east edge (x 32) to its east
  // wall at x 37.4, with that wall's services (switchgear, cable tray, boiler,
  // the burning drum) where they were against it, now at the new wall. Its
  // east half has a standing column and a broken one, a slab lying in the
  // south corner, rubble, and the ceiling partly down. The middle is open.
  {
    for (const [name, x, z, height] of [
      ["east-a", 32.4, -2.3, ceiling],
      ["east-b-stump", 34.6, -0.7, 1.5],
    ] as const) {
      column(name, x, z, height);
      box(dress, x, 0, z, [1.1, 0.22, 1.1], CONCRETE[1]);

      if (height === ceiling) {
        box(dress, x, ceiling - 0.2, z, [1.08, 0.2, 1.08], CONCRETE[1]);
      }
    }

    // The broken column's stump: bars out of its fractured top, fragments.
    stumpBars(34.6, -0.7, 1.5);

    for (let k = 0; k < 6; k++) {
      const size = 0.1 + random() * 0.1;

      put(
        dress,
        "rock",
        34.6 + (random() - 0.5) * 0.7,
        1.5 - size * 0.25,
        -0.7 + (random() - 0.5) * 0.7,
        [size * 1.2, size * 0.8, size],
        [random() * 0.5, random() * Math.PI * 2, random() * 0.5],
        pick(FRACTURE),
      );
    }

    // Deep beams under the ceiling: one the length of the first hall over its
    // column; one across it over the stump, broken between z -1.9 and 0.3
    // with bars bridging the gap and sagging.
    box(dress, 34.0, ceiling - 0.65, -2.3, [7.1, 0.65, 0.5], CONCRETE[2]);
    box(dress, 34.6, ceiling - 0.65, -3.1, [0.5, 0.65, 2.4], CONCRETE[2]);
    box(dress, 34.6, ceiling - 0.65, 0.7, [0.5, 0.65, 0.8], CONCRETE[2]);

    for (const dx of [-0.15, 0.15]) {
      polyline(
        dress,
        [34.6 + dx, ceiling - 0.45, -1.9],
        [
          [0, -0.3, 0.5],
          [0, -0.2, 0.5],
          [0, 0.1, 0.6],
          [0, 0.2, 0.5],
        ],
        0.034,
        REBAR_BARE,
      );
    }

    // The ceiling where it has come down: bare reinforcement, a fragment
    // sagging from its bars, and a girder pulled half out of its seat.
    bare(33.8, -3.4, 2.0, 1.3);
    bare(34.2, 5.4, 1.6, 1.2);
    box(
      dress,
      34.4,
      ceiling - 0.5,
      2.9,
      [1.7, 0.14, 1.3],
      CONCRETE[2],
      [0.1, 0.3, 0.2],
    );

    for (const [x, z] of [
      [33.6, 2.3],
      [35.2, 2.3],
      [33.6, 3.5],
      [35.2, 3.5],
    ] as const) {
      polyline(
        dress,
        [x, ceiling, z],
        [
          [0, -0.2, 0],
          [0.04, -0.2, 0.03],
        ],
        0.03,
        REBAR_BARE,
      );
    }

    between(
      dress,
      [31.0, ceiling - 0.1, -6.8],
      [31.9, ceiling - 1.7, -6.2],
      0.14,
      STEEL_DARK,
      0.28,
    );

    // Conduits: two pipes along the first hall's north wall on brackets (the
    // big one ends in a broken drop), a cable tray length half off its hangers.
    put(dress, "pipe", 33.6, 2.85, -7.0, [6.6, 0.2, 0.2], [0, 0, 0], PIPE);
    put(
      dress,
      "pipe",
      33.3,
      2.52,
      -7.05,
      [6.0, 0.12, 0.12],
      [0, 0, 0],
      PIPE_OLD,
    );

    for (const x of [31.0, 32.6, 34.2, 35.8]) {
      box(dress, x, 2.62, -7.1, [0.06, 0.34, 0.06], STEEL_DARK);
    }

    between(dress, [36.9, 2.85, -7.0], [37.2, 2.05, -6.95], 0.2, PIPE, 0.2);
    box(dress, 32.8, 2.2, -6.95, [2.2, 0.05, 0.34], STEEL_DARK, [0, 0, 0.12]);
    // A fallen slab lying flat in the south corner.
    put(
      debris,
      "slab",
      33.0,
      0.17,
      4.7,
      [2.2, 0.32, 1.4],
      [0, 0.12, 0],
      CONCRETE[3],
    );
    solid(debrisBoxes, 31.9, 34.1, 4.0, 5.4, 0.34);

    // Rubble piles under the other damage, each with its solid box.
    for (const [px, pz, count] of [[35.0, 4.9, 4]] as const) {
      for (let k = 0; k < count; k++) {
        const size = k < 2 ? 0.34 + random() * 0.2 : 0.16 + random() * 0.2;
        const ang = random() * Math.PI * 2;
        const r = k < 2 ? random() * 0.15 : 0.1 + random() * 0.4;

        put(
          debris,
          k % 4 === 3 ? "slab" : "rock",
          px + Math.cos(ang) * r,
          0.1 + k * 0.09,
          pz + Math.sin(ang) * r,
          [size * 1.25, size * 0.7, size],
          [random() * 0.4, random() * Math.PI * 2, random() * 0.4],
          pick(CONCRETE),
        );
      }

      solid(debrisBoxes, px - 0.25, px + 0.25, pz - 0.25, pz + 0.25, 0.28);
    }

    // Fractured concrete spilled at the openings and under the damage, kept
    // off the way through.
    const spills = [
      [30.3, 31.6, -4.5, -2.6],
      [30.3, 31.4, 0.3, 1.1],
      [35.0, 36.0, -1.8, -0.3],
      [30.4, 31.6, 4.6, 5.5],
    ] as const;

    for (let k = 0; k < 14; k++) {
      const [x0, x1, z0, z1] = spills[k % spills.length];

      layOn(
        debris,
        "rock",
        x0 + random() * (x1 - x0),
        z0 + random() * (z1 - z0),
        [0.14 + random() * 0.28, 0.16, 0.14 + random() * 0.22],
        [random() * 0.5, random() * Math.PI * 2, random() * 0.5],
        pick(CONCRETE),
      );
    }

    // Damp patches on the floor under the leaks and the collapse.
    [
      [33.5, -2.0, 3.0, 2.4],
      [32.5, 4.2, 2.8, 2.2],
    ].forEach(([x, z, w, d], i) => {
      map.addDecal({
        id: `decal-room-chamber-damp-e${i}`,
        kind: "stain",
        x,
        z,
        y: 0,
        width: w,
        depth: d,
        rotation: i * 0.9,
        color: 0x040201,
        alpha: 0.38,
      });
    });
  }

  // ------------------------------------------------- detailing: wear and damage
  // Restrained: a few damaged pillars among intact ones, hairline cracks on the
  // floor and ceiling, floor joints, dust along the walls, one hanging conduit.
  // Nothing here is on the central route, and nothing but the chips' fallen
  // lumps (low, off to the sides) is a solid.
  {
    // Dust and dirt in patches along the walls and in the corners.
    [
      [19.6, -6.7, 2.8, 1.5],
      [36.4, -6.3, 2.6, 1.3],
      [36.5, 5.0, 2.4, 1.6],
      [21.2, 5.0, 2.2, 1.6],
      [28.4, -6.8, 3.0, 1.1],
    ].forEach(([x, z, w, d], i) => {
      map.addDecal({
        id: `decal-room-chamber-dust-${i}`,
        kind: "stain",
        x,
        z,
        y: 0,
        width: w,
        depth: d,
        rotation: i * 1.3,
        color: 0x0b0604,
        alpha: 0.22,
      });
    });

    // One disconnected conduit: clamped to the ceiling along x, its last
    // length hanging free from the final clamp, cable ends hanging out of it.
    for (const x of [27.6, 29.0, 30.4]) {
      box(dress, x, ceiling - 0.2, -4.2, [0.08, 0.06, 0.1], STEEL_DARK);
      box(dress, x, ceiling - 0.06, -4.2, [0.1, 0.06, 0.12], STEEL_DARK);
    }

    put(
      dress,
      "pipe",
      29.0,
      ceiling - 0.28,
      -4.2,
      [3.6, 0.1, 0.1],
      [0, 0, 0],
      PIPE_OLD,
    );
    between(
      dress,
      [30.8, ceiling - 0.28, -4.2],
      [31.2, ceiling - 0.95, -4.15],
      0.1,
      PIPE_OLD,
    );

    for (const dz of [-0.03, 0.03]) {
      polyline(
        dress,
        [31.2, ceiling - 0.95, -4.15 + dz],
        [
          [0.02, -0.15, dz],
          [0.05, -0.12, dz * 2],
        ],
        0.015,
        CABLE,
      );
    }

    // More wall damage on the perimeter: two on the north wall, one on the east.
    spall("N", -7.2, 30.4, 1.5, 0.9, 1.2);
    spall("N", -7.2, 35.0, 1.2, 0.7, 1.0);
    spall("E", XE, -0.9, 1.3, 0.9, 1.2);

    // Spalled patches: the skin and a little of the core gone, no steel.
    spall("W", XW, -1.0, 0.8, 0.5, 0.42, true);
    spall("N", -7.2, 33.0, 2.35, 0.6, 0.45, true);

    // Edges broken round the openings: the jambs where the vestibule opens
    // into the hall, and the edges of the weak sections' recesses. Chips at
    // different heights, each its own size; no two alike.
    brokenEdgeAt(kit, 21.7, -7.2, [
      { y0: 0.9, y1: 1.5, depth: 0.1, severity: "light" },
      { y0: 2.05, y1: 2.4, depth: 0.08, severity: "light" },
    ]);
    brokenEdgeAt(kit, 25.3, -7.2, [
      { y0: 0.85, y1: 1.2, depth: 0.08, severity: "light" },
      { y0: 1.75, y1: 2.5, depth: 0.11, severity: "light" },
    ]);
    brokenEdgeAt(kit, XW, -5.1, [
      { y0: 1.1, y1: 1.75, depth: 0.1, severity: "light" },
    ]);
    brokenEdgeAt(kit, XW, 4.3, [
      { y0: 0.55, y1: 0.95, depth: 0.09, severity: "light" },
      { y0: 2.3, y1: 2.6, depth: 0.07, severity: "light" },
    ]);
  }

  // ------------------------------------------------- the weakened sections
  WEAK.forEach((w, i) => {
    const z0 = w.z - w.half;
    const z1 = w.z + w.half;
    const faceIn = 18 + PANEL;
    // (In the broken-through one, what lay across and in the recess is gone:
    // the opening and its rubble are RuinsExit's. Still made, so the random
    // numbers run on as they did, and thrown away.)
    const across: PileElement[] = i === EXIT_SECTION ? [] : dress;
    const fallen: PileElement[] = i === EXIT_SECTION ? [] : debris;

    // Reinforcement in the recess: verticals (some cut, some bent out into the
    // hall) and horizontals, in front of the panel face.
    const planeV = faceIn + 0.02;
    const planeH = faceIn + 0.055;
    const tone = (): number => (random() < 0.4 ? REBAR_BARE : REBAR);

    for (let z = z0 + 0.2; z < z1 - 0.1; z += 0.28) {
      const bottom = random() < 0.35 ? 0.35 + random() * 0.6 : 0.12;
      const top =
        random() < 0.45 ? ceiling - 0.4 - random() * 1.1 : ceiling - 0.08;

      between(across, [planeV, bottom, z], [planeV, top, z], 0.035, tone());
    }

    for (let y = 0.6; y < ceiling - 0.3; y += 0.62) {
      if (random() < 0.8) {
        between(
          across,
          [planeH, y + (random() - 0.5) * 0.06, z0 + 0.1 + random() * 0.5],
          [planeH, y, z1 - 0.1 - random() * 0.9],
          0.03,
          REBAR,
        );
      }
    }

    // The arena face: a spalled patch low down with bars poking out of it.
    const pz = w.z + (i % 2 ? -0.5 : 0.45);

    for (let k = 0; k < 8; k++) {
      const size = 0.07 + random() * 0.09;

      put(
        across,
        "rock",
        17.98,
        0.75 + random() * 0.5,
        pz + (random() - 0.5) * 0.6,
        [size * 0.5, size, size],
        [random() * 0.5, random() * Math.PI * 2, random() * 0.5],
        pick(FRACTURE),
      );
    }

    for (let k = 0; k < 4; k++) {
      between(
        across,
        [18.05, 0.85 + random() * 0.4, pz - 0.2 + k * 0.13],
        [
          17.84 - random() * 0.14,
          0.8 + random() * 0.35,
          pz - 0.2 + k * 0.13 + (random() - 0.5) * 0.1,
        ],
        0.035,
        tone(),
      );
    }

    // Steel round it: a column each side, a band across the recess bolted to
    // the stub walls and sagging at one end, a brace propped under it.
    for (const side of [-1, 1]) {
      map.createSteelColumn(
        `room-ruins-chamber-column-${i + 1}${side < 0 ? "a" : "b"}`,
        XW + 0.15,
        w.z + side * (w.half + 0.3),
        0,
        ceiling,
        0.3,
        "z",
      );
    }

    between(
      across,
      [XW + 0.15, 1.35 + (i === 1 ? 0.08 : 0), z0 - 0.1],
      [XW + 0.15, 1.2 - (i === 1 ? 0.08 : 0), z1 + 0.1],
      0.12,
      STEEL_DARK,
      0.04,
    );

    const lean = i % 2 ? -1 : 1;

    between(
      across,
      [XW + 0.55, 0.05, w.z + lean * 0.5],
      [XW + 0.03, 2.3, w.z + lean * 0.35],
      0.14,
      STEEL,
      0.14,
    );
    box(across, XW + 0.55, 0, w.z + lean * 0.5, [0.4, 0.03, 0.4], STEEL_DARK);

    // What fell out of the recess, in front of it.
    for (let n = 0; n < 9; n++) {
      const size = 0.08 + Math.pow(random(), 1.6) * 0.34;

      layOn(
        fallen,
        random() < 0.2 ? "slab" : "rock",
        faceIn + size * 0.5 + Math.pow(random(), 1.4) * 1.4,
        w.z + (random() - 0.5) * (w.half * 2 + 0.4),
        [size * 1.2, size * 0.7, size],
        [random() * 0.3, random() * Math.PI * 2, random() * 0.3],
        pick(CONCRETE),
      );
    }

    for (let n = 0; n < 3; n++) {
      put(
        fallen,
        "brick",
        faceIn + 0.2 + random() * 0.9,
        0.035,
        w.z + (random() - 0.5) * 2.2,
        [0.17, 0.06, 0.09],
        [0, random() * Math.PI, 0],
        pick(BRICK),
      );
    }
  });

  // ------------------------------------------------- the far end: storage
  // A neglected storage and maintenance bay. On the back wall one run of old
  // steel shelving racking (three decks, two bays, about 2 m tall: a working
  // rack, not a display), its paint worn to rust at the feet and joints, one
  // upright knocked out of line low down, a deck panel gone; a few boxes,
  // tool containers and spare parts on it, one deck nearly bare. On the east
  // wall a workbench (a timber top on a welded frame, a drawer pedestal, a
  // pegboard on the wall with a few tools). On the west wall the bay's
  // distribution board, its conduits run up into a tray under the ceiling.
  // Two crates on the west side, a drum and stacked pallets by the rack.
  // The middle stays open. (All placed by hand: no random numbers, so
  // nothing else moves.)
  {
    const p = new Pieces();
    const { back, levels, rack } = FAR_STORE;
    // Dark, aged steel; edges worn bright; rust and grime.
    const UPRIGHT = 0x2e3331;
    const BEAM = 0x3a3430;
    const DECK = 0x3c413f;
    const RUST = 0x5e3a26;
    const WORN = 0x7d837c;
    const GRATE = 0x161818;
    const GRIME = 0x2a2620;
    const STEEL = 0x434a46;
    const STEEL_DARK = 0x262b29;
    const STEEL_BARE = 0x8a8e88;
    const LABEL = 0x8e8a76;
    const TANK_GREEN = 0x34423a;
    const CYLINDER_GREY = 0x4e5552;
    const GLASS = 0x8fa39a;
    const VENOM_DIM = 0x1d4a24;
    const TUBING = 0x262a26;
    /** A round pipe between two points, drawn with the bay's pieces. */
    const pipe = (a: V3, b: V3, d: number, color: number): void =>
      run(p, [a, b], d, color, false);
    const zf = back - rack.depth;
    const zb = back - 0.05;
    const zMid = back - rack.depth / 2;
    const xs = [rack.a, (rack.a + rack.b) / 2, rack.b];

    // ---- The rack, taken over by Bane's people as an equipment rack for
    // the Venom work: a heavier frame than a store's shelving, dark steel worn
    // bright at the edges, grimy and rusting at its feet and joints, three
    // grated decks on the same levels as before. The west bay's top deck has
    // a panel cut out for the tube to stand through.
    for (const x of xs) {
      for (const z of [zf, zb]) {
        box(machines, x, 0, z, [0.16, 0.014, 0.16], UPRIGHT);
        box(machines, x, 0.014, z, [0.09, 0.18, 0.09], RUST);
        box(machines, x, 0.19, z, [0.085, rack.top - 0.19, 0.085], UPRIGHT);
        // The edges worn bright where things were dragged past.
        box(machines, x, 0.7, z - 0.044, [0.03, 0.5, 0.004], WORN);
      }

      // Cross ties and a diagonal brace in each frame.
      for (const y of [0.35, 1.25, rack.top - 0.08]) {
        box(machines, x, y, zMid, [0.05, 0.04, zb - zf], UPRIGHT);
      }

      between(machines, [x, 0.38, zf + 0.04], [x, 1.25, zb - 0.04], 0.035, UPRIGHT);
      box(machines, x, rack.top - 0.1, back - 0.04, [0.05, 0.08, 0.08], RUST);
    }

    // Beams and grated decks, bay by bay.
    for (let bay = 0; bay < 2; bay++) {
      const a = xs[bay] + 0.045;
      const b = xs[bay + 1] - 0.045;

      levels.forEach((y, i) => {
        box(machines, (a + b) / 2, y - 0.1, zb, [b - a, 0.1, 0.05], BEAM);

        // The west bay's top deck was taken out to stand the tube in: only
        // its back beam is left, and the bolt holes of the front one.
        if (bay === 0 && i === 2) {
          for (const x of [a + 0.02, b - 0.02]) {
            box(machines, x, y - 0.07, zf - 0.044, [0.03, 0.03, 0.004], GRATE);
          }

          return;
        }

        box(machines, (a + b) / 2, y - 0.1, zf, [b - a, 0.1, 0.05], BEAM);
        box(machines, (a + b) / 2, y - 0.012, zf - 0.027, [b - a, 0.008, 0.004], WORN);
        // Rust run down from each beam's end clip.
        box(machines, a + 0.03, y - 0.2, zf - 0.028, [0.04, 0.1, 0.004], RUST);

        const panels = [0, 1, 2];

        for (const k of panels) {
          const x0 = a + ((b - a) * k) / 3 + 0.015;
          const x1 = a + ((b - a) * (k + 1)) / 3 - 0.015;

          box(machines, (x0 + x1) / 2, y - 0.025, zMid, [x1 - x0, 0.025, zb - zf - 0.04], DECK);

          // Grating: dark slots across each panel.
          for (let s = x0 + 0.04; s < x1 - 0.02; s += 0.07) {
            box(machines, s, y - 0.002, zMid, [0.02, 0.003, zb - zf - 0.08], GRATE);
          }
        }
      });
    }

    // Grime along the decks' front edges and down the frame.
    for (const [x, y, h] of [
      [22.6, 0.6, 0.22],
      [24.1, 1.3, 0.18],
      [24.3, 0.85, 0.11],
    ] as const) {
      box(machines, x, y - h, zf - 0.028, [0.18, h, 0.004], GRIME);
    }

    const W = { a: xs[0], b: xs[1] };

    // ---- The Venom tube: a sealed base and head, two clamp bands held back
    // to a cross member between the rear uprights, pipes in and out.
    const T = RACK_VENOM_TUBE;
    const capD = T.r * 2 + 0.08;

    p.post(T.x, levels[1], T.z, 0.03, capD + 0.06, STEEL_DARK);
    p.post(T.x, levels[1] + 0.03, T.z, T.base - levels[1] - 0.03, capD, STEEL);
    p.post(T.x, T.base + T.height, T.z, 0.1, capD, STEEL);
    p.post(T.x, T.base + T.height + 0.1, T.z, 0.03, capD + 0.04, STEEL_DARK);
    p.post(T.x, T.base + T.height + 0.13, T.z, 0.05, 0.08, STEEL);

    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + 0.2;

      for (const y of [levels[1] + 0.03, T.base + T.height + 0.1]) {
        p.post(T.x + Math.cos(a) * (capD / 2 + 0.01), y, T.z + Math.sin(a) * (capD / 2 + 0.01), 0.04, 0.025, k === 3 ? RUST : WORN);
      }
    }

    for (const y of [T.base + 0.3, T.base + 0.78]) {
      p.post(T.x, y, T.z, 0.04, T.r * 2 + 0.035, STEEL_DARK);
      box(machines, (W.a + W.b) / 2, y, zb - 0.03, [W.b - W.a - 0.08, 0.04, 0.04], UPRIGHT);
      box(machines, T.x, y + 0.005, (T.z + T.r + zb) / 2, [0.03, 0.03, zb - T.z - T.r], STEEL_DARK);
      // The clamp's bolt, proud of the band.
      p.box(T.x + T.r + 0.02, y, T.z - 0.02, 0.03, 0.04, 0.03, WORN);
    }

    // A small plate on the base: its label, and a biohazard diamond.
    p.box(T.x, levels[1] + 0.05, T.z - capD / 2 - 0.002, 0.12, 0.05, 0.004, LABEL);
    diamondPlate(p, T.x, T.base + T.height + 0.08, T.z - capD / 2 - 0.004, 0.07);

    // The pressure tank on the bottom deck under it (lying on saddles), the
    // tube's bottom feed coming down into it with a valve.
    const tank = { x: 22.8, y: levels[0] + 0.25, z: zMid - 0.01, d: 0.42, l: 0.86 };

    for (const dx of [-0.28, 0.28]) {
      p.box(tank.x + dx, levels[0], tank.z, 0.06, 0.1, 0.34, STEEL_DARK);
    }

    p.bar(tank.x, tank.y, tank.z, tank.l, tank.d, TANK_GREEN);
    p.bar(tank.x - tank.l / 2, tank.y, tank.z, 0.05, tank.d * 0.9, STEEL_DARK);
    p.bar(tank.x + tank.l / 2, tank.y, tank.z, 0.05, tank.d * 0.9, STEEL_DARK);
    p.box(tank.x - 0.12, tank.y - 0.05, tank.z - tank.d / 2 - 0.004, 0.2, 0.12, 0.004, RUST);
    p.box(tank.x + 0.2, tank.y + 0.02, tank.z - tank.d / 2 - 0.004, 0.14, 0.07, 0.004, LABEL);
    diamondPlate(p, tank.x + 0.02, tank.y + 0.07, tank.z - tank.d / 2 - 0.006, 0.08);

    const feedZ = zb - 0.08;

    pipe([T.x, levels[1] + 0.06, T.z], [T.x, levels[1] + 0.06, feedZ], 0.045, STEEL);
    pipe([T.x, levels[1] + 0.06, feedZ], [T.x, tank.y + 0.17, feedZ], 0.045, STEEL);
    p.post(T.x, 0.66, feedZ, 0.09, 0.09, STEEL_DARK);
    handWheel(p, T.x, 0.71, feedZ - 0.07);

    // Out of the head and up into a header along the back, over to the east
    // bay's small tank; a gauge and a valve on it, carried on wall brackets.
    const headerY = rack.top + 0.24;
    const headerZ = back - 0.1;
    const mini = { x: 24.28, d: 0.3, h: 0.4 };

    run(
      p,
      [
        [T.x, T.base + T.height + 0.17, T.z],
        [T.x, headerY, T.z],
        [T.x, headerY, headerZ],
        [mini.x, headerY, headerZ],
        [mini.x, headerY, zMid],
        [mini.x, levels[2] + mini.h, zMid],
      ],
      0.05,
      STEEL,
      false,
    );

    for (const x of [T.x, mini.x]) {
      p.bar(x, headerY, headerZ, 0.08, 0.08, STEEL_DARK);
    }

    for (const x of [23.2, 23.95]) {
      box(machines, x, headerY - 0.02, back - 0.06, [0.04, 0.04, 0.12], STEEL_DARK);
    }

    gaugeFront(p, 23.55, headerY, headerZ - 0.05);
    p.post(23.85, headerY - 0.05, headerZ, 0.1, 0.075, STEEL_DARK);
    handWheel(p, 23.85, headerY + 0.08, headerZ - 0.07);

    // The east bay's top deck: the small tank (a domed head, a gauge), a
    // narrow glass column beside it tubed into it, and a length of tubing
    // pulled off its spigot, hanging in front of the bay.
    p.post(mini.x, levels[2], zMid, mini.h, mini.d, TANK_GREEN);
    p.post(mini.x, levels[2] + mini.h, zMid, 0.03, mini.d - 0.06, STEEL_DARK);
    p.box(mini.x, levels[2] + 0.06, zMid - mini.d / 2 - 0.004, 0.16, 0.05, 0.004, RUST);
    gaugeFront(p, mini.x + 0.08, levels[2] + 0.28, zMid - mini.d / 2 - 0.03);
    p.post(23.78, levels[2], zMid, 0.03, 0.12, STEEL_DARK);
    p.post(23.78, levels[2] + 0.03, zMid, 0.36, 0.07, GLASS);
    p.post(23.78, levels[2] + 0.05, zMid, 0.12, 0.055, VENOM_DIM);
    p.post(23.78, levels[2] + 0.39, zMid, 0.03, 0.08, STEEL_DARK);
    run(p, [[23.78, levels[2] + 0.42, zMid], [23.95, levels[2] + 0.5, zMid - 0.02], [mini.x - 0.1, levels[2] + 0.3, zMid - 0.05]], 0.022, TUBING);
    p.post(mini.x + 0.12, levels[2] + 0.12, zMid - 0.12, 0.05, 0.03, STEEL_BARE);
    run(p, [[mini.x + 0.14, levels[2] + 0.12, zMid - 0.16], [mini.x + 0.2, levels[2] - 0.05, zf - 0.08], [mini.x + 0.22, 1.18, zf - 0.12], [mini.x + 0.18, 1.08, zf - 0.13]], 0.024, TUBING);

    // A small gauge manifold off the header over the west bay, on a short
    // drop pipe.
    p.post(23.15, headerY - 0.24, headerZ, 0.24, 0.035, STEEL);
    p.box(23.15, headerY - 0.32, headerZ - 0.02, 0.22, 0.09, 0.08, STEEL_DARK);
    gaugeFront(p, 23.09, headerY - 0.28, headerZ - 0.07);
    gaugeFront(p, 23.22, headerY - 0.28, headerZ - 0.07);

    // The west bay's middle deck: a sealed canister on the tube's east side;
    // a second narrow glass vessel, a dried green line in it, stands by the
    // glass column on the east bay's top deck.
    sealedCanister(p, 23.22, levels[1], zMid + 0.02, 0.15, 0.32);
    p.post(23.6, levels[2], zMid + 0.06, 0.3, 0.06, GLASS);
    p.post(23.6, levels[2] + 0.02, zMid + 0.06, 0.12, 0.048, VENOM_DIM);
    p.post(23.6, levels[2] + 0.3, zMid + 0.06, 0.02, 0.045, STEEL_DARK);

    // The east bay's bottom deck: two cylinders of different sizes and a
    // small canister, each with its label. (The middle deck above them is
    // bare.)
    p.post(23.74, levels[0], zMid, 0.56, 0.2, CYLINDER_GREY);
    p.post(23.74, levels[0] + 0.56, zMid, 0.05, 0.08, STEEL_BARE);
    p.post(23.74, levels[0] + 0.44, zMid, 0.04, 0.205, HAZARD);
    diamondPlate(p, 23.74, levels[0] + 0.3, zMid - 0.104, 0.07);
    p.post(24.14, levels[0], zMid + 0.02, 0.4, 0.3, TANK_GREEN);
    p.post(24.14, levels[0] + 0.4, zMid + 0.02, 0.025, 0.2, STEEL_DARK);
    p.box(24.14, levels[0] + 0.12, zMid + 0.02 - 0.152, 0.16, 0.1, 0.004, LABEL);
    p.box(24.12, levels[0] + 0.02, zMid + 0.02 - 0.152, 0.1, 0.08, 0.004, RUST);
    sealedCanister(p, 24.5, levels[0], zMid - 0.04, 0.14, 0.26);

    // Damaged tubing off the tank's end valve, down over the deck's edge
    // to the floor, its end lying loose.
    p.post(tank.x - tank.l / 2 - 0.05, tank.y - 0.04, tank.z, 0.08, 0.06, STEEL_DARK);
    run(p, [[tank.x - tank.l / 2 - 0.05, tank.y, tank.z - 0.05], [W.a + 0.08, 0.32, zf - 0.08], [W.a + 0.1, 0.05, zf - 0.22], [W.a + 0.3, 0.02, zf - 0.38], [W.a + 0.55, 0.02, zf - 0.32]], 0.03, TUBING);

    // ---- The drum by the rack's east end, and two pallets stacked beside it.
    drum(p, FAR_STORE.drum.x, FAR_STORE.drum.z, 0x3a3f3a);
    pallet(p, FAR_STORE.pallets.x, FAR_STORE.pallets.z, 0.8, 0.6, 0.08);

    for (const e of p.elements.slice(-9)) {
      // (The second pallet: the first one's pieces again, a pallet higher.)
      p.elements.push({ ...e, y: e.y + 0.125, ry: e.ry - 0.06 });
    }

    // ---- Crates on the west side.
    const [c1, c2] = FAR_STORE.crates;

    crate(p, c1.x, 0, c1.z, c1.w, c1.d, c1.h, 0.04, TIMBER_OLD);
    crate(p, c2.x, 0, c2.z, c2.w, c2.d, c2.h, -0.1, TIMBER_OLD);

    // ---- The workbench on the east wall: a welded steel frame, a thick
    // timber top, a drawer pedestal at its north end and a lower shelf at the
    // other, a pegboard on the wall behind it with a few tools.
    {
      const { x0, x1, z0, z1, top } = FAR_STORE.bench;
      const cx = (x0 + x1) / 2;
      const cz = (z0 + z1) / 2;
      const FRAME = 0x2f3337;

      // Legs (angle section) with a rail round them near the floor.
      for (const lx of [x0 + 0.04, x1 - 0.04]) {
        for (const lz of [z0 + 0.04, z1 - 0.04]) {
          box(machines, lx, 0, lz, [0.06, top - 0.06, 0.06], FRAME);
        }

        box(machines, lx, 0.12, cz, [0.04, 0.04, z1 - z0 - 0.08], FRAME);
      }

      for (const lz of [z0 + 0.04, z1 - 0.04]) {
        box(machines, cx, 0.12, lz, [x1 - x0 - 0.08, 0.04, 0.04], FRAME);
      }

      // The frame under the top, then the timber top (worn, stained).
      box(
        machines,
        cx,
        top - 0.1,
        cz,
        [x1 - x0 - 0.02, 0.04, z1 - z0 - 0.02],
        FRAME,
      );
      box(machines, cx, top - 0.06, cz, [x1 - x0, 0.06, z1 - z0], 0x5a4632);
      box(
        machines,
        cx - 0.06,
        top - 0.002,
        cz + 0.2,
        [0.3, 0.004, 0.42],
        0x3e3024,
      );

      // The drawer pedestal (three drawers, handles), north end.
      const pz = z0 + 0.3;

      box(
        machines,
        cx + 0.03,
        0.16,
        pz,
        [x1 - x0 - 0.12, top - 0.28, 0.48],
        0x3a4148,
      );

      for (const [y, h] of [
        [0.2, 0.22],
        [0.45, 0.15],
        [0.63, 0.12],
      ] as const) {
        box(machines, x0 + 0.04, y, pz, [0.012, h - 0.02, 0.44], 0x434b53);
        box(
          machines,
          x0 + 0.03,
          y + h / 2 - 0.02,
          pz,
          [0.02, 0.02, 0.12],
          0x22262a,
        );
      }

      // A lower shelf at the south end, a toolbox on it.
      box(machines, cx, 0.18, z1 - 0.45, [x1 - x0 - 0.1, 0.025, 0.8], DECK);
      toolbox(p, cx + 0.02, 0.205, z1 - 0.4, Math.PI / 2 + 0.1);

      // On the top: a bench vise at the north corner, a spanner left out, a
      // few small parts (bolts in a tin) and a work lamp's base without its
      // lamp. The middle is clear (the component's place on the bench).
      box(machines, x0 + 0.13, top, z0 + 0.12, [0.16, 0.1, 0.12], 0x2b2f34);
      box(
        machines,
        x0 + 0.03,
        top + 0.05,
        z0 + 0.12,
        [0.12, 0.025, 0.025],
        0x2b2f34,
      );
      box(
        machines,
        cx - 0.02,
        top,
        z1 - 0.32,
        [0.24, 0.012, 0.035],
        0x6a6e72,
        [0, 0.45, 0],
      );
      put(
        machines,
        "pipe",
        cx + 0.12,
        top + 0.035,
        z1 - 0.12,
        [0.07, 0.09, 0.09],
        [0, 0, Math.PI / 2],
        0x5c5a52,
      );

      // The pegboard on the wall behind it, two hangers with tools.
      box(machines, 27.08, top + 0.15, cz, [0.02, 0.75, 1.1], 0x4a3d30);
      box(machines, 27.06, top + 0.52, cz - 0.3, [0.02, 0.26, 0.04], 0x6a6e72);
      box(machines, 27.06, top + 0.48, cz + 0.05, [0.02, 0.3, 0.03], 0x5a4632);
      box(machines, 27.06, top + 0.6, cz + 0.05, [0.02, 0.06, 0.1], 0x2b2f34);
      box(machines, 27.06, top + 0.45, cz + 0.32, [0.02, 0.22, 0.05], 0x6a2a22);
    }

    // ---- The distribution board on the west wall: a steel cabinet on the
    // wall, its door standing a little open on the breakers, a warning label,
    // and three conduits from its top straight up into a cable tray that
    // runs along the wall under the ceiling and out of the bay.
    {
      const { z0, z1, y0, y1, depth } = FAR_STORE.board;
      const face = 20.9 + depth;
      const cz = (z0 + z1) / 2;

      box(
        machines,
        20.9 + depth / 2,
        y0,
        cz,
        [depth, y1 - y0, z1 - z0],
        0x3a4048,
      );
      box(
        machines,
        face + 0.002,
        y0 + 0.08,
        cz,
        [0.004, y1 - y0 - 0.16, z1 - z0 - 0.1],
        0x15181c,
      );

      for (const ry of [y0 + 0.32, y0 + 0.62, y0 + 0.9]) {
        for (let k = 0; k < 8; k++) {
          box(
            machines,
            face + 0.02,
            ry,
            z0 + 0.12 + k * 0.075,
            [0.035, 0.09, 0.06],
            k === 5 && ry > y0 + 0.6 ? 0x6a2a22 : 0x2a2d32,
          );
        }
      }

      // The door, hinged on its south edge, open about 20 degrees.
      put(
        machines,
        "plank",
        face + Math.sin(0.35) * (z1 - z0) * 0.5,
        (y0 + y1) / 2,
        z1 - Math.cos(0.35) * (z1 - z0) * 0.5,
        [0.025, y1 - y0 - 0.02, z1 - z0],
        [0, -0.35, 0],
        0x3f454d,
      );
      box(
        machines,
        face - 0.02,
        y1 - 0.2,
        z1 + 0.002,
        [0.1, 0.1, 0.004],
        HAZARD,
      );

      // The tray: under the ceiling along the wall, from beyond the board's
      // north to the bay's mouth (on hangers), and the conduits up into it.
      const tray = { y: ceiling - 0.22, z0: 6.05, z1: z1 + 0.6 };

      box(
        machines,
        21.05,
        tray.y,
        (tray.z0 + tray.z1) / 2,
        [0.28, 0.02, tray.z1 - tray.z0],
        STEEL_DARK,
      );

      for (const side of [20.92, 21.18]) {
        box(
          machines,
          side,
          tray.y,
          (tray.z0 + tray.z1) / 2,
          [0.02, 0.08, tray.z1 - tray.z0],
          STEEL_DARK,
        );
      }

      for (let hz = tray.z0 + 0.2; hz < tray.z1; hz += 0.6) {
        box(
          machines,
          21.05,
          tray.y + 0.02,
          hz,
          [0.03, ceiling - tray.y - 0.02, 0.03],
          STEEL_DARK,
        );
      }

      // Cables in the tray.
      for (const dx of [-0.07, 0, 0.06]) {
        box(
          machines,
          21.05 + dx,
          tray.y + 0.02,
          (tray.z0 + tray.z1) / 2,
          [0.035, 0.035, tray.z1 - tray.z0 - 0.04],
          0x1c1e22,
        );
      }

      for (const dz of [-0.25, 0, 0.22]) {
        box(machines, 20.97, y1, cz + dz, [0.06, 0.04, 0.06], STEEL_DARK);
        between(
          machines,
          [20.97, y1 + 0.04, cz + dz],
          [20.97, tray.y + 0.03, cz + dz],
          0.04,
          0x2a2d33,
        );
      }

      machineBoxes.push({
        minX: 20.9,
        maxX: face + 0.02,
        minZ: z0,
        maxZ: z1 + 0.1,
        bottom: y0,
        top: y1,
        exact: true,
      });
    }

    // ---- A few discarded things, against the walls and the rack: at the
    // rack's foot a gate valve thrown down, a gauge knocked off its fitting,
    // an empty carboy on its side, an empty canister tipped over, a cut
    // length of tubing; by the west wall a short broken board and two
    // bricks. (Nothing here stands in the way: all of it lies flat and low.)
    p.box(23.18, 0, zf - 0.14, 0.12, 0.1, 0.1, 0x262b29, 0.4);
    p.bar(23.18, 0.05, zf - 0.22, 0.06, 0.03, 0x8a8e88, 0.4 + Math.PI / 2);
    p.bar(23.18, 0.05, zf - 0.27, 0.02, 0.15, 0x2e3a30, 0.4 + Math.PI / 2);
    p.bar(23.5, 0.02, zf - 0.2, 0.035, 0.1, 0x40241a, 0, Math.PI / 2);
    p.bar(23.5, 0.039, zf - 0.2, 0.004, 0.08, 0x8e8a78, 0, Math.PI / 2);
    p.cable(22.45, 0.14, zf - 0.2, 0.38, 0.26, 0x6e7a6a, 0.3);
    p.post(22.45 + Math.cos(0.3) * 0.21, 0.1, zf - 0.2 - Math.sin(0.3) * 0.21, 0.08, 0.08, 0x15171a);
    p.cable(24.62, 0.07, zf - 0.18, 0.24, 0.14, 0x4a5048, -0.5);
    run(p, [[24.95, 0.015, zf - 0.05], [24.85, 0.015, zf - 0.3], [24.95, 0.015, zf - 0.5], [24.8, 0.015, zf - 0.62]], 0.026, 0x262a26);
    // A little Venom residue dried on the floor under the tube's bay.
    map.addDecal({
      id: "decal-room-chamber-rack-residue",
      kind: "stain",
      x: 22.75,
      z: zf - 0.22,
      y: 0,
      width: 0.75,
      depth: 0.34,
      rotation: 0.15,
      color: 0x0a2410,
      alpha: 0.45,
    });
    p.box(21.1, 0.02, 8.7, 0.7, 0.025, 0.12, 0x4e3a28, 1.45, 0, 0.05);
    p.box(21.16, 0, 8.15, 0.22, 0.07, 0.105, 0x6a4033, 0.4);
    p.box(21.2, 0.07, 8.15, 0.22, 0.07, 0.105, 0x58352c, 0.15);

    machineBoxes.push(...dressStoreBay(p, ceiling));

    // Dust and grit gathered where nobody walked.
    for (const [id, x, z, width, depth, rotation] of [
      ["trolley", 25.45, 11.05, 1.6, 0.6, 0.1],
      ["bench", 26.45, 9.25, 0.8, 1.5, -0.2],
      ["board", 21.5, 7.75, 0.9, 1.3, 0.3],
    ] as const) {
      map.addDecal({
        id: `decal-room-chamber-bay-dust-${id}`,
        kind: "stain",
        x,
        z,
        y: 0,
        width,
        depth,
        rotation,
        color: 0x2a241a,
        alpha: 0.4,
      });
    }

    for (const e of p.elements) machines.push(e);

    // What stops a body: the rack, the bench, the crates, the drum and the
    // pallets, each its drawn outline.
    solid(
      machineBoxes,
      rack.a - 0.08,
      rack.b + 0.08,
      zf - 0.05,
      back,
      rack.top,
    );

    {
      const { x0, x1, z0, z1, top } = FAR_STORE.bench;

      solid(machineBoxes, x0, x1, z0, z1, top);
    }

    for (const c of FAR_STORE.crates) {
      solid(
        machineBoxes,
        c.x - c.w / 2,
        c.x + c.w / 2,
        c.z - c.d / 2,
        c.z + c.d / 2,
        c.h,
      );
    }

    solid(
      machineBoxes,
      FAR_STORE.drum.x - 0.3,
      FAR_STORE.drum.x + 0.3,
      FAR_STORE.drum.z - 0.3,
      FAR_STORE.drum.z + 0.3,
      0.9,
    );
    solid(
      machineBoxes,
      FAR_STORE.pallets.x - 0.42,
      FAR_STORE.pallets.x + 0.42,
      FAR_STORE.pallets.z - 0.33,
      FAR_STORE.pallets.z + 0.33,
      0.25,
    );
  }

  // ------------------------------------------------------ lamp fixtures
  // Tube fixtures: old industrial fluorescent fittings, their tubes a deep
  // green throughout the chamber. Each is a sheet-steel channel (a top pan, two side
  // flanges and end plates, 0.4 m wide, 1.8 m long, 0.14 m deep) holding two
  // fat tubes (ChamberGlow draws the tubes and the frosted diffuser across the
  // open underside), with a painted reflector in the pan, tube holders at the
  // ends, and four flat hanger straps from the ceiling slab to the pan's ends,
  // bolted through plates on each side. Hung 0.55 m under the slab.
  for (const t of CHAMBER_TUBES) {
    const top = ceiling - 0.55;
    const long = TUBE_LENGTH + 0.2;

    box(dress, t.x, top, t.z, [0.42, 0.035, long], 0x2c3036);
    // The flanges, a lip turned in along each lower edge, and the end plates.
    for (const side of [-1, 1]) {
      box(
        dress,
        t.x + side * 0.2,
        top - 0.13,
        t.z,
        [0.025, 0.13, long],
        0x2c3036,
      );
      box(
        dress,
        t.x + side * 0.175,
        top - 0.13,
        t.z,
        [0.05, 0.02, long],
        0x2c3036,
      );
    }

    for (const end of [-1, 1]) {
      box(
        dress,
        t.x,
        top - 0.13,
        t.z + end * (long / 2 - 0.02),
        [0.42, 0.15, 0.04],
        0x25292e,
      );
      // The tube holder: a small block either end under each tube.
      for (const dx of [-0.075, 0.075]) {
        box(
          dress,
          t.x + dx,
          top - 0.11,
          t.z + end * (TUBE_LENGTH / 2 + 0.02),
          [0.06, 0.07, 0.05],
          0x15171a,
        );
      }
    }

    // The painted reflector in the pan, dull and dusty (tinged by its tubes).
    box(dress, t.x, top - 0.012, t.z, [0.34, 0.008, long - 0.1], 0x38403a);

    // Hanger straps: flat bar up to a plate on the slab, a clamp on the pan.
    for (const dz of [-0.65, 0.65]) {
      for (const side of [-1, 1]) {
        box(
          dress,
          t.x + side * 0.15,
          top + 0.035,
          t.z + dz,
          [0.03, ceiling - top - 0.035, 0.03],
          STEEL_DARK,
        );
        box(
          dress,
          t.x + side * 0.15,
          ceiling - 0.03,
          t.z + dz,
          [0.12, 0.03, 0.1],
          STEEL_DARK,
        );
        box(
          dress,
          t.x + side * 0.15,
          top - 0.005,
          t.z + dz,
          [0.08, 0.025, 0.07],
          STEEL_DARK,
        );
      }
    }
  }

  // The manifold the two pipes from the pit end in (they come through the wall
  // over the doorway at x 24.3 and 23.2): each runs on 0.6 m past the wall as a
  // flanged stub, drops through a short riser into one header pipe slung
  // across the doorway on two flat hanger straps bolted to the roof, with a
  // valve wheel, a pressure gauge and a junction box on its end. Above head
  // height; no box hung from the roof.
  {
    // (Their heights are the pit's: the pipes come through from it.)
    const hx = 23.75;
    const hz = -11.1;
    const hy = 3.05 - CHAMBER_FLOOR;
    const pipeBody = 0x59606a;

    // The stubs, with a flange where each leaves the wall.
    for (const [px, py] of [
      [24.3, 3.3 - CHAMBER_FLOOR],
      [23.2, 2.8 - CHAMBER_FLOOR],
    ] as const) {
      put(
        machines,
        "pipe",
        px,
        py,
        -11.4,
        [0.6, 0.26, 0.26],
        [0, Math.PI / 2, 0],
        pipeBody,
      );
      put(
        machines,
        "pipe",
        px,
        py,
        -11.69,
        [0.06, 0.4, 0.4],
        [0, Math.PI / 2, 0],
        STEEL_DARK,
      );
      // The riser into the header, with a collar.
      const lo = Math.min(py, hy);
      const hi = Math.max(py, hy);

      put(
        machines,
        "pipe",
        px,
        (lo + hi) / 2,
        hz,
        [hi - lo + 0.3, 0.24, 0.24],
        [0, 0, Math.PI / 2],
        pipeBody,
      );
      put(
        machines,
        "pipe",
        px,
        (lo + hi) / 2,
        hz,
        [0.1, 0.34, 0.34],
        [0, 0, Math.PI / 2],
        STEEL_DARK,
      );
    }

    // The header, with a flanged collar at each end and one in the middle.
    put(machines, "pipe", hx, hy, hz, [1.9, 0.4, 0.4], [0, 0, 0], pipeBody);

    for (const dx of [-0.95, -0.45, 0.0, 0.5, 0.95]) {
      put(
        machines,
        "pipe",
        hx + dx,
        hy,
        hz,
        [0.08, 0.5, 0.5],
        [0, 0, 0],
        STEEL_DARK,
      );
    }

    // Two flat hanger straps, bolted to the roof and clamped round the header.
    for (const dx of [-0.7, 0.7]) {
      box(
        machines,
        hx + dx - 0.025,
        hy + 0.2,
        hz - 0.1,
        [0.05, ceiling - hy - 0.2, 0.2],
        STEEL_DARK,
      );
      box(
        machines,
        hx + dx - 0.07,
        ceiling - 0.04,
        hz - 0.15,
        [0.14, 0.04, 0.3],
        STEEL_DARK,
      );
      box(
        machines,
        hx + dx - 0.07,
        hy - 0.24,
        hz - 0.1,
        [0.14, 0.04, 0.2],
        STEEL_DARK,
      );
    }

    // A valve on top (body, stem, wheel), a gauge on the front, a junction box.
    box(machines, hx + 0.25, hy + 0.2, hz - 0.1, [0.18, 0.22, 0.2], STEEL_DARK);
    box(
      machines,
      hx + 0.25 - 0.015,
      hy + 0.42,
      hz - 0.015,
      [0.03, 0.2, 0.03],
      STEEL_DARK,
    );
    put(
      machines,
      "pipe",
      hx + 0.25,
      hy + 0.64,
      hz,
      [0.03, 0.3, 0.3],
      [0, 0, Math.PI / 2],
      0x7a2a22,
    );
    put(
      machines,
      "pipe",
      hx - 0.2,
      hy,
      hz + 0.22,
      [0.06, 0.2, 0.2],
      [0, Math.PI / 2, 0],
      0x8a8068,
    );
    put(
      machines,
      "pipe",
      hx - 0.2,
      hy,
      hz + 0.19,
      [0.05, 0.1, 0.1],
      [0, Math.PI / 2, 0],
      STEEL_DARK,
    );
    box(machines, hx + 1.0, hy - 0.15, hz - 0.12, [0.24, 0.3, 0.2], 0x20252b);
    between(
      machines,
      [hx + 1.12, hy + 0.15, hz - 0.02],
      [hx + 1.12, ceiling - 0.05, hz - 0.02],
      0.08,
      0x2a2d33,
    );
  }

  // A ceiling fragment that has come away on one side and hangs by its
  // reinforcement from the cracked slab at x 20.2, z 4.2 (the rubble below it
  // is the drift at that spot): a plate tipped down, three bars out of the
  // slab holding it, its torn edge showing the bars' ends. Above head height.
  {
    const fx = 20.0;
    const fz = 4.0;

    put(
      dress,
      "slab",
      fx,
      ceiling - 0.5,
      fz,
      [0.9, 0.22, 0.75],
      [0.1, 0.4, 0.35],
      CONCRETE[0],
    );

    for (const dz of [-0.25, 0.0, 0.25]) {
      between(
        dress,
        [fx - 0.45, ceiling - 0.02, fz + dz],
        [fx - 0.2, ceiling - 0.4, fz + dz],
        0.04,
        REBAR,
      );
    }

    for (const dz of [-0.3, 0.1, 0.3]) {
      between(
        dress,
        [fx + 0.3, ceiling - 0.65, fz + dz],
        [fx + 0.45, ceiling - 0.85, fz + dz + 0.1],
        0.035,
        REBAR_BARE,
      );
    }
  }

  // ------------------------------------------------------ floor debris
  // Concrete and brick about the column feet and the walls' feet, thin along
  // the route; fuller where things fell (the south-east corner, the vent).
  const blocked = (x: number, z: number): boolean =>
    [...machineBoxes, ...debrisBoxes].some(
      (b) =>
        x > b.minX - 0.2 &&
        x < b.maxX + 0.2 &&
        z > b.minZ - 0.2 &&
        z < b.maxZ + 0.2,
    );

  // Debris comes from the damage: rubble lies in drifts under the wall spalls,
  // the broken column, the weak panels and the cracked slab, thinning with
  // distance from each; nothing is scattered over the whole floor.
  const SOURCES: Array<[number, number, number]> = [
    [18.8, -6.0, 1.0],
    [18.8, 0.35, 1.0],
    [18.8, -1.95, 0.8],
    [29.0, -0.6, 0.9],
    [29.0, 4.3, 0.8],
    [26.9, 2.5, 1.2],
    [23.0, -1.0, 1.4],
    [20.2, 4.2, 1.2],
    [25.3, 7.8, 1.1],
    [25.0, -8.2, 0.7],
    [21.8, -9.9, 0.7],
    [21.8, 9.0, 0.8],
  ];

  for (let n = 0; n < 190; n++) {
    const src = SOURCES[n % SOURCES.length];
    const spread = src[2] * (0.3 + Math.pow(random(), 0.7));
    const ang = random() * Math.PI * 2;
    const x = src[0] + Math.cos(ang) * spread;
    const z = src[1] + Math.sin(ang) * spread;

    if (x < XW + 0.2 || x > XE - 0.2 || z < -11 || z > 11.4) continue;

    // The way through the middle stays clear.
    if (x > 22.3 && x < 25.9 && z > -7 && z < 7 && random() < 0.85) continue;

    if (blocked(x, z)) continue;

    const roll = random();

    if (roll < 0.55) {
      const size = 0.06 + Math.pow(random(), 2) * 0.3;

      layOn(
        debris,
        "rock",
        x,
        z,
        [size * 1.2, size * 0.7, size],
        [random() * 0.4, random() * Math.PI * 2, random() * 0.4],
        pick(CONCRETE),
      );
    } else if (roll < 0.75) {
      put(
        debris,
        "brick",
        x,
        0.035,
        z,
        [random() < 0.4 ? 0.1 : 0.17, 0.06, 0.09],
        [0, random() * Math.PI, 0],
        pick(BRICK),
      );
    } else if (roll < 0.88) {
      put(
        debris,
        "plank",
        x,
        0.012,
        z,
        [0.22 + random() * 0.4, 0.022, 0.05 + random() * 0.18],
        [0, random() * Math.PI, 0],
        STEEL_DARK,
      );
    } else {
      put(
        debris,
        "plank",
        x,
        0.025,
        z,
        [0.4 + random() * 0.5, 0.045, 0.1 + random() * 0.06],
        [0, random() * Math.PI, 0],
        pick(WOOD),
      );
    }
  }

  // Rubble piles under the damage: a few big pieces settled together, the
  // smaller ones stacked on them (the grounding pass below rests each on what
  // is under it), with the pile's solid box a little inside its spread.
  for (const [px, pz, n] of [
    [26.2, -2.6, 7],
    [19.7, 4.2, 6],
    [28.6, 4.5, 5],
    [19.6, -6.3, 5],
    [25.2, 7.2, 5],
    [22.2, -9.8, 4],
  ] as const) {
    for (let k = 0; k < n; k++) {
      const size = k < 2 ? 0.34 + random() * 0.2 : 0.16 + random() * 0.2;
      const ang = random() * Math.PI * 2;
      const r = k < 2 ? random() * 0.15 : 0.1 + random() * 0.4;

      put(
        debris,
        k % 4 === 3 ? "slab" : "rock",
        px + Math.cos(ang) * r,
        0.1 + k * 0.09,
        pz + Math.sin(ang) * r,
        [size * 1.25, size * 0.7, size],
        [random() * 0.4, random() * Math.PI * 2, random() * 0.4],
        pick(CONCRETE),
      );
    }

    solid(debrisBoxes, px - 0.25, px + 0.25, pz - 0.25, pz + 0.25, 0.28);
  }

  // Short broken pipe sections and a fallen length of cable tray, lying on the
  // floor under the damage they came from (pipes rest on their own radius).
  for (const [px, pz, len, yaw] of [
    [28.6, -2.0, 0.9, 0.5],
    [19.7, 3.4, 0.7, -0.4],
    [24.9, 7.0, 0.6, 1.1],
  ] as const) {
    put(debris, "pipe", px, 0.07, pz, [len, 0.14, 0.14], [0, yaw, 0], PIPE);
    put(
      debris,
      "pipe",
      px + 0.05,
      0.07,
      pz + 0.02,
      [0.06, 0.2, 0.2],
      [0, yaw, 0],
      STEEL_DARK,
    );
  }

  box(debris, 20.3, 0, -4.9, [1.1, 0.07, 0.34], STEEL_DARK, [0, 0.35, 0]);
  box(debris, 20.3, 0.07, -4.9, [1.1, 0.06, 0.03], STEEL_DARK, [0, 0.35, 0]);

  // Bent reinforcement lying on the floor, grounded: bars run out of the
  // fallen beam's two pieces, each lying on the floor (a short bent end rising
  // onto the concrete it came out of).
  for (const [bx, bz, dir] of [
    [COL_E - 0.35, -3.35, -1],
    [COL_E - 0.8, -1.5, 1],
  ] as const) {
    for (let k = 0; k < 4; k++) {
      const x0 = bx - 0.2 + k * 0.13;

      polyline(
        debris,
        [x0, 0.2, bz],
        [
          [0, -0.12, dir * 0.12],
          [(random() - 0.5) * 0.15, -0.06, dir * (0.3 + random() * 0.3)],
          [(random() - 0.5) * 0.3, 0, dir * (0.3 + random() * 0.3)],
        ],
        0.034,
        random() < 0.5 ? REBAR : REBAR_BARE,
      );
    }
  }

  // Damp concrete: dark water-stained patches round the columns' feet, under
  // each leak, along the foot of the walls where the water runs, and under the
  // cracked slab.
  (
    [
      [COL_W, COL_Z[0], 2.4, 2.4],
      [COL_W, COL_Z[1], 2.6, 2.4],
      [COL_E, COL_EAST_Z, 2.2, 2.2],
      [24.25, -10.6, 2.6, 2.0],
      [29.0, -0.7, 2.0, 1.6],
      [22.0, 4.6, 3.2, 2.6],
      [26.5, 7.5, 2.4, 2.0],
      [18.9, -2.5, 1.6, 4.0],
      [25.0, -6.0, 3.0, 1.8],
      [21.5, 0.5, 3.0, 2.0],
    ] as const
  ).forEach(([x, z, w, d], i) => {
    map.addDecal({
      id: `decal-room-chamber-damp-${i}`,
      kind: "stain",
      x,
      z,
      y: 0,
      width: w,
      depth: d,
      rotation: i * 0.7,
      color: 0x040201,
      alpha: 0.46,
    });
  });

  // Water trails on the walls and piers under each leak: a thin dark run from
  // the pipe to the floor, widening at the foot.
  for (const [x, z, , top] of [[19.2, 2.7, "W", MAIN_Y]] as const) {
    const sign = 1;

    put(
      dress,
      "plank",
      x + sign * 0.008,
      top / 2,
      z,
      [0.006, top, 0.1],
      [0, 0, 0],
      0x2b2622,
    );
    put(
      dress,
      "plank",
      x + sign * 0.008,
      0.2,
      z,
      [0.006, 0.4, 0.28],
      [0, 0, 0],
      0x2b2622,
    );
  }

  // Water on the floor under the leaking pipe, and in the storage bay.
  for (const [x, z, w, d, rot, alpha] of [
    [24.0, 2.6, 2.2, 1.7, 0.4, 0.5],
    [28.8, -3.9, 1.4, 1.0, 0.2, 0.35],
    [21.3, 8.7, 1.8, 1.2, 0.8, 0.4],
  ] as const) {
    map.addDecal({
      id: `decal-room-chamber-water-${x}`,
      kind: "stain",
      x,
      z,
      y: 0,
      width: w,
      depth: d,
      rotation: rot,
      color: 0x0f1316,
      alpha,
    });
  }

  // ------------------------------------------- the storage bay's floor
  // The bay's floor is kept clear: the scattered rubble, the heap under the
  // ceiling damage by its entrance and its solid box are taken away (a few
  // recognisable discarded things are laid by the bay itself, against the
  // walls and the rack). Done after everything is laid out, so no random
  // draw changes and nothing elsewhere moves.
  {
    const inBay = (x: number, z: number): boolean =>
      x > 20.92 && x < 27.08 && z > 6.0 && z < 11.7;
    const heap = { x: 25.1, z: 7.2 };
    const kept = debris.filter((e) => !inBay(e.x, e.z) || e.y > 0.6);

    debris.length = 0;
    debris.push(...kept);

    const boxes = debrisBoxes.filter(
      (b) =>
        Math.hypot(
          (b.minX + b.maxX) / 2 - heap.x,
          (b.minZ + b.maxZ) / 2 - heap.z,
        ) > 0.5,
    );

    debrisBoxes.length = 0;
    debrisBoxes.push(...boxes);
  }

  // ------------------------------------------- the steps down from the pit
  // The chamber's floor is sunk below the pit's: from the doorway a landing
  // at the pit's level, then seven steps of 15 cm down the vestibule to the
  // floor (the eighth rise is the last step's edge). Solid concrete, worn,
  // a hazard nosing on each edge, a pipe handrail on the open west side
  // (the vestibule's fallen slab lies beside them). The rubble that had
  // fallen where they run is cleared.
  // (Wall to wall across the vestibule: a narrower flight would leave a
  // trench beside it a body could fall into and stick.)
  const STAIRS = {
    x0: 21.7,
    x1: 25.3,
    landing: -11.55,
    rise: -CHAMBER_FLOOR / 8,
    tread: 0.3,
  };
  const stairsEnd = STAIRS.landing + 7 * STAIRS.tread;

  {
    const inStairs = (x: number, z: number, pad = 0.05): boolean =>
      x > STAIRS.x0 - pad &&
      x < STAIRS.x1 + pad &&
      z > -12 &&
      z < stairsEnd + pad;
    const keptDebris = debris.filter((e) => !inStairs(e.x, e.z, 0.15));

    debris.length = 0;
    debris.push(...keptDebris);

    const keptBoxes = debrisBoxes.filter(
      (b) =>
        !(
          b.maxX > STAIRS.x0 &&
          b.minX < STAIRS.x1 &&
          b.maxZ > -12 &&
          (b.minZ + b.maxZ) / 2 < stairsEnd
        ),
    );

    debrisBoxes.length = 0;
    debrisBoxes.push(...keptBoxes);
  }

  {
    const steps: PileElement[] = [];
    const stepBoxes: Array<ChamberBox & { role: PartRole }> = [];
    const cx = (STAIRS.x0 + STAIRS.x1) / 2;
    const w = STAIRS.x1 - STAIRS.x0;
    const top0 = -CHAMBER_FLOOR;

    // The landing in the doorway, then the steps.
    const flights: Array<[number, number, number]> = [[-12, STAIRS.landing, top0]];

    for (let k = 1; k <= 7; k++) {
      const z0 = STAIRS.landing + (k - 1) * STAIRS.tread;

      flights.push([z0, z0 + STAIRS.tread, top0 - k * STAIRS.rise]);
    }

    flights.forEach(([z0, z1, top], k) => {
      box(steps, cx, 0, (z0 + z1) / 2, [w, top, z1 - z0], k % 2 ? CONCRETE[1] : CONCRETE[2]);
      // The nosing: a worn yellow edge, chipped in places.
      box(steps, cx, top - 0.004, z1 - 0.03, [w - 0.1, 0.008, 0.05], k % 3 === 1 ? FRACTURE[0] : HAZARD);
      // Grime and wear in the middle of the tread, where feet went.
      box(steps, cx + 0.2, top - 0.003, (z0 + z1) / 2, [w * 0.45, 0.006, (z1 - z0) * 0.6], 0x34322e);
      stepBoxes.push({
        minX: STAIRS.x0,
        maxX: STAIRS.x1,
        minZ: z0,
        maxZ: z1,
        top,
        exact: true,
        role: "floor",
      });
    });

    // The handrail on the west side: posts on the steps, a pipe rail sloping
    // with them, a bracket into the wall at the top.
    const railX = STAIRS.x0 + 0.06;
    const railH = 0.95;
    const posts: Array<[number, number]> = [
      [-11.7, top0],
      [STAIRS.landing + 2 * STAIRS.tread + 0.15, top0 - 3 * STAIRS.rise],
      [stairsEnd - 0.15, top0 - 7 * STAIRS.rise],
    ];

    for (const [z, y] of posts) {
      box(steps, railX, y, z, [0.05, railH, 0.05], STEEL_DARK);
    }

    between(steps, [railX, top0 + railH, -11.95], [railX, top0 + railH, posts[0][0]], 0.045, STEEL_DARK);
    between(
      steps,
      [railX, top0 + railH, posts[0][0]],
      [railX, posts[2][1] + railH, posts[2][0]],
      0.045,
      STEEL_DARK,
    );

    map.createFitting("fittings-ruins-chamber-stairs", 0, steps, stepBoxes);
  }

  // ----------------------------------------------------------------- build
  const asRoles = <B extends object>(
    list: B[],
  ): Array<B & { role: PartRole }> =>
    list.map((b) => ({ ...b, role: "floor" as const }));

  map.createFitting("fittings-ruins-chamber-dress", 0, dress, dressBoxes);
  map.createFitting(
    "fittings-ruins-chamber-machines",
    0,
    machines,
    machineBoxes,
  );

  const pile = map.createFitting(
    "fittings-ruins-chamber-debris",
    0,
    debris,
    asRoles(debrisBoxes),
  );

  // Every loose piece on the floor rests on what is really under it (done
  // after the fitting is made, which lifts pieces by their boxes).
  groundPieces(pile.elements, false, true);
}

/** A piece laid on the floor by its own lowest point, a hair sunk in. */
function layOn(
  list: PileElement[],
  shape: PileElement["shape"],
  x: number,
  z: number,
  size: V3,
  turn: V3,
  color: number,
): void {
  const e: PileElement = {
    shape,
    x,
    y: 0,
    z,
    sx: size[0],
    sy: size[1],
    sz: size[2],
    rx: turn[0],
    ry: turn[1],
    rz: turn[2],
    color,
  };
  const extent = meshExtent(e);

  e.y = -(extent ? extent.low : size[1] / 2) - 0.012;
  list.push(e);
}
