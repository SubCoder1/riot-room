import type { BufferGeometry } from "three";

import type { BreachBarrel } from "../combat/BreachBarrels";
import type { BoxSolid, FramePart, PileElement } from "./ArenaLayout";
import { bucket } from "./ConstructionSite";
import { Pieces, rng } from "./FittingPieces";
import { halfExtents, type MapBuilder } from "./MapParts";
import { masonrySource } from "./MasonryGeometry";

/**
 * The Ruins' blocked exit: an opening in the chamber's arena wall (the first of
 * its weakened sections) between two brick piers under a steel beam, stopped up
 * with old brickwork two bricks thick that has partly given way, with explosive
 * barrels beside it. Blown up, it is a way from the chamber up worn concrete
 * steps onto the ground floor.
 *
 * Everything is set out in world coordinates (the chamber lies west of the
 * wall at x > 18 and 1.2 m down; the ground floor is at x < 18, y 0). This
 * module lays out the data only: what always stands (the piers and beam, the
 * broken facing and cracks round them, the steps, the debris, and the piers'
 * and the barrels' and the wall's collision) is added to the map by
 * `furnishRuinsExit`; the brickwork that stops the hole up is drawn and thrown
 * by `RuinsExitView` from `buildPlug`.
 */

export const RUINS_EXIT = {
  /** The opening's centre along the wall, half its width, and its head (m). */
  z: -3.8,
  half: 0.9,
  top: 2.25,
  /** The wall: its ground-floor face and how thick the panel round it is. */
  face: 18,
  panel: 0.16,
  /** The two floors it joins: the ground floor's and the chamber's. */
  floor: 0,
  low: -1.2,
  /** The chamber's ceiling (the underside of the floor above). */
  ceiling: 3.7,
} as const;

const Z0 = RUINS_EXIT.z - RUINS_EXIT.half;
const Z1 = RUINS_EXIT.z + RUINS_EXIT.half;
/** The face of the wall's thinned part, round the opening. */
const INNER = RUINS_EXIT.face + RUINS_EXIT.panel;
/** The chamber wall's own face, beyond the thinned part, and where that ends. */
const WALL_FACE = 18.3;
const THINNED = 1.3;

/**
 * The masonry: how far the filled-in brickwork reaches toward the chamber (past
 * the wall's own face), how far the piers beside it stand out, and how wide
 * they are.
 */
export const EXIT_MASONRY = {
  back: 18.3,
  pier: 18.34,
  pierWide: 0.4,
} as const;
const BACK = EXIT_MASONRY.back;
/**
 * The two leaves of the filling: the ground floor's side, then the chamber's.
 * Each one's mortar sits well back from its bricks' faces: deep joints.
 */
const LEAVES = [
  { brick: 18.075, mortar: 18.099 },
  { brick: 18.225, mortar: 18.201 },
] as const;
const LEAF_DEEP = 0.13;
/** Halfway through the filling. */
const MID = (RUINS_EXIT.face + BACK) / 2;

/** The steps from the chamber floor up to the ground floor: [from x, to x, top]. */
export const EXIT_STEPS: ReadonlyArray<readonly [number, number, number]> = [
  [18.0, 18.9, 0],
  [18.9, 19.5, -0.4],
  [19.5, 20.1, -0.8],
];
const STEP_HALF = 0.95;

/** The ground under (x, z) round the exit, steps included. */
export function exitFloor(x: number, z: number): number {
  if (x < RUINS_EXIT.face) {
    return RUINS_EXIT.floor;
  }

  if (Math.abs(z - RUINS_EXIT.z) <= STEP_HALF) {
    for (const [from, to, top] of EXIT_STEPS) {
      if (x >= from && x < to) {
        return top;
      }
    }
  }

  return RUINS_EXIT.low;
}

/** Where the two firing-line boxes sit (their lamps are drawn from these). */
export const EXIT_INDICATORS = {
  y: RUINS_EXIT.top + 0.45,
  chamberZ: RUINS_EXIT.z - 0.55,
  groundZ: RUINS_EXIT.z + 0.55,
} as const;

/** The red tube lamp on the chamber's face over the beam: its middle. */
export const EXIT_LAMP = {
  x: INNER,
  y: RUINS_EXIT.top + 0.36,
  z: RUINS_EXIT.z + 0.36,
  length: 0.8,
} as const;

// -------------------------------------------------------------- brickwork

/** One course of brickwork: its height, mortar joint included. */
export const COURSE = 0.09;
const BRICK_HIGH = 0.078;
/** A whole brick's length with its joint, and without. */
const PITCH = 0.25;
const BRICK_LONG = PITCH - 0.012;
/** Nothing shorter than this is laid. */
const SHORTEST = 0.062;

/** Fired clay, weathered: burnt red, tired terracotta, brown-red. */
const CLAY = [
  0x82402e, 0x8d503a, 0x6d3a2b, 0x5e2d23, 0x7a4636, 0x96624c, 0x653227,
  0x74392a,
];
/** The over-burnt and the soot-darkened. */
const CLINKER = [0x48271f, 0x3f241e, 0x523128];
/** Old lime mortar, broken off in lumps; and as it lies back in the joints. */
const MORTAR = 0x76635a;
const JOINT = 0x4a403a;
/** Cast concrete: the steps and the piers' footings; the treads, worn paler. */
const CONCRETE = 0x67635f;
const TREAD_STONE = 0x77716b;
/** The chamber wall's own concrete, where a lump of it still hangs on. */
const WALL_CONCRETE = 0x585e68;
const GRIT = 0x5d564a;
const STEEL = 0x45342b;
const CRACK = 0x121210;

/**
 * The gaps left through the brickwork: clear from side to side at (z, y), `hz`
 * by `hy` half open.
 */
export interface Gap {
  z: number;
  y: number;
  hz: number;
  hy: number;
}

export const EXIT_GAPS: readonly Gap[] = [
  // The heart of the break: under half a metre, at a man's chest from outside.
  { z: -3.48, y: 1.35, hz: 0.22, hy: 0.17 },
  // Where it has torn on up toward the corner under the beam.
  { z: -3.12, y: 1.86, hz: 0.07, hy: 0.09 },
];

type Spans = Readonly<Record<number, readonly (readonly [number, number])[]>>;

/**
 * The break right through the filling, course by course (from, to along z): it
 * starts at the chest and tears up and over to the left as it is faced from the
 * chamber, taking the corner under the beam.
 */
const BREACH: Spans = {
  11: [[-3.6, -3.46]],
  12: [[-3.72, -3.33]],
  13: [[-3.74, -3.25]],
  14: [[-3.81, -3.22]],
  15: [[-3.76, -3.17]],
  16: [[-3.73, -3.2]],
  17: [[-3.6, -3.15]],
  18: [[-3.45, -3.07]],
  19: [[-3.37, -2.98]],
  20: [[-3.29, -2.99]],
  21: [[-3.28, -2.9]],
  22: [[-3.41, -2.9]],
  23: [[-3.57, -2.9]],
  24: [[-3.3, -2.9]],
};
/**
 * What more has fallen from one leaf only, so that the other shows behind it, a
 * brick's depth in: [ground side, chamber side].
 */
const SPALLED: readonly [Spans, Spans] = [
  {
    6: [[-3.2, -3.02]],
    10: [[-3.5, -3.3]],
    13: [[-3.98, -3.5]],
    14: [[-4.04, -3.5]],
    20: [[-3.52, -3.2]],
    21: [[-3.5, -3.2]],
  },
  {
    4: [[-4.5, -4.25]],
    5: [[-4.43, -4.29]],
    10: [[-3.68, -3.4]],
    11: [[-3.86, -3.3]],
    12: [[-4.02, -3.5]],
    15: [[-3.9, -3.5]],
    16: [[-3.99, -3.5]],
    17: [[-3.86, -3.5]],
    18: [[-3.68, -3.3]],
    19: [[-3.5, -3.3]],
    20: [[-4.62, -4.44]],
    21: [[-4.7, -4.4]],
    22: [[-3.68, -3.3]],
    23: [[-3.92, -3.4]],
    24: [[-4.12, -2.9]],
  },
];
/** Stubs left toothed into the left jamb under the beam: [course, length]. */
const TEETH: ReadonlyArray<readonly [number, number]> = [
  [22, 0.075],
  [24, 0.13],
];
/**
 * What the blast leaves in the opening, still bonded into the piers and hanging
 * under the beam: for each course, how far out from the jambs a brick may reach
 * and stay (m): [south jamb, north jamb]. A stump at the foot, a tooth here and
 * there up the sides, and the upper corners, the south one a deep haunch.
 */
const LEFT: Readonly<Record<number, readonly [number, number]>> = {
  0: [0.27, 0.27],
  1: [0.27, 0.14],
  2: [0.14, 0.14],
  3: [0.14, 0],
  5: [0, 0.14],
  6: [0.14, 0],
  8: [0, 0.14],
  11: [0.14, 0],
  13: [0.14, 0.14],
  16: [0.14, 0],
  17: [0.14, 0.14],
  18: [0.14, 0.14],
  19: [0.26, 0.14],
  20: [0.26, 0.14],
  21: [0.3, 0.14],
  22: [0.38, 0.14],
  23: [0.4, 0.26],
  24: [0.45, 0.26],
};
/** Bricks shaken loose at the break's edge: [leaf, course, near z, tip, out]. */
const SHIFTED: ReadonlyArray<
  readonly [number, number, number, number, number]
> = [
  [1, 9, -3.52, 0.09, 0.034],
  [1, 14, -4.13, -0.06, 0.042],
  [1, 18, -3.8, 0.13, 0.026],
  [0, 17, -3.74, -0.1, -0.036],
  [1, 20, -3.46, -0.15, 0.022],
];

