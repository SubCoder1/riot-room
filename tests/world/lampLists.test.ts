import { readFileSync } from "node:fs";
import * as THREE from "three";
import { WebGLLights } from "three/src/renderers/webgl/WebGLLights.js";
import { describe, expect, it } from "vitest";

import {
  LAMP_DATA,
  buildLightRegions,
  installLightRegions,
  lampTexture,
  syncLightLists,
} from "../../src/world/LightRegions";
import { nightLights } from "../../src/world/NightLights";
import { ARENA_LAYOUT } from "../../src/world/UpperFloorMap";

/**
 * The lamps without shadows reach the shader through the lamp texture: their
 * values, and for each (room, door) a pixel can be in, the list of lamps to
 * ask (see syncLightLists). The lists must offer every lamp the region test
 * (lrAllow) lets light a pixel, and none twice, and the values must be the ones
 * three itself would hand the shader: the lighting is then exactly what it is
 * with every lamp asked at every pixel. Read here the way the shader reads it,
 * with the map's own lamps, as the game makes them, plus a few lights like the
 * game's own (moving, untagged), over a grid of points.
 */

const STEP = 0.0004;
const chunks = THREE.ShaderChunk as unknown as Record<string, string>;
const originalBegin = chunks.lights_fragment_begin;

/** The map's lamps as Arena makes them, and some of the game's own lights. */
function makeScene(): THREE.Scene {
  const scene = new THREE.Scene();
  const lights = nightLights(ARENA_LAYOUT);
  const regions = buildLightRegions(ARENA_LAYOUT, lights);

  installLightRegions(regions.glsl);

  for (const def of lights) {
    const decay = regions.decays.get(def.id) ?? 2;
    let light: THREE.PointLight | THREE.SpotLight;

    if (def.target) {
      const spot = new THREE.SpotLight(
        def.color,
        def.intensity,
        def.distance,
        def.angle ?? 0.8,
        0.6,
        decay,
      );

      spot.target.position.set(def.target.x, def.target.y, def.target.z);
      scene.add(spot.target);
      light = spot;
    } else {
      light = new THREE.PointLight(
        def.color,
        def.intensity,
        def.distance,
        decay,
      );
    }

    light.name = def.id;
    light.castShadow = def.castShadow === true;
    light.position.set(def.x, def.y, def.z);
    scene.add(light);
  }

  // The game's moving lights (asked everywhere), and an untagged lamp that
  // stays put (listed by its reach), as the Venom lights are.
  for (let k = 0; k < 3; k++) {
    const roaming = new THREE.PointLight(0xff8844, k, 10, 2 + STEP);

    roaming.userData.roaming = true;
    roaming.position.set(k * 4 - 4, 1.2, k);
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
    ? [...m[1].matchAll(/vec3\(([^)]*)\)/g)].map((x) =>
        x[1].split(",").map(Number),
      )
    : m[1].split(",").map(Number);
}

