/**
 * Bakes what can be seen from inside each room, in the running game (dev only):
 * from a grid of eye points in the room, six 90 degree views each, every mesh
 * drawn in a colour of its own; whatever shows in any is visible from the room.
 */
import * as THREE from "three";

import { RUINS_EXIT } from "../../src/world/RuinsExit";
import { ARENA_LAYOUT } from "../../src/world/UpperFloorMap";
import { candidatesIn, currentThreeRevision, isShown, materialsOf, roomBoxes, type RoomBox } from "../../src/rendering/visibility/signature";
import { CULLED_ROOMS } from "../../src/rendering/visibility";
import type { VisibilityData } from "../../src/rendering/visibility/runtime";

/** The rooms culling is on in. */
export const ACTIVE_ROOMS: string[] = [...CULLED_ROOMS];

/** Thin things a grid of eyes can miss by a pixel: always drawn (but hide others). */
export const ALWAYS_DRAWN = (mesh: THREE.Mesh): boolean =>
  /^Piles-cable/.test(mesh.name) || materialsOf(mesh).some((m) => m.name === "VentGrate" || m.name === "PileCables");

/**
 * Small openings with long views beyond them, which the grid inside the room
 * samples too coarsely. Whatever shows through one from anywhere inside also
 * shows from some point within it, so eyes are set there too.
 */
const OPENINGS: Record<string, { x: number; minZ: number; maxZ: number; minY: number; maxY: number }> = {
  // The blown exit from the Ruins onto the ground floor.
  "room-ruins-chamber": {
    x: RUINS_EXIT.face + RUINS_EXIT.panel / 2,
    minZ: RUINS_EXIT.z - RUINS_EXIT.half + 0.05,
    maxZ: RUINS_EXIT.z + RUINS_EXIT.half - 0.05,
    minY: RUINS_EXIT.floor + 0.05,
    maxY: RUINS_EXIT.top - 0.05,
  },
};

export interface BakeParams {
  spacing: number;
  heights: number[];
  edgeHeights: number[];
  resolution: number;
  tiePasses: number;
  observeMs: number;
}

export const DEFAULT_PARAMS: BakeParams = {
  spacing: 0.75,
  heights: [1.0, 1.35, 1.7, 2.1, 2.6],
  edgeHeights: [1.0, 1.35, 1.7, 2.1, 2.4, 2.6],
  resolution: 512,
  tiePasses: 3,
  observeMs: 4000,
};

/* eslint-disable @typescript-eslint/no-explicit-any */
type Game = any;

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Every mesh given a flat colour that is its number: for reading back what shows. */
function idMaterial(source: THREE.Material, id: number): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ side: source.side, fog: false });
  const cut = source as THREE.MeshStandardMaterial;

  if (source.alphaTest > 0) {
    m.alphaTest = source.alphaTest;
    m.map = cut.map ?? null;
    m.alphaMap = cut.alphaMap ?? null;
  }

  m.onBeforeCompile = (shader) => {
    shader.uniforms.uId = { value: id };
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", "uniform float uId;\nvoid main() {")
      .replace(/}\s*$/, "gl_FragColor = vec4(mod(uId, 256.0) / 255.0, floor(uId / 256.0) / 255.0, 0.0, 1.0);\n}");
  };
  m.customProgramCacheKey = () => `visid-${source.side}-${source.alphaTest > 0}-${!!cut.map && source.alphaTest > 0}-${!!cut.alphaMap && source.alphaTest > 0}`;

  return m;
}

/**
 * Borrows the running scene for id renders: the game stopped, the given meshes
 * painted by number (index + 1), everything else drawn hidden. restore() puts
 * all back and starts the game again.
 */