interface Extent {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

/** A piece's box in the world, shrunk to `keep` of itself. */
export function pieceExtent(e: PileElement, keep = 1): Extent {
  const [hx, hy, hz] = halfExtents(e);

  return {
    minX: e.x - hx * keep,
    maxX: e.x + hx * keep,
    minY: e.y - hy * keep,
    maxY: e.y + hy * keep,
    minZ: e.z - hz * keep,
    maxZ: e.z + hz * keep,
  };
}

const element = (
  shape: "brick" | "slab",
  x: number,
  y: number,
  z: number,
  size: [number, number, number],
  turn: [number, number, number],
  color: number,
  finish: NonNullable<PileElement["finish"]> = "clay",
  broken = 0,
): PileElement => ({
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
  finish,
  ...(broken ? { broken } : {}),
});

/** A brick built into a wall: shaded where it goes back into its joints. */
const built = (brick: PileElement): PileElement => ({ ...brick, laid: true });

type Random = () => number;
const from = <T>(random: Random, list: readonly T[]): T =>
  list[Math.floor(random() * list.length)];
const around = (random: Random, amount: number): number =>
  (random() - 0.5) * 2 * amount;

// ------------------------------------------------------------------ barrels

const BARREL_RADIUS = 0.29;
const BARREL_HEIGHT = 0.9;

const barrel = (id: string, x: number, y: number, z: number): BreachBarrel => ({
  id,
  x,
  y,
  z,
  radius: BARREL_RADIUS,
  height: BARREL_HEIGHT,
});

/**
 * The red barrels: mostly to the right of the exit as it is faced from inside
 * (north), at their own places and angles; one stood up on the top step against
 * the brickwork, clear of the mark; one outside it on the ground floor.
 */
export const EXIT_BARRELS: ReadonlyArray<BreachBarrel & { turn: number }> = [
  { ...barrel("ruins-exit-barrel-1", 19.36, -1.2, -5.02), turn: 0.4 },
  { ...barrel("ruins-exit-barrel-2", 18.62, 0, -4.4), turn: 2.1 },
  { ...barrel("ruins-exit-barrel-3", 20.52, -1.2, -2.72), turn: 4.0 },
  { ...barrel("ruins-exit-barrel-4", 16.62, 0, -4.98), turn: 1.2 },
];

// ----------------------------------------------------- the wall in the hole

/** A brick of the wall, where it ends up, and how it gets there. */
export interface PlugPiece {
  /** The brick as laid, and the mortar that goes with it. */
  element: PileElement;
  mortar: PileElement;
  course: number;
  /** Its lie once settled (the same brick, moved and turned). */
  end: PileElement;
  /** Whether the blast leaves it where it is built in (see LEFT), at most knocked askew. */
  kept: boolean;
  /** Seconds after the first blast it starts to go, and how long it takes. */
  delay: number;
  duration: number;
  /** How high above the straight line it rises on the way (m). */
  lift: number;
  /** Whole turns it tumbles on the way. */
  spin: [number, number, number];
}

type Laid = Pick<PlugPiece, "element" | "mortar" | "course">;

/**
 * One leaf of the filling, course by course: stretchers with here and there a
 * pair of half bricks, none quite the size of the next, each resting on what is
 * under it, snapped where the wall has given way.
 */
function layLeaf(random: Random, leaf: 0 | 1): Laid[] {
  const courses = Math.round(RUINS_EXIT.top / COURSE);
  const wall: Laid[] = [];
  let below: Array<[number, number]> = [];
  const depth = LEAVES[leaf];

  const lay = (
    course: number,
    start: number,
    end: number,
    broken: number,
  ): void => {
    const y = course * COURSE;
    const high = BRICK_HIGH - random() * 0.009;
    const shift = SHIFTED.find(
      ([l, c, at]) => l === leaf && c === course && at >= start && at < end,
    );
    // Never quite true to the line; some stand well proud or sit back.
    const out = shift
      ? shift[4]
      : random() < 0.14
        ? (random() < 0.5 ? -1 : 1) * (0.012 + random() * 0.014)
        : around(random, 0.008);
    // Here and there a whole one has lost an end where it lies.
    const knocked = broken || (random() < 0.07 ? 1 + (course % 2) : 0);
    // (Mortar breaks away short of a snapped end, and runs into the piers.)
    const head =
      start +
      (broken & 1 ? 0.022 + random() * 0.018 : start <= Z0 ? -0.025 : -0.006);
    const tail =
      end -
      (broken & 2 ? 0.022 + random() * 0.018 : end >= Z1 ? -0.025 : -0.006);
    const length = Math.max(tail - head, 0.03);

    wall.push({
      course,
      element: built(
        element(
          "brick",
          depth.brick + (leaf ? out : -out),
          y + high / 2,
          (start + end) / 2,
          [LEAF_DEEP, high, end - start],
          [
            shift ? shift[3] : around(random, 0.022),
            around(random, shift ? 0.09 : 0.034),
            0,
          ],
          from(random, random() < 0.13 ? CLINKER : CLAY),
          "clay",
          knocked,
        ),
      ),
      mortar: element(
        "brick",
        depth.mortar,
        y + COURSE / 2,
        head + length / 2,
        // (Into the beds above and below: no chink of light between.)
        [LEAF_DEEP - 0.002, COURSE + 0.01, length],
        [0, 0, 0],
        JOINT,
        "mortar",
      ),
    });
  };

  for (let k = 0; k < courses; k++) {
    // (No two edges break on quite the same line.)
    const open = [...(BREACH[k] ?? []), ...(SPALLED[leaf][k] ?? [])]
      .sort((a, b) => a[0] - b[0])
      .map(([a, b]): [number, number] => [
        a - random() * 0.022,
        b + random() * 0.022,
      ]);
    const here: Array<[number, number]> = [];
    let at = Z0 - ((k + leaf) % 2 ? PITCH / 2 : 0) + around(random, 0.012);

    while (at < Z1) {
      const long = BRICK_LONG + around(random, 0.007);
      const parts: Array<[number, number]> =
        random() < 0.13
          ? [
              [at, at + long / 2 - 0.006],
              [at + long / 2 + 0.006, at + long],
            ]
          : [[at, at + long]];

      at += long + 0.012 + around(random, 0.003);

      for (const [first, last] of parts) {
        let runs: Array<[number, number, number]> = [
          [Math.max(first, Z0), Math.min(last, Z1), 0],
        ];

        for (const [a, b] of open) {
          runs = runs.flatMap(
            ([start, end, broken]): Array<[number, number, number]> => {
              if (b <= start || a >= end) {
                return [[start, end, broken]];
              }

              return [
                [start, a, (broken & 1) | 2],
                [b, end, (broken & 2) | 1],
              ];
            },
          );
        }

        for (const [start, end, broken] of runs) {
          if (end - start >= SHORTEST && rests(k, start, end, below)) {
            lay(k, start, end, broken);
            here.push([start, end]);
          }
        }
      }
    }

    for (const [course, reach] of TEETH) {
      if (course === k) {
        lay(k, Z1 - reach, Z1, 1);
        here.push([Z1 - reach, Z1]);
      }
    }

    below = here;
  }

  return wall;
}

/**
 * Whether a brick from `start` to `end` in course `k` would stay put on the
 * course below: bedded into a jamb, held at both ends, or most of half its
 * length borne.
 */
function rests(
  k: number,
  start: number,
  end: number,
  below: ReadonlyArray<readonly [number, number]>,
): boolean {
  if (k === 0 || start <= Z0 + 0.001 || end >= Z1 - 0.001) {
    return true;
  }

  let borne = 0;
  let head = false;
  let tail = false;

  for (const [a, b] of below) {
    const over = Math.min(end, b) - Math.max(start, a);

    if (over < 0.01) {
      continue;
    }

    borne += over;
    head ||= a <= start + 0.07;
    tail ||= b >= end - 0.07;
  }

  return (head && tail) || borne >= (end - start) * 0.4;
}

/** The chamber's columns beside the exit, which a fallen brick lies clear of. */
const COLUMNS: readonly (readonly [number, number])[] = [
  [-5.55, -5.25],
  [-2.35, -2.05],
];

const overlaps = (a: Extent, b: Extent, by = 0): boolean =>
  a.minX < b.maxX - by &&
  a.maxX > b.minX + by &&
  a.minZ < b.maxZ - by &&
  a.maxZ > b.minZ + by;

/**
 * The two piles of brick against the wall's ground-floor face, one each side of
 * the way through: the heap of what has come down, and the stack set down
 * beside the opening. Nothing the explosion throws lands inside them.
 */
export const EXIT_PILES: Readonly<Record<"heap" | "stack", Extent>> = {
  heap: {
    minX: 17.05,
    maxX: RUINS_EXIT.face,
    minY: 0,
    maxY: 0.7,
    minZ: -6.2,
    maxZ: -4.62,
  },
  stack: {
    minX: 17.4,
    maxX: RUINS_EXIT.face,
    minY: 0,
    maxY: 0.6,
    minZ: -2.6,
    maxZ: -1.82,
  },
};

/**
 * The brickwork that stops the exit up, and how each brick of it goes when the
 * barrels do: out to one side or the other, down flat on the floor clear of the
 * way through, or square on one already lying there. The same every run.
 */
export function buildPlug(): PlugPiece[] {
  const random = rng(5171);
  const wall = [...layLeaf(random, 0), ...layLeaf(random, 1)];
  const moves = wall.map((laid) => {
    const { z, sz } = laid.element;
    const [south, north] = LEFT[laid.course] ?? [0, 0];
    const kept =
      z + sz / 2 - Z0 <= south + 0.02 || Z1 - (z - sz / 2) <= north + 0.02;
    // Some of what stays, above the stumps, is jarred in its bed.
    const askew = kept && laid.course > 1 && random() < 0.5;

    return {
      ...laid,
      kept,
      askew,
      delay: kept ? 0 : random() * random() * 0.8,
      duration: askew ? 0.18 : kept ? 0 : 0.42 + random() * 0.42,
      lift: kept ? 0 : 0.08 + random() * 0.42,
      spin: (kept
        ? [0, 0, 0]
        : [
            Math.round(around(random, 1.2)),
            0,
            Math.round(around(random, 1.2)),
          ]) as [number, number, number],
    };
  });
  const ends: PileElement[] = moves.map((m) =>
    m.askew
      ? {
          ...m.element,
          x: m.element.x + around(random, 0.028),
          rx: m.element.rx + around(random, 0.06),
          ry: m.element.ry + around(random, 0.14),
        }
      : m.element,
  );
  /** What lies there already, in the order it came down. */
  const lying: Array<{ end: PileElement; box: Extent }> = [];
  /** The loose bricks that were there all along, and where the piles stand. */
  const strewn = [
    ...looseBricks().map((e) => pieceExtent(e)),
    ...Object.values(EXIT_PILES),
  ];

  moves
    .map((m, i) => ({ m, i }))
    .filter(({ m }) => !m.kept)
    .sort((a, b) => a.m.delay + a.m.duration - (b.m.delay + b.m.duration))
    .forEach(({ m, i }) => {
      const off = m.element.z - RUINS_EXIT.z;
      const out = random() < 0.52 ? 1 : -1;
      const side =
        Math.abs(off) < 0.1
          ? Math.sign(around(random, 1) || 1)
          : Math.sign(off);
      const floor = out > 0 ? RUINS_EXIT.low : RUINS_EXIT.floor;
      let end: PileElement | null = null;

      for (let tries = 0; tries < 24 && !end; tries++) {
        const away = random() * random();
        const trial: PileElement = {
          ...m.element,
          x:
            out > 0
              ? BACK + 0.2 + away * 3.0
              : RUINS_EXIT.face - 0.16 - away * 2.4,
          y: floor + m.element.sy / 2,
          z: RUINS_EXIT.z + side * (1.12 + random() * 1.15),
          rx: 0,
          ry: random() * Math.PI,
          rz: 0,
        };
        const box = pieceExtent(trial);
        const column =
          box.minX < 18.62 &&
          box.maxX > 18.28 &&
          COLUMNS.some(([a, b]) => box.minZ < b && box.maxZ > a);

        if (
          !column &&
          !lying.some((l) => overlaps(box, l.box)) &&
          !strewn.some((b) => overlaps(box, b))
        ) {
          end = trial;
        }
      }

      if (!end) {
        // No room left on the floor: square on top of one that lies there.
        const same = lying.filter((l) => l.end.x > MID === out > 0);
        const near = same.filter(
          (l) => Math.sign(l.end.z - RUINS_EXIT.z) === side,
        );
        const pool = near.length > 0 ? near : same.length > 0 ? same : lying;
        const height = (l: { end: PileElement }): number => l.end.y;
        const low = Math.min(...pool.map(height));
        const lowest = pool.filter((l) => height(l) < low + 0.01);
        const base = from(random, lowest);

        end = {
          ...m.element,
          x: base.end.x + around(random, 0.012),
          y: base.end.y + (base.end.sy + m.element.sy) / 2,
          z: base.end.z + around(random, 0.012),
          rx: 0,
          ry: base.end.ry + around(random, 0.22),
          rz: 0,
        };
        lying.splice(lying.indexOf(base), 1);
      }

      ends[i] = end;
      lying.push({ end, box: pieceExtent(end) });
    });

  return moves.map((m, i) => ({
    element: m.element,
    mortar: m.mortar,
    course: m.course,
    kept: m.kept,
    delay: m.delay,
    duration: m.duration,
    lift: m.lift,
    spin: m.spin,
    end: ends[i],
  }));
}

/**
 * The part of the opening each brick and its mortar shut, to the outermost of
 * either: a broken brick juts a few centimetres past its bed.
 */
const shut = (p: PlugPiece): Extent => {
  const brick = pieceExtent(p.element);
  const bed = pieceExtent(p.mortar);

  return {
    minX: RUINS_EXIT.face,
    maxX: BACK,
    minY: Math.min(brick.minY, bed.minY),
    maxY: Math.max(brick.maxY, bed.maxY),
    minZ: Math.min(brick.minZ, bed.minZ),
    maxZ: Math.max(brick.maxZ, bed.maxZ),
  };
};

/** Whether a box reaches into one of the gaps. */
export function inGap(b: Extent): boolean {
  return EXIT_GAPS.some(
    (g) =>
      b.maxZ > g.z - g.hz &&
      b.minZ < g.z + g.hz &&
      b.maxY > g.y - g.hy &&
      b.minY < g.y + g.hy,
  );
}

/** How much of the hole the standing brickwork hides, seen square on (0 to 1). */
export function plugCoverage(pieces: readonly PlugPiece[]): number {
  const boxes = pieces.map(shut);
  let all = 0;
  let hidden = 0;

  for (let z = Z0 + 0.015; z < Z1; z += 0.03) {
    for (let y = 0.015; y < RUINS_EXIT.top; y += 0.03) {
      all++;

      if (
        boxes.some(
          (b) => z >= b.minZ && z <= b.maxZ && y >= b.minY && y <= b.maxY,
        )
      ) {
        hidden++;
      }
    }
  }

  return hidden / all;
}

// --------------------------------------------------------------- collision

export const PLUG_IDS = ["ruins-exit-plug-wall"] as const;

/**
 * The collision of the standing wall: no body gets past it, but a throw, a shot
 * or a line stops only where a brick or its mortar stands in one leaf or the
 * other, so the break is open to them.
 */
export function plugSolids(pieces: readonly PlugPiece[]): BoxSolid[] {
  // What the two leaves shut between them, run by run along each course.
  const courses = new Map<number, Extent[]>();

  for (const p of pieces) {
    const list = courses.get(p.course) ?? [];

    list.push(shut(p));
    courses.set(p.course, list);
  }

  const frame: FramePart[] = [];

  for (const list of courses.values()) {
    let run: Extent | null = null;

    for (const b of list.sort((a, c) => a.minZ - c.minZ)) {
      if (run && b.minZ <= run.maxZ + 0.001) {
        run.maxZ = Math.max(run.maxZ, b.maxZ);
        run.minY = Math.min(run.minY, b.minY);
        run.maxY = Math.max(run.maxY, b.maxY);
      } else {
        run = { ...b };
        frame.push(run);
      }
    }
  }

  return [
    {
      kind: "box",
      id: PLUG_IDS[0],
      // (A wall: nobody climbs or vaults it.)
      role: "wall",
      hidden: true,
      // (Its ragged edges stop a bottle that so much as clips them.)
      sharp: true,
      minX: RUINS_EXIT.face,
      maxX: BACK,
      minZ: Z0,
      maxZ: Z1,
      bottom: RUINS_EXIT.floor - 0.02,
      height: RUINS_EXIT.top,
      frame,
    },
  ];
}

// ------------------------------------------------------------ what always is

/** How far the piers' inner and outer sides are from the opening's middle. */
const PIER_IN = RUINS_EXIT.half;
const PIER_OUT = RUINS_EXIT.half + EXIT_MASONRY.pierWide;
/** The footing each pier stands on, up from the chamber floor. */
const FOOTING = 0.21;

/**
 * The brick piers that carry the beam, one each side of the opening: they fill
 * the thinned wall back out and stand a little proud of it, on a concrete
 * footing, bonded, toothed unevenly into the concrete at their outer sides with
 * lumps of its broken edge between.
 */
function layPiers(random: Random): {
  brick: PileElement[];
  lumps: PileElement[];
} {
  const into: PileElement[] = [];
  const lumps: PileElement[] = [];
  const base = RUINS_EXIT.low + FOOTING;
  const first = Math.floor(base / COURSE);
  const courses = Math.round(RUINS_EXIT.top / COURSE);
  const deep = EXIT_MASONRY.pier - INNER;

  for (const side of [-1, 1]) {
    const z = (off: number): number => RUINS_EXIT.z + side * off;

    into.push(
      element(
        "slab",
        INNER + (deep + 0.035) / 2,
        RUINS_EXIT.low + FOOTING / 2,
        z((PIER_IN + PIER_OUT) / 2 + 0.02),
        [deep + 0.035, FOOTING, EXIT_MASONRY.pierWide + 0.04],
        [0, 0, 0],
        CONCRETE,
        "stone",
      ),
      // Its mortar, one core up the whole of it.
      element(
        "brick",
        INNER + (deep - 0.015) / 2,
        (base + RUINS_EXIT.top) / 2,
        z((PIER_IN + PIER_OUT) / 2),
        [deep - 0.015, RUINS_EXIT.top - base, EXIT_MASONRY.pierWide - 0.025],
        [0, 0, 0],
        JOINT,
        "mortar",
      ),
    );

    for (let k = first; k < courses; k++) {
      const bottom = Math.max(k * COURSE, base);
      const high = Math.min(k * COURSE + BRICK_HIGH, RUINS_EXIT.top) - bottom;

      if (high < 0.03) {
        continue;
      }

      // Some courses were carried on into the concrete.
      const tooth = random() < 0.24 ? 0.05 + random() * 0.07 : 0;
      const outer = PIER_OUT + tooth + around(random, 0.016);
      // Stretcher and bat, turn about, so no joint runs up the pier.
      const joint = PIER_IN + (k % 2 ? 0.155 : 0.24);

      for (const [a, b] of [
        [PIER_IN, joint],
        [joint + 0.012, outer],
      ]) {
        into.push(
          built(
            element(
              "brick",
              EXIT_MASONRY.pier - LEAF_DEEP / 2 + around(random, 0.007),
              bottom + high / 2,
              z((a + b) / 2),
              [LEAF_DEEP, high, b - a],
              [0, around(random, 0.028), 0],
              from(random, random() < 0.14 ? CLINKER : CLAY),
              "clay",
              tooth > 0 && b === outer ? (side > 0 ? 2 : 1) : 0,
            ),
          ),
        );
      }

      if (tooth === 0 && random() < 0.4) {
        const wide = 0.08 + random() * 0.14;

        lumps.push(
          facingLump(
            random,
            WALL_FACE + 0.012,
            bottom + high / 2,
            side,
            PIER_OUT + wide * 0.34,
            wide,
          ),
        );
      }
    }
  }

  return { brick: into, lumps };
}

/**
 * The steel beam over the opening, an old rolled joist: two flanges, the web
 * set back between them, stiffeners and bolt heads, rust creeping along it.
 */
function layBeam(into: Pieces, random: Random): void {
  const long = PIER_OUT * 2 + 0.16;
  const y = RUINS_EXIT.top;
  const high = 0.2;
  const front = RUINS_EXIT.face - 0.035;
  const back = EXIT_MASONRY.pier + 0.045;

  for (const bottom of [y, y + high - 0.024]) {
    into.box(
      (front + back) / 2,
      bottom,
      RUINS_EXIT.z,
      back - front,
      0.024,
      long,
      STEEL,
    );
  }

  const web = [RUINS_EXIT.face - 0.006, EXIT_MASONRY.pier - 0.02] as const;

  into.box(
    (web[0] + web[1]) / 2,
    y + 0.024,
    RUINS_EXIT.z,
    web[1] - web[0],
    high - 0.048,
    long - 0.03,
    0x37291f,
  );

  for (const [face, out] of [
    [web[1], 1],
    [web[0], -1],
  ] as const) {
    for (const off of [-1.16, -0.9, 0, 0.9, 1.16]) {
      into.box(
        face + out * 0.025,
        y + 0.024,
        RUINS_EXIT.z + off,
        0.05,
        high - 0.048,
        0.016,
        STEEL,
      );

      for (const [dy, dz] of [
        [0.05, -0.034],
        [0.05, 0.034],
        [0.128, -0.034],
        [0.128, 0.034],
      ]) {
        into.box(
          face + out * 0.008,
          y + dy,
          RUINS_EXIT.z + off + dz,
          0.016,
          0.022,
          0.022,
          0x533b30,
        );
      }
    }

    // Rust flaking off the web.
    for (let i = 0; i < 11; i++) {
      const wide = 0.03 + random() * random() * 0.16;
      const tall = 0.012 + random() * 0.07;

      into.box(
        face + out * 0.0015,
        y + 0.026 + random() * (high - 0.056 - tall),
        RUINS_EXIT.z + around(random, long / 2 - 0.12),
        0.003,
        tall,
        wide,
        random() < 0.4 ? 0x513323 : 0x47312a,
      );
    }
  }
}

/** A patch of bared brick: rows of [course, how far it reaches]. */
type Rows = ReadonlyArray<readonly [number, number]>;

/**
 * On the ground floor's face the wall's facing has come away round the opening:
 * the brickwork under it shows in ragged patches.
 */
function layFacing(random: Random): {
  brick: PileElement[];
  lumps: PileElement[];
} {
  const brick: PileElement[] = [];
  const lumps: PileElement[] = [];
  const face = RUINS_EXIT.face;

  /** A patch from the jamb toward `side`. */
  const patch = (side: 1 | -1, rows: Rows): void => {
    const start = PIER_IN + 0.004;

    for (const [k, reach] of rows) {
      const y = k * COURSE;

      brick.push(
        element(
          "brick",
          face - 0.0085,
          y + COURSE / 2,
          RUINS_EXIT.z + side * (start + reach / 2),
          [0.017, COURSE + 0.016, reach + 0.014],
          [0, 0, 0],
          JOINT,
          "mortar",
        ),
      );

      // What is left of the facing stands out beyond the bricks it has come
      // off, in a ragged lip.
      if (random() < 0.8) {
        const wide = 0.07 + random() * 0.07;

        lumps.push(
          facingLump(
            random,
            face - 0.022,
            y + COURSE / 2,
            side,
            start + reach + wide * 0.36,
            wide,
          ),
        );
      }

      for (let a = k % 2 ? -0.12 : 0; a < reach - 0.03; a += PITCH) {
        const head = Math.max(a, 0) + 0.005;
        const tail = Math.min(a + BRICK_LONG, reach);

        if (tail - head < 0.045) {
          continue;
        }

        brick.push(
          built(
            element(
              "brick",
              face - (0.019 + around(random, 0.005)),
              y + BRICK_HIGH / 2,
              RUINS_EXIT.z + side * (start + (head + tail) / 2),
              [0.03, BRICK_HIGH - 0.006, tail - head],
              [0, around(random, 0.02), 0],
              from(random, random() < 0.16 ? CLINKER : CLAY),
              "clay",
              tail === reach ? (side > 0 ? 2 : 1) : 0,
            ),
          ),
        );
      }
    }
  };

  patch(1, [
    [0, 0.34],
    [1, 0.27],
    [2, 0.31],
    [3, 0.2],
    [4, 0.17],
    [14, 0.15],
    [15, 0.25],
    [16, 0.38],
    [17, 0.31],
    [18, 0.34],
    [19, 0.46],
    [20, 0.39],
    [21, 0.51],
    [22, 0.37],
    [23, 0.4],
    [24, 0.28],
  ]);
  patch(-1, [
    [0, 0.2],
    [1, 0.25],
    [2, 0.16],
    [3, 0.17],
    [8, 0.15],
    [9, 0.21],
    [10, 0.25],
    [11, 0.19],
    [12, 0.16],
    [21, 0.17],
    [22, 0.27],
    [23, 0.21],
    [24, 0.23],
  ]);

  return { brick, lumps };
}

/** A broken lump of the wall's concrete facing, hanging on at (y, off). */
function facingLump(
  random: Random,
  x: number,
  y: number,
  side: number,
  off: number,
  wide: number,
): PileElement {
  return element(
    "slab",
    x,
    y + around(random, 0.025),
    RUINS_EXIT.z + side * off,
    [0.036 + random() * 0.012, COURSE * (0.9 + random()), wide],
    [around(random, 0.24), 0, 0],
    WALL_CONCRETE,
    "stone",
    side > 0 ? 1 : 2,
  );
}

/**
 * Cracks run out through the wall from the beam's seats and the broken facing:
 * each a wandering line of thin dark slivers, tapering, with a branch or two.
 */
function layCracks(into: Pieces, random: Random): void {
  const crack = (
    face: number,
    out: 1 | -1,
    z: number,
    y: number,
    heading: number,
    length: number,
    width: number,
  ): void => {
    let at: [number, number] = [z, y];
    let way = heading;
    const steps = Math.ceil(length / 0.075);

    for (let i = 0; i < steps; i++) {
      const stride = 0.05 + random() * 0.05;
      const wide = Math.max(width * (1 - i / (steps + 1)), 0.0025);

      way += around(random, 0.55) + (heading - way) * 0.45;

      const next: [number, number] = [
        at[0] + Math.cos(way) * stride,
        at[1] + Math.sin(way) * stride,
      ];

      // (The chamber's wall stands further out beyond the thinned part.)
      const surface =
        out > 0 && Math.abs((at[0] + next[0]) / 2 - RUINS_EXIT.z) > THINNED
          ? WALL_FACE
          : face;

      into.box(
        surface + out * 0.0015,
        (at[1] + next[1] - wide) / 2,
        (at[0] + next[0]) / 2,
        0.003,
        wide,
        stride + 0.008,
        CRACK,
        0,
        0,
        // (Turned about x: its length from along z to along the heading.)
        -way,
      );

      if (i > 0 && random() < 0.18 && width > 0.006) {
        crack(
          face,
          out,
          next[0],
          next[1],
          way + (random() < 0.5 ? -1 : 1) * (0.7 + random() * 0.4),
          length * 0.3,
          width * 0.55,
        );
      }

      at = next;
    }
  };
  const { z, top } = RUINS_EXIT;

  crack(INNER, 1, z - 1.22, top + 0.23, 2.2, 0.85, 0.017);
  crack(INNER, 1, z + 1.22, top + 0.23, 0.95, 0.95, 0.018);
  crack(INNER, 1, z - 0.9, top + 0.22, 1.9, 0.4, 0.01);
  crack(INNER, 1, z + 1.43, 0.56, 0.35, 0.3, 0.012);
  crack(INNER, 1, z - 1.43, 1.4, 2.85, 0.28, 0.011);
  crack(INNER, 1, z + 1.44, 1.75, 0.75, 0.3, 0.009);
  crack(RUINS_EXIT.face, -1, z + 1.35, 1.85, 0.5, 0.8, 0.012);
  crack(RUINS_EXIT.face, -1, z - 1.1, top + 0.21, 2.2, 0.6, 0.011);
  crack(RUINS_EXIT.face, -1, z - 1.12, 0.9, 3.4, 0.55, 0.009);
  crack(RUINS_EXIT.face, -1, z + 1.32, 0.58, -0.25, 0.5, 0.012);
  crack(RUINS_EXIT.face, -1, z - 1.2, 1.62, 2.7, 0.62, 0.013);
  crack(RUINS_EXIT.face, -1, z + 1.5, 2.55, 1.15, 0.7, 0.011);
}

/**
 * The steps: three cast concrete blocks, each under a tread cast in two lengths
 * whose nose oversails it, chipped; grit packed against their risers.
 */
function laySteps(random: Random): {
  blocks: PileElement[];
  grit: PileElement[];
} {
  const blocks: PileElement[] = [];
  const grit: PileElement[] = [];
  const TREAD = 0.075;
  const NOSE = 0.028;
  /** Where each tread's two lengths meet, off the middle. */
  const joints = [-0.24, 0.31, -0.06];

  EXIT_STEPS.forEach(([start, end, top], n) => {
    blocks.push(
      element(
        "slab",
        (start + end) / 2,
        (top - TREAD + RUINS_EXIT.low) / 2,
        RUINS_EXIT.z,
        [end - start, top - TREAD - RUINS_EXIT.low, STEP_HALF * 2 - 0.03],
        [0, 0, 0],
        CONCRETE,
        "stone",
      ),
    );

    for (const [a, b] of [
      [-STEP_HALF, joints[n] - 0.006],
      [joints[n] + 0.006, STEP_HALF],
    ]) {
      blocks.push(
        element(
          "slab",
          (start + end + NOSE) / 2,
          top - TREAD / 2,
          RUINS_EXIT.z + (a + b) / 2,
          [end - start + NOSE, TREAD, b - a],
          [0, 0, 0],
          TREAD_STONE,
          "stone",
        ),
      );
    }

    // Grit drifted against the foot of the riser below.
    const floor = EXIT_STEPS[n + 1]?.[2] ?? RUINS_EXIT.low;

    for (const off of [-0.72, -0.38, 0.55, 0.76]) {
      if (random() < 0.8) {
        const deep = 0.1 + random() * 0.14;
        const high = 0.016 + random() * 0.026;

        grit.push(
          element(
            "slab",
            end + deep * 0.36,
            floor + high / 2,
            RUINS_EXIT.z + off + around(random, 0.04),
            [deep, high, 0.18 + random() * 0.16],
            [0, around(random, 0.2), 0],
            GRIT,
            "dust",
          ),
        );
      }
    }
  });

  return { blocks, grit };
}

/** Grit and mortar dust along the foot of the wall, both sides. */
function layGrit(random: Random): PileElement[] {
  const into: PileElement[] = [];
  const drift = (x: number, z: number, deep: number, wide: number): void => {
    const high = 0.018 + random() * 0.036;

    into.push(
      element(
        "slab",
        x,
        exitFloor(x, z) + high / 2,
        z,
        [deep, high, wide],
        [0, around(random, 0.3), 0],
        random() < 0.3 ? 0x6e4c3c : GRIT,
        "dust",
      ),
    );
  };

  // The ground floor's foot of the wall.
  for (let z = -5.2; z < -2.3; z += 0.27) {
    const deep = 0.16 + random() * 0.22;

    drift(RUINS_EXIT.face - deep * 0.46, z, deep, 0.34 + random() * 0.2);
  }

  // Along the sill on the top step.
  for (const z of [-4.48, -4.18, -3.2, -3.04]) {
    drift(BACK + 0.07, z, 0.15 + random() * 0.08, 0.28);
  }

  // The chamber floor by the piers' footings and beside the steps.
  for (const [x, z] of [
    [18.5, -5.02],
    [18.85, -4.96],
    [19.35, -4.93],
    [18.52, -2.58],
    [18.9, -2.62],
    [19.5, -2.6],
    [20.36, -4.5],
    [20.42, -3.15],
  ]) {
    drift(x, z, 0.26 + random() * 0.2, 0.22 + random() * 0.12);
  }

  return into;
}

/**
 * Loose bricks about the foot of the wall on both sides, each lying flat on a
 * floor or a step, leaning with its head against the wall, or bedded on another.
 */
export function looseBricks(): PileElement[] {
  const random = rng(77);
  const into: PileElement[] = [];
  const flat = (x: number, z: number, yaw: number, long = BRICK_LONG): void => {
    into.push(
      element(
        "brick",
        x,
        exitFloor(x, z) + BRICK_HIGH / 2,
        z,
        [0.112, BRICK_HIGH, long],
        [0, yaw, 0],
        from(random, CLAY),
        "clay",
        // (A short one is what is left of a brick.)
        long < BRICK_LONG ? 1 + Math.floor(random() * 3) : 0,
      ),
    );
  };
  /** On the one laid last, a little turned. */
  const on = (yaw: number, long = BRICK_LONG): void => {
    const under = into[into.length - 1];

    into.push({
      ...under,
      y: under.y + BRICK_HIGH,
      sz: long,
      ry: under.ry + yaw,
      color: from(random, CLAY),
      broken: long < BRICK_LONG ? 2 : 0,
    });
  };
  /** Stood on the floor, its head against the masonry (`out` from it). */
  const leaning = (z: number, out: 1 | -1, tilt: number): void => {
    const wall = out > 0 ? EXIT_MASONRY.pier : RUINS_EXIT.face - 0.029;
    const reach =
      (Math.cos(tilt) * BRICK_LONG + Math.sin(tilt) * BRICK_HIGH) / 2;
    const rise =
      (Math.sin(tilt) * BRICK_LONG + Math.cos(tilt) * BRICK_HIGH) / 2;
    const x = wall + out * reach;

    into.push(
      element(
        "brick",
        x,
        exitFloor(x, z) + rise,
        z,
        [BRICK_LONG, BRICK_HIGH, 0.112],
        // (Rising toward the wall.)
        [0, 0, -out * tilt],
        from(random, CLAY),
      ),
    );
  };

  // The ground floor, along the wall's foot.
  leaning(-4.86, -1, 0.95);
  leaning(-2.82, -1, 0.7);
  flat(17.62, -5.2, 0.3);
  on(0.5);
  flat(17.52, -4.62, 1.9, 0.13);
  flat(17.83, -4.2, 0.08);
  flat(17.58, -3.98, 1.1, 0.11);
  flat(17.8, -3.34, -0.2, 0.15);
  flat(17.45, -3.12, 0.75);
  flat(17.62, -2.86, 1.45);
  on(-0.35, 0.16);
  flat(17.18, -2.66, 0.2, 0.12);
  flat(17.1, -4.3, 2.4, 0.1);
  flat(16.95, -3.0, 0.9, 0.14);

  // The chamber: on the top step, off the way through (and clear of the drum
  // stood there)...
  flat(18.5, -3.78, 0.12);
  flat(18.76, -3.52, 1.25, 0.12);
  flat(18.42, -3.0, 0.15);
  flat(18.74, -3.08, 0.8, 0.09);
  // ...beside the steps, against the pier...
  leaning(-2.79, 1, 0.8);
  flat(18.66, -2.62, 0.1);
  on(0.28);
  flat(18.9, -2.55, 1.2, 0.15);
  flat(19.14, -2.68, 2.3);
  flat(18.47, -4.92, -0.12);
  flat(18.68, -4.87, 0.9, 0.14);
  flat(18.9, -4.9, 1.7, 0.1);
  // ...some tumbled down the steps, lying where they stopped...
  flat(19.2, -4.5, 1.1, 0.14);
  flat(19.24, -3.12, 2.6);
  flat(19.78, -4.36, 0.4, 0.11);
  flat(19.82, -3.2, 1.7, 0.13);
  // ...and a few that got as far as the foot of them.
  flat(20.34, -4.28, 0.5);
  flat(20.52, -3.9, 2.0, 0.12);
  flat(20.28, -3.36, 1.35);
  flat(20.74, -3.2, 0.2, 0.1);

  return into;
}

/** Where the abandoned materials lie: against the chamber wall, left of the steps. */
export const EXIT_WORKS = {
  minX: 18.25,
  maxX: 20.15,
  minZ: -2.1,
  maxZ: -0.55,
} as const;

/** The top of the fallen slab beside the materials, over the chamber floor. */
const SLAB_TOP = 0.272;
const SACK = [0x8d806a, 0x7b776e, 0x857863];
const PAPER = 0x9b8f77;
const CEMENT = 0x8d897f;
const HANDLE = 0x57432f;
const BLADE = 0x3c3e3e;
const BLADE_WORN = 0x6d6a63;

/**
 * What the builders left when they stopped: three sacks of cement (one burst
 * and slumped, its powder spilt), a shovel stood against the wall and another
 * lying, and a few bricks. All of it is slight: nothing here stops a body, a
 * throw or a shot.
 */
export function layWorks(): PileElement[] {
  const random = rng(3187);
  const pieces = new Pieces();
  const into: PileElement[] = [];
  const floor = RUINS_EXIT.low;

  const sack = (
    x: number,
    bottom: number,
    z: number,
    size: [number, number, number],
    turn: [number, number, number],
    color: number,
    burst = false,
  ): void => {
    into.push(
      element(
        "brick",
        x,
        bottom + size[1] / 2,
        z,
        size,
        turn,
        color,
        "sack",
        burst ? 2 : 0,
      ),
    );
  };
  const powder = (x: number, z: number, wide: number, high: number): void => {
    into.push(
      element(
        "slab",
        x,
        floor + high / 2,
        z,
        [wide, high, wide * (0.75 + random() * 0.2)],
        [0, random() * Math.PI, 0],
        CEMENT,
        "dust",
      ),
    );
  };
  /** A round bar from one point to another. */
  const rod = (
    a: [number, number, number],
    b: [number, number, number],
    diameter: number,
    color: number,
  ): void => {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const dz = b[2] - a[2];
    const length = Math.hypot(dx, dy, dz);

    pieces.bar(
      (a[0] + b[0]) / 2,
      (a[1] + b[1]) / 2,
      (a[2] + b[2]) / 2,
      length,
      diameter,
      color,
      Math.atan2(-dz, dx),
      Math.asin(dy / length),
    );
  };

  // ---- Two sacks stacked askew by the wall, the third burst and slumped.
  sack(18.58, floor, -1.62, [0.62, 0.2, 0.4], [0, 1.65, 0], SACK[0]);
  sack(
    18.585,
    floor + 0.165,
    -1.57,
    [0.58, 0.18, 0.38],
    [0.05, 1.36, 0],
    SACK[1],
  );
  // (Its far end, toward the steps, is the burst one.)
  sack(19.02, floor, -1.34, [0.62, 0.17, 0.43], [0, 0.52, 0], SACK[2], true);

  // Its torn paper, curled back at the burst end, and what ran out.
  for (const [x, y, z, rx, ry, rz] of [
    [19.27, 0.075, -1.47, 0.5, 0.5, -0.25],
    [19.31, 0.045, -1.41, -0.3, 0.9, -0.5],
  ]) {
    into.push({
      shape: "brick",
      x,
      y: floor + y,
      z,
      sx: 0.13,
      sy: 0.006,
      sz: 0.1,
      rx,
      ry,
      rz,
      color: PAPER,
    });
  }

  powder(19.34, -1.52, 0.4, 0.075);
  powder(19.45, -1.41, 0.26, 0.032);
  powder(19.22, -1.66, 0.2, 0.024);
  powder(18.68, -1.9, 0.24, 0.022);

  // ---- A shovel stood against the wall: blade on the floor, grip on the face.
  {
    const z = -1.08;
    const foot: [number, number] = [18.63, floor];
    const head: [number, number] = [18.34, floor + 1.12];
    const long = Math.hypot(head[0] - foot[0], head[1] - foot[1]);
    const at = (d: number): [number, number, number] => [
      foot[0] + ((head[0] - foot[0]) * d) / long,
      foot[1] + ((head[1] - foot[1]) * d) / long,
      z,
    ];
    const lean = Math.atan2(foot[0] - head[0], head[1] - foot[1]);
    const [bx, by] = at(0.135);
    const [ex, ey] = at(0.018);

    pieces.box(bx, by - 0.1275, z, 0.012, 0.255, 0.21, BLADE, 0, lean);
    pieces.box(
      ex + 0.004,
      ey - 0.011,
      z,
      0.012,
      0.03,
      0.2,
      BLADE_WORN,
      0,
      lean,
    );
    rod(at(0.24), at(0.38), 0.044, BLADE);
    rod(at(0.36), at(long), 0.031, HANDLE);
    rod(
      [head[0], head[1], z - 0.065],
      [head[0], head[1], z + 0.065],
      0.03,
      HANDLE,
    );
  }

  // ---- The other lying where it was dropped, up on the fallen slab there.
  {
    const bed = floor + SLAB_TOP;
    const y = bed + 0.022;
    const tip: [number, number, number] = [19.06, y, -0.72];
    const grip: [number, number, number] = [19.82, y, -0.96];
    const long = Math.hypot(grip[0] - tip[0], grip[2] - tip[2]);
    const ux = (grip[0] - tip[0]) / long;
    const uz = (grip[2] - tip[2]) / long;
    const at = (d: number): [number, number, number] => [
      tip[0] + ux * d,
      y,
      tip[2] + uz * d,
    ];
    const yaw = Math.atan2(-uz, ux);

    pieces.box(at(0.12)[0], bed, at(0.12)[2], 0.24, 0.014, 0.19, BLADE, yaw);
    pieces.box(
      at(0.012)[0],
      bed + 0.001,
      at(0.012)[2],
      0.028,
      0.012,
      0.18,
      BLADE_WORN,
      yaw,
    );
    rod(at(0.22), at(0.34), 0.042, BLADE);
    rod(at(0.32), at(long), 0.031, HANDLE);
    rod(
      [grip[0] - uz * 0.06, y, grip[2] + ux * 0.06],
      [grip[0] + uz * 0.06, y, grip[2] - ux * 0.06],
      0.03,
      HANDLE,
    );
  }

  // ---- A few bricks and bits among them.
  const brick = (
    x: number,
    z: number,
    yaw: number,
    long: number,
    bed: number = floor,
  ): void => {
    into.push(
      element(
        "brick",
        x,
        bed + BRICK_HIGH / 2,
        z,
        [0.112, BRICK_HIGH, long],
        [0, yaw, 0],
        from(random, CLAY),
        "clay",
        long < BRICK_LONG ? 1 + Math.floor(random() * 3) : 0,
      ),
    );
  };

  brick(18.56, -1.97, 1.45, BRICK_LONG);
  brick(19.55, -1.72, 0.7, 0.15);
  brick(18.84, -1.02, 2.2, 0.11);
  brick(19.98, -0.7, 0.15, BRICK_LONG, floor + SLAB_TOP);

  for (let i = 0; i < 12; i++) {
    const size = 0.022 + random() * 0.03;

    into.push({
      shape: "rock",
      x: 18.75 + random() * 0.85,
      y: floor + size * 0.2,
      // (Short of the slab, which would swallow them.)
      z: -1.95 + random() * 0.8,
      sx: size,
      sy: size * 0.5,
      sz: size,
      rx: 0,
      ry: random() * Math.PI * 2,
      rz: 0,
      color: i % 3 ? CEMENT : from(random, CLAY),
    });
  }

  return [...into, ...pieces.elements];
}

// ------------------------------------------------- the ground floor's approach

/** The ground floor's debris field before the wall: all of it lies in here. */
export const EXIT_YARD = {
  minX: 14.9,
  maxX: 18,
  minZ: -7.9,
  maxZ: 1.15,
} as const;

/** The way up to the opening, which nothing big is left lying in. */
export const EXIT_APPROACH = { minZ: -4.55, maxZ: -3.05 } as const;

const PLANK = 0x5a4a38;
const REBAR = 0x4a2f22;
/** Galvanized pails, dulled. */
const PAIL = 0x71777a;
const SAND = 0x73634d;
const SPILT = 0x77736b;
/** Crushed mortar, brick dust and dirt under the fallen brick. */
const RUBBLE = 0x57483e;

/** Cast concrete come off in lumps: the wall's grey, and browner. */
const LUMP = [0x7a7772, 0x6c6d70, 0x847e76, 0x746d64];

/**
 * The loose stack's courses: how far toward the opening (its middle's offset)
 * each still reaches, and the places left empty ("course:place").
 */
const STACK_FROM = [-1, -1, -1, -0.2, -0.1, 0] as const;
const STACK_HOLES: ReadonlySet<string> = new Set([
  "1:2",
  "2:6",
  "3:7",
  "4:3",
  "5:10",
]);

/** A box of collision against the ground-floor face, from `x` to the wall. */
interface YardBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  top: number;
  exact: true;
}

