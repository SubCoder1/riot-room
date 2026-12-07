import * as THREE from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";

import type { PileElement } from "./ArenaLayout";
import { MASONRY_TILE } from "./materials/MasonryMaterial";

/**
 * The shapes and colours of masonry pieces (`PileElement.finish`): bricks and
 * blocks with worn, rounded arrises, chipped corners and snapped ends, uneven
 * beds of mortar and low drifts of dust. Every shape stays inside its element's
 * box, so what is drawn never reaches past what the collision knows about.
 * Sources are unit sized (the pile build scales them), built in metres first so
 * a bevel is a bevel whatever the piece.
 */

/** A stable pseudo-random number in [0, 1). */
function hash(a: number, b: number, c = 0): number {
  const x = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;

  return x - Math.floor(x);
}

/** Smooth noise over space, 0 to 1. */
function noise(x: number, y: number, z: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const ease = (t: number): number => t * t * (3 - 2 * t);
  const fx = ease(x - ix);
  const fy = ease(y - iy);
  const fz = ease(z - iz);
  const at = (a: number, b: number, c: number): number =>
    hash(ix + a, iy + b, iz + c);
  const mix = THREE.MathUtils.lerp;

  return mix(
    mix(
      mix(at(0, 0, 0), at(1, 0, 0), fx),
      mix(at(0, 1, 0), at(1, 1, 0), fx),
      fy,
    ),
    mix(
      mix(at(0, 0, 1), at(1, 0, 1), fx),
      mix(at(0, 1, 1), at(1, 1, 1), fx),
      fy,
    ),
    fz,
  );
}

interface BlockOptions {
  segments: [number, number, number];
  /** The radius its arrises are worn to. */
  bevel: number;
  /** How uneven its faces are. */
  rough: number;
  /** How far its faces wander from true, over a hand's width. */
  warp?: number;
  /** Bites out of its corners and edges: how many, how wide, how deep. */
  chips: number;
  chipRadius: number;
  chipDepth: number;
  /** Snapped ends along z: 1 the near one, 2 the far one, 3 both. */
  broken?: number;
  /** Only bite the upper front arris (a step's nosing runs along z at +x). */
  nosing?: boolean;
  seed: number;
  /** Metres one repeat of the grain covers. */
  tile: number;
}

