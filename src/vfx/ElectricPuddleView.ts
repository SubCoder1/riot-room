import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

import type {
  ElectricPuddleDefinition,
  PowerCutoffDefinition,
} from "../world/ArenaLayout";
import { AccessMarks, accessPaint } from "../world/materials/AccessPaint";
import { onPuddle, outlineFactor } from "../world/PuddleOutline";

/** The access marks' id of the Power Room's cutoff lever (see AccessMarks). */
export const CUTOFF_MARK_ID = "cutoff";

/** The live leads' radius: a rubber extension lead, not a trunk cable. */
const LEAD_RADIUS = 0.016;

/** A cheap, repeatable 0..1 number from two numbers. */
function hash(a: number, b: number): number {
  const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;

  return x - Math.floor(x);
}

/** Arcs that can show at once, and the pieces each is drawn in. */
const ARCS = 34;
const PIECES = 9;
/** Arcs are held inside this share of the puddle's outline (never on dry floor). */
const INSIDE = 0.78;
/** Rings of rain on each open-air puddle, and how far a ring spreads (m). */
const RIPPLES_PER_M2 = 1.7;
const RIPPLE_REACH = 0.24;
/** Seconds the effect takes to die away once the power is cut. */
const FADE_OUT = 0.6;

/** A soft round glow (white in the middle, nothing at the rim). */
function glowTexture(): THREE.DataTexture {
  const size = 32;
  const data = new Uint8Array(size * size * 4);

  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const d = Math.hypot((i + 0.5) / size - 0.5, (j + 0.5) / size - 0.5) * 2;
      const a = Math.max(1 - d, 0);
      const at = (j * size + i) * 4;

      data[at] = 255;
      data[at + 1] = 255;
      data[at + 2] = 255;
      data[at + 3] = Math.round(255 * a * a);
    }
  }

  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);

  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;

  return texture;
}

interface Arc {
  ribbon: THREE.Mesh;
  positions: Float32Array;
  glow: THREE.Mesh;
  /** When it flashes (seconds), and how long. */
  start: number;
  length: number;
  /** When it next goes off. */
  next: number;
}

interface Ripple {
  ring: THREE.Mesh;
  puddle: ElectricPuddleDefinition;
  index: number;
  /** Seconds a ring takes to spread and fade, and where in that it starts. */
  period: number;
  phase: number;
  cycle: number;
}

/**
 * The electrified puddle and the cutoff lever, drawn.
 *
 * A damaged cable end lies at the water's edge inside the doorway: that is the
 * fault. From it, now and then, a short arc runs a little way across the water
 * (never beyond the puddle), with a faint blue wash on the water under it.
 * Between flashes it is plain dark water. Each flash is laid out once and then
 * only fades (a fast rise, a short stutter, a fall), so nothing jitters.
 * Cutting the power fades everything out and leaves the ordinary puddle. No
 * lights are added to the scene (a light here would shine through the wall
 * beside it).
 */
export class ElectricPuddleView {
  public readonly group = new THREE.Group();

  private readonly arcs: Arc[] = [];
  private readonly ripples: Ripple[] = [];
  /** The water's materials, for the slow shimmer. */
  private readonly waterMaterials: THREE.MeshStandardMaterial[] = [];
  /** The puddle the arc being laid belongs to. */
  private puddle: ElectricPuddleDefinition;
  private readonly waters: THREE.Mesh[] = [];
  /** Which puddle each source is in. */
  private readonly owner: ElectricPuddleDefinition[] = [];
  private readonly handle: THREE.Mesh;
  private readonly lampMaterial = new THREE.MeshBasicMaterial({
    color: 0xb02a22,
  });
  private readonly glowMap = glowTexture();
  /** The two places a live cable ends in the water: by the door, and on the east side. */
  private readonly sources: THREE.Vector3[] = [];
  private source = new THREE.Vector3();
  private readonly spot = new THREE.Vector3();
  private readonly end = new THREE.Vector3();
  private lastLive = true;
  private level = 1;
  private lastTime = -1;
  private seed = 1;

