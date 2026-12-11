/**
 * Keeps the shadow depth of the scenery that never moves, so a shadow map is not
 * drawn from scratch every frame.
 *
 * Each frame, for each light whose map is to be redrawn, three's own clear is
 * replaced by a copy of the kept depth, and only what is not still scenery is
 * drawn on it: bodies, doors, generators, anything thrown. The nearest depth
 * wins whatever the order, so the map comes out as if all had been drawn at once.
 *
 * Only where movers are is the copy needed. The map is left clean after the
 * frame is kept, and from then on each face remembers the blocks (a few, as
 * small as the movers allow) that last frame's movers were drawn into; the next
 * frame puts back just those. The movers' blocks are worked out from their world
 * boxes (ShadowFootprint.ts), with a margin, and anything that cannot be boxed
 * (instanced, shader-moved, displaced, morphed, custom depth) is taken to reach
 * the whole face. A light no mover can reach is not redrawn at all: its map is
 * the kept one, or the last frame's blocks are put back and it rests.
 *
 * "Still" is watched, not assumed: a piece that moves, is hidden or changes is
 * dropped from it for good and every kept map is drawn again. A light that moves
 * is drawn the plain way until it rests.
 *
 * THREE.JS INTERNALS RELIED ON (look again at every three.js upgrade): the
 * shadow map renderer takes a list of lights, clears each map (each face of a
 * cube) with `renderer.clear()` right after binding it, draws what has
 * `castShadow`, and its targets are 24-bit depth textures. A render target's
 * framebuffers are in `renderer.properties` (a multisampled target is drawn into
 * its `__webglMultisampledFramebuffer`, which is what is bound again after a
 * copy). The cube faces look along
 * `_cubeDirections` with `_cubeUps` from the light (copied in ShadowFootprint.ts),
 * a spot or directional light's shadow camera holds the matrices of its last
 * draw (`getCamera`, `getViewportCount`), and the point-light camera's
 * projection is shared by its faces.
 */
import * as THREE from "three";

import {
  boundsOf,
  cubeFaceMatrix,
  footprintOf,
  mergeRects,
  type Rect,
  whole,
} from "./ShadowFootprint";
import { isCandidate } from "./visibility/signature";

/** On unless this visit asks for it off (`?shadowcache=off`, to compare). */
export function shadowCacheWanted(search: string = location.search): boolean {
  return new URLSearchParams(search).get("shadowcache") !== "off";
}

/** A piece of still scenery that casts shadows, as it was when taken on. */
interface Still {
  mesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  material: THREE.Material | THREE.Material[];
  version: number;
  matrix: Float64Array;
}

/** One light's kept depth. */
interface Kept {
  /** A framebuffer and its depth for each face of the map. */
  faces: Array<{ frame: WebGLFramebuffer; depth: WebGLRenderbuffer }>;
  width: number;
  height: number;
  /** The light as it was last frame, and the still set the depth was drawn of. */
  light: Float64Array;
  drawn: number;
  /**
   * For each face, the blocks of the map that movers were drawn into last frame
   * (none: the face holds the still scenery alone). Only those have to be put
   * back under the next frame's movers.
   */
  dirty: Rect[][];
}

/** Most blocks kept for a face: each is a copy, and a few cover the movers well. */
const MOST_BLOCKS = 6;

/** What a frame's shadow pass did (see ShadowCache.lastFrame). */
interface FrameCounts {
  drawn: number;
  restored: number;
  skipped: number;
  texels: number;
}

/** A caster that is not still scenery, and where it can draw this frame. */
interface Mover {
  object: THREE.Object3D;
  box: THREE.Box3;
  /** False: where it can draw cannot be said, so it is taken to reach anywhere. */
  bounded: boolean;
}

type ShadowLight = THREE.Light & { shadow: THREE.LightShadow };

const versionOf = (geometry: THREE.BufferGeometry): number =>
  (geometry.getAttribute("position") as THREE.BufferAttribute).version;

