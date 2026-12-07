import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

import { BREACH_TIMING, type BreachBarrels } from "../combat/BreachBarrels";
import type { ArenaLayout, PileDefinition } from "../world/ArenaLayout";
import { dynamicDecayAt } from "../world/LightRegions";
import { masonrySource } from "../world/MasonryGeometry";
import { AccessMarks, accessPaint } from "../world/materials/AccessPaint";
import { createPiles } from "../world/PileMeshes";
import {
  EXIT_BARRELS,
  EXIT_INDICATORS,
  EXIT_LAMP,
  RUINS_EXIT,
  buildPlug,
  exitFloor,
  exitPaint,
  type PlugPiece,
} from "../world/RuinsExit";
import { buildScorch, scorchAt } from "./ExitScorch";
import { createPuffTexture } from "./SoftTexture";
import {
  FLAME_INNER_BOTTOM,
  FLAME_INNER_TOP,
  FLAME_OUTER_BOTTOM,
  FLAME_OUTER_TOP,
  createFlameGeometry,
  createFlameMaterial,
} from "./ThrowableMeshes";

const TONGUES = 5;
const SPARKS = 14;
const PUFFS = 16;
/** Seconds the dust hangs after the first blast. */
const DUST_LIFE = 7.5;
const FRAGMENTS = 4;

/** The red tube's light, and the tube itself. */
const LAMP_LIGHT = new THREE.Color(0xff2c1c);
const LAMP_TUBE = new THREE.Color(0xe84434);
const LAMP_STRENGTH = 1.85;
const BLAST_GLOW = new THREE.Color(0xff8a3a);
const SKY_GLOW = new THREE.Color(0xcadcff);
/** Lightning through the break: the shaft of it, and what comes off the floor. */
const SHAFT_STRENGTH = 40;
const GROUND_STRENGTH = 135;
const BOUNCE_STRENGTH = 4.5;
/** The yellow brushed on the brickwork: thin and dirty, and where it lay thick. */
const MARK_THIN = new THREE.Color(0x6b5a30);
const MARK_THICK = new THREE.Color(0xb0922f);
/** A crack through the brickwork. */
const CRACK = new THREE.Color(0x140e0b);
/** The access marks' id of the exit's drums: one for the four of them. */
export const DRUMS_MARK_ID = "ruins-exit-drums";

/** A stable pseudo-random number in [0, 1) from a seed and a channel. */
function hash(seed: number, channel: number): number {
  const x = Math.sin(seed * 12.9898 + channel * 78.233) * 43758.5453;

  return x - Math.floor(x);
}

/** One part of a barrel in one colour, ready to merge. */
function painted(
  geometry: THREE.BufferGeometry,
  color: number,
  y: number,
): THREE.BufferGeometry {
  const flat = geometry.toNonIndexed();
  const count = flat.getAttribute("position").count;
  const shade = new THREE.Color(color);
  const colors = new Float32Array(count * 3);

  for (let i = 0; i < count; i++) {
    // (Never one even tone: scuffed paint, darker toward the foot.)
    const wear = 0.8 + 0.34 * hash(Math.floor(i / 6), 3);

    colors.set([shade.r * wear, shade.g * wear, shade.b * wear], i * 3);
  }

  flat.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  flat.deleteAttribute("uv");
  flat.translate(0, y, 0);
  geometry.dispose();

  return flat;
}

/** Smooth noise over space, 0 to 1. */
function noise(x: number, y: number, z: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const ease = (t: number): number => t * t * (3 - 2 * t);
  const fx = ease(x - ix);
  const fy = ease(y - iy);
  const fz = ease(z - iz);
  const at = (a: number, b: number, c: number): number =>
    hash(ix + a + (iy + b) * 57 + (iz + c) * 131, 11);
  const mix = THREE.MathUtils.lerp;

  return mix(
    mix(
      mix(at(0, 0, 0), at(1, 0, 0), fx),
      mix(at(0, 1, 0), at(1, 1, 0), fx),
      fy,
    ),
    mix(
      mix(at(0, 0, 1), at(1, 0, 1), fx),
      mix(at(0, 1, 1), at(1, 1, 1), fx),
      fy,
    ),
    fz,
  );
}

/**
 * Corners [first, last) of `from`, turned by `turn` about `about` and set down
 * at `at`, written to `into`. (Plain arithmetic: tens of thousands a frame.)
 */
function turnCorners(
  from: Float32Array,
  into: Float32Array,
  first: number,
  last: number,
  turn: THREE.Matrix4,
  about: THREE.Vector3,
  at: THREE.Vector3,
): void {
  const m = turn.elements;

  for (let i = first * 3; i < last * 3; i += 3) {
    const x = from[i] - about.x;
    const y = from[i + 1] - about.y;
    const z = from[i + 2] - about.z;

    into[i] = m[0] * x + m[4] * y + m[8] * z + at.x;
    into[i + 1] = m[1] * x + m[5] * y + m[9] * z + at.y;
    into[i + 2] = m[2] * x + m[6] * y + m[10] * z + at.z;
  }
}

const STILL = new THREE.Vector3();