describe("Lamp lists (each region's lamps for the lighting shader)", () => {
  const scene = makeScene();

  syncLightLists(scene);

  const pars = chunks.lights_pars_begin;
  const begin = chunks.lights_fragment_begin;
  const rmMin = grab(pars, "RM_MIN") as number[][];
  const rmMax = grab(pars, "RM_MAX") as number[][];
  const rmId = grab(pars, "RM_ID") as number[];
  const drMin = grab(pars, "DR_MIN") as number[][];
  const drMax = grab(pars, "DR_MAX") as number[][];
  const drRoom = grab(pars, "DR_ROOM") as number[];
  const upOf = grab(pars, "UP_OF") as number[];
  const roomCount = Number(/const int LR_ROOMS = (\d+);/.exec(pars)![1]);
  const inBox = (p: number[], a: number[], b: number[]): boolean =>
    p[0] >= a[0] &&
    p[1] >= a[1] &&
    p[2] >= a[2] &&
    p[0] <= b[0] &&
    p[1] <= b[1] &&
    p[2] <= b[2];
  const locate = (p: number[]): [number, number] => {
    const room = rmMin.findIndex((a, i) => inBox(p, a, rmMax[i]));
    const door = drMin.findIndex((a, i) => inBox(p, a, drMax[i]));

    return [room < 0 ? -1 : rmId[room], door < 0 ? -1 : drRoom[door]];
  };
  // lrAllow, as the shader asks it.
  const allow = (
    decay: number,
    inRoom: number,
    atDoor: number,
    lampY: number,
    p: number[],
  ): boolean => {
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

      if (
        under &&
        ((p[1] < 3.9 && lampY > 4.1) || (p[1] > 3.9 && lampY < 3.8))
      ) {
        ok = false;
      }
    }

    return ok;
  };
  // Three's order of the lights it draws: those with shadows first, otherwise
  // scene order.
  const ordered = (spot: boolean): THREE.Light[] => {
    const all: THREE.Light[] = [];

    scene.traverseVisible((o) => {
      if (
        spot
          ? (o as THREE.SpotLight).isSpotLight
          : (o as THREE.PointLight).isPointLight
      ) {
        all.push(o as THREE.Light);
      }
    });

    return [
      ...all.filter((l) => l.castShadow),
      ...all.filter((l) => !l.castShadow),
    ];
  };

  // The lamp texture, read as the shader reads it.
  const values = (): Float32Array => lampTexture.image.data as Float32Array;
  const asked = (inRoom: number, atDoor: number, spot: boolean): number[] => {
    const pair =
      (LAMP_DATA.pairsAt + (inRoom + 1) * (roomCount + 1) + atDoor + 1) * 4;
    const from = values()[pair + (spot ? 2 : 0)];
    const count = values()[pair + (spot ? 3 : 1)];

    expect((from + count) * 4).toBeLessThanOrEqual(values().length);

    return Array.from({ length: count }, (_, k) => values()[(from + k) * 4]);
  };
  const everyList = (spot: boolean): number[][] => {
    const lists: number[][] = [];

    for (let inRoom = -1; inRoom < roomCount; inRoom++) {
      for (let atDoor = -1; atDoor < roomCount; atDoor++) {
        lists.push(asked(inRoom, atDoor, spot));
      }
    }

    return lists;
  };

  /** Over a grid of points: lamps the lists leave out, offer twice, or should not hold. */
  const faults = (): string[] => {
    const found = new Set<string>();
    const at = new THREE.Vector3();

    for (const spot of [false, true]) {
      const lights = ordered(spot);
      const lists = new Map<string, number[]>();

      for (let x = -34; x <= 40; x += 1)
        for (let z = -26; z <= 26; z += 1)
          for (const y of [-1.1, 0.1, 1.5, 3.0, 4.1, 5.5, 7.0, 8.5, 10.9]) {
            const p = [x, y, z];
            const [inRoom, atDoor] = locate(p);
            const key = `${inRoom} door ${atDoor}`;
            let offered = lists.get(key);

            if (!offered) {
              offered = asked(inRoom, atDoor, spot);
              lists.set(key, offered);

              if (new Set(offered).size !== offered.length) {
                found.add(`a lamp twice in ${key}`);
              }

              if (offered.some((i) => !lights[i] || lights[i].castShadow)) {
                found.add(`a lamp that is not one without a shadow in ${key}`);
              }
            }

            lights.forEach((light, i) => {
              if (light.castShadow || offered.includes(i)) return;

              light.getWorldPosition(at);

              const range = (light as THREE.PointLight).distance;
              const inReach =
                !(range > 0) ||
                Math.hypot(at.x - x, at.y - y, at.z - z) <= range;
              const decay = (light as THREE.PointLight).decay;

              if (inReach && allow(decay, inRoom, atDoor, at.y, p)) {
                found.add(`${light.name || i} missing in ${key}`);
              }
            });
          }
    }

    return [...found];
  };

  /** Draws a frame as far as the lamps are concerned, and compares with three. */
  const compareWithThree = (): void => {
    const camera = new THREE.PerspectiveCamera(75, 1.6, 0.1, 200);

    camera.position.set(7.3, 5.1, -11.7);
    camera.rotation.set(-0.31, 2.2, 0.07);
    camera.updateMatrixWorld(true);
    scene.updateMatrixWorld(true);
    scene.onBeforeRender(
      null as unknown as THREE.WebGLRenderer,
      scene,
      camera,
      null as unknown as THREE.BufferGeometry,
      null as unknown as THREE.Material,
      null as unknown as THREE.Group,
    );

    // Three's own sums, over the same lights in the same order.
    const lights = [...ordered(false), ...ordered(true)];
    const three = WebGLLights({ has: () => false });

    three.setup(lights);
    three.setupView(lights, camera);

    const f = Math.fround;
    const read = (at: number, n: number): number[] => [
      ...values().subarray(at * 4, at * 4 + n),
    ];
    let compared = 0;

    ordered(false).forEach((light, i) => {
      if (light.castShadow) return;

      const u = three.state.point[i];
      const at = LAMP_DATA.pointAt + 2 * i;

      expect(read(at, 4)).toEqual([...u.position.toArray(), u.distance].map(f));
      expect(read(at + 1, 4)).toEqual([...u.color.toArray(), u.decay].map(f));
      compared++;
    });
    ordered(true).forEach((light, i) => {
      if (light.castShadow) return;

      const u = three.state.spot[i];
      const at = LAMP_DATA.spotAt + 4 * i;

      expect(read(at, 4)).toEqual([...u.position.toArray(), u.distance].map(f));
      expect(read(at + 1, 4)).toEqual([...u.color.toArray(), u.decay].map(f));
      expect(read(at + 2, 4)).toEqual(
        [...u.direction.toArray(), u.coneCos].map(f),
      );
      expect(read(at + 3, 1)).toEqual([f(u.penumbraCos)]);
      compared++;
    });

    expect(compared).toBe(lights.filter((l) => !l.castShadow).length);
    expect(compared).toBeGreaterThan(20);
  };

  it("are looped over in the lighting shader: three's loops keep the lamps with shadows only", () => {
    const times = (text: string, part: string): number =>
      text.split(part).length - 1;
    const direct = "RE_Direct( directLight,";

    expect(begin).toContain("i < NUM_POINT_LIGHT_SHADOWS");
    expect(begin).toContain("i < NUM_SPOT_LIGHT_SHADOWS");
    expect(times(begin, "for ( int lrK = 0; lrK < lrRun.y; lrK ++ ) {")).toBe(
      2,
    );
    // (The lighting itself written once for each kind, whatever the number of
    // lamps: written lamp by lamp it took minutes to compile.)
    expect(times(begin, direct)).toBe(times(originalBegin, direct) + 2);
    // (No lamp without a shadow is read from three's uniform arrays.)
    expect(begin).not.toMatch(/pointLights\[ (?!i \])/);
    expect(begin).not.toMatch(/spotLights\[ (?!i \])/);
    // (The place of a pixel's lists, as read here.)
    expect(
      times(
        begin,
        `lrData( ${LAMP_DATA.pairsAt} + ( lrInRoom + 1 ) * ( LR_ROOMS + 1 ) + lrAtDoor + 1 )`,
      ),
    ).toBe(2);
  });

  it("offer every lamp the region test lets light a pixel, and none twice", () => {
    expect(faults()).toEqual([]);
  });

  it("ask the moving lights everywhere and list a fixed untagged lamp only where it reaches", () => {
    const points = ordered(false);
    const roaming = points
      .map((l, i) => (l.userData.roaming ? i : -1))
      .filter((i) => i >= 0);
    const fixed = points.findIndex(
      (l) => l.position.x === 32.4 && !l.userData.roaming,
    );
    const lists = everyList(false);
    const holding = lists.filter((l) => l.includes(fixed)).length;

    expect(roaming.length).toBe(3);
    expect(lists.every((l) => roaming.every((i) => l.includes(i)))).toBe(true);
    expect(holding).toBeGreaterThan(0);
    expect(holding).toBeLessThan(lists.length / 2);
  });

  it("hand the shader each lamp's values exactly as three would", () => {
    compareWithThree();

    // Dimmed, recoloured and moved lamps are followed from one frame to the
    // next: nothing of a lamp is kept from before.
    for (const light of [...ordered(false), ...ordered(true)]) {
      if (light.userData.roaming) light.position.y += 0.7;

      light.intensity *= 0.37;
      light.color.offsetHSL(0.05, 0, 0);
    }

    syncLightLists(scene);
    compareWithThree();
  });

  it("are written again when a light is hidden, without a new shader", () => {
    const material = new THREE.MeshStandardMaterial();

    scene.add(new THREE.Mesh(new THREE.BoxGeometry(), material));

    const texts = (): string[] => [
      chunks.lights_pars_begin,
      chunks.lights_fragment_begin,
    ];
    const lists = (): number[] => [...values().subarray(LAMP_DATA.pairsAt * 4)];
    const text = texts();
    const before = lists();
    const version = material.version;

    syncLightLists(scene);
    expect(lists()).toEqual(before);

    const some = ordered(false).find(
      (l) => !l.castShadow && !l.userData.roaming,
    )!;

    some.visible = false;
    syncLightLists(scene);
    expect(lists()).not.toEqual(before);
    expect(faults()).toEqual([]);
    expect(texts()).toEqual(text);
    expect(material.version).toBe(version);
    expect(material.defines).toEqual({ STANDARD: "" });

    some.visible = true;
    syncLightLists(scene);
    expect(lists()).toEqual(before);
  });

  it("grow the texture rather than lose a lamp", () => {
    const rows = lampTexture.image.height;

    for (let k = 0; k < 60; k++) {
      const light = new THREE.PointLight(0xffffff, 1, 60, 2);

      light.userData.roaming = k % 2 === 0;
      light.position.set(k - 30, 2, (k % 7) * 3 - 9);
      scene.add(light);
    }

    // (New lights are looked for every so many frames.)
    for (let frame = 0; frame < 125; frame++) syncLightLists(scene);

    expect(lampTexture.image.height).toBeGreaterThan(rows);
    expect(lampTexture.image.data!.length).toBe(
      LAMP_DATA.width * lampTexture.image.height * 4,
    );
    expect(faults()).toEqual([]);
    compareWithThree();
  });
});

