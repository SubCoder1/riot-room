import type { BoxSolid, PileElement } from "./ArenaLayout";
import {
  type BrokenColumnDefinition,
  type BrokenConcreteDefinition,
  type BrokenWallDefinition,
  type CornerBreak,
  type Face,
  columnCut,
  cornerChain,
  wallBottom,
  wallDepth,
  wallPoint,
} from "./BrokenConcrete";
import { meshExtent } from "./PileMeshes";

export type { Face } from "./BrokenConcrete";

/**
 * Real broken concrete: columns with a corner broken away and walls with
 * their face burst in. The broken shape itself is drawn by BrokenConcrete
 * (one mesh each, the column's or wall's own material outside and the
 * fractured core inside); here the structure's solids are cut to suit, and
 * what goes with a break is placed in it: the reinforcement, bared only
 * where the concrete has really gone (worked out from the same shape) and
 * bent, bowed or snapped there, fragments lodged on the broken ledges and
 * rubble on the floor under it.
 *
 * Coordinates are world (x east, z south, y up); the floor is y = 0.
 */

export type V3 = [number, number, number];

/** Old, weathered surface concrete. */
export const CONCRETE_OLD = [0x3d3f43, 0x45474b, 0x36383c, 0x4a4845];
/** The lighter, rougher core where the skin has broken away. */
export const CONCRETE_CORE = [0x6e7074, 0x75777c, 0x686a6f, 0x7c7d80];
/** Rusted reinforcement: dark scale, brown and orange rust. */
export const REBAR_RUST = [0x5e3320, 0x7a4a2a, 0x6b3b22, 0x84522c];

export interface DamageKit {
  /** The map's solids: the damage replaces and adds structure here. */
  walls: BoxSolid[];
  /** The broken shapes to draw (see BrokenConcrete). */
  broken: BrokenConcreteDefinition[];
  /** Drawn only: bars, fragments lodged in the break. */
  dress: PileElement[];
  /** Loose pieces on the floor (grounded afterwards by the caller). */
  debris: PileElement[];
  /** Low collision under the larger fallen pieces. */
  debrisBoxes: Array<{
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
    top: number;
    exact: true;
  }>;
  random: () => number;
}

// ------------------------------------------------------------------ pieces

export function put(
  list: PileElement[],
  shape: PileElement["shape"],
  x: number,
  y: number,
  z: number,
  size: V3,
  turn: V3,
  color: number,
): PileElement {
  const e: PileElement = {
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
  };

  list.push(e);

  return e;
}

/** A bar from one point to another, `thick` square. */
export function between(
  list: PileElement[],
  a: V3,
  b: V3,
  thick: number,
  color: number,
): void {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const dz = b[2] - a[2];
  const length = Math.hypot(dx, dy, dz);

  if (length < 0.005) {
    return;
  }

  put(
    list,
    "plank",
    (a[0] + b[0]) / 2,
    (a[1] + b[1]) / 2,
    (a[2] + b[2]) / 2,
    // A touch long, so the pieces of a bent bar meet at the bend.
    [length + thick * 0.6, thick, thick],
    [0, Math.atan2(-dz, dx), Math.asin(dy / length)],
    color,
  );
}

/** A bar through the given points. */
export function bar(
  list: PileElement[],
  points: V3[],
  thick: number,
  color: number,
): void {
  for (let i = 1; i < points.length; i++) {
    between(list, points[i - 1], points[i], thick, color);
  }
}

/** A piece laid on the floor by its own lowest point, a hair sunk in. */
export function layOn(
  list: PileElement[],
  shape: PileElement["shape"],
  x: number,
  z: number,
  size: V3,
  turn: V3,
  color: number,
  floor = 0,
): PileElement {
  const e = put(list, shape, x, floor, z, size, turn, color);
  const extent = meshExtent(e);

  e.y = floor - (extent ? extent.low : size[1] / 2) - 0.012;

  return e;
}

/**
 * A broken piece come to rest on its own on the floor: turned any way about
 * the vertical, but lying the way such a piece settles (a flat one nearly
 * flat, a chunky one leaning only a little: a piece tilted far up on one
 * edge, with nothing propping it, looks frozen in the air), and bedded a
 * little into the dust.
 */
function settle(
  list: PileElement[],
  random: () => number,
  shape: "rock" | "slab",
  x: number,
  z: number,
  size: V3,
  color: number,
  floor = 0,
): PileElement {
  const flat = size[1] / Math.max(size[0], size[2]);
  const tilt = shape === "slab" ? 0.05 : flat < 0.6 ? 0.09 : 0.2;
  const e = layOn(
    list,
    shape,
    x,
    z,
    size,
    [
      (random() - 0.5) * tilt * 2,
      random() * Math.PI * 2,
      (random() - 0.5) * tilt * 2,
    ],
    color,
    floor,
  );

  e.y -= Math.min(0.012, size[1] * 0.12);

  return e;
}

