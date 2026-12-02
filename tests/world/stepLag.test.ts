import { describe, expect, it } from "vitest";

import type { InputManager } from "../../src/input/InputManager";
import { Player } from "../../src/player/Player";
import { ArenaCollision } from "../../src/world/ArenaCollision";
import { MapBuilder } from "../../src/world/MapParts";
import { EAST, FakeInput } from "./playerHarness";

/** A flat floor with a 15 cm step up from x 1 eastward. */
function stepWorld(): ArenaCollision {
  const map = new MapBuilder(20, 20);

  map.createFloorSection(
    "floor",
    { minX: -10, maxX: 10, minZ: -10, maxZ: 10 },
    0,
  );
  map.createFloorSection("step", { minX: 1, maxX: 6, minZ: -3, maxZ: 3 }, 0.15);

  return new ArenaCollision(map.build());
}

function standing(dt: number) {
  const player = new Player();
  const input = new FakeInput();

  player.setWorld(stepWorld());
  player.teleport(-2, 0, 0);
  input.yaw = EAST;

  const run = (seconds: number, onFrame?: () => void): void => {
    for (let t = 0; t < seconds; t += dt) {
      player.update(dt, input as unknown as InputManager);
      onFrame?.();
    }
  };

  return { player, input, run };
}

describe("The drawn body's step smoothing (stepLag)", () => {
  // At long frames gravity's sag on a body standing still (g dt^2) is more
  // than a centimetre: it must never be read as a step up, or the drawn body
  // and the head-mounted camera shake while idle.
  for (const fps of [144, 60, 45, 30, 20]) {
    it(`stays at rest while standing still at ${fps} fps`, () => {
      const { player, run } = standing(1 / fps);
      let worst = 0;

      run(3, () => {
        worst = Math.max(worst, Math.abs(player.stepLag));
      });

      expect(worst).toBe(0);
      expect(player.isGrounded).toBe(true);
    });
  }

  it("still trails a real step up, then settles", () => {
    for (const fps of [60, 30]) {
      const { player, input, run } = standing(1 / fps);
      let most = 0;

      input.keys.add("KeyW");
      run(1.2, () => {
        most = Math.max(most, player.stepLag);
      });
      input.keys.clear();
      run(1.5);

      // It went up the 15 cm step, the drawn feet trailed, then caught up.
      expect(player.position.y - player.eyeHeight).toBeCloseTo(0.15, 2);
      expect(most).toBeGreaterThan(0.08);
      expect(most).toBeLessThan(0.2);
      expect(Math.abs(player.stepLag)).toBeLessThan(1e-3);
    }
  });
});