/** A drum's side: old red paint, scuffed, rusting in patches, dirty at the foot. */
function drumSide(radius: number, height: number): THREE.BufferGeometry {
  const side = new THREE.CylinderGeometry(radius, radius, height, 24, 18, true);

  side.translate(0, height / 2, 0);

  const position = side.getAttribute("position");
  const colors = new Float32Array(position.count * 3);
  const paint = new THREE.Color(0x732318);
  const faded = new THREE.Color(0x8a4033);
  const rust = new THREE.Color(0x452616);
  const grime = new THREE.Color(0x221a14);
  const shade = new THREE.Color();

  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const blotch = noise(x * 9, y * 7, z * 9);
    const speck = noise(x * 31, y * 27, z * 31);
    const foot = 1 - THREE.MathUtils.smoothstep(y / height, 0.02, 0.36);

    shade
      .copy(paint)
      .lerp(
        faded,
        THREE.MathUtils.smoothstep(noise(x * 5, y * 4, z * 5), 0.55, 0.85),
      )
      .lerp(rust, THREE.MathUtils.smoothstep(blotch, 0.58, 0.78))
      .lerp(grime, foot * (0.45 + 0.5 * speck))
      .multiplyScalar(0.82 + 0.34 * speck);
    shade.toArray(colors, i * 3);
  }

  side.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  side.deleteAttribute("uv");

  const flat = side.toNonIndexed();

  side.dispose();

  return flat;
}

/** A drum of fuel standing on y 0. */
function barrelGeometry(radius: number, height: number): THREE.BufferGeometry {
  const BAND = 0x222527;
  const body = radius * 0.93;
  const parts = [
    drumSide(body, height),
    // The rolled rims at head and foot, and the two hoops, in blackened steel.
    // (The rims are worn back to the metal; the hoops keep their black.)
    ...[0.028, 0.32, 0.68, 0.972].map((at) => {
      const rim = at < 0.1 || at > 0.9;

      return painted(
        new THREE.CylinderGeometry(
          radius,
          radius,
          rim ? 0.05 : 0.04,
          24,
          1,
          true,
        ),
        rim ? 0x858b8d : BAND,
        height * at,
      );
    }),
    // The head, sunk a little inside its rim, and its two bungs.
    painted(
      new THREE.CylinderGeometry(radius, radius, 0.006, 24),
      0x34130e,
      height - 0.012,
    ),
    painted(
      new THREE.CylinderGeometry(radius * 0.17, radius * 0.17, 0.028, 10),
      BAND,
      height,
    ).translate(radius * 0.48, 0, 0),
    painted(
      new THREE.CylinderGeometry(radius * 0.08, radius * 0.08, 0.022, 8),
      BAND,
      height - 0.002,
    ).translate(-radius * 0.5, 0, radius * 0.2),
    painted(
      new THREE.CylinderGeometry(radius * 0.9, radius * 0.9, 0.012, 24),
      BAND,
      0.006,
    ),
  ];

  // The warning diamond, its paint faded, on two sides.
  for (const side of [1, -1]) {
    for (const [size, depth, color] of [
      [0.13, 0.008, 0xad944a],
      [0.06, 0.012, 0x14110e],
    ]) {
      const mark = painted(new THREE.BoxGeometry(size, size, depth), color, 0);

      mark.rotateZ(Math.PI / 4);
      mark.translate(0, height * 0.5, side * (body + 0.001));
      parts.push(mark);
    }
  }

  // Scratches down to the bare steel, and rust run down from the hoops.
  for (let i = 0; i < 16; i++) {
    const run = i >= 9;
    const angle = hash(i, 50) * Math.PI * 2;
    const long = run ? 0.07 + hash(i, 51) * 0.13 : 0.03 + hash(i, 51) * 0.08;
    const mark = painted(
      new THREE.BoxGeometry(
        run ? 0.012 + hash(i, 52) * 0.012 : 0.004,
        long,
        0.003,
      ),
      run ? 0x38200f : 0x6c625a,
      0,
    );

    mark.rotateZ(run ? 0 : (hash(i, 53) - 0.5) * 2.6);
    mark.translate(
      0,
      run
        ? height * (i % 2 ? 0.32 : 0.68) - 0.02 - long / 2
        : height * (0.1 + 0.8 * hash(i, 54)),
      body + 0.0005,
    );
    mark.rotateY(angle);
    parts.push(mark);
  }

  const merged = mergeGeometries(parts, false);

  parts.forEach((p) => p.dispose());

  return merged;
}

/**
 * The mark of a drum that can be used: a ring of access paint brushed round it
 * under the head, lying on the steel, long strokes with ragged edges.
 */
function drumRing(radius: number, height: number): THREE.BufferGeometry {
  const body = radius * 0.93;
  const strokes: THREE.BufferGeometry[] = [];

  for (let at = 0, n = 0; at < Math.PI * 2 - 0.05; n++) {
    const arc = Math.min(0.9 + hash(n, 60) * 1.1, Math.PI * 2 - at);
    const stroke = new THREE.CylinderGeometry(
      body + 0.0025,
      body + 0.0025,
      0.075,
      Math.max(Math.ceil(arc * 9), 3),
      1,
      true,
      at,
      arc,
    );
    const edge = stroke.getAttribute("position");

    for (let i = 0; i < edge.count; i++) {
      edge.setY(i, edge.getY(i) + (hash(n * 97 + i, 61) - 0.5) * 0.012);
    }

    stroke.translate(0, height * 0.825, 0);
    strokes.push(stroke);
    at += arc + (hash(n, 63) < 0.6 ? 0.012 : 0.07 + hash(n, 64) * 0.07);
  }

  const merged = mergeGeometries(strokes, false);

  strokes.forEach((s) => s.dispose());

  return merged;
}

