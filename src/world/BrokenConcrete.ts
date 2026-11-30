import * as THREE from "three";

/**
 * Concrete that has really broken: a column whose corner has come away (its
 * cross-section bitten into, so its silhouette changes, the bite deepest in
 * the middle of the break and closing up unevenly above and below it, in
 * ledges of different depths), and a wall whose face has burst in (an
 * irregular, asymmetric crater: the outer skin flaked off round it, the core
 * broken deeper inside, in layers). Each is one mesh, its outer faces in the
 * wall's own world-mapped material (so it meets the rest of the structure
 * with no seam) and its broken faces in a pale fractured core with aggregate.
 *
 * The shapes are pure functions of their definitions, so the reinforcement
 * placed in them (ConcreteDamage) knows exactly where the concrete has gone.
 *
 * World coordinates: x east, z south, y up.
 */

export type Face = "W" | "E" | "N" | "S";

/** One corner of a column broken away. */
export interface CornerBreak {
  /** The corner: x sign, z sign. */
  sx: 1 | -1;
  sz: 1 | -1;
  /** The break's rough bottom and top (it runs a little past them unevenly). */
  y0: number;
  y1: number;
  /** The deepest reach into each face from the corner (m). */
  depth: number;
  /** Which face is bitten deeper: < 1 the x face (along z) less, > 1 more. */
  skew: number;
  seed: number;
}

