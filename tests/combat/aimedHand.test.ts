import * as THREE from "three";
import { describe, expect, it } from "vitest";

import { AimedHand } from "../../src/combat/AimedHand";
import { THROW_CONFIG } from "../../src/combat/ThrowConfig";
import { aimThrow, type ThrowWorld } from "../../src/combat/ThrowableFlight";

const eye = new THREE.Vector3(15, 1.62, -2.7);
const aimedAt = new THREE.Vector3(15.6, 1.34, -2.45);
const swung = new THREE.Vector3(15.77, 1.33, -2.64);

describe("the hand an aimed throw leaves from", () => {
  it("is where the aim line was drawn from, not where the swing has taken it", () => {
    const hand = new AimedHand();
    const at = swung.clone();

    hand.remember(aimedAt, eye, -1.5, 0.1);

    expect(hand.recall(at, eye, -1.5, 0.1)).toBe(true);
    expect(at.distanceTo(aimedAt)).toBeLessThan(1e-6);
  });

  it("goes with the player if they step or turn during the swing", () => {
    const hand = new AimedHand();
    const moved = eye.clone().add(new THREE.Vector3(0.3, 0, -0.2));
    const at = swung.clone();

    // A quarter turn to the left, from looking along -z.
    hand.remember(
      eye.clone().add(new THREE.Vector3(0.25, -0.3, -0.6)),
      eye,
      0,
      0,
    );
    hand.recall(at, moved, Math.PI / 2, 0);

    expect(
      at.distanceTo(moved.clone().add(new THREE.Vector3(-0.6, -0.3, -0.25))),
    ).toBeLessThan(1e-6);
  });

  it("leaves a throw that was never aimed to the hand as it is", () => {
    const hand = new AimedHand();
    const at = swung.clone();

    expect(hand.recall(at, eye, 0, 0)).toBe(false);

    hand.remember(aimedAt, eye, 0, 0);
    hand.forget();

    expect(hand.recall(at, eye, 0, 0)).toBe(false);
    expect(at.equals(swung)).toBe(true);
  });
});

describe("the point a throw heads for", () => {
  /** Brick 3 m off, wherever the look is to the left of straight ahead. */
  const edge: ThrowWorld = {
    clearFraction: (a, b) => (b.x < a.x ? 0.1 : 1),
  };
  const aim = (aimed: boolean, side: number): THREE.Vector3 =>
    aimThrow(
      aimed,
      eye,
      new THREE.Vector3(side, 0, -1).normalize(),
      edge,
      new THREE.Vector3(),
    );

  it("does not leap as an aimed look slides on and off an edge", () => {
    expect(aim(true, -0.001).distanceTo(aim(true, 0.001))).toBeLessThan(0.1);
    expect(aim(true, -0.001).distanceTo(eye)).toBeCloseTo(
      THROW_CONFIG.THROW_CONVERGE_DISTANCE,
    );
  });

  it("is what the crosshair is on for a quick throw, but never very near", () => {
    expect(aim(false, -0.001).distanceTo(eye)).toBeCloseTo(
      THROW_CONFIG.THROW_CONVERGE_NEAREST,
    );
    expect(aim(false, 0.001).distanceTo(eye)).toBeCloseTo(
      THROW_CONFIG.THROW_CONVERGE_DISTANCE,
    );
  });
});