interface Fragment {
  mesh: THREE.Mesh;
  barrel: number;
  from: THREE.Vector3;
  to: THREE.Vector3;
  turn: THREE.Euler;
  rest: THREE.Euler;
  lift: number;
}

/**
 * The blocked exit's moving parts, drawn from the breach's clock: the brickwork
 * that stops it up (one mesh, its bricks moved where they lie in it), the
 * barrels, the fire and sparks of a lit one, the fragments they burst into, the
 * dust that hangs after, the yellow mark on the brickwork (it goes with the
 * bricks), the two lamps on the firing line (they flash as a fuse burns), the red
 * tube lamp over the opening with its light. Three more lights are dark unless
 * something happens: the glare of the fuse and the blasts, and the sky's
 * lightning on the wall outside and coming in through the break. Local only: it
 * decides nothing.
 */
export class RuinsExitView {
  /** Moves in play: never baked into the room visibility data (`anim:`). */
  public readonly group = new THREE.Group();
  public readonly lampLight = new THREE.PointLight(
    LAMP_LIGHT.getHex(),
    0,
    3.1,
    2,
  );
  public readonly flashLight = new THREE.PointLight(
    BLAST_GLOW.getHex(),
    0,
    5.5,
    2,
  );
  /** Lightning only: from the break down into the chamber. */
  public readonly skyLight = new THREE.SpotLight(
    SKY_GLOW.getHex(),
    0,
    9.5,
    1.12,
    0.85,
    2,
  );
  /** Lightning only: on the ground-floor face of the wall, from the open sky. */
  public readonly groundLight = new THREE.SpotLight(
    SKY_GLOW.getHex(),
    0,
    11,
    0.98,
    0.95,
    2,
  );
  private paint!: THREE.BufferGeometry;
  private paintStanding!: Float32Array;
  private paintNormals!: Float32Array;
  /** Where each marked brick's paint lies in `paint`: [first corner, corners]. */
  private readonly paintRanges = new Map<number, [number, number]>();
  private readonly tubeMaterial = new THREE.MeshBasicMaterial({
    color: LAMP_TUBE.getHex(),
  });
  private readonly haloMaterial: THREE.SpriteMaterial;

  private readonly pieces: PlugPiece[] = buildPlug();
  private readonly rubble: THREE.BufferGeometry;
  private readonly rubbleMesh: THREE.Mesh;
  private readonly ranges: Array<[number, number]> = [];
  /** How many of each piece's vertices are the brick's (its mortar follows). */
  private readonly bricks: number[] = [];
  private readonly standing: Float32Array;
  private readonly standingNormals: Float32Array;
  private readonly standingColors: Float32Array;
  /** Whether each piece is where it ends. */
  private readonly done: boolean[];
  /** The black the blast leaves (see ExitScorch), and whether it is on yet. */
  private readonly scorchMaterial = new THREE.MeshBasicMaterial({
    color: 0x060504,
    vertexColors: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  private scorch!: THREE.Mesh;
  /** The brickwork's colours with what stays of it blackened. */
  private sootColors!: Float32Array;

  private readonly barrelMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.45,
    metalness: 0.28,
  });
  private readonly barrels: THREE.Mesh[] = [];
  private readonly fragments: Fragment[] = [];
  private readonly fire = new THREE.Group();
  private readonly tongues: THREE.Mesh[] = [];
  private readonly sparks: THREE.Mesh[] = [];
  private readonly puffTexture = createPuffTexture(64, 23);
  private readonly puffs: THREE.Sprite[] = [];
  private readonly lampMaterial = new THREE.MeshBasicMaterial({
    color: 0xff3a22,
  });
  private readonly owned: Array<{ dispose(): void }> = [];
  private time = 0;

  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();
  private readonly v = new THREE.Vector3();
  private readonly q0 = new THREE.Quaternion();
  private readonly q1 = new THREE.Quaternion();
  private readonly q = new THREE.Quaternion();
  private readonly spin = new THREE.Quaternion();
  private readonly euler = new THREE.Euler();
  private readonly turn = new THREE.Matrix4();

  /** Where the drums' access paint is registered (its look is set there). */
  private readonly marks: AccessMarks;