const pickOf =
  (random: () => number) =>
  <A>(list: readonly A[]): A =>
    list[Math.floor(random() * list.length)];

const turnAny = (random: () => number, tilt = 0.5): V3 => [
  (random() - 0.5) * tilt * 2,
  random() * Math.PI * 2,
  (random() - 0.5) * tilt * 2,
];

// ------------------------------------------------------------ reinforcement

/**
 * What became of a bar where the concrete round it has gone:
 *  - embedded: still straight in its place, only bared;
 *  - bow: pushed out of line in a curve, both ends still held;
 *  - snap: broken through, both ends bent out of the break (by `amount` and
 *    `amount2`), a gap between them;
 *  - hangFrom: broken near its `from` end, the rest bent out and hanging
 *    from its `to` end (a bar out of the upper edge of a hole, say).
 */
export type BarFate = "embedded" | "bow" | "snap" | "hangFrom";

interface BarPlan {
  from: V3;
  to: V3;
  fate: BarFate;
  amount: number;
  amount2?: number;
  /** Sideways wander of the bent part (m): a twisted, uneven bend. */
  twist?: number;
  thick: number;
  color: number;
}

/**
 * Lays a bar along its straight line in the concrete, drawn only where the
 * concrete round it has gone (and a few centimetres on into it, so it is
 * seen to come out of the concrete), bent there as its fate says. Returns
 * the bared stretches (for rust stains under them).
 */
function layBar(
  kit: DamageKit,
  plan: BarPlan,
  /** How far a point is in the open (m; negative: in the concrete). */
  open: (p: V3) => number,
  /** The way out of the concrete at a point (unit, horizontal). */
  outward: (p: V3) => V3,
): Array<[V3, V3]> {
  const { random } = kit;
  const { from, to, thick } = plan;
  const length = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
  // Each bar bends its own way: out of the concrete, but swung to one side
  // or the other by as much as 50 degrees.
  const swing = (random() - 0.5) * 1.75;
  const bendOut = (p: V3): V3 => {
    const o = outward(p);
    const c = Math.cos(swing);
    const s = Math.sin(swing);

    return [o[0] * c - o[2] * s, 0, o[0] * s + o[2] * c];
  };
  const n = Math.max(2, Math.ceil(length / 0.02));
  const at = (i: number): V3 => {
    const t = i / n;

    return [
      from[0] + (to[0] - from[0]) * t,
      from[1] + (to[1] - from[1]) * t,
      from[2] + (to[2] - from[2]) * t,
    ];
  };
  // Bared where the opening reaches past the bar's own surface.
  const bare: boolean[] = [];

  for (let i = 0; i <= n; i++) {
    bare.push(open(at(i)) > thick * 0.6);
  }

  const runs: Array<[number, number]> = [];

  for (let i = 0; i <= n; i++) {
    if (!bare[i]) continue;

    const last = runs[runs.length - 1];

    if (last && i - last[1] <= 3) {
      last[1] = i;
    } else {
      runs.push([i, i]);
    }
  }

  const bared: Array<[V3, V3]> = [];
  // Along the bar and across it (for the twist).
  const along: V3 = [
    (to[0] - from[0]) / length,
    (to[1] - from[1]) / length,
    (to[2] - from[2]) / length,
  ];

  for (const [r0, r1] of runs) {
    // Into the concrete each side, where it is held.
    const i0 = Math.max(0, r0 - 2);
    const i1 = Math.min(n, r1 + 2);
    const span = i1 - i0;

    bared.push([at(r0), at(r1)]);

    if (span < 4 || plan.fate === "embedded") {
      // A short glimpse, or a bar left in line: straight, barely out of true.
      const wob = span >= 4 ? 0.004 + random() * 0.004 : 0;
      const pts: V3[] = [];

      for (let i = i0; i <= i1; i += 2) {
        const s = (i - i0) / span;
        const o = outward(at(i));
        const d = wob * Math.sin(Math.PI * s);

        pts.push([at(i)[0] + o[0] * d, at(i)[1], at(i)[2] + o[2] * d]);
      }

      if ((i1 - i0) % 2) pts.push(at(i1));

      bar(kit.dress, pts, thick, plan.color);
      continue;
    }

    const twist = plan.twist ?? 0;
    const phase = random() * Math.PI * 2;
    // The bend, given how far (0..1) along the run a point is and which piece
    // of a broken bar it is on.
    const bend = (s: number, piece: 0 | 1): { out: number; down: number } => {
      switch (plan.fate) {
        case "bow":
          return { out: plan.amount * Math.sin(Math.PI * s), down: 0 };
        case "snap": {
          // Each end bends out from where it is held, more toward the break.
          const g = 0.5;
          const k = piece === 0 ? s / g : (1 - s) / (1 - g);
          const a = piece === 0 ? plan.amount : (plan.amount2 ?? plan.amount);

          return { out: a * k * k, down: a * 0.35 * k * k * k };
        }
        case "hangFrom": {
          const k = 1 - s;

          return { out: plan.amount * k * k, down: plan.amount * 0.4 * k * k };
        }
        default:
          return { out: 0, down: 0 };
      }
    };
    const point = (i: number, piece: 0 | 1): V3 => {
      const s = (i - i0) / span;
      const p = at(i);
      const o = bendOut(p);
      const { out, down } = bend(s, piece);
      // Sideways (across the bar and the way out), wandering along it.
      const side: V3 = [
        along[1] * o[2] - along[2] * o[1],
        along[2] * o[0] - along[0] * o[2],
        along[0] * o[1] - along[1] * o[0],
      ];
      const w =
        twist * Math.sin(s * Math.PI * 2.3 + phase) * Math.min(1, out * 12);

      return [
        p[0] + o[0] * out + side[0] * w,
        p[1] - down + side[1] * w,
        p[2] + o[2] * out + side[2] * w,
      ];
    };

    if (plan.fate === "snap") {
      // The gap, a little off the middle.
      const g = i0 + Math.round(span * (0.42 + random() * 0.16));
      const gap = 1 + Math.round(random() * 2);
      const a: V3[] = [];
      const b: V3[] = [];

      for (let i = i0; i <= g - gap; i++) a.push(point(i, 0));
      for (let i = g + gap; i <= i1; i++) b.push(point(i, 1));

      bar(kit.dress, a, thick, plan.color);
      bar(kit.dress, b, thick, plan.color);
    } else if (plan.fate === "hangFrom") {
      const g = i0 + Math.max(2, Math.round(span * (0.1 + random() * 0.12)));
      const stub: V3[] = [];
      const hang: V3[] = [];

      // A short stub left where it broke, then the hanging piece.
      for (let i = i0; i <= g - 2; i++) stub.push(at(i));
      for (let i = g; i <= i1; i++) hang.push(point(i, 1));

      bar(kit.dress, stub, thick, plan.color);
      bar(kit.dress, hang, thick, plan.color);
    } else {
      const pts: V3[] = [];

      for (let i = i0; i <= i1; i++) pts.push(point(i, 0));

      bar(kit.dress, pts, thick, plan.color);
    }
  }

  return bared;
}