/** A block of `size` metres, scaled down to a unit box when it is done. */
function block(
  size: [number, number, number],
  options: BlockOptions,
): THREE.BufferGeometry {
  const { segments, rough, seed, broken = 0 } = options;
  const half = size.map((s) => s / 2);
  const bevel = Math.min(options.bevel, Math.min(...half) * 0.6);
  const geometry = new THREE.BoxGeometry(1, 1, 1, ...segments);
  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  const uv = geometry.getAttribute("uv");
  const marks = new Float32Array(position.count);
  // Grid lines: the box's faces, the foot of each bevel, even between.
  const lines = segments.map((n, axis) =>
    Array.from({ length: n + 1 }, (_, k) => {
      const h = half[axis];

      if (k === 0 || k === n) {
        return k === 0 ? -h : h;
      }

      return n === 2 ? 0 : -(h - bevel) + (2 * (h - bevel) * (k - 1)) / (n - 2);
    }),
  );
  const chips = Array.from({ length: options.chips }, (_, i) => {
    const corner = [0, 1, 2].map((axis) =>
      hash(seed, i, axis) < 0.5 ? -half[axis] : half[axis],
    );

    if (options.nosing) {
      corner[0] = half[0];
      corner[1] = half[1];
      corner[2] = (hash(seed, i, 9) * 2 - 1) * half[2];
    } else if (hash(seed, i, 7) < 0.55) {
      // Along an edge rather than at the corner.
      const axis = hash(seed, i, 8) < 0.7 ? 2 : 0;

      corner[axis] = (hash(seed, i, 9) * 2 - 1) * half[axis];
    }

    return {
      at: corner,
      radius: options.chipRadius * (0.55 + 0.9 * hash(seed, i, 10)),
      depth: options.chipDepth * (0.5 + hash(seed, i, 11)),
    };
  });
  const p = [0, 0, 0];

  for (let i = 0; i < position.count; i++) {
    const face = [normal.getX(i), normal.getY(i), normal.getZ(i)];

    for (let axis = 0; axis < 3; axis++) {
      const k = Math.round(
        (position.getComponent(i, axis) + 0.5) * segments[axis],
      );

      p[axis] = lines[axis][k];
    }

    // (Its grain follows the face it is on, in metres; concrete's is finer.)
    const [u, v] =
      Math.abs(face[0]) > 0.5
        ? [p[2], p[1]]
        : Math.abs(face[1]) > 0.5
          ? [p[0], p[2]]
          : [p[0], p[1]];

    uv.setXY(i, u / options.tile, v / options.tile);

    // Worn arrises: rounded about a box a bevel inside.
    const core = p.map((c, axis) =>
      THREE.MathUtils.clamp(c, -(half[axis] - bevel), half[axis] - bevel),
    );
    const away = p.map((c, axis) => c - core[axis]);
    const length = Math.hypot(...away);
    const out = length > 1e-9 ? away.map((c) => c / length) : face;

    if (length > 1e-9) {
      for (let axis = 0; axis < 3; axis++) {
        p[axis] = core[axis] + out[axis] * bevel;
      }
    }

    // Uneven faces.
    const lump =
      noise(p[0] * 34 + seed, p[1] * 34, p[2] * 34) * 0.7 +
      noise(p[0] * 90, p[1] * 90 + seed, p[2] * 90) * 0.3;

    const warp =
      (options.warp ?? 0) *
      noise(p[0] * 13, p[1] * 13 + seed * 0.7, p[2] * 13 + seed);

    for (let axis = 0; axis < 3; axis++) {
      p[axis] -= out[axis] * (rough * lump + warp);
    }

    // Bites out of the edges.
    for (const chip of chips) {
      const near = Math.hypot(...p.map((c, axis) => c - chip.at[axis]));

      if (near < chip.radius) {
        const deep = 1 - near / chip.radius;
        const jag =
          0.6 + 0.8 * noise(p[0] * 120, p[1] * 120, p[2] * 120 + seed);

        for (let axis = 0; axis < 3; axis++) {
          if (Math.abs(Math.abs(chip.at[axis]) - half[axis]) < 1e-6) {
            // (Never more than most of the way into a thin piece.)
            p[axis] -=
              Math.sign(chip.at[axis]) *
              Math.min(chip.depth * deep * jag, half[axis] * 0.6);
          }
        }

        marks[i] = Math.max(marks[i], Math.min(deep * 1.8, 1));
      }
    }

    // Snapped ends: ragged, and cut on a slant.
    for (const [bit, sign] of [
      [1, -1],
      [2, 1],
    ]) {
      if (broken & bit && p[2] * sign > half[2] - bevel * 1.6) {
        const jag =
          noise(p[0] * 48 + seed, p[1] * 48, sign * 3.1) * 0.026 +
          noise(p[0] * 130, p[1] * 130 + seed, sign) * 0.008;
        const slant =
          (p[1] / size[1] + 0.5) * hash(seed, sign, 4) * 0.022 +
          (p[0] / size[0] + 0.5) * hash(seed, sign, 5) * 0.016;

        p[2] -= sign * (jag + slant);
        marks[i] = 1;
      }
    }

    position.setXYZ(i, p[0], p[1], p[2]);
  }

  smoothNormals(geometry);
  geometry.setAttribute("aMark", new THREE.BufferAttribute(marks, 1));
  geometry.clearGroups();
  geometry.scale(1 / size[0], 1 / size[1], 1 / size[2]);

  return geometry;
}

/**
 * Normals shared across a box's faces where they turn gently (the worn
 * arrises), kept apart where they turn sharply (a snapped end, a deep bite).
 */
