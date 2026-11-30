import * as THREE from "three";
import { describe, expect, it } from "vitest";

import { createArenaFloor } from "../../src/world/ArenaBuilder";
import { ARENA_LAYOUT } from "../../src/world/UpperFloorMap";

describe("The ground floor's slab round the sunk Ruins chamber", () => {
  it("leaves nothing of the old slab standing inside a sunk floor (no sliver where two meet)", () => {
    const floor = createArenaFloor(ARENA_LAYOUT);
    const sunk = ARENA_LAYOUT.sunkenFloors ?? [];
    const v = new THREE.Vector3();
    const stray: string[] = [];

    expect(sunk.length).toBeGreaterThan(1);

    floor.updateMatrixWorld(true);
    floor.traverse((o) => {
      const mesh = o as THREE.Mesh;

      if (!mesh.isMesh) return;

      const position = mesh.geometry.getAttribute("position");
      const index = mesh.geometry.getIndex();
      const corners = index ? index.count : position.count;
      const a = new THREE.Vector3();
      const b = new THREE.Vector3();

      // Each face by its middle (a corner where solid ground meets two sunk
      // floors is fine; a face standing in the pit is not).
      for (let t = 0; t + 2 < corners; t += 3) {
        const at = (k: number): number => (index ? index.getX(t + k) : t + k);

        v.fromBufferAttribute(position, at(0));
        a.fromBufferAttribute(position, at(1));
        b.fromBufferAttribute(position, at(2));
        v.add(a).add(b).multiplyScalar(1 / 3).applyMatrix4(mesh.matrixWorld);

        // The old slab (its top at 0) where the ground is sunk: a point of
        // it inside a sunk floor, or on the line where two sunk floors meet
        // (open pit on both sides), is a face standing up out of the pit.
        if (v.y < -0.9) continue;

        const within = sunk.filter(
          (s) =>
            v.x > s.minX - 1e-4 &&
            v.x < s.maxX + 1e-4 &&
            v.z > s.minZ - 1e-4 &&
            v.z < s.maxZ + 1e-4,
        );
        const inside = within.some(
          (s) =>
            v.x > s.minX + 1e-4 &&
            v.x < s.maxX - 1e-4 &&
            v.z > s.minZ + 1e-4 &&
            v.z < s.maxZ - 1e-4,
        );
        // On a shared edge: it lies on the edges of two sunk floors and the
        // points just either side of it are sunk too.
        const onShared =
          within.length > 1 &&
          [
            [0.05, 0],
            [-0.05, 0],
            [0, 0.05],
            [0, -0.05],
          ].every(([dx, dz]) =>
            sunk.some(
              (s) =>
                v.x + dx >= s.minX &&
                v.x + dx <= s.maxX &&
                v.z + dz >= s.minZ &&
                v.z + dz <= s.maxZ,
            ),
          );

        if (inside || onShared) {
          stray.push(`${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(6)}`);
        }
      }
    });

    expect(stray.slice(0, 8)).toEqual([]);
  });
});
