import * as THREE from "three";
import { describe, expect, it } from "vitest";

import { CombatSystem } from "../../src/combat/CombatSystem";
import { ProjectileSystem } from "../../src/combat/Projectiles";
import {
  GRENADE_PROFILE,
  impactInStep,
  type ThrowBody,
  type ThrowImpact,
  type ThrowWorld,
} from "../../src/combat/ThrowableFlight";
import { ArenaCollision } from "../../src/world/ArenaCollision";
import { CHAMBER_FLOOR } from "../../src/world/RuinsChamber";
import { LAB_TUBE, labGlassGone, tubeFrame } from "../../src/world/VenomLab";

const world = new ArenaCollision();
const T = LAB_TUBE;
const B = T.breach;
/** World height of a point `y` metres up the tube's glass. */
const up = (y: number): number => CHAMBER_FLOOR + T.base + y;
/** A point at angle `a`, `r` from the tube's axis, `y` up its glass. */
const at = (a: number, r: number, y: number): [number, number, number] => [
  T.x + Math.cos(a) * r,
  up(y),
  T.z + Math.sin(a) * r,
];
const clear = (
  a: [number, number, number],
  b: [number, number, number],
): number => world.segmentClearFraction(...a, ...b);

describe("The burst containment tube's barrier", () => {
  it("lets a throw in through the breach, to the tube's middle", () => {
    // Straight in through the middle of the hole, at chest and knee height.
    for (const y of [1.3, 0.9]) {
      expect(labGlassGone(B, y)).toBe(true);
      expect(clear(at(B, 2.5, y), at(B, 0, y))).toBe(1);
    }
  });

  it("stops it at the whole glass behind: nothing breaks out at the back", () => {
    for (const y of [0.8, 1.3, 1.9]) {
      // From the middle out through the back, and from behind in.
      expect(clear(at(B, 0, y), at(B + Math.PI, 2.5, y))).toBeLessThan(1);
      expect(clear(at(B + Math.PI, 2.5, y), at(B, 0, y))).toBeLessThan(1);
      // The whole way through, in at the breach and out at the back.
      expect(clear(at(B, 2.5, y), at(B + Math.PI, 2.5, y))).toBeLessThan(1);
    }
  });

  it("stops it at the glass over the breach, the plinth and the cap", () => {
    const high = T.top - T.base - 0.3;

    expect(labGlassGone(B, high)).toBe(false);
    expect(clear(at(B, 2.5, high), at(B, 0, high))).toBeLessThan(1);
    // Down into the plinth, and up through the cap.
    expect(clear(at(B, 0, 1.0), at(B, 0, -0.3))).toBeLessThan(1);
    expect(clear(at(B, 0, 2.0), at(B, 0, T.top - T.base + 0.15))).toBeLessThan(1);
  });

  it("leaves the frame in step with the drawn holes, and the drum solid to a body", () => {
    const parts = tubeFrame();

    // The plinth, the cap and many shell parts, none in the breach's middle.
    expect(parts.length).toBeGreaterThan(30);

    const inBreach = parts.filter((p) => {
      const [x, , z] = at(B, T.r, 0);

      return (
        x >= p.minX &&
        x <= p.maxX &&
        z >= p.minZ &&
        z <= p.maxZ &&
        p.minY < T.base + 1.3 &&
        p.maxY > T.base + 1.3
      );
    });

    expect(inBreach).toEqual([]);

    // A body cannot step into it, through the breach or anywhere.
    const [x, , z] = at(B, 0.3, 0);

    expect(world.isBlocked(x, z, CHAMBER_FLOOR, 0.3)).toBe(true);
  });
});

describe("A thrown grenade at the burst tube (simulated)", () => {
  const throwWorld: ThrowWorld = {
    clearFraction: (a, b) =>
      world.segmentClearFraction(a.x, a.y, a.z, b.x, b.y, b.z),
    surfaceY: (x, z, fromY) => world.groundHeight(x, z, fromY),
    groundY: (x, z) => world.groundBase(x, z),
  };
  /** Where a throw from `side` (an angle round the tube) goes, step by step. */
  const flight = (side: number): Array<{ along: number; r: number; y: number }> => {
    const projectiles = new ProjectileSystem(new CombatSystem(), throwWorld);
    const [ox, oy, oz] = at(side, 2.6, 1.3);
    const dir = new THREE.Vector3(T.x - ox, -0.1, T.z - oz).normalize();
    const item = projectiles.throwProjectile(
      "smoke",
      "test",
      new THREE.Vector3(ox, oy, oz),
      dir,
    );
    const path: Array<{ along: number; r: number; y: number }> = [];

    for (let k = 0; k < 120; k++) {
      projectiles.update(1 / 60);

      const dx = item.position.x - T.x;
      const dz = item.position.z - T.z;

      path.push({
        // How far past the axis, away from where it was thrown from.
        along: -(dx * Math.cos(side) + dz * Math.sin(side)),
        r: Math.hypot(dx, dz),
        y: item.position.y,
      });
    }

    return path;
  };

  it("goes in through the breach and stays in: never out past the glass behind", () => {
    const path = flight(B);

    expect(path.some((p) => p.r < T.r - 0.15)).toBe(true);
    expect(Math.max(...path.map((p) => p.along))).toBeLessThan(T.r + 0.05);
  });

  it("thrown at the whole glass from behind, never gets in", () => {
    const path = flight(B + Math.PI);

    expect(Math.min(...path.map((p) => p.r))).toBeGreaterThan(T.r - 0.12);
  });
});

describe("Thrown things over the sunk chamber", () => {
  const throwWorld: ThrowWorld = {
    clearFraction: (a, b) =>
      world.segmentClearFraction(a.x, a.y, a.z, b.x, b.y, b.z),
    groundY: (x, z) => world.groundBase(x, z),
  };

  it("fall to the chamber's floor, not the old ground's level", () => {
    // Open floor in the hall, between its columns.
    const x = 23.6;
    const z = -1.5;
    const body: ThrowBody = {
      position: new THREE.Vector3(x, 0.05, z),
      velocity: new THREE.Vector3(0, -3, 0),
      travelled: 0,
      profile: GRENADE_PROFILE,
    };
    const before = new THREE.Vector3(x, 0.15, z);
    const out: ThrowImpact = { point: new THREE.Vector3(), fraction: 0 };

    // A step down through the old ground's height: no impact there.
    expect(impactInStep(before, body, throwWorld, out)).toBe(false);

    // A step down onto the chamber's floor: it lands on it.
    before.set(x, CHAMBER_FLOOR + 0.3, z);
    body.position.set(x, CHAMBER_FLOOR - 0.05, z);
    expect(impactInStep(before, body, throwWorld, out)).toBe(true);
    expect(out.point.y).toBeCloseTo(
      CHAMBER_FLOOR + GRENADE_PROFILE.radius,
      5,
    );
  });
});