function smoothNormals(geometry: THREE.BufferGeometry): void {
  geometry.computeVertexNormals();

  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  const own = Float32Array.from(normal.array);
  const together = new Map<string, number[]>();

  for (let i = 0; i < position.count; i++) {
    const key = `${position.getX(i).toFixed(4)},${position.getY(i).toFixed(4)},${position.getZ(i).toFixed(4)}`;
    const list = together.get(key);

    if (list) {
      list.push(i);
    } else {
      together.set(key, [i]);
    }
  }

  const sum = new THREE.Vector3();
  const mine = new THREE.Vector3();
  const theirs = new THREE.Vector3();

  for (const list of together.values()) {
    if (list.length < 2) {
      continue;
    }

    for (const i of list) {
      mine.fromArray(own, i * 3);
      sum.set(0, 0, 0);

      for (const j of list) {
        if (theirs.fromArray(own, j * 3).dot(mine) > 0.3) {
          sum.add(theirs);
        }
      }

      sum.normalize();
      normal.setXYZ(i, sum.x, sum.y, sum.z);
    }
  }
}

/** A low, ragged drift of grit lying on a floor, as a unit box. */
function drift(element: PileElement, seed: number): THREE.BufferGeometry {
  const around = 18;
  const points: number[] = [0, 0.5, 0];
  const index: number[] = [];

  for (const [radius, y] of [
    [0.26, 0.2],
    [0.5, -0.5],
  ]) {
    for (let k = 0; k < around; k++) {
      const angle = (k / around) * Math.PI * 2;
      const r = radius * (0.55 + 0.45 * hash(seed, k, radius > 0.3 ? 1 : 2));

      points.push(Math.cos(angle) * r, y, Math.sin(angle) * r);
    }
  }

  for (let k = 0; k < around; k++) {
    const next = (k + 1) % around;
    const inner = 1 + k;
    const innerNext = 1 + next;
    const outer = 1 + around + k;
    const outerNext = 1 + around + next;

    index.push(0, innerNext, inner);
    index.push(inner, innerNext, outer, innerNext, outerNext, outer);
  }

  const geometry = new THREE.BufferGeometry();
  const uv: number[] = [];

  for (let i = 0; i < points.length; i += 3) {
    uv.push(
      (points[i] * element.sx) / MASONRY_TILE,
      (points[i + 2] * element.sz) / MASONRY_TILE,
    );
  }

  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(points, 3),
  );
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  geometry.setAttribute(
    "aMark",
    new THREE.BufferAttribute(new Float32Array(points.length / 3), 1),
  );

  return geometry;
}

/**
 * A filled sack lying down, as a unit box: flat underneath, heaped and creased
 * on top, its sewn ends pressed to a lip. A burst one is slumped flat toward
 * +x, its mouth torn.
 */
