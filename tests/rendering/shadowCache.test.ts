import * as THREE from "three";
import { describe, expect, it } from "vitest";

import {
  ShadowCache,
  shadowCacheWanted,
} from "../../src/rendering/ShadowCache";

/**
 * A stand-in renderer: three's shadow pass reduced to what the cache relies on
 * (a clear for each map, then a draw of each piece that casts). The maps
 * themselves are compared in a real browser; this covers the bookkeeping.
 */
function rig(kind: "spot" | "point" = "spot", outer: object | null = null) {
  const log: string[] = [];
  /** The rectangles the blits copied, as x0, y0, x1, y1 (the frame's, in order). */
  const blits: number[][] = [];
  /** What was bound to FRAMEBUFFER, in order. */
  const binds: unknown[] = [];
  /** `outer`'s multisampled framebuffer (the target the scene is drawn into). */
  const multisampled = {};
  let bound: unknown = outer;
  let face = 0;
  const scene = new THREE.Scene();
  const gl = new Proxy(
    {},
    {
      get: (_, name: string) =>
        name === name.toUpperCase()
          ? name
          : name.startsWith("create")
            ? () => ({})
            : (...args: unknown[]) => {
                if (name === "blitFramebuffer") {
                  log.push("copy");
                  blits.push((args as number[]).slice(0, 4));
                }

                if (name === "bindFramebuffer" && args[0] === "FRAMEBUFFER") {
                  binds.push(args[1]);
                }
              },
    },
  );
  const renderer = {
    domElement: new EventTarget(),
    getContext: () => gl,
    getRenderTarget: () => bound,
    getActiveCubeFace: () => face,
    properties: {
      get: (target: unknown) =>
        target && target === outer
          ? {
              __webglFramebuffer: {},
              __webglMultisampledFramebuffer: multisampled,
            }
          : { __webglFramebuffer: {} },
    },
    clear: () => void log.push("clear"),
    shadowMap: {
      enabled: true,
      autoUpdate: true,
      render(lights: THREE.SpotLight[], of: THREE.Scene) {
        for (const light of lights) {
          const cube = (light as unknown as THREE.PointLight).isPointLight;

          light.shadow.map ??= {
            width: 512,
            height: 512,
            isWebGLCubeRenderTarget: cube,
          } as unknown as THREE.WebGLRenderTarget;

          if (!cube) {
            light.shadow.updateMatrices(light);
          }

          bound = light.shadow.map;

          for (face = 0; face < (cube ? 6 : 1); face++) {
            renderer.clear();
            of.traverseVisible((o) => {
              if ((o as THREE.Mesh).isMesh && o.castShadow) {
                log.push(o.name);
              }
            });
          }

          face = 0;
          bound = outer;
        }
      },
    },
  };
  const plain = renderer.shadowMap.render;
  const box = (name: string, parent: THREE.Object3D = scene) => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(),
      new THREE.MeshStandardMaterial(),
    );

    mesh.name = name;
    mesh.castShadow = true;
    parent.add(mesh);

    return mesh;
  };
  const wall = box("wall");
  const pillar = box("pillar");
  const body = box("body");

  body.layers.enable(1); // (not still scenery)

  // (A lamp 5 m up, looking straight down at the origin.)
  const light: THREE.SpotLight | THREE.PointLight =
    kind === "spot" ? new THREE.SpotLight() : new THREE.PointLight();

  light.position.set(0, 5, 0);
  light.castShadow = true;
  scene.add(light);

  const cache = new ShadowCache(
    renderer as unknown as THREE.WebGLRenderer,
    scene,
  );

  cache.install();

  const frame = () => {
    log.length = 0;
    blits.length = 0;
    scene.updateMatrixWorld(true);
    renderer.shadowMap.render([light], scene);

    return log.join(" ");
  };

  // (The first frame makes the map; the second keeps the still depth.)
  frame();
  frame();

  return {
    cache,
    frame,
    light,
    wall,
    pillar,
    body,
    renderer,
    plain,
    blits,
    binds,
    multisampled,
    scene,
  };
}

