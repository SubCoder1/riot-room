import * as THREE from "three";
import { describe, expect, it } from "vitest";

import {
  boundsOf,
  cubeFaceMatrix,
  footprintOf,
  MARGIN,
  mergeRects,
  SKIN_REACH,
  whole,
} from "../../src/rendering/ShadowFootprint";

/** A repeatable stream of numbers in 0..1. */
function stream(seed: number): () => number {
  let state = seed;

  return () => {
    state = (state * 48271) % 2147483647;

    return state / 2147483647;
  };
}

function viewProjection(camera: THREE.Camera): THREE.Matrix4 {
  camera.updateMatrixWorld();

  return new THREE.Matrix4().multiplyMatrices(
    camera.projectionMatrix,
    camera.matrixWorldInverse,
  );
}

describe("Shadow footprints (the part of a shadow map a mover can reach)", () => {
  it("hold every point of the box that lands on the face, for a perspective view", () => {
    const random = stream(7);
    const size = 1024;
    let checked = 0;

    for (let trial = 0; trial < 300; trial++) {
      const camera = new THREE.PerspectiveCamera(
        40 + random() * 60,
        1,
        0.1,
        60,
      );

      camera.position.set(random() * 20 - 10, random() * 8, random() * 20 - 10);
      camera.lookAt(random() * 20 - 10, random() * 4, random() * 20 - 10);

      const matrix = viewProjection(camera);
      const centre = new THREE.Vector3(
        random() * 30 - 15,
        random() * 6,
        random() * 30 - 15,
      );
      const half = new THREE.Vector3(
        random() * 3 + 0.05,
        random() * 3 + 0.05,
        random() * 3 + 0.05,
      );
      const box = new THREE.Box3(
        centre.clone().sub(half),
        centre.clone().add(half),
      );
      const rect = footprintOf(box, matrix, size, size);

      for (let k = 0; k < 40; k++) {
        const p = new THREE.Vector3(
          box.min.x + random() * (box.max.x - box.min.x),
          box.min.y + random() * (box.max.y - box.min.y),
          box.min.z + random() * (box.max.z - box.min.z),
        );
        const clip = new THREE.Vector4(p.x, p.y, p.z, 1).applyMatrix4(matrix);

        if (clip.w <= 0) {
          continue;
        }

        const x = (clip.x / clip.w) * 0.5 + 0.5;
        const y = (clip.y / clip.w) * 0.5 + 0.5;

        if (x < 0 || x >= 1 || y < 0 || y >= 1) {
          continue;
        }

        checked++;
        expect(rect).not.toBeNull();

        const r = rect as NonNullable<typeof rect>;

        expect(x * size).toBeGreaterThanOrEqual(r.x0);
        expect(x * size).toBeLessThan(r.x1);
        expect(y * size).toBeGreaterThanOrEqual(r.y0);
        expect(y * size).toBeLessThan(r.y1);
      }
    }

    expect(checked).toBeGreaterThan(500);
  });

  it("hold every point of the box for an orthographic view too", () => {
    const random = stream(11);
    const camera = new THREE.OrthographicCamera(-30, 30, 30, -30, 0.5, 200);

    camera.position.set(18, 40, 22);
    camera.lookAt(0, 0, 0);

    const matrix = viewProjection(camera);
    const box = new THREE.Box3(
      new THREE.Vector3(2, 0, -3),
      new THREE.Vector3(3.5, 2, -1),
    );
    const rect = footprintOf(box, matrix, 4096, 4096) as NonNullable<
      ReturnType<typeof footprintOf>
    >;

    for (let k = 0; k < 200; k++) {
      const p = new THREE.Vector3(
        2 + random() * 1.5,
        random() * 2,
        -3 + random() * 2,
      );
      const clip = new THREE.Vector4(p.x, p.y, p.z, 1).applyMatrix4(matrix);
      const x = (clip.x * 0.5 + 0.5) * 4096;
      const y = (clip.y * 0.5 + 0.5) * 4096;

      expect(x).toBeGreaterThanOrEqual(rect.x0);
      expect(x).toBeLessThan(rect.x1);
      expect(y).toBeGreaterThanOrEqual(rect.y0);
      expect(y).toBeLessThan(rect.y1);
    }

    // (A small box is a small block: a few hundred texels, not the 16 million.)
    expect((rect.x1 - rect.x0) * (rect.y1 - rect.y0)).toBeLessThan(4096 * 400);
  });

  it("are null for a box that is off the face or wholly behind the eye, and the whole face across the eye", () => {
    const camera = new THREE.PerspectiveCamera(90, 1, 0.1, 50);

    camera.position.set(0, 0, 0);
    camera.lookAt(0, 0, -1);

    const matrix = viewProjection(camera);
    const box = (x: number, y: number, z: number, h: number): THREE.Box3 =>
      new THREE.Box3(
        new THREE.Vector3(x - h, y - h, z - h),
        new THREE.Vector3(x + h, y + h, z + h),
      );

    expect(footprintOf(box(0, 0, -10, 1), matrix, 512, 512)).not.toBeNull();
    // (Far to the side, beyond the 90 degree view.)
    expect(footprintOf(box(40, 0, -10, 1), matrix, 512, 512)).toBeNull();
    expect(footprintOf(box(0, -40, -10, 1), matrix, 512, 512)).toBeNull();
    // (Behind the eye.)
    expect(footprintOf(box(0, 0, 10, 1), matrix, 512, 512)).toBeNull();
    // (Across the plane of the eye: could reach anywhere.)
    expect(footprintOf(box(0, 0, 0, 1), matrix, 512, 512)).toEqual(
      whole(512, 512),
    );
    // (Across it, but wholly above the view's top edge: not there at all. A
    // mover right under a point light is across the eye plane of four faces.)
    expect(footprintOf(box(0, 10, 0, 0.5), matrix, 512, 512)).toBeNull();
    expect(footprintOf(box(10, 0, 0, 0.5), matrix, 512, 512)).toBeNull();
    // (Past the far plane.)
    expect(footprintOf(box(0, 0, -80, 1), matrix, 512, 512, 50)).toBeNull();
    expect(footprintOf(box(0, 0, -40, 1), matrix, 512, 512, 50)).not.toBeNull();
  });

  it("stay within the face and add the margin", () => {
    const camera = new THREE.PerspectiveCamera(90, 1, 0.1, 50);

    camera.position.set(0, 0, 0);
    camera.lookAt(0, 0, -1);

    const rect = footprintOf(
      new THREE.Box3(
        new THREE.Vector3(-0.5, -0.5, -10.5),
        new THREE.Vector3(0.5, 0.5, -9.5),
      ),
      viewProjection(camera),
      1000,
      1000,
    ) as NonNullable<ReturnType<typeof footprintOf>>;

    // (About 0.05 of the face across, and centred.)
    expect(rect.x0).toBeLessThan(500 - 20);
    expect(rect.x1).toBeGreaterThan(500 + 20);
    expect(rect.x1 - rect.x0).toBeLessThan(120 + 2 * MARGIN);
    expect(rect.x0).toBeGreaterThanOrEqual(0);
    expect(rect.x1).toBeLessThanOrEqual(1000);

    const edge = footprintOf(
      new THREE.Box3(
        new THREE.Vector3(-30, -30, -10.5),
        new THREE.Vector3(30, 30, -9.5),
      ),
      viewProjection(camera),
      1000,
      1000,
    );

    expect(edge).toEqual(whole(1000, 1000));
  });

  it("join only blocks that overlap, so movers scattered over a map stay small", () => {
    const apart = [
      { x0: 0, y0: 0, x1: 100, y1: 100 },
      { x0: 3000, y0: 3000, x1: 3100, y1: 3100 },
      { x0: 50, y0: 50, x1: 200, y1: 200 },
    ];
    const merged = mergeRects(apart, 6);

    expect(merged).toHaveLength(2);
    expect(merged).toContainEqual({ x0: 0, y0: 0, x1: 200, y1: 200 });
    expect(merged).toContainEqual(apart[1]);
    // (Nothing to join: left as it is. Nothing at all: nothing.)
    expect(mergeRects([apart[0]], 6)).toEqual([apart[0]]);
    expect(mergeRects([], 6)).toEqual([]);
  });

  it("join the closest blocks when there are more than the most allowed, and never lose a texel", () => {
    const random = stream(5);
    const blocks = Array.from({ length: 30 }, () => {
      const x = Math.floor(random() * 3900);
      const y = Math.floor(random() * 3900);

      return {
        x0: x,
        y0: y,
        x1: x + 10 + Math.floor(random() * 80),
        y1: y + 10 + Math.floor(random() * 80),
      };
    });
    const merged = mergeRects(blocks, 6);

    expect(merged.length).toBeLessThanOrEqual(6);

    for (const block of blocks) {
      expect(
        merged.some(
          (m) =>
            m.x0 <= block.x0 &&
            m.y0 <= block.y0 &&
            m.x1 >= block.x1 &&
            m.y1 >= block.y1,
        ),
      ).toBe(true);
    }
  });

  it("know the world box of an ordinary mesh, and own up when they cannot", () => {
    const box = new THREE.Box3();
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(2, 2, 2),
      new THREE.MeshStandardMaterial(),
    );

    mesh.position.set(10, 0, 0);
    mesh.updateMatrixWorld();

    expect(boundsOf(mesh, box)).toBe(true);
    expect(box.min.x).toBeCloseTo(9);
    expect(box.max.x).toBeCloseTo(11);

    const instanced = new THREE.InstancedMesh(mesh.geometry, mesh.material, 4);
    const shader = new THREE.Mesh(mesh.geometry, new THREE.ShaderMaterial());
    const custom = new THREE.Mesh(mesh.geometry, mesh.material);

    custom.customDepthMaterial = new THREE.MeshDepthMaterial();

    // (Several materials do not move the points: still bounded, unless one does.)
    const several = new THREE.Mesh(mesh.geometry, [
      new THREE.MeshStandardMaterial(),
      new THREE.MeshStandardMaterial(),
    ]);
    const severalWithShader = new THREE.Mesh(mesh.geometry, [
      new THREE.MeshStandardMaterial(),
      new THREE.ShaderMaterial(),
    ]);

    expect(boundsOf(several, box)).toBe(true);
    expect(boundsOf(severalWithShader, box)).toBe(false);
    expect(boundsOf(instanced, box)).toBe(false);
    expect(boundsOf(shader, box)).toBe(false);
    expect(boundsOf(custom, box)).toBe(false);
    expect(boundsOf(new THREE.Object3D(), box)).toBe(false);
  });

  it("hold a skinned mesh to the reach of its bones", () => {
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const root = new THREE.Bone();
    const tip = new THREE.Bone();

    tip.position.set(0, 1.8, 0);
    root.add(tip);

    const mesh = new THREE.SkinnedMesh(
      geometry,
      new THREE.MeshStandardMaterial(),
    );

    mesh.add(root);
    mesh.bind(new THREE.Skeleton([root, tip]));
    root.position.set(5, 0, 5);
    mesh.updateMatrixWorld(true);

    const box = new THREE.Box3();

    expect(boundsOf(mesh, box)).toBe(true);
    expect(box.min.y).toBeCloseTo(-SKIN_REACH);
    expect(box.max.y).toBeCloseTo(1.8 + SKIN_REACH);
    expect(box.min.x).toBeCloseTo(5 - SKIN_REACH);

    // (The pose moves: the box follows the bones, not the bind pose.)
    tip.position.set(0, 1.2, 1.5);
    mesh.updateMatrixWorld(true);
    boundsOf(mesh, box);

    expect(box.max.z).toBeCloseTo(5 + 1.5 + SKIN_REACH);
  });

  it("look along each face of a point light's map as three draws it", () => {
    const projection = new THREE.PerspectiveCamera(90, 1, 0.5, 20)
      .projectionMatrix;
    const position = new THREE.Vector3(3, 2, -4);
    const into = new THREE.Matrix4();
    const along = [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
      [0, 0, 1],
      [0, 0, -1],
    ];

    along.forEach((direction, face) => {
      const matrix = cubeFaceMatrix(projection, position, face, into);
      const ahead = new THREE.Vector4(
        position.x + direction[0] * 5,
        position.y + direction[1] * 5,
        position.z + direction[2] * 5,
        1,
      ).applyMatrix4(matrix);

      // (Straight ahead is the middle of the face, in front of the eye.)
      expect(ahead.w).toBeGreaterThan(0);
      expect(ahead.x / ahead.w).toBeCloseTo(0, 5);
      expect(ahead.y / ahead.w).toBeCloseTo(0, 5);

      // (The opposite way is behind it.)
      const behind = new THREE.Vector4(
        position.x - direction[0] * 5,
        position.y - direction[1] * 5,
        position.z - direction[2] * 5,
        1,
      ).applyMatrix4(matrix);

      expect(behind.w).toBeLessThan(0);
    });
  });
});