  /** The lever's access paint (its geometry is this view's to dispose). */
  private readonly markMeshes: THREE.Mesh[] = [];

  /** `marks`: where the lever's access paint is registered (as CUTOFF_MARK_ID). */
  constructor(
    puddles: readonly ElectricPuddleDefinition[],
    cutoff: PowerCutoffDefinition | undefined,
    marks: AccessMarks = new AccessMarks(),
  ) {
    this.puddle = puddles[0];
    this.group.name = "ElectricPuddle";

    const waterMaterial = new THREE.MeshStandardMaterial({
      color: 0x070b10,
      roughness: 0.04,
      metalness: 0.2,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      // (The outline is built facing down: seen from above it needs both sides.)
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    // Each puddle: an uneven outline of dark water, and two live cable ends in it.
    const cableMaterial = new THREE.MeshStandardMaterial({
      color: 0x111316,
      roughness: 0.8,
    });
    const bareMaterial = new THREE.MeshStandardMaterial({
      color: 0x9a7a4a,
      roughness: 0.5,
    });
    // The live leads, each ending bare in the water (an arcs' source), thin
    // rubber leads lying loose on the floor, led by the points given here:
    //  - in the room, one out of the main panel's spare gland (the lever's
    //    board: the gland's end at x 3.6, 0.135 up, z -22.97) and one plugged
    //    into the generator's third socket (its plug lead rises at x 5.5,
    //    z -22.22: see PowerGrid), both kept clear of the trunk between them;
    //  - on the walkway, two down out of the underside of the distribution
    //    board by the door (x 4.5, z -16.84, 0.4 up), one lying over the
    //    walkway lead on its way west;
    //  - any further puddle (the vault's), two from the sockets on the cable
    //    reel beside the board (its east flange at x 6.72, z -16.45).
    const R = LEAD_RADIUS;
    const y0 = puddles[0].y;
    const v = (x: number, y: number, z: number): THREE.Vector3 =>
      new THREE.Vector3(x, y0 + y, z);
    const routes: THREE.Vector3[][][] = [
      [
        [
          v(3.6, 0.135, -22.97),
          v(3.6, 0.08, -22.88),
          v(3.63, R, -22.72),
          v(3.76, R, -22.2),
          v(3.58, R, -21.3),
          v(3.28, R, -20.4),
        ],
        [v(5.5, R, -22.22), v(5.42, R, -21.85), v(5.4, R, -21.0), v(5.25, R, -20.0)],
      ],
      [
        [
          v(4.39, 0.4, -16.8),
          v(4.39, 0.12, -16.79),
          v(4.36, R, -16.71),
          v(4.2, 0.044 + R, -16.64),
          v(4.0, R, -16.6),
          v(3.0, R, -16.62),
          v(2.3, R, -16.72),
        ],
        [v(4.61, 0.4, -16.8), v(4.61, 0.12, -16.79), v(4.58, R, -16.7)],
      ],
    ];
    const reelLead = (n: number): THREE.Vector3[] => [
      v(6.76, 0.25, -16.45 + (n === 0 ? -0.06 : 0.06)),
      v(6.86, 0.1, -16.45 + (n === 0 ? -0.08 : 0.08)),
      v(7.0, R, -16.42 + (n === 0 ? -0.08 : 0.08)),
    ];

    // A thin flat ring, scaled up as it spreads.
    const rippleGeometry = new THREE.RingGeometry(0.88, 1, 24);

    rippleGeometry.rotateX(-Math.PI / 2);

    puddles.forEach((puddle, index) => {
      const shape = new THREE.Shape();
      const points = 56;

      for (let i = 0; i <= points; i++) {
        const a = (i / points) * Math.PI * 2;
        const lump = outlineFactor(a, index);
        const x = Math.cos(a) * puddle.rx * lump;
        const z = Math.sin(a) * puddle.rz * lump;

        if (i === 0) {
          shape.moveTo(x, z);
        } else {
          shape.lineTo(x, z);
        }
      }

      const geometry = new THREE.ShapeGeometry(shape, 8);

      geometry.rotateX(Math.PI / 2);

      // A gap (a vent grate's strip) is cut out by clipping the same water
      // twice: the part north of it and the part south of it.
      const parts = puddle.gap
        ? [
            new THREE.Plane(new THREE.Vector3(0, 0, -1), puddle.gap.minZ * -1),
            new THREE.Plane(new THREE.Vector3(0, 0, 1), -puddle.gap.maxZ),
          ]
        : [];

      for (const plane of parts.length > 0 ? parts : [null]) {
        const material = plane
          ? Object.assign(waterMaterial.clone(), { clippingPlanes: [plane] })
          : waterMaterial;
        const water = new THREE.Mesh(geometry, material);

        water.position.set(
          puddle.x,
          puddle.y + 0.012 + index * 0.001,
          puddle.z,
        );
        water.receiveShadow = true;
        this.group.add(water);
        this.waters.push(water);
        this.waterMaterials.push(material as THREE.MeshStandardMaterial);
      }

      if (puddle.rain) {
        const drops = Math.min(
          Math.max(Math.round(puddle.rx * puddle.rz * RIPPLES_PER_M2), 12),
          40,
        );

        for (let k = 0; k < drops; k++) {
          const ring = new THREE.Mesh(
            rippleGeometry,
            new THREE.MeshBasicMaterial({
              color: 0xa9bdd2,
              transparent: true,
              opacity: 0,
              depthWrite: false,
              polygonOffset: true,
              polygonOffsetFactor: -4,
              polygonOffsetUnits: -4,
            }),
          );

          // A second, smaller ring inside the first: a drop's ripple is a pair.
          const inner = new THREE.Mesh(rippleGeometry, ring.material);

          inner.scale.setScalar(0.55);
          ring.add(inner);
          ring.visible = false;
          this.group.add(ring);
          this.ripples.push({
            ring,
            puddle,
            index,
            period: 0.7 + 0.6 * hash(k, 21 + index),
            phase: hash(k, 22 + index) * 10,
            cycle: -1,
          });
        }
      }

      for (let n = 0; n < 2; n++) {
        const at = new THREE.Vector3(
          puddle.x + (n === 0 ? -0.3 : 0.38) * puddle.rx,
          puddle.y + 0.04,
          puddle.z + (n === 0 ? -0.45 : -0.3) * puddle.rz,
        );
        // The routed leads end at the water's edge as they are; the reel's
        // long leads to the vault's puddle wander a little on the way.
        const route = routes[index]?.[n];
        const way: THREE.Vector3[] = route ? [...route] : reelLead(n);

        if (!route) {
          const from = way[way.length - 1];
          const steps = Math.max(2, Math.round(from.distanceTo(at) / 1.2));

          for (let i = 1; i < steps; i++) {
            const t = i / steps;
            const sway = Math.sin(t * Math.PI * 3 + n * 2.1) * 0.12;

            way.push(
              new THREE.Vector3(
                from.x + (at.x - from.x) * t,
                puddle.y + R,
                from.z + (at.z - from.z) * t + sway,
              ),
            );
          }
        }

        way.push(new THREE.Vector3(at.x, puddle.y + R, at.z));

        const curve = new THREE.CatmullRomCurve3(way, false, "centripetal");
        const cable = new THREE.Mesh(
          new THREE.TubeGeometry(
            curve,
            Math.max(24, Math.ceil(curve.getLength() / 0.08)),
            R,
            8,
          ),
          cableMaterial,
        );
        const bare = new THREE.Mesh(
          new THREE.CylinderGeometry(0.009, 0.009, 0.09, 6),
          bareMaterial,
        );
        const tip = curve.getTangent(1);

        bare.rotation.order = "YXZ";
        bare.rotation.set(Math.PI / 2, Math.atan2(tip.x, tip.z), 0);
        bare.position.set(at.x + tip.x * 0.04, puddle.y + R, at.z + tip.z * 0.04);
        this.group.add(cable, bare);
        this.sources.push(at);
        this.owner.push(puddle);
      }
    });

    this.source = this.sources[0];

    // The pooled arcs: each a flat ribbon on the water, and a glow under it.
    for (let k = 0; k < ARCS; k++) {
      const positions = new Float32Array((PIECES + 1) * 2 * 3);
      const ribbonGeometry = new THREE.BufferGeometry();
      const index: number[] = [];

      for (let i = 0; i < PIECES; i++) {
        const a = i * 2;

        index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }

      ribbonGeometry.setAttribute(
        "position",
        new THREE.BufferAttribute(positions, 3),
      );
      ribbonGeometry.setIndex(index);

      const ribbon = new THREE.Mesh(
        ribbonGeometry,
        new THREE.MeshBasicMaterial({
          color: 0x86b2ff,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
        }),
      );
      const glow = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({
          map: this.glowMap,
          color: 0x4f86e8,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          polygonOffset: true,
          polygonOffsetFactor: -3,
          polygonOffsetUnits: -3,
        }),
      );

      ribbon.frustumCulled = false;
      ribbon.visible = false;
      glow.rotation.x = -Math.PI / 2;
      glow.visible = false;
      this.group.add(ribbon, glow);
      this.arcs.push({
        ribbon,
        positions,
        glow,
        start: -9,
        length: 0,
        next: k * 0.11,
      });
    }

    // The lever on its box (local +z is out of the wall, turned to face the room).
    this.handle = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 0.26, 0.04),
      new THREE.MeshStandardMaterial({ color: 0x8a8f94, roughness: 0.6 }),
    );

