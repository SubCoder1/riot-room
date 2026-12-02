/**
 * Room culling checks, run in a production build of the game (see harness.mjs):
 * the integrated runtime on the real main camera, safety tests, correctness
 * suites, gameplay events and benchmarks. Exposed as window.__v5e.
 */
import * as THREE from "three";

import { ARENA_LAYOUT } from "../../../src/world/UpperFloorMap";
import { CULLED_ROOMS, loadVisibilityData } from "../../../src/rendering/visibility";
import { describe, RoomVisibility, type VisibilityData } from "../../../src/rendering/visibility/runtime";
import { candidatesIn, isShown, roomBoxes } from "../../../src/rendering/visibility/signature";
import { ACTIVE_ROOMS, bakeVisibility, borrowForIds } from "../baker";
// (A plain script: defines window.__measure.)
import "./perf-lib.js";

/* eslint-disable @typescript-eslint/no-explicit-any */
const win = window as any;
const g = win.__g;
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const R = (): any => g.renderer;
const renderer = (): THREE.WebGLRenderer => R().renderer;
const boxes = roomBoxes(ARENA_LAYOUT);

type Pose = [number, number, number, number, number];

function makeRuntime(data: unknown, sink: string[] = []): RoomVisibility {
  return new RoomVisibility({
    renderer: renderer(),
    scene: R().scene,
    camera: R().camera,
    data,
    rooms: boxes,
    allowedRooms: CULLED_ROOMS,
    isInVent: () => g.player.isInVent,
    warn: (m) => {
      sink.push(m);
      console.warn(`[visibility] ${m}`);
    },
    info: () => undefined,
  });
}

let V: RoomVisibility | null = null;
let data: VisibilityData | null = null;

/** The game's own culling (as it started it), which the checks exercise. */
async function install(): Promise<string> {
  data = (await loadVisibilityData()) as VisibilityData;
  V = g.roomVisibility as RoomVisibility | null;

  if (!V) return "the game started no room culling";

  const s = V.status;

  return `status ${s.active ? "active" : "OFF: " + s.reason}; ${s.matched}/${s.baked} baked meshes matched, ${s.unknown} unknown; setup ${s.setupMs.toFixed(0)} ms; data from ${data?.commit?.slice(0, 24)} (${data?.createdAt})`;
}

// ---- pausing, lightning ----

let held: any = null;

async function pause(): Promise<void> {
  if (held) return;
  held = g.animate;
  g.animate = () => {};
  await sleep(120);
}

function resume(): void {
  if (!held) return;
  g.animate = held;
  held = null;
  requestAnimationFrame(g.animate);
}

let strike: any = null;

function flash(level: number | null): void {
  const atmosphere = g.arena.atmosphere;

  if (strike) {
    atmosphere.lightning.update = strike;
    strike = null;
  }

  if (level === null) return;
  strike = atmosphere.lightning.update;
  atmosphere.lightning.update = () => level;
  atmosphere.update(0);
}

// ---- one pose on the real camera ----

function placeCamera(pose: Pose, aspect: number): () => void {
  const camera: THREE.PerspectiveCamera = R().camera;
  const keep = { p: camera.position.clone(), q: camera.quaternion.clone(), a: camera.aspect };

  camera.position.set(pose[0], pose[1], pose[2]);
  camera.rotation.set(pose[4], pose[3], 0, "YXZ");
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);

  return () => {
    camera.position.copy(keep.p);
    camera.quaternion.copy(keep.q);
    camera.aspect = keep.a;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
  };
}

const lamps = (): any[] => {
  const out: any[] = [];

  R().scene.traverse((o: any) => o.isLight && o.castShadow && o.shadow && out.push(o));

  return out;
};

/**
 * Off against on through the game's own camera and the runtime's own hooks,
 * time and chance held, every shadow map redrawn for each image. A pixel counts
 * only if it differs in two separate pairs while each side repeats; any
 * difference at all counts.
 */
