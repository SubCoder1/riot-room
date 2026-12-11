/**
 * Where a moving shadow caster can land on a shadow map, so the cache restores
 * and redraws that part of the map and no more.
 *
 * The cache (ShadowCache) keeps the depth of the still scenery and, each frame,
 * puts it back under every map and draws the movers on it. A map is some 4 to 67
 * MB of depth and there are ten: most of what was put back had not changed. A
 * mover only writes where it covers, so what must be put back is what it
 * covered last frame, and the map is right again without touching the rest.
 *
 * Everything here is conservative: a block of texels that is too big only costs
 * a few more copied texels, one too small would cut a hole in a shadow.
 */
import * as THREE from "three";

/** A block of texels of one shadow map face, half open: x0 <= x < x1. */
export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Texels added on every side (rasterising a triangle reaches past its corners). */
export const MARGIN = 3;
/** How far (m) the mesh of a skinned character reaches past its bones. */
export const SKIN_REACH = 1;

/** The whole of a face. */
export function whole(width: number, height: number): Rect {
  return { x0: 0, y0: 0, x1: width, y1: height };
}

const area = (r: Rect): number => (r.x1 - r.x0) * (r.y1 - r.y0);

const touching = (a: Rect, b: Rect): boolean =>
  a.x0 <= b.x1 && b.x0 <= a.x1 && a.y0 <= b.y1 && b.y0 <= a.y1;

const joined = (a: Rect, b: Rect): Rect => ({
  x0: Math.min(a.x0, b.x0),
  y0: Math.min(a.y0, b.y0),
  x1: Math.max(a.x1, b.x1),
  y1: Math.max(a.y1, b.y1),
});

/**
 * Blocks that hold all of `rects`, as few and as small as can be had: those that
 * overlap or touch are joined, and if more than `most` are left the two whose
 * join wastes the least are joined, until `most` remain. (One block round
 * movers scattered over a map would be most of the map.)
 */
export function mergeRects(rects: readonly Rect[], most: number): Rect[] {
  const out = rects.slice();
  let again = true;

  while (again) {
    again = false;

    for (let i = 0; i < out.length && !again; i++) {
      for (let j = i + 1; j < out.length; j++) {
        if (touching(out[i], out[j])) {
          out[i] = joined(out[i], out[j]);
          out.splice(j, 1);
          again = true;

          break;
        }
      }
    }
  }

  while (out.length > Math.max(most, 1)) {
    let bestI = 0;
    let bestJ = 1;
    let least = Infinity;

    for (let i = 0; i < out.length; i++) {
      for (let j = i + 1; j < out.length; j++) {
        const waste =
          area(joined(out[i], out[j])) - area(out[i]) - area(out[j]);

        if (waste < least) {
          least = waste;
          bestI = i;
          bestJ = j;
        }
      }
    }

    out[bestI] = joined(out[bestI], out[bestJ]);
    out.splice(bestJ, 1);
  }

  return out;
}

/**
 * The block of a `width` x `height` face that a world box can reach, seen
 * through `viewProjection`: null when no part of it can be drawn there.
 * A box that crosses the plane of the eye can reach anywhere: the whole face.
 * `far` is how far the view sees along its axis (a box wholly past it is not
 * drawn); leave it out for an orthographic view.
 */
