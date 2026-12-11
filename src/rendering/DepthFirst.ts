/**
 * Writes the depth of the large scenery before anything is shaded.
 *
 * Three draws solid things grouped by material, not nearest first, so a pixel
 * was shaded again and again by walls and floors later covered: 1.5 to 3.8
 * times over on average, each time with every lamp, the room lookup and the
 * surface wear. On weak graphics that was most of the frame. With the depth
 * there first, the graphics card throws the covered pixels away unshaded.
 *
 * Each large still mesh gets a copy that writes depth only (the same geometry,
 * nothing new in memory), drawn before everything else. The copies are pushed
 * back by a hair, so the picture cannot change: the surface itself still passes
 * against its own copy, and whatever is within that hair of it is drawn and
 * wins or loses exactly as it did.
 */
import * as THREE from "three";

import { isCandidate, NO_ROOM_CULLING } from "./visibility/signature";

/** Scenery with at least this much surface (m²) is worth drawing twice. */
const LARGE = 40;
/** Before everything else. */
const FIRST = -1000;

/** On unless this visit asks for it off (`?depthfirst=off`, to compare). */
export function depthFirstWanted(search: string = location.search): boolean {
  return new URLSearchParams(search).get("depthfirst") !== "off";
}

/**
 * Whether a copy that writes plain depth stands for this mesh exactly: solid
 * still scenery whose material neither cuts holes in it, moves its points nor
 * pushes it back. (No lit material of the game moves points; one that did would
 * have to be turned away here.)
 */
function hidesWhatIsBehind(object: THREE.Object3D): object is THREE.Mesh {
  if (!isCandidate(object) || Array.isArray(object.material)) {
    return false;
  }

  const material = object.material as THREE.MeshStandardMaterial;

  return (
    !(material as unknown as THREE.ShaderMaterial).isShaderMaterial &&
    material.depthTest &&
    material.alphaTest === 0 &&
    !material.alphaMap &&
    !material.displacementMap &&
    !material.clippingPlanes &&
    !(
      material.polygonOffset &&
      (material.polygonOffsetFactor > 0 || material.polygonOffsetUnits > 0)
    ) &&
    object.renderOrder === 0
  );
}

/** The surface of the box round a mesh, in the world (m²). */
function boxArea(mesh: THREE.Mesh): number {
  mesh.geometry.computeBoundingBox();

  const size = (mesh.geometry.boundingBox as THREE.Box3).getSize(
    new THREE.Vector3(),
  );

  size.multiply(new THREE.Vector3().setFromMatrixScale(mesh.matrixWorld));

  return 2 * (size.x * size.y + size.y * size.z + size.z * size.x);
}

/**
 * Hangs a depth-only copy on every large piece of scenery under `root`, and
 * returns them. A copy goes with its mesh: hidden or moved with it, and on the
 * same layers (the one object), so room culling leaves out both or neither.
 */
export function addDepthFirst(root: THREE.Object3D): THREE.Mesh[] {
  root.updateMatrixWorld(true);

  const large: THREE.Mesh[] = [];

  root.traverse((object) => {
    if (hidesWhatIsBehind(object) && boxArea(object) >= LARGE) {
      large.push(object);
    }
  });

  const materials = new Map<THREE.Side, THREE.MeshBasicMaterial>();

  return large.map((mesh) => {
    const side = (mesh.material as THREE.Material).side;
    let material = materials.get(side);

    if (!material) {
      material = new THREE.MeshBasicMaterial({
        side,
        colorWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 4,
      });
      material.name = "depth-first";
      materials.set(side, material);
    }

    const copy = new THREE.Mesh(mesh.geometry, material);

    copy.name = "depth-first";
    copy.layers = mesh.layers;
    copy.renderOrder = FIRST;
    // (Not scenery of its own: room culling and its bake leave it be.)
    copy.userData[NO_ROOM_CULLING] = true;
    copy.raycast = () => {};
    mesh.add(copy);
    copy.updateWorldMatrix(false, false);

    return copy;
  });
}
