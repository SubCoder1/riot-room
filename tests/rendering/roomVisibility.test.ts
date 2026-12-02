import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";

import { CULLED_ROOMS, roomCullingWanted } from "../../src/rendering/visibility";
import {
  keepShadowsOfCulled,
  RoomVisibility,
  type VisibilityData,
} from "../../src/rendering/visibility/runtime";
import {
  candidatesIn,
  isCandidate,
  NO_ROOM_CULLING,
  signatureOf,
  type RoomBox,
} from "../../src/rendering/visibility/signature";

/**
 * Room culling must never hide anything it is not sure of: unknown, changed or
 * hidden scenery, bad or stale data, and anything outside its two rooms. A
 * render is stood in for by calling the scene's hooks as three does.
 */

const CULL_BIT = 1 << 31;

const ROOMS: RoomBox[] = [
  { id: "room-spawn-nw", minX: 0, maxX: 10, minZ: 0, maxZ: 10, bottom: -0.6, top: 4, floors: [0] },
  { id: "room-hall", minX: 20, maxX: 30, minZ: 0, maxZ: 10, bottom: -0.6, top: 4, floors: [0] },
];

interface World {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  near: THREE.Mesh;
  far: THREE.Mesh;
  data: VisibilityData;
}

function box(x: number): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ name: "Wall" }));

  mesh.position.set(x, 1, 5);

  return mesh;
}

/** A yard with one mesh seen from inside it and one not. */
function world(): World {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  const renderer = { shadowMap: { render: vi.fn() } } as unknown as THREE.WebGLRenderer;
  const near = box(3);
  const far = box(25);

  camera.layers.enableAll();
  camera.position.set(5, 1.7, 5);
  camera.updateMatrixWorld(true);
  scene.add(near, far);
  scene.updateMatrixWorld(true);

  const data: VisibilityData = {
    format: 1,
    threeRevision: THREE.REVISION,
    commit: "test",
    createdAt: "",
    params: {},
    rooms: ROOMS,
    activeRooms: ["room-spawn-nw"],
    meshes: [signatureOf(near), signatureOf(far)],
    alwaysDrawn: [],
    visible: { "room-spawn-nw": [0] },
  };

  return { scene, camera, renderer, near, far, data };
}

function start(w: World, data: unknown = w.data, inVent = false) {
  const warnings: string[] = [];
  const visibility = new RoomVisibility({
    renderer: w.renderer,
    scene: w.scene,
    camera: w.camera,
    data,
    rooms: ROOMS,
    allowedRooms: CULLED_ROOMS,
    isInVent: () => inVent,
    warn: (m) => warnings.push(m),
    info: () => undefined,
  });

  return { visibility, warnings };
}

/** One frame as three runs it; returns whether each mesh was drawn by the camera. */
function render(w: World): { near: boolean; far: boolean } {
  w.scene.updateMatrixWorld(true);

  const hooks = w.scene as unknown as {
    onBeforeRender: (...a: unknown[]) => void;
    onAfterRender: (...a: unknown[]) => void;
  };

  hooks.onBeforeRender(w.renderer, w.scene, w.camera, null);

  const drawn = { near: w.near.layers.test(w.camera.layers), far: w.far.layers.test(w.camera.layers) };

  hooks.onAfterRender(w.renderer, w.scene, w.camera);

  return drawn;
}

