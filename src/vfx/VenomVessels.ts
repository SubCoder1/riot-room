import * as THREE from "three";

import { dynamicDecayAt } from "../world/LightRegions";
import { CHAMBER_LIGHT } from "../world/NightLights";
import { CHAMBER_FLOOR, RACK_VENOM_TUBE } from "../world/RuinsChamber";
import {
  VENOM_PANEL,
  VENOM_SIGHT_GLASSES,
  VENOM_VAPOUR_JOINTS,
  VENOM_VESSELS,
} from "../world/VenomStore";
import { WORK_TUBE } from "../world/VenomWorkArea";
import { GeneratorSmoke } from "./GeneratorSmoke";

/**
 * What still moves in the Ruins chamber's Venom installation (its steel is
 * drawn as fittings: see VenomStore):
 *
 *  - two glass vessels, the glass dirty and scratched (a small canvas
 *    texture), each holding murky dark-green Venom that churns slowly;
 *  - bubbles rising through it at their own pace, now and then a big one
 *    that breaks the surface and sets it rippling;
 *  - the fluid creeping through the pipes' sight glasses;
 *  - the control panel's lamps: one steady, one blinking, one dead;
 *  - a weak wisp of vapour from an old joint every few seconds (the
 *    generators' smoke, reused);
 *  - one dim green fill light at the vessels (no shadow, kept in the
 *    chamber's light region like a fire's), wavering with the boiling.
 *
 * Nothing is simulated: the fluid is a shader on a cylinder, the bubbles a
 * pool of instances moved on the CPU (a few dozen matrices a frame).
 */

const BUBBLES_PER_VESSEL = 24;
/** The fluid inside the glass: a little short of its wall. */
const INSET = 0.012;

// (Linear colours: a dark, murky green, never neon.)
const DEEP = new THREE.Color(0.005, 0.02, 0.008);
const MURK = new THREE.Color(0.02, 0.075, 0.026);
// The storage bay's sealed tube: fresh compound, a richer green with a faint
// glow of its own (still well short of neon).
const RICH_DEEP = new THREE.Color(0.012, 0.075, 0.022);
const RICH_MURK = new THREE.Color(0.05, 0.3, 0.085);

/**
 * Every vessel drawn: the processing corner's two (murky, boiling), then the
 * intact tube on the storage bay's rack (rich, a few bubbles hanging in it,
 * rising slowly).
 */
const ALL_VESSELS = [
  ...VENOM_VESSELS.map((v) => ({
    ...v,
    rich: false,
    bubbles: BUBBLES_PER_VESSEL,
    rise: 1,
  })),
  { ...RACK_VENOM_TUBE, rich: true, bubbles: 9, rise: 0.3 },
  // The work area's intact tube on its stand: the same fresh compound. (It
  // stands in the hall's haze, under its lamps: its glass is kept thinner,
  // so the grime on it does not turn the fluid behind it milky.)
  { ...WORK_TUBE, rich: true, bubbles: 11, rise: 0.35, glassOpacity: 0.5 },
];

interface Bubble {
  x: number;
  z: number;
  y: number;
  speed: number;
  size: number;
  big: boolean;
  phase: number;
  /** Seconds before it starts to rise (bubbles come irregularly). */
  wait: number;
}

interface Vessel {
  x: number;
  z: number;
  r: number;
  bottom: number;
  surface: number;
  /** How fast its bubbles rise (1 boiling, less where they hang). */
  rise: number;
  bubbles: Bubble[];
  surfaceUniforms: { uRipple: { value: THREE.Vector4 } };
  burst: THREE.Mesh;
  burstAge: number;
}

const VOLUME_VERTEX = /* glsl */ `
  varying vec3 vLocal;
  void main() {
    vLocal = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
  }
`;