function sackShape(
  element: PileElement,
  seed: number,
  burst: boolean,
): THREE.BufferGeometry {
  const box = new THREE.BoxGeometry(1, 1, 1, 18, 6, 12);

  box.deleteAttribute("uv");
  box.deleteAttribute("normal");

  const geometry = mergeVertices(box);
  const position = geometry.getAttribute("position");
  const marks = new Float32Array(position.count);
  const uv = new Float32Array(position.count * 2);
  const ease = THREE.MathUtils.smoothstep;
  const folds = [-0.45 + hash(seed, 1) * 0.3, 0.2 + hash(seed, 2) * 0.35];

  box.dispose();

  for (let i = 0; i < position.count; i++) {
    // -1 to 1 along it, up it and across it.
    const u = position.getX(i) * 2;
    const w = position.getY(i) * 2;
    const v = position.getZ(i) * 2;
    const full = (1 - 0.55 * u ** 4) * (1 - 0.32 * v ** 6);
    let x = 0.5 * u * (1 - 0.05 * v * v);
    let y = 0.5 * w * (w > 0 ? full : Math.min(full * 1.7, 1));
    let z = 0.5 * v * (1 - 0.1 * u * u) * (w > 0 ? 1 - 0.1 * v * v : 1);
    const lip = ease(Math.abs(u), 0.8, 0.99);

    y = THREE.MathUtils.lerp(y, -0.3 + 0.045 * w, lip);
    z *= 1 + 0.05 * lip;

    // Creases in the cloth, and two folds across it.
    const crumple = noise(u * 3.4 + seed, v * 4.6, w * 2) * 2 - 1;

    y += crumple * 0.055 * (1 - Math.abs(u) ** 3);
    z += (noise(u * 6, w * 5 + seed, v) - 0.5) * 0.035;

    if (w > 0) {
      for (const at of folds) {
        y -= 0.06 * Math.exp(-(((u - at - v * 0.12) / 0.075) ** 2));
      }
    }

    if (burst) {
      const slump = ease(u, 0.15, 0.95);

      y = THREE.MathUtils.lerp(y, -0.5 + (w + 1) * 0.11, slump);
      z *= 1 + 0.07 * slump;

      if (u > 0.9) {
        x -= noise(v * 7 + seed, w * 3, 1) * 0.09;
        marks[i] = 1;
      } else {
        marks[i] = ease(u, 0.62, 0.9) * (w > 0 ? 1 : 0);
      }
    }

    position.setXYZ(
      i,
      THREE.MathUtils.clamp(x, -0.5, 0.5),
      THREE.MathUtils.clamp(y, -0.5, 0.5),
      THREE.MathUtils.clamp(z, -0.5, 0.5),
    );
    uv[i * 2] = (x * element.sx + y * element.sy) / MASONRY_TILE;
    uv[i * 2 + 1] = (z * element.sz + y * element.sy) / MASONRY_TILE;
  }

  geometry.computeVertexNormals();
  geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geometry.setAttribute("aMark", new THREE.BufferAttribute(marks, 1));

  return geometry;
}

/**
 * A broken lump of concrete, as a unit box: its corners knocked in by different
 * amounts, its faces uneven and flat-shaded, sitting on the flat of its
 * underside. Faces marked are where it came apart.
 */
function fragmentShape(
  element: PileElement,
  seed: number,
): THREE.BufferGeometry {
  const box = new THREE.BoxGeometry(1, 1, 1, 4, 3, 4);
  const position = box.getAttribute("position");
  const normal = box.getAttribute("normal");
  const marks = new Float32Array(position.count);
  /** How far each corner has been knocked in, along each axis (0 to 1). */
  const knock = (corner: number, axis: number): number =>
    hash(seed, corner, axis) ** 1.4 * (axis === 1 ? 0.65 : 0.5);

  for (let i = 0; i < position.count; i++) {
    const u = [position.getX(i), position.getY(i), position.getZ(i)];
    const t = u.map((c) => c + 0.5);
    const p = [0, 0, 0];

    for (let corner = 0; corner < 8; corner++) {
      const at = [corner & 1, (corner >> 1) & 1, (corner >> 2) & 1];
      const weight = at.reduce(
        (w, a, axis) => w * (a ? t[axis] : 1 - t[axis]),
        1,
      );

      for (let axis = 0; axis < 3; axis++) {
        const side = at[axis] ? 0.5 : -0.5;
        // (The underside stays flat on the floor.)
        const in_ = axis === 1 && !at[1] ? 0 : knock(corner, axis);

        p[axis] += weight * side * (1 - in_);
      }
    }

    const bite = noise(u[0] * 4.3 + seed, u[1] * 4.3, u[2] * 4.3);
    const grain = noise(u[0] * 11, u[1] * 11 + seed, u[2] * 11);
    const pull = 0.27 * bite + 0.14 * grain;

    p[0] *= 1 - pull;
    p[2] *= 1 - pull;

    if (u[1] > -0.49) {
      p[1] -= (p[1] + 0.5) * pull * 0.8;
    }

    position.setXYZ(i, p[0], p[1], p[2]);

    const face =
      Math.abs(normal.getX(i)) > 0.5
        ? normal.getX(i) > 0
          ? 0
          : 1
        : Math.abs(normal.getZ(i)) > 0.5
          ? normal.getZ(i) > 0
            ? 2
            : 3
          : 4;

    marks[i] = face < 4 && hash(seed, face, 11) < 0.5 ? 1 : 0;
  }

  box.setAttribute("aMark", new THREE.BufferAttribute(marks, 1));

  const geometry = box.toNonIndexed();

  box.dispose();
  geometry.clearGroups();
  geometry.computeVertexNormals();

  const flat = geometry.getAttribute("position");
  const uv = geometry.getAttribute("uv");

  for (let i = 0; i < flat.count; i++) {
    const x = flat.getX(i) * element.sx;
    const y = flat.getY(i) * element.sy;
    const z = flat.getZ(i) * element.sz;

    uv.setXY(i, (x + y * 0.6) / MASONRY_TILE, (z + y * 0.8) / MASONRY_TILE);
  }

  // (Indexed, like every other piece, so that they merge.)
  geometry.setIndex(Array.from({ length: flat.count }, (_, i) => i));

  return geometry;
}

