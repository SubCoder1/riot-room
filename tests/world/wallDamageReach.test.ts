import * as THREE from "three";
import { describe, expect, it } from "vitest";

import { useWorldSpaceUv } from "../../src/world/materials/WorldSpaceUv";

/** The fragment shader of a wall with damage (a macro with dirt at its foot). */
function wallShader(): string {
  const material = new THREE.MeshStandardMaterial();

  useWorldSpaceUv(material, {
    tileMetres: 3,
    macro: { frequency: 0.2, strength: 0.1, baseDirt: 0.3 },
  });

  const shader = {
    uniforms: {},
    vertexShader: "#include <common>\n#include <uv_vertex>",
    fragmentShader:
      "#include <common>\n#include <map_fragment>\n#include <color_fragment>",
  };

  material.onBeforeCompile(shader as never, {} as never);

  return shader.fragmentShader;
}

const CELL = 1.7;
// Where in its own cell a damage site lies, at the nearest (0.15 + 0.7 * a number from 0 to 1).
const SITE_FROM = 0.15;

/** The farthest any part of a site reaches, by the kind of site (m). */
const REACH = [0.75, 0.82, 1.5];

describe("the reach of wall damage", () => {
  const text = wallShader();

  it("leaves out a cell only where its sites cannot reach the pixel", () => {
    const far = Math.max(...REACH) / CELL;
    const left = Number(/x < 0 && inCell\.x > ([\d.]+)/.exec(text)?.[1]);
    const right = Number(/x > 0 && inCell\.x < ([\d.]+)/.exec(text)?.[1]);

    // A pixel p into its cell is p + 0.15 cells from the nearest site to its
    // left and 1.15 - p from the nearest to its right: left out only when that
    // is beyond the reach.
    expect(left).toBeGreaterThanOrEqual(far - SITE_FROM);
    expect(right).toBeLessThanOrEqual(1 + SITE_FROM - far);
    // (And it does leave something out: neither is at the cell's far side.)
    expect(left).toBeLessThan(1);
    expect(right).toBeGreaterThan(0);
    expect(text).toContain("inCell.y > ");
    expect(text).toContain("inCell.y < ");
  });

  it("leaves out a site only beyond what its kind reaches", () => {
    const reaches =
      /kind < 0\.62 \? ([\d.]+) : \( kind < 0\.9 \? ([\d.]+) : ([\d.]+) \)/.exec(
        text,
      );

    expect(reaches?.slice(1).map(Number)).toEqual(REACH);
    expect(text).toContain("if ( dot( d, d ) > reach * reach ) continue;");
  });

  it("works the speck out only where there is a chip", () => {
    expect(text).toContain("float speck = dmg.y > 0.0 ?");
  });
});
