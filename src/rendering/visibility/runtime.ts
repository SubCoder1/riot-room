/**
 * Room visibility culling, camera only, for the rooms the data names. It hides
 * nothing unless it is sure: any doubt about the data or the scene (bad data, a
 * new three.js, a changed room, a baked mesh changed or gone, hidden or moved in
 * play) turns it off, loudly once, and everything is drawn as before.
 *
 * Things are hidden only for the length of the main camera's render (set in the
 * scene's onBeforeRender, undone in onAfterRender): nothing else in the game
 * ever sees them hidden, and shadow maps are drawn with them all.
 */
import * as THREE from "three";

import {
  candidatesIn,
  currentThreeRevision,
  isShown,
  TESTED_THREE_REVISION,
  type RoomBox,
} from "./signature";

export interface VisibilityData {
  format: 1;
  threeRevision: string;
  commit: string;
  createdAt: string;
  params: Record<string, unknown>;
  rooms: RoomBox[];
  /** Rooms culling is on in (the others baked are only neighbours). */
  activeRooms: string[];
  /** Signatures of the meshes that may be hidden. */
  meshes: string[];
  /** Signatures of scenery known and always drawn (see the bake). */
  alwaysDrawn: string[];
  /** Room id to the indices (into `meshes`) seen from inside it. */
  visible: Record<string, number[]>;
}

/** The layer hidden meshes are put on for one render. */
const CULL_LAYER = 31;
/** No culling within this of the wall line of any room the eye is at. */
const EDGE = 0.5;

/**
 * Lets the camera see the cull layer while (only while) the shadow maps are
 * drawn: three draws into a shadow map only what the VIEW camera's layers pass
 * (WebGLShadowMap.renderObject), after its own render list is built. Returns an
 * undo. Guarded by shadow regression tests (three.js internals).
 */
export function keepShadowsOfCulled(renderer: THREE.WebGLRenderer): () => void {
  const map = renderer.shadowMap as unknown as {
    render: (lights: unknown, scene: unknown, camera: THREE.Camera) => void;
  };
  const original = map.render;
  const wrapped = function (this: unknown, lights: unknown, scene: unknown, camera: THREE.Camera): void {
    const mask = camera.layers.mask;

    camera.layers.enable(CULL_LAYER);

    try {
      original.call(this, lights, scene, camera);
    } finally {
      camera.layers.mask = mask;
    }
  };

  map.render = wrapped;

  return () => {
    if (map.render === wrapped) {
      map.render = original;
    }
  };
}

/** Why the data cannot be used, or null when it can. Unreadable data is a reason too. */
function reasonToRefuse(data: unknown, rooms: RoomBox[], allowed: readonly string[]): string | null {
  try {
    return validate(data, rooms, allowed);
  } catch {
    return "visibility data is unreadable";
  }
}

function validate(data: unknown, rooms: RoomBox[], allowed: readonly string[]): string | null {
  const d = data as VisibilityData | null;

  if (!d || typeof d !== "object" || d.format !== 1) {
    return "no visibility data, or an unknown format";
  }

  if (!Array.isArray(d.meshes) || !Array.isArray(d.rooms) || !Array.isArray(d.activeRooms) || !Array.isArray(d.alwaysDrawn) || !d.visible) {
    return "visibility data is incomplete";
  }

  if (d.threeRevision !== currentThreeRevision() || currentThreeRevision() !== TESTED_THREE_REVISION) {
    return `three.js r${currentThreeRevision()} differs from the data's r${d.threeRevision} or the tested r${TESTED_THREE_REVISION}: rerun the checks and the bake`;
  }

  const same = (a: RoomBox, b: RoomBox): boolean =>
    a.id === b.id &&
    (["minX", "maxX", "minZ", "maxZ", "bottom", "top"] as const).every((k) => Math.abs(a[k] - b[k]) < 1e-3) &&
    a.floors.join() === b.floors.join();

  if (d.rooms.length !== rooms.length || !rooms.every((r, i) => same(r, d.rooms[i]))) {
    return "the room layout changed since the bake";
  }

  for (const [room, seen] of Object.entries(d.visible)) {
    if (!Array.isArray(seen) || seen.some((i) => !Number.isInteger(i) || i < 0 || i >= d.meshes.length)) {
      return `bad visible list for ${room}`;
    }
  }

  if (d.activeRooms.some((id) => !d.visible[id])) {
    return "an active room has no visible list";
  }

  const other = d.activeRooms.find((id) => !allowed.includes(id));

  if (other !== undefined) {
    return `the data would cull ${other}, which is not a culled room`;
  }

  return null;
}

interface Tracked {
  mesh: THREE.Mesh;
  index: number;
  geometry: THREE.BufferGeometry;
  material: THREE.Material | THREE.Material[];
  positionVersion: number;
  indexVersion: number;
  matrix: Float64Array;
}