/**
 * What lies before the wall on the ground floor, where the work stopped and the
 * wall has been shedding since: broken concrete banked against its foot, a high
 * heap of fallen brick and stone one side of the way and a stack of loose bricks
 * the other, bricks and clay scattered thinning away from them, a heap of sand
 * and cement with a shovel stood in it, sacks against the wall, a second shovel,
 * pails, boards and offcuts of bar. The way up to the opening is left with only
 * small stuff in it. The big things (`props`: the lumps, heaps, sacks, shovels
 * and pail) stop a shot or a throw where they lie, the small stuff (`scatter`)
 * nothing by itself; the bank of concrete, the two piles of brick, the stacked
 * sacks and the upright pail have a block each, which stops a body too.
 */
export function layYard(): {
  props: PileElement[];
  scatter: PileElement[];
  boxes: YardBox[];
} {
  const random = rng(8317);
  const big: PileElement[] = [];
  const small: PileElement[] = [];
  const tools = new Pieces();
  const odds = new Pieces();
  /** Ground already taken by something: small stuff keeps off it. */
  const taken: Extent[] = [];

  const stand = (e: PileElement): void => {
    big.push(e);
    taken.push(pieceExtent(e, 0.8));
  };

  /** A lump of concrete `size`, resting on `bed` (tipped ones bedded in a bit). */
  const lump = (
    x: number,
    z: number,
    size: [number, number, number],
    yaw: number,
    tip: [number, number] = [0, 0],
    bed = 0,
  ): void => {
    const e = element(
      "slab",
      x,
      0,
      z,
      size,
      [tip[0], yaw, tip[1]],
      from(random, LUMP),
      "fragment",
    );
    const [, hy] = halfExtents(e);

    e.y = bed + hy * (tip[0] || tip[1] ? 0.86 : 1);
    stand(e);
  };
  const dust = (
    x: number,
    z: number,
    deep: number,
    wide: number,
    high: number,
    color: number,
  ): void => {
    const drift = element(
      "slab",
      x,
      high / 2,
      z,
      [deep, high, wide],
      [0, random() * Math.PI, 0],
      color,
      "dust",
    );

    // (Up to the wall and no further, however it is turned.)
    drift.x = Math.min(x, RUINS_EXIT.face - halfExtents(drift)[0]);
    small.push(drift);
  };
  const sack = (
    x: number,
    bottom: number,
    z: number,
    size: [number, number, number],
    turn: [number, number, number],
    color: number,
    burst = false,
  ): void => {
    stand(
      element(
        "brick",
        x,
        bottom + size[1] / 2,
        z,
        size,
        turn,
        color,
        "sack",
        burst ? 2 : 0,
      ),
    );
  };
  /** A round bar from one point to another. */
  const rod = (
    pieces: Pieces,
    a: [number, number, number],
    b: [number, number, number],
    diameter: number,
    color: number,
  ): void => {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const dz = b[2] - a[2];
    const length = Math.hypot(dx, dy, dz);

    pieces.bar(
      (a[0] + b[0]) / 2,
      (a[1] + b[1]) / 2,
      (a[2] + b[2]) / 2,
      length,
      diameter,
      color,
      Math.atan2(-dz, dx),
      Math.asin(dy / length),
    );
  };
  /**
   * A shovel in the plane of constant z, from the cutting edge at `foot` to the
   * grip at `head`.
   */
  const stood = (foot: [number, number], head: [number, number], z: number) => {
    const long = Math.hypot(head[0] - foot[0], head[1] - foot[1]);
    const at = (d: number): [number, number, number] => [
      foot[0] + ((head[0] - foot[0]) * d) / long,
      foot[1] + ((head[1] - foot[1]) * d) / long,
      z,
    ];
    const lean = Math.atan2(foot[0] - head[0], head[1] - foot[1]);
    const [bx, by] = at(0.135);
    const [ex, ey] = at(0.018);

    tools.box(bx, by - 0.1275, z, 0.012, 0.255, 0.21, BLADE, 0, lean);
    tools.box(ex, ey - 0.015, z, 0.012, 0.03, 0.2, BLADE_WORN, 0, lean);
    rod(tools, at(0.24), at(0.38), 0.044, BLADE);
    rod(tools, at(0.36), at(long), 0.031, HANDLE);
    rod(
      tools,
      [head[0], head[1], z - 0.065],
      [head[0], head[1], z + 0.065],
      0.03,
      HANDLE,
    );
  };

  // ---- Broken concrete banked against the wall's foot beyond the drum.
  lump(17.62, -6.55, [0.6, 0.36, 0.55], 0.25);
  lump(17.72, -7.06, [0.4, 0.3, 0.44], 1.9);
  lump(17.34, -6.98, [0.5, 0.16, 0.42], -0.5, [0.12, 0.34]);
  lump(17.58, -6.47, [0.3, 0.19, 0.34], 0.9, [-0.18, 0.1], 0.3);
  lump(17.05, -6.42, [0.26, 0.18, 0.3], 2.4, [0.2, -0.15]);
  lump(17.74, -5.84, [0.3, 0.14, 0.36], 0.4);
  lump(17.8, -7.52, [0.28, 0.17, 0.3], 2.9);
  // (Its bar, bent out of the big one.)
  rod(odds, [17.5, 0.27, -6.62], [17.2, 0.45, -6.76], 0.018, REBAR);
  rod(odds, [17.2, 0.45, -6.76], [17.03, 0.4, -6.9], 0.018, REBAR);
  rod(odds, [17.5, 0.2, -6.45], [17.16, 0.31, -6.3], 0.016, REBAR);

  // ---- Lumps strewn about the approach, none big in the way through.
  lump(17.18, -2.2, [0.26, 0.17, 0.28], 0.3);
  lump(17.1, -2.46, [0.2, 0.12, 0.22], 1.5, [0.25, 0]);
  lump(16.22, -2.62, [0.27, 0.15, 0.22], 2.2);
  lump(16.0, -2.14, [0.36, 0.21, 0.3], 0.9, [0.1, -0.12]);
  lump(16.12, -6.02, [0.44, 0.24, 0.36], 0.8);
  lump(16.5, -5.74, [0.3, 0.18, 0.26], -0.4, [0, 0.2]);
  lump(15.52, -5.45, [0.24, 0.14, 0.26], 2.6);
  lump(15.1, -4.86, [0.2, 0.12, 0.18], 1.2);
  lump(15.7, -2.28, [0.18, 0.11, 0.22], 0.1);
  lump(16.7, -6.62, [0.4, 0.25, 0.36], 1.8, [-0.12, 0]);
  lump(16.2, -7.36, [0.22, 0.13, 0.24], 0.5);
  lump(17.5, 0.92, [0.26, 0.15, 0.22], 0.6);

  // ---- The heap of what has come down, banked against the wall beyond the
  // drum: a bed of crushed mortar and dust, big pieces of the concrete in it,
  // and brick and stone tumbled over them, each lying where it came to rest.
  const mound = element(
    "slab",
    17.6,
    0.14,
    -5.38,
    [0.76, 0.28, 1.34],
    [0, 0, 0],
    RUBBLE,
    "heap",
  );

  stand(mound);

  /** About how high the bed stands at a spot. */
  const bedAt = (x: number, z: number): number =>
    mound.sy *
    Math.max(
      0,
      1 -
        Math.hypot(
          (x - mound.x) / (0.44 * mound.sx),
          (z - mound.z) / (0.44 * mound.sz),
        ),
    );
  const core = big.length;

  lump(17.7, -5.3, [0.46, 0.32, 0.46], 0.35);
  lump(17.52, -5.82, [0.38, 0.24, 0.36], 2.1);
  lump(17.78, -4.9, [0.28, 0.2, 0.28], 1.1);
  lump(17.26, -5.5, [0.32, 0.16, 0.28], -0.7, [0, 0.22]);

  const looseNow = looseBricks().map((e) => pieceExtent(e));
  /** What a piece dropped on the heap may come to rest on. */
  const lying: Extent[] = [
    // (A broken lump's corners fall away from the box round it.)
    ...big.slice(core).map((e) => {
      const b = pieceExtent(e, 0.62);

      return { ...b, maxY: b.minY + (b.maxY - b.minY) * 0.72 };
    }),
    ...looseNow.filter((b) => overlaps(b, EXIT_PILES.heap)),
  ];
  let dropped = 0;

  for (let i = 0; i < 900 && dropped < 96; i++) {
    const out = random() ** 0.7;
    const round = random() * Math.PI * 2;
    const stone = random() < 0.14;
    const long = random() < 0.45 ? BRICK_LONG : 0.08 + random() * 0.11;
    const piece = element(
      stone ? "slab" : "brick",
      17.6 + Math.cos(round) * 0.48 * out,
      0,
      -5.38 + Math.sin(round) * 0.66 * out,
      stone
        ? [0.1 + random() * 0.12, 0.07 + random() * 0.06, 0.1 + random() * 0.11]
        : [0.112, BRICK_HIGH - 0.006, long],
      [around(random, 0.28), random() * Math.PI, around(random, 0.28)],
      from(random, stone ? LUMP : random() < 0.14 ? CLINKER : CLAY),
      stone ? "fragment" : "clay",
      !stone && long < BRICK_LONG ? 1 + Math.floor(random() * 3) : 0,
    );
    const [hx, hy] = halfExtents(piece);

    piece.x = Math.min(piece.x, RUINS_EXIT.face - hx - 0.004);

    const foot = pieceExtent(piece, 0.6);
    const bed = Math.max(
      bedAt(piece.x, piece.z),
      ...lying.filter((b) => overlaps(foot, b)).map((b) => b.maxY),
    );

    // (Nestled into what is under it; and the heap falls away to its edges.)
    piece.y = Math.max(hy, bed + hy * 0.25);

    if (piece.y + hy > 0.6 - 0.44 * out * out) {
      continue;
    }

    small.push(piece);
    lying.push(pieceExtent(piece, 0.82));
    taken.push(pieceExtent(piece, 0.7));
    dropped++;
  }

  // ---- A stack of loose bricks set down beside the opening, course across
  // course, its upper ones thinned where they have been knocked off it.
  const high = BRICK_HIGH - 0.006;
  let under: Extent[] = [];

  for (let course = 0; course < 6; course++) {
    const across = course % 2 === 0;
    const places: Array<[number, number]> = across
      ? [-0.122, 0.122].flatMap((dx) =>
          [-0.3, -0.18, -0.06, 0.06, 0.18, 0.3].map((dz): [number, number] => [
            dx,
            dz,
          ]),
        )
      : [-0.18, -0.06, 0.06, 0.18].flatMap((dx) =>
          [-0.246, 0, 0.246].map((dz): [number, number] => [dx, dz]),
        );
    const laidNow: Extent[] = [];

    for (const [n, [dx, dz]] of places.entries()) {
      const long = random() < 0.14 ? 0.15 : BRICK_LONG;
      const brick = element(
        "brick",
        17.72 + dx + around(random, 0.008),
        course * high + high / 2,
        -2.2 + dz + around(random, 0.008),
        [0.112, high, long],
        [0, (across ? Math.PI / 2 : 0) + around(random, 0.07), 0],
        from(random, random() < 0.1 ? CLINKER : CLAY),
        "clay",
        long < BRICK_LONG ? 2 : 0,
      );
      const box = pieceExtent(brick);

      // (Its upper courses have been knocked off the end toward the opening,
      // and a brick or two is gone from among the rest.)
      if (
        dz < STACK_FROM[course] ||
        STACK_HOLES.has(`${course}:${n}`) ||
        (course > 0 && !under.some((b) => overlaps(box, b, 0.02)))
      ) {
        continue;
      }

      // (A built thing: one of the big ones, its block drawn up to its top.)
      big.push(brick);
      laidNow.push(box);
      taken.push(pieceExtent(brick, 0.8));
    }

    under = laidNow;
  }

  // (What came off it, lying about its foot, and one still leaning on it.)
  for (const [x, z, yaw, long] of [
    [17.31, -2.5, 0.6, BRICK_LONG],
    [17.3, -2.02, 1.9, BRICK_LONG],
    [17.26, -1.86, 0.3, 0.13],
    [17.22, -2.28, 2.7, 0.16],
  ]) {
    const brick = element(
      "brick",
      x,
      high / 2,
      z,
      [0.112, high, long],
      [0, yaw, 0],
      from(random, CLAY),
      "clay",
      long < BRICK_LONG ? 1 : 0,
    );

    small.push(brick);
    taken.push(pieceExtent(brick, 0.8));
  }

  const leant = element(
    "brick",
    17.42,
    0,
    -2.2,
    [BRICK_LONG, high, 0.112],
    [0, 0.12, 0.85],
    from(random, CLAY),
  );

  leant.y = halfExtents(leant)[1];
  small.push(leant);

  // ---- The heap of sand and cement under the lamp, what has run off it, and a
  // shovel stood in it.
  stand(
    element(
      "slab",
      16.72,
      0.17,
      -1.08,
      [1.2, 0.34, 1.0],
      [0, 0.5, 0],
      SAND,
      "heap",
    ),
  );
  stand(
    element(
      "slab",
      16.1,
      0.065,
      -1.62,
      [0.52, 0.13, 0.46],
      [0, 2.1, 0],
      SPILT,
      "heap",
    ),
  );
  dust(16.2, -0.82, 0.55, 0.46, 0.04, SAND);
  dust(17.25, -1.45, 0.5, 0.4, 0.035, SAND);
  dust(15.72, -1.5, 0.34, 0.3, 0.022, CEMENT);
  stood([16.83, 0.1], [16.5, 1.08], -0.98);

  // ---- Sacks against the wall: two stacked askew, the third burst toward the
  // heap. (Long along x: turned a quarter to lie along the wall.)
  sack(17.55, 0, -0.34, [0.64, 0.2, 0.42], [0, 1.63, 0], SACK[2]);
  sack(17.56, 0.165, -0.38, [0.58, 0.18, 0.39], [-0.04, 1.36, 0], SACK[0]);
  sack(17.14, 0, 0.17, [0.62, 0.17, 0.43], [0, 2.25, 0], SACK[1], true);
  dust(16.82, -0.2, 0.4, 0.32, 0.05, CEMENT);
  dust(17.6, 0.12, 0.34, 0.5, 0.025, CEMENT);

  for (const [x, y, z, rx, ry, rz] of [
    [16.9, 0.05, -0.28, 0.4, 0.6, -0.3],
    [16.78, 0.014, -0.02, 0.06, 2.0, 0.04],
  ]) {
    small.push({
      shape: "brick",
      x,
      y,
      z,
      sx: 0.14,
      sy: 0.006,
      sz: 0.11,
      rx,
      ry,
      rz,
      color: PAPER,
    });
  }

  // ---- The other shovel, stood against the wall past the sacks.
  stood([17.62, 0], [17.975, 1.1], 0.62);

  // ---- A pail still upright, another gone over, and boards thrown down.
  bucket(tools, 16.02, -0.2, PAIL);
  // (Mortar gone hard in it.)
  tools.post(16.02, 0.3, -0.2, 0.024, 0.23, MORTAR);
  // (The one gone over: its rolled rim, and the dark of its mouth.)
  odds.bar(15.52, 0.13, -1.0, 0.3, 0.26, PAIL, 0.7);
  odds.bar(15.404, 0.13, -0.902, 0.03, 0.28, 0x6d7276, 0.7);
  odds.bar(15.39, 0.13, -0.89, 0.006, 0.23, 0x22201d, 0.7);
  dust(15.7, -1.14, 0.3, 0.24, 0.03, MORTAR);
  odds.box(15.62, 0, 0.42, 1.15, 0.032, 0.17, PLANK, 0.42);
  odds.box(15.8, 0.032, 0.3, 0.8, 0.03, 0.14, PLANK, -0.25);
  odds.box(15.55, 0, -6.55, 0.95, 0.032, 0.16, PLANK, -1.05);
  // Offcuts of bar.
  rod(odds, [15.3, 0.012, -6.1], [16.1, 0.012, -5.72], 0.016, REBAR);
  rod(odds, [15.42, 0.012, -5.9], [15.98, 0.012, -6.28], 0.016, REBAR);
  rod(odds, [16.9, 0.012, 0.62], [17.35, 0.012, 0.98], 0.016, REBAR);

  // ---- Bricks and clay shed from the wall: thick along its foot, thinning out
  // from it; nothing is laid on anything big, or on what was already there.
  const already = looseBricks().map((e) => pieceExtent(e));
  const drum = EXIT_BARRELS[3];
  const clear = (box: Extent, spare = 0): boolean =>
    box.maxX < EXIT_YARD.maxX - 0.03 &&
    box.minX > EXIT_YARD.minX &&
    box.minZ > EXIT_YARD.minZ &&
    box.maxZ < EXIT_YARD.maxZ &&
    !taken.some((b) => overlaps(box, b, spare)) &&
    !already.some((b) => overlaps(box, b)) &&
    Math.hypot(
      (box.minX + box.maxX) / 2 - drum.x,
      (box.minZ + box.maxZ) / 2 - drum.z,
    ) >
      drum.radius + 0.14;
  /** A place on the ground: near the wall more often than not. */
  const near = (): [number, number] => [
    EXIT_YARD.maxX - 0.08 - random() ** 1.7 * 2.8,
    RUINS_EXIT.z + (random() - 0.5) * 2 * (0.2 + random() * 3.9),
  ];
  const inWay = (z: number, x: number): boolean =>
    x > 16 && z > EXIT_APPROACH.minZ && z < EXIT_APPROACH.maxZ;

  /** Where bricks came down together: each side of the way, and further off. */
  const falls: Array<[number, number]> = [
    [17.0, -2.0],
    [16.9, -5.85],
    [16.8, -4.72],
    [16.45, -2.3],
    [15.6, -4.85],
    [16.2, -6.45],
  ];
  let laid = 0;

  for (let i = 0; i < 900 && laid < 64; i++) {
    // (Some banked up by the broken concrete, most in clumps where they fell,
    // a few gone further.)
    const bank = i < 90 && laid < 12;
    const fall = falls[Math.floor(random() * falls.length)];
    const [x, z] = bank
      ? [17.05 + random() * 0.85, -7.55 + random() * 1.75]
      : random() < 0.75
        ? [fall[0] + (random() - 0.5) * 0.6, fall[1] + (random() - 0.5) * 0.6]
        : near();
    const long = random() < 0.4 ? BRICK_LONG : 0.07 + random() * 0.11;
    // (One in four come to rest on its side.)
    const side = random() < 0.25;
    const brick = element(
      "brick",
      x,
      0,
      z,
      [0.112, BRICK_HIGH - 0.006, long],
      [0, random() * Math.PI, side ? Math.PI / 2 : 0],
      from(random, random() < 0.15 ? CLINKER : CLAY),
      "clay",
      long < BRICK_LONG ? 1 + Math.floor(random() * 3) : 0,
    );

    brick.y = halfExtents(brick)[1];

    const box = pieceExtent(brick);

    if (!clear(box) || (inWay(z, x) && random() < 0.7)) {
      continue;
    }

    small.push(brick);
    // (Close enough to touch, in a clump.)
    taken.push(pieceExtent(brick, 0.62));
    laid++;
  }

  let bits = 0;

  for (let i = 0; i < 1400 && bits < 230; i++) {
    const [x, z] = near();
    const size = 0.018 + random() * random() * (inWay(z, x) ? 0.035 : 0.085);
    const bit: PileElement = {
      shape: "rock",
      x,
      y: size * 0.2,
      z,
      sx: size * (1 + random() * 0.6),
      sy: size * 0.5,
      sz: size,
      rx: 0,
      ry: random() * Math.PI * 2,
      rz: 0,
      color:
        bits % 3 === 0
          ? from(random, LUMP)
          : bits % 7 === 0
            ? MORTAR
            : from(random, CLAY),
    };

    if (clear(pieceExtent(bit), 0.02)) {
      small.push(bit);
      bits++;
    }
  }

  // Grit and mortar dust drifted along the foot of the wall and between.
  for (const z of [-7.5, -6.9, -6.2, -5.65, -2.2, -1.9, 0.5, 0.95]) {
    const deep = 0.24 + random() * 0.26;

    dust(
      17.98 - deep / 2,
      z,
      deep * 0.8,
      0.3 + random() * 0.18,
      0.02 + random() * 0.035,
      GRIT,
    );
  }

  for (const [x, z] of [
    [16.9, -6.1],
    [16.2, -5.2],
    [17.1, -2.55],
    [15.8, -3.05],
    [16.6, -4.6],
    [15.4, -4.5],
  ]) {
    dust(
      x,
      z,
      0.4 + random() * 0.3,
      0.3 + random() * 0.25,
      0.012 + random() * 0.012,
      random() < 0.4 ? CEMENT : GRIT,
    );
  }

  const stop = (
    minX: number,
    minZ: number,
    maxZ: number,
    top: number,
    maxX: number = EXIT_YARD.maxX,
  ): YardBox => ({ minX, maxX, minZ, maxZ, top, exact: true });

  return {
    props: [...big, ...tools.elements],
    scatter: [...small, ...odds.elements],
    boxes: [
      // The bank of concrete, the two piles of brick, the stacked sacks (each
      // to the wall: nothing can be got behind), and the upright pail.
      stop(17.35, -7.25, -6.3, 0.34),
      stop(17.12, -6.18, -4.72, 0.42),
      stop(17.47, -2.58, -1.82, 0.36),
      stop(17.34, -0.68, -0.05, 0.34),
      stop(15.89, -0.33, -0.07, 0.34, 16.15),
    ],
  };
}