const rustOf = (
  bared: Array<[V3, V3]>,
): Array<[number, number, number, number, number, number]> =>
  bared.map(([a, b]) => [a[0], a[1], a[2], b[0], b[1], b[2]]);

// --------------------------------------------------------------- columns

/** A corner of a column broken away, roughly between `y0` and `y1`. */
export interface ColumnBreak {
  /** The corner: x sign, z sign. */
  sx: 1 | -1;
  sz: 1 | -1;
  y0: number;
  y1: number;
  /** The deepest bite into each face (m). */
  depth: number;
  /**
   * heavy: the cage bared, the corner bar snapped and bent out, a side bar
   * hanging, ties broken; medium: the corner bar bowed and a tie showing;
   * light: a chipped edge, no steel.
   */
  severity: "heavy" | "medium" | "light";
}

/** The plinth a column stands on: its top and half width (for fragments on it). */
export interface Plinth {
  top: number;
  half: number;
}

/**
 * A rectangular concrete column or the end of a wall (x0..x1, z0..z1, from
 * the floor to `top`) with corners broken away. Its collision is boxes (a
 * notch, a little smaller than the break, out of each broken corner); it is
 * drawn by BrokenConcrete in the material of `materialId`.
 */
function breakBox(
  kit: DamageKit,
  id: string,
  materialId: string,
  box: { minX: number; maxX: number; minZ: number; maxZ: number },
  top: number,
  breaks: ColumnBreak[],
  plinth?: Plinth,
  /** False: the caller keeps the box's own collision. */
  collide = true,
  bottom = 0,
): void {
  const { random } = kit;
  const pick = pickOf(random);
  const def: BrokenColumnDefinition = {
    kind: "column",
    id: `${id}#broken`,
    materialId,
    minX: box.minX,
    maxX: box.maxX,
    minZ: box.minZ,
    maxZ: box.maxZ,
    bottom,
    top,
    breaks: breaks.map((b): CornerBreak => ({
      sx: b.sx,
      sz: b.sz,
      y0: b.y0,
      y1: b.y1,
      depth: b.depth,
      skew: 0.7 + random() * 0.6,
      seed: Math.floor(random() * 1e6),
    })),
    rust: [],
  };
  const { minX, maxX, minZ, maxZ } = box;
  const hw = (maxX - minX) / 2;
  const hd = (maxZ - minZ) / 2;
  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;

  // ---- collision: whole, with a notch out of each break's corner over its
  // middle, about half as deep as the break (never more than is really gone).
  let n = 0;
  const solid = (
    ax: number,
    bx: number,
    az: number,
    bz: number,
    bottom: number,
    height: number,
  ): void => {
    if (
      !collide ||
      bx - ax < 0.005 ||
      bz - az < 0.005 ||
      height - bottom < 0.005
    ) {
      return;
    }

    kit.walls.push({
      kind: "box",
      id: `${id}#${++n}`,
      role: "wall",
      minX: ax,
      maxX: bx,
      minZ: az,
      maxZ: bz,
      base: bottom,
      bottom,
      height,
      hidden: true,
    });
  };
  const sorted = [...breaks].sort((a, b) => a.y0 - b.y0);
  let cursor = 0;

  for (const b of sorted) {
    const a = Math.max(cursor, b.y0 + 0.12);
    const c = Math.max(a, b.y1 - 0.12);
    const notch = b.severity === "light" ? 0 : b.depth * 0.4;

    solid(minX, maxX, minZ, maxZ, cursor, a);

    if (notch > 0.02) {
      // The corner's two neighbours in the band: an L round the notch.
      const nx = b.sx > 0 ? [minX, maxX - notch] : [minX + notch, maxX];
      const nz = b.sz > 0 ? [minZ, maxZ - notch] : [minZ + notch, maxZ];

      solid(minX, maxX, nz[0], nz[1], a, c);
      solid(
        nx[0],
        nx[1],
        b.sz > 0 ? maxZ - notch : minZ,
        b.sz > 0 ? maxZ : minZ + notch,
        a,
        c,
      );
    } else {
      solid(minX, maxX, minZ, maxZ, a, c);
    }

    cursor = c;
  }

  solid(minX, maxX, minZ, maxZ, cursor, top);

  // ---- per break: bars, lodged fragments, what fell.
  breaks.forEach((b, index) => {
    const cb = def.breaks[index];
    /** The corner's frame (u in along x, v in along z) to the world. */
    const world = (u: number, y: number, v: number): V3 => [
      cx + b.sx * (hw - u),
      y,
      cz + b.sz * (hd - v),
    ];
    const open = (p: V3): number => columnCut(def, p[0], p[1], p[2]);
    const diag: V3 = [b.sx * Math.SQRT1_2, 0, b.sz * Math.SQRT1_2];
    const outward = (): V3 => diag;
    const rust = (): number => pick(REBAR_RUST);

    if (b.severity !== "light") {
      const c = 0.05 + random() * 0.015;
      const low = b.y0 - 0.45;
      const high = b.y1 + 0.45;
      const vertical = (u: number, v: number, plan: Partial<BarPlan>): void => {
        def.rust.push(
          ...rustOf(
            layBar(
              kit,
              {
                from: world(u, low, v),
                to: world(u, high, v),
                fate: "embedded",
                amount: 0,
                thick: 0.024,
                color: rust(),
                ...plan,
              },
              open,
              outward,
            ),
          ),
        );
      };
      // The side bars are not where a neat cage would have them.
      const sideX = 0.2 + random() * 0.14;
      const sideZ = 0.24 + random() * 0.14;

      if (b.severity === "heavy") {
        vertical(c, c, {
          fate: "snap",
          amount: 0.09 + random() * 0.05,
          amount2: 0.14 + random() * 0.06,
          twist: 0.025,
          thick: 0.026,
        });
        vertical(sideX, c + 0.005, {
          fate: random() < 0.5 ? "hangFrom" : "bow",
          amount: 0.07 + random() * 0.05,
          twist: 0.015,
        });
        vertical(c, sideZ, { fate: "bow", amount: 0.025 + random() * 0.02 });
      } else {
        vertical(c, c, {
          fate: "bow",
          amount: 0.045 + random() * 0.03,
          twist: 0.015,
        });
        vertical(c, sideZ, { fate: "embedded", amount: 0 });
      }

      // Ties round the cage at uneven spacing: an L round the corner bar,
      // one leg along each face; one broken and bent out.
      let ty = b.y0 + 0.1 + random() * 0.2;
      let broke = b.severity !== "heavy";
      let ties = b.severity === "heavy" ? 2 : 0;

      while (ty < b.y1 - 0.05 && ties-- > 0) {
        const legs: Array<[V3, V3]> = [
          [world(0.42, ty, c - 0.012), world(c - 0.012, ty, c - 0.012)],
          [world(c - 0.012, ty, c - 0.012), world(c - 0.012, ty, 0.42)],
        ];
        const snapLeg =
          !broke && random() < 0.6 ? Math.floor(random() * 2) : -1;

        if (snapLeg >= 0) broke = true;

        legs.forEach(([a, z], k) => {
          def.rust.push(
            ...rustOf(
              layBar(
                kit,
                {
                  from: a,
                  to: z,
                  fate: k === snapLeg ? "hangFrom" : "bow",
                  amount: k === snapLeg ? 0.06 + random() * 0.05 : 0.012,
                  twist: 0.01,
                  thick: 0.012,
                  color: rust(),
                },
                open,
                outward,
              ),
            ),
          );
        });

        ty += 0.32 + random() * 0.22;
      }
    }

    // ---- fragments lodged on the broken face: on the ledges near the
    // bottom of the break, and here and there up it.
    {
      let floorY = b.y0 - 0.3;

      while (floorY < b.y1) {
        const chain = cornerChain(cb, floorY, hw, hd);
        const deepest = Math.max(...chain.map(([u, v]) => Math.hypot(u, v)));

        if (deepest > 0.06) break;

        floorY += 0.02;
      }

      const lodged = b.severity === "light" ? 2 : 5 + Math.floor(random() * 3);
      /** What a piece at (x, z) falling from y lands on: a ledge of the break, the plinth or the floor. */
      const landing = (x: number, y: number, z: number): number => {
        const onPlinth =
          plinth &&
          Math.abs(x - cx) < plinth.half &&
          Math.abs(z - cz) < plinth.half;
        const ground = onPlinth ? plinth.top : bottom;

        for (let h = y; h > ground; h -= 0.005) {
          // Still concrete just under it: the ledge it rests on.
          if (columnCut(def, x, h, z) < 0) return h;
        }

        return ground;
      };

      for (let k = 0; k < lodged; k++) {
        const y =
          k < 3
            ? floorY + 0.015 + random() * 0.03
            : b.y0 + random() * (b.y1 - b.y0);
        const chain = cornerChain(cb, y, hw, hd);
        const [u, v] = chain[1 + Math.floor(random() * (chain.length - 2))];

        if (Math.hypot(u, v) < 0.08) continue;

        const size = 0.025 + random() * (b.severity === "light" ? 0.02 : 0.04);
        // In the cavity, a little out from the broken face (not half
        // outside the column over nothing), then dropped onto what is
        // under it.
        const pull = Math.max(0, 1 - (size * 0.7 + 0.01) / Math.hypot(u, v));
        const [px, , pz] = world(u * pull, 0, v * pull);
        const e = put(
          kit.dress,
          "rock",
          px,
          0,
          pz,
          [size * (1 + random() * 0.6), size * (0.55 + random() * 0.3), size],
          turnAny(random, 0.35),
          pick(random() < 0.6 ? CONCRETE_CORE : CONCRETE_OLD),
        );
        const extent = meshExtent(e);
        const low = extent ? extent.low : -e.sy / 2;

        e.y = landing(px, y, pz) - low - 0.004;
      }
    }

    // A few chips fallen on the plinth's ledge under the corner, each seated
    // on it by its own lowest point.
    if (plinth) {
      for (let k = 0; k < 3; k++) {
        const size = 0.02 + random() * 0.035;
        const out = 0.025 + random() * (plinth.half - Math.min(hw, hd) - 0.05);
        const along = random() * 0.3;
        const onX = random() < 0.5;
        const [px, , pz] = onX ? world(-out, 0, along) : world(along, 0, -out);
        const e = put(
          kit.dress,
          "rock",
          px,
          0,
          pz,
          [size * 1.3, size * 0.6, size],
          turnAny(random, 0.3),
          pick(CONCRETE_CORE),
        );
        const extent = meshExtent(e);

        e.y = plinth.top - (extent ? extent.low : -e.sy / 2) - 0.004;
      }
    }

    // ---- what fell: rubble on the floor off the corner, the biggest pieces
    // the size of the missing concrete, each its own shape and lie (a chip
    // drops only a few crumbs).
    const light = b.severity === "light";
    const volume = b.depth * (b.y1 - b.y0);
    const pieces = light
      ? 2 + Math.floor(random() * 2)
      : 4 + Math.round(volume * 22);
    // Clear of the box and its plinth, measured from the box's middle.
    const margin = (plinth ? plinth.half - Math.min(hw, hd) : 0) + 0.08;
    const fx = cx + b.sx * (hw + margin + 0.25);
    const fz = cz + b.sz * (hd + margin + 0.25);

    for (let k = 0; k < pieces; k++) {
      const big = !light && k < (b.severity === "heavy" ? 2 : 1);
      const size = big
        ? Math.min(0.16 + random() * 0.16, b.depth * 1.05)
        : 0.03 + random() * random() * (light ? 0.05 : 0.14);
      const a = random() * Math.PI * 2;
      const r = big ? random() * 0.12 : 0.05 + random() * (light ? 0.3 : 0.5);
      let px = fx + Math.cos(a) * r;
      let pz = fz + Math.sin(a) * r;
      const ex = hw + margin;
      const ez = hd + margin;

      // Kept off the box and its plinth.
      if (Math.abs(px - cx) < ex && Math.abs(pz - cz) < ez) {
        if (ex - Math.abs(px - cx) < ez - Math.abs(pz - cz)) {
          px = cx + b.sx * (ex + size * 0.6);
        } else {
          pz = cz + b.sz * (ez + size * 0.6);
        }
      }

      settle(
        kit.debris,
        random,
        random() < 0.25 && !big ? "slab" : "rock",
        px,
        pz,
        [
          size * (1 + random() * 0.6),
          size * (big ? 0.5 + random() * 0.2 : 0.45 + random() * 0.4),
          size * (0.7 + random() * 0.4),
        ],
        pick(
          big ? CONCRETE_OLD : random() < 0.5 ? CONCRETE_CORE : CONCRETE_OLD,
        ),
      );
    }

    if (light) {
      return;
    }

    if (b.severity === "heavy") {
      // A chunk with a bent bar stub still in it.
      const px = fx + b.sx * 0.2;
      const pz = fz - b.sz * 0.12;

      layOn(
        kit.debris,
        "rock",
        px,
        pz,
        [0.24, 0.13, 0.19],
        [0.1, random() * Math.PI, 0.05],
        pick(CONCRETE_OLD),
      );
      bar(
        kit.debris,
        [
          [px - b.sx * 0.03, 0.085, pz],
          [px + b.sx * 0.14, 0.06, pz + b.sz * 0.04],
          [px + b.sx * 0.2, 0.03, pz + b.sz * 0.13],
        ],
        0.02,
        pick(REBAR_RUST),
      );
    }

    kit.debrisBoxes.push({
      minX: fx - 0.22,
      maxX: fx + 0.22,
      minZ: fz - 0.22,
      maxZ: fz + 0.22,
      top: 0.16,
      exact: true,
    });
  });

  kit.broken.push(def);
}