const versionOf = (geometry: THREE.BufferGeometry): number => {
  const p = geometry.getAttribute("position") as THREE.BufferAttribute;

  return p.version;
};

export interface VisibilityOptions {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.Camera;
  data: unknown;
  rooms: RoomBox[];
  /** The only rooms that may be culled, whatever the data says. */
  allowedRooms: readonly string[];
  isInVent: () => boolean;
  warn?: (message: string) => void;
  info?: (message: string) => void;
}

export interface VisibilityStatus {
  active: boolean;
  reason: string;
  baked: number;
  matched: number;
  unknown: number;
  setupMs: number;
}

export class RoomVisibility {
  public enabled = true;
  public readonly status: VisibilityStatus;
  /** Warnings given (each once). */
  public readonly warnings: string[] = [];
  /** Time spent each frame it ran (ms). */
  public applyMs: number[] = [];
  private readonly o: VisibilityOptions;
  private readonly data: VisibilityData | null;
  private readonly tracked: Tracked[] = [];
  private readonly cache = new Map<string, THREE.Mesh[]>();
  private readonly warned = new Set<string>();
  private readonly hiddenNow: THREE.Mesh[] = [];
  private cameraMask: number | null = null;
  private readonly eye = new THREE.Vector3();
  private readonly undo: Array<() => void> = [];

  constructor(options: VisibilityOptions) {
    const started = performance.now();

    this.o = options;

    let reason = reasonToRefuse(options.data, options.rooms, options.allowedRooms);
    const data = reason ? null : (options.data as VisibilityData);
    let matched = 0;
    let unknown = 0;

    if (data) {
      const found = candidatesIn(options.scene);
      const byIndex = new Map(data.meshes.map((s, i) => [s, i]));
      const always = new Set(data.alwaysDrawn);
      const seen = new Set<number>();
      const strangers: THREE.Mesh[] = [];

      for (const { mesh, signature } of found) {
        const index = byIndex.get(signature);

        if (index === undefined) {
          if (!always.has(signature)) {
            strangers.push(mesh);
          }

          continue;
        }

        seen.add(index);
        this.tracked.push(this.track(mesh, index));
      }

      matched = seen.size;
      unknown = strangers.length;

      if (seen.size < data.meshes.length) {
        const gone = data.meshes.filter((_, i) => !seen.has(i)).slice(0, 3);

        reason = `stale visibility data: ${data.meshes.length - seen.size} baked mesh(es) are missing or changed (e.g. ${gone.map((g) => g.split("|").slice(0, 3).join("|")).join("; ")}); rebake`;
      } else if (strangers.length) {
        this.warnOnce(
          "unknown",
          `${strangers.length} mesh(es) are not in the visibility data and are always drawn (e.g. ${strangers.slice(0, 3).map(describe).join("; ")}); rebake to include them`,
        );
      }
    }

    this.data = reason ? null : data;
    this.status = {
      active: !reason,
      reason: reason ?? "",
      baked: data?.meshes.length ?? 0,
      matched,
      unknown,
      setupMs: 0,
    };

    if (reason) {
      this.warnOnce("disabled", `room visibility is off: ${reason}`);
    } else {
      this.install();
    }

    this.status.setupMs = performance.now() - started;

    if (!reason) {
      (options.info ?? ((m) => console.info(`[visibility] ${m}`)))(
        `room culling on in ${(options.data as VisibilityData).activeRooms.join(", ")}: ${matched} meshes (set up in ${this.status.setupMs.toFixed(0)} ms)`,
      );
    }
  }

  public dispose(): void {
    this.restore();

    for (const undo of this.undo.splice(0)) {
      undo();
    }
  }

  /** The rooms whose lists apply at an eye position, or null: nothing hidden there. */
  public roomsAt(p: THREE.Vector3Like): string[] | null {
    const data = this.data;

    if (!data || !this.status.active || this.o.isInVent()) {
      return null;
    }

    const heights = (b: RoomBox): boolean => b.floors.some((f) => p.y >= f + 0.8 && p.y <= f + 2.8);
    const depth = (b: RoomBox): number => Math.min(p.x - b.minX, b.maxX - p.x, p.z - b.minZ, b.maxZ - p.z);
    let inside: string | null = null;

    for (const b of data.rooms) {
      if (!heights(b)) {
        continue;
      }

      const d = depth(b);

      if (d > -EDGE && d < EDGE) {
        return null;
      }

      if (d >= EDGE && data.activeRooms.includes(b.id)) {
        inside = b.id;
      }
    }

    if (!inside) {
      return null;
    }

    const near = data.rooms.filter((b) => heights(b) && depth(b) > -1);

    return near.every((b) => data.visible[b.id]) ? near.map((b) => b.id) : null;
  }

