import * as THREE from "three";

import { dynamicDecayAt } from "../world/LightRegions";
import { CHAMBER_LIGHT } from "../world/NightLights";
import { CHAMBER_FLOOR } from "../world/RuinsChamber";
import { LAB_TANK } from "../world/VenomLab";

/** Bubbles rising in it at any one time. */
const BUBBLES = 70;

/**
 * The whole containment tube in the lab (VenomLab's LAB_TANK, whose frame,
 * plinth and cap are drawn there), drawn: its glass, the Venom that fills it,
 * a stream of bubbles rising off the sparger ring on its floor, and the soft
 * green glow it throws round itself.
 *
 * The Venom is a deep, faintly glowing green (not lit by the room: it reads as
 * glowing in the dark), darkest at the foot and brightest just under its
 * surface; it is a little translucent, so the spine and the empty restraints
 * show as shadows in it. The glow breathes slowly, out of step with the
 * burst tube's spill.
 */
export class VenomTank {
  public readonly group = new THREE.Group();
  /** The glow off it (add once at start, with the other lights). */
  public readonly light = new THREE.PointLight(
    0x35e46a,
    2.6 * CHAMBER_LIGHT,
    4.8,
    2,
  );

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly bubbles: THREE.InstancedMesh;
  private readonly bubbleState: Array<{
    a: number;
    r: number;
    speed: number;
    phase: number;
    size: number;
    wobble: number;
  }> = [];
  private readonly surface: THREE.MeshBasicMaterial;
  private readonly dummy = new THREE.Object3D();
  private time = 0;

  constructor() {
    const T = LAB_TANK;
    const height = T.fill - T.base;

    this.group.name = "venom-tank";
    // (Set out on the chamber's own floor, which is sunk in the world.)
    this.group.position.y = CHAMBER_FLOOR;

    // ---- The Venom: a column of it, its colour graded up the height.
    {
      const geometry = new THREE.CylinderGeometry(
        T.r - 0.012,
        T.r - 0.012,
        height,
        40,
        8,
        true,
      );
      const position = geometry.getAttribute("position");
      const colors = new Float32Array(position.count * 3);
      const low = new THREE.Color(0x072a10);
      const high = new THREE.Color(0x1f9a3e);
      const c = new THREE.Color();

      for (let i = 0; i < position.count; i++) {
        const u = position.getY(i) / height + 0.5;

        c.copy(low).lerp(high, u ** 1.6);
        colors.set([c.r, c.g, c.b], i * 3);
      }

      geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));

      const material = new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.86,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const fluid = new THREE.Mesh(geometry, material);

      fluid.position.set(T.x, T.base + height / 2, T.z);
      fluid.renderOrder = 5;
      fluid.name = "venom-tank-fluid";
      this.add(fluid, geometry, material);
    }

    // ---- Its surface, brighter, and the floor of the tube under it.
    {
      const geometry = new THREE.CircleGeometry(T.r - 0.012, 40);

      geometry.rotateX(-Math.PI / 2);

      this.surface = new THREE.MeshBasicMaterial({
        color: 0x3fd86a,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
      });

      const top = new THREE.Mesh(geometry, this.surface);

      top.position.set(T.x, T.fill, T.z);
      top.renderOrder = 5;
      this.add(top, geometry, this.surface);

      const floorMaterial = new THREE.MeshBasicMaterial({ color: 0x06240d });
      const floor = new THREE.Mesh(geometry, floorMaterial);

      floor.position.set(T.x, T.base + 0.004, T.z);
      this.add(floor, null, floorMaterial);
    }

    // ---- The glass: clear, faintly green, catching the light on its face.
    {
      const geometry = new THREE.CylinderGeometry(
        T.r,
        T.r,
        T.top - T.base,
        48,
        1,
        true,
      );
      const material = new THREE.MeshStandardMaterial({
        color: 0xc4dccd,
        emissive: 0x06200d,
        transparent: true,
        opacity: 0.2,
        roughness: 0.08,
        metalness: 0.35,
        depthWrite: false,
      });
      const glass = new THREE.Mesh(geometry, material);

      glass.position.set(T.x, (T.base + T.top) / 2, T.z);
      glass.renderOrder = 6;
      glass.name = "venom-tank-glass";
      this.add(glass, geometry, material);
    }

    // ---- Bubbles: small and pale, rising off the sparger ring and drifting.
    {
      const geometry = new THREE.SphereGeometry(1, 8, 6);
      const material = new THREE.MeshBasicMaterial({
        color: 0xa8ffc2,
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
      });

      this.bubbles = new THREE.InstancedMesh(geometry, material, BUBBLES);
      this.bubbles.frustumCulled = false;
      this.bubbles.renderOrder = 5;
      this.add(this.bubbles, geometry, material);

      let seed = 4129;
      const random = (): number => {
        seed = (seed * 16807) % 2147483647;

        return seed / 2147483647;
      };

      for (let k = 0; k < BUBBLES; k++) {
        this.bubbleState.push({
          a: random() * Math.PI * 2,
          // Mostly off the ring; a few from further in.
          r: T.sparger * (random() < 0.8 ? 0.9 + random() * 0.2 : random()),
          speed: 0.18 + random() * 0.22,
          phase: random(),
          size: 0.008 + random() * 0.016,
          wobble: random() * Math.PI * 2,
        });
      }
    }

    this.light.name = "venom-tank-light";
    this.light.castShadow = false;
    this.light.position.set(T.x, 1.7 + CHAMBER_FLOOR, T.z - 0.9);
    this.update(0);
  }

  private add(
    mesh: THREE.Object3D,
    geometry: THREE.BufferGeometry | null,
    material: THREE.Material,
  ): void {
    if (geometry && !this.geometries.includes(geometry)) {
      this.geometries.push(geometry);
    }

    this.materials.push(material);
    this.group.add(mesh);
  }

  public update(dt: number): void {
    this.time += dt;

    const T = LAB_TANK;
    const t = this.time;
    const rise = T.fill - T.base - 0.1;

    this.bubbleState.forEach((b, k) => {
      const u = (t * b.speed / rise + b.phase) % 1;
      const y = T.base + 0.06 + u * rise;
      // They drift as they rise and grow a little toward the top.
      const a = b.a + Math.sin(t * 1.3 + b.wobble) * 0.08;
      const r = Math.min(b.r + u * 0.06, T.r - 0.05);

      this.dummy.position.set(
        T.x + Math.cos(a) * r + Math.sin(t * 2.1 + b.wobble) * 0.015,
        y,
        T.z + Math.sin(a) * r,
      );
      this.dummy.scale.setScalar(b.size * (0.8 + u * 0.5));
      this.dummy.updateMatrix();
      this.bubbles.setMatrixAt(k, this.dummy.matrix);
    });

    this.bubbles.instanceMatrix.needsUpdate = true;

    // The glow breathes, slow and uneven.
    const pulse = 0.9 + 0.06 * Math.sin(t * 0.63 + 1.2) + 0.04 * Math.sin(t * 2.3);

    this.light.intensity = 2.6 * CHAMBER_LIGHT * pulse;
    this.surface.color.setRGB(0.25 * pulse, 0.85 * pulse, 0.42 * pulse);
    this.light.decay = dynamicDecayAt(
      this.light.position.x,
      this.light.position.y,
      this.light.position.z,
    );
  }

  public dispose(): void {
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();

    this.bubbles.dispose();
    this.light.removeFromParent();
    this.group.removeFromParent();
  }
}