/**
 * A heap of sand and dry cement tipped on a floor, as a unit box: a slumped
 * cone off its own middle, lobed round its foot, with the scoop a shovel took.
 */
function heapShape(element: PileElement, seed: number): THREE.BufferGeometry {
  const RINGS = 9;
  const SIDES = 30;
  const points: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const peak = [(hash(seed, 1) - 0.5) * 0.16, (hash(seed, 2) - 0.5) * 0.16];
  const scoop = [0.17, -0.1];
  const push = (x: number, y: number, z: number): void => {
    points.push(x, y, z);
    uv.push((x * element.sx) / MASONRY_TILE, (z * element.sz) / MASONRY_TILE);
  };
  const height = (x: number, z: number, r: number): number => {
    const cone = (1 - r) ** 1.1 * (1 - 0.35 * (1 - r) ** 6);
    const lumps =
      (noise(x * 7 + seed, z * 7, 1) - 0.5) * 0.46 +
      (noise(x * 19, z * 19 + seed, 2) - 0.5) * 0.22;
    const dug =
      0.3 * Math.exp(-((x - scoop[0]) ** 2 + (z - scoop[1]) ** 2) / 0.008);

    return (
      -0.5 + Math.max((cone * 1.35 + lumps * (1 - r) - dug) * (1 - r ** 8), 0)
    );
  };

  push(peak[0], Math.min(height(peak[0], peak[1], 0), 0.5), peak[1]);

  for (let ring = 1; ring <= RINGS; ring++) {
    const r = ring / RINGS;

    for (let k = 0; k < SIDES; k++) {
      const angle = (k / SIDES) * Math.PI * 2;
      const foot =
        0.5 *
        (0.62 +
          0.38 * noise(Math.cos(angle) * 2.2 + seed, Math.sin(angle) * 2.2, 3));
      const x = peak[0] * (1 - r) + Math.cos(angle) * foot * r;
      const z = peak[1] * (1 - r) + Math.sin(angle) * foot * r;

      push(
        THREE.MathUtils.clamp(x, -0.5, 0.5),
        Math.min(height(x, z, r), 0.5),
        THREE.MathUtils.clamp(z, -0.5, 0.5),
      );
    }
  }

  for (let k = 0; k < SIDES; k++) {
    const next = (k + 1) % SIDES;

    index.push(0, 1 + next, 1 + k);

    for (let ring = 1; ring < RINGS; ring++) {
      const inner = 1 + (ring - 1) * SIDES;
      const outer = 1 + ring * SIDES;

      index.push(inner + k, inner + next, outer + k);
      index.push(inner + next, outer + next, outer + k);
    }
  }

  const geometry = new THREE.BufferGeometry();

  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(points, 3),
  );
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  geometry.setAttribute(
    "aMark",
    new THREE.BufferAttribute(new Float32Array(points.length / 3), 1),
  );

  return geometry;
}