  constructor(marks: AccessMarks = new AccessMarks()) {
    this.marks = marks;
    this.group.name = "anim:ruins-exit";

    // ---- The brickwork: each brick and its mortar built as the map builds its
    // pieces (the same shapes, colours and weathering), then all in one mesh.
    const built = createPiles({
      piles: this.pieces.map(
        (p, i): PileDefinition =>
          ({
            id: `ruins-exit-${i}`,
            kind: "fittings",
            x: 0,
            z: 0,
            baseY: 0,
            elements: [p.element, p.mortar],
            animated: true,
          }) as PileDefinition,
      ),
    } as unknown as ArenaLayout);
    const meshes = built.children.map((own) => own.children[0] as THREE.Mesh);
    let at = 0;

    for (const mesh of meshes) {
      const count = mesh.geometry.getAttribute("position").count;

      this.ranges.push([at, count]);
      at += count;
    }

    const shapes = new Map<string, THREE.BufferGeometry>();

    for (const p of this.pieces) {
      this.bricks.push(
        masonrySource(p.element, shapes).getAttribute("position").count,
      );
    }

    shapes.forEach((shape) => shape.dispose());

    this.rubble = mergeGeometries(
      meshes.map((m) => m.geometry),
      false,
    );
    meshes.forEach((m) => m.geometry.dispose());
    // (One bound over every place any piece passes through.)
    this.rubble.boundingSphere = new THREE.Sphere(
      new THREE.Vector3(RUINS_EXIT.face, 0.4, RUINS_EXIT.z),
      6,
    );
    this.rubble.boundingBox = null;
    this.standing = Float32Array.from(
      this.rubble.getAttribute("position").array,
    );
    this.standingNormals = Float32Array.from(
      this.rubble.getAttribute("normal").array,
    );
    this.standingColors = Float32Array.from(
      this.rubble.getAttribute("color").array,
    );
    this.done = this.pieces.map(() => false);
    this.rubbleMesh = new THREE.Mesh(this.rubble, meshes[0].material);
    this.rubbleMesh.name = "ruins-exit-rubble";
    this.rubbleMesh.castShadow = true;
    this.rubbleMesh.receiveShadow = true;
    this.group.add(this.rubbleMesh);
    this.owned.push(this.rubble);

    this.buildPaint();
    this.buildScorchMark();
    this.buildBarrels();
    this.buildFire();
    this.buildDust();
    this.buildLamps();
    this.haloMaterial = new THREE.SpriteMaterial({
      map: this.puffTexture,
      color: 0xff2414,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.buildTubeLamp();

    this.placeLight(
      this.lampLight,
      "ruins-exit-lamp-light",
      EXIT_LAMP.x + 0.26,
      EXIT_LAMP.y - 0.08,
      EXIT_LAMP.z,
    );
    this.placeLight(
      this.flashLight,
      "ruins-exit-flash",
      19.2,
      1.0,
      RUINS_EXIT.z - 0.65,
    );
    // (In the thickness of the wall, so it takes the broken edges, the steps
    // and what lies about, and never the face it comes through. It is the
    // chamber's light, though it starts outside the chamber's region.)
    this.placeLight(
      this.skyLight,
      "ruins-exit-sky",
      18.02,
      1.85,
      RUINS_EXIT.z + 0.4,
    );
    this.skyLight.decay = dynamicDecayAt(19.5, 0, RUINS_EXIT.z);
    this.skyLight.target.position.set(21.1, -1.2, RUINS_EXIT.z + 1.0);
    this.group.add(this.skyLight.target);
    // (Under deck height: a lamp above it is kept off the ground along the
    // wall: see LightRegions.)
    // (Wide enough to take the whole of what lies before the wall: the broken
    // concrete one side of the way, the heap and sacks the other.)
    this.placeLight(
      this.groundLight,
      "ruins-exit-ground-sky",
      13.6,
      3.7,
      RUINS_EXIT.z + 1.0,
    );
    this.groundLight.target.position.set(18.0, 0.1, RUINS_EXIT.z + 0.7);
    this.group.add(this.groundLight.target);
    this.reset();
  }

  /** Every frame. `lightning`: the sky's flash now (0 to 1). */
  public update(dt: number, breach: BreachBarrels, lightning: number): void {
    this.time += dt;

    const lit = breach.lit;
    const first = lit < 0 ? Infinity : breach.blastTime(lit);
    /** Seconds since the first blast (negative before it). */
    const since = lit < 0 ? -Infinity : breach.elapsed - first;

    this.updateRubble(since);
    this.updateScorch(since);
    this.updateBarrels(breach);
    this.updateFire(breach, lit, first);
    this.updateDust(since);

    const fusing = breach.phase === "fuse";
    const blink = Math.sin(this.time * (fusing ? 28 : 2.4)) > 0;

    this.lampMaterial.color.setHex(
      fusing && blink ? 0xffb040 : 0x37c463,
    );

    // The tube hums, and now and then stutters.
    const hum =
      (1 + 0.025 * Math.sin(this.time * 37)) *
      (Math.sin(this.time * 1.7) * Math.sin(this.time * 5.3) > 0.96 ? 0.78 : 1);

    this.lampLight.intensity = LAMP_STRENGTH * hum;
    this.tubeMaterial.color.copy(LAMP_TUBE).multiplyScalar(0.25 + 0.75 * hum);
    this.haloMaterial.opacity = 0.16 * hum;

    // The glare: rising while a barrel burns, bright with the blasts and gone
    // in a few seconds.
    let strength = 0;

    this.flashLight.color.copy(BLAST_GLOW);

    if (fusing) {
      const heat = Math.min(breach.elapsed / BREACH_TIMING.FUSE, 1);

      strength = 2 + 15 * heat * (0.7 + 0.3 * Math.sin(this.time * 31));
    } else if (since >= 0 && since < 3.5) {
      strength =
        26 *
        Math.pow(1 - since / 3.5, 1.5) *
        (0.8 + 0.2 * Math.sin(this.time * 19));
    }

    // A flash in the sky catches the wall outside and comes in through the
    // break, for as long as it lasts.
    const sky = lightning > 0.01 ? lightning : 0;

    this.skyLight.intensity = sky * SHAFT_STRENGTH;
    this.groundLight.intensity = sky * GROUND_STRENGTH;

    if (strength < sky * BOUNCE_STRENGTH) {
      strength = sky * BOUNCE_STRENGTH;
      this.flashLight.color.copy(SKY_GLOW);
    }

    this.flashLight.intensity = strength;
  }

  /** A new round: the rubble stands again, the barrels with it. */
  public reset(): void {
    const position = this.rubble.getAttribute(
      "position",
    ) as THREE.BufferAttribute;
    const normal = this.rubble.getAttribute("normal") as THREE.BufferAttribute;

    (position.array as Float32Array).set(this.standing);
    (normal.array as Float32Array).set(this.standingNormals);
    position.needsUpdate = true;
    normal.needsUpdate = true;
    (this.paint.getAttribute("position").array as Float32Array).set(
      this.paintStanding,
    );
    (this.paint.getAttribute("normal").array as Float32Array).set(
      this.paintNormals,
    );
    this.paint.getAttribute("position").needsUpdate = true;
    this.paint.getAttribute("normal").needsUpdate = true;
    this.done.fill(false);
    (this.rubble.getAttribute("color").array as Float32Array).set(
      this.standingColors,
    );
    this.rubble.getAttribute("color").needsUpdate = true;
    this.scorch.visible = false;
    this.barrels.forEach((b) => (b.visible = true));
    this.fragments.forEach((f) => (f.mesh.visible = false));
    this.puffs.forEach((p) => (p.visible = false));
    this.fire.visible = false;
  }

  public dispose(): void {
    this.owned.forEach((o) => o.dispose());
    this.lampLight.dispose();
    this.flashLight.dispose();
    this.skyLight.dispose();
    this.groundLight.dispose();
    this.group.removeFromParent();
  }

  // ------------------------------------------------------------- building

  /** The yellow mark on the brickwork, in one mesh, brick by brick. */
  private buildPaint(): void {
    const positions: number[] = [];
    const normals: number[] = [];
    const colors: number[] = [];
    const shade = new THREE.Color();

    for (const brick of exitPaint(this.pieces)) {
      this.paintRanges.set(brick.piece, [
        positions.length / 3,
        brick.positions.length / 3,
      ]);
      positions.push(...brick.positions);
      normals.push(...brick.normals);
      brick.shades.forEach((value, k) => {
        const x = brick.positions[k * 3 + 1];
        const z = brick.positions[k * 3 + 2];

        if (value < 0) {
          shade.copy(CRACK);
        } else {
          // (Rubbed thin in patches.)
          shade
            .copy(MARK_THIN)
            .lerp(MARK_THICK, value * (0.45 + 0.55 * noise(x * 14, z * 14, 3)));
        }

        colors.push(shade.r, shade.g, shade.b);
      });
    }

    this.paint = new THREE.BufferGeometry();
    this.paintStanding = Float32Array.from(positions);
    this.paintNormals = Float32Array.from(normals);
    this.paint.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(positions, 3),
    );
    this.paint.setAttribute(
      "normal",
      new THREE.Float32BufferAttribute(normals, 3),
    );
    this.paint.setAttribute(
      "color",
      new THREE.Float32BufferAttribute(colors, 3),
    );
    this.paint.boundingSphere = (
      this.rubble.boundingSphere as THREE.Sphere
    ).clone();

    const material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.9,
      metalness: 0,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    });
    const mesh = new THREE.Mesh(this.paint, material);

