import * as THREE from "three";
import { beforeAll, describe, expect, it } from "vitest";

import {
  FAR_FROM,
  NEAR_TO,
  PILE_RANGES,
  PileDetail,
  pileDetailWanted,
  type PileRanges,
} from "../../src/world/PileDetail";
import { createPiles } from "../../src/world/PileMeshes";
import { ARENA_LAYOUT } from "../../src/world/UpperFloorMap";

let group: THREE.Group;
let tiles: THREE.Mesh[];

function rangesOf(mesh: THREE.Mesh): PileRanges {
  return mesh.userData[PILE_RANGES] as PileRanges;
}

/** The box round the vertices that indices `from` to `from + count` use. */
function boxOf(mesh: THREE.Mesh, from: number, count: number): THREE.Box3 {
  const position = mesh.geometry.getAttribute("position");
  const index = mesh.geometry.index as THREE.BufferAttribute;
  const box = new THREE.Box3();
  const v = new THREE.Vector3();

  for (let i = from; i < from + count; i++) {
    box.expandByPoint(v.fromBufferAttribute(position, index.getX(i)));
  }

  return box;
}

beforeAll(() => {
  group = createPiles(ARENA_LAYOUT);
  group.updateMatrixWorld(true);
  tiles = [];
  group.traverse((object) => {
    if ((object as THREE.Mesh).isMesh && object.userData[PILE_RANGES]) {
      tiles.push(object as THREE.Mesh);
    }
  });
}, 60000);

describe("the coarse cut of a tile of heaps", () => {
  it("is on the tiles of pieces only, as a second range of the same mesh", () => {
    expect(tiles.length).toBeGreaterThan(10);

    for (const mesh of tiles) {
      const { near, far } = rangesOf(mesh);
      const total = mesh.geometry.index?.count;

      expect(mesh.name).toMatch(/^Piles-piece@/);
      expect(near.start).toBe(0);
      expect(near.count % 3).toBe(0);
      expect(far.count % 3).toBe(0);
      // (The two overlap on what is drawn the same in both, and end at the ends.)
      expect(far.start).toBeLessThanOrEqual(near.count);
      expect(far.start + far.count).toBe(total);
      expect(far.count).toBeLessThan(near.count * 0.85);
    }

    // (A running generator's heaps are drawn whole, from every distance.)
    group.traverse((object) => {
      if (object.name.startsWith("anim:")) {
        object.traverse((child) => {
          expect(child.userData[PILE_RANGES]).toBeUndefined();
        });
      }
    });
  });

  it("is well under the whole cut in triangles, over all the tiles", () => {
    let near = 0;
    let far = 0;

    for (const mesh of tiles) {
      const ranges = rangesOf(mesh);

      near += ranges.near.count;
      far += ranges.far.count;
    }

    // (Bricks, splinters and pebbles are drawn the same in both.)
    expect(far / near).toBeLessThan(0.7);
    expect(far / near).toBeGreaterThan(0.15);
  });

  it("only points at vertices that exist, and keeps each tile's outline", () => {
    for (const mesh of tiles) {
      const { near, far } = rangesOf(mesh);
      const index = mesh.geometry.index as THREE.BufferAttribute;
      let highest = 0;

      for (let i = 0; i < index.count; i++) {
        highest = Math.max(highest, index.getX(i));
      }

      expect(highest).toBeLessThan(
        mesh.geometry.getAttribute("position").count,
      );

      // (The outline: the coarse cut of each piece is inside its whole cut or
      // close to it, so the boxes round the two cuts of a tile agree.)
      const a = boxOf(mesh, near.start, near.count);
      const b = boxOf(mesh, far.start, far.count);

      for (const key of ["x", "y", "z"] as const) {
        expect(Math.abs(a.min[key] - b.min[key])).toBeLessThan(0.2);
        expect(Math.abs(a.max[key] - b.max[key])).toBeLessThan(0.2);
      }
    }
  });
});

describe("PileDetail", () => {
  const range = (mesh: THREE.Mesh): { start: number; count: number } =>
    mesh.geometry.drawRange;

  it("is on unless the address asks for it off", () => {
    expect(pileDetailWanted("")).toBe(true);
    expect(pileDetailWanted("?msaa=2")).toBe(true);
    expect(pileDetailWanted("?piledetail=off")).toBe(false);
    expect(pileDetailWanted("?x=1&piledetail=off")).toBe(false);
  });

  it("draws every tile whole until told where the eye is", () => {
    const detail = new PileDetail(group);

    expect(detail.count).toBe(tiles.length);
    expect(detail.farCount).toBe(0);

    for (const mesh of tiles) {
      expect(range(mesh)).toEqual(rangesOf(mesh).near);
    }

    detail.dispose();
  });

  it("draws a tile coarse only when all of it is far, with a gap before it is whole again", () => {
    const detail = new PileDetail(group);
    const box = new THREE.Box3().setFromObject(tiles[0]);
    const eye = new THREE.Vector3();
    const at = (distance: number): void => {
      // (Straight out from the tile's side at this distance from its nearest point.)
      eye.set(
        box.max.x + distance,
        (box.min.y + box.max.y) / 2,
        (box.min.z + box.max.z) / 2,
      );
      detail.update(eye);
    };
    const far = (): boolean =>
      range(tiles[0]).count === rangesOf(tiles[0]).far.count;

    at(FAR_FROM - 1);
    expect(far()).toBe(false);
    at(FAR_FROM + 1);
    expect(far()).toBe(true);
    expect(range(tiles[0])).toEqual(rangesOf(tiles[0]).far);
    // (Inside the gap it stays as it was.)
    at((FAR_FROM + NEAR_TO) / 2);
    expect(far()).toBe(true);
    at(NEAR_TO - 1);
    expect(far()).toBe(false);
    at((FAR_FROM + NEAR_TO) / 2);
    expect(far()).toBe(false);

    detail.dispose();
  });

  it("always gives a shadow map the whole cut, and puts the camera's back after", () => {
    const detail = new PileDetail(group);
    const mesh = tiles[0];
    const { near, far } = rangesOf(mesh);

    detail.update(new THREE.Vector3(9999, 0, 9999));
    expect(range(mesh)).toEqual(far);

    const args = [null, mesh, null, null, null, null, null] as never[];

    mesh.onBeforeShadow(...args);
    expect(range(mesh)).toEqual(near);
    mesh.onAfterShadow(...args);
    expect(range(mesh)).toEqual(far);

    detail.dispose();
    expect(range(mesh)).toEqual(near);
  });
});
