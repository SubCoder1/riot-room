import * as THREE from "three";

import { mulberry32, normalLength, tileableNoise } from "./ConcreteTexture";
import { weather } from "./SurfaceWear";

/**
 * The surfaces of broken masonry seen close: fired clay and old mortar share a
 * coarse grain (pits, grit, scuffs and hairline cracks) with its relief and
 * roughness; cast concrete has a finer, quieter one. Both near white, so each
 * piece's own vertex colours say what it is. Made once at start-up, no asset to
 * ship; the two are the same shader.
 */

/** How strongly each part of a surface's grain shows. */
interface Grain {
  seed: number;
  broad: number;
  mid: number;
  grit: number;
  pit: number;
  crack: number;
}

const CLAY_GRAIN: Grain = {
  seed: 6203,
  broad: 0.3,
  mid: 0.24,
  grit: 0.21,
  pit: 0.5,
  crack: 0.5,
};
const CONCRETE_GRAIN: Grain = {
  seed: 911,
  broad: 0.06,
  mid: 0.08,
  grit: 0.13,
  pit: 0.2,
  crack: 0.4,
};

const SIZE = 256;

/** Metres of surface one repeat of the grain covers. */
export const MASONRY_TILE = 0.6;

function textures(grain: Grain): {
  color: THREE.DataTexture;
  normal: THREE.DataTexture;
  rough: THREE.DataTexture;
} {
  const random = mulberry32(grain.seed);
  const broad = tileableNoise(SIZE, 5, random);
  const mid = tileableNoise(SIZE, 19, random);
  const grit = tileableNoise(SIZE, 64, random);
  const fine = tileableNoise(SIZE, 128, random);
  const hole = tileableNoise(SIZE, 37, random);
  const vein = tileableNoise(SIZE, 11, random);
  const color = new Uint8Array(SIZE * SIZE * 4);
  const rough = new Uint8Array(SIZE * SIZE * 4);
  const height = new Float32Array(SIZE * SIZE);

  for (let i = 0; i < SIZE * SIZE; i++) {
    // Pits where the clay blew in the kiln or a stone fell out of the mix.
    const pit = Math.max(0, (hole[i] - 0.7) / 0.3) * (grit[i] > 0.4 ? 1 : 0.3);
    // A few hairline cracks: where a slow noise crosses its middle.
    const crack =
      Math.max(0, 1 - Math.abs(vein[i] + (mid[i] - 0.5) * 0.35 - 0.5) / 0.012) *
      (broad[i] > 0.55 ? 1 : 0);
    const light = fine[i] > 0.8 ? grain.grit / 2 : 0;
    const value =
      0.8 +
      (broad[i] - 0.5) * grain.broad +
      (mid[i] - 0.5) * grain.mid +
      (grit[i] - 0.5) * grain.grit +
      light -
      pit * grain.pit -
      crack * grain.crack;
    const byte = Math.round(Math.min(Math.max(value, 0.08), 1) * 255);

    color.set([byte, byte, byte, 255], i * 4);

    const r = Math.round(
      Math.min(Math.max(0.9 + (mid[i] - 0.5) * 0.3 - light, 0.72), 1) * 255,
    );

    rough.set([r, r, r, 255], i * 4);
    height[i] =
      broad[i] * 0.5 +
      mid[i] * 0.45 +
      grit[i] * 0.3 +
      fine[i] * 0.14 -
      pit * 0.9 -
      crack * 0.6;
  }

  const normal = new Uint8Array(SIZE * SIZE * 4);
  const at = (x: number, y: number): number =>
    height[((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)];

  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const nx = -(at(x + 1, y) - at(x - 1, y)) * 2.6;
      const ny = -(at(x, y + 1) - at(x, y - 1)) * 2.6;
      const length = normalLength(nx, ny);

      normal.set(
        [
          Math.round(((nx / length) * 0.5 + 0.5) * 255),
          Math.round(((ny / length) * 0.5 + 0.5) * 255),
          Math.round(((1 / length) * 0.5 + 0.5) * 255),
          255,
        ],
        (y * SIZE + x) * 4,
      );
    }
  }

  const upload = (data: Uint8Array, srgb: boolean): THREE.DataTexture => {
    const texture = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat);

    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.anisotropy = 8;
    texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    texture.needsUpdate = true;

    return texture;
  };

  return {
    color: upload(color, true),
    normal: upload(normal, false),
    rough: upload(rough, false),
  };
}

function make(
  name: string,
  grain: Grain,
  relief: number,
): THREE.MeshStandardMaterial {
  const maps = textures(grain);

  return weather(
    new THREE.MeshStandardMaterial({
      name,
      vertexColors: true,
      map: maps.color,
      normalMap: maps.normal,
      normalScale: new THREE.Vector2(relief, relief),
      roughnessMap: maps.rough,
      roughness: 1,
      metalness: 0,
    }),
    "concrete",
    { exposure: 0.5 },
  );
}

let clay: THREE.MeshStandardMaterial | null = null;
let concrete: THREE.MeshStandardMaterial | null = null;

/** The material of every brick, its mortar and the grit (made on first use). */
export function masonryMaterial(): THREE.MeshStandardMaterial {
  clay ??= make("Masonry", CLAY_GRAIN, 1.5);

  return clay;
}

/** The material of the cast concrete beside it. */
export function castMaterial(): THREE.MeshStandardMaterial {
  concrete ??= make("MasonryConcrete", CONCRETE_GRAIN, 0.7);

  return concrete;
}