const VOLUME_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uHeight;
  uniform float uSeed;
  uniform float uPulse;
  uniform vec3 uDeep;
  uniform vec3 uMurk;
  varying vec3 vLocal;

  float wave( vec2 p ) { return sin( p.x ) * sin( p.y * 1.3 + 1.7 ); }

  void main() {
    float h = clamp( vLocal.y / uHeight + 0.5, 0.0, 1.0 );
    float a = atan( vLocal.z, vLocal.x );
    // Slow churning clouds in the fluid, two scales moving different ways.
    float churn = wave( vec2( a * 3.0 + uTime * 0.31 + uSeed, h * 9.0 - uTime * 0.7 ) ) * 0.5
      + wave( vec2( a * 7.0 - uTime * 0.47, h * 19.0 + uTime * 1.2 + uSeed ) ) * 0.25;
    vec3 col = mix( uDeep, uMurk, clamp( h * 0.75 + churn * 0.3 + 0.12, 0.0, 1.0 ) );
    // Sediment settled at the bottom, darker.
    col *= mix( 0.4, 1.0, smoothstep( 0.0, 0.14, h ) );
    gl_FragColor = vec4( col * uPulse, 0.9 );
    #include <colorspace_fragment>
  }
`;

const SURFACE_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform vec4 uRipple;
  varying float vLift;
  void main() {
    vec3 p = position;
    // An uneven, restless surface: never flat, never regular.
    float lift = 0.004 * sin( p.x * 41.0 + uTime * 4.3 ) * sin( p.z * 33.0 - uTime * 3.1 )
      + 0.0025 * sin( ( p.x + p.z ) * 67.0 + uTime * 6.7 );
    // The ring spreading from where a big bubble broke.
    float d = distance( p.xz, uRipple.xy );
    float age = uRipple.z;
    lift += uRipple.w * exp( -age * 3.5 ) * sin( d * 95.0 - age * 20.0 ) * 0.009
      * smoothstep( 0.0, 0.03, age ) * ( 1.0 - smoothstep( 0.0, 0.2, d - age * 0.25 ) );
    p.y += lift;
    vLift = lift;
    gl_Position = projectionMatrix * modelViewMatrix * vec4( p, 1.0 );
  }
`;

const SURFACE_FRAGMENT = /* glsl */ `
  uniform vec3 uMurk;
  uniform float uPulse;
  varying float vLift;
  void main() {
    // Scum on the crests.
    vec3 col = uMurk * ( 1.05 + vLift * 70.0 );
    gl_FragColor = vec4( col * uPulse, 0.93 );
    #include <colorspace_fragment>
  }
`;

const FLOW_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform vec3 uAxis;
  uniform vec3 uDeep;
  uniform vec3 uMurk;
  varying vec3 vLocal;
  void main() {
    float along = dot( vLocal, uAxis );
    // Slugs of thicker fluid creeping through.
    float slug = smoothstep( 0.55, 1.0, sin( along * 55.0 - uTime * 2.6 ) * 0.5 + 0.5 );
    gl_FragColor = vec4( mix( uDeep, uMurk * 1.2, 0.45 + 0.55 * slug ), 0.92 );
    #include <colorspace_fragment>
  }