/**
 * What stands there before and after: the brick piers and the steel beam, the
 * broken facing and the cracks round them, the concrete steps, loose bricks,
 * fragments and grit, the box the barrels' firing line is fed from, the
 * materials left lying by it, the ground floor's debris field, and the
 * collision of the piers, the barrels, the wall and the bigger debris.
 */
export function furnishRuinsExit(map: MapBuilder): void {
  const random = rng(9043);
  const edges = new Pieces();
  const marks = new Pieces();
  /** A bar from one point to another. */
  const rod = (
    a: [number, number, number],
    b: [number, number, number],
    diameter: number,
    color: number,
  ): void => {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const dz = b[2] - a[2];
    const length = Math.hypot(dx, dy, dz);

    edges.bar(
      (a[0] + b[0]) / 2,
      (a[1] + b[1]) / 2,
      (a[2] + b[2]) / 2,
      length,
      diameter,
      color,
      Math.atan2(-dz, dx),
      Math.asin(dy / length),
    );
  };

  const { piers, facing, steps, grit } = layStanding(random, edges, marks);

  // ---- The firing line: a grey box over the beam on each face, a cable from
  // the chamber's down beyond the pier and along the floor to the barrels.
  // (Their lamps, which tell whether the supply is on, are drawn by
  // RuinsExitView.)
  for (const [face, out, z] of [
    [INNER, 1, EXIT_INDICATORS.chamberZ],
    [RUINS_EXIT.face, -1, EXIT_INDICATORS.groundZ],
  ] as const) {
    edges.box(
      face + out * 0.05,
      EXIT_INDICATORS.y - 0.16,
      z,
      0.1,
      0.3,
      0.24,
      0x4a5058,
    );
    edges.box(
      face + out * 0.104,
      EXIT_INDICATORS.y - 0.12,
      z,
      0.008,
      0.07,
      0.18,
      0x8a7430,
    );
  }

  {
    const x = WALL_FACE + 0.025;
    const z = RUINS_EXIT.z - THINNED - 0.11;
    const low = RUINS_EXIT.low + 0.02;
    const run: Array<[number, number, number]> = [
      [INNER + 0.045, EXIT_INDICATORS.y - 0.16, EXIT_INDICATORS.chamberZ],
      [x, EXIT_INDICATORS.y - 0.2, z],
      [x, low + 0.1, z - 0.02],
      [18.9, low, -5.28],
      [19.2, low, -5.18],
    ];

    for (let i = 1; i < run.length; i++) {
      rod(run[i - 1], run[i], 0.035, 0x171a1d);
    }
  }

  // ---- Loose bricks, and broken clay, mortar and concrete among them.
  const loose = looseBricks();

  for (const [start, end] of [
    [18.46, 19.1],
    [20.15, 20.95],
    [17.15, 17.92],
  ] as const) {
    for (let i = 0; i < 18; i++) {
      const size = 0.024 + random() * random() * 0.062;
      const x = start + random() * (end - start);
      const z =
        RUINS_EXIT.z + (random() < 0.5 ? -1 : 1) * (0.5 + random() * 0.8);
      // (Beside the steps, not hanging over their ends.)
      const clear =
        x < RUINS_EXIT.face ||
        Math.abs(Math.abs(z - RUINS_EXIT.z) - STEP_HALF) > size;

      if (clear) {
        // Broken, irregular lumps: brick, and now and then mortar or concrete.
        loose.push({
          shape: "rock",
          x,
          y: exitFloor(x, z) + size * 0.2,
          z,
          sx: size * (1 + random() * 0.5),
          sy: size * 0.46,
          sz: size,
          rx: 0,
          ry: random() * Math.PI * 2,
          rz: 0,
          color:
            i % 6 === 0 ? CONCRETE : i % 4 === 0 ? MORTAR : from(random, CLAY),
        });
      }
    }
  }

  // (A fitting's pieces are given from its base: the chamber's floor.)
  const fitting = (
    id: string,
    elements: PileElement[],
    boxes: Parameters<MapBuilder["createFitting"]>[3] = [],
  ): void => {
    map.createFitting(
      id,
      RUINS_EXIT.low,
      elements.map((e) => ({ ...e, y: e.y - RUINS_EXIT.low })),
      boxes,
    );
  };

  fitting(
    "fittings-ruins-exit-steps",
    steps.blocks,
    EXIT_STEPS.map(([start, end, top]) => ({
      minX: start,
      maxX: end,
      minZ: RUINS_EXIT.z - STEP_HALF,
      maxZ: RUINS_EXIT.z + STEP_HALF,
      top: top - RUINS_EXIT.low,
      exact: true,
    })),
  );
  fitting("fittings-ruins-exit-debris", [...edges.elements, ...loose]);
  // (Behind a solid already, or too slight to stop anything: no blocks each.)
  fitting("debris-ruins-exit-piers", [...piers.brick, ...facing.brick]);
  fitting("debris-ruins-exit-works", layWorks());

  const yard = layYard();

  map.createFitting(
    "fittings-ruins-exit-yard",
    RUINS_EXIT.floor,
    yard.props,
    yard.boxes,
  );
  map.createFitting(
    "debris-ruins-exit-yard",
    RUINS_EXIT.floor,
    yard.scatter,
    [],
  );
  fitting("debris-ruins-exit-facing", [
    ...piers.lumps,
    ...facing.lumps,
    ...marks.elements,
    ...steps.grit,
    ...grit,
  ]);

  // ---- Collision: the standing wall, the piers, and each barrel.
  map.replaceWalls(
    [],
    [
      ...plugSolids(buildPlug()),
      ...[-1, 1].map((side): BoxSolid => {
        const a = RUINS_EXIT.z + side * PIER_IN;
        const b = RUINS_EXIT.z + side * PIER_OUT;

        return {
          kind: "box",
          id: `ruins-exit-pier-${side < 0 ? "south" : "north"}`,
          role: "wall",
          hidden: true,
          sharp: true,
          minX: INNER,
          maxX: EXIT_MASONRY.pier,
          minZ: Math.min(a, b),
          maxZ: Math.max(a, b),
          bottom: RUINS_EXIT.low,
          height: RUINS_EXIT.top,
        };
      }),
      ...EXIT_BARRELS.map(barrelSolid),
    ],
  );

  // What the blast leaves in the opening still stops a throw or a shot (never
  // a body: it all lies nearer the jambs than a body comes).
  buildPlug()
    .filter((p) => p.kept)
    .forEach((p, i) => {
      const b = shut(p);

      map.addShotBlock(
        `fittings-ruins-exit-left-${i}`,
        0,
        b.minX,
        b.maxX,
        b.minZ,
        b.maxZ,
        b.maxY,
        b.minY,
      );
    });
}

