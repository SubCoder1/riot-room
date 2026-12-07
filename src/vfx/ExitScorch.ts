import * as THREE from "three";
import { ImprovedNoise } from "three/examples/jsm/math/ImprovedNoise.js";

import type { ArenaLayout, PileDefinition } from "../world/ArenaLayout";
import { createPiles } from "../world/PileMeshes";
import { EXIT_BARRELS, RUINS_EXIT, exitBlackened } from "../world/RuinsExit";

/**
 * The black the blast leaves round the Ruins' exit: a skin over the steps,
 * piers, beam, wall and floors there, as dark at each corner as the fire was
 * near it. Made once; the exit's view shows it from the first blast.
 */

const Z = RUINS_EXIT.z;
/**
 * Where the wall's faces are drawn (a hair proud of its solids): the ground
 * floor's, the chamber's round the opening and beyond it, and the front of the
 * steel column each side.
 */
const GROUND_FACE = 17.988;
const THINNED_FACE = 18.172;
const WALL_FACE = 18.312;
const THINNED_HALF = 1.3;
const COLUMN_FACE = 18.6;

/** Where it burned: [x, y, z, how far it reaches (m), how black at its heart]. */
const SOURCES: ReadonlyArray<
  readonly [number, number, number, number, number]
> = [
  ...EXIT_BARRELS.map(
    (b) => [b.x, b.y + b.height / 2, b.z, 1.6, 0.95] as const,
  ),
  // The foot of the opening and down the steps.
  [18.2, 0.05, Z, 1.9, 1],
  [19.3, -0.6, Z + 0.15, 1.4, 0.9],
  // The upper corners and the head.
  [18.25, 1.95, Z - 0.95, 1.15, 0.95],
  [18.25, 1.85, Z + 0.95, 1.0, 0.9],
  [18.2, 2.4, Z + 0.1, 1.0, 0.85],
];

const grain = new ImprovedNoise();

/** How black the blast left (x, y, z): 0 untouched to 1. */
export function scorchAt(x: number, y: number, z: number): number {
  let heat = 0;

  for (const [sx, sy, sz, reach, strength] of SOURCES) {
    // (Soot climbs: height above a fire counts for less than distance.)
    const up = y - sy;
    const away = Math.hypot(x - sx, up > 0 ? up * 0.7 : up, z - sz);

    heat = Math.max(heat, strength * (1 - away / reach));
  }

  if (heat <= 0) {
    return 0;
  }

  // Ragged blots, and tongues of it up the faces.
  const blot = grain.noise(x * 3.1, y * 2.1, z * 3.1);
  const fine = grain.noise(x * 11 + 7, y * 7, z * 11);

  return (
    0.9 *
    THREE.MathUtils.smoothstep(heat + blot * 0.45 + fine * 0.22, 0.06, 0.62)
  );
}

/** Collects the skin's triangles: only where something is blackened. */
class Skin {
  private readonly positions: number[] = [];
  private readonly colors: number[] = [];

  /** A triangle of a surface, lifted a hair off it along its normals. */
  public add(corners: THREE.Vector3[], normals: THREE.Vector3[]): void {
    const dark = corners.map((c) => scorchAt(c.x, c.y, c.z));

    if (Math.max(...dark) < 0.02) {
      return;
    }

    corners.forEach((c, i) => {
      const n = normals[i];

      this.positions.push(
        c.x + n.x * 0.004,
        c.y + n.y * 0.004,
        c.z + n.z * 0.004,
      );
      this.colors.push(1, 1, 1, dark[i]);
    });
  }

  /** A flat face from `origin` along `u` and `v` (facing u x v), less what `open` cuts out. */
  public face(
    origin: THREE.Vector3,
    u: THREE.Vector3,
    v: THREE.Vector3,
    open: (middle: THREE.Vector3) => boolean = () => false,
  ): void {
    const across = Math.ceil(u.length() / 0.08);
    const up = Math.ceil(v.length() / 0.08);
    const normal = new THREE.Vector3().crossVectors(u, v).normalize();
    const at = (i: number, j: number): THREE.Vector3 =>
      origin
        .clone()
        .addScaledVector(u, i / across)
        .addScaledVector(v, j / up);
    const flat = [normal, normal, normal];

    for (let i = 0; i < across; i++) {
      for (let j = 0; j < up; j++) {
        if (open(at(i + 0.5, j + 0.5))) {
          continue;
        }

        this.add([at(i, j), at(i + 1, j), at(i + 1, j + 1)], flat);
        this.add([at(i, j), at(i + 1, j + 1), at(i, j + 1)], flat);
      }
    }
  }

  public geometry(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();

    geometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(this.positions, 3),
    );
    geometry.setAttribute(
      "color",
      new THREE.Float32BufferAttribute(this.colors, 4),
    );

    return geometry;
  }
}

export function buildScorch(): THREE.BufferGeometry {
  const skin = new Skin();
  const v = (x: number, y: number, z: number): THREE.Vector3 =>
    new THREE.Vector3(x, y, z);

  // ---- Over what stands, in its own drawn shapes.
  const built = createPiles({
    piles: [
      {
        id: "ruins-exit-blackened",
        kind: "fittings",
        x: 0,
        z: 0,
        baseY: RUINS_EXIT.low,
        elements: exitBlackened(),
      } as PileDefinition,
    ],
  } as unknown as ArenaLayout);

  built.updateMatrixWorld(true);
  built.traverse((object) => {
    const mesh = object as THREE.Mesh;

    if (!mesh.isMesh) {
      return;
    }

    const shape = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
    const position = shape.getAttribute("position");
    const normal = shape.getAttribute("normal");
    const index = shape.index;
    const count = index ? index.count : position.count;

    for (let i = 0; i < count; i += 3) {
      const ids = [0, 1, 2].map((k) => (index ? index.getX(i + k) : i + k));

      skin.add(
        ids.map((id) => v(0, 0, 0).fromBufferAttribute(position, id)),
        ids.map((id) => v(0, 0, 0).fromBufferAttribute(normal, id)),
      );
    }

    shape.dispose();
    mesh.geometry.dispose();
  });

  // ---- Over the flat floors and wall faces round them.
  const hole = (p: THREE.Vector3): boolean =>
    Math.abs(p.z - Z) < RUINS_EXIT.half && p.y < RUINS_EXIT.top && p.y > 0;
  const { floor, low } = RUINS_EXIT;

  // The chamber's floor, and the ground floor's (each past where the fires
  // reach, so the black never ends on a straight edge).
  skin.face(v(18.3, low, Z - 3.4), v(0, 0, 6.8), v(4.2, 0, 0));
  skin.face(v(14.6, floor, Z - 3.4), v(0, 0, 6.8), v(GROUND_FACE - 14.6, 0, 0));
  // The ground floor's side of the wall (facing west: its u runs south).
  skin.face(v(GROUND_FACE, floor, Z - 2.2), v(0, 0, 4.4), v(0, 3.2, 0), hole);

  // The chamber's side (facing east): the thinned part, the wall's own face,
  // and the columns' fronts.
  for (const [x, from, to] of [
    [WALL_FACE, -2.2, -THINNED_HALF],
    [THINNED_FACE, -THINNED_HALF, THINNED_HALF],
    [WALL_FACE, THINNED_HALF, 2.2],
    [COLUMN_FACE, -1.75, -1.45],
    [COLUMN_FACE, 1.45, 1.75],
  ]) {
    skin.face(
      v(x, low, Z + to),
      v(0, 0, from - to),
      v(0, 3.2 - low, 0),
      hole,
    );
  }

  return skin.geometry();
}