    if (cutoff) {
      const lever = new THREE.Group();
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(0.34, 0.46, 0.1),
        new THREE.MeshStandardMaterial({ color: 0x3a3f44, roughness: 0.85 }),
      );
      const plate = new THREE.Mesh(
        new THREE.BoxGeometry(0.2, 0.05, 0.012),
        new THREE.MeshStandardMaterial({ color: 0xb59a3a, roughness: 0.9 }),
      );
      const hub = new THREE.Mesh(
        new THREE.CylinderGeometry(0.03, 0.03, 0.04, 10),
        new THREE.MeshStandardMaterial({ color: 0x55595d, roughness: 0.5 }),
      );
      const lamp = new THREE.Mesh(
        new THREE.CircleGeometry(0.022, 10),
        this.lampMaterial,
      );

      lever.position.set(
        cutoff.x + cutoff.nx * 0.05,
        cutoff.y,
        cutoff.z + cutoff.nz * 0.05,
      );
      lever.rotation.y = Math.atan2(cutoff.nx, cutoff.nz);
      hub.rotation.x = Math.PI / 2;
      hub.position.set(0, 0.02, 0.07);
      plate.position.set(0, -0.15, 0.056);
      lamp.position.set(0.1, 0.17, 0.056);
      // The handle swings about the hub: up when live, thrown down when cut.
      this.handle.geometry.translate(0, -0.13, 0);
      this.handle.position.set(0, 0.02, 0.09);
      lever.add(box, plate, hub, this.handle, lamp);
      this.addCutoffMarks(lever, marks);
      this.group.add(lever);
    }

    this.setLive(true);
  }

  /**
   * The lever's access paint (lever terms: the box's face at z 0.05, the hub
   * at y 0.02): a border round the face of the box, wrapped a little onto
   * its sides so its edge still shows from along the wall; the arc the
   * handle is thrown along, painted on the face with an arrowhead at its
   * foot; and a sleeve on the grip, which swings with the handle. The brass
   * plate, the lamp and the hub are left clear.
   */
  private addCutoffMarks(lever: THREE.Group, marks: AccessMarks): void {
    const W = 0.34;
    const H = 0.46;
    const FACE = 0.05;
    const band = 0.016;
    const t = 0.004;
    const wrap = 0.024;
    const parts: THREE.BufferGeometry[] = [];
    const box = (
      w: number,
      h: number,
      d: number,
      x: number,
      y: number,
      z: number,
    ): void => {
      parts.push(new THREE.BoxGeometry(w, h, d).translate(x, y, z));
    };

    // The border on the face.
    for (const s of [-1, 1]) {
      box(W, band, t, 0, s * (H / 2 - band / 2), FACE + t / 2);
      box(band, H - 2 * band, t, s * (W / 2 - band / 2), 0, FACE + t / 2);
    }

    // ...wrapped round onto the sides, top and bottom at the front edge.
    for (const s of [-1, 1]) {
      box(t, H + 2 * t, wrap, s * (W / 2 + t / 2), 0, FACE - wrap / 2 + t);
      box(W, t, wrap, 0, s * (H / 2 + t / 2), FACE - wrap / 2 + t);
    }

    // The throw: from up and to the right, round past the lamp's side, down.
    const r = 0.119;
    const from = THREE.MathUtils.degToRad(-80);
    const sweep = THREE.MathUtils.degToRad(135);

    parts.push(
      new THREE.RingGeometry(r - 0.006, r + 0.006, 24, 1, from, sweep).translate(
        0,
        0.02,
        FACE + 0.002,
      ),
    );

    // The arrowhead at the foot of the arc, pointing on round (clockwise).
    const end = new THREE.Vector2(Math.cos(from), Math.sin(from)).multiplyScalar(r);
    const out = new THREE.Vector2(Math.cos(from), Math.sin(from));
    const along = new THREE.Vector2(Math.sin(from), -Math.cos(from));
    const head = new THREE.Shape([
      end.clone().addScaledVector(out, 0.022),
      end.clone().addScaledVector(along, 0.036),
      end.clone().addScaledVector(out, -0.022),
    ]);

    parts.push(new THREE.ShapeGeometry(head).translate(0, 0.02, FACE + 0.002));

    const paint = new THREE.Mesh(mergeGeometries(parts, false), accessPaint());

    for (const p of parts) p.dispose();

    paint.name = "access-marks";
    lever.add(paint);

    // The grip: the outer end of the handle (it reaches 0.26 from the hub).
    const grip = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 0.085, 0.05).translate(0, -0.215, 0),
      accessPaint(),
    );

    grip.name = "access-marks";
    this.handle.add(grip);
    marks.add(CUTOFF_MARK_ID, paint, grip);
    this.markMeshes.push(paint, grip);
  }

  /** Shows the lever thrown or not, and the lamp's colour. */
  private setLive(live: boolean): void {
    this.handle.rotation.z = live ? Math.PI * 0.85 : -0.15;
    this.lampMaterial.color.setHex(live ? 0xb02a22 : 0x2f6b3a);
  }

  /** Whether (x, z) is well inside the water's outline (arcs and glows stay in). */
  private inside(x: number, z: number): boolean {
    const dx = (x - this.puddle.x) / (this.puddle.rx * INSIDE);
    const dz = (z - this.puddle.z) / (this.puddle.rz * INSIDE);

    const gap = this.puddle.gap;

    return (
      dx * dx + dz * dz <= 1 &&
      // (An arc stays on its cable's side of the gap: none runs across a grate.)
      !(
        gap &&
        (this.source.z < gap.minZ ? z > gap.minZ - 0.3 : z < gap.maxZ + 0.3)
      )
    );
  }

  /** A point on the water of the current puddle (an angle round it, how far out). */
  private onWater(out: THREE.Vector3, around: number, inner: number): void {
    const a = around * Math.PI * 2;
    const r = Math.sqrt(inner) * 0.8;

    out.set(
      this.puddle.x + Math.cos(a) * this.puddle.rx * r,
      this.puddle.y + 0.03,
      this.puddle.z + Math.sin(a) * this.puddle.rz * r,
    );

    // (Never in a gap, and held inside the outline.)
    for (let i = 0; i < 12 && !this.inside(out.x, out.z); i++) {
      out.x += (this.puddle.x - out.x) * 0.25;
      out.z += (this.puddle.z - out.z) * 0.25;
    }
  }

  /** Pulls a point back toward the fault until it is inside the water. */
  private holdInside(point: THREE.Vector3): void {
    for (let i = 0; i < 12 && !this.inside(point.x, point.z); i++) {
      point.x += (this.source.x - point.x) * 0.25;
      point.z += (this.source.z - point.z) * 0.25;
    }
  }

  /** Lays one arc: from the fault a short way over the water. */
  private lay(arc: Arc, time: number, k: number): void {
    const s = this.seed * 13 + k;

    // Discharges are scattered over the water; one in four starts at a cable's
    // bare end. Each is a small arc between nearby points.
    const pick = Math.floor(hash(s, 7) * this.sources.length);

    this.puddle = this.owner[pick];

    if (hash(s, 8) < 0.25) {
      this.source = this.sources[pick];
    } else {
      this.source = this.spot;
      this.onWater(this.spot, hash(s, 9), hash(s, 10));
    }

    const reach = 0.15 + 0.4 * hash(s, 1);
    // Mostly toward the doorway (+z), fanning to either side.
    const heading = hash(s, 2) * Math.PI * 2;

    this.end.set(
      this.source.x + Math.cos(heading) * reach,
      this.source.y,
      this.source.z + Math.sin(heading) * reach,
    );
    this.holdInside(this.end);
    arc.start = time;
    arc.length = 0.1 + 0.16 * hash(s, 3);

    const dx = this.end.x - this.source.x;
    const dz = this.end.z - this.source.z;
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len;
    const nz = dx / len;

    for (let i = 0; i <= PIECES; i++) {
      const t = i / PIECES;
      // A gentle wander (an arc, not a crack), eased to nothing at both ends.
      const bend = Math.sin(t * Math.PI) * (hash(s + i, 4) - 0.5) * 0.07;
      const x = this.source.x + dx * t + nx * bend;
      const z = this.source.z + dz * t + nz * bend;
      // A few centimetres wide, thinnest at its tip.
      const half = 0.017 * (1 - 0.5 * t);
      const y = this.puddle.y + 0.026;

      arc.positions.set([x - nx * half, y, z - nz * half], i * 6);
      arc.positions.set([x + nx * half, y, z + nz * half], i * 6 + 3);
    }

    (
      arc.ribbon.geometry.getAttribute("position") as THREE.BufferAttribute
    ).needsUpdate = true;
    arc.ribbon.geometry.computeBoundingSphere();

    // The wash on the water sits under the middle of the arc.
    const size = 0.7 + len * 1.6;

    arc.glow.position.set(
      this.source.x + dx * 0.5,
      this.puddle.y + 0.02,
      this.source.z + dz * 0.5,
    );
    arc.glow.scale.set(size, size, 1);
  }

  /** The brightness of a flash `age` seconds into its `length`: a fast rise, a stutter, a fall. */
  private envelope(age: number, length: number): number {
    if (age < 0 || age > length) {
      return 0;
    }

    const t = age / length;

    if (t < 0.12) {
      return t / 0.12;
    }

    // One short dip in the middle, then a smooth fall.
    return (1 - t) * (t > 0.4 && t < 0.55 ? 0.45 : 1);
  }

  /** Raindrops landing on the open-air water: a ring spreads from each and fades. */
  private rain(time: number): void {
    for (const [k, r] of this.ripples.entries()) {
      const t = time / r.period + r.phase;
      const cycle = Math.floor(t);
      const age = t - cycle;

      if (cycle !== r.cycle) {
        r.cycle = cycle;

        // A new drop: somewhere on the water, pulled in until it is on it.
        const a = hash(cycle, k + 40) * Math.PI * 2;
        const d = Math.sqrt(hash(k + 70, cycle));
        let x = r.puddle.x + Math.cos(a) * r.puddle.rx * d;
        let z = r.puddle.z + Math.sin(a) * r.puddle.rz * d;

        for (let i = 0; i < 8 && !onPuddle(r.puddle, r.index, x, z); i++) {
          x = r.puddle.x + (x - r.puddle.x) * 0.8;
          z = r.puddle.z + (z - r.puddle.z) * 0.8;
        }

        r.ring.position.set(x, r.puddle.y + 0.018 + r.index * 0.001, z);
      }

      const fade = (1 - age) * (1 - age);
      const size = Math.max(age * RIPPLE_REACH, 0.001);

      r.ring.visible = fade > 0.02 && age > 0.02;
      r.ring.scale.set(size, 1, size);
      (r.ring.material as THREE.MeshBasicMaterial).opacity = 0.5 * fade;
    }
  }

  /** Draws the current state (`time` in seconds). */
  public update(time: number, live: boolean): void {
    this.rain(time);

    // The water is never still: its sheen swells and dims slowly, out of step
    // from one puddle to the next.
    this.waterMaterials.forEach((material, i) => {
      material.opacity = 0.62 + 0.05 * Math.sin(time * 1.3 + i * 1.7);
      material.roughness = 0.04 + 0.03 * (0.5 + 0.5 * Math.sin(time * 0.9 + i));
    });

    if (live !== this.lastLive) {
      this.lastLive = live;
      this.setLive(live);
    }

    const dt = this.lastTime < 0 ? 0 : Math.min(time - this.lastTime, 0.1);

    this.lastTime = time;
    // The power eases in and out: cut, everything fades over a moment.
    this.level = live
      ? Math.min(this.level + dt / 0.15, 1)
      : Math.max(this.level - dt / FADE_OUT, 0);

    // Always at work: each arc goes off again a moment after it ends, on its
    // own beat, so several are lit at any time (and none on a shared rhythm).
    if (live) {
      this.arcs.forEach((arc, k) => {
        if (time >= arc.next) {
          this.seed += 1;
          this.lay(arc, time, k);
          arc.next = time + arc.length + 0.02 + 0.25 * hash(this.seed, 5);
        }
      });
    }

    for (const arc of this.arcs) {
      const e = this.envelope(time - arc.start, arc.length) * this.level;
      const on = e > 0.01;

      arc.ribbon.visible = on;
      arc.glow.visible = on;

      if (on) {
        (arc.ribbon.material as THREE.MeshBasicMaterial).opacity = 0.95 * e;
        (arc.glow.material as THREE.MeshBasicMaterial).opacity = 0.5 * e;
      }
    }
  }

  public dispose(): void {
    for (const water of this.waters) {
      water.geometry.dispose();
    }

    (this.waters[0].material as THREE.Material).dispose();

    for (const arc of this.arcs) {
      arc.ribbon.geometry.dispose();
      (arc.ribbon.material as THREE.Material).dispose();
      arc.glow.geometry.dispose();
      (arc.glow.material as THREE.Material).dispose();
    }

    for (const r of this.ripples) {
      (r.ring.material as THREE.Material).dispose();
    }

    this.ripples[0]?.ring.geometry.dispose();

    for (const m of this.markMeshes) m.geometry.dispose();

    this.glowMap.dispose();
    this.lampMaterial.dispose();
    this.group.removeFromParent();
  }
}
