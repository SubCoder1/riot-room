import * as THREE from "three";

/**
 * The noise of the surface wear (see SurfaceWear), read from a texture in place
 * of being worked out for every pixel.
 *
 * The wear's noise is value noise: a hash at every whole point of a grid in
 * space, blended between the eight points around a place with a smooth fade.
 * Worked out, that is eight hashes a pixel, and a surface asks for it up to a
 * dozen times. Here the hash of each point is written into a 3D texture once
 * (the very hash the shader used, so the marks are of the same kind), and the
 * graphics chip does the blending: one read at a place moved by the same fade
 * gives the same blend. The texture repeats every `WEAR_LATTICE_SIZE` points.
 */

/** Points along each side of the texture: the noise repeats every this many cells. */
export const WEAR_LATTICE_SIZE = 128;

const fract = (v: number): number => v - Math.floor(v);

/** What the shader's `wxHash` makes of a grid point (0 to 1). */
export function wearHash(x: number, y: number, z: number): number {
  const px = fract(x * 0.3183099 + 0.71) * 17;
  const py = fract(y * 0.3183099 + 0.113) * 17;
  const pz = fract(z * 0.3183099 + 0.419) * 17;

  return fract(px * py * pz * (px + py + pz));
}

/** The hash of every grid point of one repeat, as bytes (x runs fastest). */
export function wearLatticeData(size: number = WEAR_LATTICE_SIZE): Uint8Array {
  const data = new Uint8Array(size * size * size);
  let at = 0;

  for (let z = 0; z < size; z++) {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        data[at++] = Math.round(wearHash(x, y, z) * 255);
      }
    }
  }

  return data;
}

let lattice: THREE.Data3DTexture | null = null;

/** The one texture every weathered material reads (2 MB, made when first asked for). */
export function wearLattice(): THREE.Data3DTexture {
  if (!lattice) {
    const size = WEAR_LATTICE_SIZE;

    lattice = new THREE.Data3DTexture(wearLatticeData(size), size, size, size);
    lattice.format = THREE.RedFormat;
    lattice.type = THREE.UnsignedByteType;
    // The chip's own blend between the eight points is the noise's blend.
    lattice.minFilter = THREE.LinearFilter;
    lattice.magFilter = THREE.LinearFilter;
    lattice.wrapS = lattice.wrapT = lattice.wrapR = THREE.RepeatWrapping;
    lattice.generateMipmaps = false;
    lattice.unpackAlignment = 1;
    lattice.needsUpdate = true;
  }

  return lattice;
}