/** What always stands round the opening, as laid (the same every time). */
function layStanding(random: Random, edges: Pieces, marks: Pieces) {
  const piers = layPiers(random);
  const facing = layFacing(random);
  const steps = laySteps(random);
  const grit = layGrit(random);

  layBeam(edges, random);
  layCracks(marks, random);

  return { piers, facing, steps, grit };
}

/**
 * What the blast blackens of what stands: the steps, the piers, the broken
 * facing and the beam, each as the map draws it (from the chamber's floor).
 */
export function exitBlackened(): PileElement[] {
  const edges = new Pieces();
  const { piers, facing, steps } = layStanding(rng(9043), edges, new Pieces());

  return [
    ...steps.blocks,
    ...piers.brick,
    ...piers.lumps,
    ...facing.brick,
    ...facing.lumps,
    ...edges.elements,
  ].map((e) => ({ ...e, y: e.y - RUINS_EXIT.low }));
}

/**
 * Barrels with a slot behind them too narrow for a body: how far north each
 * one's block reaches, to the pier or column there. (Left open, a body falling
 * past the barrel was pushed into the slot and could not get out.)
 */
const BARREL_BACKED: Readonly<Record<string, number>> = {
  "ruins-exit-barrel-1": -5.95,
};

/**
 * A barrel's collision, gone when it is. Where its block reaches back, only a
 * body is stopped there: a throw or a shot still stops at the barrel itself.
 */