export interface BrokenColumnDefinition {
  kind: "column";
  id: string;
  /** Whose material it is drawn in (an intact column's id). */
  materialId: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Its foot and top (a column stands on the floor; a wall's end may not). */
  bottom: number;
  top: number;
  breaks: CornerBreak[];
  /** Exposed bars (start, end): the broken face is rust-stained under them. */
  rust: Array<[number, number, number, number, number, number]>;
}

export interface BrokenWallDefinition {
  kind: "wall";
  id: string;
  materialId: string;
  face: Face;
  /** The face's coordinate (x for W/E, z for N/S). */
  plane: number;
  /** The patch: along the face (z for W/E, x for N/S) and up it. */
  u0: number;
  u1: number;
  y0: number;
  y1: number;
  /** The deepest the crater goes (m). */
  depth: number;
  seed: number;
  rust: Array<[number, number, number, number, number, number]>;
}

export type BrokenConcreteDefinition =
  | BrokenColumnDefinition
  | BrokenWallDefinition;

// ------------------------------------------------------------------ noise

function hash(a: number, b = 0, c = 0): number {
  let h = Math.imul((a | 0) ^ 0x9e3779b9, 0x85ebca6b);

  h ^= Math.imul((b | 0) + 0x7f4a7c15, 0xc2b2ae35);
  h ^= Math.imul((c | 0) + 0x165667b1, 0x27d4eb2f);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;

  return (h >>> 0) / 4294967296;
}

const fade = (t: number): number => t * t * (3 - 2 * t);

/** Smooth value noise, 0..1, along one axis. */
export function noise1(x: number, seed: number): number {
  const i = Math.floor(x);
  const f = fade(x - i);

  return hash(i, seed) * (1 - f) + hash(i + 1, seed) * f;
}

/** Smooth value noise, 0..1, on a plane. */
export function noise2(x: number, y: number, seed: number): number {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const fx = fade(x - i);
  const fy = fade(y - j);
  const a = hash(i, j, seed) * (1 - fx) + hash(i + 1, j, seed) * fx;
  const b = hash(i, j + 1, seed) * (1 - fx) + hash(i + 1, j + 1, seed) * fx;

  return a * (1 - fy) + b * fy;
}

/**
 * A value held for a stretch, then another: a few ledges, not a slope (the
 * change between them is quick but not a sheer step).
 */
function steps(x: number, seed: number): number {
  const s = x + hash(seed, 7) * 3;
  const i = Math.floor(s);
  const f = Math.min(1, Math.max(0, (s - i - 0.8) / 0.2));

  return hash(i, seed, 11) * (1 - fade(f)) + hash(i + 1, seed, 11) * fade(f);
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

// --------------------------------------------------------------- columns

/** Points along each broken corner's fracture, from one face to the other. */
const CHAIN = 9;

/** How far a corner break reaches into one face (0: along x, the z face; 1: along z, the x face) at height y. */
function reach(b: CornerBreak, face: 0 | 1, y: number): number {
  const s = b.seed + face * 101;
  const lo = b.y0 + (hash(s, 1) - 0.5) * 0.3;
  const hi = b.y1 + (hash(s, 2) - 0.5) * 0.3;
  const t = (y - lo) / (hi - lo);

  if (t <= 0 || t >= 1) {
    return 0;
  }

  // A ragged wedge on each face: widest at a height of its own (not the
  // middle, and not the same on the two faces), narrowing unevenly above
  // and below, so the outline on the face is a broken diagonal, never a
  // straight edge.
  const peak = 0.3 + 0.4 * hash(s, 3);
  const wedge = t < peak ? t / peak : (1 - t) / (1 - peak);
  const shape = Math.pow(wedge, 0.5);
  const jag =
    (noise1(y * 16, s + 5) - 0.5) * 0.32 + (noise1(y * 5, s + 8) - 0.5) * 0.3;
  // Ledges: the broken face stands at a different depth every 15-35 cm.
  const ledge = 0.85 + 0.15 * steps((y - b.y0) / (0.15 + hash(s, 4) * 0.2), s);
  const bias = face === 0 ? 1 / Math.sqrt(b.skew) : Math.sqrt(b.skew);

  return b.depth * bias * Math.max(0, shape + jag * shape) * ledge;
}

/**
 * The fracture across a broken corner at height y, in the corner's frame (u
 * in from the corner along x, v along z), from the z face (u, 0) to the x
 * face (0, v). Every point is on a ray from the corner, so the cut stays one
 * simple bite. `hw`, `hd` are the column's half sizes.
 */
export function cornerChain(
  b: CornerBreak,
  y: number,
  hw: number,
  hd: number,
): Array<[number, number]> {
  const a = reach(b, 0, y);
  const c = reach(b, 1, y);
  const points: Array<[number, number]> = [];
  const scale = Math.max(a, c) / Math.max(b.depth, 0.01);
  // Broken concrete splits along a few planes: across the corner the break
  // is two flat-ish facets meeting at a knee, the knee wandering from side
  // to side and in and out up the break (so the facets twist), roughened.
  const kt = 0.25 + 0.5 * noise1(y * 2.2 + 1, b.seed + 21);
  const kTheta = kt * (Math.PI / 2);
  const kr = (a * (1 - kt) + c * kt) * (1.05 + 0.4 * noise1(y * 3 + 4, b.seed + 9));
  const knee: [number, number] = [kr * Math.cos(kTheta), kr * Math.sin(kTheta)];
  /** Where the ray at angle theta crosses the segment p-q. */
  const cross = (p: [number, number], q: [number, number], theta: number): number => {
    const dx = Math.cos(theta);
    const dy = Math.sin(theta);
    const ex = q[0] - p[0];
    const ey = q[1] - p[1];
    const den = dx * ey - dy * ex;

    return Math.abs(den) < 1e-9 ? Math.hypot(...p) : (p[0] * ey - p[1] * ex) / den;
  };

  for (let k = 0; k < CHAIN; k++) {
    const t = k / (CHAIN - 1);
    const theta = t * (Math.PI / 2);
    let r = a * (1 - t) + c * t;

    if (k > 0 && k < CHAIN - 1) {
      const facet =
        (noise2(t * 3.5, y * 5, b.seed + 13) - 0.5) * 0.22 +
        (noise2(t * 7 + 3, y * 14, b.seed + 17) - 0.5) * 0.12;

      r =
        (t < kt ? cross([a, 0], knee, theta) : cross(knee, [0, c], theta)) +
        facet * b.depth * scale;
    }

    const cos = Math.cos(theta);
    const sin = Math.sin(theta);
    const most = Math.min(
      cos > 1e-6 ? (hw - 0.04) / cos : Infinity,
      sin > 1e-6 ? (hd - 0.04) / sin : Infinity,
    );

    // Eased toward the limit, never pressed flat against it (a flat run
    // would show as a straight edge).
    r = Math.max(r, 0);
    r = most * (1 - Math.exp(-r / most));
    points.push([r * cos, r * sin]);
  }

  return points;
}

/**
 * How far a point is inside a column's broken-away concrete (m, positive: it
 * is in the open; negative: still in the concrete). World coordinates.
 */
export function columnCut(
  def: BrokenColumnDefinition,
  x: number,
  y: number,
  z: number,
): number {
  const hw = (def.maxX - def.minX) / 2;
  const hd = (def.maxZ - def.minZ) / 2;
  const cx = (def.minX + def.maxX) / 2;
  const cz = (def.minZ + def.maxZ) / 2;
  let best = -Infinity;

  for (const b of def.breaks) {
    const u = hw - b.sx * (x - cx);
    const v = hd - b.sz * (z - cz);

    if (u < -0.001 || v < -0.001 || u > hw || v > hd) {
      continue;
    }

    const theta = Math.atan2(Math.max(v, 0), Math.max(u, 0));
    const chain = cornerChain(b, y, hw, hd);
    const f = (theta / (Math.PI / 2)) * (CHAIN - 1);
    const k = Math.min(CHAIN - 2, Math.floor(f));
    const p = chain[k];
    const q = chain[k + 1];
    const t = f - k;
    const edge = Math.hypot(
      p[0] * (1 - t) + q[0] * t,
      p[1] * (1 - t) + q[1] * t,
    );

    best = Math.max(best, edge - Math.hypot(u, v));
  }

  return best;
}

/** The heights a column's mesh is cut at: close together through each break. */
function columnRings(def: BrokenColumnDefinition): number[] {
  const ys = new Set<number>([def.bottom - 0.012, def.top]);

  for (const b of def.breaks) {
    const lo = Math.max(def.bottom + 0.01, b.y0 - 0.32);
    const hi = Math.min(def.top - 0.01, b.y1 + 0.32);

    for (let y = lo; y <= hi + 1e-6; y += 0.03) {
      ys.add(Number(y.toFixed(4)));
    }
  }

  return [...ys].sort((p, q) => p - q);
}

// ----------------------------------------------------------------- walls

/** The crater's frame: centre, half sizes and where it runs. */
function wallFrame(def: BrokenWallDefinition): {
  uc: number;
  yc: number;
  hu: number;
  hy: number;
  /** +1 when the face looks along +x or +z. */
  sign: number;
  alongZ: boolean;
} {
  return {
    uc: (def.u0 + def.u1) / 2,
    yc: (def.y0 + def.y1) / 2,
    hu: (def.u1 - def.u0) / 2,
    hy: (def.y1 - def.y0) / 2,
    sign: def.face === "W" || def.face === "N" ? 1 : -1,
    alongZ: def.face === "W" || def.face === "E",
  };
}

/** Gap kept between the crater and its patch's edge (the wall round it grows into it). */
const RIM = 0.045;

/**
 * The crater's outline at angle phi (from the patch's centre, 0 along +u):
 * how far out the outer skin has flaked off (`outer`), and where the deep
 * break inside it begins (`inner`), both as a fraction of the way to the
 * ellipse that fits the patch.
 */
function outline(
  def: BrokenWallDefinition,
  phi: number,
): { outer: number; inner: number; skin: number } {
  const c = Math.cos(phi);
  const s = Math.sin(phi);
  const seed = def.seed;
  // Broad lobes (asymmetric: the break leans one way), then a ragged edge.
  const lobe = noise2(c * 1.3 + 5, s * 1.3 + 5, seed);
  const ragged = noise2(c * 5.5 + 9, s * 5.5 + 9, seed + 1);
  const outer = Math.min(1, 0.56 + 0.4 * lobe + 0.16 * (ragged - 0.5));
  const core = noise2(c * 2.2 + 3, s * 2.2 + 3, seed + 2);
  const inner =
    outer *
    (0.5 + 0.32 * core + 0.12 * (noise2(c * 7 + 1, s * 7 + 1, seed + 3) - 0.5));
  // How deep the flaked skin is round this side (1-3.5 cm).
  const skin = 0.012 + 0.024 * noise2(c * 3 + 7, s * 3 + 7, seed + 4);

  return { outer, inner, skin };
}

/** The ellipse fitted inside the patch: its radius at angle phi. */
function ellipse(hu: number, hy: number, phi: number): number {
  const a = hu - RIM;
  const b = hy - RIM;
  const c = Math.cos(phi);
  const s = Math.sin(phi);

  return (a * b) / Math.hypot(b * c, a * s);
}

/**
 * The crater's profile along one ray: (fraction of the ellipse's radius,
 * depth) from the outer edge in to the middle. The skin steps down at the
 * edge, a shelf, then the core breaks away steeply in a layer or two and
 * dishes to the deepest point.
 */
function profile(
  def: BrokenWallDefinition,
  phi: number,
): Array<[number, number]> {
  const { outer, inner, skin } = outline(def, phi);
  const d = def.depth - 0.022;
  const s = def.seed + 20;
  const j = (k: number): number =>
    noise2(Math.cos(phi) * 4 + k * 3.1, Math.sin(phi) * 4 + k, s) - 0.5;
  // A second layer: the middle of the wall breaks a little further back than
  // the core's first drop, so the side shows two bands.
  const mid = 0.38 + 0.18 * (j(5) + 0.5);

  return [
    [outer, 0],
    [outer * (0.965 + 0.025 * j(1)), skin * 0.8],
    [inner + (outer - inner) * 0.35, skin * (1 + 0.3 * j(2))],
    [inner * 1.01, skin + d * 0.08],
    [inner * 0.93, d * mid],
    [inner * (0.8 + 0.06 * j(3)), d * (mid + 0.1)],
    [inner * 0.62, d * (0.84 + 0.1 * j(4))],
    // The back: where it broke away behind the steel, a rough, nearly flat
    // face (not a point the facets all run into).
    [inner * 0.38, d * (0.97 + 0.03 * j(6))],
    [inner * 0.16, d],
    [0, d],
  ];
}

/**
 * How deep the crater is (m into the wall) at a place on the face (`u` along
 * it, `y` up). 0 where the face is whole.
 */
export function wallDepth(def: BrokenWallDefinition, u: number, y: number): number {
  const { uc, yc, hu, hy } = wallFrame(def);
  const du = u - uc;
  const dy = y - yc;
  const phi = Math.atan2(dy, du);
  const r = Math.hypot(du, dy) / ellipse(hu, hy, phi);
  const p = profile(def, phi);

  if (r >= p[0][0]) {
    return 0;
  }

  for (let k = 1; k < p.length; k++) {
    if (r >= p[k][0]) {
      const t = (p[k - 1][0] - r) / Math.max(1e-6, p[k - 1][0] - p[k][0]);

      return p[k - 1][1] + (p[k][1] - p[k - 1][1]) * t;
    }
  }

  return p[p.length - 1][1];
}

/** Lowest point of the crater's outline (where stains begin under it). */
export function wallBottom(def: BrokenWallDefinition): number {
  const { yc, hu, hy } = wallFrame(def);
  let low = yc;

  for (let k = 0; k < 64; k++) {
    const phi = (k / 64) * Math.PI * 2;
    const r = ellipse(hu, hy, phi) * outline(def, phi).outer;

    low = Math.min(low, yc + Math.sin(phi) * r);
  }

  return low;
}

/** A point on the wall: `u` along the face, `y` up, `into` m in from the face. */
export function wallPoint(
  def: BrokenWallDefinition,
  u: number,
  y: number,
  into: number,
): [number, number, number] {
  const { sign, alongZ } = wallFrame(def);
  const n = def.plane - sign * into;

  return alongZ ? [n, y, u] : [u, y, n];
}

// ------------------------------------------------------------------ mesh

/** Fresh fractured concrete: the pale core, its tones. */
const CORE = [0x6f7175, 0x787a7d, 0x66686c, 0x7f7f80];
const SKIN = 0x5a5c5f;
const RUST = new THREE.Color(0x6e3a1e);
const DUST = new THREE.Color(0x8a8378);

export class MeshParts {
  readonly outer: number[] = [];
  readonly broken: number[] = [];
  readonly colors: number[] = [];

  tri(
    list: "outer" | "broken",
    a: THREE.Vector3,
    b: THREE.Vector3,
    c: THREE.Vector3,
    color?: (p: THREE.Vector3, n: THREE.Vector3) => THREE.Color,
  ): void {
    const e1 = new THREE.Vector3().subVectors(b, a);
    const e2 = new THREE.Vector3().subVectors(c, a);
    const n = new THREE.Vector3().crossVectors(e1, e2);

    if (n.lengthSq() < 1e-12) {
      return;
    }

    n.normalize();

    for (const p of [a, b, c]) {
      this[list].push(p.x, p.y, p.z);

      if (list === "broken") {
        const col = color!(p, n);

        this.colors.push(col.r, col.g, col.b);
      }
    }
  }

  /** a b on the lower edge, c d over them; facing the way (b - a) x (c - a) points. */
  quad(
    list: "outer" | "broken",
    a: THREE.Vector3,
    b: THREE.Vector3,
    c: THREE.Vector3,
    d: THREE.Vector3,
    color?: (p: THREE.Vector3, n: THREE.Vector3) => THREE.Color,
  ): void {
    this.tri(list, a, b, d, color);
    this.tri(list, a, d, c, color);
  }

  geometry(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    const positions = [...this.outer, ...this.broken];
    // The outer faces have no colours of their own (their material has none).
    const colors = [
      ...new Array<number>(this.outer.length).fill(1),
      ...this.colors,
    ];

    geometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(positions, 3),
    );
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    geometry.addGroup(0, this.outer.length / 3, 0);
    geometry.addGroup(this.outer.length / 3, this.broken.length / 3, 1);
    geometry.computeBoundingSphere();

    return geometry;
  }
}

/** Distance from p to the segment a-b, and whether p is under it. */
function rustNear(
  rust: BrokenColumnDefinition["rust"],
  p: THREE.Vector3,
): number {
  let best = 0;

  for (const [ax, ay, az, bx, by, bz] of rust) {
    const abx = bx - ax;
    const aby = by - ay;
    const abz = bz - az;
    const len = abx * abx + aby * aby + abz * abz;
    const t =
      len > 0
        ? clamp01(((p.x - ax) * abx + (p.y - ay) * aby + (p.z - az) * abz) / len)
        : 0;
    const qx = ax + abx * t;
    const qy = ay + aby * t;
    const qz = az + abz * t;
    const side = Math.hypot(p.x - qx, p.z - qz);
    // Run down from the bar more than up.
    const below = qy - p.y;
    const reachDown = below > 0 ? 0.03 + below * 0.25 : 0.02;
    const near = 1 - clamp01((side - 0.015) / reachDown);
    const fall = below > 0 ? 1 - clamp01(below / 0.35) : 1 - clamp01(-below / 0.03);

    best = Math.max(best, near * fall);
  }

  return best;
}

/** The colour of a point on the broken surface. */
export function fractureColor(
  seed: number,
  rust: BrokenColumnDefinition["rust"],
  depthOf: (p: THREE.Vector3) => number,
): (p: THREE.Vector3, n: THREE.Vector3) => THREE.Color {
  return (p, n) => {
    const pick =
      CORE[Math.floor(noise2(p.x * 7 + p.z * 5, p.y * 6, seed) * CORE.length)];
    const c = new THREE.Color(pick);
    const depth = depthOf(p);

    // Just inside the lip the old skin is dirty; the deeper core is cleaner.
    if (depth < 0.03) {
      c.lerp(new THREE.Color(SKIN), 1 - depth / 0.03);
    }

    c.multiplyScalar(0.86 + 0.28 * noise2(p.x * 23 + p.z * 19, p.y * 21, seed + 3));

    // Dust settled on whatever faces up.
    if (n.y > 0.35) {
      c.lerp(DUST, Math.min(0.5, (n.y - 0.35) * 0.9));
    }

    const r = rustNear(rust, p);

    if (r > 0) {
      c.lerp(RUST, r * 0.75);
    }

    return c;
  };
}

function columnParts(def: BrokenColumnDefinition): MeshParts {
  const parts = new MeshParts();
  const hw = (def.maxX - def.minX) / 2;
  const hd = (def.maxZ - def.minZ) / 2;
  const cx = (def.minX + def.maxX) / 2;
  const cz = (def.minZ + def.maxZ) / 2;
  const rings = columnRings(def);
  // Corners in order round the column (seen from above, x east, z south):
  // each as its signs, with its break if it has one.
  const corners: Array<[1 | -1, 1 | -1]> = [
    [1, 1],
    [-1, 1],
    [-1, -1],
    [1, -1],
  ];
  const breaksAt = corners.map(([sx, sz]) =>
    def.breaks.filter((b) => b.sx === sx && b.sz === sz),
  );
  const ring = (y: number): THREE.Vector3[][] =>
    corners.map(([sx, sz], i) => {
      // Two breaks on one corner: what either has taken is gone (their
      // points lie on the same rays, so the union is the farther point).
      const chain = breaksAt[i].reduce<Array<[number, number]>>(
        (acc, b) =>
          cornerChain(b, y, hw, hd).map((p, k) =>
            Math.hypot(...p) > Math.hypot(...acc[k]) ? p : acc[k],
          ),
        new Array<[number, number]>(CHAIN).fill([0, 0]),
      );
      // Going round: corner (1, 1) is reached along the x face (z falling
      // toward it... ) — order each chain so the ring runs one way: from the
      // face the previous corner's edge comes in on to the next one's.
      const points = chain.map(
        ([u, v]) => new THREE.Vector3(cx + sx * (hw - u), y, cz + sz * (hd - v)),
      );
      // (u, 0) is on the z face, (0, v) on the x face. Round the ring
      // (1,1) -> (-1,1) -> (-1,-1) -> (1,-1) the corners at sx*sz > 0 are
      // entered along the x face, the others along the z face: each chain
      // runs from the face it is entered on to the one it leaves on.
      return sx * sz > 0 ? points.reverse() : points;
    });
  // How deep a point on the broken face is: its distance in from the
  // column's nearest outer face.
  const color = fractureColor(def.breaks[0]?.seed ?? 1, def.rust, (p) =>
    Math.max(
      0,
      Math.min(p.x - def.minX, def.maxX - p.x, p.z - def.minZ, def.maxZ - p.z),
    ),
  );
  let lower = ring(rings[0]).flat();

  for (let j = 1; j < rings.length; j++) {
    const upper = ring(rings[j]).flat();

    for (let i = 0; i < lower.length; i++) {
      const k = (i + 1) % lower.length;
      // Within a corner's chain: broken; from one corner to the next: face.
      const list = i % CHAIN !== CHAIN - 1 ? "broken" : "outer";

      // The ring runs clockwise seen from above (first along the z = max
      // face toward -x): this order faces the quads outward.
      parts.quad(list, lower[k], lower[i], upper[k], upper[i], color);
    }

    lower = upper;
  }

  return parts;
}

function wallParts(def: BrokenWallDefinition): MeshParts {
  const parts = new MeshParts();
  const { uc, yc, hu, hy, sign, alongZ } = wallFrame(def);
  // Rays from the centre: evenly round, plus the patch's four corners, so the
  // face round the crater meets the patch's square edge exactly.
  const angles = new Set<number>();

  for (let k = 0; k < 56; k++) {
    angles.add((k / 56) * Math.PI * 2);
  }

  for (const [a, b] of [
    [hu, hy],
    [-hu, hy],
    [-hu, -hy],
    [hu, -hy],
  ]) {
    angles.add((Math.atan2(b, a) + Math.PI * 2) % (Math.PI * 2));
  }

  const rays = [...angles].sort((p, q) => p - q);
  const at = (u: number, y: number, into: number): THREE.Vector3 =>
    new THREE.Vector3(...wallPoint(def, u, y, into));
  const color = fractureColor(def.seed, def.rust, (p) =>
    alongZ ? sign * (def.plane - p.x) : sign * (def.plane - p.z),
  );
  // Each ray: the profile's points, then out to the patch's edge.
  const columns = rays.map((phi) => {
    const c = Math.cos(phi);
    const s = Math.sin(phi);
    const e = ellipse(hu, hy, phi);
    // Uneven depth, less so on the back (a rough plane, not a star).
    const jitter = (k: number): number =>
      (noise2(c * 9 + k, s * 9 - k, def.seed + 40) - 0.5) *
      (k >= 7 ? 0.006 : 0.014);
    const crater = profile(def, phi).map(([f, depth], k) =>
      at(
        uc + c * e * f,
        yc + s * e * f,
        // (The lip itself stays exactly on the face.)
        k === 0 ? 0 : Math.max(0.002, depth + jitter(k)),
      ),
    );
    const edge = Math.min(
      Math.abs(c) > 1e-6 ? hu / Math.abs(c) : Infinity,
      Math.abs(s) > 1e-6 ? hy / Math.abs(s) : Infinity,
    );

    return { crater, edge: at(uc + c * edge, yc + s * edge, 0) };
  });
  // Facing out of the wall: the winding that makes (b - a) x (c - a) point
  // along the face's normal, worked out from one quad.
  const normal = alongZ
    ? new THREE.Vector3(sign, 0, 0)
    : new THREE.Vector3(0, 0, sign);
  const facing = (
    a: THREE.Vector3,
    b: THREE.Vector3,
    c: THREE.Vector3,
  ): boolean =>
    new THREE.Vector3()
      .subVectors(b, a)
      .cross(new THREE.Vector3().subVectors(c, a))
      .dot(normal) > 0;

  for (let i = 0; i < columns.length; i++) {
    const p = columns[i];
    const q = columns[(i + 1) % columns.length];
    // The whole face, from the crater's lip out to the patch's edge.
    const out = facing(p.crater[0], q.crater[0], p.edge);

    if (out) {
      parts.tri("outer", p.crater[0], q.crater[0], p.edge);
      parts.tri("outer", q.crater[0], q.edge, p.edge);
    } else {
      parts.tri("outer", q.crater[0], p.crater[0], p.edge);
      parts.tri("outer", q.edge, q.crater[0], p.edge);
    }

    // The crater, ring by ring in to the middle (its next ring lies inward,
    // where the face's next point lay outward: the other winding).
    for (let k = 0; k + 1 < p.crater.length; k++) {
      const a = p.crater[k];
      const b = q.crater[k];
      const c = p.crater[k + 1];
      const d = q.crater[k + 1];

      if (out) {
        parts.tri("broken", b, a, c, color);
        parts.tri("broken", b, c, d, color);
      } else {
        parts.tri("broken", a, b, c, color);
        parts.tri("broken", c, b, d, color);
      }
    }
  }

  return parts;
}

// --------------------------------------------------------------- material

let coreMaterial: THREE.MeshStandardMaterial | null = null;

/**
 * The broken core: vertex colours (pale, dusty on ledges, rusty under bars),
 * flat facets, and in world space the aggregate showing in the cement (light
 * and dark stones a centimetre or so across) and small pits. No crack lines.
 */
export function fracturedCoreMaterial(): THREE.MeshStandardMaterial {
  if (coreMaterial) {
    return coreMaterial;
  }

  const material = new THREE.MeshStandardMaterial({
    name: "FracturedConcrete",
    vertexColors: true,
    flatShading: true,
    roughness: 0.95,
    metalness: 0,
  });

  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vFrWorld;")
      .replace(
        "#include <project_vertex>",
        "#include <project_vertex>\nvFrWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
varying vec3 vFrWorld;
float frHash( vec3 p ) {
  p = fract( p * 0.3183099 + 0.1 );
  p *= 17.0;
  return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) );
}
/* Distance to the nearest of a jittered lattice of stones, and its id. */
vec2 frStones( vec3 p ) {
  vec3 i = floor( p );
  vec3 f = fract( p );
  float best = 9.0;
  float id = 0.0;
  for ( int x = -1; x <= 1; x++ )
  for ( int y = -1; y <= 1; y++ )
  for ( int z = -1; z <= 1; z++ ) {
    vec3 g = vec3( float( x ), float( y ), float( z ) );
    vec3 o = vec3( frHash( i + g ), frHash( i + g + 7.1 ), frHash( i + g + 3.3 ) );
    float d = length( g + o - f );
    if ( d < best ) { best = d; id = frHash( i + g + 1.7 ); }
  }
  return vec2( best, id );
}`,
      )
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
{
  float near = 1.0 - smoothstep( 5.0, 14.0, length( vViewPosition ) );
  // Coarse aggregate (3 cm cells, stones of every size, not all showing) and
  // fine grit (6 mm) in the cement between.
  vec2 big = frStones( vFrWorld * 34.0 );
  vec2 grit = frStones( vFrWorld * 160.0 + 4.0 );
  float size = 0.18 + 0.22 * fract( big.y * 13.7 );
  float stone = ( 1.0 - smoothstep( size, size + 0.1, big.x ) ) * step( 0.25, big.y ) * near;
  vec3 tone = big.y < 0.5
    ? vec3( 0.74, 0.72, 0.69 )
    : ( big.y < 0.85 ? vec3( 1.22, 1.19, 1.12 ) : vec3( 1.06, 0.95, 0.82 ) );
  diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * tone, stone * 0.7 );
  float pit = ( 1.0 - smoothstep( 0.12, 0.2, grit.x ) ) * step( 0.82, grit.y ) * near;
  diffuseColor.rgb *= 1.0 - 0.45 * pit;
  diffuseColor.rgb *= 0.9 + 0.2 * smoothstep( 0.2, 0.5, grit.x ) * near;
}`,
      );
  };
  material.customProgramCacheKey = () => "fractured-concrete";

  coreMaterial = material;

  return material;
}

/** Every piece of broken concrete in the layout, each one mesh. */
export function createBrokenConcrete(
  defs: readonly BrokenConcreteDefinition[],
  materialFor: (id: string) => THREE.Material,
): THREE.Group {
  const group = new THREE.Group();

  group.name = "BrokenConcrete";

  for (const def of defs) {
    const parts = def.kind === "column" ? columnParts(def) : wallParts(def);
    const mesh = new THREE.Mesh(parts.geometry(), [
      materialFor(def.materialId),
      fracturedCoreMaterial(),
    ]);

    mesh.name = def.id;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  return group;
}