export async function borrowForIds(game: Game, meshes: THREE.Mesh[]): Promise<{
  render: (camera: THREE.Camera, target: THREE.WebGLRenderTarget, pixels: Uint8Array) => void;
  jitter: (pass: number) => void;
  restore: () => void;
}> {
  const renderer: THREE.WebGLRenderer = game.renderer.renderer;
  const scene: THREE.Scene = game.renderer.scene;
  const animate = game.animate;

  game.animate = () => {};
  await sleep(120);

  const mine = new Set<THREE.Object3D>(meshes);
  const saved = meshes.map((mesh) => mesh.material);
  const ids = meshes.map((mesh, i) => {
    const painted = materialsOf(mesh).map((m) => idMaterial(m, i + 1));

    mesh.material = Array.isArray(mesh.material) ? painted : painted[0];

    return painted;
  });
  const hidden: THREE.Object3D[] = [];

  scene.traverse((o) => {
    const drawable = (o as THREE.Mesh).isMesh || (o as THREE.Line).isLine || (o as THREE.Points).isPoints || (o as THREE.Sprite).isSprite;

    if (drawable && !mine.has(o) && o.visible) {
      hidden.push(o);
      o.visible = false;
    }
  });

  const shadows = renderer.shadowMap.autoUpdate;
  const background = scene.background;
  const fog = scene.fog;
  const ratio = renderer.getPixelRatio();
  const offset = (i: number): number => 1 + ((((i + 1) * 2654435761) >>> 0) % 24);

  renderer.shadowMap.autoUpdate = false;
  scene.background = null;
  scene.fog = null;
  renderer.setPixelRatio(1);

  return {
    render(camera, target, pixels) {
      renderer.setRenderTarget(target);
      renderer.setClearColor(0x000000, 1);
      renderer.clear();
      renderer.render(scene, camera);
      renderer.readRenderTargetPixels(target, 0, 0, target.width, target.height, pixels);
      renderer.setRenderTarget(null);
    },
    // Coplanar surfaces fight for a pixel: push each mesh a different amount
    // toward, then away from, the eye so each of a pair wins in some pass.
    jitter(pass) {
      ids.forEach((list, i) => {
        for (const m of list) {
          m.polygonOffset = pass !== 0;
          m.polygonOffsetUnits = pass === 0 ? 0 : (pass === 1 ? -1 : 1) * offset(i);
        }
      });
    },
    restore() {
      meshes.forEach((mesh, i) => (mesh.material = saved[i]));
      ids.flat().forEach((m) => m.dispose());
      hidden.forEach((o) => (o.visible = true));
      renderer.shadowMap.autoUpdate = shadows;
      scene.background = background;
      scene.fog = fog;
      renderer.setPixelRatio(ratio);
      game.animate = animate;
      requestAnimationFrame(animate);
    },
  };
}

/** Evenly spaced from a to b, both ends, at most `step` apart. */
const span = (a: number, b: number, step: number): number[] => {
  const n = Math.max(1, Math.ceil((b - a) / step));

  return Array.from({ length: n + 1 }, (_, k) => a + ((b - a) * k) / n);
};

/** Rooms whose list a camera in an active room may need (near, at an eye height). */
function bakedRooms(boxes: RoomBox[]): string[] {
  const out = new Set(ACTIVE_ROOMS);

  for (const a of boxes.filter((b) => ACTIVE_ROOMS.includes(b.id))) {
    for (const b of boxes) {
      const touch = b.minX <= a.maxX + 1 && b.maxX >= a.minX - 1 && b.minZ <= a.maxZ + 1 && b.maxZ >= a.minZ - 1;
      const heights = a.floors.some((f) => b.floors.some((g) => Math.abs(f - g) < 2));

      if (touch && heights) {
        out.add(b.id);
      }
    }
  }

  return [...out];
}

