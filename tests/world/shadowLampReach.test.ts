import * as THREE from "three";
import { describe, expect, it } from "vitest";

import {
  buildLightRegions,
  installLightRegions,
} from "../../src/world/LightRegions";
import { nightLights } from "../../src/world/NightLights";
import { ARENA_LAYOUT } from "../../src/world/UpperFloorMap";

/**
 * Three's own loops over the lamps with shadows ask every pixel for each lamp's
 * direction, distance and falloff. A pixel at or beyond a lamp's reach gets
 * exactly nothing from it, so the patched loops skip the question there. That is
 * only exact while three's falloff really is nil from the lamp's distance on, and
 * while the skip sits in front of the question and leaves the lamp unseen.
 */

const chunks = THREE.ShaderChunk as unknown as Record<string, string>;

describe("Shadow lamps (a pixel beyond a lamp's reach is not asked)", () => {
  const original = chunks.lights_fragment_begin;
  const lights = nightLights(ARENA_LAYOUT);

  installLightRegions(buildLightRegions(ARENA_LAYOUT, lights).glsl);

  const begin = chunks.lights_fragment_begin;

  it("three's falloff is nil from the cutoff distance on", () => {
    const text = (THREE.ShaderChunk as unknown as Record<string, string>)
      .lights_pars_begin;

    expect(text).toContain(
      "pow2( saturate( 1.0 - pow4( lightDistance / cutoffDistance ) ) )",
    );

    // The same arithmetic, in doubles: at the cutoff the falloff is 0.
    const falloff = (d: number, cutoff: number): number => {
      const x = Math.min(1, Math.max(0, 1 - Math.pow(d / cutoff, 4)));

      return x * x;
    };

    for (const cutoff of [4.5, 7.5, 12, 26]) {
      expect(falloff(cutoff, cutoff)).toBe(0);
      expect(falloff(cutoff * 1.001, cutoff)).toBe(0);
      expect(falloff(cutoff * 0.5, cutoff)).toBeGreaterThan(0);
    }
  });

  for (const [info, light] of [
    [
      "getPointLightInfo( pointLight, geometryPosition, directLight );",
      "pointLight",
    ],
    [
      "getSpotLightInfo( spotLight, geometryPosition, directLight );",
      "spotLight",
    ],
  ] as const) {
    it(`${light}: the skip stands in front of the question and hides the lamp`, () => {
      const skip = `dot( lrReach, lrReach ) >= ${light}.distance * ${light}.distance`;
      const at = begin.indexOf(skip);

      expect(at).toBeGreaterThan(-1);
      // The lamp is hidden (nothing asks its shadow map or its lighting) ...
      expect(begin.slice(at, at + 420)).toContain(
        "directLight.visible = false;",
      );
      // ... and the question is asked only in the other branch.
      expect(begin.indexOf(info)).toBeGreaterThan(at);
      expect(begin.split(info).length - 1).toBe(1);
      // A lamp with no reach (distance 0) is never skipped.
      expect(begin).toContain(`${light}.distance > 0.0 && dot( lrReach`);
    });
  }

  it("the regions' own test still follows the question", () => {
    const ask = begin.indexOf("getPointLightInfo( pointLight");
    const allow = begin.indexOf("lrAllow( pointLight.decay", ask);

    expect(allow).toBeGreaterThan(ask);
  });

  it("leaves three's chunk as it was found when it is written again", () => {
    expect(original).not.toContain("lrReach");
  });
});