`;

/** Dirty, scratched glass: mostly clear, grime low down, streaks, scratches. */
function grimeTexture(fill: number, seed: number): THREE.Texture | null {
  if (typeof document === "undefined") return null;

  const canvas = document.createElement("canvas");

  canvas.width = 128;
  canvas.height = 256;

  const g = canvas.getContext("2d");

  if (!g) return null;

  let s = seed;
  const random = (): number => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;

    return s / 4294967296;
  };

  g.fillStyle = "rgba(120, 130, 118, 0.05)";
  g.fillRect(0, 0, 128, 256);

  // Grime thick at the foot, thinning up the glass.
  const foot = g.createLinearGradient(0, 256, 0, 150);

  foot.addColorStop(0, "rgba(38, 34, 24, 0.75)");
  foot.addColorStop(1, "rgba(38, 34, 24, 0)");
  g.fillStyle = foot;
  g.fillRect(0, 150, 128, 106);

  // The tide mark where the fluid has stood for years.
  const tide = 256 * (1 - fill);

  g.fillStyle = "rgba(60, 70, 40, 0.5)";
  g.fillRect(0, tide - 5, 128, 7);

  // Dirty streaks running down, cloudy smears.
  for (let k = 0; k < 14; k++) {
    g.fillStyle = `rgba(45, 40, 30, ${0.18 + random() * 0.25})`;
    g.fillRect(
      random() * 128,
      random() * 120,
      2 + random() * 5,
      40 + random() * 120,
    );
  }

  for (let k = 0; k < 6; k++) {
    g.fillStyle = `rgba(120, 125, 110, ${0.1 + random() * 0.12})`;
    g.beginPath();
    g.ellipse(
      random() * 128,
      random() * 256,
      10 + random() * 20,
      6 + random() * 14,
      random() * 3,
      0,
      Math.PI * 2,
    );
    g.fill();
  }

  // Scratches: thin pale lines at odd angles.
  g.strokeStyle = "rgba(210, 215, 205, 0.4)";
  g.lineWidth = 1;

  for (let k = 0; k < 22; k++) {
    const x = random() * 128;
    const y = random() * 256;
    const a = random() * Math.PI;
    const l = 6 + random() * 26;

    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);

  texture.colorSpace = THREE.SRGBColorSpace;

  return texture;
}

export class VenomVessels {
  public readonly group = new THREE.Group();
  /** The fill light (add it to the scene once, at start, so no shader recompiles). */
  public readonly light = new THREE.PointLight(
    0x2f8f3c,
    2.4 * CHAMBER_LIGHT,
    4.5,
    2,
  );
  /**
   * The storage bay's intact tube's own faint glow on the rack round it
   * (add it with the other lights, at start; no shadow).
   */
  public readonly rackLight = new THREE.PointLight(
    0x37c95c,
    0.9 * CHAMBER_LIGHT,
    2.4,
    2,
  );
  /**
   * The work area's tube: a faint glow over the worktable beside it, so the
   * tube reads from the hall without lighting the room (add it with the
   * other lights, at start; no shadow).
   */
  public readonly workLight = new THREE.PointLight(
    0x37c95c,
    0.65 * CHAMBER_LIGHT,
    2.2,
    2,
  );

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly textures: THREE.Texture[] = [];
  private readonly vessels: Vessel[] = [];
  private readonly bubbles: THREE.InstancedMesh;
  private readonly volumeUniforms: Array<Record<string, THREE.IUniform>> = [];
  private readonly flowUniforms: Array<Record<string, THREE.IUniform>> = [];
  private readonly surfaceUniforms: Array<Record<string, THREE.IUniform>> = [];
  private readonly lamps: THREE.MeshBasicMaterial[] = [];
  private readonly vapour: GeneratorSmoke;
  /** When each joint next lets vapour out, and until when it does. */
  private readonly vents = VENOM_VAPOUR_JOINTS.map((j, i) => ({
    id: j.id,
    next: 2 + i * 2.7,
    until: 0,
  }));
  private readonly matrix = new THREE.Matrix4();
  private readonly quaternion = new THREE.Quaternion();
  private readonly scale = new THREE.Vector3();
  private readonly at = new THREE.Vector3();
  private time = 0;

  constructor() {
    this.group.name = "venom-vessels";
    // (Set out on the chamber's own floor, which is sunk in the world.)
    this.group.position.y = CHAMBER_FLOOR;

    const glassFor = (
      fill: number,
      seed: number,
      opacity = 1,
    ): THREE.Material => {
      const map = grimeTexture(fill, seed);

      if (map) this.textures.push(map);

      const m = new THREE.MeshStandardMaterial({
        color: 0x8a948a,
        map,
        transparent: true,
        opacity: (map ? 1 : 0.25) * opacity,
        roughness: 0.35,
        metalness: 0.05,
        depthWrite: false,
      });

      this.materials.push(m);

      return m;
    };

    ALL_VESSELS.forEach((v, i) => {
      const height = v.height * v.fill;
      const inner = v.r - INSET;
      const bottom = v.base + 0.04;
      const volumeUniforms = {
        uTime: { value: 0 },
        uHeight: { value: height },
        uSeed: { value: i * 2.3 },
        uPulse: { value: 1 },
        uDeep: { value: v.rich ? RICH_DEEP : DEEP },
        uMurk: { value: v.rich ? RICH_MURK : MURK },
      };
      const volume = this.mesh(
        new THREE.CylinderGeometry(inner, inner, height, 24, 1, true),
        new THREE.ShaderMaterial({
          uniforms: volumeUniforms,
          vertexShader: VOLUME_VERTEX,
          fragmentShader: VOLUME_FRAGMENT,
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );

      volume.position.set(v.x, bottom + height / 2, v.z);
      volume.renderOrder = 3;
      this.volumeUniforms.push(volumeUniforms);

      const surfaceGeometry = new THREE.RingGeometry(0, inner, 28, 5);

      surfaceGeometry.rotateX(-Math.PI / 2);

      const surfaceUniforms = {
        uTime: { value: 0 },
        uRipple: { value: new THREE.Vector4(0, 0, 9, 0) },
        uMurk: { value: v.rich ? RICH_MURK : MURK },
        uPulse: { value: 1 },
      };
      const surface = this.mesh(
        surfaceGeometry,
        new THREE.ShaderMaterial({
          uniforms: surfaceUniforms,
          vertexShader: SURFACE_VERTEX,
          fragmentShader: SURFACE_FRAGMENT,
          transparent: true,
          depthWrite: false,
        }),
      );

      surface.position.set(v.x, bottom + height, v.z);
      surface.renderOrder = 5;
      this.surfaceUniforms.push(surfaceUniforms);

      const glass = this.mesh(
        new THREE.CylinderGeometry(v.r, v.r, v.height, 28, 1, true),
        glassFor(
          v.fill,
          77 + i * 31,
          "glassOpacity" in v ? v.glassOpacity : undefined,
        ),
      );

      glass.position.set(v.x, v.base + v.height / 2, v.z);
      glass.renderOrder = 6;

      // The splash when a big bubble breaks: a little dome that swells and goes.
      const burstMaterial = new THREE.MeshBasicMaterial({
        color: 0x355e33,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });

      this.materials.push(burstMaterial);

      const burst = this.mesh(
        new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2),
        burstMaterial,
      );

      burst.visible = false;
      burst.renderOrder = 5;

      this.vessels.push({
        x: v.x,
        z: v.z,
        r: inner,
        bottom,
        surface: bottom + height,
        rise: v.rise,
        bubbles: Array.from({ length: v.bubbles }, (_, k) =>
          this.newBubble(inner, bottom, k * 0.37 + i),
        ),
        surfaceUniforms,
        burst,
        burstAge: 9,
      });
    });

    // The bubbles, all vessels' in one instanced mesh.
    const bubbleMaterial = new THREE.MeshBasicMaterial({
      color: 0x3f6e3d,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });

    this.materials.push(bubbleMaterial);
    this.bubbles = new THREE.InstancedMesh(
      new THREE.SphereGeometry(1, 7, 5),
      bubbleMaterial,
      this.vessels.reduce((n, v) => n + v.bubbles.length, 0),
    );
    this.geometries.push(this.bubbles.geometry);
    this.bubbles.frustumCulled = false;
    this.bubbles.renderOrder = 4;
    this.group.add(this.bubbles);

    // The sight glasses on the pipes: glass round a creeping core.
    for (const sg of VENOM_SIGHT_GLASSES) {
      const flowUniforms = {
        uTime: { value: 0 },
        uAxis: {
          value: new THREE.Vector3(
            sg.axis === "x" ? 1 : 0,
            sg.axis === "y" ? 1 : 0,
            0,
          ),
        },
        uDeep: { value: DEEP },
        uMurk: { value: MURK },
      };
      const core = new THREE.CylinderGeometry(
        0.022,
        0.022,
        sg.length,
        10,
        1,
        true,
      );
      const shell = new THREE.CylinderGeometry(
        0.03,
        0.03,
        sg.length,
        12,
        1,
        true,
      );

      if (sg.axis === "x") {
        core.rotateZ(Math.PI / 2);
        shell.rotateZ(Math.PI / 2);
      }

      const fluid = this.mesh(
        core,
        new THREE.ShaderMaterial({
          uniforms: flowUniforms,
          vertexShader: VOLUME_VERTEX,
          fragmentShader: FLOW_FRAGMENT,
          transparent: true,
          depthWrite: false,
        }),
      );

      fluid.position.set(sg.x, sg.y, sg.z);
      fluid.renderOrder = 3;
      this.flowUniforms.push(flowUniforms);

      const glass = this.mesh(shell, glassFor(0.5, 5 + sg.x * 10));

      glass.position.set(sg.x, sg.y, sg.z);
      glass.renderOrder = 6;
    }

    // The panel's lamps: steady green, a blinking green, a dead one (no red
    // or amber is left in the chamber).
    const P = VENOM_PANEL;
    const lampGeometry = new THREE.CylinderGeometry(0.012, 0.012, 0.012, 10);

    lampGeometry.rotateX(Math.PI / 2);

    [0x2a9a40, 0x3fd060, 0x0a1a0e].forEach((color, i) => {
      const m = new THREE.MeshBasicMaterial({ color, toneMapped: false });

      this.materials.push(m);
      this.lamps.push(m);

      const lamp = new THREE.Mesh(lampGeometry, m);

      lamp.position.set(
        P.x + 0.05 + i * 0.05,
        P.y1 - 0.12,
        P.z + P.depth + 0.024,
      );
      this.group.add(lamp);
    });
    this.geometries.push(lampGeometry);

    // The vapour: the generators' trickle, paler and thinner, off until a
    // joint lets some out.
    this.vapour = new GeneratorSmoke(
      VENOM_VAPOUR_JOINTS.map((j) => ({
        id: j.id,
        exhaust: { x: j.x, y: j.y, z: j.z },
      })),
      0x56625a,
    );

    for (const j of VENOM_VAPOUR_JOINTS) this.vapour.setRunning(j.id, false);

    this.group.add(this.vapour.group);

    // The fill light: low at the vessels, toward the room.
    this.light.name = "venom-vessels-light";
    this.light.castShadow = false;
    // (Between the tank and the first vessel, so it catches both.)
    this.light.position.set(32.35, 1.2 + CHAMBER_FLOOR, -6.05);

    // The rack tube's glow: just in front of it, at the fluid's height.
    const rack = RACK_VENOM_TUBE;

    this.rackLight.name = "venom-rack-tube-light";
    this.rackLight.castShadow = false;
    this.rackLight.position.set(
      rack.x,
      rack.base + rack.height * rack.fill * 0.6 + CHAMBER_FLOOR,
      rack.z - rack.r - 0.28,
    );

    // The work tube's: over the worktable's north end, off to the side of
    // the tube (not between it and the hall, where it would wash the glass
    // out), a little above the fluid's line.
    this.workLight.name = "venom-work-tube-light";
    this.workLight.castShadow = false;
    this.workLight.position.set(
      WORK_TUBE.x - 0.58,
      WORK_TUBE.base + WORK_TUBE.height * WORK_TUBE.fill + 0.15 + CHAMBER_FLOOR,
      WORK_TUBE.z - 0.5,
    );
  }

  private mesh(
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
  ): THREE.Mesh {
    this.geometries.push(geometry);

    if (!this.materials.includes(material)) this.materials.push(material);

    const mesh = new THREE.Mesh(geometry, material);

    this.group.add(mesh);

    return mesh;
  }

  private newBubble(r: number, bottom: number, seed: number): Bubble {
    const big = Math.random() < 0.09;
    const a = Math.random() * Math.PI * 2;
    const d = Math.sqrt(Math.random()) * r * 0.78;

    return {
      x: Math.cos(a) * d,
      z: Math.sin(a) * d,
      y: bottom + Math.random() * 0.02,
      speed: big ? 0.06 + Math.random() * 0.05 : 0.1 + Math.random() * 0.22,
      size: big ? 0.026 + Math.random() * 0.016 : 0.004 + Math.random() * 0.01,
      big,
      phase: seed * 3.1 + Math.random() * 6,
      wait: Math.random() * 1.2,
    };
  }

  public update(dt: number): void {
    this.time += dt;

    const t = this.time;
    // The boiling's strength wavers: a slow swell with a quicker stutter.
    const pulse =
      0.9 +
      0.07 * Math.sin(t * 0.9) +
      0.04 * Math.sin(t * 5.3 + Math.sin(t * 1.7));

    for (const u of this.volumeUniforms) {
      u.uTime.value = t;
      u.uPulse.value = pulse;
    }
    for (const u of this.surfaceUniforms) {
      u.uTime.value = t;
      u.uPulse.value = pulse;
    }
    for (const u of this.flowUniforms) u.uTime.value = t;

    let index = 0;

    this.vessels.forEach((v, vi) => {
      for (const b of v.bubbles) {
        if (b.wait > 0) {
          b.wait -= dt;
          this.scale.setScalar(0);
        } else {
          // Rising unevenly, a little faster as it goes, wobbling.
          b.y += b.speed * v.rise * dt * (1 + 0.35 * Math.sin(t * 6 + b.phase));
          b.speed += dt * 0.04 * v.rise;
          this.scale.set(b.size, b.size * (b.big ? 0.8 : 1), b.size);

          if (b.y + b.size > v.surface) {
            if (b.big) this.pop(v, b);

            Object.assign(b, this.newBubble(v.r, v.bottom, vi + index));
            this.scale.setScalar(0);
          }
        }

        const wobble = (b.big ? 0.008 : 0.004) * Math.sin(t * 7.3 + b.phase);

        this.at.set(v.x + b.x + wobble, b.y, v.z + b.z + wobble * 0.6);
        this.matrix.compose(this.at, this.quaternion, this.scale);
        this.bubbles.setMatrixAt(index, this.matrix);
        index++;
      }

      // The ripple from the last pop ages; the splash swells and goes.
      v.surfaceUniforms.uRipple.value.z += dt;
      v.burstAge += dt;

      const burst = v.burst;
      const life = 0.28;

      if (v.burstAge < life) {
        const k = v.burstAge / life;

        burst.visible = true;
        burst.scale.setScalar(0.03 + 0.03 * k);
        (burst.material as THREE.MeshBasicMaterial).opacity = 0.55 * (1 - k);
      } else {
        burst.visible = false;
      }
    });

    this.bubbles.instanceMatrix.needsUpdate = true;

    // The panel: one lamp steady but for a rare dip, one blinking, the third
    // long dead.
    this.lamps[0].color.setHex(Math.sin(t * 13) > 0.97 ? 0x124a1e : 0x2a9a40);
    this.lamps[1].color.setHex(t % 1.6 < 0.55 ? 0x3fd060 : 0x0c2412);

    // Vapour from the joints: a short wisp now and then, never regular.
    for (const vent of this.vents) {
      if (t >= vent.next) {
        vent.until = t + 0.6 + Math.random() * 1.1;
        vent.next = vent.until + 4 + Math.random() * 7;
      }

      this.vapour.setRunning(vent.id, t < vent.until);
    }

    this.vapour.update(dt);

    // The fill light follows the boiling; it is kept to the chamber's region.
    this.light.intensity = 2.4 * CHAMBER_LIGHT * pulse;
    this.rackLight.intensity =
      0.9 * CHAMBER_LIGHT * (0.95 + 0.05 * Math.sin(t * 0.7));
    this.workLight.intensity =
      0.65 * CHAMBER_LIGHT * (0.95 + 0.05 * Math.sin(t * 0.6 + 1.3));

    for (const l of [this.light, this.rackLight, this.workLight]) {
      l.decay = dynamicDecayAt(l.position.x, l.position.y, l.position.z);
    }
  }

  /** A big bubble broke the surface at (x, z) in a vessel. */
  private pop(v: Vessel, b: Bubble): void {
    // (The surface's own terms: it is centred on the vessel.)
    v.surfaceUniforms.uRipple.value.set(b.x, b.z, 0, 1);
    v.burst.position.set(v.x + b.x, v.surface, v.z + b.z);
    v.burstAge = 0;
  }

  public dispose(): void {
    this.vapour.dispose();

    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    for (const tex of this.textures) tex.dispose();

    this.light.removeFromParent();
    this.rackLight.removeFromParent();
    this.workLight.removeFromParent();
    this.group.removeFromParent();
  }
}