describe("RoomVisibility", () => {
  it("hides what the room does not see, only for the render, and puts it back", () => {
    const w = world();
    const { visibility, warnings } = start(w);

    expect(visibility.status.active).toBe(true);
    expect(render(w)).toEqual({ near: true, far: false });
    expect(w.far.layers.mask).toBe(1);
    expect(w.camera.layers.mask).toBe(0xffffffff | 0);
    expect(warnings).toEqual([]);

    visibility.enabled = false;
    expect(render(w)).toEqual({ near: true, far: true });
  });

  it("draws a mesh the data does not know, and says so once", () => {
    const w = world();
    const { warnings } = start(w, { ...w.data, meshes: [w.data.meshes[0]] });

    for (let i = 0; i < 20; i++) {
      expect(render(w).far).toBe(true);
    }

    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain("not in the visibility data");
  });

  it("turns off when a baked mesh has changed since the bake", () => {
    const w = world();

    w.near.position.x += 0.01;
    w.scene.updateMatrixWorld(true);

    const { visibility, warnings } = start(w);

    expect(visibility.status.active).toBe(false);
    expect(render(w)).toEqual({ near: true, far: true });
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain("rebake");
  });

  it("notices one vertex moved a few millimetres", () => {
    const w = world();
    const position = w.near.geometry.getAttribute("position");

    position.setY(0, position.getY(0) + 0.003);

    expect(start(w).visibility.status.active).toBe(false);
  });

  it("turns off for good when a baked mesh moves in play", () => {
    const w = world();
    const { visibility, warnings } = start(w);

    render(w);
    w.far.position.x += 0.2;
    expect(render(w).far).toBe(true);
    w.far.position.x -= 0.2;
    expect(render(w).far).toBe(true);
    expect(visibility.status.active).toBe(false);
    expect(warnings).toHaveLength(1);
  });

  it("pauses while a baked mesh is hidden, and resumes", () => {
    const w = world();
    const { warnings } = start(w);

    w.near.visible = false;
    expect(render(w).far).toBe(true);
    expect(render(w).far).toBe(true);
    w.near.visible = true;
    expect(render(w).far).toBe(false);
    expect(warnings).toHaveLength(1);
  });

  it.each([
    ["no data", () => null],
    ["text", () => "garbage"],
    ["another format", (d: VisibilityData) => ({ ...d, format: 2 })],
    ["missing meshes", (d: VisibilityData) => ({ ...d, meshes: undefined })],
    ["a bad index", (d: VisibilityData) => ({ ...d, visible: { "room-spawn-nw": [7] } })],
    ["no list for a culled room", (d: VisibilityData) => ({ ...d, visible: {} })],
    ["another three.js", (d: VisibilityData) => ({ ...d, threeRevision: "999" })],
    ["a changed room", (d: VisibilityData) => ({ ...d, rooms: [{ ...ROOMS[0], maxX: 11 }, ROOMS[1]] })],
    ["unreadable rooms", (d: VisibilityData) => ({ ...d, rooms: [null, null] })],
    ["a room that is not culled", (d: VisibilityData) => ({ ...d, activeRooms: ["room-hall"], visible: { "room-hall": [] } })],
  ])("hides nothing with %s", (_name, make) => {
    const w = world();
    const { visibility, warnings } = start(w, make(w.data));

    expect(visibility.status.active).toBe(false);
    expect(render(w)).toEqual({ near: true, far: true });
    expect(warnings).toHaveLength(1);
  });

  it("hides nothing at a wall line, above eye height, outside, or in a vent", () => {
    const w = world();
    const { visibility } = start(w);

    expect(visibility.roomsAt({ x: 5, y: 1.7, z: 5 })).toEqual(["room-spawn-nw"]);
    expect(visibility.roomsAt({ x: 0.3, y: 1.7, z: 5 })).toBeNull();
    expect(visibility.roomsAt({ x: -0.3, y: 1.7, z: 5 })).toBeNull();
    expect(visibility.roomsAt({ x: 5, y: 3.4, z: 5 })).toBeNull();
    expect(visibility.roomsAt({ x: 5, y: 0.2, z: 5 })).toBeNull();
    expect(visibility.roomsAt({ x: 15, y: 1.7, z: 5 })).toBeNull();
    expect(visibility.roomsAt({ x: 25, y: 1.7, z: 5 })).toBeNull();
    expect(start(world(), undefined, true).visibility.roomsAt({ x: 5, y: 1.7, z: 5 })).toBeNull();
  });

  it("leaves the scene and the shadow render as they were when disposed", () => {
    const w = world();
    const map = w.renderer.shadowMap as unknown as { render: unknown };
    const render0 = map.render;
    const before = w.scene.onBeforeRender;
    const { visibility } = start(w);

    visibility.dispose();
    expect(map.render).toBe(render0);
    expect(w.scene.onBeforeRender).toBe(before);
  });
});

describe("what may be hidden", () => {
  it("never the access paint, a marked object, or what moves or is see-through", () => {
    const paint = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ name: "access-paint-idle" }));
    const pickup = new THREE.Group();
    const item = box(0);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ transparent: true }));
    const hatch = new THREE.Group();
    const lid = box(0);

    pickup.userData[NO_ROOM_CULLING] = true;
    pickup.add(item);
    hatch.name = "hatch:somewhere";
    hatch.add(lid);

    for (const mesh of [paint, item, glass, lid]) {
      expect(isCandidate(mesh)).toBe(false);
    }

    const scene = new THREE.Scene();

    scene.add(paint, pickup, glass, hatch, box(1));
    expect(candidatesIn(scene)).toHaveLength(1);
  });
});

describe("keepShadowsOfCulled", () => {
  it("lets the camera see the hidden layer only while shadow maps are drawn", () => {
    const camera = new THREE.PerspectiveCamera();
    let during = 0;
    const renderer = {
      shadowMap: {
        render: (_l: unknown, _s: unknown, c: THREE.Camera) => {
          during = c.layers.mask;
        },
      },
    } as unknown as THREE.WebGLRenderer;
    const undo = keepShadowsOfCulled(renderer);

    camera.layers.set(0);
    (renderer.shadowMap as unknown as { render: (...a: unknown[]) => void }).render([], null, camera);
    expect(during & CULL_BIT).toBe(CULL_BIT);
    expect(camera.layers.mask).toBe(1);
    undo();
  });
});

describe("the switch", () => {
  it("is turned off for a visit by ?visibility=off", () => {
    expect(roomCullingWanted("")).toBe(true);
    expect(roomCullingWanted("?visibility=off")).toBe(false);
  });
});
