import * as THREE from "three";
import { describe, expect, it } from "vitest";

import { FireZoneView } from "../../src/vfx/FireZoneView";
import { SMOKE_CONFIG } from "../../src/combat/SmokeConfig";
import { SmokeCloudView } from "../../src/vfx/SmokeCloudView";
import { SmokeSystem } from "../../src/combat/Smoke";

/**
 * Things first drawn mid-game must already be in the scene (hidden), with
 * the same shader variant they will use, so the first use compiles nothing.
 */
describe("First use does not stall the frame", () => {
  it("the fire's flame meshes have their colour buffer from the start", () => {
    const view = new FireZoneView();
    const meshes: THREE.InstancedMesh[] = [];

    view.group.traverse((object) => {
      if ((object as THREE.InstancedMesh).isInstancedMesh) {
        meshes.push(object as THREE.InstancedMesh);
      }
    });

    // Flames and cores of every pooled fire carry per-tongue colour.
    const coloured = meshes.filter((m) => m.instanceColor !== null);

    expect(coloured.length).toBeGreaterThanOrEqual(2);
    expect(coloured.length).toBe(Math.floor((meshes.length * 2) / 3));
  });

  it("new smoke clouds share a few wall tests a frame, their bodies first", () => {
    // A part is at most 24 line tests, and 12 parts are placed in a frame.
    const MOST = 12 * 24;
    const smoke = new SmokeSystem();
    const view = new SmokeCloudView(smoke);
    const camera = new THREE.PerspectiveCamera();
    let tests = 0;

    view.reach = () => {
      tests++;

      return 1;
    };
    camera.position.set(0, 1.6, -30);

    for (const x of [-12, 0, 12]) {
      smoke.emit("thrower", new THREE.Vector3(x, 0, 0)).age = 2;
    }

    const frame = (): number => {
      const before = tests;

      view.update(camera, 0);

      return tests - before;
    };
    const bodies = (): number =>
      view.group.children.filter(
        (c) =>
          c.visible &&
          c instanceof THREE.Mesh &&
          !(c.geometry instanceof THREE.InstancedBufferGeometry),
      ).length;

    expect(frame()).toBeLessThanOrEqual(MOST);
    expect(frame()).toBeLessThanOrEqual(MOST);
    // Two frames in, every cloud has all six of its bodies.
    expect(bodies()).toBe(3 * 6);

    // 3 clouds of 96 parts at 12 a frame: all placed by the 24th, then no more.
    for (let n = 2; n < 24; n++) {
      expect(frame()).toBeLessThanOrEqual(MOST);
    }

    expect(frame()).toBe(0);
    view.dispose();
  });

  it("the smoke view builds every cloud it can need ahead of time, hidden", () => {
    const view = new SmokeCloudView(new SmokeSystem());
    const parts = view.group.children.filter((c) => c.name === "smoke-slot");
    const sprites = parts.filter((c) => c instanceof THREE.Sprite);

    // A cloud is its puffs, a flash and its bodies, for each cloud there can be.
    expect(parts.length).toBe(SMOKE_CONFIG.SMOKE_MAX_CLOUDS * 8);
    // ...and each cloud's puffs are one draw, not one per puff.
    expect(
      parts.filter(
        (c) =>
          c instanceof THREE.Mesh &&
          c.geometry instanceof THREE.InstancedBufferGeometry,
      ),
    ).toHaveLength(SMOKE_CONFIG.SMOKE_MAX_CLOUDS);
    expect(parts.every((c) => !c.visible)).toBe(true);
    // An additive flash, as a cloud's is (the puffs blend normally).
    const blends = sprites.map(
      (c) => (c as THREE.Sprite).material.blending as THREE.Blending,
    );

    expect(blends).toContain(THREE.AdditiveBlending);
    view.dispose();
  });
});