function barrelSolid(b: BreachBarrel): BoxSolid {
  const own = {
    minX: b.x - b.radius,
    maxX: b.x + b.radius,
    minZ: b.z - b.radius,
    maxZ: b.z + b.radius,
  };
  const back = BARREL_BACKED[b.id];

  return {
    kind: "box",
    id: b.id,
    role: "wall",
    hidden: true,
    ...own,
    bottom: b.y,
    height: b.y + b.height,
    ...(back === undefined
      ? {}
      : {
          minZ: back,
          frame: [{ ...own, minY: b.y, maxY: b.y + b.height }],
        }),
  };
}

// ---------------------------------------------------------- the marked wall

/**
 * The demolition mark brushed on the brickwork, on both faces: strokes from
 * (z, y) to (z, y), each `wide`.
 */
export const EXIT_MARK: ReadonlyArray<{
  from: [number, number];
  to: [number, number];
  wide: number;
}> = [
  { from: [-4.0, 0.2], to: [-3.36, 0.81], wide: 0.062 },
  { from: [-3.38, 0.18], to: [-3.97, 0.79], wide: 0.056 },
  // A hurried line under it.
  { from: [-4.09, 0.1], to: [-3.31, 0.115], wide: 0.03 },
];

/**
 * What lies on the face of one brick, paint or a crack: where it stands, three
 * numbers a corner.
 */
