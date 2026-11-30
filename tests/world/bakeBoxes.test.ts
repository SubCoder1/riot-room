import * as THREE from "three";
import { describe, expect, it } from "vitest";

import { bakeBoxes, buildArena } from "../../src/world/ArenaBuilder";
import { ARENA_LAYOUT } from "../../src/world/UpperFloorMap";

/** A plain box as `bakeBoxes` takes it: a scaled unit box among the arena's own children. */
function plainBoxes(arena: THREE.Group): THREE.Mesh[] {
  const unit = arena.children.find(
    (c) => (c as THREE.Mesh).isMesh && (c as THREE.Mesh).geometry.type === "BoxGeometry",
  ) as THREE.Mesh | undefined;

  return arena.children.filter(
    (c): c is THREE.Mesh =>
      (c as THREE.Mesh).isMesh &&
      (c as THREE.Mesh).geometry === unit?.geometry &&
      c.name === "" &&
      !((c as THREE.Mesh).material as THREE.Material).transparent,
  );
}

describe("Merging the arena's plain boxes (bakeBoxes)", () => {
  const before = buildArena(ARENA_LAYOUT);
  const plain = plainBoxes(before);
  const others = before.children.filter((c) => !plain.includes(c as THREE.Mesh));
  const boxesBefore = plain.map((m) => ({
    min: new THREE.Vector3(
      m.position.x - m.scale.x / 2,
      m.position.y - m.scale.y / 2,
      m.position.z - m.scale.z / 2,
    ),
    max: new THREE.Vector3(
      m.position.x + m.scale.x / 2,
      m.position.y + m.scale.y / 2,
      m.position.z + m.scale.z / 2,
    ),
    cast: m.castShadow,
  }));
  const after = buildArena(ARENA_LAYOUT);

  bakeBoxes(after);

  const merged = after.children.filter(
    (c): c is THREE.Mesh =>
      (c as THREE.Mesh).isMesh && !!(c as THREE.Mesh).geometry.getAttribute("aWxBox"),
  );
  const left = plainBoxes(after);

  it("there are some three hundred plain boxes to merge", () => {
    expect(plain.length).toBeGreaterThan(250);
  });

  it("they become a few dozen meshes", () => {
    expect(merged.length + left.length).toBeLessThan(plain.length / 3);
  });

  it("every box is still drawn: the merged meshes hold as many boxes as were merged", () => {
    const inMerged = merged.reduce(
      (n, m) => n + m.geometry.getAttribute("position").count / 24,
      0,
    );

    expect(inMerged + left.length).toBe(plain.length);
  });

  it("everything else (named, grouped, see-through, turning) is left as it was", () => {
    // (The same number of other children, in the same order.)
    const rest = after.children.filter(
      (c) => !merged.includes(c as THREE.Mesh) && !left.includes(c as THREE.Mesh),
    );

    expect(rest.map((c) => c.name)).toEqual(others.map((c) => c.name));
  });

  it("covers exactly the same space, box for box", () => {
    const corners = new Set(
      boxesBefore.map(
        (b) =>
          `${b.min.x.toFixed(3)},${b.min.y.toFixed(3)},${b.min.z.toFixed(3)}|${b.max.x.toFixed(3)},${b.max.y.toFixed(3)},${b.max.z.toFixed(3)}`,
      ),
    );
    const found = new Set<string>();

    for (const mesh of [...merged]) {
      const position = mesh.geometry.getAttribute("position");

      for (let b = 0; b < position.count / 24; b++) {
        const box = new THREE.Box3();

        for (let i = 0; i < 24; i++) {
          box.expandByPoint(new THREE.Vector3().fromBufferAttribute(position, b * 24 + i));
        }

        found.add(
          `${box.min.x.toFixed(3)},${box.min.y.toFixed(3)},${box.min.z.toFixed(3)}|${box.max.x.toFixed(3)},${box.max.y.toFixed(3)},${box.max.z.toFixed(3)}`,
        );
      }
    }

    for (const mesh of left) {
      found.add(
        `${(mesh.position.x - mesh.scale.x / 2).toFixed(3)},${(mesh.position.y - mesh.scale.y / 2).toFixed(3)},${(mesh.position.z - mesh.scale.z / 2).toFixed(3)}|${(mesh.position.x + mesh.scale.x / 2).toFixed(3)},${(mesh.position.y + mesh.scale.y / 2).toFixed(3)},${(mesh.position.z + mesh.scale.z / 2).toFixed(3)}`,
      );
    }

    expect([...found].sort()).toEqual([...corners].sort());
  });

  it("each vertex carries its own box's wear: its height above the box's foot, and edge 0 on a plain box", () => {
    for (const mesh of merged) {
      const position = mesh.geometry.getAttribute("position");
      const wear = mesh.geometry.getAttribute("aWxBox");

      for (let b = 0; b < position.count / 24; b++) {
        let bottom = Infinity;

        for (let i = 0; i < 24; i++) {
          bottom = Math.min(bottom, position.getY(b * 24 + i));
        }

        for (let i = 0; i < 24; i++) {
          const v = b * 24 + i;

          expect(wear.getX(v)).toBe(0);
          expect(wear.getY(v)).toBeCloseTo(position.getY(v) - bottom, 4);
        }
      }
    }
  });

  it("a weathered material is drawn in its twin that reads the wear from the vertices", () => {
    for (const mesh of merged) {
      const material = mesh.material as THREE.MeshStandardMaterial;

      if (material.userData.weathered) {
        expect(material.defines?.WX_BAKED_BOX).toBe("");
        expect(material.customProgramCacheKey()).toContain("|bakedBox");
      }
    }
  });

  it("shadows are cast and received as before", () => {
    const castBefore = boxesBefore.filter((b) => b.cast).length;
    const castAfter =
      merged
        .filter((m) => m.castShadow)
        .reduce((n, m) => n + m.geometry.getAttribute("position").count / 24, 0) +
      left.filter((m) => m.castShadow).length;

    expect(castAfter).toBe(castBefore);
  });
});
