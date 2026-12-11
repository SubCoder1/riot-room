import * as THREE from "three";
import { describe, expect, it } from "vitest";

import { msaaChoice, MultisampledOutput } from "../../src/rendering/MsaaPath";

/** A renderer that only records what the output does to it. */
function recorder() {
  const log: string[] = [];
  let current: THREE.WebGLRenderTarget | null = null;
  const deleted: unknown[] = [];
  const framebuffer = { name: "plain framebuffer" };
  const depth = { name: "plain depth" };
  const texture = { name: "texture" };
  const kept = new Map<object, Record<string, unknown>>();
  const gl = {
    deleteFramebuffer: (x: unknown) => void deleted.push(x),
    deleteRenderbuffer: (x: unknown) => void deleted.push(x),
    deleteTexture: (x: unknown) => void deleted.push(x),
  };
  const renderer = {
    info: { autoReset: true },
    autoClear: true,
    domElement: new EventTarget(),
    getContext: () => gl,
    properties: {
      get: (object: object) => {
        if (!kept.has(object)) {
          kept.set(
            object,
            (object as THREE.WebGLRenderTarget).isWebGLRenderTarget
              ? { __webglFramebuffer: framebuffer, __webglDepthbuffer: depth }
              : { __webglTexture: texture },
          );
        }

        return kept.get(object);
      },
    },
    getDrawingBufferSize: (to: THREE.Vector2) => to.set(1920, 1080),
    // (What the colour space said when the storage was made.)
    initRenderTarget: (target: THREE.WebGLRenderTarget) =>
      void log.push(`allocate colorSpace="${target.texture.colorSpace}"`),
    compile: () => void log.push("compile"),
    getRenderTarget: () => current,
    setRenderTarget: (target: THREE.WebGLRenderTarget | null) => {
      current = target;
      log.push(target ? "target" : "canvas");
    },
    render: () => {
      log.push(
        `render autoReset=${renderer.info.autoReset} autoClear=${renderer.autoClear}`,
      );
    },
  };

  return {
    renderer,
    log,
    deleted,
    framebuffer,
    depth,
    texture,
    properties: kept,
  };
}

const asRenderer = (r: ReturnType<typeof recorder>["renderer"]) =>
  r as unknown as THREE.WebGLRenderer;

describe("the experimental smoothing's switch", () => {
  it("is off unless the address asks for it", () => {
    expect(msaaChoice("")).toBeNull();
    expect(msaaChoice("?msaa=4")).toBeNull();
    expect(msaaChoice("?msaa=0")).toBeNull();
    expect(msaaChoice("?graphics=low")).toBeNull();
  });

  it("asks for two samples straight into the canvas, or the variants to compare like with like", () => {
    expect(msaaChoice("?msaa=2")).toEqual({ samples: 2, direct: true });
    expect(msaaChoice("?x=1&msaa=2")).toEqual({ samples: 2, direct: true });
    expect(msaaChoice("?msaa=2copy")).toEqual({ samples: 2, direct: false });
    expect(msaaChoice("?msaa=direct4")).toEqual({ samples: 4, direct: true });
    expect(msaaChoice("?msaa=own4")).toEqual({ samples: 4, direct: false });
  });
});