export interface BrickPaint {
  /** The brick (its place in the list given to `exitPaint`). */
  piece: number;
  positions: number[];
  normals: number[];
  /** One shade a corner: 0 (paint, thin and dirty) to 1 (thick); -1 a crack. */
  shades: number[];
}

type Point = [number, number];

interface Lane {
  quad: Point[];
  shade: number;
  layer: number;
}

/** Cracks run through the brickwork from brick to brick: [z, y] along each. */
const WALL_CRACKS: ReadonlyArray<readonly Point[]> = [
  [
    [-4.62, 1.72],
    [-4.51, 1.58],
    [-4.47, 1.43],
    [-4.35, 1.31],
    [-4.31, 1.17],
    [-4.18, 1.09],
  ],
  [
    [-4.68, 0.86],
    [-4.52, 0.83],
    [-4.41, 0.72],
    [-4.27, 0.7],
    [-4.17, 0.57],
  ],
  [
    [-2.92, 1.16],
    [-3.03, 1.05],
    [-3.05, 0.92],
    [-3.18, 0.86],
    [-3.2, 0.74],
  ],
  [
    [-4.12, 2.2],
    [-4.19, 2.06],
    [-4.33, 1.99],
    [-4.38, 1.88],
  ],
  [
    [-3.62, 1.02],
    [-3.55, 0.94],
    [-3.57, 0.84],
  ],
];