export async function bakeVisibility(game: Game, commit: string, params: BakeParams = DEFAULT_PARAMS): Promise<{ data: VisibilityData; report: string[] }> {
  const started = performance.now();
  const report: string[] = [];
  const scene: THREE.Scene = game.renderer.scene;

  // Anything that moves or is hidden even once while the game runs is left out:
  // never hidden, and never trusted to hide anything.
  const found = candidatesIn(scene);
  const places = found.map((f) => Float64Array.from(f.mesh.matrixWorld.elements));
  const steady = new Set(found.map((_, i) => i));

  for (let t = 0; t < params.observeMs; t += 100) {
    for (const i of [...steady]) {
      const { mesh } = found[i];

      if (!isShown(mesh) || mesh.matrixWorld.elements.some((v, k) => v !== places[i][k])) {
        steady.delete(i);
      }
    }

    await sleep(100);
  }

  const list = found.filter((_, i) => steady.has(i));
  // Hidden but standing still: known, so not a stranger at run time, and
  // always drawn (when shown at all). A mover's signature would not match.
  const stillHidden = found
    .filter((f, i) => !steady.has(i) && f.mesh.matrixWorld.elements.every((v, k) => v === places[i][k]))
    .map((f) => f.signature);

  report.push(`${found.length} candidate meshes; ${found.length - list.length} left out as moving or hidden (${stillHidden.length} of them hidden but still)`);

  const meshes = list.map((f) => f.mesh);
  const boxes = roomBoxes(ARENA_LAYOUT);
  const rooms = bakedRooms(boxes);
  const borrowed = await borrowForIds(game, meshes);
  const size = params.resolution;
  const target = new THREE.WebGLRenderTarget(size, size);
  const pixels = new Uint8Array(size * size * 4);
  const camera = new THREE.PerspectiveCamera(90, 1, 0.01, 220);
  const faces = [
    [[1, 0, 0], [0, 1, 0]], [[-1, 0, 0], [0, 1, 0]], [[0, 1, 0], [0, 0, 1]],
    [[0, -1, 0], [0, 0, -1]], [[0, 0, 1], [0, 1, 0]], [[0, 0, -1], [0, 1, 0]],
  ];
  const seen = new Map<string, Set<number>>(rooms.map((id) => [id, new Set<number>()]));
  const eye = (x: number, y: number, z: number, into: Set<number>, anywhere = false): boolean => {
    if (!anywhere && game.collision.segmentClearFraction(x, y, z, x, y + 0.04, z) < 0.5) {
      return false;
    }

    camera.position.set(x, y, z);

    for (let pass = 0; pass < params.tiePasses; pass++) {
      borrowed.jitter(pass);

      for (const [dir, up] of faces) {
        camera.up.set(up[0], up[1], up[2]);
        camera.lookAt(x + dir[0], y + dir[1], z + dir[2]);
        camera.updateMatrixWorld(true);
        borrowed.render(camera, target, pixels);

        for (let i = 0; i < pixels.length; i += 4) {
          const id = pixels[i] + pixels[i + 1] * 256;

          if (id) {
            into.add(id - 1);
          }
        }
      }
    }

    borrowed.jitter(0);

    return true;
  };

  try {
    for (const id of rooms) {
      const box = boxes.find((b) => b.id === id) as RoomBox;
      const into = seen.get(id) as Set<number>;
      let samples = 0;

      for (const floor of box.floors) {
        for (const x of span(box.minX + 0.12, box.maxX - 0.12, params.spacing)) {
          for (const z of span(box.minZ + 0.12, box.maxZ - 0.12, params.spacing)) {
            for (const h of params.heights) {
              if (eye(x, floor + h, z, into)) samples++;
            }
          }

          await sleep(0);
        }

        if (!ACTIVE_ROOMS.includes(id)) continue;

        // Where culling begins and where it is most easily wrong: round every
        // doorway, and just inside the edge zone along every side.
        const points: Array<[number, number]> = [];
        const room = ARENA_LAYOUT.rooms.find((r) => r.id === id);

        for (const d of room?.doors ?? []) {
          const ns = d.side === "n" || d.side === "s";
          const inward = d.side === "n" ? [0, 1] : d.side === "s" ? [0, -1] : d.side === "w" ? [1, 0] : [-1, 0];
          const wx = ns ? d.at : d.side === "w" ? box.minX : box.maxX;
          const wz = ns ? (d.side === "n" ? box.minZ : box.maxZ) : d.at;
          const along = ns ? [1, 0] : [0, 1];

          for (let s = 0.45; s <= 2.0; s += 0.3) {
            for (let lat = -0.45; lat <= 0.451; lat += 0.15) {
              points.push([wx + inward[0] * s + along[0] * lat * d.width, wz + inward[1] * s + along[1] * lat * d.width]);
            }
          }
        }

        for (let x = box.minX + 0.5; x <= box.maxX - 0.5; x += 0.4) points.push([x, box.minZ + 0.52], [x, box.maxZ - 0.52]);
        for (let z = box.minZ + 0.5; z <= box.maxZ - 0.5; z += 0.4) points.push([box.minX + 0.52, z], [box.maxX - 0.52, z]);

        for (const [x, z] of points) {
          for (const h of params.edgeHeights) {
            if (eye(x, floor + h, z, into)) samples++;
          }
        }

        await sleep(0);
      }

      const opening = OPENINGS[id];

      if (opening) {
        for (const z of span(opening.minZ, opening.maxZ, 0.15)) {
          for (const y of span(opening.minY, opening.maxY, 0.15)) {
            // (Stopped up with rubble until it is blown: look all the same.)
            eye(opening.x, y, z, into, true);
            samples++;
          }

          await sleep(0);
        }
      }

      report.push(`${id}: ${samples} eye points, ${into.size}/${meshes.length} meshes seen`);
    }
  } finally {
    target.dispose();
    borrowed.restore();
  }

  const keep = list.map((f) => !ALWAYS_DRAWN(f.mesh));
  const index = new Map<number, number>();

  list.forEach((_, i) => {
    if (keep[i]) index.set(i, index.size);
  });

  const data: VisibilityData = {
    format: 1,
    threeRevision: currentThreeRevision(),
    commit,
    createdAt: new Date().toISOString(),
    params: { ...params, bakeSeconds: Math.round((performance.now() - started) / 1000) },
    rooms: boxes,
    activeRooms: ACTIVE_ROOMS,
    meshes: list.filter((_, i) => keep[i]).map((f) => f.signature),
    alwaysDrawn: [...list.filter((_, i) => !keep[i]).map((f) => f.signature), ...stillHidden],
    visible: Object.fromEntries(rooms.map((id) => [id, [...(seen.get(id) as Set<number>)].filter((i) => keep[i]).map((i) => index.get(i) as number)])),
  };
  const unique = new Set([...data.meshes, ...data.alwaysDrawn]).size;

  report.push(`${data.meshes.length} cullable, ${data.alwaysDrawn.length} always drawn; ${unique} unique signatures of ${list.length}`);
  report.push(`baked ${rooms.join(", ")} in ${data.params.bakeSeconds as number} s`);

  return { data, report };
}