function checkPose(pose: Pose, w = 800, h = 450): { missing: number; delta: number } {
  const r = renderer();
  const undoCamera = placeCamera(pose, w / h);
  const now = performance.now;
  const random = Math.random;
  const t = now.call(performance);

  performance.now = () => t;
  Math.random = () => 0.5;

  const target = new THREE.WebGLRenderTarget(w, h);
  const shadowLamps = lamps();
  const shot = (on: boolean): Uint8Array => {
    (V as RoomVisibility).enabled = on;
    for (const l of shadowLamps) l.shadow.needsUpdate = true;
    r.setRenderTarget(target);
    r.render(R().scene, R().camera);
    const px = new Uint8Array(w * h * 4);
    r.readRenderTargetPixels(target, 0, 0, w, h, px);
    r.setRenderTarget(null);

    return px;
  };
  const same = (p: Uint8Array, q: Uint8Array, i: number): boolean => p[i] === q[i] && p[i + 1] === q[i + 1] && p[i + 2] === q[i + 2];

  shot(false);

  const a = shot(false);
  const b = shot(true);
  let missing = 0;
  let delta = 0;
  let differ = false;

  for (let i = 0; i < a.length && !differ; i += 4) differ = !same(a, b, i);

  if (differ) {
    const a2 = shot(false);
    const b2 = shot(true);

    for (let i = 0; i < a.length; i += 4) {
      if (!same(a, b, i) && !same(a2, b2, i) && same(a, a2, i) && same(b, b2, i)) {
        missing++;
        delta = Math.max(delta, Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
      }
    }
  }

  target.dispose();
  (V as RoomVisibility).enabled = true;
  performance.now = now;
  Math.random = random;
  undoCamera();

  return { missing, delta };
}

/** Light-independent: pixels (in an id render) that show a mesh the runtime would hide. */
async function geometryMisses(poses: Pose[], w = 800, h = 450): Promise<Array<{ px: number; mesh: THREE.Mesh | null }>> {
  const meshes = candidatesCache();
  const borrowed = await borrowForIds(g, meshes);
  const target = new THREE.WebGLRenderTarget(w, h);
  const pixels = new Uint8Array(w * h * 4);
  const camera: THREE.PerspectiveCamera = R().camera.clone();
  const index = new Map(meshes.map((m, i) => [m, i]));
  const hidden = new Uint8Array(meshes.length);
  const out: Array<{ px: number; mesh: THREE.Mesh | null }> = [];

  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  camera.layers.enableAll();

  for (let k = 0; k < poses.length; k++) {
    const [x, y, z, yaw, pitch] = poses[k];

    camera.position.set(x, y, z);
    camera.rotation.set(pitch, yaw, 0, "YXZ");
    camera.updateMatrixWorld(true);
    hidden.fill(0);

    for (const m of (V as RoomVisibility).hiddenAt(camera.position)) hidden[index.get(m) as number] = 1;

    borrowed.render(camera, target, pixels);

    let n = 0;
    let worst = -1;

    for (let i = 0; i < pixels.length; i += 4) {
      const id = pixels[i] + pixels[i + 1] * 256;

      if (id && hidden[id - 1]) {
        n++;
        worst = id - 1;
      }
    }

    out.push({ px: n, mesh: worst < 0 ? null : meshes[worst] });

    if (k % 40 === 39) await sleep(0);
  }

  target.dispose();
  borrowed.restore();

  return out;
}

let cached: THREE.Mesh[] | null = null;

function candidatesCache(): THREE.Mesh[] {
  cached ??= candidatesIn(R().scene).map((c) => c.mesh);

  return cached;
}

const fails: any[] = [];

async function suite(name: string, poses: Pose[], { litEvery = 1, level = 1 } = {}): Promise<string> {
  await pause();

  const geometry = await geometryMisses(poses);
  let culling = 0;

  for (const p of poses) if ((V as RoomVisibility).hiddenAt(new THREE.Vector3(p[0], p[1], p[2])).length) culling++;

  flash(level);

  let lit = 0;
  let litFail = 0;
  let litMax = 0;
  let litDelta = 0;
  let geoFail = 0;
  let geoMax = 0;
  const mine: any[] = [];

  for (let k = 0; k < poses.length; k++) {
    const miss = geometry[k];
    let image: { missing: number; delta: number } | null = null;

    if (miss.px) {
      geoFail++;
      geoMax = Math.max(geoMax, miss.px);
    }

    if (k % litEvery === 0 || miss.px) {
      image = checkPose(poses[k]);
      lit++;

      if (image.missing) {
        litFail++;
        litMax = Math.max(litMax, image.missing);
        litDelta = Math.max(litDelta, image.delta);
      }
    }

    if (miss.px || image?.missing) {
      mine.push({ suite: name, pose: poses[k], geometry: miss.px, image: image?.missing ?? null, delta: image?.delta ?? null, mesh: miss.mesh ? describe(miss.mesh) : null });
    }

    if (k % 30 === 29) await sleep(0);
  }

  flash(null);
  resume();
  fails.push(...mine);
  mine.sort((p, q) => (q.image ?? 0) - (p.image ?? 0) || q.geometry - p.geometry);

  const list = mine.slice(0, 4).map((f) => `(${f.pose.map((v: number) => v.toFixed(2)).join(",")}) geometry ${f.geometry}px image ${f.image ?? "-"}px Δ${f.delta ?? "-"} ${f.mesh ?? ""}`);

  return `${name}: ${poses.length} poses (${culling} culling); geometry ${geoFail} failing, max ${geoMax}px; image (lightning ${level}) ${lit} compared, ${litFail} differ, max ${litMax}px Δ${litDelta}${list.length ? " || " + list.join(" ; ") : ""}`;
}

// ---- poses ----

const rng = (seed: number): (() => number) => {
  let s = seed;

  return () => (s = (s * 16807) % 2147483647) / 2147483647;
};
const col = (): any => g.collision;
const box = (id: string): any => boxes.find((b) => b.id === id);

const standable = (x: number, z: number, floor: number, headroom = 1.8, radius = 0.5): number | null => {
  const feet = col().groundHeight(x, z, floor + 0.6);

  return !isFinite(feet) || Math.abs(feet - floor) > 0.7 || col().isBlocked(x, z, feet, radius, headroom) ? null : feet;
};

const gen = {
  random(seed: number, per: number): Pose[] {
    const rand = rng(seed);
    const out: Pose[] = [];

    for (const id of ACTIVE_ROOMS) {
      const b = box(id);

      for (let k = 0, made = 0; made < per && k < per * 4; k++) {
        const x = b.minX + rand() * (b.maxX - b.minX);
        const z = b.minZ + rand() * (b.maxZ - b.minZ);
        const kind = k % 3;
        const feet = standable(x, z, b.floors[0], kind === 0 ? 1.1 : 1.8);

        if (feet === null) continue;
        made++;
        out.push([x, feet + (kind === 0 ? 1.0 : kind === 1 ? 1.7 : 1.7 + rand() * 0.9), z, rand() * Math.PI * 2, (rand() - 0.5) * 2.6]);
      }
    }

    return out;
  },
  doors(step: number): Pose[] {
    const out: Pose[] = [];

    for (const room of ARENA_LAYOUT.rooms.filter((r) => ACTIVE_ROOMS.includes(r.id))) {
      for (const d of room.doors) {
        const n = d.side === "n" ? [0, -1] : d.side === "s" ? [0, 1] : d.side === "w" ? [-1, 0] : [1, 0];
        const wx = d.side === "n" || d.side === "s" ? d.at : d.side === "w" ? room.minX : room.maxX;
        const wz = d.side === "e" || d.side === "w" ? d.at : d.side === "n" ? room.minZ : room.maxZ;
        const along = d.side === "n" || d.side === "s" ? [1, 0] : [0, 1];

        for (let s = -2; s <= 2.0001; s += step) {
          for (const lat of [-0.4, -0.2, 0, 0.2, 0.4]) {
            const x = wx + n[0] * s + along[0] * lat * d.width;
            const z = wz + n[1] * s + along[1] * lat * d.width;
            const feet = standable(x, z, room.floorY, 1.1);

            if (feet === null) continue;

            for (const h of [1.0, 1.7, 2.4]) {
              const o = Math.atan2(-n[0], -n[1]);

              for (const yaw of [o, o + Math.PI, o + 0.8, o - 0.8, o + Math.PI + 0.8, o + Math.PI - 0.8]) {
                for (const pitch of [0, 0.45, -0.45]) out.push([x, feet + h, z, yaw, pitch]);
              }
            }
          }
        }
      }
    }

    return out;
  },
  edges(): Pose[] {
    const out: Pose[] = [];

    for (const id of ACTIVE_ROOMS) {
      const b = box(id);
      const sides = [
        { n: [-1, 0], at: (t: number, d: number) => [b.minX + d, b.minZ + t], len: b.maxZ - b.minZ },
        { n: [1, 0], at: (t: number, d: number) => [b.maxX - d, b.minZ + t], len: b.maxZ - b.minZ },
        { n: [0, -1], at: (t: number, d: number) => [b.minX + t, b.minZ + d], len: b.maxX - b.minX },
        { n: [0, 1], at: (t: number, d: number) => [b.minX + t, b.maxZ - d], len: b.maxX - b.minX },
      ];

      for (const s of sides) {
        for (let t = 0.6; t <= s.len - 0.6; t += 0.55) {
          for (const d of [0.501, 0.62, 0.8]) {
            const [x, z] = s.at(t, d);
            const feet = standable(x, z, b.floors[0], 1.1, 0.45);

            if (feet === null) continue;

            const o = Math.atan2(-s.n[0], -s.n[1]);

            for (const h of [1.0, 1.7, 2.4]) {
              for (const yaw of [o, o + Math.PI, o + 1.2, o - 1.2]) out.push([x, feet + h, z, yaw, ((t * 7) % 1) - 0.4]);
            }
          }
        }
      }
    }

    return out;
  },
  sweep(id: string, step: number): Pose[] {
    const b = box(id);
    const out: Pose[] = [];

    for (let x = b.minX + 0.5; x <= b.maxX - 0.5; x += step) {
      for (let z = b.minZ + 0.5; z <= b.maxZ - 0.5; z += step) {
        const feet = standable(x, z, b.floors[0]);

        if (feet === null) continue;

        for (const h of [1.0, 1.7, 2.4]) {
          for (const yaw of [0.3, 1.9, 3.5, 5.1]) out.push([x, feet + h, z, yaw + ((x * 13 + z) % 1), ((x + z * 3) % 1) - 0.45]);
        }
      }
    }

    return out;
  },
  walk(seed: number, starts: number, steps: number): Pose[] {
    const rand = rng(seed);
    const out: Pose[] = [];

    for (const id of ACTIVE_ROOMS) {
      const b = box(id);

      for (let k = 0, made = 0; made < starts && k < starts * 6; k++) {
        let x = b.minX + rand() * (b.maxX - b.minX);
        let z = b.minZ + rand() * (b.maxZ - b.minZ);
        let feet = standable(x, z, b.floors[0]) as number;

        if (feet === null) continue;
        made++;

        let heading = rand() * Math.PI * 2;

        for (let i = 0; i < steps; i++) {
          heading += (rand() - 0.5) * 0.8;

          const m = col().moveHorizontal(x, z, -Math.sin(heading) * 0.3, -Math.cos(heading) * 0.3, feet, 0.5, 1.8);

          if (Math.hypot(m.x - x, m.z - z) < 0.05) {
            heading += Math.PI * (0.5 + rand() * 0.5);
            continue;
          }

          const next = col().groundHeight(m.x, m.z, feet + 0.4);

          if (!isFinite(next) || Math.abs(next - feet) > 0.6) {
            heading += Math.PI;
            continue;
          }

          x = m.x;
          z = m.z;
          feet = next;
          out.push([x, feet + (rand() < 0.2 ? 1.0 : 1.7), z, heading + (rand() - 0.5) * 1.4, (rand() - 0.5) * 1.2]);
        }
      }
    }

    return out;
  },
  elevated(seed: number, count: number): Pose[] {
    const rand = rng(seed);
    const out: Pose[] = [];
    const ruins = box("room-ruins-chamber");

    for (let t = 0; out.length < count && t < count * 40; t++) {
      const upper = t % 2 === 0;
      const x = upper ? ruins.minX + rand() * (ruins.maxX - ruins.minX) : -32 + rand() * 69;
      const z = upper ? ruins.minZ + rand() * (ruins.maxZ - ruins.minZ) : -24 + rand() * 48;
      const feet = col().groundHeight(x, z, upper ? 4.8 : [4.6, 7.8][Math.floor(rand() * 2)]);

      if (!isFinite(feet) || feet < 2 || col().isBlocked(x, z, feet, 0.5, 1.8)) continue;
      out.push([x, feet + 1.7, z, rand() * Math.PI * 2, (rand() - 0.7) * 1.4]);
    }

    return out;
  },
  vents(): Pose[] {
    const out: Pose[] = [];

    for (const net of [ARENA_LAYOUT.vents, ARENA_LAYOUT.upperVents]) {
      for (const t of net.tunnels) {
        for (let x = t.minX + 0.2; x <= t.maxX - 0.2; x += 1.2) {
          for (let z = t.minZ + 0.2; z <= t.maxZ - 0.2; z += 1.2) {
            for (const yaw of [0, 1.57, 3.14, 4.71]) out.push([x, net.surfaceY - 0.25, z, yaw, 0.2]);
          }
        }
      }
    }

    return out;
  },
};

async function vents(): Promise<string> {
  // As if the in-vent rule did not exist: the harshest case.
  Object.defineProperty(g.player, "isInVent", { get: () => false, configurable: true });

  const out = await suite("vents (in-vent rule off)", gen.vents(), { litEvery: 3 });

  delete g.player.isInVent;

  return out;
}

async function containers(seeds: number, per: number): Promise<string> {
  let poses = 0;
  let geo = 0;
  let image = 0;
  let worst = 0;

  await pause();
  flash(1);

  for (let seed = 501; seed < 501 + seeds; seed++) {
    g.startMatchContainers(seed);
    R().scene.updateMatrixWorld(true);

    const list = gen.random(seed, per);
    const misses = await geometryMisses(list);

    list.forEach((p, k) => {
      poses++;
      if (misses[k].px) geo++;
      const r = checkPose(p);

      if (r.missing) {
        image++;
        worst = Math.max(worst, r.missing);
      }
    });
    await sleep(0);
  }

  flash(null);
  resume();

  return `containers: ${seeds} seeded layouts, ${poses} poses; geometry ${geo} failing; image ${image} differ, max ${worst}px`;
}

/** A new object put in view (often outside the room): it and its shadow must always show. */
async function spawned(per: number, seed: number): Promise<string> {
  await pause();
  flash(1);

  const rand = rng(seed);
  const cube = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.7, 0.7), new THREE.MeshStandardMaterial({ color: 0xc03020 }));

  cube.castShadow = true;
  cube.receiveShadow = true;
  R().scene.add(cube);

  let n = 0;
  let bad = 0;
  let worst = 0;

  for (const [x, y, z, yaw] of gen.random(seed, per)) {
    const distance = 2 + rand() * 8;

    cube.position.set(x - Math.sin(yaw) * distance, y - 0.9, z - Math.cos(yaw) * distance);
    cube.updateMatrixWorld(true);

    const r = checkPose([x, y, z, yaw, -0.12]);

    n++;

    if (r.missing) {
      bad++;
      worst = Math.max(worst, r.missing);
    }

    if (n % 30 === 0) await sleep(0);
  }

  R().scene.remove(cube);
  flash(null);
  resume();

  return `spawned objects: ${n} poses, ${bad} differ, max ${worst}px`;
}