describe("the shadow cache", () => {
  it("is on unless the visit asks otherwise", () => {
    expect(shadowCacheWanted("")).toBe(true);
    expect(shadowCacheWanted("?shadowcache=off")).toBe(false);
  });

  it("draws only what moves, on a copy of the still depth", () => {
    const r = rig();

    expect(r.cache.stillCount).toBe(2);
    expect(r.frame()).toBe("copy body");
    expect(r.wall.castShadow && r.pillar.castShadow && r.body.castShadow).toBe(
      true,
    );
    expect(r.light.castShadow).toBe(true);
  });

  it("keeps the still depth again when a piece moves", () => {
    const r = rig();

    r.wall.position.x = 1;

    // (The still depth anew, saved; the movers then drawn on it, and nothing to
    // put back first: the map holds the still scenery alone.)
    expect(r.frame()).toBe("clear pillar copy wall body");
    expect(r.cache.stillCount).toBe(1);
    expect(r.frame()).toBe("copy wall body");
  });

  it.each([
    [
      "hidden",
      (m: THREE.Mesh) => {
        m.visible = false;
      },
    ],
    [
      "given a hidden material",
      (m: THREE.Mesh) => {
        (m.material as THREE.Material).visible = false;
      },
    ],
    [
      "reshaped",
      (m: THREE.Mesh) => {
        m.geometry.getAttribute("position").needsUpdate = true;
      },
    ],
    [
      "taken away",
      (m: THREE.Mesh) => {
        m.removeFromParent();
      },
    ],
  ])("no longer counts a piece that is %s", (_, change) => {
    const r = rig();

    change(r.wall);
    r.frame();

    expect(r.cache.stillCount).toBe(1);
  });

  it("draws a moving light the plain way until it rests", () => {
    const r = rig();

    r.light.position.y = 3;

    expect(r.frame()).toBe("clear wall pillar body");
    expect(r.frame()).toBe("clear wall pillar copy body");
    expect(r.frame()).toBe("copy body");
  });

  describe("puts back only where a mover was", () => {
    const whole = [0, 0, 512, 512];

    it("a block round the mover, not the whole map", () => {
      const r = rig();

      r.body.position.x = 0.5;
      r.frame();

      const [block] = r.blits;

      expect(r.blits).toHaveLength(1);
      expect(block[2] - block[0]).toBeLessThan(512 / 2);
      expect(block[3] - block[1]).toBeLessThan(512 / 2);
      // (Over the middle of the map, where the mover was.)
      expect(block[0]).toBeLessThan(256);
      expect(block[2]).toBeGreaterThan(256);
      expect(block).not.toEqual(whole);
    });

    it("the block it was in, and then what is left alone once it has gone out of reach", () => {
      const r = rig();

      // (Out of the lamp's cone, far to the side.)
      r.body.position.x = 400;

      expect(r.frame()).toBe("copy");
      expect(r.cache.lastFrame).toMatchObject({ drawn: 0, restored: 1 });
      expect(r.frame()).toBe("");
      expect(r.cache.lastFrame).toMatchObject({ drawn: 0, skipped: 1 });
      expect(r.blits).toHaveLength(0);

      // (And back: drawn again, with nothing to put back.)
      r.body.position.x = 0;

      expect(r.frame()).toBe("body");
      expect(r.cache.lastFrame).toMatchObject({ drawn: 1, texels: 0 });
    });

    it("every block it has covered since the map was last as it should be", () => {
      const r = rig();

      r.body.position.x = 0.5;
      r.frame();
      r.body.position.x = -0.5;
      r.frame();

      // (This frame puts back the block it was in the frame before.)
      const [back] = r.blits;

      expect(back[0]).toBeLessThan(256 + 0.5 * 40);
      expect(back[2]).toBeGreaterThan(256 + 0.5 * 40);
    });

    it("the whole face for a mover that cannot be bounded", () => {
      const r = rig();
      const swarm = new THREE.InstancedMesh(
        new THREE.BoxGeometry(),
        new THREE.MeshStandardMaterial(),
        2,
      );

      swarm.name = "swarm";
      swarm.castShadow = true;
      r.scene.add(swarm);
      r.frame();

      expect(r.frame()).toBe("copy body swarm");
      expect(r.blits).toEqual([whole]);
    });

    it("a lamp with no mover in reach, and the one-off update it was asked for", () => {
      const r = rig();

      r.body.position.x = 400;
      r.frame();
      r.light.shadow.autoUpdate = false;
      r.light.shadow.needsUpdate = true;

      expect(r.frame()).toBe("");
      expect(r.light.shadow.needsUpdate).toBe(false);
    });

    it("each face of a point light's map on its own", () => {
      const r = rig("point");

      // (Straight below the lamp: the face that looks down, and none other.)
      r.body.position.set(0, 0, 0);
      r.frame();

      const drawn = r.cache.lastFrame.drawn;

      r.body.position.set(0, -2, 0.2);
      r.frame();

      expect(drawn).toBe(1);
      // (Six faces cleared; only the downward one has a block to put back.)
      expect(r.blits.length).toBeGreaterThanOrEqual(1);
      expect(r.blits.length).toBeLessThanOrEqual(3);
      expect(r.blits.every((b) => b[2] - b[0] < 512 || b[3] - b[1] < 512)).toBe(
        true,
      );
    });
  });

  it("leaves a map that is not to be redrawn alone", () => {
    const r = rig();

    r.light.shadow.autoUpdate = false;

    expect(r.frame()).toBe("");
  });

  it("binds again what three draws into: a multisampled target's own framebuffer", () => {
    // (A lamp's mover is gone, so its blocks are put back outside three's own
    // drawing, while the scene's target is the current one.)
    const gone = (outer: object | null) => {
      const r = rig("spot", outer);

      r.body.visible = false;
      r.binds.length = 0;
      r.frame();

      return r;
    };
    const multisampled = gone({ samples: 2 });
    const canvas = gone(null);

    expect(multisampled.binds.length).toBeGreaterThan(0);
    expect(multisampled.binds.at(-1)).toBe(multisampled.multisampled);
    expect(canvas.binds.length).toBeGreaterThan(0);
    expect(canvas.binds.at(-1)).toBeNull();
  });

  it("hands the shadow pass back", () => {
    const r = rig();

    r.cache.dispose();

    expect(r.renderer.shadowMap.render).toBe(r.plain);
    expect(r.frame()).toBe("clear wall pillar body");
  });
});
