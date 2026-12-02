import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { TESTED_THREE_REVISION } from "../../src/rendering/visibility/signature";

/**
 * Room culling keeps hidden things' shadows by relying on how three draws
 * (see keepShadowsOfCulled). If an upgrade changes it, this fails: recheck the
 * runtime, run the browser shadow test (npm run visibility:shadow-test) and
 * rebake before trusting culling again.
 */
const read = (file: string): string => readFileSync(`node_modules/three/${file}`, "utf8");

describe("the three.js behaviour room culling relies on", () => {
  const shadow = read("src/renderers/webgl/WebGLShadowMap.js");
  const renderer = read("src/renderers/WebGLRenderer.js");
  const render = renderer.slice(renderer.indexOf("this.render = function ( scene, camera )"));
  const at = (text: string): number => render.indexOf(text);

  it("is the revision it was checked with", () => {
    expect(JSON.parse(read("package.json")).version.split(".")[1]).toBe(TESTED_THREE_REVISION);
  });

  it("draws into shadow maps only what the view camera's layers pass", () => {
    expect(shadow).toMatch(/function renderObject\( object, camera, shadowCamera[\s\S]{0,200}object\.layers\.test\( camera\.layers \)/);
  });

  it("builds the camera's draw list after onBeforeRender and before the shadow maps", () => {
    const before = at("scene.onBeforeRender(");
    const list = at("projectObject( scene, camera, 0");
    const shadows = at("shadowMap.render( shadowsArray, scene, camera )");

    expect(before).toBeGreaterThan(0);
    expect(list).toBeGreaterThan(before);
    expect(shadows).toBeGreaterThan(list);
    expect(at("scene.onAfterRender(")).toBeGreaterThan(shadows);
  });
});
