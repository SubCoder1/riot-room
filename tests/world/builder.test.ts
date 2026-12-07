import {
  ARMORY_VENT_HATCHES,
  fixedVentBlocks,
} from "../../src/world/ArmoryVent";
import * as THREE from "three";
import { describe, expect, it } from "vitest";

import { buildArena, createLadder } from "../../src/world/ArenaBuilder";
import { PERIMETER_WALL_HEIGHT, ROOF_HIGH } from "../../src/world/ArenaLayout";
import { CEILING_SLAB_MESHES } from "../../src/world/CeilingSlabMesh";
import { PILE_TILE } from "../../src/world/PileMeshes";
import { ARENA_LAYOUT } from "../../src/world/UpperFloorMap";
import { rawSurfaceFor } from "../../src/world/materials/WallSurfaces";
import { ventBlocks } from "../../src/world/Vents";

function meshes(root: THREE.Object3D): THREE.Mesh[] {
  const found: THREE.Mesh[] = [];

  root.traverse((child) => {
    if (child instanceof THREE.Mesh) found.push(child);
  });

  return found;
}

describe("Arena meshes", () => {
  const arena = buildArena(ARENA_LAYOUT);
  const all = meshes(arena);
  const broken =
    (ARENA_LAYOUT.brokenConcrete?.length ?? 0) +
    (ARENA_LAYOUT.brokenSlabs?.length ?? 0);
  // Floors drawn as boxes (a broken slab's are collision only).
  const drawnPlatforms = ARENA_LAYOUT.platforms.filter((p) => !p.hidden);
  /**
   * Which merged mesh a piece is drawn in: bags, bricks, boards, rocks and
   * slabs share one material and one mesh; chunks, pipes and cables have theirs,
   * and so does masonry seen close (cast concrete apart from the rest).
   */
  const drawnAs = (e: { shape: string; finish?: string }): string => {
    if (e.finish) {
      return ["clay", "mortar", "dust"].includes(e.finish) ? "masonry" : "cast";
    }

    return e.shape === "chunk" || e.shape === "pipe" || e.shape === "cable"
      ? e.shape
      : "piece";
  };
  // The piles are merged meshes, one for each of those in each square of the
  // map (PILE_TILE) a piece stands in. A pile the game animates (a generator)
  // has its own meshes: one for each of those, not cut into squares.
  const pileMeshes =
    new Set(
      ARENA_LAYOUT.piles
        .filter((p) => !p.animated)
        .flatMap((p) =>
          p.elements.map(
            (e) =>
              `${drawnAs(e)}@${Math.floor((p.x + e.x) / PILE_TILE)},${Math.floor((p.z + e.z) / PILE_TILE)}`,
          ),
        ),
    ).size +
    ARENA_LAYOUT.piles
      .filter((p) => p.animated)
      .reduce((n, p) => n + new Set(p.elements.map(drawnAs)).size, 0);

  it("builds the floor, the perimeter walls, every solid, every roof and lintel, and every ladder", () => {
    const steps = ARENA_LAYOUT.stairs.reduce((n, s) => n + s.steps, 0);
    const ladderParts = ARENA_LAYOUT.ladders.reduce(
      (n, ladder) => n + meshes(createLadder(ladder)).length,
      0,
    );
    const expected =
      1 + // the arena floor (one merged mesh with a hole under each grate)
      4 +
      drawnPlatforms.length +
      (CEILING_SLAB_MESHES - 1) + // the wooden slab is drawn in several meshes
      ARENA_LAYOUT.walls.filter((w) => !w.hidden).length +
      broken + // each broken column, wall end or crater: one mesh
      pileMeshes +
      ARENA_LAYOUT.curves.length + // a wavy-topped barrier is one mesh
      (ARENA_LAYOUT.decals.length > 0 ? 1 : 0) + // every floor mark, merged
      (ARENA_LAYOUT.panes.length > 0 ? 1 : 0) + // the slanted glass, merged
      ARENA_LAYOUT.ramps.length +
      steps +
      ARENA_LAYOUT.pillars.length +
      ARENA_LAYOUT.overheads.length +
      1 + // the structural steel, merged into one mesh
      3 + // the vents: floor and walls of the ground network, floor of the upper
      ventBlocks(ARENA_LAYOUT.vents).length + // ...then a block of grating each
      ventBlocks(ARENA_LAYOUT.upperVents).length +
      2 + // the dark lining of the upper vents' cut floors
      ladderParts;

    expect(all).toHaveLength(expected);
  });

  it("is lightweight: meshes share one box and a handful of materials", () => {
    const geometries = new Set(all.map((m) => m.geometry));
    const materials = new Set(
      all.flatMap((m) => (Array.isArray(m.material) ? m.material : [m.material])),
    );

    // One box, the two tanks (one merged mesh each), the merged steel, the merged floor, the
    // vent floor and walls, a merged grate each, and a wedge per ramp.
    expect(geometries.size).toBe(
      7 +
        ventBlocks(ARENA_LAYOUT.vents).length +
        ventBlocks(ARENA_LAYOUT.upperVents).length +
        1 + // the upper network's floor (its walls are the cut floor)
        2 + // the north and south wings, cut round the upper grating
        2 + // ...and the dark lining of their tunnels
        ARMORY_VENT_HATCHES.length + // each Armory vent hatch's grille (one merged mesh)
        fixedVentBlocks().length + // and each fixed grating of the vent row
        pileMeshes + // bags, bricks, planks, chunks: one merged mesh each
        ARENA_LAYOUT.curves.length + // a geometry per wavy-topped barrier
        (ARENA_LAYOUT.decals.length > 0 ? 1 : 0) + // the floor marks
        (ARENA_LAYOUT.panes.length > 0 ? 1 : 0) + // the slanted glass
        ARENA_LAYOUT.ramps.length +
        broken + // a geometry per piece of broken concrete
        CEILING_SLAB_MESHES, // the wooden slab's merged parts
    );
    // ...plus the two piece materials and the one for the floor marks, and the
    // two grains of the masonry seen close (clay, cast concrete).
    expect(materials.size).toBeLessThanOrEqual(44);
  });

  it("floors (and only floors) are concrete, from a few shared materials and textures", () => {
    const floorIds = new Set(
      drawnPlatforms
        .filter((p) => (p.role ?? "floor") === "floor")
        .map((p) => `${p.minX},${p.maxX},${p.minZ},${p.maxZ}`),
    );
    const concrete = all.filter((m) =>
      /^FloorConcrete/.test((m.material as THREE.Material).name),
    );
    const variants = new Set(concrete.map((m) => m.material));
    const maps = new Set(
      concrete.map((m) => (m.material as THREE.MeshStandardMaterial).map),
    );

    // The ground slab plus every floor section; nothing else is concrete.
    expect(concrete).toHaveLength(1 + floorIds.size);
    expect(variants.size).toBeLessThanOrEqual(3);
    // Three complementary texture sets, so neighbours never show the same marks.
    expect(maps.size).toBeLessThanOrEqual(3);

    for (const mesh of concrete) {
      const material = mesh.material as THREE.MeshStandardMaterial;

      expect(material.roughness).toBeGreaterThanOrEqual(0.8);
      expect(material.roughness).toBeLessThanOrEqual(0.95);
      expect(material.metalness).toBe(0);
      expect(material.emissive.getHex()).toBe(0);
      expect(material.color.getHex()).not.toBe(0);
    }

    // Roofs keep their own look.
    const roof = ARENA_LAYOUT.platforms.find((p) => p.role === "roof")!;
    const roofMesh = all.find(
      (m) =>
        Math.abs(m.position.x - (roof.minX + roof.maxX) / 2) < 1e-6 &&
        Math.abs(m.position.z - (roof.minZ + roof.maxZ) / 2) < 1e-6 &&
        !/^FloorConcrete/.test((m.material as THREE.Material).name),
    );

    expect(roofMesh).toBeDefined();
  });

  it("brick is an accent: a few old rooms, 2 shared materials, one texture set, concrete floors untouched", () => {
    const bricks = all.filter((m) =>
      /^Brick/.test((m.material as THREE.Material).name),
    );
    const materials = new Set(bricks.map((m) => m.material));
    const maps = new Set(
      bricks.map((m) => (m.material as THREE.MeshStandardMaterial).map),
    );

    expect(bricks.length).toBeGreaterThan(20);
    expect(bricks.length).toBeLessThan(all.length * 0.2);
    expect(materials.size).toBeLessThanOrEqual(2);
    expect(maps.size).toBe(1);

    for (const mesh of bricks) {
      const material = mesh.material as THREE.MeshStandardMaterial;

      expect(material.metalness).toBe(0);
      expect(material.roughness).toBeLessThanOrEqual(1);
      expect(material.emissive.getHex()).toBe(0);
      expect(material.map?.image.width).toBeLessThanOrEqual(1024);
    }

    // The control room keeps its own wall, and the floors stay concrete.
    const control = ARENA_LAYOUT.walls.filter((w) =>
      w.id.startsWith("room-spawn-nw-wall"),
    );

    expect(control.length).toBeGreaterThan(0);
    expect(
      all.filter((m) =>
        /^FloorConcrete/.test((m.material as THREE.Material).name),
      ).length,
    ).toBeGreaterThan(10);
  });

  it("every wall is brick (the accent) or painted concrete: 3 shared materials, one texture set, matte", () => {
    // (A broken piece's outer faces are in its wall's material, its broken
    // faces in the fractured core: the first of its two.)
    const outer = (m: THREE.Mesh): THREE.Material =>
      Array.isArray(m.material) ? m.material[0] : m.material;
    const painted = all.filter((m) => /^PaintedConcrete/.test(outer(m).name));
    const bricks = all.filter((m) => /^Brick/.test(outer(m).name));
    const materials = new Set(painted.map(outer));
    const maps = new Set(
      painted.map((m) => (outer(m) as THREE.MeshStandardMaterial).map),
    );
    // Drawn walls: the boxes, and the broken pieces drawn in their place.
    const wallCount =
      ARENA_LAYOUT.walls.filter(
        (w) => (w.role ?? "floor") === "wall" && !w.hidden,
      ).length + (ARENA_LAYOUT.brokenConcrete?.length ?? 0);

    // The unfinished rooftop walls are exposed blockwork, not painted.
    const raw = ARENA_LAYOUT.walls.filter(
      (w) =>
        (w.role ?? "floor") === "wall" &&
        !w.hidden &&
        rawSurfaceFor(w.id) !== null,
    ).length;

    // Every wall piece (the wall over each door included) and the four perimeter walls.
    expect(painted.length + bricks.length + raw).toBe(wallCount + 4);
    // (Painted concrete is the main finish; walling up a door moved the mix by a piece or two.)
    expect(painted.length).toBeGreaterThanOrEqual(bricks.length - 2);
    expect(materials.size).toBeLessThanOrEqual(3);
    expect(maps.size).toBeLessThanOrEqual(3);

    for (const mesh of painted) {
      const material = outer(mesh) as THREE.MeshStandardMaterial;

      expect(material.metalness).toBe(0);
      expect(material.emissive.getHex()).toBe(0);
      expect(material.roughnessMap).not.toBeNull();
      expect(material.map?.image.width).toBeLessThanOrEqual(1024);
    }
  });

  it("structural steel is one mesh, one matte-metal material, with every member kept by id", () => {
    const steel = all.filter((m) => m.name === "SteelStructure");

    expect(steel).toHaveLength(1);

    const material = steel[0].material as THREE.MeshStandardMaterial;

    expect(material.roughness).toBeGreaterThanOrEqual(0.65);
    expect(material.roughness).toBeLessThanOrEqual(0.85);
    expect(material.metalness).toBeGreaterThanOrEqual(0.35);
    expect(material.metalness).toBeLessThanOrEqual(0.65);
    expect(material.emissive.getHex()).toBe(0);
    expect(steel[0].userData.members).toHaveLength(ARENA_LAYOUT.steel.length);
    expect(ARENA_LAYOUT.steel.length).toBeGreaterThan(40);
    expect(ARENA_LAYOUT.steel.length).toBeLessThan(400);

    const solid = ARENA_LAYOUT.steel.filter((m) => m.solid);

    expect(solid.length).toBeGreaterThan(0);
    // Only the columns are solid.
    expect(solid.every((m) => m.kind === "column")).toBe(true);
  });

  it("floating slabs in the open stand on posts that meet their undersides, and the service corridor is roofed end to end", () => {
    const posts = (prefix: string) =>
      ARENA_LAYOUT.steel.filter((m) => m.id.startsWith(prefix) && m.solid);
    const slab = (id: string) =>
      ARENA_LAYOUT.platforms.find((p) => p.id === id)!;

    for (const [prefix, id] of [
      ["steel-post-south", "balcony-south"],
      ["steel-post-maintenance", "platform-maintenance"],
      ["steel-post-nw", "balcony-nw"],
    ] as const) {
      const found = posts(prefix);
      const platform = slab(id);

      expect(found.length, prefix).toBeGreaterThanOrEqual(2);

      for (const post of found) {
        // From the ground to the slab's underside, under the slab.
        expect(post.from[1]).toBe(0);
        expect(post.to[1]).toBeCloseTo(platform.bottom!);
        expect(post.to[0]).toBeGreaterThan(platform.minX);
        expect(post.to[0]).toBeLessThan(platform.maxX);
        expect(post.to[2]).toBeGreaterThan(platform.minZ);
        expect(post.to[2]).toBeLessThan(platform.maxZ);
      }
    }

    const corridor = ARENA_LAYOUT.platforms.filter((p) =>
      p.id.startsWith("roof-corridor-nw"),
    );

    // One unbroken slab: the ladder that opened it is gone.
    expect(corridor).toHaveLength(1);
    expect(ARENA_LAYOUT.ladders.some((l) => l.id === "secret-corridor")).toBe(
      false,
    );
  });

  it("the big north overlook slab stands on a few posts, not on none", () => {
    const slab = ARENA_LAYOUT.platforms.find((p) => p.id === "balcony-north")!;
    const posts = ARENA_LAYOUT.steel.filter(
      (m) => m.id.startsWith("steel-post-north") && m.solid,
    );

    expect(posts.length).toBeGreaterThanOrEqual(3);

    for (const post of posts) {
      expect(post.from[1]).toBe(0);
      expect(post.to[1]).toBeCloseTo(slab.bottom!);
      expect(post.to[0]).toBeGreaterThan(slab.minX);
      expect(post.to[0]).toBeLessThan(slab.maxX);
      expect(post.to[2]).toBeGreaterThan(slab.minZ);
      expect(post.to[2]).toBeLessThan(slab.maxZ);
    }

    // Posts along the open edge are no more than ~5.5 m apart.
    const front = posts
      .filter((m) => m.to[2] > -9)
      .map((m) => m.to[0])
      .sort((a, b) => a - b);

    for (let i = 1; i < front.length; i++) {
      expect(front[i] - front[i - 1]).toBeLessThan(5.5);
    }
  });

  it("the whole 64 x 48 m map is ringed by the perimeter wall and open to the sky", () => {
    arena.updateMatrixWorld(true);

    const box = new THREE.Box3().setFromObject(arena);

    expect(box.max.y).toBeGreaterThanOrEqual(PERIMETER_WALL_HEIGHT);
    expect(box.max.y).toBeLessThanOrEqual(17);
    expect(box.max.x).toBeGreaterThanOrEqual(32);
    expect(box.min.x).toBeLessThanOrEqual(-32);
    expect(box.max.z).toBeGreaterThanOrEqual(24);
    expect(box.min.z).toBeLessThanOrEqual(-24);
  });

  it("the perimeter wall is much taller than the highest roof you can stand on", () => {
    expect(PERIMETER_WALL_HEIGHT).toBeGreaterThanOrEqual(ROOF_HIGH + 2);
  });

  it("a wall on a floor is drawn from the floor up, not from the ground", () => {
    const wall = ARENA_LAYOUT.walls.find(
      (w) => w.id === "room-switch-wall-s-2",
    )!;
    const mesh = all.find(
      (m) =>
        Math.abs(m.position.x - (wall.minX + wall.maxX) / 2) < 1e-6 &&
        Math.abs(m.position.z - (wall.minZ + wall.maxZ) / 2) < 1e-6 &&
        Math.abs(m.position.y - ((wall.base ?? 0) + wall.height) / 2) < 0.02,
    )!;

    expect(mesh).toBeDefined();
    // The top is exact; the underside reaches a hair into the floor, to close the seam.
    expect(mesh.position.y + mesh.scale.y / 2).toBeCloseTo(wall.height);
    expect(mesh.scale.y).toBeGreaterThanOrEqual(wall.height - (wall.base ?? 0));
    expect(mesh.scale.y).toBeLessThan(wall.height - (wall.base ?? 0) + 0.02);
  });

  it("a ladder is drawn from the ground to a metre above its top", () => {
    for (const ladder of ARENA_LAYOUT.ladders) {
      const box = new THREE.Box3().setFromObject(createLadder(ladder));

      expect(box.min.y).toBeLessThanOrEqual(ladder.bottomY + 0.05);
      expect(box.max.y).toBeGreaterThanOrEqual(ladder.topY + 0.9);
    }
  });
});