const BRICK: [number, number, number] = [0.13, 0.078, 0.238];
const MORTAR: [number, number, number] = [0.1, 0.09, 0.25];

/**
 * The unit shape a masonry piece is drawn from. Bricks and mortar come in a few
 * cuts each; the large blocks are shaped to their own size. `cache` holds what
 * has been made (the caller disposes of it).
 */
export function masonrySource(
  element: PileElement,
  cache: Map<string, THREE.BufferGeometry>,
): THREE.BufferGeometry {
  const pick = hash(element.x * 7.3, element.y * 11.9, element.z * 5.1);
  // (A brick laid along x is the same brick turned.)
  const turned = element.sx > element.sz * 1.2;
  const broken = element.broken ?? 0;
  let key: string;
  let make: () => THREE.BufferGeometry;

  if (element.finish === "clay") {
    const cut = Math.floor(pick * (broken ? 8 : 14));

    const laid = element.laid === true && element.sx > 0.08;

    key = `clay:${broken}:${cut}:${turned ? 1 : 0}:${laid ? 1 : 0}`;
    make = () =>
      block(BRICK, {
        // (One in a wall has a ring of corners halfway back, to be shaded
        // into its joints; one lying loose does without.)
        segments: laid ? [4, 3, 5] : [3, 2, 4],
        bevel: 0.011,
        rough: 0.006,
        warp: 0.008,
        chips: 2 + (cut % 3),
        // (Every fourth has lost a good part of a corner.)
        chipRadius: cut % 4 === 3 ? 0.062 : 0.042,
        chipDepth: cut % 4 === 3 ? 0.022 : 0.014,
        broken,
        seed: 31 + cut * 7 + broken * 101,
        tile: MASONRY_TILE,
      });
  } else if (element.finish === "mortar") {
    const cut = Math.floor(pick * 5);

    key = `mortar:${cut}:${turned ? 1 : 0}`;
    make = () =>
      block(MORTAR, {
        segments: [2, 2, 5],
        bevel: 0.004,
        rough: 0.006,
        chips: 1,
        chipRadius: 0.035,
        chipDepth: 0.008,
        seed: 211 + cut * 13,
        tile: MASONRY_TILE,
      });
  } else if (element.finish === "dust") {
    return keep(cache, `dust:${cache.size}`, drift(element, pick * 97));
  } else if (element.finish === "fragment") {
    return keep(
      cache,
      `fragment:${cache.size}`,
      fragmentShape(element, pick * 53 + 7),
    );
  } else if (element.finish === "heap") {
    return keep(cache, `heap:${cache.size}`, heapShape(element, pick * 31 + 2));
  } else if (element.finish === "sack") {
    return keep(
      cache,
      `sack:${cache.size}`,
      sackShape(element, pick * 41 + 5, broken === 2),
    );
  } else {
    // Steps and piers: each its own, cut to its size.
    const size: [number, number, number] = [element.sx, element.sy, element.sz];
    const fine = (s: number): number =>
      Math.min(Math.max(Math.ceil(s / 0.07), 3), 28);
    const stone = element.finish === "stone";

    return keep(
      cache,
      `block:${cache.size}`,
      block(size, {
        segments: [fine(size[0]), fine(size[1]), fine(size[2])],
        bevel: stone ? 0.016 : 0.012,
        rough: stone ? 0.006 : 0.009,
        chips: stone ? 14 : 12,
        chipRadius: stone ? 0.085 : 0.11,
        chipDepth: stone ? 0.024 : 0.028,
        broken,
        nosing: stone && size[0] > 0.3,
        seed: pick * 89 + 3,
        tile: MASONRY_TILE * (stone ? 1.6 : 1),
      }),
    );
  }

  let found = cache.get(key);

  if (!found) {
    found = make();

    if (turned) {
      // Unit sized, so a quarter turn lays its length along x.
      found.rotateY(Math.PI / 2);
    }

    cache.set(key, found);
  }

  return found;
}