describe("the multisampled output", () => {
  it("is a target of the samples asked, flagged so colours are as the canvas's", () => {
    const { renderer } = recorder();
    const { target } = new MultisampledOutput(asRenderer(renderer), 2);

    expect(target.samples).toBe(2);
    expect([target.width, target.height]).toEqual([1920, 1080]);
    // (Three builds a target's programs for display values only so flagged.)
    expect(
      (target as unknown as { isXRRenderTarget: boolean }).isXRRenderTarget,
    ).toBe(true);
    expect(target.texture.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(target.texture.type).toBe(THREE.UnsignedByteType);
    // (The depth is not resolved; where the copy goes by a plain framebuffer
    // its multisampled depth is let go as well.)
    expect(target.resolveDepthBuffer).toBe(false);
    expect(target.storeMultisampledDepthBuffer).toBe(false);
  });

  it("makes the storage while the texture is blank (not sRGB), then builds the copy for the canvas and leaves the target current", () => {
    const { renderer, log } = recorder();
    const output = new MultisampledOutput(asRenderer(renderer), 2);

    expect(log).toEqual(['allocate colorSpace=""', "compile", "target"]);
    expect(output.target.texture.colorSpace).toBe(THREE.SRGBColorSpace);
  });

  it("makes the storage again, the same way, at a new size and after a restored context", () => {
    const { renderer, log } = recorder();
    const output = new MultisampledOutput(asRenderer(renderer), 2);

    renderer.getDrawingBufferSize = (to: THREE.Vector2) => to.set(800, 450);
    log.length = 0;
    output.resize();
    renderer.domElement.dispatchEvent(new Event("webglcontextrestored"));

    expect(log).toEqual(['allocate colorSpace=""', 'allocate colorSpace=""']);
    expect(output.target.texture.colorSpace).toBe(THREE.SRGBColorSpace);

    // (Gone with the output.)
    output.dispose();
    log.length = 0;
    renderer.domElement.dispatchEvent(new Event("webglcontextrestored"));

    expect(log).toEqual([]);
  });

  describe("copying to the canvas", () => {
    it("copies without clearing or resetting the frame's counts, and puts everything back", () => {
      const { renderer, log } = recorder();
      const output = new MultisampledOutput(asRenderer(renderer), 2);

      log.length = 0;
      output.present();

      expect(log).toEqual([
        "canvas",
        "render autoReset=false autoClear=false",
        "target",
      ]);
      expect(renderer.info.autoReset).toBe(true);
      expect(renderer.autoClear).toBe(true);
      expect(renderer.getRenderTarget()).toBe(output.target);
    });

    it("puts everything back when the copy throws", () => {
      const { renderer } = recorder();
      const output = new MultisampledOutput(asRenderer(renderer), 2);

      renderer.render = () => {
        throw new Error("lost");
      };

      expect(() => output.present()).toThrow("lost");
      expect(renderer.info.autoReset).toBe(true);
      expect(renderer.autoClear).toBe(true);
      expect(renderer.getRenderTarget()).toBe(output.target);
    });

    it("copies texel for texel and writes an opaque colour", () => {
      const { renderer } = recorder();
      const output = new MultisampledOutput(asRenderer(renderer), 4);
      const { material } = (
        output as unknown as { copy: { material: THREE.ShaderMaterial } }
      ).copy;

      expect(material.fragmentShader).toContain("texelFetch");
      expect(material.fragmentShader).toContain("gl_FragCoord");
      expect(material.fragmentShader).toContain(", 1.0 )");
      // (No encode of its own: the target already holds display values.)
      expect(material.fragmentShader).not.toContain("colorspace_fragment");
      expect(material.blending).toBe(THREE.NoBlending);
      expect(material.depthTest).toBe(false);
    });

    it("keeps the plain framebuffer three resolves into", () => {
      const { renderer, deleted } = recorder();
      const output = new MultisampledOutput(asRenderer(renderer), 2);

      expect(deleted).toEqual([]);
      expect(
        (
          renderer.properties.get(output.target) as {
            __webglFramebuffer: unknown;
          }
        ).__webglFramebuffer,
      ).not.toBeNull();
    });
  });

  describe("resolving straight into the canvas", () => {
    it("builds no copy: no program, no second pass", () => {
      const { renderer, log } = recorder();
      const output = new MultisampledOutput(asRenderer(renderer), 2, true);

      expect(log).toEqual(['allocate colorSpace=""', "target"]);

      log.length = 0;
      output.present();

      expect(log).toEqual([]);
    });

    it("lets go of the plain framebuffer, its depth and its texture, and has three resolve into the canvas", () => {
      const { renderer, deleted, framebuffer, depth, texture, properties } =
        recorder();
      const output = new MultisampledOutput(asRenderer(renderer), 2, true);
      const plain = properties.get(output.target);
      const colour = properties.get(output.target.texture);

      expect(deleted).toEqual([framebuffer, depth, texture]);
      expect(plain.__webglFramebuffer).toBeNull();
      expect(plain.__webglDepthbuffer).toBeNull();
      expect(colour.__webglTexture).toBeNull();
    });

    it("lets go again whenever the storage is made again", () => {
      const { renderer, deleted, framebuffer, depth, texture, properties } =
        recorder();
      const output = new MultisampledOutput(asRenderer(renderer), 2, true);
      const all = [framebuffer, depth, texture];

      // (Three makes the storage anew: the recorder, asked again, does too.)
      deleted.length = 0;
      properties.clear();
      output.resize();
      expect(deleted).toEqual(all);

      deleted.length = 0;
      properties.clear();
      renderer.domElement.dispatchEvent(new Event("webglcontextrestored"));
      expect(deleted).toEqual(all);
    });

    it("keeps the multisampled depth three could not invalidate in the canvas", () => {
      const { renderer } = recorder();
      const { target } = new MultisampledOutput(asRenderer(renderer), 2, true);

      expect(target.storeMultisampledDepthBuffer).toBe(true);
      expect(target.resolveDepthBuffer).toBe(false);
    });
  });
});