function openAll(): string {
  g.applySlabBroken();

  const ids = new Set<string>();

  R().scene.traverse((o: any) => o.name?.startsWith("hatch:") && ids.add(o.name.slice(6)));
  for (const id of ids) g.setHatchOpen(id, true);

  const mechanisms = g.arena.group.getObjectByName("armory-mechanisms");

  if (mechanisms) mechanisms.visible = false;

  return `slab broken, ${ids.size} hatches open, armory mechanisms removed`;
}

/** The remaining misses, tallied by mesh, then re-checked at the game's own size. */
async function misses(): Promise<string> {
  const byMesh = new Map<string, { n: number; max: number; worst: any }>();

  for (const f of fails) {
    const key = f.mesh ?? "(image only)";
    const e = byMesh.get(key) ?? { n: 0, max: 0, worst: f };

    e.n++;

    if ((f.geometry ?? 0) >= e.max) {
      e.max = f.geometry;
      e.worst = f;
    }

    byMesh.set(key, e);
  }

  await pause();
  flash(1);

  const out: string[] = [];

  for (const [mesh, e] of [...byMesh].sort((a, b) => b[1].n - a[1].n).slice(0, 12)) {
    const big = checkPose(e.worst.pose, 1600, 900);
    const geo = (await geometryMisses([e.worst.pose], 1600, 900))[0];

    out.push(`${mesh}: ${e.n} poses, up to ${e.max}px at 800x450; worst pose at 1600x900: geometry ${geo.px}px, image ${big.missing}px Δ${big.delta}`);
  }

  flash(null);
  resume();

  return `${fails.length} failing poses in ${byMesh.size} meshes\n${out.join("\n")}`;
}

