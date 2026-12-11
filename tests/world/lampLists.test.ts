import { readFileSync } from "node:fs";
import * as THREE from "three";
import { WebGLLights } from "three/src/renderers/webgl/WebGLLights.js";
import { describe, expect, it } from "vitest";

import {
  LAMP_DATA,
  LAMP_GRID,
  buildLightRegions,
  installLightRegions,
  lampTexture,
  syncLightLists,
  type Held,
  type LightRegions,
} from "../../src/world/LightRegions";
import { nightLights } from "../../src/world/NightLights";
import { ARENA_LAYOUT } from "../../src/world/UpperFloorMap";

/**
 * The lamps without shadows reach the shader through the lamp texture: their
 * values, and for each cell of the map the list of lamps a pixel in it asks
 * (see writeLists), after those every pixel asks. Together they must offer every
 * lamp that would give a pixel light (in reach, in its cone, and let by the
 * region test lrAllow), and none twice, and the values must be the ones three
 * itself would hand the shader: the lighting is then exactly what it is with
 * every lamp asked at every pixel. Read here the way the shader reads it,
 * with the map's own lamps, as the game makes them, plus a few lights like the
 * game's own (moving, untagged), over a grid of points.
 */

const STEP = 0.0004;
const chunks = THREE.ShaderChunk as unknown as Record<string, string>;
const originalBegin = chunks.lights_fragment_begin;

/** The regions the scene below was made with. */
let regions: LightRegions;