describe("the three.js behaviour the lamp texture relies on", () => {
  const read = (file: string): string =>
    readFileSync(`node_modules/three/src/renderers/${file}`, "utf8");

  it("hands every built-in lit material the one lamp texture", () => {
    for (const id of [
      "standard",
      "physical",
      "lambert",
      "phong",
      "toon",
      "shadow",
    ] as const) {
      const library = THREE.ShaderLib as unknown as Record<
        string,
        { uniforms: Record<string, THREE.IUniform> }
      >;
      const own = THREE.UniformsUtils.clone(library[id].uniforms);

      expect(own.lrLampData.value, id).toBe(lampTexture);
    }

    // (How a program gets its uniforms.)
    expect(read("webgl/WebGLPrograms.js")).toContain(
      "uniforms = UniformsUtils.clone( shader.uniforms );",
    );
  });

  it("calls the scene's onBeforeRender with the camera, after moving everything", () => {
    const renderer = read("WebGLRenderer.js");
    const render = renderer.slice(
      renderer.indexOf("this.render = function ( scene, camera )"),
    );
    const at = (part: string): number => render.indexOf(part);
    const hook = at(
      "scene.onBeforeRender( _this, scene, camera, _currentRenderTarget )",
    );

    expect(at("scene.updateMatrixWorld();")).toBeGreaterThan(0);
    expect(at("camera.updateMatrixWorld();")).toBeGreaterThan(0);
    expect(hook).toBeGreaterThan(at("scene.updateMatrixWorld();"));
    expect(hook).toBeGreaterThan(at("camera.updateMatrixWorld();"));
    expect(at("projectObject( scene, camera, 0")).toBeGreaterThan(hook);
  });

  it("orders its lights as the lists count them: those with shadows first", () => {
    // (Also lights with a projected map, which the game has none of.)
    expect(read("webgl/WebGLLights.js")).toContain(
      "return ( lightB.castShadow ? 2 : 0 ) - ( lightA.castShadow ? 2 : 0 ) + ( lightB.map ? 1 : 0 ) - ( lightA.map ? 1 : 0 );",
    );
  });
});