/** The part of a convex polygon inside a triangle that winds anticlockwise. */
function clipped(polygon: Point[], triangle: readonly Point[]): Point[] {
  let out = polygon;

  for (let k = 0; k < 3 && out.length; k++) {
    const from = triangle[k];
    const to = triangle[(k + 1) % 3];
    /** How far inside this edge a point is (negative: outside). */
    const inside = (p: Point): number =>
      (to[0] - from[0]) * (p[1] - from[1]) -
      (to[1] - from[1]) * (p[0] - from[0]);
    const input = out;

    out = [];

    for (let i = 0; i < input.length; i++) {
      const a = input[i];
      const b = input[(i + 1) % input.length];
      const inA = inside(a);
      const inB = inside(b);

      if (inA >= 0) {
        out.push(a);
      }

      if (inA >= 0 !== inB >= 0) {
        const t = inA / (inA - inB);

        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    }
  }

  return out;
}

/** The cracks: each a thin wandering sliver, tapering to its ends. */
function cracked(): Lane[] {
  const lanes: Lane[] = [];

  for (const line of WALL_CRACKS) {
    const wide = (i: number): number =>
      0.0012 + 0.0042 * Math.sin((Math.PI * (i + 0.35)) / (line.length - 0.3));

    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1];
      const b = line[i];
      const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const across: Point = [-(b[1] - a[1]) / long, (b[0] - a[0]) / long];
      const corner = (p: Point, w: number): Point => [
        p[0] + across[0] * w,
        p[1] + across[1] * w,
      ];

      lanes.push({
        quad: [
          corner(a, -wide(i - 1)),
          corner(b, -wide(i)),
          corner(b, wide(i)),
          corner(a, wide(i - 1)),
        ],
        shade: -1,
        layer: 0,
      });
    }
  }

  return lanes;
}

/** The mark as the bristles laid it: narrow lanes, ragged and broken. */
function brushed(): Lane[] {
  const random = rng(6151);
  const lanes: Lane[] = [];

  EXIT_MARK.forEach((stroke, layer) => {
    const dz = stroke.to[0] - stroke.from[0];
    const dy = stroke.to[1] - stroke.from[1];
    const long = Math.hypot(dz, dy);
    const across: Point = [-dy / long, dz / long];
    const count = 5;
    const lane = stroke.wide / count;

    for (let k = 0; k < count; k++) {
      const edge = k === 0 || k === count - 1;
      let at = random() * (edge ? 0.14 : 0.05);
      const end = 1 - random() * (edge ? 0.2 : 0.06);

      while (at < end - 0.04) {
        const stop = Math.min(at + 0.12 + random() * (edge ? 0.3 : 0.7), end);
        const side = (k - (count - 1) / 2) * lane;
        const half = lane * (edge ? 0.28 + random() * 0.2 : 0.52);
        const corner = (t: number, w: number): Point => [
          stroke.from[0] + dz * t + across[0] * (side + w),
          stroke.from[1] + dy * t + across[1] * (side + w),
        ];

        lanes.push({
          quad: [
            corner(at, -half),
            corner(stop, -half),
            corner(stop, half),
            corner(at, half),
          ],
          shade: edge ? random() * 0.55 : 0.35 + random() * 0.65,
          layer,
        });
        // (Where the brush skipped over the face.)
        at = stop + (random() < 0.5 ? 0.015 : 0.05 + random() * 0.08);
      }
    }
  });

  return lanes;
}

/**
 * The mark, and the cracks, laid onto the faces of the bricks they cross (never
 * over a joint or the break), following each face's own unevenness, so that
 * each brick carries its own when it goes.
 */
export function exitPaint(pieces: readonly PlugPiece[]): BrickPaint[] {
  const lanes = [...brushed(), ...cracked()].map((lane) => ({
    ...lane,
    min: [0, 1].map((i) => Math.min(...lane.quad.map((p) => p[i]))),
    max: [0, 1].map((i) => Math.max(...lane.quad.map((p) => p[i]))),
  }));
  const shapes = new Map<string, BufferGeometry>();
  const found: BrickPaint[] = [];

  pieces.forEach(({ element: e }, piece) => {
    // The chamber's leaf shows its face to +x, the ground floor's to -x.
    const out = e.x > MID ? 1 : -1;
    const here = lanes.filter(
      (l) =>
        l.max[0] > e.z - e.sz / 2 &&
        l.min[0] < e.z + e.sz / 2 &&
        l.max[1] > e.y - e.sy / 2 &&
        l.min[1] < e.y + e.sy / 2,
    );

    if (here.length === 0) {
      return;
    }

    const shape = masonrySource(e, shapes);
    const position = shape.getAttribute("position");
    const index = shape.getIndex()!;
    const paint: BrickPaint = { piece, positions: [], normals: [], shades: [] };
    const [cx, sx] = [Math.cos(e.rx), Math.sin(e.rx)];
    const [cy, sy] = [Math.cos(e.ry), Math.sin(e.ry)];
    const [cz, sz] = [Math.cos(e.rz), Math.sin(e.rz)];
    /** A vector turned as the brick is (three's XYZ order). */
    const turned = (x: number, y: number, z: number): number[] => {
      const x1 = x * cz - y * sz;
      const y1 = x * sz + y * cz;
      const x2 = x1 * cy + z * sy;
      const z2 = -x1 * sy + z * cy;

      return [x2, y1 * cx - z2 * sx, y1 * sx + z2 * cx];
    };

    for (let t = 0; t < index.count; t += 3) {
      // A triangle of the brick, in metres about its middle.
      const [a, b, c] = [0, 1, 2].map((k) => {
        const i = index.getX(t + k);

        return [
          position.getX(i) * e.sx,
          position.getY(i) * e.sy,
          position.getZ(i) * e.sz,
        ];
      });
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const n = [
        u[1] * v[2] - u[2] * v[1],
        u[2] * v[0] - u[0] * v[2],
        u[0] * v[1] - u[1] * v[0],
      ];
      const size = Math.hypot(...n);

      // (Only what faces out of the wall.)
      if (
        size < 1e-10 ||
        (n[0] * out) / size < 0.3 ||
        [a, b, c].some((p) => p[0] * out < e.sx / 2 - 0.045)
      ) {
        continue;
      }

      // The triangle seen square on, [z, y] in the world, wound anticlockwise.
      let corners = [a, b, c];
      const across = (): Point[] =>
        corners.map((p): Point => [e.z + p[2], e.y + p[1]]);
      const wound = ([p, q, r]: Point[]): number =>
        (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);

      if (wound(across()) < 0) {
        corners = [a, c, b];
      }

      const flat = across();
      const area = wound(flat);

      if (area < 1e-9) {
        continue;
      }

      /** How far out the face is at a point of the triangle. */
      const faceAt = ([z, y]: Point): number =>
        corners.reduce((sum, corner, k) => {
          const p = flat[(k + 1) % 3];
          const q = flat[(k + 2) % 3];
          const weight =
            ((q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (z - p[0])) / area;

          return sum + corner[0] * weight;
        }, 0);
      const normal = turned(n[0] / size, n[1] / size, n[2] / size);

      for (const { quad, shade, layer } of here) {
        const cut = clipped(quad, flat);

        if (cut.length < 3) {
          continue;
        }

        // Anticlockwise as seen from the side it faces.
        let turn = 0;

        for (let i = 0; i < cut.length; i++) {
          const p = cut[i];
          const q = cut[(i + 1) % cut.length];

          turn += -out * (p[0] * q[1] - q[0] * p[1]);
        }

        const ring = turn < 0 ? [...cut].reverse() : cut;
        // (Just clear of the face; the crossing strokes of each other.)
        const clear = out * (0.0014 + layer * 0.0004);

        for (let i = 1; i + 1 < ring.length; i++) {
          for (const p of [ring[0], ring[i], ring[i + 1]]) {
            const [x, y, z] = turned(faceAt(p) + clear, p[1] - e.y, p[0] - e.z);

            paint.positions.push(e.x + x, e.y + y, e.z + z);
            paint.normals.push(...normal);
            paint.shades.push(shade);
          }
        }
      }
    }

    if (paint.positions.length) {
      found.push(paint);
    }
  });

  shapes.forEach((shape) => shape.dispose());

  return found;
}

// -------------------------------------------------------------- looking at it

/** What of the exit is being looked at, from close by. */
export type ExitSight = "barrel" | "wall" | null;

/**
 * What a player at `eye`, looking along `facing` (a unit vector) with feet at
 * `feet`, has before them: one of the barrels or the bricked wall itself, on
 * their own side of it. Only for what the screen tells them.
 */
export function exitSight(
  eye: { x: number; y: number; z: number },
  facing: { x: number; y: number; z: number },
  feet: number,
): ExitSight {
  const chamber = eye.x > MID;

  // (On that side's own floor, or on the steps up from it.)
  if (
    chamber
      ? feet > 0.5 || feet < RUINS_EXIT.low - 0.5
      : feet > 1 || feet < -0.5
  ) {
    return null;
  }

  /** Whether something `size` round at a point is under the sights, close by. */
  const seen = (x: number, y: number, z: number, size: number): boolean => {
    const dx = x - eye.x;
    const dy = y - eye.y;
    const dz = z - eye.z;
    const away = Math.hypot(dx, dy, dz);

    if (Math.hypot(dx, dz) > 3.4 || away < 0.05) {
      return false;
    }

    const along = (dx * facing.x + dy * facing.y + dz * facing.z) / away;

    return Math.acos(Math.min(along, 1)) <= Math.atan2(size, away);
  };

  if (
    EXIT_BARRELS.some(
      (b) => b.x > MID === chamber && seen(b.x, b.y + b.height / 2, b.z, 0.5),
    )
  ) {
    return "barrel";
  }

  const face = chamber ? BACK : RUINS_EXIT.face;

  return seen(face, 0.8, RUINS_EXIT.z, 0.95) ? "wall" : null;
}