export function footprintOf(
  box: THREE.Box3,
  viewProjection: THREE.Matrix4,
  width: number,
  height: number,
  far = Infinity,
): Rect | null {
  const m = viewProjection.elements;
  let behind = 0;
  let nearest = Infinity;
  // (Bits set where every corner so far lies outside a side of the view: the
  // test is on the plane itself, so it holds for corners behind the eye too.)
  let outside = 15;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (let i = 0; i < 8; i++) {
    const x = i & 1 ? box.max.x : box.min.x;
    const y = i & 2 ? box.max.y : box.min.y;
    const z = i & 4 ? box.max.z : box.min.z;
    const cx = m[0] * x + m[4] * y + m[8] * z + m[12];
    const cy = m[1] * x + m[5] * y + m[9] * z + m[13];
    const w = m[3] * x + m[7] * y + m[11] * z + m[15];

    outside &=
      (cx < -w ? 1 : 0) |
      (cx > w ? 2 : 0) |
      (cy < -w ? 4 : 0) |
      (cy > w ? 8 : 0);

    if (w <= 1e-6) {
      behind++;

      continue;
    }

    const nx = cx / w;
    const ny = cy / w;

    nearest = Math.min(nearest, w);
    minX = Math.min(minX, nx);
    maxX = Math.max(maxX, nx);
    minY = Math.min(minY, ny);
    maxY = Math.max(maxY, ny);
  }

  if (outside !== 0 || behind === 8) {
    return null;
  }

  if (behind > 0) {
    return whole(width, height);
  }

  if (nearest > far) {
    return null;
  }

  const x0 = Math.max(Math.floor((minX * 0.5 + 0.5) * width - MARGIN), 0);
  const y0 = Math.max(Math.floor((minY * 0.5 + 0.5) * height - MARGIN), 0);
  const x1 = Math.min(Math.ceil((maxX * 0.5 + 0.5) * width + MARGIN), width);
  const y1 = Math.min(Math.ceil((maxY * 0.5 + 0.5) * height + MARGIN), height);

  return x1 > x0 && y1 > y0 ? { x0, y0, x1, y1 } : null;
}

const point = new THREE.Vector3();

/**
 * Puts into `box` the world box that holds everything `object` can draw into a
 * shadow map, and returns true; false when that cannot be said (then the
 * object must be taken to reach anywhere).
 */
export function boundsOf(object: THREE.Object3D, box: THREE.Box3): boolean {
  const mesh = object as THREE.Mesh;

  if (!mesh.isMesh || (mesh as THREE.InstancedMesh).isInstancedMesh) {
    return false;
  }

  const geometry = mesh.geometry;

  // (Only a material that moves the points can draw outside the geometry's box.)
  if (
    [mesh.material]
      .flat()
      .some(
        (material) =>
          (material as THREE.ShaderMaterial).isShaderMaterial ||
          (material as THREE.MeshStandardMaterial).displacementMap,
      ) ||
    mesh.customDepthMaterial ||
    mesh.customDistanceMaterial ||
    geometry.morphAttributes.position
  ) {
    return false;
  }

  const skinned = mesh as THREE.SkinnedMesh;

  if (skinned.isSkinnedMesh) {
    // The mesh stays within a short reach of the bones that move it.
    box.makeEmpty();

    for (const bone of skinned.skeleton.bones) {
      box.expandByPoint(point.setFromMatrixPosition(bone.matrixWorld));
    }

    if (box.isEmpty()) {
      return false;
    }

    box.expandByScalar(SKIN_REACH);

    return true;
  }

  if (geometry.boundingBox === null) {
    geometry.computeBoundingBox();
  }

  box.copy(geometry.boundingBox as THREE.Box3).applyMatrix4(mesh.matrixWorld);

  return !box.isEmpty();
}

/** The directions and ups three looks along for the six faces of a point light's map. */
const DIRECTIONS = [
  new THREE.Vector3(1, 0, 0),
  new THREE.Vector3(-1, 0, 0),
  new THREE.Vector3(0, 1, 0),
  new THREE.Vector3(0, -1, 0),
  new THREE.Vector3(0, 0, 1),
  new THREE.Vector3(0, 0, -1),
];
const UPS = [
  new THREE.Vector3(0, -1, 0),
  new THREE.Vector3(0, -1, 0),
  new THREE.Vector3(0, 0, 1),
  new THREE.Vector3(0, 0, -1),
  new THREE.Vector3(0, -1, 0),
  new THREE.Vector3(0, -1, 0),
];
const eye = new THREE.PerspectiveCamera();
const look = new THREE.Vector3();

/**
 * Sets `into` to the matrix that takes a world point to the clip space of one
 * face of a point light's cube map, as three draws it (same directions, same
 * ups): its projection after the view from `position`.
 */
export function cubeFaceMatrix(
  projection: THREE.Matrix4,
  position: THREE.Vector3,
  face: number,
  into: THREE.Matrix4,
): THREE.Matrix4 {
  eye.position.copy(position);
  eye.up.copy(UPS[face]);
  eye.lookAt(look.copy(position).add(DIRECTIONS[face]));
  eye.updateMatrixWorld();

  return into.multiplyMatrices(projection, eye.matrixWorldInverse);
}