/**
 * A square concrete column (centre x, z; `half` its half width) from the
 * floor to `top` with the given corners broken away (see breakBox).
 */
export function brokenColumn(
  kit: DamageKit,
  id: string,
  x: number,
  z: number,
  half: number,
  top: number,
  breaks: ColumnBreak[],
  plinth?: Plinth,
): void {
  breakBox(
    kit,
    id,
    id,
    { minX: x - half, maxX: x + half, minZ: z - half, maxZ: z + half },
    top,
    breaks,
    plinth,
  );
}

/** A break in the edge of a wall: which corner is found from where it is. */
export type EdgeBreak = Omit<ColumnBreak, "sx" | "sz">;

/**
 * Breaks the vertical edge of a wall at (x, z) (the end of a wall at an
 * opening, say): the wall solid with an edge there is found, drawn broken
 * instead of as a box, and left as it was to a body or a shot. Throws when
 * no visible wall has that edge over the breaks' heights.
 */
export function brokenEdgeAt(
  kit: DamageKit,
  x: number,
  z: number,
  breaks: EdgeBreak[],
): void {
  const lo = Math.min(...breaks.map((b) => b.y0)) - 0.35;
  const hi = Math.max(...breaks.map((b) => b.y1)) + 0.35;
  const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-3;
  const wall = kit.walls.find(
    (s) =>
      s.role === "wall" &&
      !s.hidden &&
      !s.weak &&
      (near(s.minX, x) || near(s.maxX, x)) &&
      (near(s.minZ, z) || near(s.maxZ, z)) &&
      // (A piece left beside a broken-in patch stops a body from 0.4 m; the
      // wall's foot under it is a piece of its own, still drawn.)
      (s.bottom ?? 0) <= lo &&
      s.height >= hi,
  );

  if (!wall) {
    throw new Error(`No wall has an edge at ${x}, ${z}`);
  }

  const sx = near(wall.maxX, x) ? 1 : -1;
  const sz = near(wall.maxZ, z) ? 1 : -1;

  wall.hidden = true;
  breakBox(
    kit,
    wall.id,
    wall.id.split("#")[0],
    wall,
    wall.height,
    breaks.map((b) => ({ ...b, sx, sz })),
    undefined,
    false,
    wall.bottom ?? 0,
  );
}

