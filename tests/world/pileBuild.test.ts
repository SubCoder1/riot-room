import * as THREE from "three";
import { describe, expect, it } from "vitest";

import type { PileElement } from "../../src/world/ArenaLayout";
import { PILE_RANGES, type PileRanges } from "../../src/world/PileDetail";
import { createPiles, meshVertices, TINY } from "../../src/world/PileMeshes";
import { ARENA_LAYOUT } from "../../src/world/UpperFloorMap";

function meshes(group: THREE.Object3D): THREE.Mesh[] {
  const found: THREE.Mesh[] = [];

  group.traverse((object) => {
    if ((object as THREE.Mesh).isMesh) {
      found.push(object as THREE.Mesh);
    }
  });

  return found;
}

describe("createPiles (every piece is a lean copy of its shared source)", () => {
  // (Every pile in the arena is built twice here: slow when the suite runs
  // its files in parallel, so this test gets a longer budget than the default.)
  it(
    "builds the same heaps every time: sharing a source's index changes nothing",
    { timeout: 20000 },
    () => {
      const first = meshes(createPiles(ARENA_LAYOUT));
      const second = meshes(createPiles(ARENA_LAYOUT));

      expect(first.length).toBeGreaterThan(0);
      expect(second.map((m) => m.name)).toEqual(first.map((m) => m.name));

      first.forEach((mesh, k) => {
        const other = second[k].geometry;

        expect(other.index?.count).toBe(mesh.geometry.index?.count);

        for (const name of Object.keys(mesh.geometry.attributes)) {
          const a = mesh.geometry.getAttribute(name).array;
          const b = other.getAttribute(name).array;

          expect(a.length).toBe(b.length);
          // Spot-check (a full compare of ~2 million vertices is slow).
          for (let i = 0; i < a.length; i += 997) {
            expect(a[i]).toBe(b[i]);
          }
        }
      });
    },
  );

  it("gives each merged mesh all the attributes the weathering and lighting read", () => {
    for (const mesh of meshes(createPiles(ARENA_LAYOUT))) {
      const g = mesh.geometry;

      for (const name of ["aWearA", "aWearB", "color", "normal", "position"]) {
        expect(g.getAttribute(name), name).toBeDefined();
      }

      const count = g.getAttribute("position").count;

      expect(g.getAttribute("color").count).toBe(count);
      expect(g.getAttribute("normal").count).toBe(count);
      expect(g.getAttribute("aWearA").count).toBe(count);

      if (g.index) {
        expect(g.index.count % 3).toBe(0);

        // Every index points at a vertex that exists.
        let highest = 0;

        for (let k = 0; k < g.index.count; k++) {
          highest = Math.max(highest, g.index.getX(k));
        }

        expect(highest).toBeLessThan(count);
      } else {
        expect(count % 3).toBe(0);
      }
    }
  }, 30000);
});

/** Triangles of each source shape as drawn (see PileMeshes' sources). */
const TRIANGLES: Record<string, number> = {
  bag: 360,
  brick: 12,
  plank: 68,
  chunk: 20,
  rock: 320,
  slab: 308,
  pipe: 216,
  cable: 40,
};

/** Triangles as drawn near (a tile's coarse cut, for far away, is not counted). */
function triangles(group: THREE.Object3D): number {
  let n = 0;

  for (const mesh of meshes(group)) {
    const g = mesh.geometry;
    const ranges = mesh.userData[PILE_RANGES] as PileRanges | undefined;

    n +=
      (ranges
        ? ranges.near.count
        : g.index
          ? g.index.count
          : g.getAttribute("position").count) / 3;
  }

  return n;
}

describe("createPiles (tiny pebbles and splinters drawn coarser)", () => {
  const tiny = (e: PileElement): boolean => Math.max(e.sx, e.sy, e.sz) < TINY;

  it("draws a tiny rock in 80 triangles and a tiny plank in 12, every other piece as before", () => {
    let expected = 0;
    let pebbles = 0;
    let splinters = 0;

    // (Masonry seen close has shapes of its own: see below.)
    const plain = {
      ...ARENA_LAYOUT,
      piles: ARENA_LAYOUT.piles.map((p) => ({
        ...p,
        elements: p.elements.filter((e) => !e.finish),
      })),
    };

    for (const pile of plain.piles) {
      for (const e of pile.elements) {
        let n = TRIANGLES[e.shape];

        // (A running generator's piles are left as they were.)
        if (!pile.animated && tiny(e) && e.shape === "rock") {
          n = 80;
          pebbles++;
        } else if (!pile.animated && tiny(e) && e.shape === "plank") {
          n = 12;
          splinters++;
        }

        expect(n, e.shape).toBeDefined();
        expected += n;
      }
    }

    expect(pebbles).toBeGreaterThan(0);
    expect(splinters).toBeGreaterThan(0);
    expect(triangles(createPiles(plain))).toBe(expected);
  }, 30000);

  it("keeps masonry seen close lean: a few hundred triangles a brick at most", () => {
    const pieces = ARENA_LAYOUT.piles
      .flatMap((p) => p.elements)
      .filter((e) => e.finish === "clay" || e.finish === "mortar");
    const drawn = triangles(
      createPiles({
        ...ARENA_LAYOUT,
        piles: [
          {
            ...ARENA_LAYOUT.piles[0],
            animated: false,
            elements: pieces,
          },
        ],
      }),
    );

    expect(pieces.length).toBeGreaterThan(100);
    expect(drawn / pieces.length).toBeLessThan(160);
  }, 30000);

  it("leaves a running generator's piles exactly as they were", () => {
    const group = createPiles(ARENA_LAYOUT);
    let checked = 0;

    for (const pile of ARENA_LAYOUT.piles.filter((p) => p.animated)) {
      const own = group.getObjectByName(`anim:${pile.id}`);

      expect(own, pile.id).toBeDefined();

      const full = pile.elements.reduce((n, e) => n + TRIANGLES[e.shape], 0);

      expect(triangles(own as THREE.Object3D)).toBe(full);
      checked++;
    }

    expect(checked).toBeGreaterThan(0);
  }, 30000);

  it("settles a tiny rock on the full rock, not the coarse one it is drawn as", () => {
    const pebble = ARENA_LAYOUT.piles
      .flatMap((p) => p.elements)
      .find((e) => e.shape === "rock" && tiny(e)) as PileElement;

    expect(pebble).toBeDefined();

    // The same rock (same cut, from the same place) a metre across.
    const big = { ...pebble, sx: 1, sy: 1, sz: 1 };
    const small = meshVertices(pebble) as THREE.Vector3[];
    const full = meshVertices(big) as THREE.Vector3[];

    expect(small.length).toBe(full.length);
    // Every corner of the full rock's 320 faces (a coarse one has 80).
    expect(small.length).toBe(TRIANGLES.rock * 3);
  });
});