/** Three casts no shadow from a hidden material. */
const shown = (material: THREE.Material | THREE.Material[]): boolean =>
  Array.isArray(material) ? material.every((m) => m.visible) : material.visible;

export class ShadowCache {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private still: Still[] = [];
  /** The same pieces, to ask whether a caster is still scenery. */
  private readonly stillMeshes = new Set<THREE.Object3D>();
  /** The casters that are not, as of this frame (the first `moverCount`). */
  private readonly movers: Mover[] = [];
  private moverCount = 0;
  private readonly matrix = new THREE.Matrix4();
  private readonly position = new THREE.Vector3();
  /** What the last frame did, for tests and for measuring. */
  private readonly counts: FrameCounts = {
    drawn: 0,
    restored: 0,
    skipped: 0,
    texels: 0,
  };
  /** Counts the times the still set has lost a piece. */
  private set = 1;
  private readonly kept = new Map<THREE.Light, Kept>();
  private readonly signature = new Float64Array(35);
  private undo: (() => void) | null = null;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
    this.renderer = renderer;
    this.scene = scene;
  }

  /** How many pieces are held as still scenery (for tests and debugging). */
  public get stillCount(): number {
    return this.still.length;
  }

  /**
   * What the last frame did: lights drawn (restored where a mover had been, and
   * drawn), lights only restored (their movers gone), lights left alone, and the
   * texels put back in all.
   */
  public get lastFrame(): Readonly<FrameCounts> {
    return this.counts;
  }

  /** Takes on the still scenery as it stands, and takes over the shadow pass. */
  public install(): void {
    this.scene.updateMatrixWorld(true);
    this.still = [];
    this.stillMeshes.clear();
    this.scene.traverse((object) => {
      if (object.castShadow && isCandidate(object) && this.inScene(object)) {
        this.still.push({
          mesh: object,
          geometry: object.geometry,
          material: object.material,
          version: versionOf(object.geometry),
          matrix: Float64Array.from(object.matrixWorld.elements),
        });
        this.stillMeshes.add(object);
      }
    });

    const map = this.renderer.shadowMap as unknown as {
      render: (
        lights: THREE.Light[],
        scene: THREE.Scene,
        camera: THREE.Camera,
      ) => void;
    };
    const plain = map.render;
    const cached = (
      lights: THREE.Light[],
      scene: THREE.Scene,
      camera: THREE.Camera,
    ): void => {
      const shadows = this.renderer.shadowMap;

      if (scene !== this.scene || !shadows.enabled || !shadows.autoUpdate) {
        plain.call(map, lights, scene, camera);

        return;
      }

      this.watch();
      this.collect();
      this.counts.drawn = 0;
      this.counts.restored = 0;
      this.counts.skipped = 0;
      this.counts.texels = 0;

      for (const light of lights) {
        this.draw(light as ShadowLight, () =>
          plain.call(map, [light], scene, camera),
        );
      }
    };
    // A restored context has lost every kept depth.
    const lost = (): void => this.kept.clear();
    const canvas = this.renderer.domElement;

    map.render = cached;
    canvas.addEventListener("webglcontextrestored", lost);
    this.undo = () => {
      if (map.render === cached) {
        map.render = plain;
      }

      canvas.removeEventListener("webglcontextrestored", lost);
    };
  }

  public dispose(): void {
    this.undo?.();
    this.undo = null;

    const gl = this.renderer.getContext() as WebGL2RenderingContext;

    for (const kept of this.kept.values()) {
      this.free(gl, kept);
    }

    this.kept.clear();
  }

  private inScene(object: THREE.Object3D): boolean {
    for (let at: THREE.Object3D | null = object; at; at = at.parent) {
      if (!at.visible) {
        return false;
      }

      if (at === this.scene) {
        return true;
      }
    }

    return false;
  }

  /** Drops what is no longer as it was. */
  private watch(): void {
    for (let i = this.still.length - 1; i >= 0; i--) {
      const s = this.still[i];
      const mesh = s.mesh;
      const e = mesh.matrixWorld.elements;
      let same =
        mesh.castShadow &&
        mesh.geometry === s.geometry &&
        mesh.material === s.material &&
        versionOf(mesh.geometry) === s.version &&
        shown(s.material) &&
        this.inScene(mesh);

      for (let k = 0; same && k < 16; k++) {
        same = e[k] === s.matrix[k];
      }

      if (!same) {
        this.still.splice(i, 1);
        this.stillMeshes.delete(mesh);
        this.set++;
      }
    }
  }

  /** Everything about a light that shapes its shadow map. */
  private describe(light: ShadowLight): Float64Array {
    const out = this.signature;
    const target = (light as unknown as THREE.SpotLight).target;
    const camera = light.shadow.camera as THREE.PerspectiveCamera;

    out.set(light.matrixWorld.elements, 0);

    if (target) {
      out.set(target.matrixWorld.elements, 16);
    } else {
      out.fill(0, 16, 32);
    }

    out[32] = (light as unknown as THREE.PointLight).distance ?? camera.far;
    out[33] = (light as unknown as THREE.SpotLight).angle ?? 0;
    out[34] = light.shadow.mapSize.x;

    return out;
  }

  /** One light's map: `plain` is three's own drawing of it. */
  private draw(light: ShadowLight, plain: () => void): void {
    const shadow = light.shadow;

    if (!shadow.autoUpdate && !shadow.needsUpdate) {
      return;
    }

    // (Three makes the map at its first drawing.)
    if (!shadow.map) {
      plain();

      return;
    }

    const wanted = shadow.needsUpdate;
    const now = this.describe(light);
    let kept = this.kept.get(light);

    if (!kept) {
      kept = this.make(shadow.map);
      kept.light.set(now);
      this.kept.set(light, kept);
    }

    let moved = false;

    for (let i = 0; !moved && i < now.length; i++) {
      moved = now[i] !== kept.light[i];
    }

    kept.light.set(now);

    if (moved) {
      kept.drawn = 0;
      plain();

      return;
    }

    if (kept.width !== shadow.map.width || kept.height !== shadow.map.height) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;

      this.free(gl, kept);
      kept = this.make(shadow.map);
      kept.light.set(now);
      this.kept.set(light, kept);
    }

    if (kept.drawn !== this.set) {
      this.keep(shadow.map, kept, plain);
      shadow.needsUpdate = wanted;
    }

    this.refresh(light, kept, plain);
  }

  /**
   * Brings the map to the still scenery with the movers as they stand now,
   * touching only the blocks where a mover was last frame or is now. A map with
   * none of either is left as it is.
   */
  private refresh(light: ShadowLight, kept: Kept, plain: () => void): void {
    const shadow = light.shadow;
    const target = shadow.map as THREE.RenderTarget;
    const now = this.footprints(light, kept);
    const before = kept.dirty;
    const draws = now.some((blocks) => blocks.length > 0);

    if (draws) {
      this.counts.drawn++;
      this.drawRest(target, kept, plain);
      kept.dirty = now;

      return;
    }

    // (Nothing moves in reach of this light now. Plain's own drawing would have
    // cleared the one-off request for an update.)
    shadow.needsUpdate = false;

    if (before.some((blocks) => blocks.length > 0)) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;

      before.forEach((blocks, face) => {
        this.putBack(gl, target, kept, face, blocks);
      });
      kept.dirty = before.map(() => []);
      this.counts.restored++;
    } else {
      this.counts.skipped++;
    }
  }

  /** Puts the kept depth back under some blocks of a face. */
  private putBack(
    gl: WebGL2RenderingContext,
    target: THREE.RenderTarget,
    kept: Kept,
    face: number,
    blocks: Rect[],
  ): void {
    if (blocks.length === 0) {
      return;
    }

    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, kept.faces[face].frame);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.frameOf(target, face));

    for (const { x0, y0, x1, y1 } of blocks) {
      gl.blitFramebuffer(
        x0,
        y0,
        x1,
        y1,
        x0,
        y0,
        x1,
        y1,
        gl.DEPTH_BUFFER_BIT,
        gl.NEAREST,
      );
      this.counts.texels += (x1 - x0) * (y1 - y0);
    }

    this.rebind(gl);
  }

  /** The casters that are not still scenery, as they stand this frame. */
  private collect(): void {
    this.moverCount = 0;

    const visit = (object: THREE.Object3D): void => {
      if (!object.visible) {
        return;
      }

      if (
        object.castShadow &&
        !(object as THREE.Light).isLight &&
        !this.stillMeshes.has(object)
      ) {
        const mover = (this.movers[this.moverCount] ??= {
          object,
          box: new THREE.Box3(),
          bounded: false,
        });

        mover.object = object;
        mover.bounded = boundsOf(object, mover.box);
        this.moverCount++;
      }

      for (const child of object.children) {
        visit(child);
      }
    };

    visit(this.scene);
  }

  /**
   * For each face of a light's map, the blocks the movers can draw into (none:
   * nothing). Anything that cannot be bounded may draw anywhere.
   */
  private footprints(light: ShadowLight, kept: Kept): Rect[][] {
    const shadow = light.shadow;
    const faces = kept.faces.length;
    const out: Rect[][] = Array.from({ length: faces }, () => []);

    if (this.moverCount === 0) {
      return out;
    }

    const { width, height } = kept;
    const point = (light as THREE.PointLight).isPointLight === true;
    const camera = shadow.getCamera(0) as THREE.PerspectiveCamera;

    // (A viewport of an atlas: not worked out, the whole map as before.)
    if (!point && shadow.getViewportCount() !== 1) {
      return out.map(() => [whole(width, height)]);
    }

    const perspective =
      point || (light as THREE.SpotLight).isSpotLight === true;
    const far = perspective
      ? (light as THREE.PointLight).distance || camera.far
      : Infinity;

    if (point) {
      light.getWorldPosition(this.position);
    }

    for (let face = 0; face < faces; face++) {
      const matrix = point
        ? cubeFaceMatrix(
            camera.projectionMatrix,
            this.position,
            face,
            this.matrix,
          )
        : this.matrix.multiplyMatrices(
            camera.projectionMatrix,
            camera.matrixWorldInverse,
          );
      const blocks: Rect[] = [];

      for (let i = 0; i < this.moverCount; i++) {
        const mover = this.movers[i];
        const block = mover.bounded
          ? footprintOf(mover.box, matrix, width, height, far)
          : whole(width, height);

        if (block) {
          blocks.push(block);
        }
      }

      out[face] = blocks.length > 1 ? mergeRects(blocks, MOST_BLOCKS) : blocks;
    }

    return out;
  }

  /** Draws the still scenery alone and keeps its depth. */
  private keep(
    target: THREE.RenderTarget,
    kept: Kept,
    plain: () => void,
  ): void {
    const still = new Set<THREE.Object3D>(this.still.map((s) => s.mesh));
    const others: THREE.Object3D[] = [];

    this.scene.traverse((object) => {
      // (Lights say whether they cast shadows with the same word: not them.)
      if (
        object.castShadow &&
        !still.has(object) &&
        !(object as THREE.Light).isLight
      ) {
        object.castShadow = false;
        others.push(object);
      }
    });

    try {
      plain();
    } finally {
      for (const object of others) {
        object.castShadow = true;
      }
    }

    const gl = this.renderer.getContext() as WebGL2RenderingContext;

    kept.faces.forEach((face, i) => {
      this.copy(gl, this.frameOf(target, i), face.frame, kept);
    });
    kept.drawn = this.set;
    // (The map now holds the still scenery alone.)
    kept.dirty = kept.faces.map(() => []);
  }

  /** Draws the map as the kept depth with everything else on it. */
  private drawRest(
    target: THREE.RenderTarget,
    kept: Kept,
    plain: () => void,
  ): void {
    const renderer = this.renderer;
    const clear = renderer.clear;
    const gl = renderer.getContext() as WebGL2RenderingContext;

    for (const s of this.still) {
      s.mesh.castShadow = false;
    }

    renderer.clear = (...args) => {
      if (renderer.getRenderTarget() !== target) {
        clear.apply(renderer, args);

        return;
      }

      // (Only where the last frame's movers were drawn: everywhere else the map
      // still holds the still scenery alone.)
      const face = renderer.getActiveCubeFace();

      this.putBack(gl, target, kept, face, kept.dirty[face]);
    };

    try {
      plain();
    } finally {
      renderer.clear = clear;

      for (const s of this.still) {
        s.mesh.castShadow = true;
      }
    }
  }

  private frameOf(target: THREE.RenderTarget, face: number): WebGLFramebuffer {
    const frames = (
      this.renderer.properties.get(target) as {
        __webglFramebuffer: WebGLFramebuffer | WebGLFramebuffer[];
      }
    ).__webglFramebuffer;

    return Array.isArray(frames) ? frames[face] : frames;
  }

  /**
   * Binds again what three believes is bound. (The binding is done on the
   * context itself: three's own record of it then stays true.)
   */
  private rebind(gl: WebGL2RenderingContext): void {
    const target = this.renderer.getRenderTarget();

    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? this.drawnInto(target) : null);
  }

  /**
   * The framebuffer three draws into for a target: a multisampled target is
   * drawn into its multisampled framebuffer and resolved to the plain one
   * (MsaaPath.ts has such a target as the one the scene is drawn into).
   */
  private drawnInto(target: THREE.RenderTarget): WebGLFramebuffer {
    const multisampled = (
      this.renderer.properties.get(target) as {
        __webglMultisampledFramebuffer?: WebGLFramebuffer;
      }
    ).__webglMultisampledFramebuffer;

    return (
      multisampled ?? this.frameOf(target, this.renderer.getActiveCubeFace())
    );
  }

  private copy(
    gl: WebGL2RenderingContext,
    from: WebGLFramebuffer,
    to: WebGLFramebuffer,
    { width, height }: Kept,
  ): void {
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to);
    gl.blitFramebuffer(
      0,
      0,
      width,
      height,
      0,
      0,
      width,
      height,
      gl.DEPTH_BUFFER_BIT,
      gl.NEAREST,
    );
    this.rebind(gl);
  }

  /** Room for a map's depth: no colour, one buffer a face. */
  private make(target: THREE.RenderTarget): Kept {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const count = (target as unknown as { isWebGLCubeRenderTarget?: boolean })
      .isWebGLCubeRenderTarget
      ? 6
      : 1;
    const { width, height } = target;
    const faces = Array.from({ length: count }, () => {
      const depth = gl.createRenderbuffer() as WebGLRenderbuffer;
      const frame = gl.createFramebuffer() as WebGLFramebuffer;

      gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
      gl.renderbufferStorage(
        gl.RENDERBUFFER,
        gl.DEPTH_COMPONENT24,
        width,
        height,
      );
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
      gl.framebufferRenderbuffer(
        gl.FRAMEBUFFER,
        gl.DEPTH_ATTACHMENT,
        gl.RENDERBUFFER,
        depth,
      );

      return { frame, depth };
    });

    gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    this.rebind(gl);

    return {
      faces,
      width,
      height,
      light: new Float64Array(35),
      drawn: 0,
      dirty: faces.map(() => []),
    };
  }

  private free(gl: WebGL2RenderingContext, kept: Kept): void {
    for (const face of kept.faces) {
      gl.deleteFramebuffer(face.frame);
      gl.deleteRenderbuffer(face.depth);
    }
  }
}