// ------------------------------------------------------------------ walls

/** A section broken in on a wall face. */
export interface WallBreak {
  face: Face;
  /** The face's coordinate (x for W/E, z for N/S). */
  plane: number;
  /** The break's centre along the face (z for W/E, x for N/S) and height. */
  u: number;
  y: number;
  /** The size of the patch it is drawn in (the crater is irregular inside it). */
  w: number;
  h: number;
  /** How deep it goes at most (m). */
  depth: number;
  /** A shallow spall: the skin and a little of the core, no steel. */
  shallow?: boolean;
}

/**
 * Breaks the face of the wall whose face is at `plane` in: the wall solid is
 * cut round the patch and a thinner back left behind it (the collision), and
 * the patch is drawn by BrokenConcrete as an irregular crater in the wall's
 * own face. The wall's bars run through it at their cover, bared and bent
 * only where the crater is deeper than that; fragments lodge in the crater;
 * rubble lies at the foot. Returns false (and changes nothing) when no wall
 * solid holds the whole patch.
 */
export function brokenWall(kit: DamageKit, b: WallBreak): boolean {
  const { random } = kit;
  const pick = pickOf(random);
  const { face, plane, u, y, w, h, depth } = b;
  const alongZ = face === "W" || face === "E";
  const frontIsMax = face === "W" || face === "N";
  const sign = frontIsMax ? 1 : -1;
  const hu0 = u - w / 2;
  const hu1 = u + w / 2;
  const hy0 = y - h / 2;
  const hy1 = y + h / 2;
  const index = kit.walls.findIndex((s) => {
    if (s.hidden || s.weak || s.role !== "wall") {
      return false;
    }

    const front = alongZ
      ? frontIsMax
        ? s.maxX
        : s.minX
      : frontIsMax
        ? s.maxZ
        : s.minZ;
    const [lo, hi] = alongZ ? [s.minZ, s.maxZ] : [s.minX, s.maxX];

    return (
      Math.abs(front - plane) < 0.02 &&
      lo <= hu0 + 1e-6 &&
      hi >= hu1 - 1e-6 &&
      (s.bottom ?? 0) <= hy0 + 1e-6 &&
      s.height >= hy1 - 1e-6
    );
  });

  if (index < 0) {
    return false;
  }

  const wall = kit.walls[index];
  const [a0, a1] = alongZ ? [wall.minZ, wall.maxZ] : [wall.minX, wall.maxX];
  const [t0, t1] = alongZ ? [wall.minX, wall.maxX] : [wall.minZ, wall.maxZ];
  const thick = t1 - t0;
  const bottom = wall.bottom ?? 0;
  const top = wall.height;
  const d = Math.min(depth, thick - 0.07);
  // Across the wall: from its back to `k` metres short of its face.
  const behind = (k: number): [number, number] =>
    frontIsMax ? [t0, t1 - k] : [t0 + k, t1];
  let n = 0;
  // A new piece's id: the wall's, numbered past every id already in use (a
  // second break in the same wall must not reuse the first one's). After a
  // "#", so the pieces keep the wall's look (see paintedVariantFor).
  const base = wall.id.split("#")[0];
  const used = new Set(kit.walls.map((s) => s.id));
  const freshId = (): string => {
    let id: string;

    do {
      id = `${base}#brk${++n}`;
    } while (used.has(id));

    used.add(id);

    return id;
  };
  const piece = (
    along: [number, number],
    across: [number, number],
    ys: [number, number],
    keepId = false,
    /** Drawn from the wall's own foot (only for pieces beside or under the hole). */
    fromFoot = false,
  ): void => {
    if (
      along[1] - along[0] < 0.005 ||
      across[1] - across[0] < 0.005 ||
      ys[1] - ys[0] < 0.005
    ) {
      return;
    }

    kit.walls.push({
      kind: "box",
      id: keepId ? wall.id : freshId(),
      role: "wall",
      minX: alongZ ? across[0] : along[0],
      maxX: alongZ ? across[1] : along[1],
      minZ: alongZ ? along[0] : across[0],
      maxZ: alongZ ? along[1] : across[1],
      // A piece over or behind the hole is drawn from its own underside (from
      // the wall's foot it would be drawn down through the hole); one beside
      // or under it from the wall's foot, like the rest of the wall, so to
      // the map it is still a wall standing on the floor.
      base: fromFoot ? wall.base : ys[0],
      bottom: ys[0],
      height: ys[1],
    });
  };

  kit.walls.splice(index, 1);

  // Round the patch, whole; behind it, the back. (The solids keep the patch
  // a plain box, so its collision stays simple; the crater is drawn in it.)
  const full: [number, number] = [t0, t1];
  // The wall below the patch keeps the wall's id and its whole length, so
  // the wall still meets its neighbours end to end at the floor. (Kept low,
  // under 0.4 m, so a second break in the same wall still finds one piece
  // that holds it; measured from the floor, not from this piece: a piece
  // left by an earlier break already starts at 0.4 m.)
  const low = Math.max(
    bottom,
    Math.min(hy0, (wall.base ?? 0) > 0.39 ? bottom : 0.4),
  );

  piece([a0, a1], full, [bottom, low], true, true);
  piece([a0, hu0], full, [low, top], false, true);
  piece([hu1, a1], full, [low, top], false, true);
  piece([hu0, hu1], full, [low, hy0], false, true);
  piece([hu0, hu1], full, [hy1, top]);
  piece([hu0, hu1], behind(d), [hy0, hy1]);

  const def: BrokenWallDefinition = {
    kind: "wall",
    id: `${base}#crater${kit.broken.length}`,
    materialId: base,
    face,
    plane,
    u0: hu0,
    u1: hu1,
    y0: hy0,
    y1: hy1,
    depth: d,
    seed: Math.floor(random() * 1e6),
    rust: [],
  };
  /** A point `off` metres out from the face (negative: into the wall). */
  const at = (off: number, v: number, du: number): V3 =>
    wallPoint(def, du, v, -off);
  const normal: V3 = alongZ ? [sign, 0, 0] : [0, 0, sign];

  // ---- reinforcement: a few bars at uneven spacing, not a grid. Verticals
  // at 6 cm cover, horizontals over them at 4.5 cm, each run well past the
  // crater (drawn only where it is bared). Some snapped, one hanging out of
  // the upper edge, some bowed out, some left in line in the concrete.
  if (!b.shallow) {
    const vc = 0.05 + random() * 0.012;
    const hc = 0.036;
    const open = (p: V3): number => {
      const du = alongZ ? p[2] : p[0];
      const into = alongZ ? sign * (plane - p[0]) : sign * (plane - p[2]);

      return wallDepth(def, du, p[1]) - into;
    };
    const outward = (): V3 => normal;
    const lay = (plan: BarPlan): void => {
      def.rust.push(...rustOf(layBar(kit, plan, open, outward)));
    };
    const vFates: Array<Partial<BarPlan>> = (
      [
        { fate: "hangFrom", amount: 0.12 + random() * 0.08, twist: 0.02 },
        { fate: "embedded", amount: 0 },
        {
          fate: "snap",
          amount: 0.05 + random() * 0.05,
          amount2: 0.09 + random() * 0.06,
          twist: 0.015,
        },
      ] as Array<Partial<BarPlan>>
    ).sort(() => random() - 0.5);
    const count = w > 0.75 ? 3 : 2;
    let du = hu0 + w * (0.18 + random() * 0.12);

    for (let k = 0; k < count; k++) {
      lay({
        from: at(-vc, hy0 - 0.3, du),
        to: at(-vc, hy1 + 0.3, du),
        fate: "embedded",
        amount: 0,
        thick: 0.02,
        color: pick(REBAR_RUST),
        ...vFates[k],
      });
      du += w * (0.22 + random() * 0.2);

      if (du > hu1 - 0.08) break;
    }

    const hFates: Array<Partial<BarPlan>> = (
      [
        {
          fate: "snap",
          amount: 0.07 + random() * 0.05,
          amount2: 0.03 + random() * 0.05,
          twist: 0.015,
        },
        { fate: "bow", amount: 0.03 + random() * 0.03, twist: 0.01 },
      ] as Array<Partial<BarPlan>>
    ).sort(() => random() - 0.5);
    let hv = hy0 + h * (0.3 + random() * 0.15);

    for (const fate of hFates) {
      lay({
        from: at(-hc, hv, hu0 - 0.3),
        to: at(-hc, hv, hu1 + 0.3),
        fate: "embedded",
        amount: 0,
        thick: 0.018,
        color: pick(REBAR_RUST),
        ...fate,
      });
      hv += h * (0.22 + random() * 0.18);

      if (hv > hy1 - 0.1) break;
    }
  }

  // ---- fragments lodged in the crater: on its lower slopes mostly, each
  // half sunk in the broken face it rests on.
  {
    const lodged = b.shallow ? 3 : 6 + Math.floor(random() * 4);

    for (let k = 0, tries = 0; k < lodged && tries < 60; tries++) {
      const pu = u + (random() - 0.5) * w * 0.8;
      const pv = y + (random() - (k < lodged * 0.6 ? 0.85 : 0.5)) * h * 0.7;
      const depthHere = wallDepth(def, pu, pv);

      if (depthHere < 0.02) continue;

      const size = 0.02 + random() * random() * (b.shallow ? 0.03 : 0.08);

      put(
        kit.dress,
        "rock",
        ...at(-(depthHere - size * 0.22), pv, pu),
        [size * (1 + random() * 0.7), size * (0.5 + random() * 0.4), size],
        turnAny(random, 0.9),
        pick(random() < 0.65 ? CONCRETE_CORE : CONCRETE_OLD),
      );
      k++;
    }
  }

  // ---- what fell: rubble at the wall's foot under the crater, more and
  // bigger under a deep break.
  const wallFoot = wall.base ?? 0;
  const under = wallBottom(def);
  const fallen = b.shallow ? 3 : 7 + Math.floor(random() * 4);

  for (let k = 0; k < fallen; k++) {
    const big = k === 0 && !b.shallow;
    const size = big
      ? 0.14 + random() * 0.1
      : 0.025 + random() * random() * (b.shallow ? 0.06 : 0.13);
    // Further out the higher it fell from.
    const [px, , pz] = at(
      0.08 + random() * (0.3 + under * 0.25),
      0,
      u + (random() - 0.5) * (w + 0.4),
    );

    settle(
      kit.debris,
      random,
      random() < 0.3 && !big ? "slab" : "rock",
      px,
      pz,
      [
        size * (1 + random() * 0.6),
        size * (0.45 + random() * 0.4),
        size * (0.7 + random() * 0.4),
      ],
      pick(big ? CONCRETE_OLD : random() < 0.5 ? CONCRETE_CORE : CONCRETE_OLD),
      wallFoot,
    );
  }

  kit.broken.push(def);

  return true;
}