function keep(
  cache: Map<string, THREE.BufferGeometry>,
  key: string,
  geometry: THREE.BufferGeometry,
): THREE.BufferGeometry {
  cache.set(key, geometry);

  return geometry;
}

const SOOT = new THREE.Color(0x251a16);
const BLOOM = new THREE.Color(0xa8806a);
const FRESH_CLAY = new THREE.Color(0xad6a4c);
const GRIT = new THREE.Color(0x93908a);
const STAIN = new THREE.Color(0x2b271f);
/** The faded printing across a sack, and the cement showing at a burst. */
const PRINT = new THREE.Color(0x454e5e);
const POWDER = new THREE.Color(0x8b877e);
/** Old mortar left smeared across a brick's face, and a fresh break in concrete. */
const SMEAR = new THREE.Color(0x8a8075);
const BROKEN_STONE = new THREE.Color(0x9a958c);

/**
 * The colours of a masonry piece's vertices, from its source's unit positions
 * and marks (chips and snapped faces). `baseY`: the surface it stands on.
 */
export function paintMasonry(
  element: PileElement,
  geometry: THREE.BufferGeometry,
  baseY: number,
): Float32Array {
  const position = geometry.getAttribute("position");
  const marks = geometry.getAttribute("aMark");
  const base = new THREE.Color(element.color);
  const colors = new Float32Array(position.count * 3);
  const shade = new THREE.Color();
  const seed = element.x * 17.3 + element.y * 29.1 + element.z * 13.7;
  const { finish } = element;

  for (let i = 0; i < position.count; i++) {
    const ux = position.getX(i);
    const uy = position.getY(i);
    const uz = position.getZ(i);
    const x = ux * element.sx;
    const y = uy * element.sy;
    const z = uz * element.sz;
    const speck = noise(x * 70 + seed, y * 70, z * 70);
    const patch = noise(x * 17, y * 17 + seed, z * 17);
    const mark = marks.getX(i);

    shade.copy(base);

    if (finish === "clay") {
      shade.multiplyScalar(0.74 + 0.5 * patch);

      if (patch > 0.62) {
        shade.lerp(SOOT, (patch - 0.62) * 1.9);
      } else if (patch < 0.27) {
        shade.lerp(BLOOM, (0.27 - patch) * 1.3);
      }

      shade.lerp(FRESH_CLAY, mark * 0.5);
      shade.multiplyScalar(0.86 + 0.3 * speck);

      // Smoke has stained the head of the wall; the undersides stay dim.
      const height = baseY + element.y + y;
      const smoke = THREE.MathUtils.smoothstep(height, 1.55, 2.3);

      shade.lerp(SOOT, smoke * 0.55 * noise(z * 4 + seed, height * 3, 2));

      // Old mortar left clinging across a face here and there.
      const smear = noise(x * 21, y * 27 + seed, z * 17);

      if (smear > 0.7) {
        shade.lerp(SMEAR, Math.min((smear - 0.7) * 2.6, 0.7));
      }

      if (uy < -0.42) {
        shade.multiplyScalar(0.82);
      }

      if (element.laid) {
        // Damp and dirt risen from the floor...
        const foot = 1 - THREE.MathUtils.smoothstep(height, -0.1, 0.55);

        shade.lerp(STAIN, foot * (0.25 + 0.45 * noise(z * 7, height * 9, 4)));
        // ...and the shade a joint is in: darker the further back from a face.
        shade.multiplyScalar(
          0.42 + 0.58 * THREE.MathUtils.smoothstep(Math.abs(ux), 0.24, 0.47),
        );
      }
    } else if (finish === "mortar") {
      shade.multiplyScalar(0.72 + 0.36 * patch + 0.22 * speck);
    } else if (finish === "stone") {
      const broad = noise(x * 3.1 + seed, y * 3.1, z * 3.1);

      shade.multiplyScalar(0.82 + 0.28 * broad + 0.08 * speck);

      if (broad > 0.6) {
        shade.lerp(STAIN, (broad - 0.6) * 0.9);
      }

      if (uy > 0.42) {
        // Trodden pale along the middle; dirt packed against the riser above
        // and out toward the ends.
        const path = 1 - THREE.MathUtils.smoothstep(Math.abs(z), 0.25, 0.7);
        const corner =
          1 - THREE.MathUtils.smoothstep(x + element.sx / 2, 0.02, 0.2);

        shade.multiplyScalar(1 + 0.2 * path * patch);
        shade.lerp(STAIN, corner * (0.4 + 0.35 * patch));
        shade.lerp(
          STAIN,
          THREE.MathUtils.smoothstep(Math.abs(uz), 0.36, 0.5) * 0.5,
        );
      } else {
        // Run-off down the faces.
        const streak = noise(z * 13, y * 1.6 + seed, x * 13);

        shade.lerp(
          STAIN,
          THREE.MathUtils.smoothstep(streak, 0.55, 0.85) * 0.45,
        );
      }

      shade.lerp(GRIT, mark * 0.5 * (0.5 + speck));
    } else if (finish === "fragment") {
      const broad = noise(x * 6 + seed, y * 6, z * 6);

      shade.multiplyScalar(0.68 + 0.42 * broad + 0.28 * speck);
      shade.lerp(BROKEN_STONE, mark * (0.2 + 0.35 * patch));

      // Dirt settled on it, darker toward the floor it lies on.
      if (broad < 0.4) {
        shade.lerp(STAIN, (0.4 - broad) * 1.4);
      }

      shade.multiplyScalar(0.66 + 0.34 * Math.min((uy + 0.5) * 2.2, 1));
    } else if (finish === "heap") {
      const clod = noise(x * 31, y * 31 + seed, z * 31);

      shade.multiplyScalar(0.72 + 0.3 * patch + 0.26 * speck + 0.18 * clod);

      // Dry cement spilled pale over the crown, damp and trodden round the foot.
      shade.lerp(
        POWDER,
        THREE.MathUtils.smoothstep(noise(x * 5, z * 5 + seed, 7), 0.5, 0.8) *
          0.5,
      );
      shade.lerp(
        STAIN,
        (1 - THREE.MathUtils.smoothstep(uy, -0.5, -0.3)) * 0.45,
      );
    } else if (finish === "sack") {
      const blot = noise(x * 8 + seed, y * 8, z * 8);

      shade.multiplyScalar(0.8 + 0.3 * patch + 0.1 * speck);

      // A band of print across it, worn nearly off.
      if (uy > -0.05 && Math.abs(ux + 0.09) < 0.11) {
        shade.lerp(PRINT, 0.55 * noise(x * 31, z * 31 + seed, 3));
      }

      // Stitched ends, ground-in dirt below, spilt cement caught on top.
      if (Math.abs(ux) > 0.43) {
        shade.multiplyScalar(0.72);
      }

      shade.lerp(
        STAIN,
        (1 - THREE.MathUtils.smoothstep(uy, -0.45, 0.05)) * 0.55 +
          THREE.MathUtils.smoothstep(blot, 0.58, 0.85) * 0.4,
      );

      if (uy > 0.15) {
        shade.lerp(
          POWDER,
          THREE.MathUtils.smoothstep(1 - blot, 0.55, 0.85) * 0.45,
        );
      }

      shade.lerp(POWDER, mark * 0.9);
    } else {
      shade.multiplyScalar(0.7 + 0.4 * patch + 0.3 * speck);
    }

    shade.toArray(colors, i * 3);
  }

  return colors;
}
