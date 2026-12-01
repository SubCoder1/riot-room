import * as THREE from "three";
import { describe, expect, it } from "vitest";

import {
  buildLightRegions,
  installLightRegions,
  syncLightLists,
} from "../../src/world/LightRegions";
import { nightLights } from "../../src/world/NightLights";
import { ARENA_LAYOUT } from "../../src/world/UpperFloorMap";

/**
 * The lamp lists (each region's lamps, see syncLightLists) must offer every
 * lamp the region test (lrAllow) lets light a pixel, and none twice: the
 * lighting is then exactly what it was with every lamp asked at every pixel.
 * Checked here with the map's own lamps, as the game makes them, plus a few
 * lights like the game's own (moving, untagged), over a grid of points.
 */

const STEP = 0.0004;

/** The map's lamps as Arena makes them, and some of the game's own lights. */
function makeScene(): THREE.Scene {
  const scene = new THREE.Scene();
  const lights = nightLights(ARENA_LAYOUT);
  const regions = buildLightRegions(ARENA_LAYOUT, lights);

  installLightRegions(regions.glsl);

  for (const def of lights) {
    const decay = regions.decays.get(def.id) ?? 2;
    const light = def.target
      ? new THREE.SpotLight(0xffffff, def.intensity, def.distance, def.angle ?? 0.8, 1, decay)
      : new THREE.PointLight(0xffffff, def.intensity, def.distance, decay);

    light.name = def.id;
    light.castShadow = def.castShadow === true;
    light.position.set(def.x, def.y, def.z);
    scene.add(light);
  }

  // The game's moving lights (asked everywhere), and an untagged lamp that
  // stays put (listed by its reach), as the Venom lights are.
  for (let k = 0; k < 3; k++) {
    const roaming = new THREE.PointLight(0xffffff, 0, 10, 2 + STEP);

    roaming.userData.roaming = true;
    scene.add(roaming);
  }

  const fixed = new THREE.PointLight(0xffffff, 2, 4.5, 2);

  fixed.position.set(32.4, 0, -6);
  scene.add(fixed);
  scene.updateMatrixWorld(true);

  return scene;
}

/** A constant array from the shader text. */
function grab(text: string, name: string): number[][] | number[] {
  const m = new RegExp(
    `const (?:int|vec3) ${name}\\[\\d+\\] = (?:int|vec3)\\[\\d+\\]\\(([^;]*)\\);`,
  ).exec(text);

  if (!m) throw new Error(`no ${name}`);

  return m[0].includes("vec3")
    ? [...m[1].matchAll(/vec3\(([^)]*)\)/g)].map((x) => x[1].split(",").map(Number))
    : m[1].split(",").map(Number);
}