  /** The meshes that would be hidden from an eye position (empty: none). */
  public hiddenAt(p: THREE.Vector3Like): THREE.Mesh[] {
    const rooms = this.roomsAt(p);

    if (!rooms) {
      return [];
    }

    const key = rooms.join("+");
    let list = this.cache.get(key);

    if (!list) {
      const seen = new Set(rooms.flatMap((id) => this.data?.visible[id] ?? []));

      list = this.tracked.filter((t) => !seen.has(t.index)).map((t) => t.mesh);
      this.cache.set(key, list);
    }

    return list;
  }

  private track(mesh: THREE.Mesh, index: number): Tracked {
    return {
      mesh,
      index,
      geometry: mesh.geometry,
      material: mesh.material,
      positionVersion: versionOf(mesh.geometry),
      indexVersion: mesh.geometry.index?.version ?? -1,
      matrix: Float64Array.from(mesh.matrixWorld.elements),
    };
  }

  /**
   * Whether every baked mesh is still as baked. A change is for good (the data
   * no longer describes the scene); one hidden is only while it stays hidden
   * (something else may now be seen past it).
   */
  private intact(): boolean {
    for (const t of this.tracked) {
      const m = t.mesh;
      const e = m.matrixWorld.elements;
      let moved = m.geometry !== t.geometry || m.material !== t.material;

      moved ||= versionOf(m.geometry) !== t.positionVersion || (m.geometry.index?.version ?? -1) !== t.indexVersion;

      for (let i = 0; !moved && i < 16; i++) {
        moved = e[i] !== t.matrix[i];
      }

      if (moved || !m.parent) {
        this.status.active = false;
        this.status.reason = `a baked mesh changed during play: ${describe(m)}`;
        this.warnOnce("changed", `room visibility is off: ${this.status.reason}`);

        return false;
      }

      if (!isShown(m)) {
        this.warnOnce(`hidden:${t.index}`, `room visibility paused while a baked mesh is hidden: ${describe(m)}`);

        return false;
      }
    }

    return true;
  }

  private install(): void {
    const scene = this.o.scene;
    const before = scene.onBeforeRender;
    const after = scene.onAfterRender;

    this.undo.push(keepShadowsOfCulled(this.o.renderer));

    scene.onBeforeRender = (renderer, s, camera, ...rest) => {
      (before as (...a: unknown[]) => void).call(scene, renderer, s, camera, ...rest);
      this.apply(camera);
    };
    scene.onAfterRender = (renderer, s, camera, ...rest) => {
      if (camera === this.o.camera) {
        this.restore();
      }

      (after as (...a: unknown[]) => void).call(scene, renderer, s, camera, ...rest);
    };
    this.undo.push(() => {
      scene.onBeforeRender = before;
      scene.onAfterRender = after;
    });
  }

  private apply(camera: THREE.Camera): void {
    if (camera !== this.o.camera) {
      return;
    }

    // (Should a render have failed half way, put things back first.)
    this.restore();

    if (!this.enabled || !this.status.active) {
      return;
    }

    const t0 = performance.now();

    this.eye.setFromMatrixPosition(camera.matrixWorld);

    const hidden = this.hiddenAt(this.eye);

    if (hidden.length && this.intact()) {
      for (const mesh of hidden) {
        mesh.layers.mask = 1 << CULL_LAYER;
        this.hiddenNow.push(mesh);
      }

      this.cameraMask = camera.layers.mask;
      camera.layers.disable(CULL_LAYER);
    }

    this.applyMs.push(performance.now() - t0);

    if (this.applyMs.length > 4000) {
      this.applyMs.splice(0, 2000);
    }
  }

  private restore(): void {
    for (const mesh of this.hiddenNow) {
      mesh.layers.mask = 1;
    }

    this.hiddenNow.length = 0;

    if (this.cameraMask !== null) {
      this.o.camera.layers.mask = this.cameraMask;
      this.cameraMask = null;
    }
  }

  private warnOnce(key: string, message: string): void {
    if (this.warned.has(key)) {
      return;
    }

    this.warned.add(key);
    this.warnings.push(message);
    (this.o.warn ?? ((m) => console.warn(`[visibility] ${m}`)))(message);
  }
}

export function describe(mesh: THREE.Object3D): string {
  const path: string[] = [];

  for (let p: THREE.Object3D | null = mesh; p && p.type !== "Scene" && path.length < 3; p = p.parent) {
    path.push(p.name || p.type);
  }

  const m = (mesh as THREE.Mesh).material;
  const material = Array.isArray(m) ? m[0] : m;
  const at = new THREE.Vector3().setFromMatrixPosition(mesh.matrixWorld);
  const g = (mesh as THREE.Mesh).geometry;

  g?.computeBoundingSphere();

  if (g?.boundingSphere) {
    at.copy(g.boundingSphere.center).applyMatrix4(mesh.matrixWorld);
  }

  return `${path.join("<")} [${material?.name || material?.type}] near (${at.x.toFixed(1)}, ${at.y.toFixed(1)}, ${at.z.toFixed(1)})`;
}