    mesh.name = "ruins-exit-mark";
    mesh.receiveShadow = true;
    this.group.add(mesh);
    this.owned.push(this.paint, material);
  }

  private buildScorchMark(): void {
    const geometry = buildScorch();

    this.scorch = new THREE.Mesh(geometry, this.scorchMaterial);
    this.scorch.name = "ruins-exit-scorch";
    this.group.add(this.scorch);
    this.owned.push(geometry, this.scorchMaterial);

    this.sootColors = Float32Array.from(this.standingColors);
    this.pieces.forEach((piece, i) => {
      if (!piece.kept) {
        return;
      }

      const [start, count] = this.ranges[i];

      for (let k = start * 3; k < (start + count) * 3; k += 3) {
        const left =
          1 -
          0.85 *
            scorchAt(
              this.standing[k],
              this.standing[k + 1],
              this.standing[k + 2],
            );

        this.sootColors[k] *= left;
        this.sootColors[k + 1] *= left;
        this.sootColors[k + 2] *= left;
      }
    });
  }

  /**
   * From the first blast the surfaces are black where it burned, the brickwork
   * left standing among them.
   */
  private updateScorch(since: number): void {
    if (since < 0) {
      return;
    }

    if (!this.scorch.visible) {
      const color = this.rubble.getAttribute("color") as THREE.BufferAttribute;

      (color.array as Float32Array).set(this.sootColors);
      color.needsUpdate = true;
      this.scorch.visible = true;
    }

    this.scorchMaterial.opacity = Math.min(since / 0.2, 1);
  }

  private buildBarrels(): void {
    EXIT_BARRELS.forEach((barrel, i) => {
      const geometry = barrelGeometry(barrel.radius, barrel.height - 0.04);
      const mesh = new THREE.Mesh(geometry, this.barrelMaterial);

      mesh.name = barrel.id;
      mesh.position.set(barrel.x, barrel.y, barrel.z);
      // Each at its own turn, and not quite upright on the grit.
      mesh.rotation.set(
        (hash(i, 1) - 0.5) * 0.09,
        barrel.turn,
        (hash(i, 2) - 0.5) * 0.09,
      );
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.barrels.push(mesh);
      this.group.add(mesh);
      this.owned.push(geometry);

      // (On the drum: it turns, shows and goes with it.)
      const band = drumRing(barrel.radius, barrel.height - 0.04);
      const ring = new THREE.Mesh(band, accessPaint());

      ring.name = `${barrel.id}-ring`;
      ring.receiveShadow = true;
      mesh.add(ring);
      this.marks.add(DRUMS_MARK_ID, ring);
      this.owned.push(band);

      // What is left of it: curved lengths of its shell, thrown and scorched.
      for (let n = 0; n < FRAGMENTS; n++) {
        const arc = 0.9 + hash(i * 7 + n, 4) * 0.9;
        const shell = painted(
          new THREE.CylinderGeometry(
            barrel.radius * 0.9,
            barrel.radius * 0.9,
            0.2 + hash(i * 7 + n, 5) * 0.3,
            6,
            1,
            true,
            0,
            arc,
          ),
          n % 2 ? 0x24100c : 0x4c180f,
          0,
        );

        // (Its curve about its own middle.)
        shell.translate(
          -Math.sin(arc / 2) * barrel.radius * 0.9,
          0,
          -Math.cos(arc / 2) * barrel.radius * 0.9,
        );

        const material = this.barrelMaterial;
        const part = new THREE.Mesh(shell, material);
        const heading = hash(i * 7 + n, 6) * Math.PI * 2;
        const far = 0.5 + hash(i * 7 + n, 7) * 1.5;
        const x = THREE.MathUtils.clamp(
          barrel.x + Math.cos(heading) * far,
          barrel.x < RUINS_EXIT.face ? 15 : 18.5,
          barrel.x < RUINS_EXIT.face ? 17.8 : 21.8,
        );
        let z = barrel.z + Math.sin(heading) * far;

        // Never across the way through.
        if (Math.abs(z - RUINS_EXIT.z) < RUINS_EXIT.half + 0.25) {
          z =
            RUINS_EXIT.z +
            Math.sign(barrel.z - RUINS_EXIT.z) *
              (RUINS_EXIT.half + 0.25 + hash(i * 7 + n, 8) * 0.5);
        }

        part.castShadow = false;
        part.receiveShadow = true;
        this.fragments.push({
          mesh: part,
          barrel: i,
          from: new THREE.Vector3(barrel.x, barrel.y + 0.45, barrel.z),
          to: new THREE.Vector3(x, exitFloor(x, z) + 0.07, z),
          turn: new THREE.Euler(0, heading, 0),
          rest: new THREE.Euler(
            Math.PI / 2,
            0,
            hash(i * 7 + n, 9) * Math.PI * 2,
          ),
          lift: 0.7 + hash(i * 7 + n, 10) * 1.1,
        });
        this.group.add(part);
        this.owned.push(shell);
      }
    });
    this.owned.push(this.barrelMaterial);
  }

  private buildFire(): void {
    const outer = createFlameGeometry(FLAME_OUTER_BOTTOM, FLAME_OUTER_TOP);
    const inner = createFlameGeometry(FLAME_INNER_BOTTOM, FLAME_INNER_TOP);
    const material = createFlameMaterial(0.9);
    const spark = new THREE.SphereGeometry(0.016, 4, 3);
    const sparkMaterial = new THREE.MeshBasicMaterial({ color: 0xffd070 });

    // (One pass: a flame is drawn for a second or two.)
    material.forceSinglePass = true;

    for (let i = 0; i < TONGUES; i++) {
      const tongue = new THREE.Mesh(i < 3 ? outer : inner, material);

      tongue.renderOrder = 4.5;
      this.tongues.push(tongue);
      this.fire.add(tongue);
    }

    for (let i = 0; i < SPARKS; i++) {
      const bit = new THREE.Mesh(spark, sparkMaterial);

      this.sparks.push(bit);
      this.fire.add(bit);
    }

    this.group.add(this.fire);
    this.owned.push(outer, inner, material, spark, sparkMaterial);
  }

  private buildDust(): void {
    for (let i = 0; i < PUFFS; i++) {
      const material = new THREE.SpriteMaterial({
        map: this.puffTexture,
        color: i % 3 === 0 ? 0x35322f : 0x5f574c,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        rotation: hash(i, 20) * Math.PI * 2,
      });
      const puff = new THREE.Sprite(material);

      puff.renderOrder = 6;
      this.puffs.push(puff);
      this.group.add(puff);
      this.owned.push(material);
    }

    this.owned.push(this.puffTexture);
  }

  private buildLamps(): void {
    const geometry = new THREE.BoxGeometry(0.014, 0.065, 0.065);

    for (const [x, z] of [
      [RUINS_EXIT.face + RUINS_EXIT.panel + 0.106, EXIT_INDICATORS.chamberZ],
      [RUINS_EXIT.face - 0.106, EXIT_INDICATORS.groundZ],
    ]) {
      const lamp = new THREE.Mesh(geometry, this.lampMaterial);

      lamp.name = "ruins-exit-lamp";
      lamp.position.set(x, EXIT_INDICATORS.y + 0.04, z);
      this.group.add(lamp);
    }

    this.owned.push(geometry, this.lampMaterial);
  }

  private placeLight(
    light: THREE.PointLight | THREE.SpotLight,
    name: string,
    x: number,
    y: number,
    z: number,
  ): void {
    light.name = name;
    light.position.set(x, y, z);
    light.decay = dynamicDecayAt(x, y, z);
    this.group.add(light);
  }

  /**
   * The red lamp over the beam: an old caged tube on its back plate, with a
   * hood over it and its conduit running up to the ceiling.
   */
  private buildTubeLamp(): void {
    const { x, y, z, length } = EXIT_LAMP;
    const half = length / 2;
    const STEEL = 0x3a3d3c;
    const DARK = 0x232526;
    const box = (
      dx: number,
      dy: number,
      dz: number,
      size: [number, number, number],
      color: number,
    ): THREE.BufferGeometry =>
      painted(new THREE.BoxGeometry(...size), color, 0).translate(
        x + dx,
        y + dy,
        z + dz,
      );
    const parts = [
      box(0.008, 0, 0, [0.016, 0.16, length + 0.1], STEEL),
      box(0.07, 0.064, 0, [0.125, 0.016, length + 0.04], STEEL),
      ...[-1, 1].flatMap((end) => [
        box(0.07, 0, end * (half + 0.01), [0.11, 0.11, 0.05], DARK),
        box(0.02, -0.062, end * (half + 0.02), [0.012, 0.02, 0.02], 0x6a625a),
        box(0.02, 0.062, end * (half + 0.02), [0.012, 0.02, 0.02], 0x6a625a),
      ]),
      // The cage: three bars along the tube, held by two bent straps.
      box(0.132, 0, 0, [0.007, 0.007, length], DARK),
      box(0.118, -0.045, 0, [0.007, 0.007, length], DARK),
      box(0.118, 0.04, 0, [0.007, 0.007, length], DARK),
      ...[-0.2, 0.2].flatMap((at) => [
        box(0.134, 0, at, [0.008, 0.105, 0.014], DARK),
        box(0.072, -0.052, at, [0.125, 0.008, 0.014], DARK),
      ]),
      // The conduit up from one end, through a joint box.
      painted(
        new THREE.CylinderGeometry(
          0.016,
          0.016,
          RUINS_EXIT.ceiling - y - 0.05,
          8,
        ),
        DARK,
        0,
      ).translate(
        x + 0.03,
        (RUINS_EXIT.ceiling + y + 0.05) / 2,
        z + half + 0.01,
      ),
      box(0.032, 0.4, half + 0.01, [0.05, 0.1, 0.09], STEEL),
    ];
    const body = mergeGeometries(parts, false);
    const steel = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.6,
      metalness: 0.4,
    });
    const tube = new THREE.CylinderGeometry(0.027, 0.027, length - 0.05, 10);

    parts.forEach((p) => p.dispose());
    tube.rotateX(Math.PI / 2);

    const fixture = new THREE.Mesh(body, steel);
    const glass = new THREE.Mesh(tube, this.tubeMaterial);
    const halo = new THREE.Sprite(this.haloMaterial);

    fixture.name = "ruins-exit-tube-lamp";
    glass.name = "ruins-exit-tube";
    glass.position.set(x + 0.075, y, z);
    halo.position.set(x + 0.15, y - 0.02, z);
    halo.scale.set(0.95, 0.3, 1);
    this.group.add(fixture, glass, halo);
    this.owned.push(body, steel, tube, this.tubeMaterial, this.haloMaterial);
  }

  // ------------------------------------------------------------- playing

  private updateRubble(since: number): void {
    if (since < 0) {
      return;
    }

    const position = this.rubble.getAttribute(
      "position",
    ) as THREE.BufferAttribute;
    const normal = this.rubble.getAttribute("normal") as THREE.BufferAttribute;
    const p = position.array as Float32Array;
    const n = normal.array as Float32Array;
    let moved = false;

    this.pieces.forEach((piece, i) => {
      if (this.done[i] || piece.duration <= 0 || since < piece.delay) {
        return;
      }

      const s = Math.min((since - piece.delay) / piece.duration, 1);
      const { element: from, end: to } = piece;
      const out = 1 - Math.pow(1 - s, 1.6);

      this.a.set(from.x, from.y, from.z);
      this.b.set(
        THREE.MathUtils.lerp(from.x, to.x, out),
        THREE.MathUtils.lerp(from.y, to.y, s * s) +
          piece.lift * 4 * s * (1 - s),
        THREE.MathUtils.lerp(from.z, to.z, out),
      );
      this.q0.setFromEuler(this.euler.set(from.rx, from.ry, from.rz));
      this.q1.setFromEuler(this.euler.set(to.rx, to.ry, to.rz));
      this.q.copy(this.q0).slerp(this.q1, out);
      // Whole turns on the way: none left over at either end.
      this.spin.setFromEuler(
        this.euler.set(
          piece.spin[0] * Math.PI * 2 * out,
          piece.spin[1] * Math.PI * 2 * out,
          piece.spin[2] * Math.PI * 2 * out,
        ),
      );
      // The turn from how it stood to how it is now.
      this.q.premultiply(this.spin).multiply(this.q0.invert());

      const [start, count] = this.ranges[i];
      const mortar = start + this.bricks[i];

      // A flying brick's mortar has gone to dust: shrunk to nothing, so only
      // the brick is moved after. (What stays keeps its bed where it is.)
      if (!piece.kept) {
        for (let k = mortar; k < start + count; k++) {
          this.a.toArray(p, k * 3);
        }
      }

      this.turn.makeRotationFromQuaternion(this.q);
      turnCorners(this.standing, p, start, mortar, this.turn, this.a, this.b);
      turnCorners(
        this.standingNormals,
        n,
        start,
        mortar,
        this.turn,
        STILL,
        STILL,
      );
      this.movePaint(i);

      this.done[i] = s >= 1;
      moved = true;
    });

    if (moved) {
      position.needsUpdate = true;
      normal.needsUpdate = true;
    }
  }

  /** A brick's paint goes where it goes (`a`, `b` and `q` set for it). */
  private movePaint(piece: number): void {
    const range = this.paintRanges.get(piece);

    if (!range) {
      return;
    }

    const position = this.paint.getAttribute(
      "position",
    ) as THREE.BufferAttribute;
    const normal = this.paint.getAttribute("normal") as THREE.BufferAttribute;

    for (let k = range[0]; k < range[0] + range[1]; k++) {
      this.v
        .fromArray(this.paintStanding, k * 3)
        .sub(this.a)
        .applyQuaternion(this.q)
        .add(this.b)
        .toArray(position.array as Float32Array, k * 3);
      this.v
        .fromArray(this.paintNormals, k * 3)
        .applyQuaternion(this.q)
        .toArray(normal.array as Float32Array, k * 3);
    }

    position.needsUpdate = true;
    normal.needsUpdate = true;
  }

  private updateBarrels(breach: BreachBarrels): void {
    const gone = (i: number): number =>
      breach.lit < 0 ? -1 : breach.elapsed - breach.blastTime(i);

    this.barrels.forEach((barrel, i) => {
      barrel.visible = gone(i) < 0;
    });

    for (const f of this.fragments) {
      const since = gone(f.barrel);

      f.mesh.visible = since >= 0;

      if (since < 0) {
        continue;
      }

      const s = Math.min(since / 0.75, 1);

      f.mesh.position.lerpVectors(f.from, f.to, s);
      f.mesh.position.y =
        THREE.MathUtils.lerp(f.from.y, f.to.y, s * s) +
        f.lift * 4 * s * (1 - s);
      f.mesh.rotation.set(
        THREE.MathUtils.lerp(f.turn.x, f.rest.x + Math.PI * 4, s),
        THREE.MathUtils.lerp(f.turn.y, f.rest.y, s),
        THREE.MathUtils.lerp(f.turn.z, f.rest.z, s),
      );
    }
  }

  /** The lit barrel's warning: flames growing on it and sparks spitting. */
  private updateFire(breach: BreachBarrels, lit: number, first: number): void {
    const burning = lit >= 0 && breach.elapsed < first;

    this.fire.visible = burning;

    if (!burning) {
      return;
    }

    const barrel = EXIT_BARRELS[lit];
    const heat = Math.min(breach.elapsed / first, 1);
    const t = this.time;

    this.fire.position.set(barrel.x, barrel.y + barrel.height - 0.03, barrel.z);
    this.tongues.forEach((tongue, i) => {
      const angle = (i / 3) * Math.PI * 2;
      const wave = 0.7 + 0.3 * Math.sin(t * (13 + i * 3.7) + i * 2);
      const core = i >= 3;
      const height = (0.18 + 0.75 * heat) * wave * (core ? 0.6 : 1);
      const width = (0.09 + 0.13 * heat) * (core ? 0.6 : 1);

      tongue.position.set(
        Math.cos(angle) * (core ? 0.05 : 0.13),
        0,
        Math.sin(angle) * (core ? 0.05 : 0.13),
      );
      tongue.scale.set(width, height, width);
      tongue.rotation.set(
        0.15 * Math.sin(t * 9 + i),
        i,
        0.15 * Math.cos(t * 7 + i),
      );
    });
    this.sparks.forEach((spark, i) => {
      const life = 0.25 + 0.3 * hash(i, 30);
      const age = ((t + hash(i, 31) * life) % life) / life;
      const angle = hash(i, 32) * Math.PI * 2;
      const far = (0.2 + 0.7 * hash(i, 33)) * (0.4 + heat);

      spark.position.set(
        Math.cos(angle) * far * age,
        0.1 + (0.6 + hash(i, 34)) * age - 1.1 * age * age,
        Math.sin(angle) * far * age,
      );
      spark.scale.setScalar(Math.max(0.2, 1 - age) * (0.7 + heat));
    });
  }

  /** The dust and smoke over the breach, from the first blast until it clears. */
  private updateDust(since: number): void {
    this.puffs.forEach((puff, i) => {
      const age = since - hash(i, 40) * 0.8;

      if (!(age >= 0) || age > DUST_LIFE) {
        puff.visible = false;

        return;
      }

      const inside = i % 3 !== 2;
      const x = inside ? 18.3 + hash(i, 41) * 1.9 : 17.0 + hash(i, 41) * 0.9;
      const z = RUINS_EXIT.z + (hash(i, 42) - 0.5) * 2.6;
      const drift = 1 - Math.exp(-age * 1.3);
      const fade =
        Math.min(age / 0.3, 1) *
        (1 - THREE.MathUtils.smoothstep(age, 1.4, DUST_LIFE));

      puff.visible = true;
      puff.position.set(
        x + (inside ? 1 : -1) * drift * 0.7,
        exitFloor(x, z) +
          0.3 +
          hash(i, 43) * 0.9 +
          age * 0.1 * (0.5 + hash(i, 44)),
        z + (z - RUINS_EXIT.z) * drift * 0.5,
      );
      puff.scale.setScalar(
        0.5 + drift * (0.9 + hash(i, 45) * 0.7) + age * 0.06,
      );
      (puff.material as THREE.SpriteMaterial).opacity = 0.6 * fade;
    });
  }
}
