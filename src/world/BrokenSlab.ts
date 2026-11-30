import * as THREE from "three";

import {
  MeshParts,
  fractureColor,
  fracturedCoreMaterial,
  noise2,
} from "./BrokenConcrete";

/**
 * A floor slab whose edge has broken away: drawn as one mesh, its top and its
 * underside eaten into unevenly near the broken edge until they meet, so the
 * edge is a real fracture with depth: large sections gone where the concrete
 * broke away in a piece, small chips round them, the underside broken back
 * further than the top in places and the top in others, and an outline that
 * wanders in and out instead of following the slab's straight cut line. Away
 * from the edge it is the plain slab, in its floor's own material; the broken
 * faces are in the fractured core.
 *
 * The shape is a pure function of the definition, so the reinforcement laid
 * in it (and anything resting on it) knows exactly where the concrete is.
 * Its collision is the slab's own boxes, left as they were.
 *
 * World coordinates: x east, z south, y up.
 */

export interface BrokenSlabDefinition {
  id: string;
  /** Whose floor material it is drawn in. */
  materialId: string;
  /** The slab's top and how thick it is (m). */
  top: number;
  thick: number;
  /** The parts of the slab (rectangles in plan, their union is the slab). */
  rects: Array<{ minX: number; maxX: number; minZ: number; maxZ: number }>;
  /** The broken edges, as segments in plan (x0, z0, x1, z1). */
  open: Array<[number, number, number, number]>;
  /**
   * Places the slab is held whole (a railing post, a girder bolted under it):
   * within `r` of (x, z) the top (`top`) and/or the underside (`bottom`) are
   * not broken.
   */
  pins: Array<{
    x: number;
    z: number;
    r: number;
    top: boolean;
    bottom: boolean;
  }>;
  seed: number;
  /** Exposed bars (start, end): the broken faces are rust-stained under them. */
  rust: Array<[number, number, number, number, number, number]>;
}

/** The grid the slab is drawn on (m): every rectangle's edges must fall on it. */
export const SLAB_CELL = 0.05;

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/** Distance from (x, z) to the segment. */
function toSegment(
  x: number,
  z: number,
  [x0, z0, x1, z1]: [number, number, number, number],
): number {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const len = dx * dx + dz * dz;
  const t = len > 0 ? clamp01(((x - x0) * dx + (z - z0) * dz) / len) : 0;

  return Math.hypot(x - (x0 + dx * t), z - (z0 + dz * t));
}

/** Whether (x, z) is on the slab (its rectangles, edges included). */
export function onSlab(
  def: BrokenSlabDefinition,
  x: number,
  z: number,
): boolean {
  return def.rects.some(
    (r) =>
      x >= r.minX - 1e-6 &&
      x <= r.maxX + 1e-6 &&
      z >= r.minZ - 1e-6 &&
      z <= r.maxZ + 1e-6,
  );
}

/**
 * How much the slab has lost at (x, z), from the top and from the underside
 * (m). Where the two add up to its thickness or more, nothing is left.
 */
export function slabLoss(
  def: BrokenSlabDefinition,
  x: number,
  z: number,
): { top: number; bottom: number } {
  let d = Infinity;

  for (const s of def.open) d = Math.min(d, toSegment(x, z, s));

  if (d > 0.7) return { top: 0, bottom: 0 };

  const seed = def.seed;
  // How far in it has broken here: broad sections where a big piece came
  // away (up to half a metre under the slab), narrow chipped stretches
  // between them; the distance itself roughened so the line is not a curve.
  const broad = noise2(x * 1.1 + 3, z * 1.1 + 7, seed);
  const reach = 0.12 + 0.4 * Math.pow(broad, 1.6);
  const rough =
    1 +
    (noise2(x * 7 + 1, z * 7 + 2, seed + 1) - 0.5) * 0.5 +
    (noise2(x * 17 + 4, z * 17 + 9, seed + 2) - 0.5) * 0.3;
  const reachTop = Math.min(
    reach,
    0.08 + 0.16 * noise2(x * 2.3, z * 2.3, seed + 3),
  );
  const near = (w: number): number => clamp01(1 - (d * rough) / w);
  // Which side lost more here: the top or the underside.
  const lean = noise2(x * 1.7 + 5, z * 1.7 + 5, seed + 4);
  // Ledges: the broken face stands at a few depths, not one smooth slope.
  const ledge = 0.88 + 0.24 * noise2(x * 5 + 8, z * 5 + 3, seed + 5);
  let top =
    def.thick * Math.pow(near(reachTop), 1.4) * (0.35 + 0.6 * lean) * ledge;
  let bottom =
    def.thick * Math.pow(near(reach), 1.1) * (0.45 + 0.6 * (1 - lean)) * ledge;

  for (const p of def.pins) {
    const k = clamp01((Math.hypot(x - p.x, z - p.z) - p.r) / 0.15);

    if (p.top) top *= k;
    if (p.bottom) bottom *= k;
  }

  return { top, bottom };
}

