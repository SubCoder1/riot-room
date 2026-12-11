import * as THREE from "three";
import { describe, expect, it } from "vitest";

import {
  fitsWearLattice,
  weather,
} from "../../src/world/materials/SurfaceWear";
import {
  WEAR_LATTICE_SIZE,
  wearHash,
  wearLattice,
  wearLatticeData,
} from "../../src/world/materials/WearNoise";

/** The fragment shader a weathered material compiles to, with its uniforms. */
function compiled(material: THREE.Material): {
  fragment: string;
  uniforms: Record<string, { value: unknown }>;
} {
  const shader = {
    vertexShader: "#include <common>\n#include <project_vertex>",
    fragmentShader:
      "#include <common>\n#include <color_fragment>\n#include <metalnessmap_fragment>",
    uniforms: {} as Record<string, { value: unknown }>,
  } as unknown as THREE.WebGLProgramParametersWithUniforms;

  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);

  return { fragment: shader.fragmentShader, uniforms: shader.uniforms };
}

describe("the wear noise table", () => {
  it("holds the hash of every grid point, evenly spread", () => {
    const size = 16;
    const data = wearLatticeData(size);

    expect(data.length).toBe(size ** 3);

    let sum = 0;
    let squares = 0;

    for (const byte of data) {
      sum += byte / 255;
      squares += (byte / 255) ** 2;
    }

    const mean = sum / data.length;
    const sd = Math.sqrt(squares / data.length - mean * mean);

    // (An even spread over 0 to 1: mean one half, deviation 0.2887.)
    expect(mean).toBeGreaterThan(0.47);
    expect(mean).toBeLessThan(0.53);
    expect(sd).toBeGreaterThan(0.26);
    expect(sd).toBeLessThan(0.31);
  });

  it("puts x first, then y, then z", () => {
    const size = 8;
    const data = wearLatticeData(size);

    for (const [x, y, z] of [
      [1, 0, 0],
      [0, 2, 0],
      [0, 0, 3],
      [5, 6, 7],
    ]) {
      expect(data[x + y * size + z * size * size]).toBe(
        Math.round(wearHash(x, y, z) * 255),
      );
    }
  });

  it("is the shader's own hash", () => {
    // Known values of the GLSL `wxHash`, worked by hand from its constants.
    const fract = (v: number): number => v - Math.floor(v);
    const at = (x: number, y: number, z: number): number => {
      const px = fract(x * 0.3183099 + 0.71) * 17;
      const py = fract(y * 0.3183099 + 0.113) * 17;
      const pz = fract(z * 0.3183099 + 0.419) * 17;

      return fract(px * py * pz * (px + py + pz));
    };

    expect(wearHash(3, 5, 7)).toBeCloseTo(at(3, 5, 7), 12);
    expect(wearHash(-4, 9, 0)).toBeCloseTo(at(-4, 9, 0), 12);
  });

  it("is one shared texture that repeats and blends", () => {
    const texture = wearLattice();

    expect(wearLattice()).toBe(texture);
    expect(texture.image.width).toBe(WEAR_LATTICE_SIZE);
    expect(texture.image.height).toBe(WEAR_LATTICE_SIZE);
    expect(texture.image.depth).toBe(WEAR_LATTICE_SIZE);
    expect(texture.minFilter).toBe(THREE.LinearFilter);
    expect(texture.magFilter).toBe(THREE.LinearFilter);
    expect(texture.wrapS).toBe(THREE.RepeatWrapping);
    expect(texture.wrapT).toBe(THREE.RepeatWrapping);
    expect(texture.wrapR).toBe(THREE.RepeatWrapping);
    expect(texture.generateMipmaps).toBe(false);
    // One byte a point: 2 MB, no more.
    expect(texture.image.data.byteLength).toBe(WEAR_LATTICE_SIZE ** 3);
  });
});

describe("the wear noise in the shader", () => {
  it("is read from the table where a texture unit is spare", () => {
    const material = weather(new THREE.MeshStandardMaterial(), "metal");
    const { fragment, uniforms } = compiled(material);

    expect(fragment).toContain("uniform highp sampler3D wxLattice;");
    expect(fragment).toContain("textureLod( wxLattice");
    expect(fragment).not.toContain("float wxHash");
    expect(uniforms.wxLattice.value).toBe(wearLattice());
    expect(material.customProgramCacheKey()).toContain("|lattice");
  });

  it("is worked out where the material's own maps leave no unit", () => {
    const map = new THREE.Texture();
    const material = weather(
      new THREE.MeshStandardMaterial({
        map,
        emissiveMap: map,
        normalMap: map,
        roughnessMap: map,
      }),
      "metal",
    );
    const { fragment, uniforms } = compiled(material);

    expect(fitsWearLattice(material)).toBe(false);
    expect(fragment).toContain("float wxHash");
    expect(fragment).not.toContain("wxLattice");
    expect(uniforms.wxLattice).toBeUndefined();
    expect(material.customProgramCacheKey()).not.toContain("|lattice");
  });

  it("fits one map, two and three, but not four", () => {
    const map = new THREE.Texture();
    const fits = (count: number): boolean => {
      const slots = [
        "map",
        "emissiveMap",
        "normalMap",
        "roughnessMap",
      ] as const;
      const material = new THREE.MeshStandardMaterial();

      for (const slot of slots.slice(0, count)) {
        material[slot] = map;
      }

      return fitsWearLattice(material);
    };

    expect([0, 1, 2, 3, 4].map(fits)).toEqual([true, true, true, true, false]);
  });
});
