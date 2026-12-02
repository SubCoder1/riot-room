import * as THREE from "three";

/**
 * The access paint: the one sign, everywhere in the map, of something a player
 * can use. Brushed safety yellow laid over the dark worn metal of the thing it
 * marks (corner guards on a box, a border round a control panel, a sleeve on a
 * grip), chipped through to bare steel here and there, and with a faint glow
 * of its own (like reflective paint catching what light there is) so it reads
 * in the dark without looking lit. Nothing decorative wears it: warning paint
 * elsewhere is a faded ochre.
 *
 * Three looks, all one shader program (they differ only in uniforms):
 * - idle: the restrained glow, as it is seen across a room;
 * - focus: a little brighter while it is the thing E would act on;
 * - spent: dimmed once it has been used and there is nothing more to do.
 */

/** Safety yellow: brighter and cleaner than any warning paint on the props. */
export const ACCESS_YELLOW = 0xf0b40c;

export type AccessState = "idle" | "focus" | "spent";

/** How strongly each look glows (the idle one is the containers' original). */
const GLOW: Readonly<Record<AccessState, number>> = {
  idle: 0.28,
  focus: 0.5,
  spent: 0.05,
};

/** How bright the paint itself is in each look (spent paint is dull, not gone). */
const SHADE: Readonly<Record<AccessState, number>> = {
  idle: 1,
  focus: 1.08,
  spent: 0.62,
};

const VERTEX_COMMON = /* glsl */ `
varying vec3 vApWorld;
varying vec3 vApNormal;
`;

const VERTEX_BODY = /* glsl */ `
  vApWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
  vApNormal = normalize( mat3( modelMatrix ) * objectNormal );
`;

const FRAGMENT_COMMON = /* glsl */ `
varying vec3 vApWorld;
varying vec3 vApNormal;

float apHash( vec2 p ) {
  return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
}

float apNoise( vec2 p ) {
  vec2 i = floor( p );
  vec2 f = fract( p );
  vec2 u = f * f * ( 3.0 - 2.0 * f );

  return mix(
    mix( apHash( i ), apHash( i + vec2( 1.0, 0.0 ) ), u.x ),
    mix( apHash( i + vec2( 0.0, 1.0 ) ), apHash( i + vec2( 1.0, 1.0 ) ), u.x ),
    u.y
  );
}
`;

/**
 * After the base colour: brush strokes along the surface (level on an upright
 * face, along x on a flat one), a little grime, and chips worn through to the
 * dark steel under the paint. `apBare` and `apBrush` are kept for the glow.
 */
const FRAGMENT_COLOR = /* glsl */ `
  vec3 apN = abs( vApNormal );
  vec2 apUv = apN.y > max( apN.x, apN.z )
    ? vApWorld.xz
    : ( apN.x > apN.z ? vApWorld.zy : vApWorld.xy );
  float apBrush =
    apNoise( vec2( apUv.x * 2.5, apUv.y * 150.0 ) ) * 0.55 +
    apNoise( vec2( apUv.x * 8.0, apUv.y * 420.0 ) ) * 0.45;
  float apGrime = apNoise( apUv * 3.2 + 7.0 );
  float apBare = smoothstep(
    0.64,
    0.78,
    apNoise( apUv * 24.0 + 3.1 ) * 0.7 + apNoise( apUv * 85.0 ) * 0.3
  );

  diffuseColor.rgb *= ( 0.68 + 0.42 * apBrush ) * ( 0.78 + 0.24 * apGrime );
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.075, 0.07, 0.065 ), apBare * 0.85 );
`;

/** The glow follows the paint: none where it is chipped away, a trace of the strokes. */
const FRAGMENT_EMISSIVE = /* glsl */ `
  totalEmissiveRadiance *= ( 1.0 - apBare * 0.9 ) * ( 0.7 + 0.4 * apBrush ) * ( 0.8 + 0.2 * apGrime );
`;

const materials = new Map<AccessState, THREE.MeshStandardMaterial>();

/** The shared access paint for a look (made once, never disposed: like the ladders' metal). */
export function accessPaint(state: AccessState = "idle"): THREE.MeshStandardMaterial {
  let material = materials.get(state);

  if (material) {
    return material;
  }

  material = new THREE.MeshStandardMaterial({
    color: new THREE.Color(ACCESS_YELLOW).multiplyScalar(SHADE[state]),
    roughness: 0.55,
    metalness: 0.05,
    emissive: ACCESS_YELLOW,
    emissiveIntensity: GLOW[state],
    // (Paint lies on its surface: it never fights it for the same depth.)
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  material.name = `access-paint-${state}`;
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${VERTEX_COMMON}`)
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>\n${VERTEX_BODY}`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${FRAGMENT_COMMON}`)
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>\n${FRAGMENT_COLOR}`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>\n${FRAGMENT_EMISSIVE}`,
      );
  };
  // (One program for all three looks.)
  material.customProgramCacheKey = () => "access-paint";
  materials.set(state, material);

  return material;
}

/**
 * The marked things by id, and which look each is in. The game says which one
 * is in focus (the one E would act on now) and which are spent; the meshes
 * are given the matching paint. Only the marks' material changes: what they
 * mark, and what using it does, are untouched.
 */
export class AccessMarks {
  private readonly marked = new Map<string, THREE.Mesh[]>();
  private readonly spent = new Set<string>();
  private focused: string | null = null;

  /** Marks `meshes` as the access paint of `id` (added to any it has already). */
  public add(id: string, ...meshes: THREE.Mesh[]): void {
    const list = this.marked.get(id) ?? [];

    for (const mesh of meshes) {
      mesh.castShadow = false;
      list.push(mesh);
    }

    this.marked.set(id, list);
    this.paint(id);
  }

  /** The thing E would act on now (null: nothing). */
  public focus(id: string | null): void {
    if (id === this.focused) {
      return;
    }

    const before = this.focused;

    this.focused = id;

    if (before !== null) this.paint(before);
    if (id !== null) this.paint(id);
  }

  /** Whether `id` has been used and has nothing more to offer for now. */
  public setSpent(id: string, spent: boolean): void {
    if (spent === this.spent.has(id)) {
      return;
    }

    if (spent) {
      this.spent.add(id);
    } else {
      this.spent.delete(id);
    }

    this.paint(id);
  }

  /** The look `id` is drawn in. */
  public stateOf(id: string): AccessState {
    // (Spent wins: aiming at a used lever does not light it up again.)
    return this.spent.has(id)
      ? "spent"
      : id === this.focused
        ? "focus"
        : "idle";
  }

  /** Whether anything is marked under `id`. */
  public has(id: string): boolean {
    return this.marked.has(id);
  }

  private paint(id: string): void {
    const material = accessPaint(this.stateOf(id));

    for (const mesh of this.marked.get(id) ?? []) {
      mesh.material = material;
    }
  }
}