/**
 * The slab's top and underside at (x, z): equal where nothing is left there
 * (they meet midway in what remains). null off the slab.
 */
export function slabAt(
  def: BrokenSlabDefinition,
  x: number,
  z: number,
): { top: number; bottom: number } | null {
  if (!onSlab(def, x, z)) return null;

  const loss = slabLoss(def, x, z);
  const top = def.top - loss.top;
  const bottom = def.top - def.thick + loss.bottom;

  if (bottom >= top) {
    const mid = (top + bottom) / 2;

    return { top: mid, bottom: mid };
  }

  return { top, bottom };
}

/** Whether a point is inside what is left of the slab. */
export function inSlab(
  def: BrokenSlabDefinition,
  x: number,
  y: number,
  z: number,
): boolean {
  const s = slabAt(def, x, z);

  return !!s && y > s.bottom && y < s.top;
}

// ------------------------------------------------------------------ mesh

function slabParts(def: BrokenSlabDefinition): MeshParts {
  const parts = new MeshParts();
  const C = SLAB_CELL;
  const minX = Math.min(...def.rects.map((r) => r.minX));
  const maxX = Math.max(...def.rects.map((r) => r.maxX));
  const minZ = Math.min(...def.rects.map((r) => r.minZ));
  const maxZ = Math.max(...def.rects.map((r) => r.maxZ));
  const nx = Math.round((maxX - minX) / C);
  const nz = Math.round((maxZ - minZ) / C);
  // The corners' top and underside, once each.
  const tops = new Float32Array((nx + 1) * (nz + 1));
  const bots = new Float32Array((nx + 1) * (nz + 1));
  const lossTop = new Float32Array((nx + 1) * (nz + 1));
  const lossBot = new Float32Array((nx + 1) * (nz + 1));
  /** What is left there (negative: broken through, by how much). */
  const left = new Float32Array((nx + 1) * (nz + 1));
  const at = (i: number, k: number): number => k * (nx + 1) + i;

  for (let k = 0; k <= nz; k++) {
    for (let i = 0; i <= nx; i++) {
      const x = minX + i * C;
      const z = minZ + k * C;
      const loss = slabLoss(def, x, z);
      const s = {
        top: def.top - loss.top,
        bottom: def.top - def.thick + loss.bottom,
      };

      if (s.bottom >= s.top) {
        const mid = (s.top + s.bottom) / 2;

        s.top = mid;
        s.bottom = mid;
      }

      left[at(i, k)] = def.thick - loss.top - loss.bottom;
      tops[at(i, k)] = s.top;
      bots[at(i, k)] = s.bottom;
      lossTop[at(i, k)] = loss.top;
      lossBot[at(i, k)] = loss.bottom;
    }
  }

  const color = fractureColor(def.seed, def.rust, (p) =>
    Math.max(0, Math.min(def.top - p.y, p.y - (def.top - def.thick))),
  );
  // A corner where the slab is broken through but a neighbour still has
  // concrete is slid along the grid toward it, to where what is left comes to
  // nothing: the outline then follows the real break, not the grid's steps.
  const shiftX = new Float32Array((nx + 1) * (nz + 1));
  const shiftZ = new Float32Array((nx + 1) * (nz + 1));

  for (let k = 0; k <= nz; k++) {
    for (let i = 0; i <= nx; i++) {
      const here = left[at(i, k)];

      if (here > 0) continue;

      let sx = 0;
      let sz = 0;
      let n = 0;

      for (const [di, dk] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const a = i + di;
        const b = k + dk;

        if (a < 0 || b < 0 || a > nx || b > nz) continue;

        const there = left[at(a, b)];

        if (there <= 0) continue;

        // Where it crosses nothing, as a share of the step (kept just short
        // of the neighbour so no cell turns inside out).
        const f = Math.min(0.9, here / (here - there));

        sx += di * f * C;
        sz += dk * f * C;
        n++;
      }

      if (n > 0) {
        shiftX[at(i, k)] = sx / n;
        shiftZ[at(i, k)] = sz / n;
      }
    }
  }

  const v = (i: number, k: number, y: number): THREE.Vector3 => {
    const inGrid = i >= 0 && k >= 0 && i <= nx && k <= nz;

    return new THREE.Vector3(
      minX + i * C + (inGrid ? shiftX[at(i, k)] : 0),
      y,
      minZ + k * C + (inGrid ? shiftZ[at(i, k)] : 0),
    );
  };
  const whole = (i: number, k: number): boolean =>
    lossTop[at(i, k)] < 0.003 && lossBot[at(i, k)] < 0.003;
  const gone = (i: number, k: number): boolean =>
    tops[at(i, k)] - bots[at(i, k)] < 1e-4;
  const inside = (i: number, k: number): boolean =>
    onSlab(def, minX + (i + 0.5) * C, minZ + (k + 0.5) * C);

  for (let k = 0; k < nz; k++) {
    // Runs of whole cells along x are drawn as one quad each (top and
    // underside), the broken cells one by one.
    let run = -1;
    const flush = (end: number): void => {
      if (run < 0) return;

      const yT = def.top;
      const yB = def.top - def.thick;

      // Top, facing up; underside, facing down.
      parts.quad(
        "outer",
        v(run, k + 1, yT),
        v(end, k + 1, yT),
        v(run, k, yT),
        v(end, k, yT),
      );
      parts.quad(
        "outer",
        v(run, k, yB),
        v(end, k, yB),
        v(run, k + 1, yB),
        v(end, k + 1, yB),
      );
      run = -1;
    };

    for (let i = 0; i < nx; i++) {
      if (!inside(i, k)) {
        flush(i);
        continue;
      }

      const corners: Array<[number, number]> = [
        [i, k],
        [i + 1, k],
        [i, k + 1],
        [i + 1, k + 1],
      ];

      if (corners.every(([a, b]) => whole(a, b))) {
        if (run < 0) run = i;
        continue;
      }

      flush(i);

      if (corners.every(([a, b]) => gone(a, b))) continue;

      // The broken cell: its top and its underside, each split into two
      // triangles; whole triangles in the floor's material, broken ones in
      // the core.
      const T = (a: number, b: number): THREE.Vector3 =>
        v(a, b, tops[at(a, b)]);
      const B = (a: number, b: number): THREE.Vector3 =>
        v(a, b, bots[at(a, b)]);
      const flatTop = (list: Array<[number, number]>): boolean =>
        list.every(([a, b]) => lossTop[at(a, b)] < 0.003);
      const flatBot = (list: Array<[number, number]>): boolean =>
        list.every(([a, b]) => lossBot[at(a, b)] < 0.003);
      const triTop = (
        p: [number, number],
        q: [number, number],
        r: [number, number],
      ): void =>
        parts.tri(
          flatTop([p, q, r]) ? "outer" : "broken",
          T(...p),
          T(...q),
          T(...r),
          color,
        );
      const triBot = (
        p: [number, number],
        q: [number, number],
        r: [number, number],
      ): void =>
        parts.tri(
          flatBot([p, q, r]) ? "outer" : "broken",
          B(...p),
          B(...q),
          B(...r),
          color,
        );

      // (z grows south: (i, k+1) -> (i+1, k+1) -> (i, k) winds up.)
      triTop([i, k + 1], [i + 1, k + 1], [i + 1, k]);
      triTop([i, k + 1], [i + 1, k], [i, k]);
      triBot([i, k], [i + 1, k], [i + 1, k + 1]);
      triBot([i, k], [i + 1, k + 1], [i, k + 1]);
    }

    flush(nx);
  }

  // Where the slab ends with thickness left (its unbroken sides, against the
  // walls and the floor beyond it), a side face closes it.
  const side = (
    a: [number, number],
    b: [number, number],
    outX: number,
    outZ: number,
  ): void => {
    const p = v(a[0], a[1], bots[at(...a)]);
    const q = v(b[0], b[1], bots[at(...b)]);
    const r = v(a[0], a[1], tops[at(...a)]);
    const s = v(b[0], b[1], tops[at(...b)]);
    const n = new THREE.Vector3()
      .subVectors(q, p)
      .cross(new THREE.Vector3().subVectors(r, p));
    const list =
      lossTop[at(...a)] +
        lossBot[at(...a)] +
        lossTop[at(...b)] +
        lossBot[at(...b)] <
      0.01
        ? "outer"
        : "broken";

    if (n.x * outX + n.z * outZ >= 0) {
      parts.quad(list, p, q, r, s, color);
    } else {
      parts.quad(list, q, p, s, r, color);
    }
  };

  for (let k = 0; k < nz; k++) {
    for (let i = 0; i < nx; i++) {
      if (!inside(i, k)) continue;

      if (i === 0 || !inside(i - 1, k)) side([i, k], [i, k + 1], -1, 0);
      if (i === nx - 1 || !inside(i + 1, k))
        side([i + 1, k], [i + 1, k + 1], 1, 0);
      if (k === 0 || !inside(i, k - 1)) side([i, k], [i + 1, k], 0, -1);
      if (k === nz - 1 || !inside(i, k + 1))
        side([i, k + 1], [i + 1, k + 1], 0, 1);
    }
  }

  return parts;
}

/** Every broken slab, each one mesh: the floor's material, and the core. */
export function createBrokenSlabs(
  defs: readonly BrokenSlabDefinition[],
  floorMaterialFor: (id: string) => THREE.Material,
): THREE.Group {
  const group = new THREE.Group();

  group.name = "BrokenSlabs";

  for (const def of defs) {
    const mesh = new THREE.Mesh(slabParts(def).geometry(), [
      floorMaterialFor(def.materialId),
      fracturedCoreMaterial(),
    ]);

    mesh.name = def.id;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  return group;
}