/** The map's lamps as Arena makes them, and some of the game's own lights. */
function makeScene(): THREE.Scene {
  const scene = new THREE.Scene();
  const lights = nightLights(ARENA_LAYOUT);
  regions = buildLightRegions(ARENA_LAYOUT, lights);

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
  const upOf = grab(pars, "UP_OF") as number[];
  // The first box holding the point answers, as in the shader (which searches
  // them in halves: see roomSearch.test.ts).
  const first = (boxes: Held[], p: number[]): number =>
    boxes.find((b) => p.every((v, i) => v >= b.min[i] && v <= b.max[i]))
      ?.value ?? -1;
  const locate = (p: number[]): [number, number] => [
    first(regions.rooms, p),
    first(regions.doors, p),
  ];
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
  const { across, deep, heights, size } = LAMP_GRID;
  const cellCount = across * deep * (heights.length + 1);
  const clamp = (v: number, most: number): number =>
    Math.min(Math.max(v, 0), most);
  const cellOf = ([x, y, z]: number[]): number =>
    (heights.filter((at) => y >= at).length * deep +
      clamp(Math.floor((z - LAMP_GRID.z) / size), deep - 1)) *
      across +
    clamp(Math.floor((x - LAMP_GRID.x) / size), across - 1);
  const numbers = (from: number, count: number): number[] => {
    expect(from + count).toBeLessThanOrEqual(values().length);

    return [...values().subarray(from, from + count)];
  };
  const inCell = (cell: number, spot: boolean): number[] => {
    const head = (LAMP_DATA.cellsAt + cell) * 4;

    return numbers(
      values()[head + (spot ? 2 : 0)],
      values()[head + (spot ? 3 : 1)],
    );
  };
  const everywhere = (spot: boolean): number[] =>
    numbers(
      (spot ? LAMP_DATA.globalSpotsAt : LAMP_DATA.globalPointsAt) * 4,
      values()[LAMP_DATA.globalAt * 4 + (spot ? 1 : 0)],
    );
  const camera = new THREE.PerspectiveCamera(75, 1.6, 0.1, 200);

  camera.position.set(7.3, 5.1, -11.7);
  camera.rotation.set(-0.31, 2.2, 0.07);

  /** As far as the lamps are concerned, a frame. */
  const draw = (): void => {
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
  };

  /** Over a grid of points: lamps a pixel there would miss, or be offered twice. */
  const faults = (): string[] => {
    draw();

    const wrong = new Set<string>();
    const at = new THREE.Vector3();
    const aim = new THREE.Vector3();

    for (const spot of [false, true]) {
      const lights = ordered(spot);
      const lamps = lights.map((light) => {
        const lamp = light as THREE.SpotLight;

        light.getWorldPosition(at);

        return {
          shadow: light.castShadow,
          lit: light.intensity > 0,
          x: at.x,
          y: at.y,
          z: at.z,
          range: lamp.distance,
          decay: lamp.decay,
          cone: spot ? Math.cos(lamp.angle) : -2,
          axis: spot
            ? lamp.target.getWorldPosition(aim).sub(at).normalize().toArray()
            : [0, 0, 0],
          name: light.name,
        };
      });
      const seen = new Set<number>();
      const asked = everywhere(spot);

      // (Heights either side of every cut, and on it.)
      for (let x = -45; x <= 51; x += 1.5)
        for (let z = -33; z <= 33; z += 1.5)
          for (const y of [
            -1.7, 0.1, 1.5, 1.9, 3.0, 3.89, 3.9, 3.92, 3.95, 4.1, 5.99, 6, 7.9,
            8, 8.5, 10.9, 14,
          ]) {
            const p = [x, y, z];
            const cell = cellOf(p);
            const offered = new Set([...asked, ...inCell(cell, spot)]);

            if (!seen.has(cell)) {
              const all = [...asked, ...inCell(cell, spot)];

              seen.add(cell);

              if (offered.size !== all.length) {
                wrong.add(`a lamp twice in cell ${cell}`);
              }

              if (all.some((i) => !lamps[i] || lamps[i].shadow)) {
                wrong.add(`not a lamp without a shadow in cell ${cell}`);
              }
            }

            const [inRoom, atDoor] = locate(p);

            lamps.forEach((lamp, i) => {
              if (lamp.shadow || !lamp.lit || offered.has(i)) return;

              const dx = x - lamp.x;
              const dy = y - lamp.y;
              const dz = z - lamp.z;
              const away = Math.hypot(dx, dy, dz);

              if (lamp.range > 0 && away >= lamp.range) return;

              const [ax, ay, az] = lamp.axis;

              if (spot && (dx * ax + dy * ay + dz * az) / away <= lamp.cone) {
                return;
              }

              if (allow(lamp.decay, inRoom, atDoor, lamp.y, p)) {
                wrong.add(`${lamp.name || i} missing at ${p.join(" ")}`);
              }
            });
          }
    }

    return [...wrong].slice(0, 20);
  };

  /** Draws a frame as far as the lamps are concerned, and compares with three. */
  const compareWithThree = (): void => {
    draw();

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
    expect(
      times(begin, "for ( int lrK = 0; lrK < lrAll + lrRun.y; lrK ++ ) {"),
    ).toBe(2);
    // (The lighting itself written once for each kind, whatever the number of
    // lamps: written lamp by lamp it took minutes to compile.)
    expect(times(begin, direct)).toBe(times(originalBegin, direct) + 2);
    // (No lamp without a shadow is read from three's uniform arrays.)
    expect(begin).not.toMatch(/pointLights\[ (?!i \])/);
    expect(begin).not.toMatch(/spotLights\[ (?!i \])/);
    // (The place of a pixel's lists, and of its cell, as read here.)
    expect(times(begin, `lrData( ${LAMP_DATA.cellsAt} + lrCell() )`)).toBe(2);
    expect(pars).toContain(`return ( y * ${deep} + z ) * ${across} + x;`);

    for (const at of heights) {
      expect(pars).toContain(`int( lrWorld.y >= ${at.toFixed(3)} )`);
    }
  });

  it("offer every lamp that would give a pixel light, and none twice", () => {
    expect(faults()).toEqual([]);
  });

  it("ask each pixel about few of the lamps", () => {
    const static_ = [false, true].flatMap((spot) =>
      ordered(spot).filter((l) => !l.castShadow && !l.userData.roaming),
    );
    let listed = 0;
    let points = 0;

    for (let x = -30; x <= 36; x += 2)
      for (let z = -22; z <= 22; z += 2)
        for (const y of [0.5, 4.5]) {
          const cell = cellOf([x, y, z]);

          listed += inCell(cell, false).length + inCell(cell, true).length;
          points++;
        }

    expect(listed / points).toBeLessThan(static_.length / 5);
  });

  it("ask the lit moving lights everywhere, and the unlit ones nowhere", () => {
    const points = ordered(false);
    const roaming = points
      .map((l, i) => (l.userData.roaming ? i : -1))
      .filter((i) => i >= 0);
    const lit = roaming.filter((i) => points[i].intensity > 0);

    expect(roaming.length).toBe(3);
    expect(lit.length).toBe(2);
    draw();
    expect(everywhere(false)).toEqual(lit);

    points[roaming[0]].intensity = 1;
    draw();
    expect(everywhere(false)).toEqual(roaming);
    points[roaming[0]].intensity = 0;
    draw();
  });

  it("list a fixed lamp only in the cells it reaches", () => {
    const fixed = ordered(false).findIndex(
      (l) => l.position.x === 32.4 && !l.userData.roaming,
    );
    let holding = 0;

    for (let cell = 0; cell < cellCount; cell++) {
      if (inCell(cell, false).includes(fixed)) holding++;
    }

    expect(holding).toBeGreaterThan(0);
    expect(holding).toBeLessThan(cellCount / 20);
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
    const lists = (): number[] => [...values().subarray(LAMP_DATA.cellsAt * 4)];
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

  it("ask a lamp everywhere from the frame it first moves", () => {
    const points = ordered(false);
    const index = points.findIndex(
      (l) => !l.castShadow && !l.userData.roaming && l.intensity > 0,
    );

    points[index].position.x += 9;
    // (No new lists are asked for: drawing finds out.)
    draw();
    expect(everywhere(false)).toContain(index);
    expect(faults()).toEqual([]);
  });

  it("grow the texture rather than lose a lamp", () => {
    const rows = lampTexture.image.height;

    for (let k = 0; k < 90; k++) {
      const light = new THREE.PointLight(0xffffff, 1, 24, 2);

      light.position.set(((k * 17) % 61) - 28, 2, ((k * 29) % 43) - 21);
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
