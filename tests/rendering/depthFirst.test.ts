import * as THREE from "three";
import { describe, expect, it } from "vitest";

import {
  addDepthFirst,
  depthFirstWanted,
} from "../../src/rendering/DepthFirst";
import {
  isCandidate,
  NO_ROOM_CULLING,
} from "../../src/rendering/visibility/signature";

/** A wall of `size` metres a side, 0.3 thick. */
function wall(
  size: number,
  options: THREE.MeshStandardMaterialParameters = {},
): THREE.Mesh {
  return new THREE.Mesh(
    new THREE.BoxGeometry(size, size, 0.3),
    new THREE.MeshStandardMaterial(options),
  );
}

function sceneOf(...meshes: THREE.Object3D[]): THREE.Group {
  const root = new THREE.Group();

  root.add(...meshes);

  return root;
}

describe("Large scenery's depth is written first", () => {
  it("gets a depth-only copy on the same geometry, drawn before all else", () => {
    const mesh = wall(6);

    mesh.position.set(3, 1, -2);

    const [copy] = addDepthFirst(sceneOf(mesh));
    const material = copy.material as THREE.MeshBasicMaterial;

    expect(copy.parent).toBe(mesh);
    expect(copy.geometry).toBe(mesh.geometry);
    expect(copy.matrixWorld.elements).toEqual(mesh.matrixWorld.elements);
    expect(copy.renderOrder).toBeLessThan(0);
    expect(copy.castShadow).toBe(false);
    expect(material.colorWrite).toBe(false);
    expect(material.depthWrite).toBe(true);
    // Pushed back, never forward: the surface still passes against its copy.
    expect(material.polygonOffset).toBe(true);
    expect(material.polygonOffsetFactor).toBeGreaterThan(0);
    expect(material.polygonOffsetUnits).toBeGreaterThan(0);
  });

  it("goes with its mesh: on its layers, and not scenery of its own", () => {
    const mesh = wall(6);
    const [copy] = addDepthFirst(sceneOf(mesh));

    // What room culling does to hide a mesh from the camera.
    mesh.layers.mask = 1 << 31;
    expect(copy.layers.mask).toBe(1 << 31);
    mesh.layers.mask = 1;

    expect(copy.userData[NO_ROOM_CULLING]).toBe(true);
    expect(isCandidate(copy)).toBe(false);
    expect(isCandidate(mesh)).toBe(true);
  });

  it("matches each mesh's faces, sharing a material between like ones", () => {
    const copies = addDepthFirst(
      sceneOf(wall(6), wall(7), wall(8, { side: THREE.DoubleSide })),
    );

    expect(copies.map((c) => (c.material as THREE.Material).side)).toEqual([
      THREE.FrontSide,
      THREE.FrontSide,
      THREE.DoubleSide,
    ]);
    expect(copies[0].material).toBe(copies[1].material);
  });

  it("leaves out what a plain copy could not stand for", () => {
    const pushedBack = wall(6, { polygonOffset: true, polygonOffsetUnits: 2 });
    const changing = wall(6);
    const inPlay = wall(6);

    (changing.material as THREE.Material).name = "access-paint-yellow";
    inPlay.userData[NO_ROOM_CULLING] = true;

    expect(
      addDepthFirst(
        sceneOf(
          wall(1),
          wall(6, { transparent: true }),
          wall(6, { alphaTest: 0.5 }),
          wall(6, { depthWrite: false }),
          wall(6, { clippingPlanes: [new THREE.Plane()] }),
          pushedBack,
          changing,
          inPlay,
          new THREE.Mesh(
            new THREE.BoxGeometry(9, 9, 9),
            new THREE.ShaderMaterial(),
          ),
        ),
      ),
    ).toHaveLength(0);
  });

  it("can be switched off for a visit", () => {
    expect(depthFirstWanted("")).toBe(true);
    expect(depthFirstWanted("?depthfirst=off")).toBe(false);
  });
});