describe("Lamp lists (each region's lamps for the lighting shader)", () => {
  const scene = makeScene();

  syncLightLists(scene);

  const pars = (THREE.ShaderChunk as unknown as Record<string, string>).lights_pars_begin;
  const begin = (THREE.ShaderChunk as unknown as Record<string, string>).lights_fragment_begin;
  const rmMin = grab(pars, "RM_MIN") as number[][];
  const rmMax = grab(pars, "RM_MAX") as number[][];
  const rmId = grab(pars, "RM_ID") as number[];
  const drMin = grab(pars, "DR_MIN") as number[][];
  const drMax = grab(pars, "DR_MAX") as number[][];
  const drRoom = grab(pars, "DR_ROOM") as number[];
  const upOf = grab(pars, "UP_OF") as number[];
  const list = (kind: string, name: string): number[] => grab(pars, `LR_${kind}${name}`) as number[];
  const inBox = (p: number[], a: number[], b: number[]): boolean =>
    p[0] >= a[0] && p[1] >= a[1] && p[2] >= a[2] && p[0] <= b[0] && p[1] <= b[1] && p[2] <= b[2];
  const locate = (p: number[]): [number, number] => {
    const room = rmMin.findIndex((a, i) => inBox(p, a, rmMax[i]));
    const door = drMin.findIndex((a, i) => inBox(p, a, drMax[i]));

    return [room < 0 ? -1 : rmId[room], door < 0 ? -1 : drRoom[door]];
  };
  // lrAllow, as the shader asks it.
  const allow = (decay: number, inRoom: number, atDoor: number, lampY: number, p: number[]): boolean => {
    const tag = Math.floor((Math.fround(decay) - 2) / STEP + 0.5);
    const room = tag - 2;
    const both = room >= 0 && lampY > 8 && inRoom >= 0 && upOf[room] === inRoom;
    let ok =
      tag <= 0 ||
      both ||
      inRoom === room ||
      (room >= 0 && atDoor === room) ||
      (room < 0 && atDoor >= 0 && atDoor === inRoom);

    if (ok && (tag <= 0 || room < 0)) {
      const deck = lampY > 4.1 && lampY < 12;
      const under = deck || Math.abs(p[0]) > 18 || Math.abs(p[2]) > 12;

      if (under && ((p[1] < 3.9 && lampY > 4.1) || (p[1] > 3.9 && lampY < 3.8))) ok = false;
    }

    return ok;
  };
  // Three's order: lights with shadows first, otherwise scene order.
  const ordered = (spot: boolean): THREE.Light[] => {
    const all: THREE.Light[] = [];

    scene.traverse((o) => {
      if (spot ? (o as THREE.SpotLight).isSpotLight : (o as THREE.PointLight).isPointLight) {
        all.push(o as THREE.Light);
      }
    });

    return [...all.filter((l) => l.castShadow), ...all.filter((l) => !l.castShadow)];
  };

  it("are written into the lighting shader: three's loops keep the lamps with shadows only", () => {
    expect(begin).toContain("i < NUM_POINT_LIGHT_SHADOWS");
    expect(begin).toContain("i < NUM_SPOT_LIGHT_SHADOWS");
    expect(begin).toContain("switch ( lrInRoom )");
    // (Every lamp at a fixed place in the array: none looked up while drawing.
    // Three's own `i` is a constant: its loops are unrolled.)
    expect(begin).not.toMatch(/pointLights\[ (?!i \]|\d)/);
    expect(begin).not.toMatch(/spotLights\[ (?!i \]|\d)/);
  });

  it("offer every lamp the region test lets light a pixel, and none twice", () => {
    const missing = new Map<string, number>();
    const twice = new Map<string, number>();
    const at = new THREE.Vector3();

    for (const [kind, spot] of [
      ["P", false],
      ["S", true],
    ] as const) {
      const lights = ordered(spot);
      const g = list(kind, "G");
      const gAt = list(kind, "G_AT");
      const r = list(kind, "R");
      const rAt = list(kind, "R_AT");
      const d = list(kind, "D");
      const dAt = list(kind, "D_AT");
      const o = list(kind, "O");
      const oAt = list(kind, "O_AT");
      const run = (arr: number[], offsets: number[], key: number): number[] =>
        arr.slice(offsets[key], offsets[key + 1]);

      for (let x = -34; x <= 40; x += 1)
        for (let z = -26; z <= 26; z += 1)
          for (const y of [-1.1, 0.1, 1.5, 3.0, 4.1, 5.5, 7.0, 8.5, 10.9]) {
            const p = [x, y, z];
            const [inRoom, atDoor] = locate(p);
            const offered = [...run(g, gAt, 0), ...run(r, rAt, inRoom + 1)];

            if (atDoor >= 0 && atDoor !== inRoom) {
              // (Skipping a roof lamp of that room already asked with this one's.)
              for (const i of run(d, dAt, atDoor)) {
                lights[i].getWorldPosition(at);

                if (!(inRoom >= 0 && upOf[atDoor] === inRoom && at.y > 8)) offered.push(i);
              }
            }

            if (atDoor >= 0 && atDoor === inRoom) offered.push(...run(o, oAt, 0));

            lights.forEach((light, i) => {
              if (light.castShadow) return;

              const times = offered.filter((v) => v === i).length;
              const name = light.name || `${kind}${i}`;

              if (times > 1) twice.set(name, (twice.get(name) ?? 0) + 1);

              light.getWorldPosition(at);

              const range = (light as THREE.PointLight).distance;
              const inReach =
                !(range > 0) || Math.hypot(at.x - x, at.y - y, at.z - z) <= range;

              if (
                times === 0 &&
                inReach &&
                allow((light as THREE.PointLight).decay, inRoom, atDoor, at.y, p)
              ) {
                missing.set(`${name} in ${inRoom} door ${atDoor}`, (missing.get(name) ?? 0) + 1);
              }
            });
          }
    }

    expect([...missing.keys()]).toEqual([]);
    expect([...twice.keys()]).toEqual([]);
  });

  it("ask the moving lights everywhere and list a fixed untagged lamp only where it reaches", () => {
    const points = ordered(false);
    const g = list("P", "G");
    const roaming = points
      .map((l, i) => (l.userData.roaming ? i : -1))
      .filter((i) => i >= 0);
    const fixed = points.findIndex((l) => l.position.x === 32.4 && !l.userData.roaming);

    expect(roaming.length).toBe(3);
    expect(roaming.every((i) => g.includes(i))).toBe(true);
    expect(g.includes(fixed)).toBe(false);
  });

  it("are not made again when nothing changed, and are when a light is hidden", () => {
    const before = (THREE.ShaderChunk as unknown as Record<string, string>).lights_pars_begin;

    syncLightLists(scene);
    expect((THREE.ShaderChunk as unknown as Record<string, string>).lights_pars_begin).toBe(before);

    const some = ordered(false).find((l) => !l.castShadow && !l.userData.roaming)!;

    some.visible = false;
    syncLightLists(scene);
    expect((THREE.ShaderChunk as unknown as Record<string, string>).lights_pars_begin).not.toBe(before);
    some.visible = true;
    syncLightLists(scene);
  });
});
