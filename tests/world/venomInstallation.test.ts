import * as THREE from "three";
import { describe, expect, it } from "vitest";

import { VenomVessels } from "../../src/vfx/VenomVessels";
import { RACK_VENOM_TUBE } from "../../src/world/RuinsChamber";
import { ARENA_LAYOUT } from "../../src/world/UpperFloorMap";
import {
  VENOM_SKID,
  VENOM_TANK,
  VENOM_VAPOUR_JOINTS,
  VENOM_VESSELS,
} from "../../src/world/VenomStore";

describe("The Ruins' Venom installation", () => {
  it("keeps to the north wall's strip, out of the open middle of the extension", () => {
    const boxes = ARENA_LAYOUT.walls.filter((w) =>
      w.id.startsWith("fittings-ruins-venom-store"),
    );

    expect(boxes.length).toBe(4);

    for (const b of boxes) {
      // Against the wall (z -7.2) and no deeper into the room than z -6.1.
      expect(b.minZ).toBeGreaterThan(-7.25);
      expect(b.maxZ).toBeLessThan(-6.1);
      expect(b.minX).toBeGreaterThan(28.2);
      expect(b.maxX).toBeLessThan(34.0);
    }

    // The vessels stand on the skid, the tank beside them.
    for (const v of VENOM_VESSELS) {
      expect(v.x - v.r).toBeGreaterThan(VENOM_SKID.x0);
      expect(v.x + v.r).toBeLessThan(VENOM_SKID.x1);
    }
    expect(VENOM_TANK.x + VENOM_TANK.d / 2).toBeLessThan(VENOM_SKID.x0);
  });

  it("boils: bubbles rise, big ones break the surface, vapour comes now and then", () => {
    const view = new VenomVessels();
    const bubbles = view.group.children.find(
      (c): c is THREE.InstancedMesh => c instanceof THREE.InstancedMesh,
    )!;
    const heightOf = (i: number): number => {
      const m = new THREE.Matrix4();

      bubbles.getMatrixAt(i, m);

      return new THREE.Vector3().setFromMatrixPosition(m).y;
    };

    view.update(2);

    const before = heightOf(3);
    let litOnce = false;
    let vapourOnce = false;

    for (let k = 0; k < 600; k++) {
      view.update(1 / 30);
      litOnce ||= view.light.intensity > 0;
      vapourOnce ||= view.group.children.some(
        (c) =>
          c.name === "generator-smoke" &&
          c.children.some(
            (p) =>
              (p as THREE.Points).geometry.drawRange.count > 0 &&
              (p as THREE.Points).geometry.drawRange.count < Infinity,
          ),
      );
    }

    // Every bubble stays inside its vessel's fluid (the processing corner's
    // two, and the intact tube on the storage bay's rack).
    const top = Math.max(
      ...[...VENOM_VESSELS, RACK_VENOM_TUBE].map(
        (v) => v.base + v.height * v.fill + 0.05,
      ),
    );

    for (let i = 0; i < bubbles.count; i++) {
      expect(heightOf(i)).toBeLessThan(top);
    }

    expect(heightOf(3)).not.toBe(before);
    expect(litOnce).toBe(true);
    expect(vapourOnce).toBe(true);
    expect(VENOM_VAPOUR_JOINTS.length).toBeGreaterThan(0);
    // A dim fill light without shadows (the shadow budget is untouched).
    expect(view.light.castShadow).toBe(false);
    expect(view.light.intensity).toBeLessThan(3);

    view.dispose();
  });
});
