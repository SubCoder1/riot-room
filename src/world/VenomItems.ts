import * as THREE from "three";

import { makeLabelMaterial } from "./ContainerMeshes";

/**
 * The three Venom components as they lie in their containers (each built with
 * its base at y = 0, its length along x, small enough to carry):
 *
 *  - the WayneTech Stabilization Module: a dark finned electronics module
 *    with an edge connector, a faint status lamp and an identification plate;
 *  - the Venom Compound: a sealed canister in a steel cage, its glass core
 *    full of green liquid (a faint glow, not a light);
 *  - the Venom Delivery Assembly: a metal pressure-control housing with a
 *    regulator dial, connection ports and a reinforced feed hose.
 */

export interface ItemModels {
  readonly byComponent: ReadonlyMap<string, THREE.Group>;
  dispose(): void;
}

export function createVenomItems(): ItemModels {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const mat = (
    params: THREE.MeshStandardMaterialParameters,
  ): THREE.MeshStandardMaterial => {
    const m = new THREE.MeshStandardMaterial(params);

    materials.push(m);

    return m;
  };
  const part = (
    parent: THREE.Object3D,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ): THREE.Mesh => {
    geometries.push(geometry);

    const mesh = new THREE.Mesh(geometry, material);

    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    mesh.castShadow = true;
    parent.add(mesh);

    return mesh;
  };

  const gunmetal = mat({ color: 0x343a42, roughness: 0.45, metalness: 0.6 });
  const steel = mat({ color: 0x7a828a, roughness: 0.4, metalness: 0.7 });
  const darkSteel = mat({ color: 0x2c3035, roughness: 0.55, metalness: 0.6 });
  const rubber = mat({ color: 0x141517, roughness: 0.9, metalness: 0 });
  const brass = mat({ color: 0x8a6a3a, roughness: 0.4, metalness: 0.8 });
  // A luminous gauge face (old radium-style paint): the one thing that
  // shows in a dark crate, faintly.
  const dial = mat({
    color: 0xc8c4b0,
    emissive: 0x8fa88a,
    emissiveIntensity: 0.45,
    roughness: 0.6,
    metalness: 0,
  });
  const hazard = mat({ color: 0x9a8836, roughness: 0.7, metalness: 0.1 });
  const statusLamp = mat({
    color: 0x6a5a30,
    emissive: 0xd0a040,
    emissiveIntensity: 0.6,
  });
  // The compound: a deep green liquid behind thick glass, only a little lit.
  const venom = mat({
    color: 0x2f8a3c,
    emissive: 0x1a5a24,
    emissiveIntensity: 0.55,
    roughness: 0.15,
    metalness: 0,
    transparent: true,
    opacity: 0.9,
  });
  const venomMark = mat({
    color: 0x2b5a32,
    emissive: 0x0c2a12,
    emissiveIntensity: 0.4,
    roughness: 0.6,
  });

  const items = new Map<string, THREE.Group>();

  // ---- The WayneTech Stabilization Module (0.2 x 0.075 x 0.14).
  {
    const g = new THREE.Group();

    part(g, new THREE.BoxGeometry(0.2, 0.05, 0.14), gunmetal, 0, 0.025, 0);
    for (let k = 0; k < 6; k++) {
      part(
        g,
        new THREE.BoxGeometry(0.01, 0.022, 0.12),
        darkSteel,
        -0.075 + k * 0.022,
        0.061,
        0,
      );
    }
    // The edge connector, its pins, two mounting ears.
    part(g, new THREE.BoxGeometry(0.03, 0.03, 0.1), rubber, 0.112, 0.022, 0);
    part(g, new THREE.BoxGeometry(0.006, 0.012, 0.08), brass, 0.128, 0.022, 0);
    for (const z of [-0.075, 0.075]) {
      part(
        g,
        new THREE.BoxGeometry(0.04, 0.008, 0.02),
        darkSteel,
        -0.08,
        0.004,
        z,
      );
    }
    part(
      g,
      new THREE.BoxGeometry(0.012, 0.006, 0.012),
      statusLamp,
      0.07,
      0.052,
      0.05,
    );

    const plate = makeLabelMaterial(
      ["WAYNETECH", "STAB-MOD 3"],
      ["#8e949b", "#161a1f"],
    );

    if (plate) {
      materials.push(plate);
      part(
        g,
        new THREE.PlaneGeometry(0.1, 0.03),
        plate,
        -0.02,
        0.0505,
        0.072,
        0,
        0,
        0,
      );
    }

    g.name = "item-stabilization-module";
    items.set("stabilization-module", g);
  }

  // ---- The Venom Compound (a canister 0.27 long, lying on its side).
  {
    const g = new THREE.Group();
    const r = 0.052;
    const length = 0.27;

    part(
      g,
      new THREE.CylinderGeometry(r * 0.74, r * 0.74, length - 0.07, 14),
      venom,
      0,
      r,
      0,
      0,
      0,
      Math.PI / 2,
    );
    for (const sx of [-1, 1]) {
      part(
        g,
        new THREE.CylinderGeometry(r, r, 0.035, 14),
        steel,
        (sx * (length - 0.035)) / 2,
        r,
        0,
        0,
        0,
        Math.PI / 2,
      );
      part(
        g,
        new THREE.CylinderGeometry(r * 1.02, r * 1.02, 0.008, 14),
        rubber,
        (sx * (length - 0.075)) / 2,
        r,
        0,
        0,
        0,
        Math.PI / 2,
      );
    }
    // The cage: four bars along it, a band round the middle.
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + Math.PI / 4;

      part(
        g,
        new THREE.BoxGeometry(length - 0.06, 0.011, 0.011),
        darkSteel,
        0,
        r + Math.sin(a) * r * 0.86,
        Math.cos(a) * r * 0.86,
      );
    }
    part(
      g,
      new THREE.CylinderGeometry(r * 0.93, r * 0.93, 0.028, 14),
      hazard,
      0,
      r,
      0,
      0,
      0,
      Math.PI / 2,
    );
    part(
      g,
      new THREE.CylinderGeometry(r * 0.94, r * 0.94, 0.01, 14),
      venomMark,
      0.045,
      r,
      0,
      0,
      0,
      Math.PI / 2,
    );
    // A sealed valve on one end.
    part(
      g,
      new THREE.CylinderGeometry(0.012, 0.012, 0.03, 8),
      brass,
      length / 2 + 0.012,
      r,
      0,
      0,
      0,
      Math.PI / 2,
    );

    g.name = "item-venom-compound";
    items.set("venom-compound", g);
  }

  // ---- The Venom Delivery Assembly (0.3 x 0.11 x 0.14).
  {
    const g = new THREE.Group();

    part(g, new THREE.BoxGeometry(0.19, 0.07, 0.1), steel, 0, 0.035, 0);
    part(g, new THREE.BoxGeometry(0.2, 0.012, 0.11), darkSteel, 0, 0.006, 0);
    // The regulator: a dial on a boss, its face and needle.
    part(
      g,
      new THREE.CylinderGeometry(0.036, 0.036, 0.03, 16),
      darkSteel,
      -0.035,
      0.085,
      0,
    );
    part(
      g,
      new THREE.CylinderGeometry(0.03, 0.03, 0.004, 16),
      dial,
      -0.035,
      0.101,
      0,
    );
    part(
      g,
      new THREE.BoxGeometry(0.024, 0.003, 0.004),
      rubber,
      -0.03,
      0.104,
      0.004,
      0,
      0.7,
      0,
    );
    // An adjuster knob.
    part(
      g,
      new THREE.CylinderGeometry(0.014, 0.014, 0.03, 10),
      brass,
      0.045,
      0.085,
      0.02,
    );
    // Connection ports out of both ends, their nuts.
    for (const sx of [-1, 1]) {
      part(
        g,
        new THREE.CylinderGeometry(0.013, 0.013, 0.04, 10),
        brass,
        sx * 0.115,
        0.04,
        0.02,
        0,
        0,
        Math.PI / 2,
      );
      part(
        g,
        new THREE.CylinderGeometry(0.019, 0.019, 0.012, 6),
        steel,
        sx * 0.1,
        0.04,
        0.02,
        0,
        0,
        Math.PI / 2,
      );
    }
    part(
      g,
      new THREE.CylinderGeometry(0.011, 0.011, 0.03, 10),
      brass,
      0.05,
      0.03,
      -0.06,
      Math.PI / 2,
      0,
      0,
    );
    // The reinforced feed hose looping from port to port behind it.
    part(
      g,
      new THREE.TorusGeometry(0.1, 0.012, 6, 18, Math.PI),
      rubber,
      0,
      0.04,
      -0.012,
      -Math.PI / 2,
      0,
      0,
    );
    for (let k = 0; k < 5; k++) {
      const a = 0.3 + k * 0.63;

      part(
        g,
        new THREE.TorusGeometry(0.013, 0.004, 4, 8),
        steel,
        Math.cos(a) * 0.1,
        0.04,
        -0.012 - Math.sin(a) * 0.1,
        0,
        a,
        0,
      );
    }
    // Its identification: a hazard stripe and a green index mark.
    part(
      g,
      new THREE.BoxGeometry(0.08, 0.016, 0.003),
      hazard,
      0.04,
      0.045,
      0.051,
    );
    part(
      g,
      new THREE.BoxGeometry(0.02, 0.016, 0.003),
      venomMark,
      -0.01,
      0.045,
      0.051,
    );

    const plate = makeLabelMaterial(
      ["VDA-2 DELIVERY", "MAX 340 BAR"],
      ["#a9a690", "#1b1c17"],
    );

    if (plate) {
      materials.push(plate);
      part(g, new THREE.PlaneGeometry(0.07, 0.022), plate, 0.04, 0.02, 0.0505);
    }

    g.name = "item-delivery-assembly";
    items.set("delivery-assembly", g);
  }

  return {
    byComponent: items,
    dispose(): void {
      for (const g of geometries) g.dispose();
      for (const m of materials) {
        (m as THREE.MeshStandardMaterial).map?.dispose();
        m.dispose();
      }
    },
  };
}