// ---- safety tests ----

async function safety(): Promise<string> {
  const base = data as VisibilityData;
  const pose: Pose = [-27.4, 1.7, -20.9, -1.57, -0.05];
  const results: string[] = [];
  const check = (name: string, ok: boolean, detail = ""): void => {
    results.push(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` (${detail})` : ""}`);
  };

  V?.dispose();
  V = null;
  g.roomVisibility = null;
  await pause();

  const scene = R().scene;
  const originalBefore = scene.onBeforeRender;
  const originalShadow = (renderer().shadowMap as any).render;
  const target = new THREE.WebGLRenderTarget(400, 225);
  const frame = (): void => {
    renderer().setRenderTarget(target);
    renderer().render(scene, R().camera);
    renderer().setRenderTarget(null);
  };
  const drawn = (mesh: THREE.Mesh): boolean => {
    const undo = placeCamera(pose, 16 / 9);
    const keep = mesh.onBeforeRender;
    let seen = false;

    mesh.onBeforeRender = () => {
      seen = true;
    };
    frame();
    mesh.onBeforeRender = keep;
    undo();

    return seen;
  };
  const run = (d: unknown, sink: string[] = []): RoomVisibility => {
    V?.dispose();
    V = makeRuntime(d, sink);

    return V;
  };

  // A mesh that is in the camera's view from this pose and that culling hides.
  const first = run(base);
  const hidden = first.hiddenAt(new THREE.Vector3(pose[0], pose[1], pose[2]));

  first.enabled = false;

  const target1 = hidden.find((m) => drawn(m)) as THREE.Mesh;

  first.enabled = true;
  check("baseline: a mesh in view is hidden by culling", !!target1 && !drawn(target1), target1 ? describe(target1) : "none found");

  const candidates = candidatesIn(scene);
  const signature = candidates.find((c) => c.mesh === target1)?.signature as string;
  const index = base.meshes.indexOf(signature);
  const remap = (drop: number): VisibilityData => ({
    ...base,
    meshes: base.meshes.filter((_, i) => i !== drop),
    visible: Object.fromEntries(Object.entries(base.visible).map(([k, v]) => [k, v.filter((i) => i !== drop).map((i) => (i > drop ? i - 1 : i))])),
  });

  // 1. Unknown mesh: not in the data.
  const w1: string[] = [];
  const unknown = run(remap(index), w1);

  check("unknown mesh (not in data) stays visible", drawn(target1));
  check("unknown mesh: culling of the others goes on", unknown.status.active && unknown.hiddenAt(new THREE.Vector3(pose[0], pose[1], pose[2])).length === hidden.length - 1);
  for (let i = 0; i < 120; i++) frame();
  check("unknown mesh: warned once in 120 frames", w1.length === 1, w1[0]);

  // 2. Changed signature in the data: the data is stale.
  const w2: string[] = [];
  const changed = run({ ...base, meshes: base.meshes.map((s, i) => (i === index ? s + "0" : s)) }, w2);

  check("changed signature: culling off, mesh visible", !changed.status.active && drawn(target1));
  for (let i = 0; i < 60; i++) frame();
  check("changed signature: warned once", w2.length === 1, w2[0]);

  // 3. The mesh itself moved before the game loaded the data.
  target1.position.x += 0.5;
  target1.updateMatrixWorld(true);
  const w3: string[] = [];
  const moved = run(base, w3);

  check("moved mesh at start: culling off, visible", !moved.status.active && drawn(target1), w3[0]);
  target1.position.x -= 0.5;
  target1.updateMatrixWorld(true);

  // 4. One vertex moved 3 mm, same bounds: the geometry hash must notice.
  const geometry = target1.geometry;
  const edited = geometry.clone();
  const p = edited.getAttribute("position") as THREE.BufferAttribute;

  p.setY(Math.floor(p.count / 2), p.getY(Math.floor(p.count / 2)) + 0.003);
  target1.geometry = edited;
  const vertex = run(base);

  check("vertex edit (same counts): detected, culling off", !vertex.status.active && drawn(target1));
  target1.geometry = geometry;

  // 5. Changed during play, after a good start.
  const w5: string[] = [];
  const live = run(base, w5);

  check("play: culled before the change", live.status.active && !drawn(target1));
  target1.position.x += 0.2;
  target1.updateMatrixWorld(true);
  check("play: a moved baked mesh turns culling off, visible", drawn(target1) && !live.status.active, w5[w5.length - 1]);
  target1.position.x -= 0.2;
  target1.updateMatrixWorld(true);

  // 6. A baked mesh hidden in play: culling pauses while hidden.
  const w6: string[] = [];
  const pausing = run(base, w6);
  const other = candidates.find((c) => c.mesh !== target1 && base.meshes.includes(c.signature))?.mesh as THREE.Mesh;

  other.visible = false;
  check("play: a hidden baked mesh pauses culling", drawn(target1));
  for (let i = 0; i < 60; i++) frame();
  other.visible = true;
  check("play: culling resumes once shown again", !drawn(target1) && pausing.status.active);
  check("play: paused warning once", w6.filter((m) => m.includes("paused")).length === 1, w6[0]);

  // 7. Bad data of every kind.
  const bad: Array<[string, unknown]> = [
    ["no data", null],
    ["text", "garbage"],
    ["unknown format", { ...base, format: 2 }],
    ["meshes missing", { ...base, meshes: undefined }],
    ["bad index", { ...base, visible: { ...base.visible, "room-spawn-nw": [999999] } }],
    ["active room without list", { ...base, visible: {} }],
    ["three.js revision", { ...base, threeRevision: "999" }],
    ["room moved in layout", { ...base, rooms: base.rooms.map((b, i) => (i === 0 ? { ...b, minX: b.minX + 0.1 } : b)) }],
    ["a room that must not be culled", { ...base, activeRooms: [...base.activeRooms, "room-armory"], visible: { ...base.visible, "room-armory": [] } }],
    ["empty mesh list but lists", { ...base, meshes: [], visible: Object.fromEntries(Object.keys(base.visible).map((k) => [k, []])) }],
  ];

  for (const [name, d] of bad) {
    const sink: string[] = [];
    const v = run(d, sink);

    frame();
    check(`bad data (${name}): nothing hidden`, drawn(target1), `${v.status.active ? "active, " : "off, "}${sink[0]?.slice(0, 90) ?? "no warning"}`);
  }

  // 8. A new mesh added in play.
  run(base);
  const cube = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), new THREE.MeshStandardMaterial());

  cube.position.set(pose[0] + 3, 1.4, pose[2]);
  scene.add(cube);
  cube.updateMatrixWorld(true);
  check("new mesh added in play is drawn", drawn(cube));
  scene.remove(cube);

  // 9. Disposal leaves no trace.
  (V as RoomVisibility | null)?.dispose();
  V = null;
  check("dispose restores hooks and shadow render", scene.onBeforeRender === originalBefore && (renderer().shadowMap as any).render === originalShadow);
  check("dispose leaves no mesh off layer 0", candidatesIn(scene).every((c) => c.mesh.layers.mask === 1));

  target.dispose();
  cached = null;
  resume();
  // Back to the game's own, started the game's way.
  await g.startRoomVisibility();
  V = g.roomVisibility as RoomVisibility;

  const failed = results.filter((r) => r.startsWith("FAIL")).length;

  return `${results.length - failed}/${results.length} passed\n${results.join("\n")}`;
}

/** In the game: the shadow pass does the same work with culling on and off. */
async function shadowWork(poses: Pose[]): Promise<string> {
  await pause();

  const r = renderer();
  const target = new THREE.WebGLRenderTarget(800, 450);
  const map = r.shadowMap as any;
  const inner = map.render;
  let tris = 0;
  let calls = 0;

  map.render = function (this: unknown, ...args: unknown[]) {
    const t = r.info.render.triangles;
    const c = r.info.render.calls;

    inner.apply(this, args);
    tris += r.info.render.triangles - t;
    calls += r.info.render.calls - c;
  };

  const shadowLamps = lamps();
  let equal = 0;
  let cameraSaved = 0;
  const worst: string[] = [];

  for (const pose of poses) {
    const undo = placeCamera(pose, 16 / 9);
    const one = (on: boolean): [number, number, number] => {
      (V as RoomVisibility).enabled = on;
      for (const l of shadowLamps) l.shadow.needsUpdate = true;
      tris = 0;
      calls = 0;
      r.setRenderTarget(target);
      r.render(R().scene, R().camera);
      r.setRenderTarget(null);

      return [tris, calls, r.info.render.calls - calls];
    };
    const off = one(false);
    const on = one(true);

    if (off[0] === on[0] && off[1] === on[1]) equal++;
    else worst.push(`(${pose.map((v) => v.toFixed(1))}) ${off[0]}t/${off[1]}c -> ${on[0]}t/${on[1]}c`);
    cameraSaved += off[2] - on[2];
    undo();
  }

  (V as RoomVisibility).enabled = true;
  map.render = inner;
  target.dispose();
  resume();

  return `shadow work equal off/on at ${equal}/${poses.length} poses; camera draws saved on average ${(cameraSaved / poses.length).toFixed(0)}${worst.length ? "; differences: " + worst.slice(0, 5).join("; ") : ""}`;
}

// ---- benchmarks ----

const VIEWS: Array<[string, number, number, number, number, number]> = [
  ["yard-nw", -27.4, 0, -20.9, -1.57, -0.05],
  ["yard-centre", -26.0, 0, -18.0, 2.4, -0.05],
  ["ruins-lower", 24.0, -1.2, 5.5, 0, 0],
  ["ruins-look-up", 30.0, -1.2, -6.0, 3.14, 0.35],
  ["ruins-breach", 20.0, -1.2, -8.0, -1.57, 0],
  ["ruins-bridge (upper, not culled)", 27.1, 4.8, 2.5, 0, -0.45],
  ["ground-middle (control, not culled)", 0, 0, 0, -1.57, -0.05],
];

async function bench(pairs: number, ratio: number): Promise<string> {
  renderer().setPixelRatio(ratio);
  resume();

  const out: string[] = [];

  for (const [name, x, y, z, yaw, pitch] of VIEWS) {
    g.player.teleport(x, y, z);
    g.input.yaw = yaw;
    g.input.pitch = pitch;
    await sleep(2000);

    const rows: number[][] = [];

    for (let k = 0; k < pairs; k++) {
      (V as RoomVisibility).enabled = false;
      const a = await win.__measure(2500);

      (V as RoomVisibility).enabled = true;
      (V as RoomVisibility).applyMs = [];
      const b = await win.__measure(2500);
      const apply = (V as RoomVisibility).applyMs;
      const cost = apply.reduce((s, v) => s + v, 0) / Math.max(apply.length, 1);
      const take = (m: any): number[] => [m.frameMs.avg, m.renderJsMs.avg, m.renderSyncMs.avg, m.cameraTris, m.cameraCalls, m.shadowTris, m.shadowCalls];

      rows.push([...take(a), ...take(b), cost]);
    }

    const avg = (j: number): number => rows.reduce((s, r) => s + r[j], 0) / rows.length;
    const pct = (a: number, b: number): string => `${(((b - a) / a) * 100).toFixed(1)}%`;
    const k = (v: number): string => (v >= 1e6 ? (v / 1e6).toFixed(3) + "M" : Math.round(v / 1e3) + "k");
    const spread = rows.map((r) => (r[0] - r[7]).toFixed(2)).join("/");

    out.push(
      `${ratio}x ${name}: frame ${avg(0).toFixed(2)} -> ${avg(7).toFixed(2)} ms (${pct(avg(0), avg(7))}; saved per pair ${spread}); CPU render submit ${avg(1).toFixed(2)} -> ${avg(8).toFixed(2)} ms (${pct(avg(1), avg(8))}); GPU-synced render ${avg(2).toFixed(2)} -> ${avg(9).toFixed(2)} ms (${pct(avg(2), avg(9))}); camera ${k(avg(3))} -> ${k(avg(10))} tris, ${Math.round(avg(4))} -> ${Math.round(avg(11))} calls; shadow ${k(avg(5))} -> ${k(avg(12))} tris, ${Math.round(avg(6))} -> ${Math.round(avg(13))} calls; culling CPU ${avg(14).toFixed(3)} ms`,
    );
  }

  renderer().setPixelRatio(1);

  return out.join("\n");
}

win.__v5e = {
  install,
  bake: async (commit: string) => {
    (g.roomVisibility as RoomVisibility | null)?.dispose();
    g.roomVisibility = null;

    return bakeVisibility(g, commit);
  },
  safety,
  shadowWork: () => shadowWork([...gen.random(31, 30), ...gen.sweep("room-ruins-chamber", 6).slice(0, 20)]),
  suite,
  gen,
  vents,
  containers,
  spawned,
  openAll,
  misses,
  bench,
  fails: () => fails.length,
  status: () => JSON.stringify((V as RoomVisibility).status),
  warnings: () => (V as RoomVisibility).warnings,
};

// ---- other rooms, and play ----

/** Every other room and the open ground: nothing hidden, pictures the same. */
async function otherRooms(seed: number, per: number): Promise<string> {
  const rand = rng(seed);
  const poses: Pose[] = [];

  for (const b of boxes.filter((q) => !ACTIVE_ROOMS.includes(q.id))) {
    for (let k = 0, made = 0; made < per && k < per * 5; k++) {
      const x = b.minX + rand() * (b.maxX - b.minX);
      const z = b.minZ + rand() * (b.maxZ - b.minZ);
      const floor = b.floors[Math.floor(rand() * b.floors.length)];
      const feet = standable(x, z, floor, 1.8);

      if (feet === null) continue;
      made++;
      poses.push([x, feet + 1.7, z, rand() * Math.PI * 2, (rand() - 0.5) * 2]);
    }
  }

  // Outside every room: the middle of the ground and the decks.
  for (let made = 0, k = 0; made < per * 6 && k < per * 60; k++) {
    const x = -32 + rand() * 69;
    const z = -24 + rand() * 48;

    if (boxes.some((b) => x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ)) continue;

    const feet = col().groundHeight(x, z, rand() < 0.5 ? 0.6 : 4.6);

    if (!isFinite(feet) || col().isBlocked(x, z, feet, 0.5, 1.8)) continue;
    made++;
    poses.push([x, feet + 1.7, z, rand() * Math.PI * 2, (rand() - 0.5) * 1.5]);
  }

  const culled = poses.filter((p) => (V as RoomVisibility).hiddenAt(new THREE.Vector3(p[0], p[1], p[2])).length);

  return `${await suite("other rooms and open ground", poses, { litEvery: 3 })}; poses with anything hidden: ${culled.length} (a room box overlap: ${culled.slice(0, 3).map((p) => p.slice(0, 3).map((v) => v.toFixed(1)).join(",")).join(" ")})`;
}

/** How many meshes culling hides during an ordinary frame from where the camera is. */
async function hiddenInAFrame(meshes: THREE.Mesh[]): Promise<number> {
  const scene = R().scene;
  const hook = scene.onBeforeRender;
  let most = 0;

  scene.onBeforeRender = (...args: unknown[]) => {
    hook.apply(scene, args);
    most = Math.max(most, meshes.filter((m) => m.layers.mask !== 1).length);
  };
  await sleep(250);
  scene.onBeforeRender = hook;

  return most;
}

/** Looks from the yard and the Ruins in the running game, then compares off and on there. */
async function settleAndCompare(baked: THREE.Mesh[]): Promise<string> {
  const spots: Array<[number, number, number, number, number]> = [
    [-27.4, 0, -20.9, -1.57, -0.1],
    [24, -1.2, 5.5, 0, 0],
  ];
  const diffs: number[] = [];
  const hidden: number[] = [];

  for (const [x, y, z, yaw, pitch] of spots) {
    g.player.teleport(x, y, z);
    g.input.yaw = yaw;
    g.input.pitch = pitch;
    await sleep(900);
    hidden.push(await hiddenInAFrame(baked));
    await pause();
    flash(1);

    const c = R().camera;
    const r = checkPose([c.position.x, c.position.y, c.position.z, yaw, pitch]);

    flash(null);
    resume();
    diffs.push(r.missing);
  }

  const s = (V as RoomVisibility).status;

  const gone = baked.filter((m) => !isShown(m));
  const lost = hidden.some((n) => n === 0);

  return `${s.active ? "active" : "OFF: " + s.reason}; culling hid ${hidden.join("/")} meshes (yard/Ruins)${lost ? " NOT CULLING" : ""}; off/on differences ${diffs.join("/")} px${gone.length ? `; ${gone.length} baked meshes hidden: ${gone.slice(0, 6).map(describe).join(" | ")}` : ""}`;
}

/** Plays through the events that change the scene, checking culling after each. */
async function gameplay(): Promise<string> {
  const layout = ARENA_LAYOUT;
  const out: string[] = [];
  const seen = new Set<string>();
  const warnings = (): string[] => {
    const fresh = (V as RoomVisibility).warnings.filter((w) => !seen.has(w));

    fresh.forEach((w) => seen.add(w));

    return fresh;
  };
  const known = new Set((data as VisibilityData).meshes);
  const baked = candidatesIn(R().scene)
    .filter((c) => known.has(c.signature))
    .map((c) => c.mesh);
  const after = async (name: string): Promise<void> => {
    const state = await settleAndCompare(baked);
    const w = warnings();

    out.push(`${name}: ${state}${w.length ? " WARNINGS: " + w.join(" / ") : ""}`);
  };

  resume();
  await after("start");

  for (const circuit of ["interior", "exterior"]) {
    g.power.set(circuit, false);
    g.arena.setCircuitPower(circuit, false);
  }

  await after("power off");
  g.restorePower();
  await after("power on");
  g.electricHazard.setLive(false);
  await after("electric hazard off");

  // Every pickup, taken the game's way (by looking at it from beside it).
  let taken = 0;

  g.utilities.clear?.();

  for (const pickup of [...layout.pickups, ...g.missionPickups()]) {
    g.player.teleport(pickup.x + 0.7, pickup.y - 0.9, pickup.z);
    await sleep(60);

    const eye = R().camera.position;
    const d = new THREE.Vector3(pickup.x, pickup.y, pickup.z).sub(eye);

    g.input.yaw = Math.atan2(-d.x, -d.z);
    g.input.pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
    await sleep(90);

    if (g.takePickupIfNear()) taken++;
    else {
      const state = g.pickupState.get(pickup.id);

      if (state) {
        state.mesh.visible = false;
        state.readyAt = performance.now() + 600000;
      }
    }
  }

  await after(`pickups taken (${taken} by the game's own check, the rest hidden as a take does)`);

  for (const c of g.containerState.containers) g.containerState.search(c.id, "player");
  g.showContainerState();
  await after("containers searched open");

  const ids = new Set<string>();

  R().scene.traverse((o: any) => o.name?.startsWith("hatch:") && ids.add(o.name.slice(6)));
  for (const id of ids) g.setHatchOpen(id, true);
  await sleep(1500);
  await after(`hatches open (${ids.size})`);

  g.armoryShutter.lift = 3;
  g.armoryDoor.angle = 1.66;
  await after("armory shutter and door moved");

  g.applySlabBroken();
  await sleep(1500);
  await after("ceiling slab broken");

  g.arena.setBreached(false);
  await after("vault unbreached");
  g.arena.setBreached(true);
  await after("vault breached");

  const at = new THREE.Vector3(-26, 0.3, -18);

  g.explosions.detonate("player", at);
  g.explosions.detonate("player", new THREE.Vector3(24, -0.9, 0));
  g.burstFire("player", new THREE.Vector3(-25, 0.2, -19), new THREE.Vector3(1, 0, 0));
  g.smoke.emit("player", new THREE.Vector3(25, -0.9, 2));
  await sleep(1500);
  await after("explosions, fire and smoke");

  g.startRound();
  await sleep(1500);
  await after("a new round");

  return `${out.length} events\n${out.join("\n")}`;
}

win.__v5e.otherRooms = otherRooms;
win.__v5e.gameplay = gameplay;
